/* ============================================================
   VIT Canteen Customer Website - Multi-Shop Cart & Checkout
   ------------------------------------------------------------
   - Stores v2 cart items in localStorage under vit_canteen_cart_v2
     with { product_id, shop_id, shop_name, shop_slug, name, price, qty }.
   - PRESERVES legacy vit_canteen_cart_v1 without deleting it!
     Shows a clear migration notice if v1 items exist.
   - At checkout, sends ONLY [{ product_id, quantity }] to the
     server-side atomic RPC public.create_orders_from_cart().
   - Never trusts client-provided prices, totals, or shop IDs.
============================================================ */

(function () {
    "use strict";

    const cfg = window.VIT_SITE_CONFIG;
    const sb = window.vitCustomerSupabase;
    const U = window.VITSiteUtils;

    const CART_KEY = cfg.CART_KEY || "vit_canteen_cart_v2";
    const LEGACY_KEY = cfg.LEGACY_CART_KEY || "vit_canteen_cart_v1";
    const LEGACY_DISMISSED_KEY = "vit_canteen_v1_notice_dismissed";
    const MAX_QTY = cfg.MAX_QTY_PER_ITEM || 50;
    const MAX_LINES = cfg.MAX_CART_LINES || 100;

    function loadJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }

    function saveJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // Ignore quota / private browsing errors
        }
    }

    let items = loadJSON(CART_KEY, []);
    if (!Array.isArray(items)) items = [];

    function getLegacyItems() {
        const legacy = loadJSON(LEGACY_KEY, null);
        return Array.isArray(legacy) && legacy.length > 0 ? legacy : [];
    }

    function isLegacyNoticeDismissed() {
        try {
            return sessionStorage.getItem(LEGACY_DISMISSED_KEY) === "1";
        } catch {
            return false;
        }
    }

    function dismissLegacyNotice() {
        try {
            sessionStorage.setItem(LEGACY_DISMISSED_KEY, "1");
        } catch {
            // Ignore
        }
        renderCart();
    }

    function save() {
        saveJSON(CART_KEY, items);
        updateCartBadge();
    }

    function getCount() {
        return items.reduce((sum, it) => sum + Number(it.qty || 0), 0);
    }

    function getSubtotal() {
        return items.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.qty || 0), 0);
    }

    function hasValueXpress() {
        return items.some((it) => it.shop_slug === cfg.VALUE_XPRESS_SLUG || it.shop_name === "Value Xpress");
    }

    function getGroupedByShop() {
        const map = new Map();
        items.forEach((item, index) => {
            const key = item.shop_id || item.shop_slug || item.shop_name;
            if (!map.has(key)) {
                map.set(key, {
                    shop_id: item.shop_id,
                    shop_name: item.shop_name,
                    shop_slug: item.shop_slug,
                    subtotal: 0,
                    entries: []
                });
            }
            const group = map.get(key);
            group.subtotal += Number(item.price || 0) * Number(item.qty || 0);
            group.entries.push({ item, index });
        });
        return Array.from(map.values());
    }

    function updateCartBadge() {
        const btn = document.getElementById("cart-btn");
        if (btn) btn.textContent = `Cart (${getCount()})`;
    }

    function setCartError(message) {
        const box = document.getElementById("cart-error");
        if (!box) return;
        if (!message) {
            box.classList.add("hidden");
            box.textContent = "";
        } else {
            box.textContent = message;
            box.classList.remove("hidden");
        }
    }

    function addItem(product, shop) {
        if (!product || !product.id || !shop || !shop.id) {
            U.showToast("Could not add item — missing product ID.", "error");
            return false;
        }
        if (shop.is_open === false) {
            U.showToast(`${shop.name} is currently closed.`, "error");
            return false;
        }
        if (product.is_available === false) {
            U.showToast(`${product.name} is currently unavailable.`, "error");
            return false;
        }

        const existing = items.find((it) => it.product_id === product.id);
        if (existing) {
            if (existing.qty >= MAX_QTY) {
                U.showToast(`Maximum quantity of ${MAX_QTY} reached for ${product.name}.`, "error");
                return false;
            }
            existing.qty += 1;
            existing.price = Number(product.price);
            existing.name = product.name;
        } else {
            if (items.length >= MAX_LINES) {
                U.showToast(`Cart limit reached (max ${MAX_LINES} distinct items per checkout).`, "error");
                return false;
            }
            items.push({
                product_id: product.id,
                shop_id: shop.id,
                shop_name: shop.name,
                shop_slug: shop.slug,
                name: product.name,
                price: Number(product.price),
                qty: 1,
                image_url: product.image_url || null
            });
        }

        setCartError("");
        save();
        renderCart();
        U.showToast(`Added ${product.name} (${U.formatINR(product.price)}) to cart`);
        return true;
    }

    function changeQty(index, delta) {
        const item = items[index];
        if (!item) return;
        const next = item.qty + delta;
        if (next > MAX_QTY) {
            U.showToast(`Maximum quantity per item is ${MAX_QTY}.`, "error");
            return;
        }
        if (next <= 0) {
            items.splice(index, 1);
        } else {
            item.qty = next;
        }
        setCartError("");
        save();
        renderCart();
    }

    function removeItem(index) {
        items.splice(index, 1);
        setCartError("");
        save();
        renderCart();
    }

    function clearCart(silent) {
        items = [];
        setCartError("");
        save();
        renderCart();
        if (!silent) U.showToast("Cart cleared");
    }

    function renderLegacyBanner() {
        const legacy = getLegacyItems();
        if (legacy.length === 0 || isLegacyNoticeDismissed()) return "";

        const preview = legacy
            .slice(0, 5)
            .map((it) => `${U.escapeHTML(String(it.qty || 1))}× ${U.escapeHTML(it.name || "Item")} (${U.escapeHTML(it.shop || "Shop")})`)
            .join(", ");
        const extra = legacy.length > 5 ? ` and ${legacy.length - 5} more` : "";

        return `
            <div class="legacy-cart-notice">
                <strong>Previous Cart Needs Rebuilding</strong>
                <p>We found ${legacy.length} item(s) saved from the earlier demo version (${preview}${extra}). Because ordering now uses verified Supabase product IDs, please re-add those items from the shop menus. Your old saved list has <strong>not</strong> been deleted.</p>
                <button type="button" class="legacy-dismiss-btn" id="dismiss-legacy-btn">Dismiss notice</button>
            </div>
        `;
    }

    function renderCart() {
        const container = document.getElementById("cart-items");
        const totalEl = document.getElementById("cart-total");
        const gstNote = document.getElementById("cart-gst-note");
        const shopCountNote = document.getElementById("cart-shop-note");
        const checkoutBtn = document.getElementById("place-order-btn");
        if (!container || !totalEl) return;

        const legacyHtml = renderLegacyBanner();

        if (items.length === 0) {
            container.innerHTML = legacyHtml + `
                <div class="cart-empty">
                    <p style="font-size: 34px; margin-bottom: 8px;">&#128722;</p>
                    <p><strong>Your cart is empty</strong></p>
                    <p style="font-size: 13px; margin-top: 4px;">Pick items from any of the 6 shops to get started.</p>
                </div>
            `;
            totalEl.textContent = "₹0";
            gstNote?.classList.add("hidden");
            shopCountNote?.classList.add("hidden");
            if (checkoutBtn) checkoutBtn.disabled = true;
            document.getElementById("dismiss-legacy-btn")?.addEventListener("click", dismissLegacyNotice);
            return;
        }

        const groups = getGroupedByShop();
        const groupsHtml = groups.map((group) => {
            const rowsHtml = group.entries.map(({ item, index }) => `
                <div class="cart-item">
                    <div class="cart-item-info">
                        <h4>${U.escapeHTML(item.name)}</h4>
                        <div class="cart-item-price">${U.formatINR(item.price)} &times; ${item.qty} = ${U.formatINR(item.price * item.qty)}</div>
                    </div>
                    <div class="cart-item-controls">
                        <button type="button" class="qty-btn" data-qty-idx="${index}" data-delta="-1" aria-label="Decrease quantity">&minus;</button>
                        <span class="qty-value">${item.qty}</span>
                        <button type="button" class="qty-btn" data-qty-idx="${index}" data-delta="1" aria-label="Increase quantity">+</button>
                        <button type="button" class="remove-btn" data-remove-idx="${index}" aria-label="Remove item">&#128465;</button>
                    </div>
                </div>
            `).join("");

            return `
                <div class="cart-shop-group">
                    <div class="cart-shop-group-head">
                        <span>${U.escapeHTML(group.shop_name)}</span>
                        <strong>${U.formatINR(group.subtotal)}</strong>
                    </div>
                    ${rowsHtml}
                </div>
            `;
        }).join("");

        container.innerHTML = legacyHtml + groupsHtml;
        totalEl.textContent = U.formatINR(getSubtotal());

        if (gstNote) {
            gstNote.textContent = cfg.GST_NOTICE;
            gstNote.classList.toggle("hidden", !hasValueXpress());
        }
        if (shopCountNote) {
            if (groups.length > 1) {
                shopCountNote.textContent = `Multi-shop checkout: ${groups.length} separate orders will be created atomically (one per shop).`;
                shopCountNote.classList.remove("hidden");
            } else {
                shopCountNote.classList.add("hidden");
            }
        }
        if (checkoutBtn) checkoutBtn.disabled = false;

        document.getElementById("dismiss-legacy-btn")?.addEventListener("click", dismissLegacyNotice);
        container.querySelectorAll("[data-qty-idx]").forEach((btn) => {
            btn.addEventListener("click", () => {
                changeQty(Number(btn.dataset.qtyIdx), Number(btn.dataset.delta));
            });
        });
        container.querySelectorAll("[data-remove-idx]").forEach((btn) => {
            btn.addEventListener("click", () => {
                removeItem(Number(btn.dataset.removeIdx));
            });
        });
    }

    async function checkout(onNeedAuth, onOrderSuccess) {
        setCartError("");

        if (items.length === 0) {
            U.showToast("Your cart is empty!", "error");
            return;
        }

        if (!sb) {
            setCartError("Supabase is not initialized. Please check your connection and reload.");
            return;
        }

        const authState = window.VITSiteAuth ? window.VITSiteAuth.getState() : { user: null };
        if (!authState.user) {
            U.showToast("Please sign in to place your order.");
            if (typeof onNeedAuth === "function") onNeedAuth();
            return;
        }

        // Validate quantities locally before calling RPC (server validates again!)
        const payload = [];
        for (const it of items) {
            const qty = Math.floor(Number(it.qty));
            if (!it.product_id || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
                setCartError(`Invalid quantity for "${it.name}". Please keep quantities between 1 and ${MAX_QTY}.`);
                return;
            }
            payload.push({ product_id: it.product_id, quantity: qty });
        }

        if (payload.length > MAX_LINES) {
            setCartError(`Too many cart lines (maximum ${MAX_LINES} items per checkout).`);
            return;
        }

        const checkoutBtn = document.getElementById("place-order-btn");
        if (checkoutBtn) {
            checkoutBtn.disabled = true;
            checkoutBtn.textContent = "Placing Order...";
        }

        try {
            // ONLY product_id and quantity are sent; prices, totals, and shop_ids
            // are resolved and verified exclusively on the server.
            const { data, error } = await sb.rpc("create_orders_from_cart", {
                p_items: payload
            });

            if (error) {
                setCartError(error.message || "Checkout failed. No orders were created.");
                U.showToast(error.message || "Checkout failed", "error");
                return;
            }

            if (!data || !Array.isArray(data.orders) || data.orders.length === 0) {
                setCartError("Order response was empty. Please check My Orders before retrying.");
                return;
            }

            clearCart(true);
            if (typeof onOrderSuccess === "function") {
                onOrderSuccess(data);
            }
        } catch (err) {
            setCartError(U.getFriendlyError(err, "Network error during checkout. Please check My Orders before retrying."));
        } finally {
            if (checkoutBtn) {
                checkoutBtn.disabled = items.length === 0;
                checkoutBtn.textContent = "Place Order (Cash on Pickup)";
            }
        }
    }

    function hasLegacyWarning() {
        return getLegacyItems().length > 0 && !isLegacyNoticeDismissed();
    }

    window.VITSiteCart = {
        addItem,
        changeQty,
        removeItem,
        clearCart,
        renderCart,
        updateCartBadge,
        getCount,
        getSubtotal,
        getLegacyItems,
        hasLegacyWarning,
        checkout,
        setCartError
    };
})();
