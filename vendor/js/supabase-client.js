/* ============================================================
   VIT Canteen Vendor Dashboard - Supabase Client Factory
============================================================ */

(function () {
    "use strict";

    if (!window.supabase || typeof window.supabase.createClient !== "function") {
        console.error("Supabase JS library failed to load.");
        window.vitSupabase = null;
        return;
    }

    const cfg = window.VIT_CONFIG;
    if (!cfg || !cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) {
        console.error("Missing Supabase configuration in vendor/js/config.js.");
        window.vitSupabase = null;
        return;
    }

    window.vitSupabase = window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_PUBLISHABLE_KEY,
        {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
                storageKey: "vit_canteen_vendor_auth"
            }
        }
    );
})();
