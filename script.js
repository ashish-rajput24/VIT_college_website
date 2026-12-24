/* ======================================
   VIT Canteen - Frontend Interactivity
   - Shared cart across all pages (localStorage)
   - Student Login/Logout modal (localStorage)
   - Shop & Menu search + category filters
   - Original Menu Photo lightbox viewer
   - Order placement with pickup token
====================================== */

const CART_KEY = "vit_canteen_cart_v1";
const USER_KEY = "vit_canteen_user_v1";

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
        // Ignore storage errors (e.g. private browsing restrictions)
    }
}

let cart = loadJSON(CART_KEY, []);
let currentUser = loadJSON(USER_KEY, null);
let toastTimer = null;

function formatINR(amount) {
    return "₹" + Number(amount).toLocaleString("en-IN");
}

function getCartCount() {
    return cart.reduce((sum, item) => sum + item.qty, 0);
}

function getCartSubtotal() {
    return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function cartHasGSTShop() {
    return cart.some((item) => item.shop === "Value Xpress");
}

function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2400);
}

/* ======================================
   Inject Shared UI (Overlay, Cart Drawer,
   Login Modal, Order Modal, Lightbox, Toast)
====================================== */

function injectSharedUI() {
    if (document.getElementById("cart-drawer")) return;

    const wrapper = document.createElement("div");
    wrapper.innerHTML = `
        <div class="overlay" id="ui-overlay"></div>

        <!-- Cart Drawer -->
        <aside class="cart-drawer" id="cart-drawer" aria-label="Shopping cart">
            <div class="cart-header">
                <h3>Your Cart</h3>
                <button class="icon-close-btn" id="close-cart-btn" type="button" aria-label="Close cart">&times;</button>
            </div>
            <div class="cart-items" id="cart-items"></div>
            <div class="cart-footer">
                <div class="cart-summary-row">
                    <span>Subtotal</span>
                    <span id="cart-total">₹0</span>
                </div>
                <p class="cart-gst-note hidden" id="cart-gst-note">
                    Note: 5% GST applies on Value Xpress items at checkout.
                </p>
                <div class="cart-footer-actions">
                    <button type="button" class="btn-clear" id="clear-cart-btn">Clear</button>
                    <button type="button" class="btn-checkout" id="place-order-btn">Place Order</button>
                </div>
            </div>
        </aside>

        <!-- Login Modal -->
        <div class="modal" id="login-modal" role="dialog" aria-modal="true" aria-labelledby="login-modal-title">
            <div class="modal-header">
                <h3 id="login-modal-title">Student Login</h3>
                <button class="icon-close-btn" id="close-login-btn" type="button" aria-label="Close login">&times;</button>
            </div>
            <form id="login-form">
                <div class="form-group">
                    <label for="student-name">Full Name</label>
                    <input type="text" id="student-name" placeholder="e.g. Aarav Kulkarni" required>
                </div>
                <div class="form-group">
                    <label for="student-id">PRN / Roll Number</label>
                    <input type="text" id="student-id" placeholder="e.g. 12310456" required>
                </div>
                <button type="submit" class="btn-primary">Sign In</button>
            </form>
        </div>

        <!-- Order Confirmation Modal -->
        <div class="modal" id="order-modal" role="dialog" aria-modal="true" aria-labelledby="order-modal-title">
            <div class="modal-header">
                <h3 id="order-modal-title">Order Confirmed!</h3>
                <button class="icon-close-btn" id="close-order-btn" type="button" aria-label="Close confirmation">&times;</button>
            </div>
            <p id="order-summary-text">Your order has been sent to the canteen counter.</p>
            <div class="order-token-box">
                <span>Pickup Token Number</span>
                <strong id="order-token">#VIT-100</strong>
            </div>
            <p style="font-size: 13px; color: #666; margin-bottom: 14px;" id="order-meta-text"></p>
            <button type="button" class="btn-primary" id="order-done-btn">Done</button>
        </div>

        <!-- Menu Photo Lightbox -->
        <div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Menu photo preview">
            <button type="button" class="lightbox-close" id="lightbox-close" aria-label="Close preview">&times;</button>
            <img id="lightbox-img" src="" alt="Full menu preview">
            <p class="lightbox-caption" id="lightbox-caption"></p>
        </div>

        <!-- Toast -->
        <div class="toast" id="toast" role="status" aria-live="polite"></div>
    `;

    document.body.appendChild(wrapper);
}

