/* ============================================================
   VIT Canteen Customer Website - Public Supabase Config
   ------------------------------------------------------------
   SECURITY:
   - Contains ONLY the public Supabase project URL and publishable key.
   - NEVER place the service_role or secret key in frontend code.
   - Uses a separate auth storageKey from vendor/ so both sessions
     can coexist cleanly on the same origin.
============================================================ */

window.VIT_SITE_CONFIG = Object.freeze({
    SUPABASE_URL: "https://ketajzxnmdifhavjcblw.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_l_EZQJISRb8jHkdZ_gfHqw_wVwN-cf-",
    AUTH_STORAGE_KEY: "vit_canteen_customer_auth",
    CART_KEY: "vit_canteen_cart_v2",
    LEGACY_CART_KEY: "vit_canteen_cart_v1",
    MAX_QTY_PER_ITEM: 50,
    MAX_CART_LINES: 100,
    TIMEZONE: "Asia/Kolkata",
    VALUE_XPRESS_SLUG: "value-xpress",
    GST_NOTICE: "Prices exclude 5% GST (payable at counter if applicable).",
    SHOP_PAGES: Object.freeze({
        "chatkor-chat-bhandar": "shop1.html",
        "fruit-and-fruity-snacks-hub": "shop2.html",
        "fruit-and-milkshakes": "shop3.html",
        "mahajan-mess-and-snacks-centre": "shop4.html",
        "parth-restaurant-and-dining-hall": "shop5.html",
        "value-xpress": "shop6.html"
    }),
    SHOP_SHORT_LABELS: Object.freeze({
        "chatkor-chat-bhandar": "Chatkor Chat",
        "fruit-and-fruity-snacks-hub": "Fruit & Fruity",
        "fruit-and-milkshakes": "Fruit & Milkshakes",
        "mahajan-mess-and-snacks-centre": "Mahajan Mess",
        "parth-restaurant-and-dining-hall": "Parth Restaurant",
        "value-xpress": "Value Xpress"
    }),
    MENU_PHOTOS: Object.freeze({
        "chatkor-chat-bhandar": [
            { src: "menu/Chatkor Chat Bhandar.jpeg", caption: "Chatkor Chat Bhandar — Full Menu" }
        ],
        "fruit-and-fruity-snacks-hub": [
            { src: "menu/Fruit & Fruity Snacks Hub.jpeg", caption: "Fruit & Fruity Snacks Hub — Full Menu" }
        ],
        "fruit-and-milkshakes": [
            { src: "menu/Fruit & Milkshakes.jpeg", caption: "Fruit & Milkshakes — Full Menu" }
        ],
        "mahajan-mess-and-snacks-centre": [
            { src: "menu/Mahajan Mess & snacks Centre.jpeg", caption: "Mahajan Mess & Snacks Centre — Full Menu" }
        ],
        "parth-restaurant-and-dining-hall": [
            { src: "menu/Parth Restaurant & dinning Hall.jpeg", caption: "Parth Restaurant & Dining Hall — Full Menu" }
        ],
        "value-xpress": [
            { src: "menu/Value Xpress(3).jpeg", caption: "Page 1: Chai, Coffee, Coolers & Munchies" },
            { src: "menu/Value Xpress(2).jpeg", caption: "Page 2: Mini Meals, Sandwiches, Fries & Combos" }
        ]
    })
});
