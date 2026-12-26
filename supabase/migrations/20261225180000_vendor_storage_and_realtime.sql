-- ============================================================
-- VIT Canteen - Migration 8: Storage Bucket & Orders Realtime
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- Additive only: preserves all existing table RLS policies.
-- ============================================================

-- 1. Public-read Storage bucket for product images (5 MB limit, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'product-images',
    'product-images',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- 2. Strict RLS policies on storage.objects scoped to product-images/<shop_id>/...
--    Public read so customer menus & vendor dashboard can render product photos.
create policy "product_images_select_public"
    on storage.objects for select
    to anon, authenticated
    using (bucket_id = 'product-images');

create policy "product_images_insert_vendor_or_admin"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'product-images'
        and (
            (select private.is_admin())
            or (
                case
                    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then (select private.is_vendor_for_shop(((storage.foldername(name))[1])::uuid))
                    else false
                end
            )
        )
    );

create policy "product_images_update_vendor_or_admin"
    on storage.objects for update
    to authenticated
    using (
        bucket_id = 'product-images'
        and (
            (select private.is_admin())
            or (
                case
                    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then (select private.is_vendor_for_shop(((storage.foldername(name))[1])::uuid))
                    else false
                end
            )
        )
    )
    with check (
        bucket_id = 'product-images'
        and (
            (select private.is_admin())
            or (
                case
                    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then (select private.is_vendor_for_shop(((storage.foldername(name))[1])::uuid))
                    else false
                end
            )
        )
    );

create policy "product_images_delete_vendor_or_admin"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'product-images'
        and (
            (select private.is_admin())
            or (
                case
                    when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then (select private.is_vendor_for_shop(((storage.foldername(name))[1])::uuid))
                    else false
                end
            )
        )
    );

-- 3. Enable Supabase Realtime (postgres_changes) on public.orders
--    RLS automatically scopes events so vendors only receive their assigned shop's orders.
do $$
begin
    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'orders'
    ) then
        alter publication supabase_realtime add table public.orders;
    end if;
end
$$;
