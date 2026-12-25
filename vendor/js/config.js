/* ============================================================
   VIT Canteen Vendor Dashboard - Supabase Public Config
   ------------------------------------------------------------
   SECURITY:
   - Contains ONLY the public Supabase project URL and publishable key.
   - NEVER place the service_role or secret key in frontend code.
   - NEVER hardcode vendor UUIDs or shop IDs for authorization;
     access is enforced exclusively by PostgreSQL RLS policies.
============================================================ */

window.VIT_CONFIG = Object.freeze({
    SUPABASE_URL: "https://ketajzxnmdifhavjcblw.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_l_EZQJISRb8jHkdZ_gfHqw_wVwN-cf-",
    PRODUCT_IMAGES_BUCKET: "product-images",
    MAX_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB (matches bucket file_size_limit)
    ALLOWED_IMAGE_TYPES: Object.freeze([
        "image/jpeg",
        "image/png",
        "image/webp"
    ]),
    TIMEZONE: "Asia/Kolkata"
});
