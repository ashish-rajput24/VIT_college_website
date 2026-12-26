-- ============================================================
-- VIT Canteen - Migration 3: Grants & Row Level Security (RLS)
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ============================================================

-- ------------------------------------------------------------
-- Explicit Table Privileges (Defense in Depth alongside RLS)
-- ------------------------------------------------------------
revoke all on table public.shops from public, anon, authenticated;
revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.shop_vendors from public, anon, authenticated;
revoke all on table public.products from public, anon, authenticated;
revoke all on table public.orders from public, anon, authenticated;
revoke all on table public.order_items from public, anon, authenticated;

-- Public browsing (anon) - read-only catalog only
grant select on table public.shops to anon;
grant select on table public.products to anon;

-- Authenticated users - RLS strictly enforces per-row access
grant select, insert, update, delete on table public.shops to authenticated;
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.shop_vendors to authenticated;
grant select, insert, update, delete on table public.products to authenticated;
grant select, update on table public.orders to authenticated;
grant select on table public.order_items to authenticated;

-- Note: No direct INSERT/DELETE granted on profiles, orders, or order_items.
--   - profiles rows are created by trigger on auth.users.
--   - orders & order_items rows are created exclusively by create_orders_from_cart() RPC.

-- ------------------------------------------------------------
-- Enable Row Level Security on ALL 6 Tables
-- ------------------------------------------------------------
alter table public.shops enable row level security;
alter table public.profiles enable row level security;
alter table public.shop_vendors enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- ============================================================
-- 1. public.shops Policies
-- ============================================================
create policy "shops_select_public"
    on public.shops for select
    to anon, authenticated
    using (true);

create policy "shops_insert_admin"
    on public.shops for insert
    to authenticated
    with check ((select private.is_admin()));

create policy "shops_update_admin_or_vendor"
    on public.shops for update
    to authenticated
    using (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(id))
    )
    with check (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(id))
    );

create policy "shops_delete_admin"
    on public.shops for delete
    to authenticated
    using ((select private.is_admin()));

-- ============================================================
-- 2. public.profiles Policies
-- ============================================================
create policy "profiles_select_self_or_admin"
    on public.profiles for select
    to authenticated
    using (
        id = (select auth.uid())
        or (select private.is_admin())
    );

create policy "profiles_update_self_or_admin"
    on public.profiles for update
    to authenticated
    using (
        id = (select auth.uid())
        or (select private.is_admin())
    )
    with check (
        id = (select auth.uid())
        or (select private.is_admin())
    );

-- ============================================================
-- 3. public.shop_vendors Policies
-- ============================================================
create policy "shop_vendors_select_self_or_admin"
    on public.shop_vendors for select
    to authenticated
    using (
        vendor_id = (select auth.uid())
        or (select private.is_admin())
    );

create policy "shop_vendors_insert_admin"
    on public.shop_vendors for insert
    to authenticated
    with check ((select private.is_admin()));

create policy "shop_vendors_update_admin"
    on public.shop_vendors for update
    to authenticated
    using ((select private.is_admin()))
    with check ((select private.is_admin()));

create policy "shop_vendors_delete_admin"
    on public.shop_vendors for delete
    to authenticated
    using ((select private.is_admin()));

-- ============================================================
-- 4. public.products Policies
-- ============================================================
create policy "products_select_public"
    on public.products for select
    to anon, authenticated
    using (true);

create policy "products_insert_admin_or_vendor"
    on public.products for insert
    to authenticated
    with check (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(shop_id))
    );

create policy "products_update_admin_or_vendor"
    on public.products for update
    to authenticated
    using (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(shop_id))
    )
    with check (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(shop_id))
    );

create policy "products_delete_admin_or_vendor"
    on public.products for delete
    to authenticated
    using (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(shop_id))
    );

-- ============================================================
-- 5. public.orders Policies
-- ============================================================
create policy "orders_select_customer_vendor_admin"
    on public.orders for select
    to authenticated
    using (
        customer_id = (select auth.uid())
        or (select private.is_vendor_for_shop(shop_id))
        or (select private.is_admin())
    );

create policy "orders_update_customer_vendor_admin"
    on public.orders for update
    to authenticated
    using (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(shop_id))
        or customer_id = (select auth.uid())
    )
    with check (
        (select private.is_admin())
        or (select private.is_vendor_for_shop(shop_id))
        or (
            customer_id = (select auth.uid())
            and status = 'cancelled'::public.order_status
        )
    );

-- ============================================================
-- 6. public.order_items Policies
-- ============================================================
create policy "order_items_select_authorized"
    on public.order_items for select
    to authenticated
    using (
        (select private.is_admin())
        or (select private.is_order_customer(order_id))
        or (select private.is_order_vendor(order_id))
    );
