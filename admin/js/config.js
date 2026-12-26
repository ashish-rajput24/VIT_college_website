/* ============================================================
   VIT Canteen Admin Dashboard - Public Supabase Config
   ------------------------------------------------------------
   SECURITY:
   - Contains ONLY the public Supabase URL and publishable key.
   - NEVER place the service_role key in frontend code.
   - Dedicated auth storageKey isolates admin sessions from both
     customer (vit_canteen_customer_auth) and vendor sessions
     (vit_canteen_vendor_auth).
============================================================ */

window.VIT_ADMIN_CONFIG = Object.freeze({
    SUPABASE_URL: "https://ketajzxnmdifhavjcblw.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_l_EZQJISRb8jHkdZ_gfHqw_wVwN-cf-",
    AUTH_STORAGE_KEY: "vit_canteen_admin_auth",
    PRODUCT_IMAGES_BUCKET: "product-images",
    VENDOR_EDGE_FUNCTION: "admin-manage-vendors",
    MAX_IMAGE_BYTES: 5 * 1024 * 1024,
    ALLOWED_IMAGE_TYPES: Object.freeze(["image/jpeg", "image/png", "image/webp"]),
    TIMEZONE: "Asia/Kolkata"
});
