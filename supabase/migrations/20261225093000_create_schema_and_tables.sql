-- ============================================================
-- VIT Canteen - Migration 1: Schema, Enums, Tables & Indexes
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ============================================================

-- Non-exposed schema for internal SECURITY DEFINER helpers and sequences
create schema if not exists private;

-- Restrict direct schema access (usage granted selectively to authenticated later)
revoke all on schema private from public, anon, authenticated;

-- ------------------------------------------------------------
-- Custom Enum Types
-- ------------------------------------------------------------
do $$
begin
    if not exists (select 1 from pg_type where typname = 'user_role' and typnamespace = 'public'::regnamespace) then
        create type public.user_role as enum ('admin', 'vendor', 'customer');
    end if;

    if not exists (select 1 from pg_type where typname = 'order_status' and typnamespace = 'public'::regnamespace) then
        create type public.order_status as enum (
            'pending',
            'accepted',
            'preparing',
            'ready_for_pickup',
            'completed',
            'rejected',
            'cancelled'
        );
    end if;

    if not exists (select 1 from pg_type where typname = 'payment_method' and typnamespace = 'public'::regnamespace) then
        create type public.payment_method as enum ('cash_on_pickup');
    end if;

    if not exists (select 1 from pg_type where typname = 'payment_status' and typnamespace = 'public'::regnamespace) then
        create type public.payment_status as enum ('pending', 'paid', 'refunded', 'void');
    end if;
end
$$;

-- Sequence for human-readable order pickup tokens (VIT-YYYYMMDD-0001)
create sequence if not exists private.order_number_seq
    as bigint
    start with 1
    increment by 1
    no cycle;

-- Generic updated_at trigger helper
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

-- ------------------------------------------------------------
-- 1. shops
-- ------------------------------------------------------------
create table if not exists public.shops (
    id uuid primary key default gen_random_uuid(),
    slug text not null,
    name text not null,
    description text not null default '',
    image_url text,
    contact_phone text,
    is_open boolean not null default true,
    display_order integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint shops_slug_unique unique (slug),
    constraint shops_name_unique unique (name),
    constraint shops_slug_format check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    constraint shops_name_not_blank check (btrim(name) <> ''),
    constraint shops_display_order_nonneg check (display_order >= 0)
);

create index if not exists shops_display_order_idx
    on public.shops (display_order, name);

create trigger shops_set_updated_at
    before update on public.shops
    for each row
    execute function private.set_updated_at();

-- ------------------------------------------------------------
-- 2. profiles (linked 1:1 with auth.users)
-- ------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null default '',
    student_id text,
    email text,
    role public.user_role not null default 'customer',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists profiles_role_idx
    on public.profiles (role);

create unique index if not exists profiles_student_id_uidx
    on public.profiles (student_id)
    where student_id is not null and btrim(student_id) <> '';

create trigger profiles_set_updated_at
    before update on public.profiles
    for each row
    execute function private.set_updated_at();

-- ------------------------------------------------------------
-- 3. shop_vendors (maps vendor profiles to assigned shops)
-- ------------------------------------------------------------
create table if not exists public.shop_vendors (
    id uuid primary key default gen_random_uuid(),
    shop_id uuid not null references public.shops(id) on delete cascade,
    vendor_id uuid not null references public.profiles(id) on delete cascade,
    assigned_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    constraint shop_vendors_unique unique (shop_id, vendor_id)
);

create index if not exists shop_vendors_shop_id_idx
    on public.shop_vendors (shop_id);

create index if not exists shop_vendors_vendor_id_idx
    on public.shop_vendors (vendor_id);

create index if not exists shop_vendors_assigned_by_idx
    on public.shop_vendors (assigned_by);

-- ------------------------------------------------------------
-- 4. products
-- ------------------------------------------------------------
create table if not exists public.products (
    id uuid primary key default gen_random_uuid(),
    shop_id uuid not null references public.shops(id) on delete cascade,
    name text not null,
    description text not null default '',
    price numeric(10, 2) not null,
    category text not null default 'General',
    image_url text,
    is_available boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint products_shop_name_unique unique (shop_id, name),
    constraint products_name_not_blank check (btrim(name) <> ''),
    constraint products_category_not_blank check (btrim(category) <> ''),
    constraint products_price_positive check (price > 0)
);

create index if not exists products_shop_id_idx
    on public.products (shop_id);

create index if not exists products_shop_category_idx
    on public.products (shop_id, category);

create index if not exists products_available_shop_idx
    on public.products (shop_id)
    where is_available = true;

create trigger products_set_updated_at
    before update on public.products
    for each row
    execute function private.set_updated_at();

-- ------------------------------------------------------------
-- 5. orders (strictly one shop per order)
-- ------------------------------------------------------------
create table if not exists public.orders (
    id uuid primary key default gen_random_uuid(),
    order_number text not null,
    customer_id uuid not null references public.profiles(id) on delete restrict,
    shop_id uuid not null references public.shops(id) on delete restrict,
    total_amount numeric(10, 2) not null,
    status public.order_status not null default 'pending',
    payment_method public.payment_method not null default 'cash_on_pickup',
    payment_status public.payment_status not null default 'pending',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint orders_order_number_unique unique (order_number),
    constraint orders_total_positive check (total_amount > 0)
);

create index if not exists orders_customer_created_idx
    on public.orders (customer_id, created_at desc);

create index if not exists orders_shop_status_created_idx
    on public.orders (shop_id, status, created_at desc);

create trigger orders_set_updated_at
    before update on public.orders
    for each row
    execute function private.set_updated_at();

-- ------------------------------------------------------------
-- 6. order_items (price & name snapshots preserve history)
-- ------------------------------------------------------------
create table if not exists public.order_items (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null references public.orders(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    product_name_snapshot text not null,
    unit_price_snapshot numeric(10, 2) not null,
    quantity integer not null,
    subtotal numeric(10, 2) not null,
    created_at timestamptz not null default now(),
    constraint order_items_name_not_blank check (btrim(product_name_snapshot) <> ''),
    constraint order_items_unit_price_positive check (unit_price_snapshot > 0),
    constraint order_items_quantity_valid check (quantity > 0 and quantity <= 100),
    constraint order_items_subtotal_positive check (subtotal > 0),
    constraint order_items_subtotal_exact check (subtotal = round(unit_price_snapshot * quantity, 2))
);

create index if not exists order_items_order_id_idx
    on public.order_items (order_id);

create index if not exists order_items_product_id_idx
    on public.order_items (product_id);
