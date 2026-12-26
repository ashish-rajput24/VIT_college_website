/* ============================================================
   VIT Canteen Customer Website - Supabase Client Factory
   Uses a dedicated customer storageKey so vendor sessions in
   vendor/ (vit_canteen_vendor_auth) never collide.
============================================================ */

(function () {
    "use strict";

    const cfg = window.VIT_SITE_CONFIG;
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
        console.error("Supabase JS SDK failed to load.");
        window.vitCustomerSupabase = null;
        return;
    }

    if (!cfg || !cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) {
        console.error("Missing Supabase configuration in js/config.js.");
        window.vitCustomerSupabase = null;
        return;
    }

    window.vitCustomerSupabase = window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_PUBLISHABLE_KEY,
        {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
                storageKey: cfg.AUTH_STORAGE_KEY || "vit_canteen_customer_auth"
            }
        }
    );
})();
