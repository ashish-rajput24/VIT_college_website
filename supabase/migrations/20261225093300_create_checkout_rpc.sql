-- ============================================================
-- VIT Canteen - Migration 4: Atomic Multi-Shop Checkout RPC
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ============================================================

-- Usage from Supabase JS client (authenticated customer):
--   const { data, error } = await supabase.rpc('create_orders_from_cart', {
--     p_items: [
--       { product_id: '<uuid>', quantity: 2 },
--       { product_id: '<uuid>', quantity: 1 }
--     ]
--   });
--
-- Security guarantees:
--   - Requires authenticated user (auth.uid() must not be null).
--   - Ignores any client-supplied price, total, shop_id, status, or customer_id.
--   - Validates product existence, product availability, shop open status, and quantity bounds.
--   - Locks referenced products and shops (FOR SHARE) inside the transaction.
--   - Groups items by shop and creates one order per shop atomically (no temp tables).
--   - Any validation failure raises an exception, rolling back ALL orders.
--   - Snapshots product name & unit price into order_items so later edits never alter history.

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

    -- Ensure caller has a profile row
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

    -- 3. Strictly parse & aggregate quantities by product_id (no temp tables)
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

    -- 4. Acquire row locks (FOR SHARE) in deterministic order to avoid deadlocks
    perform 1
    from public.products p
    join public.shops s on s.id = p.shop_id
    join jsonb_each_text(v_cart_map) ci on ci.key::uuid = p.id
    order by s.id, p.id
    for share of p, s;

    -- Verify every requested product exists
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

-- Restrict RPC access to authenticated users only
revoke execute on function public.create_orders_from_cart(jsonb) from public, anon;
grant execute on function public.create_orders_from_cart(jsonb) to authenticated;