/* ======================================
   Overlay & Modal Helpers
====================================== */

function closeAllPanels() {
    document.getElementById("ui-overlay")?.classList.remove("open");
    document.getElementById("cart-drawer")?.classList.remove("open");
    document.getElementById("login-modal")?.classList.remove("open");
    document.getElementById("order-modal")?.classList.remove("open");
    document.getElementById("lightbox")?.classList.remove("open");
}

function openCart() {
    closeAllPanels();
    renderCart();
    document.getElementById("ui-overlay")?.classList.add("open");
    document.getElementById("cart-drawer")?.classList.add("open");
}

function openLoginModal() {
    closeAllPanels();
    document.getElementById("ui-overlay")?.classList.add("open");
    document.getElementById("login-modal")?.classList.add("open");
    document.getElementById("student-name")?.focus();
}

function openLightbox(src, caption) {
    closeAllPanels();
    const img = document.getElementById("lightbox-img");
    const cap = document.getElementById("lightbox-caption");
    if (img) img.src = src;
    if (cap) cap.textContent = caption || "";
    document.getElementById("lightbox")?.classList.add("open");
}

/* ======================================
   Cart Management
====================================== */

function updateCartBadge() {
    const cartBtn = document.getElementById("cart-btn");
    if (cartBtn) {
        cartBtn.textContent = `Cart (${getCartCount()})`;
    }
}

function addToCart(shop, name, price) {
    const cleanPrice = Number(price);
    if (!name || Number.isNaN(cleanPrice)) return;

    const existing = cart.find((item) => item.shop === shop && item.name === name);
    if (existing) {
        existing.qty += 1;
    } else {
        cart.push({ shop, name, price: cleanPrice, qty: 1 });
    }

    saveJSON(CART_KEY, cart);
    updateCartBadge();
    renderCart();
    showToast(`Added ${name} (${formatINR(cleanPrice)}) to cart`);
}

function changeItemQty(index, delta) {
    const item = cart[index];
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) {
        cart.splice(index, 1);
    }
    saveJSON(CART_KEY, cart);
    updateCartBadge();
    renderCart();
}

function removeCartItem(index) {
    cart.splice(index, 1);
    saveJSON(CART_KEY, cart);
    updateCartBadge();
    renderCart();
}

function clearCart() {
    if (cart.length === 0) return;
    cart = [];
    saveJSON(CART_KEY, cart);
    updateCartBadge();
    renderCart();
    showToast("Cart cleared");
}

function renderCart() {
    const container = document.getElementById("cart-items");
    const totalEl = document.getElementById("cart-total");
    const gstNote = document.getElementById("cart-gst-note");
    if (!container || !totalEl) return;

    if (cart.length === 0) {
        container.innerHTML = `
            <div class="cart-empty">
                <p style="font-size: 34px; margin-bottom: 8px;">🛒</p>
                <p><strong>Your cart is empty</strong></p>
                <p style="font-size: 13px; margin-top: 4px;">Pick items from any shop menu to get started.</p>
            </div>
        `;
        totalEl.textContent = "₹0";
        gstNote?.classList.add("hidden");
        return;
    }

    container.innerHTML = "";
    cart.forEach((item, index) => {
        const row = document.createElement("div");
        row.className = "cart-item";

        const info = document.createElement("div");
        info.className = "cart-item-info";

        const title = document.createElement("h4");
        title.textContent = item.name;

        const shop = document.createElement("div");
        shop.className = "cart-item-shop";
        shop.textContent = item.shop;

        const price = document.createElement("div");
        price.className = "cart-item-price";
        price.textContent = `${formatINR(item.price)} × ${item.qty} = ${formatINR(item.price * item.qty)}`;

        info.appendChild(title);
        info.appendChild(shop);
        info.appendChild(price);

        const controls = document.createElement("div");
        controls.className = "cart-item-controls";

        const minus = document.createElement("button");
        minus.type = "button";
        minus.className = "qty-btn";
        minus.textContent = "−";
        minus.setAttribute("aria-label", `Decrease quantity of ${item.name}`);
        minus.addEventListener("click", () => changeItemQty(index, -1));

        const qty = document.createElement("span");
        qty.className = "qty-value";
        qty.textContent = String(item.qty);

        const plus = document.createElement("button");
        plus.type = "button";
        plus.className = "qty-btn";
        plus.textContent = "+";
        plus.setAttribute("aria-label", `Increase quantity of ${item.name}`);
        plus.addEventListener("click", () => changeItemQty(index, 1));

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-btn";
        remove.textContent = "🗑";
        remove.setAttribute("aria-label", `Remove ${item.name}`);
        remove.addEventListener("click", () => removeCartItem(index));

        controls.appendChild(minus);
        controls.appendChild(qty);
        controls.appendChild(plus);
        controls.appendChild(remove);

        row.appendChild(info);
        row.appendChild(controls);
        container.appendChild(row);
    });

    totalEl.textContent = formatINR(getCartSubtotal());
    if (gstNote) {
        gstNote.classList.toggle("hidden", !cartHasGSTShop());
    }
}

