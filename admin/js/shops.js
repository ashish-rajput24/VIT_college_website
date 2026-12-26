/* ============================================================
   VIT Canteen Admin Dashboard - Shop Management Module
   Handles creating shops, editing fields, open/closed toggles,
   and activate/deactivate (is_active) with graceful fallback.
============================================================ */

(function () {
    "use strict";

    const sb = window.vitAdminSupabase;
    const U = window.VITAdminUtils;

    let appState = null;
    let selectedFile = null;

    function getEl() {
        return {
            grid: document.getElementById("shops-grid-container"),
            addBtn: document.getElementById("add-shop-btn"),
            modal: document.getElementById("shop-modal"),
            title: document.getElementById("shop-modal-title"),
            form: document.getElementById("shop-form"),
            err: document.getElementById("shop-form-err"),
            editId: document.getElementById("shop-edit-id"),
            name: document.getElementById("shop-name"),
            slug: document.getElementById("shop-slug"),
            desc: document.getElementById("shop-desc"),
            phone: document.getElementById("shop-phone"),
            order: document.getElementById("shop-order"),
            imgUrl: document.getElementById("shop-image-url"),
            imgFile: document.getElementById("shop-image-file"),
            imgPreview: document.getElementById("shop-img-preview"),
            isOpen: document.getElementById("shop-is-open"),
            isActive: document.getElementById("shop-is-active"),
            saveBtn: document.getElementById("save-shop-btn")
        };
    }

    function setErr(msg) {
        const { err } = getEl();
        if (!err) return;
        err.textContent = msg || "";
        err.classList.toggle("hidden", !msg);
    }

    function render() {
        const { grid } = getEl();
        if (!grid) return;

        const shops = appState.shops || [];
        const products = appState.products || [];
        const orders = appState.orders || [];
        const assignments = appState.assignments || [];
        const hasIsActive = appState.hasIsActiveColumn;

        if (shops.length === 0) {
            grid.innerHTML = `<div class="state-box" style="grid-column:1/-1;"><p>No shops found. Click <strong>+ Add Shop</strong> to create one.</p></div>`;
            return;
        }

        grid.innerHTML = shops.map((s) => {
            const pCount = products.filter((p) => p.shop_id === s.id).length;
            const vCount = assignments.filter((a) => a.shop_id === s.id).length;
            const shopOrders = orders.filter((o) => o.shop_id === s.id);
            const rev = shopOrders
                .filter((o) => o.status !== "rejected" && o.status !== "cancelled")
                .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
            const isActive = s.is_active !== false;
            const imgSrc = U.safeImageUrl(s.image_url);

            return `
                <article class="admin-shop-card ${isActive ? "" : "is-inactive"}">
                    ${imgSrc ? `<img class="admin-shop-cover" src="${U.escapeHTML(imgSrc)}" alt="${U.escapeHTML(s.name)}">` : `<div class="admin-shop-cover-empty">&#127978;</div>`}
                    <div class="admin-shop-body">
                        <div class="admin-shop-title-row">
                            <div>
                                <h3 style="font-size:17px;">${U.escapeHTML(s.name)}</h3>
                                <div style="font-size:12px; color:var(--muted);"><code>${U.escapeHTML(s.slug)}</code> &bull; #${s.display_order}</div>
                            </div>
                            <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-end;">
                                <span class="badge ${isActive ? "badge-active" : "badge-inactive"}">${isActive ? "Active" : "Deactivated"}</span>
                                <span class="badge ${s.is_open ? "badge-open" : "badge-closed"}">${s.is_open ? "Open" : "Closed"}</span>
                            </div>
                        </div>

                        <p style="font-size:13px; color:var(--muted);">${U.escapeHTML(s.description || "No description")}</p>

                        <div class="admin-shop-stats">
                            <div><strong>${pCount}</strong><span>Items</span></div>
                            <div><strong>${vCount}</strong><span>Vendors</span></div>
                            <div><strong>${shopOrders.length}</strong><span>Orders</span></div>
                            <div><strong>${U.formatINR(rev)}</strong><span>Sales</span></div>
                        </div>

                        <div class="admin-shop-actions">
                            <button type="button" class="btn btn-secondary btn-sm edit-shop-btn" data-id="${U.escapeHTML(s.id)}">Edit</button>
                            <button type="button" class="btn btn-secondary btn-sm toggle-open-btn" data-id="${U.escapeHTML(s.id)}">${s.is_open ? "Set Closed" : "Set Open"}</button>
                            ${hasIsActive ? `<button type="button" class="btn ${isActive ? "btn-danger-outline" : "btn-success"} btn-sm toggle-active-btn" data-id="${U.escapeHTML(s.id)}">${isActive ? "Deactivate" : "Activate"}</button>` : ""}
                        </div>
                    </div>
                </article>
            `;
        }).join("");
    }

    const CORE_SHOP_SLUGS = new Set([
        "chatkor-chat-bhandar",
        "fruit-and-fruity-snacks-hub",
        "fruit-and-milkshakes",
        "mahajan-mess-and-snacks-centre",
        "parth-restaurant-and-dining-hall",
        "value-xpress"
    ]);

    function isSafeShopImageUrl(url) {
        if (!url) return true;
        if (url.includes("..") || url.includes("\\")) return false;
        if (/^https?:\/\//i.test(url)) {
            try {
                const parsed = new URL(url);
                return parsed.protocol === "https:" || parsed.protocol === "http:";
            } catch {
                return false;
            }
        }
        return /^images\/[A-Za-z0-9 _().&-]+$/i.test(url);
    }

    function openModal(shop) {
        const el = getEl();
        setErr("");
        selectedFile = null;
        el.imgFile.value = "";
        el.isActive.disabled = !appState.hasIsActiveColumn;

        if (shop) {
            const isCoreSlug = CORE_SHOP_SLUGS.has(shop.slug);
            el.title.textContent = "Edit Shop";
            el.editId.value = shop.id;
            el.name.value = shop.name || "";
            el.slug.value = shop.slug || "";
            el.slug.disabled = isCoreSlug;
            el.slug.title = isCoreSlug ? "Slug is locked for original static shop pages (shops/shop1–6.html)." : "";
            el.desc.value = shop.description || "";
            el.phone.value = shop.contact_phone || "";
            el.order.value = shop.display_order ?? 0;
            el.imgUrl.value = shop.image_url || "";
            el.isOpen.checked = Boolean(shop.is_open);
            el.isActive.checked = shop.is_active !== false;
            const src = U.safeImageUrl(shop.image_url);
            el.imgPreview.src = src;
            el.imgPreview.classList.toggle("hidden", !src);
        } else {
            el.title.textContent = "Add New Shop";
            el.editId.value = "";
            el.name.value = "";
            el.slug.value = "";
            el.slug.disabled = false;
            el.slug.title = "";
            el.desc.value = "";
            el.phone.value = "";
            el.order.value = (appState.shops?.length || 0) + 1;
            el.imgUrl.value = "";
            el.isOpen.checked = true;
            el.isActive.checked = true;
            el.imgPreview.src = "";
            el.imgPreview.classList.add("hidden");
        }
        el.modal.classList.add("open");
    }

    async function handleSave(e) {
        e.preventDefault();
        setErr("");
        const el = getEl();

        const editId = el.editId.value.trim();
        const existingShop = editId ? appState.shops.find((x) => x.id === editId) : null;
        const name = el.name.value.trim();
        const slug = (existingShop && CORE_SHOP_SLUGS.has(existingShop.slug))
            ? existingShop.slug
            : el.slug.value.trim().toLowerCase();
        const description = el.desc.value.trim();
        const contact_phone = el.phone.value.trim() || null;
        const display_order = Math.max(0, parseInt(el.order.value, 10) || 0);
        let image_url = el.imgUrl.value.trim() || null;

        if (!name) { setErr("Shop name is required."); return; }
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
            setErr("Slug must use lowercase letters, numbers, and single hyphens only (e.g. south-express).");
            return;
        }
        if (image_url && !isSafeShopImageUrl(image_url)) {
            setErr("Unsafe image URL. Use an https:// URL or a safe images/<filename> path without '..' traversal.");
            return;
        }

        el.saveBtn.disabled = true;
        el.saveBtn.textContent = "Saving...";

        try {
            if (selectedFile) {
                image_url = await U.uploadImageToFolder(selectedFile, "shops");
            }

            const payload = {
                name,
                slug,
                description,
                contact_phone,
                display_order,
                image_url,
                is_open: el.isOpen.checked
            };
            if (appState.hasIsActiveColumn) {
                payload.is_active = el.isActive.checked;
            }

            let error = null;
            if (editId) {
                ({ error } = await sb.from("shops").update(payload).eq("id", editId));
            } else {
                ({ error } = await sb.from("shops").insert(payload));
            }

            if (error) {
                if (error.code === "23505") throw new Error("A shop with that name or URL slug already exists.");
                throw new Error(error.message);
            }

            el.modal.classList.remove("open");
            U.showToast(editId ? `Updated "${name}"` : `Created shop "${name}" — now live on customer website!`, "success");
            await window.VITAdminApp.refreshAll();
        } catch (err) {
            setErr(err.message || "Could not save shop.");
        } finally {
            el.saveBtn.disabled = false;
            el.saveBtn.textContent = "Save Shop";
        }
    }

    async function toggleField(shopId, field, nextValue, confirmMsg) {
        if (confirmMsg && !window.confirm(confirmMsg)) return;
        const { error } = await sb.from("shops").update({ [field]: nextValue }).eq("id", shopId);
        if (error) {
            U.showToast(`Update failed: ${error.message}`, "error");
            return;
        }
        U.showToast("Shop status updated", "success");
        await window.VITAdminApp.refreshAll();
    }

    function init(state) {
        appState = state;
        const el = getEl();

        el.addBtn.addEventListener("click", () => openModal(null));
        el.form.addEventListener("submit", handleSave);

        el.name.addEventListener("input", () => {
            if (!el.editId.value) el.slug.value = U.slugify(el.name.value);
        });

        el.imgFile.addEventListener("change", () => {
            const f = el.imgFile.files?.[0];
            if (!f) return;
            selectedFile = f;
            const r = new FileReader();
            r.onload = () => {
                el.imgPreview.src = r.result;
                el.imgPreview.classList.remove("hidden");
            };
            r.readAsDataURL(f);
        });

        el.grid.addEventListener("click", (e) => {
            const edit = e.target.closest(".edit-shop-btn");
            if (edit) {
                const s = appState.shops.find((x) => x.id === edit.dataset.id);
                if (s) openModal(s);
                return;
            }
            const openBtn = e.target.closest(".toggle-open-btn");
            if (openBtn) {
                const s = appState.shops.find((x) => x.id === openBtn.dataset.id);
                if (s) toggleField(s.id, "is_open", !s.is_open);
                return;
            }
            const actBtn = e.target.closest(".toggle-active-btn");
            if (actBtn) {
                const s = appState.shops.find((x) => x.id === actBtn.dataset.id);
                if (!s) return;
                const next = s.is_active === false;
                const msg = next
                    ? `Activate "${s.name}" so it appears on the customer website?`
                    : `Deactivate "${s.name}"? It will be hidden from the customer homepage & search and blocked from new orders. Past orders and products remain intact.`;
                toggleField(s.id, "is_active", next, msg);
            }
        });
    }

    window.VITAdminShops = { init, render };
})();
