-- ============================================================
-- VIT Canteen - Migration 2: Security Helpers & Guard Triggers
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ============================================================

-- Note: All helper functions live in the non-exposed `private` schema,
-- use `set search_path = ''`, and explicitly verify `auth.uid()` to avoid
-- recursive RLS policies and search_path hijacking.

-- ------------------------------------------------------------
-- 1. Is the current authenticated user an admin?
-- ------------------------------------------------------------
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = (select auth.uid())
          and p.role = 'admin'::public.user_role
    );
$$;

-- ------------------------------------------------------------
-- 2. Is the current authenticated user a vendor assigned to shop_id?
-- ------------------------------------------------------------
create or replace function private.is_vendor_for_shop(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.shop_vendors sv
        join public.profiles p on p.id = sv.vendor_id
        where sv.shop_id = p_shop_id
          and sv.vendor_id = (select auth.uid())
          and p.role = 'vendor'::public.user_role
    );
$$;

-- ------------------------------------------------------------
-- 3. Does the current authenticated user own this order?
-- ------------------------------------------------------------
create or replace function private.is_order_customer(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.orders o
        where o.id = p_order_id
          and o.customer_id = (select auth.uid())
    );
$$;

-- ------------------------------------------------------------
-- 4. Is the current authenticated user a vendor for this order's shop?
-- ------------------------------------------------------------
create or replace function private.is_order_vendor(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.orders o
        join public.shop_vendors sv on sv.shop_id = o.shop_id
        join public.profiles p on p.id = sv.vendor_id
        where o.id = p_order_id
          and sv.vendor_id = (select auth.uid())
          and p.role = 'vendor'::public.user_role
    );
$$;

