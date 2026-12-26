/* ============================================================
   VIT Canteen Vendor Dashboard - Shop Settings Module
   - Allows assigned vendor to toggle is_open and edit allowed
     storefront info (description, contact_phone, image_url).
   - Shop name, slug, ID, ownership, and role are locked by DB.
============================================================ */

(function () {
    "use strict";

    const sb = window.vitSupabase;
    const U = window.VITUtils;

    let appCtx = null;

    function getElements() {
        return {
            alertBox: document.getElementById("settings-alert"),
            openToggle: document.getElementById("settings-open-toggle"),
            openLabel: document.getElementById("settings-open-label"),
            openDesc: document.getElementById("settings-open-desc"),
            form: document.getElementById("shop-settings-form"),
            descInput: document.getElementById("shop-description"),
            phoneInput: document.getElementById("shop-phone"),
            imageInput: document.getElementById("shop-image-url"),
            saveBtn: document.getElementById("save-settings-btn"),
            previewImg: document.getElementById("settings-shop-img"),
            roName: document.getElementById("ro-shop-name"),
            roSlug: document.getElementById("ro-shop-slug"),
            roId: document.getElementById("ro-shop-id"),
            roRole: document.getElementById("ro-user-role"),
            roOrder: document.getElementById("ro-display-order")
        };
    }

    function showAlert(msg, type) {
        const { alertBox } = getElements();
        if (!alertBox) return;
        if (!msg) {
            alertBox.classList.add("hidden");
            alertBox.textContent = "";
        } else {
            alertBox.className = `alert alert-${type || "info"}`;
            alertBox.textContent = msg;
            alertBox.classList.remove("hidden");
        }
    }

    function syncShopStatusUI() {
        const isOpen = Boolean(appCtx.shop.is_open);
        const el = getElements();

        el.openToggle.checked = isOpen;
        el.openLabel.textContent = isOpen ? "Open" : "Closed";
        el.openDesc.textContent = isOpen
            ? "Customers can currently place orders from your shop."
            : "Ordering is paused. Customers will see your shop as closed.";

        // Update sidebar + topbar status pills
        ["sidebar-shop-pill", "topbar-shop-pill"].forEach((id) => {
            const pill = document.getElementById(id);
            if (!pill) return;
            pill.className = `status-pill ${isOpen ? "pill-open" : "pill-closed"}`;
            pill.innerHTML = `<span class="pill-dot"></span> ${isOpen ? "Open" : "Closed"}`;
        });

        window.VITDashboard.render(appCtx);
    }

    function renderSettings() {
        const el = getElements();
        const shop = appCtx.shop;

        el.descInput.value = shop.description || "";
        el.phoneInput.value = shop.contact_phone || "";
        el.imageInput.value = shop.image_url || "";
        el.roName.textContent = shop.name || "—";
        el.roSlug.textContent = shop.slug || "—";
        el.roId.textContent = shop.id || "—";
        el.roRole.textContent = appCtx.profile.role || "vendor";
        el.roOrder.textContent = `#${shop.display_order}`;

        const imgSrc = U.safeImageUrl(shop.image_url);
        if (imgSrc) {
            el.previewImg.src = imgSrc;
            el.previewImg.alt = shop.name;
            el.previewImg.classList.remove("hidden");
        } else {
            el.previewImg.classList.add("hidden");
        }

        syncShopStatusUI();
    }

    async function toggleShopOpen(nextState) {
        showAlert("");
        const el = getElements();
        const overviewBtn = document.getElementById("overview-toggle-shop-btn");
        el.openToggle.disabled = true;
        if (overviewBtn) overviewBtn.disabled = true;

        const { data, error } = await sb
            .from("shops")
            .update({ is_open: nextState })
            .eq("id", appCtx.shop.id)
            .select("id, slug, name, description, image_url, contact_phone, is_open, display_order")
            .single();

        el.openToggle.disabled = false;
        if (overviewBtn) overviewBtn.disabled = false;

        if (error) {
            el.openToggle.checked = !nextState;
            showAlert(`Could not update shop status: ${error.message}`, "error");
            U.showToast(`Failed to update shop status: ${error.message}`, "error");
            return;
        }

        appCtx.shop = data;
        syncShopStatusUI();
        U.showToast(`${appCtx.shop.name} is now ${nextState ? "OPEN" : "CLOSED"}`, "success");
    }

    async function handleSaveDetails(e) {
        e.preventDefault();
        showAlert("");
        const el = getElements();

        const description = el.descInput.value.trim();
        const contact_phone = el.phoneInput.value.trim() || null;
        const image_url = el.imageInput.value.trim() || null;

        if (image_url && !/^(https?:\/\/|images\/)/i.test(image_url)) {
            showAlert("Image URL must start with https://, http://, or images/.", "error");
            return;
        }

        el.saveBtn.disabled = true;
        el.saveBtn.textContent = "Saving...";

        const { data, error } = await sb
            .from("shops")
            .update({ description, contact_phone, image_url })
            .eq("id", appCtx.shop.id)
            .select("id, slug, name, description, image_url, contact_phone, is_open, display_order")
            .single();

        el.saveBtn.disabled = false;
        el.saveBtn.textContent = "Save Shop Details";

        if (error) {
            showAlert(`Could not save shop details: ${error.message}`, "error");
            return;
        }

        appCtx.shop = data;
        renderSettings();
        showAlert("Shop details saved successfully.", "success");
        U.showToast("Shop details updated", "success");
    }

    async function refreshShop() {
        const { data, error } = await sb
            .from("shops")
            .select("id, slug, name, description, image_url, contact_phone, is_open, display_order")
            .eq("id", appCtx.shop.id)
            .single();
        if (!error && data) {
            appCtx.shop = data;
            renderSettings();
        }
    }

    function init(ctx) {
        appCtx = ctx;
        const el = getElements();

        el.openToggle.addEventListener("change", () => toggleShopOpen(el.openToggle.checked));
        el.form.addEventListener("submit", handleSaveDetails);

        const overviewBtn = document.getElementById("overview-toggle-shop-btn");
        if (overviewBtn) {
            overviewBtn.addEventListener("click", () => toggleShopOpen(!appCtx.shop.is_open));
        }

        renderSettings();
    }

    window.VITSettings = {
        init,
        renderSettings,
        refreshShop,
        toggleShopOpen
    };
})();
