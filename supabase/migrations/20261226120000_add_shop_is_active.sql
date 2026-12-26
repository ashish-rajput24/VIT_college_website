-- ============================================================
-- VIT Canteen - Migration 9: Add shops.is_active
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ------------------------------------------------------------
-- Additive only. Does NOT weaken or modify any RLS policies.
-- Separates shop visibility/lifecycle (is_active) from temporary
-- opening hours (is_open):
--   - is_open   : Temporarily open or closed for accepting orders.
--   - is_active : Enabled and visible to customers (admin-only).
-- ============================================================

-- 1. Add is_active column (all existing shops remain active)
alter table public.shops
    add column if not exists is_active boolean not null default true;

create index if not exists shops_active_order_idx
    on public.shops (is_active, display_order, name);

-- 2. Restrict is_active changes to admins only (vendors cannot activate/deactivate)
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

    if current_user not in ('postgres', 'supabase_admin', 'service_role')
       and not (select private.is_admin()) then
        if new.slug is distinct from old.slug
           or new.name is distinct from old.name
           or new.display_order is distinct from old.display_order
           or new.is_active is distinct from old.is_active then
            raise exception 'Only administrators can modify shop name, slug, ordering, or active status.'
                using errcode = '42501';
        end if;
    end if;

    return new;
end;
$$;

