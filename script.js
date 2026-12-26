/* ============================================================
   VIT Canteen Customer Website - Main Orchestrator
   - Connects index.html, shops/shop1..6.html, and orders.html
     to live Supabase data using the public publishable key.
   - Preserves existing design, shop URLs, and menu photos.
   - Enforces all checkout & access security via Supabase RPC/RLS.
============================================================ */

(function () {
    "use strict";

    const cfg = window.VIT_SITE_CONFIG;
    const sb = window.vitCustomerSupabase;
    const U = window.VITSiteUtils;
    const Auth = window.VITSiteAuth;
    const Cart = window.VITSiteCart;

    let currentAuthMode = "signin";
    let shopProductsById = new Map();
    let currentShopRecord = null;
    let activeCategory = "all";

    /* ============================================================
       Shared UI (Overlay, Cart Drawer, Auth Modal, Order Modal,
       Menu Photo Lightbox, Toast)
    ============================================================ */

    function injectSharedUI() {
        if (document.getElementById("cart-drawer")) return;

        const root = U.getRootPrefix();
        const ordersHref = `${root}orders.html`;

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
                    <div class="cart-error-banner hidden" id="cart-error" role="alert"></div>
                    <p class="cart-shop-note hidden" id="cart-shop-note"></p>
                    <div class="cart-summary-row">
                        <span>Subtotal (Base Menu)</span>
                        <span id="cart-total">₹0</span>
                    </div>
                    <p class="cart-gst-note hidden" id="cart-gst-note"></p>
                    <p class="cart-payment-note">Payment: <strong>Cash on Pickup</strong></p>
                    <div class="cart-footer-actions">
                        <button type="button" class="btn-clear" id="clear-cart-btn">Clear</button>
                        <button type="button" class="btn-checkout" id="place-order-btn">Place Order (Cash on Pickup)</button>
                    </div>
                </div>
            </aside>

            <!-- Customer Auth Modal (Sign In / Sign Up / Reset / Recovery) -->
            <div class="modal auth-modal" id="login-modal" role="dialog" aria-modal="true" aria-labelledby="login-modal-title">
                <div class="modal-header">
                    <h3 id="login-modal-title">Student Sign In</h3>
                    <button class="icon-close-btn" id="close-login-btn" type="button" aria-label="Close login">&times;</button>
                </div>

                <div class="auth-mode-tabs" id="auth-mode-tabs">
                    <button type="button" class="auth-tab-btn active" data-auth-tab="signin">Sign In</button>
                    <button type="button" class="auth-tab-btn" data-auth-tab="signup">Sign Up</button>
                </div>

                <div class="auth-alert hidden" id="auth-alert" role="alert"></div>

                <!-- Sign In Form -->
                <form id="signin-form" novalidate>
                    <div class="form-group">
                        <label for="signin-email">Email</label>
                        <input type="email" id="signin-email" placeholder="you@vit.edu" autocomplete="email" required>
                    </div>
                    <div class="form-group">
                        <label for="signin-password">Password</label>
                        <input type="password" id="signin-password" placeholder="Enter your password" autocomplete="current-password" required>
                    </div>
                    <div class="auth-inline-links">
                        <button type="button" class="text-link-btn hidden" id="resend-confirm-btn">Resend confirmation email</button>
                        <button type="button" class="text-link-btn" id="open-forgot-btn">Forgot password?</button>
                    </div>
                    <button type="submit" class="btn-primary" id="signin-submit-btn">Sign In</button>
                </form>

                <!-- Sign Up Form -->
                <form id="signup-form" class="hidden" novalidate>
                    <div class="form-group">
                        <label for="signup-name">Full Name *</label>
                        <input type="text" id="signup-name" placeholder="e.g. Aarav Kulkarni" autocomplete="name" required>
                    </div>
                    <div class="form-group">
                        <label for="signup-student-id">PRN / Roll Number <span style="font-weight:400; color:#777;">(Optional)</span></label>
                        <input type="text" id="signup-student-id" placeholder="e.g. 12310456">
                    </div>
                    <div class="form-group">
                        <label for="signup-email">Email *</label>
                        <input type="email" id="signup-email" placeholder="you@vit.edu" autocomplete="email" required>
                    </div>
                    <div class="form-group">
                        <label for="signup-password">Password * <span style="font-weight:400; color:#777;">(min. 8 characters)</span></label>
                        <input type="password" id="signup-password" placeholder="Create a password" autocomplete="new-password" minlength="8" required>
                    </div>
                    <button type="submit" class="btn-primary" id="signup-submit-btn">Create Account</button>
                </form>

                <!-- Forgot Password Form -->
                <form id="forgot-form" class="hidden" novalidate>
                    <p style="font-size:13.5px; color:#555; margin-bottom:14px;">Enter your account email and we will send a password reset link.</p>
                    <div class="form-group">
                        <label for="forgot-email">Email</label>
                        <input type="email" id="forgot-email" placeholder="you@vit.edu" autocomplete="email" required>
                    </div>
                    <button type="submit" class="btn-primary" id="forgot-submit-btn">Send Reset Link</button>
                    <div style="text-align:center; margin-top:12px;">
                        <button type="button" class="text-link-btn" id="back-to-signin-btn">&larr; Back to Sign In</button>
                    </div>
                </form>

                <!-- Set New Password (PASSWORD_RECOVERY) -->
                <form id="recovery-form" class="hidden" novalidate>
                    <p style="font-size:13.5px; color:#555; margin-bottom:14px;">Choose a new password for your VIT Canteen account.</p>
                    <div class="form-group">
                        <label for="recovery-password">New Password (min. 8 chars)</label>
                        <input type="password" id="recovery-password" placeholder="New password" autocomplete="new-password" minlength="8" required>
                    </div>
                    <div class="form-group">
                        <label for="recovery-confirm">Confirm New Password</label>
                        <input type="password" id="recovery-confirm" placeholder="Confirm new password" autocomplete="new-password" minlength="8" required>
                    </div>
                    <button type="submit" class="btn-primary" id="recovery-submit-btn">Save New Password</button>
                </form>
            </div>

            <!-- Multi-Order Confirmation Modal -->
            <div class="modal order-confirm-modal" id="order-modal" role="dialog" aria-modal="true" aria-labelledby="order-modal-title">
                <div class="modal-header">
                    <h3 id="order-modal-title">Order(s) Placed!</h3>
                    <button class="icon-close-btn" id="close-order-btn" type="button" aria-label="Close confirmation">&times;</button>
                </div>
                <p id="order-summary-text" style="font-size:14px; color:#555; margin-bottom:14px;"></p>
                <div id="order-tokens-list" class="order-tokens-list"></div>
                <p id="order-gst-confirm" class="cart-gst-note hidden" style="margin-top:12px;"></p>
                <div class="order-modal-actions">
                    <a href="${ordersHref}" class="btn-primary" style="text-align:center;">Track My Orders</a>
                    <button type="button" class="btn-outline" id="order-done-btn">Done</button>
                </div>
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

    function closeAllPanels() {
        document.getElementById("ui-overlay")?.classList.remove("open");
        document.getElementById("cart-drawer")?.classList.remove("open");
        document.getElementById("login-modal")?.classList.remove("open");
        document.getElementById("order-modal")?.classList.remove("open");
        document.getElementById("lightbox")?.classList.remove("open");
    }

    function openCart() {
        closeAllPanels();
        Cart.renderCart();
        document.getElementById("ui-overlay")?.classList.add("open");
        document.getElementById("cart-drawer")?.classList.add("open");
    }

    function setAuthAlert(message, type) {
        const el = document.getElementById("auth-alert");
        if (!el) return;
        if (!message) {
            el.classList.add("hidden");
            el.textContent = "";
            return;
        }
        el.className = `auth-alert auth-alert-${type || "error"}`;
        el.textContent = message;
        el.classList.remove("hidden");
    }

    function setAuthMode(mode) {
        currentAuthMode = mode;
        const title = document.getElementById("login-modal-title");
        const tabs = document.getElementById("auth-mode-tabs");
        const signinForm = document.getElementById("signin-form");
        const signupForm = document.getElementById("signup-form");
        const forgotForm = document.getElementById("forgot-form");
        const recoveryForm = document.getElementById("recovery-form");

        signinForm?.classList.toggle("hidden", mode !== "signin");
        signupForm?.classList.toggle("hidden", mode !== "signup");
        forgotForm?.classList.toggle("hidden", mode !== "forgot");
        recoveryForm?.classList.toggle("hidden", mode !== "recovery");
        tabs?.classList.toggle("hidden", mode === "forgot" || mode === "recovery");

        document.querySelectorAll("#auth-mode-tabs .auth-tab-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.authTab === mode);
        });

        if (title) {
            if (mode === "signin") title.textContent = "Student Sign In";
            else if (mode === "signup") title.textContent = "Create Student Account";
            else if (mode === "forgot") title.textContent = "Reset Password";
            else if (mode === "recovery") title.textContent = "Set New Password";
        }
    }

    function openAuthModal(mode, message, alertType) {
        closeAllPanels();
        setAuthMode(mode || "signin");
        setAuthAlert(message || "", alertType);
        document.getElementById("ui-overlay")?.classList.add("open");
        document.getElementById("login-modal")?.classList.add("open");
    }

    function openLightbox(src, caption) {
        closeAllPanels();
        const img = document.getElementById("lightbox-img");
        const cap = document.getElementById("lightbox-caption");
        if (img) img.src = src;
        if (cap) cap.textContent = caption || "";
        document.getElementById("lightbox")?.classList.add("open");
    }

    function showOrderConfirmation(result) {
        const listEl = document.getElementById("order-tokens-list");
        const summaryEl = document.getElementById("order-summary-text");
        const gstEl = document.getElementById("order-gst-confirm");
        if (!listEl || !summaryEl) return;

        const created = result.orders || [];
        const hasVX = created.some((o) => o.shop_name === "Value Xpress");

        summaryEl.textContent = created.length > 1
            ? `${created.length} separate orders have been created atomically (one per shop). Pay cash at each shop counter when picking up.`
            : `Your order has been received. Pay cash at the counter when picking up.`;

        listEl.innerHTML = created.map((o) => `
            <div class="order-token-card">
                <div class="order-token-shop">${U.escapeHTML(o.shop_name)}</div>
                <strong class="order-token-num">${U.escapeHTML(o.order_number)}</strong>
                <div class="order-token-meta">${U.escapeHTML(String(o.item_count))} item(s) &bull; Total: <strong>${U.formatINR(o.total_amount)}</strong> &bull; Pending</div>
            </div>
        `).join("");

        if (gstEl) {
            gstEl.textContent = cfg.GST_NOTICE;
            gstEl.classList.toggle("hidden", !hasVX);
        }

        closeAllPanels();
        document.getElementById("ui-overlay")?.classList.add("open");
        document.getElementById("order-modal")?.classList.add("open");
    }

    function updateLoginButton(authState) {
        const btn = document.getElementById("login-btn");
        if (!btn) return;
        if (authState.user) {
            const first = Auth.getDisplayName();
            btn.textContent = `${first} (Logout)`;
            btn.title = `Signed in as ${authState.user.email || first}`;
        } else {
            btn.textContent = "Login";
            btn.title = "Sign in or create a student account";
        }
    }

    /* ============================================================
       Bind Shared Events
    ============================================================ */

    function bindSharedEvents() {
        document.getElementById("cart-btn")?.addEventListener("click", openCart);
        document.getElementById("close-cart-btn")?.addEventListener("click", closeAllPanels);
        document.getElementById("clear-cart-btn")?.addEventListener("click", () => {
            if (Cart.getCount() === 0) return;
            Cart.clearCart(false);
        });
        document.getElementById("place-order-btn")?.addEventListener("click", () => {
            Cart.checkout(
                () => openAuthModal("signin", "Please sign in or create an account to place your order.", "info"),
                (result) => showOrderConfirmation(result)
            );
        });

        document.getElementById("login-btn")?.addEventListener("click", async () => {
            if (Auth.getState().user) {
                await Auth.signOut();
                U.showToast("Signed out");
            } else {
                openAuthModal("signin");
            }
        });

        document.getElementById("close-login-btn")?.addEventListener("click", closeAllPanels);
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

        // Auth modal tabs
        document.querySelectorAll("#auth-mode-tabs .auth-tab-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                setAuthAlert("");
                setAuthMode(btn.dataset.authTab);
            });
        });

        document.getElementById("open-forgot-btn")?.addEventListener("click", () => {
            setAuthAlert("");
            const em = document.getElementById("signin-email")?.value.trim();
            if (em) document.getElementById("forgot-email").value = em;
            setAuthMode("forgot");
        });

        document.getElementById("back-to-signin-btn")?.addEventListener("click", () => {
            setAuthAlert("");
            setAuthMode("signin");
        });

        document.getElementById("resend-confirm-btn")?.addEventListener("click", async () => {
            const em = document.getElementById("signin-email")?.value.trim();
            const res = await Auth.resendConfirmation(em);
            setAuthAlert(res.message, res.ok ? "success" : "error");
        });

        // Sign In submit
        document.getElementById("signin-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            setAuthAlert("");
            const resendBtn = document.getElementById("resend-confirm-btn");
            resendBtn?.classList.add("hidden");

            const submitBtn = document.getElementById("signin-submit-btn");
            submitBtn.disabled = true;
            submitBtn.textContent = "Signing in...";

            const res = await Auth.signIn({
                email: document.getElementById("signin-email").value,
                password: document.getElementById("signin-password").value
            });

            submitBtn.disabled = false;
            submitBtn.textContent = "Sign In";

            if (!res.ok) {
                setAuthAlert(res.message, "error");
                if (res.needsConfirmation) resendBtn?.classList.remove("hidden");
                return;
            }

            closeAllPanels();
            U.showToast(res.message);
        });

        // Sign Up submit
        document.getElementById("signup-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            setAuthAlert("");
            const submitBtn = document.getElementById("signup-submit-btn");
            submitBtn.disabled = true;
            submitBtn.textContent = "Creating account...";

            const res = await Auth.signUp({
                fullName: document.getElementById("signup-name").value,
                studentId: document.getElementById("signup-student-id").value,
                email: document.getElementById("signup-email").value,
                password: document.getElementById("signup-password").value
            });

            submitBtn.disabled = false;
            submitBtn.textContent = "Create Account";

            if (!res.ok) {
                setAuthAlert(res.message, "error");
                return;
            }

            if (res.needsConfirmation) {
                setAuthAlert(res.message, "success");
                document.getElementById("signup-form").reset();
                return;
            }

            closeAllPanels();
            U.showToast(res.message);
        });

        // Forgot Password submit
        document.getElementById("forgot-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            setAuthAlert("");
            const submitBtn = document.getElementById("forgot-submit-btn");
            submitBtn.disabled = true;
            submitBtn.textContent = "Sending...";

            const res = await Auth.sendPasswordReset(document.getElementById("forgot-email").value);

            submitBtn.disabled = false;
            submitBtn.textContent = "Send Reset Link";
            setAuthAlert(res.message, res.ok ? "success" : "error");
        });

        // Recovery (Set New Password) submit
        document.getElementById("recovery-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            setAuthAlert("");
            const p1 = document.getElementById("recovery-password").value;
            const p2 = document.getElementById("recovery-confirm").value;
            if (p1.length < 8) {
                setAuthAlert("Password must be at least 8 characters long.", "error");
                return;
            }
            if (p1 !== p2) {
                setAuthAlert("Passwords do not match.", "error");
                return;
            }

            const submitBtn = document.getElementById("recovery-submit-btn");
            submitBtn.disabled = true;
            submitBtn.textContent = "Saving...";

            const res = await Auth.updatePassword(p1);
            submitBtn.disabled = false;
            submitBtn.textContent = "Save New Password";

            if (!res.ok) {
                setAuthAlert(res.message, "error");
                return;
            }

            document.getElementById("recovery-form").reset();
            closeAllPanels();
            U.showToast(res.message);
        });
    }

    /* ============================================================
       Homepage (index.html) - Dynamic Shops & Live Search
    ============================================================ */

    async function initHomePage() {
        const listEl = document.getElementById("shop-list");
        const searchInput = document.getElementById("shop-search");
        const emptyMsg = document.getElementById("no-shops-msg");
        if (!listEl) return;

        if (!sb) {
            listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>Could not connect to Supabase. Please check your internet connection and reload.</p></div>`;
            return;
        }

        listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="loading-spinner"></div><p>Loading campus shops...</p></div>`;

        let shopsRes = await sb.from("shops")
            .select("id, slug, name, description, image_url, contact_phone, is_open, is_active, display_order")
            .eq("is_active", true)
            .order("display_order", { ascending: true });

        // Backwards-compatible fallback if Migration 9 (is_active) has not been executed yet
        if (shopsRes.error && /is_active/i.test(shopsRes.error.message || "")) {
            shopsRes = await sb.from("shops")
                .select("id, slug, name, description, image_url, contact_phone, is_open, display_order")
                .order("display_order", { ascending: true });
        }

        const productsRes = await sb.from("products")
            .select("shop_id, name, category, is_available");

        if (shopsRes.error) {
            listEl.innerHTML = `
                <div class="empty-state" style="grid-column:1/-1;">
                    <p><strong>Could not load shops:</strong> ${U.escapeHTML(shopsRes.error.message)}</p>
                    <button type="button" class="btn-primary" id="retry-shops-btn" style="margin-top:12px;">Retry</button>
                </div>
            `;
            document.getElementById("retry-shops-btn")?.addEventListener("click", initHomePage);
            return;
        }

        const shops = (shopsRes.data || []).filter((s) => s.is_active !== false);
        const products = productsRes.data || [];

        const statsByShop = new Map();
        products.forEach((p) => {
            if (!statsByShop.has(p.shop_id)) {
                statsByShop.set(p.shop_id, { count: 0, avail: 0, keywords: [] });
            }
            const s = statsByShop.get(p.shop_id);
            s.count += 1;
            if (p.is_available) s.avail += 1;
            s.keywords.push(p.name, p.category);
        });

        listEl.innerHTML = shops.map((shop) => {
            const href = U.getShopPageHref(shop.slug, "") || "#";
            const imgSrc = U.resolveAssetPath(shop.image_url, "");
            const stat = statsByShop.get(shop.id) || { count: 0, avail: 0, keywords: [] };
            const searchHay = `${shop.name} ${shop.description || ""} ${stat.keywords.join(" ")}`.toLowerCase();
            const isVX = shop.slug === cfg.VALUE_XPRESS_SLUG;

            const imgHtml = imgSrc
                ? `<img src="${U.escapeHTML(imgSrc)}" alt="${U.escapeHTML(shop.name)}" loading="lazy">`
                : `<div class="shop-image-placeholder" style="height:220px; display:flex; align-items:center; justify-content:center; font-size:52px; background:#fff0e5;">&#127869;</div>`;

            return `
                <article class="shop-card ${shop.is_open ? "" : "shop-card-closed"}" data-search="${U.escapeHTML(searchHay)}">
                    <a href="${U.escapeHTML(href)}" class="shop-image-link">
                        ${imgHtml}
                        <span class="shop-number">Shop ${U.escapeHTML(shop.display_order)}</span>
                        <span class="shop-status-pill ${shop.is_open ? "pill-open" : "pill-closed"}">
                            ${shop.is_open ? "Open" : "Closed"}
                        </span>
                    </a>
                    <div class="shop-card-body">
                        <h3>${U.escapeHTML(shop.name)}</h3>
                        <p class="shop-tagline">${U.escapeHTML(shop.description || "Freshly prepared campus food.")}</p>
                        <div class="shop-meta">
                            <span class="meta-pill">${stat.avail} Available</span>
                            ${shop.contact_phone ? `<span class="meta-pill">&#128222; ${U.escapeHTML(shop.contact_phone)}</span>` : ""}
                            ${isVX ? `<span class="meta-pill meta-gst">+5% GST</span>` : ""}
                        </div>
                        <a href="${U.escapeHTML(href)}" class="view-menu-btn">${shop.is_open ? "View Menu" : "View Menu (Closed)"}</a>
                    </div>
                </article>
            `;
        }).join("");

        // Live shop + dish search
        if (searchInput) {
            const filter = () => {
                const q = searchInput.value.trim().toLowerCase();
                const cards = Array.from(listEl.querySelectorAll(".shop-card"));
                let visible = 0;
                cards.forEach((card) => {
                    const hay = card.getAttribute("data-search") || "";
                    const match = !q || hay.includes(q);
                    card.classList.toggle("hidden", !match);
                    if (match) visible += 1;
                });
                emptyMsg?.classList.toggle("hidden", visible > 0);
            };
            searchInput.addEventListener("input", filter);
        }
    }

    /* ============================================================
       Shop Page (shops/shop1..6.html) - Dynamic Menu & Switcher
    ============================================================ */

    function groupCategoryProducts(products) {
        // Group "(Regular)" and "(Large)" variants into a single card (like Value Xpress chai)
        const baseMap = new Map();
        const result = [];

        products.forEach((p) => {
            const match = p.name.match(/^(.+?)\s+\((Regular|Large)\)$/i);
            if (match) {
                const baseName = match[1].trim();
                const sizeLabel = match[2].charAt(0).toUpperCase() + match[2].slice(1).toLowerCase();
                const key = `${p.category}::${baseName.toLowerCase()}`;
                if (!baseMap.has(key)) {
                    const grouped = { type: "sized", baseName, variants: [] };
                    baseMap.set(key, grouped);
                    result.push(grouped);
                }
                baseMap.get(key).variants.push({ label: sizeLabel, product: p });
            } else {
                result.push({ type: "single", product: p });
            }
        });

        // Sort Regular before Large
        result.forEach((entry) => {
            if (entry.type === "sized") {
                entry.variants.sort((a, b) => (a.label === "Regular" ? -1 : b.label === "Regular" ? 1 : 0));
            }
        });

        return result;
    }

    function renderProductCard(entry, shop) {
        const shopClosed = !shop.is_open;

        if (entry.type === "sized") {
            const buttons = entry.variants.map(({ label, product }) => {
                const disabled = shopClosed || !product.is_available;
                const text = !product.is_available
                    ? `${label} • Sold Out`
                    : `${label} • ${U.formatINR(product.price)}`;
                return `
                    <button
                        type="button"
                        class="add-to-cart ${disabled ? "btn-disabled" : ""}"
                        data-product-id="${U.escapeHTML(product.id)}"
                        ${disabled ? "disabled" : ""}
                    >${U.escapeHTML(text)}</button>
                `;
            }).join("");

            const firstDesc = entry.variants.find((v) => v.product.description)?.product.description || "";
            return `
                <div class="menu-item-card has-sizes ${shopClosed ? "item-unavailable" : ""}" data-search="${U.escapeHTML(entry.baseName.toLowerCase())} ${U.escapeHTML(firstDesc.toLowerCase())}">
                    <div class="item-info">
                        <h4>${U.escapeHTML(entry.baseName)}</h4>
                        ${firstDesc ? `<span class="item-sub">${U.escapeHTML(firstDesc)}</span>` : ""}
                    </div>
                    <div class="size-buttons">${buttons}</div>
                </div>
            `;
        }

        const p = entry.product;
        const disabled = shopClosed || !p.is_available;
        const imgSrc = p.image_url ? U.resolveAssetPath(p.image_url, "../") : "";
        const btnText = shopClosed ? "Closed" : (!p.is_available ? "Sold Out" : "+ Add");

        return `
            <div class="menu-item-card ${imgSrc ? "has-thumb" : ""} ${disabled ? "item-unavailable" : ""}" data-search="${U.escapeHTML(`${p.name} ${p.description || ""}`.toLowerCase())}">
                ${imgSrc ? `<img class="menu-item-thumb" src="${U.escapeHTML(imgSrc)}" alt="${U.escapeHTML(p.name)}" loading="lazy">` : ""}
                <div class="item-info">
                    <h4>${U.escapeHTML(p.name)}</h4>
                    ${p.description ? `<span class="item-sub">${U.escapeHTML(p.description)}</span>` : ""}
                </div>
                <div class="item-action">
                    <span class="item-price">${U.formatINR(p.price)}</span>
                    <button
                        type="button"
                        class="add-to-cart ${disabled ? "btn-disabled" : ""}"
                        data-product-id="${U.escapeHTML(p.id)}"
                        ${disabled ? "disabled" : ""}
                    >${btnText}</button>
                </div>
            </div>
        `;
    }

    function renderMenuPhotos(slug, shopName) {
        const section = document.getElementById("menu-photo");
        const grid = document.getElementById("menu-photo-grid");
        const photos = (cfg.MENU_PHOTOS && cfg.MENU_PHOTOS[slug]) || [];
        if (!section || !grid) return;
        if (photos.length === 0) {
            section.classList.add("hidden");
            return;
        }

        grid.innerHTML = photos.map((photo) => {
            const src = U.resolveAssetPath(photo.src, "../");
            return `
                <div
                    class="menu-photo-card"
                    data-lightbox-src="${U.escapeHTML(src)}"
                    data-lightbox-caption="${U.escapeHTML(photo.caption)}"
                >
                    <img src="${U.escapeHTML(src)}" alt="${U.escapeHTML(shopName)} Menu Card" loading="lazy">
                    <div class="menu-photo-caption">${U.escapeHTML(photo.caption)} &mdash; Click to zoom</div>
                </div>
            `;
        }).join("");

        grid.querySelectorAll("[data-lightbox-src]").forEach((el) => {
            el.addEventListener("click", () => {
                openLightbox(el.getAttribute("data-lightbox-src"), el.getAttribute("data-lightbox-caption"));
            });
        });
    }

    async function initShopPage() {
        const slug = document.body.getAttribute("data-shop-slug")
            || new URLSearchParams(window.location.search).get("slug")
            || "";
        const heroEl = document.getElementById("shop-hero");
        const menuMount = document.getElementById("menu-dynamic-mount");
        const switcherEl = document.getElementById("shop-switcher-links");
        if (!slug || !menuMount) {
            if (menuMount) {
                menuMount.innerHTML = `<div class="empty-state"><p>Shop not specified. <a href="../index.html" style="color:var(--primary); font-weight:700;">Browse all shops</a></p></div>`;
            }
            return;
        }

        if (!sb) {
            menuMount.innerHTML = `<div class="empty-state"><p>Could not connect to Supabase. Please reload the page.</p></div>`;
            return;
        }

        menuMount.innerHTML = `<div class="empty-state"><div class="loading-spinner"></div><p>Loading live menu...</p></div>`;

        let shopsRes = await sb
            .from("shops")
            .select("id, slug, name, description, image_url, contact_phone, is_open, is_active, display_order")
            .order("display_order", { ascending: true });

        if (shopsRes.error && /is_active/i.test(shopsRes.error.message || "")) {
            shopsRes = await sb
                .from("shops")
                .select("id, slug, name, description, image_url, contact_phone, is_open, display_order")
                .order("display_order", { ascending: true });
        }

        if (shopsRes.error) {
            menuMount.innerHTML = `<div class="empty-state"><p>Could not load shop details: ${U.escapeHTML(shopsRes.error.message)}</p></div>`;
            return;
        }

        const allShopsRaw = shopsRes.data || [];
        const allShops = allShopsRaw.filter((s) => s.is_active !== false);
        const shop = allShopsRaw.find((s) => s.slug === slug);
        if (!shop || shop.is_active === false) {
            if (heroEl) {
                heroEl.innerHTML = `
                    <div class="shop-hero-inner">
                        <div class="shop-hero-info" style="grid-column: 1 / -1; text-align: center; padding: 20px 0;">
                            <div class="breadcrumb"><a href="../index.html">Home</a> &rsaquo; Shop Unavailable</div>
                            <h2>${shop ? U.escapeHTML(shop.name) : "Shop Not Found"}</h2>
                            <p>${shop ? "This shop is currently deactivated and not accepting orders. Past orders remain available in My Orders." : "The shop you requested could not be found."}</p>
                            <div class="shop-hero-actions" style="justify-content:center;">
                                <a href="../index.html" class="btn-primary">Back to Active Shops</a>
                            </div>
                        </div>
                    </div>
                `;
            }
            menuMount.innerHTML = `<div class="empty-state"><p>This shop is unavailable for ordering.</p></div>`;
            document.getElementById("menu-photo")?.classList.add("hidden");
            return;
        }

        currentShopRecord = shop;
        document.title = `${shop.name} - VIT Canteen`;

        // Render shop switcher bar
        if (switcherEl) {
            switcherEl.innerHTML = `<span class="shop-switcher-label">Shops:</span>` + allShops.map((s) => {
                const href = U.getShopPageHref(s.slug, "../");
                const shortLabel = (cfg.SHOP_SHORT_LABELS && cfg.SHOP_SHORT_LABELS[s.slug]) || s.name;
                return `<a href="${U.escapeHTML(href)}" class="switch-link ${s.slug === slug ? "active" : ""}">${U.escapeHTML(shortLabel)}${s.is_open ? "" : " (Closed)"}</a>`;
            }).join("");
        }

        // Load products for this shop
        const prodRes = await sb
            .from("products")
            .select("id, shop_id, name, description, price, category, image_url, is_available")
            .eq("shop_id", shop.id)
            .order("category", { ascending: true })
            .order("name", { ascending: true });

        if (prodRes.error) {
            menuMount.innerHTML = `<div class="empty-state"><p>Could not load menu: ${U.escapeHTML(prodRes.error.message)}</p></div>`;
            return;
        }

        const products = prodRes.data || [];
        shopProductsById = new Map(products.map((p) => [p.id, p]));
        const isVX = shop.slug === cfg.VALUE_XPRESS_SLUG;
        const availCount = products.filter((p) => p.is_available).length;

        const hasMenuPhotos = Boolean(cfg.MENU_PHOTOS && Array.isArray(cfg.MENU_PHOTOS[slug]) && cfg.MENU_PHOTOS[slug].length > 0);

        // Render hero
        if (heroEl) {
            const heroImg = U.resolveAssetPath(shop.image_url, "../");
            heroEl.innerHTML = `
                <div class="shop-hero-inner">
                    ${heroImg ? `<img class="shop-hero-image" src="${U.escapeHTML(heroImg)}" alt="${U.escapeHTML(shop.name)}">` : `<div class="shop-hero-image" style="display:flex; align-items:center; justify-content:center; font-size:48px; background:#fff0e5;">&#127869;</div>`}
                    <div class="shop-hero-info">
                        <div class="breadcrumb">
                            <a href="../index.html">Home</a> &rsaquo; Shop ${U.escapeHTML(shop.display_order)} &rsaquo; ${U.escapeHTML(shop.name)}
                        </div>
                        <h2>${U.escapeHTML(shop.name)}</h2>
                        <p>${U.escapeHTML(shop.description || "")}</p>
                        <div class="shop-hero-badges">
                            <span class="info-badge ${shop.is_open ? "badge-open" : "badge-closed"}">${shop.is_open ? "Open Now" : "Currently Closed"}</span>
                            <span class="info-badge">${availCount} / ${products.length} Available</span>
                            ${shop.contact_phone ? `<span class="info-badge">&#128222; ${U.escapeHTML(shop.contact_phone)}</span>` : ""}
                            ${isVX ? `<span class="info-badge gst-badge">5% GST Additional</span>` : ""}
                        </div>
                        <div class="shop-hero-actions">
                            <a href="#menu" class="btn-primary">Browse Menu</a>
                            ${hasMenuPhotos ? `<a href="#menu-photo" class="btn-outline">View Menu Card Photo</a>` : ""}
                        </div>
                    </div>
                </div>
            `;
        }

        const menuTitle = document.getElementById("menu-heading");
        if (menuTitle) menuTitle.textContent = `${shop.name} Menu`;

        // Closed / GST notices
        const closedBanner = document.getElementById("shop-closed-banner");
        if (closedBanner) {
            closedBanner.classList.toggle("hidden", shop.is_open);
        }
        const gstBanner = document.getElementById("shop-gst-banner");
        if (gstBanner) {
            gstBanner.textContent = cfg.GST_NOTICE;
            gstBanner.classList.toggle("hidden", !isVX);
        }

        // Group by category
        const catMap = new Map();
        products.forEach((p) => {
            const cat = p.category || "Menu";
            if (!catMap.has(cat)) catMap.set(cat, []);
            catMap.get(cat).push(p);
        });

        const categories = Array.from(catMap.keys());
        const tabsEl = document.getElementById("category-tabs");
        if (tabsEl) {
            tabsEl.innerHTML = `<button type="button" class="tab-btn active" data-filter="all">All (${products.length})</button>` +
                categories.map((cat) => {
                    const key = U.slugToCategoryKey(cat);
                    return `<button type="button" class="tab-btn" data-filter="${U.escapeHTML(key)}">${U.escapeHTML(cat)} (${catMap.get(cat).length})</button>`;
                }).join("");
        }

        if (products.length === 0) {
            menuMount.innerHTML = `<div class="empty-state"><p>No menu items are listed for this shop right now.</p></div>`;
        } else {
            menuMount.innerHTML = categories.map((cat) => {
                const key = U.slugToCategoryKey(cat);
                const entries = groupCategoryProducts(catMap.get(cat));
                const cardsHtml = entries.map((e) => renderProductCard(e, shop)).join("");
                return `
                    <div class="menu-category-block" data-category="${U.escapeHTML(key)}">
                        <h3 class="category-title">${U.escapeHTML(cat)}</h3>
                        <div class="menu-grid">${cardsHtml}</div>
                    </div>
                `;
            }).join("");
        }

        // Wire add-to-cart using real DB product IDs
        menuMount.addEventListener("click", (e) => {
            const btn = e.target.closest(".add-to-cart");
            if (!btn || btn.disabled) return;
            const pid = btn.getAttribute("data-product-id");
            const product = shopProductsById.get(pid);
            if (!product || !currentShopRecord) return;
            Cart.addItem(product, currentShopRecord);
        });

        // Wire category tabs + search
        const searchInput = document.getElementById("menu-search");
        const emptyMsg = document.getElementById("no-items-msg");

        const applyFilters = () => {
            const q = (searchInput?.value || "").trim().toLowerCase();
            const blocks = Array.from(menuMount.querySelectorAll(".menu-category-block"));
            let visibleTotal = 0;

            blocks.forEach((block) => {
                const catMatch = activeCategory === "all" || block.dataset.category === activeCategory;
                let visibleInBlock = 0;
                block.querySelectorAll(".menu-item-card").forEach((card) => {
                    const text = (card.dataset.search || card.textContent || "").toLowerCase();
                    const match = catMatch && (!q || text.includes(q));
                    card.classList.toggle("hidden", !match);
                    if (match) {
                        visibleInBlock += 1;
                        visibleTotal += 1;
                    }
                });
                block.classList.toggle("hidden", visibleInBlock === 0);
            });

            emptyMsg?.classList.toggle("hidden", visibleTotal > 0);
        };

        tabsEl?.addEventListener("click", (e) => {
            const btn = e.target.closest(".tab-btn");
            if (!btn) return;
            tabsEl.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activeCategory = btn.dataset.filter || "all";
            applyFilters();
        });

        searchInput?.addEventListener("input", applyFilters);

        // Original printed menu photos
        renderMenuPhotos(slug, shop.name);
    }

    /* ============================================================
       Public API & Bootstrap
    ============================================================ */

    window.VITCustomerApp = {
        openAuthModal,
        openCart
    };

    document.addEventListener("DOMContentLoaded", async () => {
        injectSharedUI();
        Cart.updateCartBadge();
        bindSharedEvents();

        Auth.onChange(updateLoginButton);

        await Auth.init({
            onRecovery: () => {
                openAuthModal("recovery", "Reset link verified! Please choose a new password.", "success");
            },
            onConfirmed: () => {
                U.showToast("Email verified! You are now signed in.");
            },
            onError: (params) => {
                openAuthModal("forgot", params.friendlyError, "error");
            }
        });

        const page = document.body.getAttribute("data-page");
        if (page === "home") {
            await initHomePage();
        } else if (page === "shop") {
            await initShopPage();
        } else if (page === "orders") {
            window.VITSiteOrders?.initOrdersPage();
        }
    });
})();
