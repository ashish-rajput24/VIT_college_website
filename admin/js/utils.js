/* ============================================================
   VIT Canteen Admin Dashboard - Shared Utilities
============================================================ */

(function () {
    "use strict";

    const cfg = window.VIT_ADMIN_CONFIG || {};
    const TIMEZONE = cfg.TIMEZONE || "Asia/Kolkata";

    const STATUS_META = Object.freeze({
        pending: { label: "Pending", cls: "badge-pending" },
        accepted: { label: "Accepted", cls: "badge-accepted" },
        preparing: { label: "Preparing", cls: "badge-preparing" },
        ready_for_pickup: { label: "Ready for Pickup", cls: "badge-ready" },
        completed: { label: "Completed", cls: "badge-completed" },
        rejected: { label: "Rejected", cls: "badge-rejected" },
        cancelled: { label: "Cancelled", cls: "badge-cancelled" }
    });

    function escapeHTML(val) {
        return String(val == null ? "" : val)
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
        const d = dateInput ? new Date(dateInput) : new Date();
        if (Number.isNaN(d.getTime())) return "";
        return new Intl.DateTimeFormat("en-CA", {
            timeZone: TIMEZONE,
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(d);
    }

    function getISTMonthKey(dateInput) {
        return getISTDateKey(dateInput).slice(0, 7);
    }

    function isTodayIST(dateInput) {
        return getISTDateKey(dateInput) === getISTDateKey(new Date());
    }

    function formatDateTimeIST(dateInput) {
        const d = new Date(dateInput);
        if (Number.isNaN(d.getTime())) return "—";
        return new Intl.DateTimeFormat("en-IN", {
            timeZone: TIMEZONE,
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true
        }).format(d);
    }

    function safeImageUrl(url) {
        if (!url || typeof url !== "string") return "";
        const t = url.trim();
        if (/^https?:\/\//i.test(t)) return t;
        if (t.startsWith("images/")) return "../" + t;
        if (t.startsWith("../images/")) return t;
        return "";
    }

    function getVendorLoginUrl() {
        const url = new URL("../vendor/login.html", window.location.href);
        url.search = "";
        url.hash = "";
        return url.toString();
    }

    function slugify(text) {
        return String(text || "")
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
    }

    function renderBarChart(container, rows, formatter) {
        if (!container) return;
        if (!rows || rows.length === 0) {
            container.innerHTML = `<div class="state-box" style="padding:20px;"><p>No data yet.</p></div>`;
            return;
        }
        const max = Math.max(...rows.map((r) => Number(r.value) || 0), 1);
        container.innerHTML = `<div class="bar-chart">` + rows.map((r) => {
            const pct = Math.max(2, Math.round(((Number(r.value) || 0) / max) * 100));
            const valText = formatter ? formatter(r.value, r) : String(r.value);
            return `
                <div class="bar-row">
                    <span class="bar-label" title="${escapeHTML(r.label)}">${escapeHTML(r.label)}</span>
                    <div class="bar-track"><div class="bar-fill" style="width:${r.value > 0 ? pct : 0}%;"></div></div>
                    <span class="bar-value">${escapeHTML(valText)}</span>
                </div>
            `;
        }).join("") + `</div>`;
    }

    function showToast(message, type) {
        const container = document.getElementById("toast-container");
        if (!container) return;
        const toast = document.createElement("div");
        toast.className = `toast toast-${type || "info"}`;
        toast.innerHTML = `<span>${escapeHTML(message)}</span><button type="button" class="toast-close">&times;</button>`;
        const close = () => {
            toast.classList.remove("show");
            setTimeout(() => toast.remove(), 220);
        };
        toast.querySelector(".toast-close").addEventListener("click", close);
        container.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add("show"));
        setTimeout(close, type === "error" ? 5000 : 3200);
    }

    async function uploadImageToFolder(file, folder) {
        const sb = window.vitAdminSupabase;
        if (!cfg.ALLOWED_IMAGE_TYPES.includes(file.type)) {
            throw new Error("Invalid file type. Allowed: JPEG, PNG, WEBP.");
        }
        if (file.size > cfg.MAX_IMAGE_BYTES) {
            throw new Error("File is too large. Maximum size is 5 MB.");
        }
        const extMap = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
        const ext = extMap[file.type] || "jpg";
        const id = (crypto && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        const path = `${folder}/${id}.${ext}`;
        const { error } = await sb.storage
            .from(cfg.PRODUCT_IMAGES_BUCKET)
            .upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
        if (error) throw new Error(`Upload failed: ${error.message}`);
        return sb.storage.from(cfg.PRODUCT_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl;
    }

    function csvEscape(v) {
        const s = String(v == null ? "" : v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    window.VITAdminUtils = {
        STATUS_META,
        escapeHTML,
        formatINR,
        getISTDateKey,
        getISTMonthKey,
        isTodayIST,
        formatDateTimeIST,
        safeImageUrl,
        getVendorLoginUrl,
        slugify,
        renderBarChart,
        showToast,
        uploadImageToFolder,
        csvEscape
    };
})();
