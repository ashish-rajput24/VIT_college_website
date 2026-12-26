/* ============================================================
   VIT Canteen Admin Dashboard - Products Management Module
============================================================ */

(function () {
    "use strict";

    const sb = window.vitAdminSupabase;
    const U = window.VITAdminUtils;

    let appState = null;
    let selectedFile = null;

    function getEl() {
        return {
            table: document.getElementById("admin-products-table"),
            countNote: document.getElementById("prod-count-note"),
            search: document.getElementById("prod-search"),
            shopFilter: document.getElementById("prod-shop-filter"),
            availFilter: document.getElementById("prod-avail-filter"),
            addBtn: document.getElementById("admin-add-product-btn"),
            modal: document.getElementById("product-modal"),
            title: document.getElementById("prod-modal-title"),
            form: document.getElementById("admin-product-form"),
            err: document.getElementById("prod-form-err"),
            editId: document.getElementById("prod-edit-id"),
            existingImg: document.getElementById("prod-existing-img"),
            shopId: document.getElementById("prod-shop-id"),
            name: document.getElementById("prod-name"),
            price: document.getElementById("prod-price"),
            category: document.getElementById("prod-category"),
            catList: document.getElementById("admin-cat-list"),
            desc: document.getElementById("prod-desc"),
            imgFile: document.getElementById("prod-img-file"),
            imgPreview: document.getElementById("prod-img-preview"),
            avail: document.getElementById("prod-available"),
            saveBtn: document.getElementById("save-prod-btn")
        };
    }

    function setErr(msg) {
        const { err } = getEl();
        if (!err) return;
        err.textContent = msg || "";
        err.classList.toggle("hidden", !msg);
    }

    function populateShopDropdowns() {
        const { shopFilter, shopId, catList } = getEl();
        const shops = appState.shops || [];
        const prev = shopFilter?.value || "all";

        if (shopFilter) {
            shopFilter.innerHTML = `<option value="all">All Shops (${shops.length})</option>` +
                shops.map((s) => `<option value="${U.escapeHTML(s.id)}">${U.escapeHTML(s.name)}</option>`).join("");
            if (prev === "all" || shops.some((s) => s.id === prev)) shopFilter.value = prev;
        }
        if (shopId) {
            shopId.innerHTML = shops.map((s) => `<option value="${U.escapeHTML(s.id)}">${U.escapeHTML(s.name)}</option>`).join("");
        }
        if (catList) {
            const cats = [...new Set((appState.products || []).map((p) => p.category).filter(Boolean))].sort();
            catList.innerHTML = cats.map((c) => `<option value="${U.escapeHTML(c)}"></option>`).join("");
        }
    }

    function render() {
        populateShopDropdowns();
        const el = getEl();
        if (!el.table) return;

        const shops = new Map((appState.shops || []).map((s) => [s.id, s.name]));
        const all = appState.products || [];
        const q = (el.search?.value || "").trim().toLowerCase();
        const sf = el.shopFilter?.value || "all";
        const af = el.availFilter?.value || "all";

        const filtered = all.filter((p) => {
            if (sf !== "all" && p.shop_id !== sf) return false;
            if (af === "available" && !p.is_available) return false;
            if (af === "unavailable" && p.is_available) return false;
            if (q && !`${p.name} ${p.category} ${p.description || ""} ${shops.get(p.shop_id) || ""}`.toLowerCase().includes(q)) return false;
            return true;
        });

        if (el.countNote) el.countNote.textContent = `Showing ${filtered.length} of ${all.length} product(s)`;

        if (filtered.length === 0) {
            el.table.innerHTML = `<div class="state-box"><p>No matching products found.</p></div>`;
            return;
        }

        const shown = filtered.slice(0, 200);
        el.table.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Product</th><th>Shop</th><th>Category</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
                    <tbody>
                        ${shown.map((p) => {
                            const src = U.safeImageUrl(p.image_url);
                            return `
                                <tr>
                                    <td>
                                        <div class="item-cell">
                                            ${src ? `<img class="thumb" src="${U.escapeHTML(src)}" alt="">` : `<span class="thumb-placeholder">&#127869;</span>`}
                                            <div>
                                                <strong>${U.escapeHTML(p.name)}</strong>
                                                <div style="font-size:12px; color:var(--muted); max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${U.escapeHTML(p.description || "—")}</div>
                                            </div>
                                        </div>
                                    </td>
                                    <td>${U.escapeHTML(shops.get(p.shop_id) || "—")}</td>
                                    <td><span class="badge-cat">${U.escapeHTML(p.category)}</span></td>
                                    <td class="price-cell">${U.formatINR(p.price)}</td>
                                    <td><span class="badge ${p.is_available ? "badge-active" : "badge-inactive"}">${p.is_available ? "Available" : "Sold Out"}</span></td>
                                    <td>
                                        <div class="row-actions">
                                            <button type="button" class="btn btn-secondary btn-sm edit-p-btn" data-id="${U.escapeHTML(p.id)}">Edit</button>
                                            <button type="button" class="btn btn-danger-outline btn-sm del-p-btn" data-id="${U.escapeHTML(p.id)}" data-name="${U.escapeHTML(p.name)}">Delete</button>
                                        </div>
                                    </td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
            ${filtered.length > 200 ? `<p class="helper-text" style="margin-top:8px;">Showing first 200 items — use search or shop filter to narrow down.</p>` : ""}
        `;
    }

    function openModal(product) {
        const el = getEl();
        setErr("");
        selectedFile = null;
        el.imgFile.value = "";
        populateShopDropdowns();

        if (product) {
            el.title.textContent = "Edit Product";
            el.editId.value = product.id;
            el.existingImg.value = product.image_url || "";
            el.shopId.value = product.shop_id;
            el.name.value = product.name;
            el.price.value = Number(product.price);
            el.category.value = product.category;
            el.desc.value = product.description || "";
            el.avail.checked = Boolean(product.is_available);
            const src = U.safeImageUrl(product.image_url);
            el.imgPreview.src = src;
            el.imgPreview.classList.toggle("hidden", !src);
        } else {
            el.title.textContent = "Add Product";
            el.editId.value = "";
            el.existingImg.value = "";
            el.name.value = "";
            el.price.value = "";
            el.category.value = "";
            el.desc.value = "";
            el.avail.checked = true;
            el.imgPreview.src = "";
            el.imgPreview.classList.add("hidden");
        }
        el.modal.classList.add("open");
    }

    async function handleSave(e) {
        e.preventDefault();
        setErr("");
        const el = getEl();
        const id = el.editId.value.trim();
        const shop_id = el.shopId.value;
        const name = el.name.value.trim();
        const price = Number(el.price.value);
        const category = el.category.value.trim();
        const description = el.desc.value.trim();
        const is_available = el.avail.checked;
        let image_url = el.existingImg.value.trim() || null;

        if (!shop_id || !name || !category || Number.isNaN(price) || price <= 0) {
            setErr("Shop, name, category, and positive price are required.");
            return;
        }

        el.saveBtn.disabled = true;
        el.saveBtn.textContent = "Saving...";
        try {
            if (selectedFile) {
                image_url = await U.uploadImageToFolder(selectedFile, shop_id);
            }
            const payload = { shop_id, name, price: Number(price.toFixed(2)), category, description, image_url, is_available };
            const { error } = id
                ? await sb.from("products").update(payload).eq("id", id)
                : await sb.from("products").insert(payload);

            if (error) {
                if (error.code === "23505") throw new Error(`"${name}" already exists in the selected shop.`);
                throw new Error(error.message);
            }

            el.modal.classList.remove("open");
            U.showToast(id ? `Updated "${name}"` : `Added "${name}"`, "success");
            await window.VITAdminApp.refreshAll();
        } catch (err) {
            setErr(err.message);
        } finally {
            el.saveBtn.disabled = false;
            el.saveBtn.textContent = "Save Product";
        }
    }

    function init(state) {
        appState = state;
        const el = getEl();

        el.addBtn.addEventListener("click", () => openModal(null));
        el.search.addEventListener("input", render);
        el.shopFilter.addEventListener("change", render);
        el.availFilter.addEventListener("change", render);
        el.form.addEventListener("submit", handleSave);

        el.imgFile.addEventListener("change", () => {
            const f = el.imgFile.files?.[0];
            if (!f) return;
            selectedFile = f;
            const r = new FileReader();
            r.onload = () => { el.imgPreview.src = r.result; el.imgPreview.classList.remove("hidden"); };
            r.readAsDataURL(f);
        });

        el.table.addEventListener("click", async (e) => {
            const edit = e.target.closest(".edit-p-btn");
            if (edit) {
                const p = appState.products.find((x) => x.id === edit.dataset.id);
                if (p) openModal(p);
                return;
            }
            const del = e.target.closest(".del-p-btn");
            if (del) {
                if (!window.confirm(`Delete "${del.dataset.name}" permanently? Historical order snapshots remain intact.`)) return;
                const { error } = await sb.from("products").delete().eq("id", del.dataset.id);
                if (error) { U.showToast(`Delete failed: ${error.message}`, "error"); return; }
                U.showToast(`Deleted "${del.dataset.name}"`, "success");
                await window.VITAdminApp.refreshAll();
            }
        });
    }

    window.VITAdminProducts = { init, render };
})();