-- ------------------------------------------------------------
-- 5. Automatically create a customer profile on auth.users signup
--    Never trusts client-supplied user_metadata for role.
-- ------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, full_name, student_id, email, role)
    values (
        new.id,
        coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), ''),
        nullif(btrim(new.raw_user_meta_data ->> 'student_id'), ''),
        new.email,
        'customer'::public.user_role
    )
    on conflict (id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row
    execute function private.handle_new_user();

-- ------------------------------------------------------------
-- 6. Prevent non-admins from changing profile roles or IDs
-- ------------------------------------------------------------
create or replace function private.prevent_profile_role_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if new.id is distinct from old.id then
        raise exception 'Profile id cannot be changed.' using errcode = '42501';
    end if;

    if new.created_at is distinct from old.created_at then
        raise exception 'Profile created_at cannot be changed.' using errcode = '42501';
    end if;

    if new.role is distinct from old.role then
        if current_user not in ('postgres', 'supabase_admin', 'service_role')
           and not (select private.is_admin()) then
            raise exception 'Only administrators can change user roles.' using errcode = '42501';
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists profiles_prevent_role_change on public.profiles;
create trigger profiles_prevent_role_change
    before update on public.profiles
    for each row
    execute function private.prevent_profile_role_change();

-- ------------------------------------------------------------
-- 7. Ensure shop_vendors only links users whose role is 'vendor'
-- ------------------------------------------------------------
create or replace function private.validate_shop_vendor_role()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_role public.user_role;
begin
    select role into v_role
    from public.profiles
    where id = new.vendor_id;

    if v_role is distinct from 'vendor'::public.user_role then
        raise exception 'Assigned user must have the vendor role (current role: %).', coalesce(v_role::text, 'missing')
            using errcode = '23514';
    end if;

    return new;
end;
$$;

drop trigger if exists shop_vendors_validate_role on public.shop_vendors;
create trigger shop_vendors_validate_role
    before insert or update on public.shop_vendors
    for each row
    execute function private.validate_shop_vendor_role();

-- ------------------------------------------------------------
-- 8. Protect shop identity columns from non-admin modification
-- ------------------------------------------------------------
create or replace function private.enforce_shop_update_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if new.id is distinct from old.id then
        raise exception 'Shop id cannot be changed.' using errcode = '42501';
    end if;

    if new.created_at is distinct from old.created_at then
        raise exception 'Shop created_at cannot be changed.' using errcode = '42501';
    end if;

    -- Vendors may update description, image_url, contact_phone, is_open on their assigned shop,
    -- but cannot rename slug, name, or display_order.
    if current_user not in ('postgres', 'supabase_admin', 'service_role')
       and not (select private.is_admin()) then
        if new.slug is distinct from old.slug
           or new.name is distinct from old.name
           or new.display_order is distinct from old.display_order then
            raise exception 'Only administrators can modify shop name, slug, or ordering.'
                using errcode = '42501';
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists shops_enforce_update_rules on public.shops;
create trigger shops_enforce_update_rules
    before update on public.shops
    for each row
    execute function private.enforce_shop_update_rules();

-- ------------------------------------------------------------
-- 9. Enforce order immutability and status transition rules
-- ------------------------------------------------------------
create or replace function private.enforce_order_update_rules()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_is_privileged boolean;
    v_is_vendor boolean;
    v_is_customer boolean;
    v_status_changed boolean;
    v_payment_changed boolean;
begin
    -- Core financial & ownership fields are always immutable
    if new.id is distinct from old.id
       or new.order_number is distinct from old.order_number
       or new.customer_id is distinct from old.customer_id
       or new.shop_id is distinct from old.shop_id
       or new.total_amount is distinct from old.total_amount
       or new.payment_method is distinct from old.payment_method
       or new.created_at is distinct from old.created_at then
        raise exception 'Order identity, ownership, total amount, and payment method cannot be changed.'
            using errcode = '42501';
    end if;

    v_status_changed := new.status is distinct from old.status;
    v_payment_changed := new.payment_status is distinct from old.payment_status;

    -- DB owner / service_role / admin
    v_is_privileged := current_user in ('postgres', 'supabase_admin', 'service_role')
                       or (select private.is_admin());
    if v_is_privileged then
        return new;
    end if;

    v_is_vendor := (select private.is_vendor_for_shop(old.shop_id));
    v_is_customer := old.customer_id = (select auth.uid());

    -- Terminal states cannot be mutated by customers or vendors
    if old.status in ('completed', 'cancelled', 'rejected') then
        if v_status_changed or v_payment_changed then
            raise exception 'Orders in terminal state (%) cannot be modified.', old.status
                using errcode = '42501';
        end if;
        return new;
    end if;

    -- Vendor rules (assigned shop only)
    if v_is_vendor then
        if v_status_changed then
            if not (
                (old.status = 'pending' and new.status in ('accepted', 'rejected'))
                or (old.status = 'accepted' and new.status in ('preparing', 'rejected'))
                or (old.status = 'preparing' and new.status = 'ready_for_pickup')
                or (old.status = 'ready_for_pickup' and new.status = 'completed')
            ) then
                raise exception 'Invalid order status transition from % to %.', old.status, new.status
                    using errcode = '23514';
            end if;
        end if;

        if v_payment_changed then
            -- For cash_on_pickup, vendors can mark payment as paid when ready/completed
            if not (
                old.payment_status = 'pending'
                and new.payment_status = 'paid'
                and new.status in ('ready_for_pickup', 'completed')
            ) then
                raise exception 'Vendors can only mark payment_status as paid on ready_for_pickup or completed orders.'
                    using errcode = '42501';
            end if;
        end if;

        return new;
    end if;

    -- Customer rules (own orders only)
    if v_is_customer then
        if v_payment_changed then
            raise exception 'Customers cannot change payment status.' using errcode = '42501';
        end if;

        if v_status_changed then
            if not (old.status = 'pending' and new.status = 'cancelled') then
                raise exception 'Customers can only cancel pending orders (current status: %).', old.status
                    using errcode = '42501';
            end if;
        end if;

        return new;
    end if;

    raise exception 'Not authorized to update this order.' using errcode = '42501';
end;
$$;

drop trigger if exists orders_enforce_update_rules on public.orders;
create trigger orders_enforce_update_rules
    before update on public.orders
    for each row
    execute function private.enforce_order_update_rules();

-- Lock down private schema function execution
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_vendor_for_shop(uuid) to authenticated;
grant execute on function private.is_order_customer(uuid) to authenticated;
grant execute on function private.is_order_vendor(uuid) to authenticated;
