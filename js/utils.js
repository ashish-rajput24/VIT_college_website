/* ============================================================
   VIT Canteen Customer Website - Shared Utilities
   All links and image paths stay relative for both localhost
   and GitHub Pages (/VIT_college_website/).
============================================================ */

(function () {
    "use strict";

    const cfg = window.VIT_SITE_CONFIG || {};
    const TIMEZONE = cfg.TIMEZONE || "Asia/Kolkata";

    const STATUS_META = Object.freeze({
        pending: { label: "Pending", cls: "status-pending", step: 0 },
        accepted: { label: "Accepted", cls: "status-accepted", step: 1 },
        preparing: { label: "Preparing", cls: "status-preparing", step: 2 },
        ready_for_pickup: { label: "Ready for Pickup", cls: "status-ready", step: 3 },
        completed: { label: "Completed", cls: "status-completed", step: 4 },
        rejected: { label: "Rejected", cls: "status-rejected", step: -1 },
        cancelled: { label: "Cancelled", cls: "status-cancelled", step: -1 }
    });

    const PAYMENT_STATUS_META = Object.freeze({
        pending: { label: "Pay at Pickup", cls: "pay-pending" },
        paid: { label: "Paid", cls: "pay-paid" },
        refunded: { label: "Refunded", cls: "pay-muted" },
        void: { label: "Void", cls: "pay-muted" }
    });

    const ORDER_STEPS = Object.freeze([
        { key: "pending", label: "Pending" },
        { key: "accepted", label: "Accepted" },
        { key: "preparing", label: "Preparing" },
        { key: "ready_for_pickup", label: "Ready" },
        { key: "completed", label: "Completed" }
    ]);

    function escapeHTML(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function formatINR(amount) {
        const num = Number(amount);
        if (Number.isNaN(num)) return "₹0";
        return "₹" + num.toLocaleString("en-IN", {
            minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
            maximumFractionDigits: 2
        });
    }

    function formatDateTimeIST(dateInput) {
        const date = new Date(dateInput);
        if (Number.isNaN(date.getTime())) return "—";
        return new Intl.DateTimeFormat("en-IN", {
            timeZone: TIMEZONE,
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        }).format(date);
    }

    function getRootPrefix() {
        const attr = document.body?.getAttribute("data-root");
        if (attr !== null && attr !== undefined) return attr;
        return window.location.pathname.includes("/shops/") ? "../" : "";
    }

    function resolveAssetPath(path, rootPrefix) {
        if (!path || typeof path !== "string") return "";
        const trimmed = path.trim();
        if (/^https?:\/\//i.test(trimmed)) return trimmed;
        const prefix = rootPrefix !== undefined ? rootPrefix : getRootPrefix();
        if (trimmed.startsWith("../")) {
            return prefix === "" ? trimmed.slice(3) : trimmed;
        }
        return prefix + trimmed.replace(/^\/+/, "");
    }

    function getShopPageHref(slug, rootPrefix) {
        const prefix = rootPrefix !== undefined ? rootPrefix : getRootPrefix();
        const file = cfg.SHOP_PAGES && cfg.SHOP_PAGES[slug];
        if (file) {
            return prefix === "../" ? file : `shops/${file}`;
        }
        const safeSlug = encodeURIComponent(String(slug || ""));
        return prefix === "../" ? `shop.html?slug=${safeSlug}` : `shops/shop.html?slug=${safeSlug}`;
    }

    function getSiteRootUrl() {
        const prefix = getRootPrefix();
        const url = new URL(prefix + "index.html", window.location.href);
        url.search = "";
        url.hash = "";
        return url.toString();
    }

    function getCurrentCleanUrl() {
        const url = new URL(window.location.href);
        url.search = "";
        url.hash = "";
        return url.toString();
    }

    function slugToCategoryKey(cat) {
        return String(cat || "general")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "general";
    }

    let toastTimer = null;
    function showToast(message, type) {
        const toast = document.getElementById("toast");
        if (!toast) return;
        toast.textContent = message;
        toast.className = `toast show toast-${type || "default"}`;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, type === "error" ? 4200 : 2800);
    }

    function getFriendlyError(err, fallback) {
        if (!err) return fallback || "Something went wrong. Please try again.";
        const msg = typeof err === "string" ? err : (err.message || err.error_description || "");
        if (!msg) return fallback || "Something went wrong. Please try again.";
        return msg;
    }

    window.VITSiteUtils = {
        STATUS_META,
        PAYMENT_STATUS_META,
        ORDER_STEPS,
        escapeHTML,
        formatINR,
        formatDateTimeIST,
        getRootPrefix,
        resolveAssetPath,
        getShopPageHref,
        getSiteRootUrl,
        getCurrentCleanUrl,
        slugToCategoryKey,
        showToast,
        getFriendlyError
    };
})();
