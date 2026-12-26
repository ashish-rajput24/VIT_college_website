/* ============================================================
   VIT Canteen Admin Dashboard - Main App Bootstrapper
============================================================ */

(function () {
    "use strict";

    const sb = window.vitAdminSupabase;
    const U = window.VITAdminUtils;

    const VIEW_TITLES = {
        overview: "Overview",
        shops: "Shops",
        vendors: "Vendors",
        products: "Products",
        orders: "Orders",
        customers: "Customers",
        reports: "Reports"
    };

    const state = {
        user: null,
        profile: null,
        hasIsActiveColumn: true,
        shops: [],
        products: [],
        orders: [],
        profiles: [],
        assignments: []
    };

    let rtChannel = null;

    function switchView(view) {
        if (!VIEW_TITLES[view]) return;
        document.querySelectorAll(".nav-item[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
        document.querySelectorAll(".view-section").forEach((s) => s.classList.toggle("active", s.id === `view-${view}`));
        document.getElementById("topbar-title").textContent = VIEW_TITLES[view];
        closeSidebar();
        window.location.hash = view;
    }

    function openSidebar() {
        document.getElementById("sidebar")?.classList.add("open");
        document.getElementById("sidebar-backdrop")?.classList.add("open");
    }

    function closeSidebar() {
        document.getElementById("sidebar")?.classList.remove("open");
        document.getElementById("sidebar-backdrop")?.classList.remove("open");
    }

    function setRealtimePill(mode) {
        const pill = document.getElementById("realtime-pill");
        if (!pill) return;
        if (mode === "live") {
            pill.className = "status-pill pill-live";
            pill.innerHTML = `<span class="pill-dot"></span> Live`;
        } else if (mode === "wait") {
            pill.className = "status-pill pill-connecting";
            pill.innerHTML = `<span class="pill-dot"></span> Connecting...`;
        } else {
            pill.className = "status-pill pill-offline";
            pill.innerHTML = `<span class="pill-dot"></span> Offline`;
        }
    }

    function startRealtime() {
        stopRealtime();
        if (!sb) return;
        setRealtimePill("wait");
        rtChannel = sb
            .channel("admin-orders-all")
            .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, async (payload) => {
                if (payload.eventType === "INSERT" && payload.new) {
                    U.showToast(`New order: ${payload.new.order_number || ""}`, "info");
                }
                await refreshAll({ silent: true });
            })
            .subscribe((status) => {
                if (status === "SUBSCRIBED") setRealtimePill("live");
                else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setRealtimePill("off");
                else setRealtimePill("wait");
            });
    }

    function stopRealtime() {
        if (rtChannel && sb) {
            sb.removeChannel(rtChannel);
            rtChannel = null;
        }
        setRealtimePill("off");
    }

    function renderAll() {
        document.getElementById("migration-banner")?.classList.toggle("hidden", state.hasIsActiveColumn);
        window.VITAdminOverview.render(state);
        window.VITAdminShops.render();
        window.VITAdminVendors.render();
        window.VITAdminProducts.render();
        window.VITAdminOrders.render();
        window.VITAdminCustomers.render();
        window.VITAdminReports.render();
    }

    async function refreshAll(options) {
        const opts = options || {};
        try {
            let shopsRes = await sb
                .from("shops")
                .select("id, slug, name, description, image_url, contact_phone, is_open, is_active, display_order, created_at")
                .order("display_order", { ascending: true });

            if (shopsRes.error && /is_active/i.test(shopsRes.error.message || "")) {
                state.hasIsActiveColumn = false;
                shopsRes = await sb
                    .from("shops")
                    .select("id, slug, name, description, image_url, contact_phone, is_open, display_order, created_at")
                    .order("display_order", { ascending: true });
            } else {
                state.hasIsActiveColumn = true;
            }

            const [prodRes, ordRes, profRes, assignRes] = await Promise.all([
                sb.from("products").select("id, shop_id, name, description, price, category, image_url, is_available, created_at").order("category").order("name"),
                sb.from("orders").select("id, order_number, customer_id, shop_id, total_amount, status, payment_method, payment_status, created_at, updated_at, order_items(id, product_id, product_name_snapshot, unit_price_snapshot, quantity, subtotal)").order("created_at", { ascending: false }).limit(500),
                sb.from("profiles").select("id, full_name, student_id, email, role, created_at").order("created_at", { ascending: false }),
                sb.from("shop_vendors").select("id, shop_id, vendor_id, assigned_by, created_at")
            ]);

            if (shopsRes.error) throw shopsRes.error;
            if (prodRes.error) throw prodRes.error;
            if (ordRes.error) throw ordRes.error;
            if (profRes.error) throw profRes.error;
            if (assignRes.error) throw assignRes.error;

            state.shops = shopsRes.data || [];
            state.products = prodRes.data || [];
            state.orders = ordRes.data || [];
            state.profiles = profRes.data || [];
            state.assignments = assignRes.data || [];

            renderAll();
        } catch (err) {
            if (!opts.silent) U.showToast(`Refresh failed: ${err.message}`, "error");
        }
    }

    function bindEvents() {
        document.querySelectorAll(".nav-item[data-view]").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
        document.querySelectorAll("[data-jump]").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.jump)));

        document.getElementById("menu-toggle-btn")?.addEventListener("click", openSidebar);
        document.getElementById("sidebar-close-btn")?.addEventListener("click", closeSidebar);
        document.getElementById("sidebar-backdrop")?.addEventListener("click", closeSidebar);

        document.getElementById("logout-btn")?.addEventListener("click", () => window.VITAdminAuth.signOutAdmin("You have been signed out."));
        document.getElementById("global-refresh-btn")?.addEventListener("click", async () => {
            await refreshAll();
            U.showToast("All data refreshed", "info");
        });

        document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => {
            document.getElementById(b.dataset.close)?.classList.remove("open");
        }));
        document.querySelectorAll(".modal-overlay").forEach((o) => o.addEventListener("click", (e) => {
            if (e.target === o) o.classList.remove("open");
        }));
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                document.querySelectorAll(".modal-overlay.open").forEach((m) => m.classList.remove("open"));
                closeSidebar();
            }
        });

        if (sb) {
            sb.auth.onAuthStateChange((event) => {
                if (event === "PASSWORD_RECOVERY") {
                    stopRealtime();
                    window.location.replace("login.html?mode=recovery");
                } else if (event === "SIGNED_OUT") {
                    stopRealtime();
                    window.location.replace("login.html?reason=" + encodeURIComponent("Your session has ended."));
                }
            });
        }
        window.addEventListener("beforeunload", stopRealtime);
    }

    async function bootstrap() {
        const cb = window.VITAdminAuth.parseAuthCallbackParams();
        if (cb.hasError || cb.isRecovery) {
            window.location.replace("login.html" + window.location.search + window.location.hash);
            return;
        }

        const auth = await window.VITAdminAuth.verifyAdminAccess();
        if (!auth.ok) {
            if (auth.code !== "unauthenticated" && sb) await sb.auth.signOut().catch(() => {});
            window.location.replace("login.html?reason=" + encodeURIComponent(auth.message));
            return;
        }

        state.user = auth.user;
        state.profile = auth.profile;

        document.getElementById("sidebar-admin-name").textContent = state.profile.full_name || "Administrator";
        document.getElementById("sidebar-admin-email").textContent = state.profile.email || state.user.email || "";

        window.VITAdminShops.init(state);
        window.VITAdminVendors.init(state);
        window.VITAdminProducts.init(state);
        window.VITAdminOrders.init(state);
        window.VITAdminCustomers.init(state);
        window.VITAdminReports.init(state);
        bindEvents();

        const hash = (window.location.hash || "").replace("#", "");
        if (VIEW_TITLES[hash]) switchView(hash);

        document.getElementById("boot-screen").classList.add("hidden");
        document.getElementById("app-shell").classList.remove("hidden");

        await refreshAll();
        startRealtime();
    }

    window.VITAdminApp = { refreshAll, stopRealtime };
    document.addEventListener("DOMContentLoaded", bootstrap);
})();