function placeOrder() {
    if (cart.length === 0) {
        showToast("Your cart is empty!");
        return;
    }

    const subtotal = getCartSubtotal();
    const totalItems = getCartCount();
    const shops = [...new Set(cart.map((item) => item.shop))];
    const hasGST = cartHasGSTShop();
    const token = "VIT-" + Math.floor(100 + Math.random() * 900);

    const summaryText = document.getElementById("order-summary-text");
    const tokenEl = document.getElementById("order-token");
    const metaEl = document.getElementById("order-meta-text");

    if (summaryText) {
        const who = currentUser ? `Thanks, ${currentUser.name}! ` : "Thanks! ";
        summaryText.textContent = `${who}Your demo order of ${totalItems} item(s) totalling ${formatINR(subtotal)}${hasGST ? " (+ 5% GST on Value Xpress items)" : ""} is ready to pick up.`;
    }
    if (tokenEl) tokenEl.textContent = `#${token}`;
    if (metaEl) metaEl.textContent = `Counter(s): ${shops.join(", ")}`;

    cart = [];
    saveJSON(CART_KEY, cart);
    updateCartBadge();
    renderCart();

    closeAllPanels();
    document.getElementById("ui-overlay")?.classList.add("open");
    document.getElementById("order-modal")?.classList.add("open");
}

/* ======================================
   Login Management
====================================== */

function updateLoginButton() {
    const btn = document.getElementById("login-btn");
    if (!btn) return;
    if (currentUser && currentUser.name) {
        const firstName = currentUser.name.trim().split(/\s+/)[0];
        btn.textContent = `${firstName} (Logout)`;
        btn.title = `Signed in as ${currentUser.name} (${currentUser.id})`;
    } else {
        btn.textContent = "Login";
        btn.title = "Sign in with your student details";
    }
}

/* ======================================
   Home Page Shop Search
====================================== */

function initShopSearch() {
    const input = document.getElementById("shop-search");
    const cards = Array.from(document.querySelectorAll("#shop-list .shop-card"));
    const emptyMsg = document.getElementById("no-shops-msg");
    if (!input || cards.length === 0) return;

    input.addEventListener("input", () => {
        const query = input.value.trim().toLowerCase();
        let visible = 0;

        cards.forEach((card) => {
            const haystack = (
                (card.textContent || "") +
                " " +
                (card.getAttribute("data-search") || "")
            ).toLowerCase();
            const match = !query || haystack.includes(query);
            card.classList.toggle("hidden", !match);
            if (match) visible += 1;
        });

        emptyMsg?.classList.toggle("hidden", visible > 0);
    });
}

/* ======================================
   Shop Page Category Tabs & Dish Search
====================================== */

