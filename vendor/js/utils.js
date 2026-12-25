/* ============================================================
   VIT Canteen Vendor Dashboard - Shared Utilities
============================================================ */

(function () {
    "use strict";

    const TIMEZONE = (window.VIT_CONFIG && window.VIT_CONFIG.TIMEZONE) || "Asia/Kolkata";

    const STATUS_META = Object.freeze({
        pending: { label: "Pending", badgeClass: "badge-pending" },
        accepted: { label: "Accepted", badgeClass: "badge-accepted" },
        preparing: { label: "Preparing", badgeClass: "badge-preparing" },
        ready_for_pickup: { label: "Ready for Pickup", badgeClass: "badge-ready" },
        completed: { label: "Completed", badgeClass: "badge-completed" },
        rejected: { label: "Rejected", badgeClass: "badge-rejected" },
        cancelled: { label: "Cancelled", badgeClass: "badge-cancelled" }
    });

    const PAYMENT_STATUS_META = Object.freeze({
        pending: { label: "Unpaid (COP)", badgeClass: "pay-pending" },
        paid: { label: "Paid", badgeClass: "pay-paid" },
        refunded: { label: "Refunded", badgeClass: "pay-muted" },
        void: { label: "Void", badgeClass: "pay-muted" }
    });

    // Matches private.enforce_order_update_rules() in Postgres
    const ALLOWED_TRANSITIONS = Object.freeze({
        pending: ["accepted", "rejected"],
        accepted: ["preparing", "rejected"],
        preparing: ["ready_for_pickup"],
        ready_for_pickup: ["completed"],
        completed: [],
        rejected: [],
        cancelled: []
    });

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

    function getISTDateKey(dateInput) {
        const date = dateInput ? new Date(dateInput) : new Date();
        if (Number.isNaN(date.getTime())) return "";
        return new Intl.DateTimeFormat("en-CA", {
            timeZone: TIMEZONE,
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(date);
    }

    function isTodayIST(dateInput) {
        return getISTDateKey(dateInput) === getISTDateKey(new Date());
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

    function formatTimeIST(dateInput) {
        const date = new Date(dateInput);
        if (Number.isNaN(date.getTime())) return "—";
        return new Intl.DateTimeFormat("en-IN", {
            timeZone: TIMEZONE,
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        }).format(date);
    }

    function shortRef(uuid) {
        if (!uuid || typeof uuid !== "string") return "—";
        return uuid.slice(0, 8).toUpperCase();
    }

    function safeImageUrl(url) {
        if (!url || typeof url !== "string") return "";
        const trimmed = url.trim();
        if (/^https?:\/\//i.test(trimmed)) return trimmed;
        if (trimmed.startsWith("images/")) return "../" + trimmed;
        if (trimmed.startsWith("../images/")) return trimmed;
        return "";
    }

    let toastSeq = 0;
    function showToast(message, type) {
        const container = document.getElementById("toast-container");
        if (!container) return;

        const kind = type || "info";
        const toast = document.createElement("div");
        toast.className = `toast toast-${kind}`;
        toast.setAttribute("role", kind === "error" ? "alert" : "status");
        toast.dataset.toastId = String(++toastSeq);
        toast.innerHTML = `
            <span class="toast-text">${escapeHTML(message)}</span>
            <button type="button" class="toast-close" aria-label="Dismiss">&times;</button>
        `;

        const dismiss = () => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 220);
        };

        toast.querySelector(".toast-close").addEventListener("click", dismiss);
        container.appendChild(toast);

        requestAnimationFrame(() => toast.classList.add("show"));
        setTimeout(dismiss, kind === "error" ? 5000 : 3200);
    }

    function getErrorMessage(err, fallback) {
        if (!err) return fallback || "Something went wrong.";
        if (typeof err === "string") return err;
        return err.message || err.error_description || fallback || "Something went wrong.";
    }

    function playNotificationChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(660, ctx.currentTime);
            osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.36);
        } catch {
            // Audio autoplay may be blocked until user interaction
        }
    }

    window.VITUtils = {
        STATUS_META,
        PAYMENT_STATUS_META,
        ALLOWED_TRANSITIONS,
        escapeHTML,
        formatINR,
        getISTDateKey,
        isTodayIST,
        formatDateTimeIST,
        formatTimeIST,
        shortRef,
        safeImageUrl,
        showToast,
        getErrorMessage,
        playNotificationChime
    };
})();