-- 3. Update atomic checkout RPC to reject deactivated shops too
create or replace function public.create_orders_from_cart(p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_customer_id uuid;
    v_raw_count integer;
    v_elem jsonb;
    v_pid_text text;
    v_qty_text text;
    v_pid uuid;
    v_qty integer;
    v_cart_map jsonb := '{}'::jsonb;
    v_requested_count integer;
    v_validated_count integer;
    v_unavailable_name text;
    v_inactive_shop_name text;
    v_closed_shop_name text;
    v_shop record;
    v_order_id uuid;
    v_order_number text;
    v_created_orders jsonb := '[]'::jsonb;
begin
    -- 1. Require authenticated caller
    v_customer_id := (select auth.uid());
    if v_customer_id is null then
        raise exception 'Authentication required to place an order.'
            using errcode = '42501';
    end if;

    if not exists (
        select 1 from public.profiles where id = v_customer_id
    ) then
        raise exception 'User profile not found. Please sign out and sign in again.'
            using errcode = '23503';
    end if;

    -- 2. Validate cart payload shape
    if p_items is null or jsonb_typeof(p_items) <> 'array' then
        raise exception 'Cart items must be provided as a JSON array.'
            using errcode = '22023';
    end if;

    v_raw_count := jsonb_array_length(p_items);
    if v_raw_count = 0 then
        raise exception 'Cart is empty.'
            using errcode = '22023';
    end if;

    if v_raw_count > 100 then
        raise exception 'Too many cart lines (maximum 100 per checkout).'
            using errcode = '22023';
    end if;

    -- 3. Strictly parse & aggregate quantities by product_id
    for v_elem in select value from jsonb_array_elements(p_items)
    loop
        if jsonb_typeof(v_elem) <> 'object' then
            raise exception 'Each cart item must be an object with product_id and quantity.'
                using errcode = '22023';
        end if;

        v_pid_text := v_elem ->> 'product_id';
        v_qty_text := v_elem ->> 'quantity';

        if v_pid_text is null or v_pid_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            raise exception 'Invalid product_id: %', coalesce(v_pid_text, 'null')
                using errcode = '22P02';
        end if;

        if v_qty_text is null or v_qty_text !~ '^[0-9]+$' then
            raise exception 'Quantity must be a positive integer.'
                using errcode = '22023';
        end if;

        v_pid := v_pid_text::uuid;
        v_qty := v_qty_text::integer;

        if v_qty < 1 or v_qty > 50 then
            raise exception 'Quantity must be between 1 and 50 per item.'
                using errcode = '22023';
        end if;

        v_qty := coalesce((v_cart_map ->> v_pid::text)::integer, 0) + v_qty;
        if v_qty > 50 then
            raise exception 'Total quantity for a single item cannot exceed 50.'
                using errcode = '22023';
        end if;

        v_cart_map := jsonb_set(v_cart_map, array[v_pid::text], to_jsonb(v_qty), true);
    end loop;

    select count(*)::integer into v_requested_count
    from jsonb_object_keys(v_cart_map);

    -- 4. Lock referenced rows in deterministic order to avoid deadlocks
    perform 1
    from public.products p
    join public.shops s on s.id = p.shop_id
    join jsonb_each_text(v_cart_map) ci on ci.key::uuid = p.id
    order by s.id, p.id
    for share of p, s;

    select count(*)::integer into v_validated_count
    from public.products p
    join jsonb_each_text(v_cart_map) ci on ci.key::uuid = p.id;

    if v_validated_count <> v_requested_count then
        raise exception 'One or more products in your cart do not exist.'
            using errcode = '23503';
    end if;

    -- Verify every product is currently available
    select p.name into v_unavailable_name
    from public.products p
    join jsonb_each_text(v_cart_map) ci on ci.key::uuid = p.id
    where not p.is_available
    order by p.name
    limit 1;

    if v_unavailable_name is not null then
        raise exception 'Unavailable product in cart: %', v_unavailable_name
            using errcode = 'P0001';
    end if;

    -- Verify every shop is currently active (not deactivated by admin)
    select s.name into v_inactive_shop_name
    from public.products p
    join public.shops s on s.id = p.shop_id
    join jsonb_each_text(v_cart_map) ci on ci.key::uuid = p.id
    where not s.is_active
    order by s.name
    limit 1;

    if v_inactive_shop_name is not null then
        raise exception 'Shop is no longer available: %', v_inactive_shop_name
            using errcode = 'P0001';
    end if;

    -- Verify every shop is currently open
    select s.name into v_closed_shop_name
    from public.products p
    join public.shops s on s.id = p.shop_id
    join jsonb_each_text(v_cart_map) ci on ci.key::uuid = p.id
    where not s.is_open
    order by s.name
    limit 1;

    if v_closed_shop_name is not null then
        raise exception 'Shop is currently closed: %', v_closed_shop_name
            using errcode = 'P0001';
    end if;

    -- 5. Group by shop and insert one atomic order + order_items per shop
    for v_shop in
        select
            s.id as shop_id,
            s.name as shop_name,
            sum(round(p.price * ci.value::integer, 2))::numeric(10, 2) as total_amount,
            count(*)::integer as item_count
        from jsonb_each_text(v_cart_map) ci
        join public.products p on p.id = ci.key::uuid
        join public.shops s on s.id = p.shop_id
        group by s.id, s.name
        order by s.id
    loop
        v_order_number := 'VIT-'
            || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD')
            || '-'
            || lpad(nextval('private.order_number_seq')::text, 4, '0');

        insert into public.orders (
            order_number,
            customer_id,
            shop_id,
            total_amount,
            status,
            payment_method,
            payment_status
        )
        values (
            v_order_number,
            v_customer_id,
            v_shop.shop_id,
            v_shop.total_amount,
            'pending'::public.order_status,
            'cash_on_pickup'::public.payment_method,
            'pending'::public.payment_status
        )
        returning id into v_order_id;

        insert into public.order_items (
            order_id,
            product_id,
            product_name_snapshot,
            unit_price_snapshot,
            quantity,
            subtotal
        )
        select
            v_order_id,
            p.id,
            p.name,
            p.price,
            ci.value::integer,
            round(p.price * ci.value::integer, 2)
        from jsonb_each_text(v_cart_map) ci
        join public.products p on p.id = ci.key::uuid
        where p.shop_id = v_shop.shop_id
        order by p.name;

        v_created_orders := v_created_orders || jsonb_build_array(
            jsonb_build_object(
                'id', v_order_id,
                'order_number', v_order_number,
                'shop_id', v_shop.shop_id,
                'shop_name', v_shop.shop_name,
                'total_amount', v_shop.total_amount,
                'status', 'pending',
                'payment_method', 'cash_on_pickup',
                'payment_status', 'pending',
                'item_count', v_shop.item_count
            )
        );
    end loop;

    return jsonb_build_object(
        'orders_created', jsonb_array_length(v_created_orders),
        'orders', v_created_orders
    );
end;
$$;

revoke execute on function public.create_orders_from_cart(jsonb) from public, anon;
grant execute on function public.create_orders_from_cart(jsonb) to authenticated;

-- 4. Atomic admin-only vendor shop reassignment RPC
--    Runs as SECURITY INVOKER so existing RLS policies on shop_vendors
--    continue to apply in addition to the explicit is_admin() check.
--    Because the DELETE and INSERT run inside a single PostgreSQL
--    function call (one transaction), any failure rolls back the DELETE
--    so the vendor is never left unassigned.
create or replace function public.admin_reassign_vendor_shop(
    p_vendor_id uuid,
    p_new_shop_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_admin_id uuid;
    v_vendor_role public.user_role;
    v_shop_name text;
    v_shop_active boolean;
begin
    v_admin_id := (select auth.uid());
    if v_admin_id is null or not (select private.is_admin()) then
        raise exception 'Forbidden: administrator role required.'
            using errcode = '42501';
    end if;

    if p_vendor_id is null or p_new_shop_id is null then
        raise exception 'Both vendor_id and new_shop_id are required.'
            using errcode = '22023';
    end if;

    select role into v_vendor_role
    from public.profiles
    where id = p_vendor_id;

    if v_vendor_role is distinct from 'vendor'::public.user_role then
        raise exception 'Target user must have the vendor role (current role: %).', coalesce(v_vendor_role::text, 'missing')
            using errcode = '23514';
    end if;

    select name, is_active into v_shop_name, v_shop_active
    from public.shops
    where id = p_new_shop_id;

    if v_shop_name is null then
        raise exception 'Target shop not found.'
            using errcode = '23503';
    end if;

    if v_shop_active is not true then
        raise exception 'Cannot assign vendor to a deactivated shop (%). Activate the shop first.', v_shop_name
            using errcode = 'P0001';
    end if;

    delete from public.shop_vendors
    where vendor_id = p_vendor_id;

    insert into public.shop_vendors (shop_id, vendor_id, assigned_by)
    values (p_new_shop_id, p_vendor_id, v_admin_id);

    return jsonb_build_object(
        'ok', true,
        'vendor_id', p_vendor_id,
        'shop_id', p_new_shop_id,
        'shop_name', v_shop_name
    );
end;
$$;

revoke execute on function public.admin_reassign_vendor_shop(uuid, uuid) from public, anon;
grant execute on function public.admin_reassign_vendor_shop(uuid, uuid) to authenticated;