function initMenuFilters() {
    const searchInput = document.getElementById("menu-search");
    const tabBtns = Array.from(document.querySelectorAll(".category-tabs .tab-btn"));
    const sections = Array.from(document.querySelectorAll(".menu-category-block"));
    const emptyMsg = document.getElementById("no-items-msg");
    if (sections.length === 0) return;

    let activeCategory = "all";

    function applyFilter() {
        const query = (searchInput?.value || "").trim().toLowerCase();
        let visibleItemsTotal = 0;

        sections.forEach((section) => {
            const secCat = section.getAttribute("data-category");
            const categoryMatches = activeCategory === "all" || secCat === activeCategory;
            const items = Array.from(section.querySelectorAll(".menu-item-card"));
            let visibleInSection = 0;

            items.forEach((card) => {
                const text = (card.textContent || "").toLowerCase();
                const match = categoryMatches && (!query || text.includes(query));
                card.classList.toggle("hidden", !match);
                if (match) {
                    visibleInSection += 1;
                    visibleItemsTotal += 1;
                }
            });

            section.classList.toggle("hidden", visibleInSection === 0);
        });

        emptyMsg?.classList.toggle("hidden", visibleItemsTotal > 0);
    }

    tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            tabBtns.forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activeCategory = btn.getAttribute("data-filter") || "all";
            applyFilter();
        });
    });

    searchInput?.addEventListener("input", applyFilter);
}

/* ======================================
   Bind Add-to-Cart & Lightbox Triggers
====================================== */

function initAddToCartButtons() {
    const defaultShop = document.body.getAttribute("data-shop") || "VIT Canteen";

    document.addEventListener("click", (event) => {
        const btn = event.target.closest(".add-to-cart");
        if (!btn) return;

        const shop = btn.getAttribute("data-shop") || defaultShop;
        const name = btn.getAttribute("data-name");
        const price = btn.getAttribute("data-price");
        if (name && price) {
            addToCart(shop, name, Number(price));
            return;
        }

        // Fallback if a card doesn't carry data attributes
        const card = btn.closest(".food-card, .menu-item-card");
        const fallbackName = card?.querySelector("h3, h4")?.textContent?.trim();
        const fallbackPriceText = card?.querySelector(".price, .item-price")?.textContent || "";
        const fallbackPrice = Number(fallbackPriceText.replace(/[^\d.]/g, ""));
        if (fallbackName && fallbackPrice) {
            addToCart(shop, fallbackName, fallbackPrice);
        }
    });
}

function initLightboxTriggers() {
    document.querySelectorAll("[data-lightbox-src]").forEach((el) => {
        el.addEventListener("click", () => {
            const src = el.getAttribute("data-lightbox-src");
            const caption = el.getAttribute("data-lightbox-caption") || "";
            if (src) openLightbox(src, caption);
        });
    });
}

/* ======================================
   Bootstrap on DOM Ready
====================================== */

document.addEventListener("DOMContentLoaded", () => {
    injectSharedUI();
    updateCartBadge();
    updateLoginButton();
    initShopSearch();
    initMenuFilters();
    initAddToCartButtons();
    initLightboxTriggers();

    document.getElementById("cart-btn")?.addEventListener("click", openCart);
    document.getElementById("close-cart-btn")?.addEventListener("click", closeAllPanels);
    document.getElementById("clear-cart-btn")?.addEventListener("click", clearCart);
    document.getElementById("place-order-btn")?.addEventListener("click", placeOrder);

    document.getElementById("login-btn")?.addEventListener("click", () => {
        if (currentUser) {
            currentUser = null;
            saveJSON(USER_KEY, null);
            updateLoginButton();
            showToast("Logged out");
        } else {
            openLoginModal();
        }
    });

    document.getElementById("close-login-btn")?.addEventListener("click", closeAllPanels);
    document.getElementById("login-form")?.addEventListener("submit", (e) => {
        e.preventDefault();
        const name = document.getElementById("student-name")?.value.trim();
        const id = document.getElementById("student-id")?.value.trim();
        if (!name || !id) return;
        currentUser = { name, id };
        saveJSON(USER_KEY, currentUser);
        updateLoginButton();
        closeAllPanels();
        showToast(`Welcome, ${name.split(/\s+/)[0]}!`);
    });

    document.getElementById("close-order-btn")?.addEventListener("click", closeAllPanels);
    document.getElementById("order-done-btn")?.addEventListener("click", closeAllPanels);

    document.getElementById("ui-overlay")?.addEventListener("click", closeAllPanels);
    document.getElementById("lightbox-close")?.addEventListener("click", closeAllPanels);
    document.getElementById("lightbox")?.addEventListener("click", (e) => {
        if (e.target.id === "lightbox") closeAllPanels();
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeAllPanels();
    });
});
