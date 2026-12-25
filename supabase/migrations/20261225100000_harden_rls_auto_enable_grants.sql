-- ============================================================
-- VIT Canteen - Migration 7: Harden public.rls_auto_enable()
-- Target Project: VIT_canteen (ketajzxnmdifhavjcblw, ap-south-1)
-- ============================================================

-- Removes unnecessary EXECUTE grants from PUBLIC, anon, and authenticated
-- on the pre-existing Supabase event-trigger function public.rls_auto_enable().
-- Preserves EXECUTE for postgres / service_role and leaves the ensure_rls
-- event trigger active for future CREATE TABLE DDL in public.

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
grant execute on function public.rls_auto_enable() to postgres, service_role;
