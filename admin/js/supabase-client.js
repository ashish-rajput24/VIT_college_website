/* ============================================================
   VIT Canteen Admin Dashboard - Supabase Client Factory
============================================================ */

(function () {
    "use strict";

    const cfg = window.VIT_ADMIN_CONFIG;
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
        console.error("Supabase JS SDK failed to load.");
        window.vitAdminSupabase = null;
        return;
    }

    window.vitAdminSupabase = window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_PUBLISHABLE_KEY,
        {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
                storageKey: cfg.AUTH_STORAGE_KEY || "vit_canteen_admin_auth"
            }
        }
    );
})();
