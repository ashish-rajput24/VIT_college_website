/* ============================================================
   VIT Canteen Vendor Dashboard - Main App Bootstrapper
============================================================ */

(function () {
    "use strict";

    const VIEW_TITLES = {
        overview: "Overview",
        orders: "Orders",
        menu: "Menu Management",
        settings: "Shop Settings"
    };

    const state = {
        user: null,
        profile: null,
        shop: null,
        products: [],
        orders: []
    };

    function switchView(viewName) {
        if (!VIEW_TITLES[viewName]) return;

        document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.view === viewName);
        });

        document.querySelectorAll(".view-section").forEach((sec) => {
            sec.classList.toggle("active", sec.id === `view-${viewName}`);
        });

        const titleEl = document.getElementById("topbar-title");
        if (titleEl) titleEl.textContent = VIEW_TITLES[viewName];

        closeMobileSidebar();
        window.location.hash = viewName;
    }

    function openMobileSidebar() {
        document.getElementById("sidebar")?.classList.add("open");
        document.getElementById("sidebar-backdrop")?.classList.add("open");
    }

    function closeMobileSidebar() {
        document.getElementById("sidebar")?.classList.remove("open");
        document.getElementById("sidebar-backdrop")?.classList.remove("open");
    }

    function bindGlobalEvents() {
        document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
            btn.addEventListener("click", () => switchView(btn.dataset.view));
        });

        document.querySelectorAll("[data-jump-view]").forEach((btn) => {
            btn.addEventListener("click", () => switchView(btn.dataset.jumpView));
        });

        document.getElementById("menu-toggle-btn")?.addEventListener("click", openMobileSidebar);
        document.getElementById("sidebar-close-btn")?.addEventListener("click", closeMobileSidebar);
        document.getElementById("sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);

        document.getElementById("logout-btn")?.addEventListener("click", () => {
            window.VITAuth.signOutVendor("You have been signed out.");
        });

        document.getElementById("topbar-refresh-btn")?.addEventListener("click", async () => {
            const btn = document.getElementById("topbar-refresh-btn");
            if (btn) btn.disabled = true;
            await Promise.all([
                window.VITSettings.refreshShop(),
                window.VITMenu.loadProducts(),
                window.VITOrders.loadOrders({ silent: true })
            ]);
            if (btn) btn.disabled = false;
            window.VITUtils.showToast("Dashboard refreshed", "info");
        });

        // Close modals on overlay click, close buttons, or Escape
        document.querySelectorAll("[data-close-modal]").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.getElementById(btn.dataset.closeModal)?.classList.remove("open");
            });
        });

        document.querySelectorAll(".modal-overlay").forEach((overlay) => {
            overlay.addEventListener("click", (e) => {
                if (e.target === overlay) overlay.classList.remove("open");
            });
        });

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                document.querySelectorAll(".modal-overlay.open").forEach((m) => m.classList.remove("open"));
                closeMobileSidebar();
            }
        });

        // Keep session guarded and forward password recovery links to login.html
        if (window.vitSupabase) {
            window.vitSupabase.auth.onAuthStateChange((event) => {
                if (event === "PASSWORD_RECOVERY") {
                    window.VITRealtime.stop();
                    window.location.replace("login.html?mode=recovery");
                    return;
                }
                if (event === "SIGNED_OUT") {
                    window.VITRealtime.stop();
                    window.location.replace("login.html?reason=" + encodeURIComponent("Your session has ended. Please sign in again."));
                }
            });
        }
    }

    async function bootstrap() {
        // Forward any password recovery callback or auth error straight to login.html
        const callbackState = window.VITAuth.parseAuthCallbackParams();
        if (callbackState.hasError || callbackState.isRecovery) {
            window.location.replace("login.html" + window.location.search + window.location.hash);
            return;
        }

        const bootScreen = document.getElementById("boot-screen");
        const appShell = document.getElementById("app-shell");

        const auth = await window.VITAuth.verifyVendorAccess();
        if (!auth.ok) {
            if (auth.code !== "unauthenticated" && window.vitSupabase) {
                await window.vitSupabase.auth.signOut().catch(() => {});
            }
            window.location.replace("login.html?reason=" + encodeURIComponent(auth.message));
            return;
        }

        state.user = auth.user;
        state.profile = auth.profile;
        state.shop = auth.shop;

        // Populate identity chrome
        document.title = `${state.shop.name} - Vendor Dashboard`;
        document.getElementById("sidebar-shop-name").textContent = state.shop.name;
        document.getElementById("topbar-shop-name").textContent = state.shop.name;
        document.getElementById("sidebar-user-name").textContent = state.profile.full_name || "Vendor";
        document.getElementById("sidebar-user-email").textContent = state.profile.email || state.user.email || "";

        // Initialize feature modules
        window.VITMenu.init(state);
        window.VITOrders.init(state);
        window.VITSettings.init(state);
        bindGlobalEvents();

        // Restore view from URL hash if valid
        const initialHash = (window.location.hash || "").replace("#", "");
        if (VIEW_TITLES[initialHash]) {
            switchView(initialHash);
        }

        // Reveal app shell and load live Supabase data
        bootScreen.classList.add("hidden");
        appShell.classList.remove("hidden");

        await Promise.all([
            window.VITMenu.loadProducts(),
            window.VITOrders.loadOrders()
        ]);

        // Start live Realtime subscription for incoming orders
        window.VITRealtime.start(state.shop.id);
    }

    document.addEventListener("DOMContentLoaded", bootstrap);
})();
