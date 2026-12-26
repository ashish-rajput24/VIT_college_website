/* ============================================================
   VIT Canteen Vendor Dashboard - Menu Management Module
   - CRUD scoped to vendor's assigned shop (enforced by RLS)
   - Supabase Storage image uploads under product-images/<shop_id>/
   - Search, category filter, availability toggle, delete confirm
============================================================ */

(function () {
    "use strict";

    const sb = window.vitSupabase;
    const cfg = window.VIT_CONFIG;
    const U = window.VITUtils;

    let appCtx = null;
    let pendingDeleteId = null;
    let selectedFile = null;
    let imageRemoved = false;

    function getElements() {
        return {
            errorBox: document.getElementById("menu-error"),
            tableContainer: document.getElementById("menu-table-container"),
            countSummary: document.getElementById("menu-count-summary"),
            searchInput: document.getElementById("menu-search"),
            categoryFilter: document.getElementById("menu-category-filter"),
            availFilter: document.getElementById("menu-availability-filter"),
            addBtn: document.getElementById("add-product-btn"),
            productModal: document.getElementById("product-modal"),
            productModalTitle: document.getElementById("product-modal-title"),
            productForm: document.getElementById("product-form"),
            productFormError: document.getElementById("product-form-error"),
            productId: document.getElementById("product-id"),
            productExistingImage: document.getElementById("product-existing-image"),
            productName: document.getElementById("product-name"),
            productPrice: document.getElementById("product-price"),
            productCategory: document.getElementById("product-category"),
            categoryOptions: document.getElementById("category-options"),
            productDesc: document.getElementById("product-description"),
            productAvailable: document.getElementById("product-available"),
            imageFile: document.getElementById("product-image-file"),
            imagePreview: document.getElementById("product-image-preview"),
            imagePlaceholder: document.getElementById("product-image-placeholder"),
            removeImageBtn: document.getElementById("remove-image-btn"),
            saveBtn: document.getElementById("save-product-btn"),
            deleteModal: document.getElementById("delete-modal"),
            deleteProductName: document.getElementById("delete-product-name"),
            confirmDeleteBtn: document.getElementById("confirm-delete-btn")
        };
    }

    function showError(msg) {
        const { errorBox } = getElements();
        if (!errorBox) return;
        if (!msg) {
            errorBox.classList.add("hidden");
            errorBox.textContent = "";
        } else {
            errorBox.textContent = msg;
            errorBox.classList.remove("hidden");
        }
    }

    function setFormError(msg) {
        const { productFormError } = getElements();
        if (!productFormError) return;
        if (!msg) {
            productFormError.classList.add("hidden");
            productFormError.textContent = "";
        } else {
            productFormError.textContent = msg;
            productFormError.classList.remove("hidden");
        }
    }

    function populateCategories(products) {
        const { categoryFilter, categoryOptions } = getElements();
        const prevValue = categoryFilter ? categoryFilter.value : "all";
        const categories = [...new Set((products || []).map((p) => p.category).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b));

        if (categoryFilter) {
            categoryFilter.innerHTML = `<option value="all">All Categories (${categories.length})</option>` +
                categories.map((c) => `<option value="${U.escapeHTML(c)}">${U.escapeHTML(c)}</option>`).join("");
            if (prevValue === "all" || categories.includes(prevValue)) {
                categoryFilter.value = prevValue;
            }
        }

        if (categoryOptions) {
            categoryOptions.innerHTML = categories
                .map((c) => `<option value="${U.escapeHTML(c)}"></option>`)
                .join("");
        }
    }

    function getFilteredProducts() {
        const { searchInput, categoryFilter, availFilter } = getElements();
        const query = (searchInput?.value || "").trim().toLowerCase();
        const cat = categoryFilter?.value || "all";
        const avail = availFilter?.value || "all";

        return (appCtx.products || []).filter((p) => {
            if (cat !== "all" && p.category !== cat) return false;
            if (avail === "available" && !p.is_available) return false;
            if (avail === "unavailable" && p.is_available) return false;
            if (query) {
                const hay = `${p.name} ${p.description || ""} ${p.category || ""}`.toLowerCase();
                if (!hay.includes(query)) return false;
            }
            return true;
        });
    }

    function renderTable() {
        const { tableContainer, countSummary } = getElements();
        if (!tableContainer) return;

        const total = (appCtx.products || []).length;
        const filtered = getFilteredProducts();

        if (countSummary) {
            countSummary.textContent = filtered.length === total
                ? `Showing all ${total} product${total === 1 ? "" : "s"}`
                : `Showing ${filtered.length} of ${total} product${total === 1 ? "" : "s"}`;
        }

        if (total === 0) {
            tableContainer.innerHTML = `
                <div class="state-box">
                    <div class="state-icon">&#127869;</div>
                    <h4>No menu products yet</h4>
                    <p>Click <strong>+ Add Product</strong> to add your first dish.</p>
                </div>
            `;
            return;
        }

        if (filtered.length === 0) {
            tableContainer.innerHTML = `
                <div class="state-box">
                    <div class="state-icon">&#128269;</div>
                    <h4>No matching products</h4>
                    <p>Try clearing your search term or switching filters.</p>
                </div>
            `;
            return;
        }

        const rowsHtml = filtered.map((p) => {
            const imgSrc = U.safeImageUrl(p.image_url);
            const thumb = imgSrc
                ? `<img src="${U.escapeHTML(imgSrc)}" alt="${U.escapeHTML(p.name)}" class="product-thumb">`
                : `<span class="product-thumb-placeholder">&#127869;</span>`;

            return `
                <tr data-product-id="${U.escapeHTML(p.id)}">
                    <td>
                        <div class="product-cell">
                            ${thumb}
                            <div>
                                <div class="product-name">${U.escapeHTML(p.name)}</div>
                                <div class="product-desc" title="${U.escapeHTML(p.description || "")}">
                                    ${p.description ? U.escapeHTML(p.description) : "No description"}
                                </div>
                            </div>
                        </div>
                    </td>
                    <td><span class="cat-chip">${U.escapeHTML(p.category)}</span></td>
                    <td class="price-cell">${U.formatINR(p.price)}</td>
                    <td>
                        <label class="switch" title="Toggle availability">
                            <input type="checkbox" class="toggle-avail-cb" data-id="${U.escapeHTML(p.id)}" ${p.is_available ? "checked" : ""}>
                            <span class="switch-track"></span>
                            <span>${p.is_available ? "Available" : "Sold Out"}</span>
                        </label>
                    </td>
                    <td>
                        <div class="row-actions">
                            <button type="button" class="btn btn-secondary btn-sm edit-product-btn" data-id="${U.escapeHTML(p.id)}">Edit</button>
                            <button type="button" class="btn btn-danger-outline btn-sm delete-product-btn" data-id="${U.escapeHTML(p.id)}">Delete</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join("");

        tableContainer.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Product</th>
                            <th>Category</th>
                            <th>Price</th>
                            <th>Availability</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        `;
    }

    async function loadProducts() {
        showError("");
        const { tableContainer } = getElements();

        const { data, error } = await sb
            .from("products")
            .select("id, shop_id, name, description, price, category, image_url, is_available, created_at, updated_at")
            .eq("shop_id", appCtx.shop.id)
            .order("category", { ascending: true })
            .order("name", { ascending: true });

        if (error) {
            showError(`Failed to load products: ${error.message}`);
            if (tableContainer) {
                tableContainer.innerHTML = `
                    <div class="state-box">
                        <div class="state-icon">&#9888;</div>
                        <h4>Could not load menu</h4>
                        <p>${U.escapeHTML(error.message)}</p>
                    </div>
                `;
            }
            return;
        }

        appCtx.products = data || [];
        populateCategories(appCtx.products);
        renderTable();
        window.VITDashboard.render(appCtx);
    }

    function setPreviewImage(url) {
        const { imagePreview, imagePlaceholder, removeImageBtn } = getElements();
        if (url) {
            imagePreview.src = url;
            imagePreview.classList.remove("hidden");
            imagePlaceholder.classList.add("hidden");
            removeImageBtn.classList.remove("hidden");
        } else {
            imagePreview.src = "";
            imagePreview.classList.add("hidden");
            imagePlaceholder.classList.remove("hidden");
            removeImageBtn.classList.add("hidden");
        }
    }

    function openProductModal(product) {
        const el = getElements();
        setFormError("");
        selectedFile = null;
        imageRemoved = false;
        el.imageFile.value = "";

        if (product) {
            el.productModalTitle.textContent = "Edit Product";
            el.saveBtn.textContent = "Update Product";
            el.productId.value = product.id;
            el.productExistingImage.value = product.image_url || "";
            el.productName.value = product.name || "";
            el.productPrice.value = Number(product.price);
            el.productCategory.value = product.category || "";
            el.productDesc.value = product.description || "";
            el.productAvailable.checked = Boolean(product.is_available);
            setPreviewImage(U.safeImageUrl(product.image_url));
        } else {
            el.productModalTitle.textContent = "Add Product";
            el.saveBtn.textContent = "Create Product";
            el.productId.value = "";
            el.productExistingImage.value = "";
            el.productName.value = "";
            el.productPrice.value = "";
            el.productCategory.value = "";
            el.productDesc.value = "";
            el.productAvailable.checked = true;
            setPreviewImage("");
        }

        el.productModal.classList.add("open");
        el.productName.focus();
    }

    function validateImageFile(file) {
        if (!cfg.ALLOWED_IMAGE_TYPES.includes(file.type)) {
            return "Invalid image type. Please select a JPEG, PNG, or WEBP file.";
        }
        if (file.size > cfg.MAX_IMAGE_BYTES) {
            return "Image is too large. Maximum allowed size is 5 MB.";
        }
        return null;
    }

    function getStoragePathFromUrl(publicUrl) {
        if (!publicUrl || typeof publicUrl !== "string") return null;
        const marker = `/object/public/${cfg.PRODUCT_IMAGES_BUCKET}/`;
        const idx = publicUrl.indexOf(marker);
        if (idx === -1) return null;
        return decodeURIComponent(publicUrl.slice(idx + marker.length).split("?")[0]);
    }

    async function uploadProductImage(file) {
        const extMap = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
        const ext = extMap[file.type] || "jpg";
        const unique = (crypto && crypto.randomUUID)
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const path = `${appCtx.shop.id}/${unique}.${ext}`;

        const { error: uploadErr } = await sb.storage
            .from(cfg.PRODUCT_IMAGES_BUCKET)
            .upload(path, file, {
                contentType: file.type,
                cacheControl: "3600",
                upsert: false
            });

        if (uploadErr) {
            throw new Error(`Image upload failed: ${uploadErr.message}`);
        }

        const { data } = sb.storage.from(cfg.PRODUCT_IMAGES_BUCKET).getPublicUrl(path);
        return data.publicUrl;
    }

    async function handleProductSubmit(e) {
        e.preventDefault();
        setFormError("");
        const el = getElements();

        const id = el.productId.value.trim();
        const name = el.productName.value.trim();
        const description = el.productDesc.value.trim();
        const category = el.productCategory.value.trim();
        const price = Number(el.productPrice.value);
        const is_available = el.productAvailable.checked;
        const oldImageUrl = el.productExistingImage.value.trim();

        if (!name) {
            setFormError("Product name is required.");
            return;
        }
        if (!category) {
            setFormError("Category is required.");
            return;
        }
        if (Number.isNaN(price) || price <= 0 || price > 10000) {
            setFormError("Price must be a valid amount between ₹1 and ₹10,000.");
            return;
        }

        el.saveBtn.disabled = true;
        el.saveBtn.textContent = id ? "Updating..." : "Saving...";

        let newImageUrl = imageRemoved ? null : (oldImageUrl || null);
        let uploadedPath = null;

        try {
            if (selectedFile) {
                const fileErr = validateImageFile(selectedFile);
                if (fileErr) throw new Error(fileErr);
                newImageUrl = await uploadProductImage(selectedFile);
                uploadedPath = getStoragePathFromUrl(newImageUrl);
            }

            const payload = {
                name,
                description,
                price: Number(price.toFixed(2)),
                category,
                image_url: newImageUrl,
                is_available
            };

            let dbError = null;
            if (id) {
                const { error } = await sb
                    .from("products")
                    .update(payload)
                    .eq("id", id)
                    .eq("shop_id", appCtx.shop.id);
                dbError = error;
            } else {
                const { error } = await sb
                    .from("products")
                    .insert({ ...payload, shop_id: appCtx.shop.id });
                dbError = error;
            }

            if (dbError) {
                // Clean up newly uploaded file if DB insert/update failed
                if (uploadedPath) {
                    await sb.storage.from(cfg.PRODUCT_IMAGES_BUCKET).remove([uploadedPath]).catch(() => {});
                }
                if (dbError.code === "23505") {
                    throw new Error(`A product named "${name}" already exists in your shop.`);
                }
                throw new Error(dbError.message);
            }

            // Best-effort cleanup of replaced or removed Storage image
            if (oldImageUrl && oldImageUrl !== newImageUrl) {
                const oldPath = getStoragePathFromUrl(oldImageUrl);
                if (oldPath && oldPath.startsWith(`${appCtx.shop.id}/`)) {
                    await sb.storage.from(cfg.PRODUCT_IMAGES_BUCKET).remove([oldPath]).catch(() => {});
                }
            }

            el.productModal.classList.remove("open");
            U.showToast(id ? `Updated "${name}"` : `Added "${name}" to menu`, "success");
            await loadProducts();
        } catch (err) {
            setFormError(U.getErrorMessage(err, "Could not save product."));
        } finally {
            el.saveBtn.disabled = false;
            el.saveBtn.textContent = id ? "Update Product" : "Create Product";
        }
    }

    async function handleToggleAvailability(productId, nextState, checkboxEl) {
        checkboxEl.disabled = true;
        const label = checkboxEl.closest("label")?.querySelector("span:last-child");

        const { error } = await sb
            .from("products")
            .update({ is_available: nextState })
            .eq("id", productId)
            .eq("shop_id", appCtx.shop.id);

        checkboxEl.disabled = false;

        if (error) {
            checkboxEl.checked = !nextState;
            U.showToast(`Failed to update availability: ${error.message}`, "error");
            return;
        }

        const target = (appCtx.products || []).find((p) => p.id === productId);
        if (target) target.is_available = nextState;
        if (label) label.textContent = nextState ? "Available" : "Sold Out";
        window.VITDashboard.render(appCtx);
        U.showToast(`Marked "${target ? target.name : "item"}" as ${nextState ? "Available" : "Sold Out"}`, "success");
    }

    function openDeleteModal(product) {
        const { deleteModal, deleteProductName } = getElements();
        pendingDeleteId = product.id;
        deleteProductName.textContent = product.name;
        deleteModal.classList.add("open");
    }

    async function confirmDelete() {
        if (!pendingDeleteId) return;
        const { deleteModal, confirmDeleteBtn } = getElements();
        const product = (appCtx.products || []).find((p) => p.id === pendingDeleteId);

        confirmDeleteBtn.disabled = true;
        confirmDeleteBtn.textContent = "Deleting...";

        const { error } = await sb
            .from("products")
            .delete()
            .eq("id", pendingDeleteId)
            .eq("shop_id", appCtx.shop.id);

        confirmDeleteBtn.disabled = false;
        confirmDeleteBtn.textContent = "Delete Product";

        if (error) {
            U.showToast(`Could not delete product: ${error.message}`, "error");
            return;
        }

        // Best-effort Storage image cleanup
        if (product && product.image_url) {
            const oldPath = getStoragePathFromUrl(product.image_url);
            if (oldPath && oldPath.startsWith(`${appCtx.shop.id}/`)) {
                await sb.storage.from(cfg.PRODUCT_IMAGES_BUCKET).remove([oldPath]).catch(() => {});
            }
        }

        pendingDeleteId = null;
        deleteModal.classList.remove("open");
        U.showToast(`Deleted "${product ? product.name : "product"}"`, "success");
        await loadProducts();
    }

    function init(ctx) {
        appCtx = ctx;
        const el = getElements();

        el.addBtn.addEventListener("click", () => openProductModal(null));
        el.searchInput.addEventListener("input", renderTable);
        el.categoryFilter.addEventListener("change", renderTable);
        el.availFilter.addEventListener("change", renderTable);
        el.productForm.addEventListener("submit", handleProductSubmit);
        el.confirmDeleteBtn.addEventListener("click", confirmDelete);

        el.imageFile.addEventListener("change", () => {
            const file = el.imageFile.files && el.imageFile.files[0];
            if (!file) return;
            const err = validateImageFile(file);
            if (err) {
                setFormError(err);
                el.imageFile.value = "";
                return;
            }
            setFormError("");
            selectedFile = file;
            imageRemoved = false;
            const reader = new FileReader();
            reader.onload = () => setPreviewImage(reader.result);
            reader.readAsDataURL(file);
        });

        el.removeImageBtn.addEventListener("click", () => {
            selectedFile = null;
            imageRemoved = true;
            el.imageFile.value = "";
            setPreviewImage("");
        });

        el.tableContainer.addEventListener("click", (event) => {
            const editBtn = event.target.closest(".edit-product-btn");
            if (editBtn) {
                const product = (appCtx.products || []).find((p) => p.id === editBtn.dataset.id);
                if (product) openProductModal(product);
                return;
            }

            const deleteBtn = event.target.closest(".delete-product-btn");
            if (deleteBtn) {
                const product = (appCtx.products || []).find((p) => p.id === deleteBtn.dataset.id);
                if (product) openDeleteModal(product);
            }
        });

        el.tableContainer.addEventListener("change", (event) => {
            const cb = event.target.closest(".toggle-avail-cb");
            if (cb) {
                handleToggleAvailability(cb.dataset.id, cb.checked, cb);
            }
        });
    }

    window.VITMenu = {
        init,
        loadProducts
    };
})();
