/* ============================================================
   VIT Canteen Admin Dashboard - Vendor Management Module
   - Create, resend invite, revoke, list banned, & restore call
     the server-side Edge Function `admin-manage-vendors`
     (service_role key NEVER enters frontend code).
   - Shop reassignment uses the atomic admin-only RPC
     `public.admin_reassign_vendor_shop()` (single DB transaction).
============================================================ */

(function () {
    "use strict";

    const sb = window.vitAdminSupabase;
    const cfg = window.VIT_ADMIN_CONFIG;
    const U = window.VITAdminUtils;

    let appState = null;
    let revokedVendors = [];

    function getEl() {
        return {
            table: document.getElementById("vendors-table-container"),
            revokedTable: document.getElementById("revoked-vendors-container"),
            loadRevokedBtn: document.getElementById("load-revoked-btn"),
            inviteBtn: document.getElementById("invite-vendor-btn"),
            modal: document.getElementById("vendor-modal"),
            form: document.getElementById("vendor-invite-form"),
            err: document.getElementById("vendor-form-err"),
            fullName: document.getElementById("v-full-name"),
            email: document.getElementById("v-email"),
            shopSelect: document.getElementById("v-shop-id"),
            sendBtn: document.getElementById("send-invite-btn"),
            reassignModal: document.getElementById("reassign-modal"),
            reassignForm: document.getElementById("reassign-form"),
            reassignErr: document.getElementById("reassign-form-err"),
            reassignVendorId: document.getElementById("reassign-vendor-id"),
            reassignVendorName: document.getElementById("reassign-vendor-name"),
            reassignShopSelect: document.getElementById("reassign-shop-id"),
            reassignSaveBtn: document.getElementById("reassign-save-btn"),
            restoreModal: document.getElementById("restore-modal"),
            restoreForm: document.getElementById("restore-form"),
            restoreErr: document.getElementById("restore-form-err"),
            restoreVendorId: document.getElementById("restore-vendor-id"),
            restoreVendorName: document.getElementById("restore-vendor-name"),
            restoreShopSelect: document.getElementById("restore-shop-id"),
            restoreSaveBtn: document.getElementById("restore-save-btn")
        };
    }

    function setBoxErr(box, msg) {
        if (!box) return;
        box.textContent = msg || "";
        box.classList.toggle("hidden", !msg);
    }

    function fillShopOptions(selectEl, selectedId, activeOnly) {
        if (!selectEl) return;
        const shops = (appState.shops || []).filter((s) => !activeOnly || s.is_active !== false);
        selectEl.innerHTML = shops.map((s) =>
            `<option value="${U.escapeHTML(s.id)}" ${s.id === selectedId ? "selected" : ""}>${U.escapeHTML(s.name)}${s.is_active === false ? " (Inactive)" : ""}</option>`
        ).join("");
    }

    async function callEdgeFunction(payload) {
        const { data: sessData } = await sb.auth.getSession();
        const token = sessData?.session?.access_token;
        if (!token) throw new Error("Your admin session expired. Please sign in again.");

        const res = await fetch(`${cfg.SUPABASE_URL}/functions/v1/${cfg.VENDOR_EDGE_FUNCTION}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "apikey": cfg.SUPABASE_PUBLISHABLE_KEY,
                "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify(payload)
        });

        let json = {};
        try {
            json = await res.json();
        } catch {
            throw new Error(`Edge Function returned HTTP ${res.status}. Make sure "${cfg.VENDOR_EDGE_FUNCTION}" is deployed.`);
        }

        if (!res.ok || json.error) {
            throw new Error(json.error || `Edge Function error (HTTP ${res.status}).`);
        }
        return json;
    }

    function render() {
        const { table } = getEl();
        if (!table) return;

        const vendors = (appState.profiles || []).filter((p) => p.role === "vendor");
        const assignments = appState.assignments || [];
        const shops = appState.shops || [];
        const orders = appState.orders || [];
        const shopMap = new Map(shops.map((s) => [s.id, s]));

        if (vendors.length === 0) {
            table.innerHTML = `<div class="state-box"><div class="state-icon">&#128104;&#8205;&#127859;</div><p>No active vendor accounts yet. Click <strong>+ Create &amp; Invite Vendor</strong> to add one.</p></div>`;
        } else {
            table.innerHTML = `
                <div class="table-wrap">
                    <table>
                        <thead><tr><th>Vendor</th><th>Assigned Shop</th><th>Shop Orders</th><th>Shop Sales</th><th>Joined</th><th>Actions</th></tr></thead>
                        <tbody>
                            ${vendors.map((v) => {
                                const vAssigns = assignments.filter((a) => a.vendor_id === v.id);
                                const shopNames = vAssigns.map((a) => shopMap.get(a.shop_id)?.name || "Unknown").join(", ") || "Unassigned";
                                const assignedShopIds = new Set(vAssigns.map((a) => a.shop_id));
                                const vOrders = orders.filter((o) => assignedShopIds.has(o.shop_id));
                                const vSales = vOrders
                                    .filter((o) => o.status !== "rejected" && o.status !== "cancelled")
                                    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
                                const firstShopId = vAssigns[0]?.shop_id || "";

                                return `
                                    <tr>
                                        <td>
                                            <strong>${U.escapeHTML(v.full_name || "Vendor")}</strong>
                                            <div style="font-size:12px; color:var(--muted);">${U.escapeHTML(v.email || "—")}</div>
                                        </td>
                                        <td>${vAssigns.length ? `<span class="badge badge-open">${U.escapeHTML(shopNames)}</span>` : `<span class="badge badge-cancelled">Unassigned</span>`}</td>
                                        <td>${vOrders.length}</td>
                                        <td class="price-cell">${U.formatINR(vSales)}</td>
                                        <td>${U.escapeHTML(U.formatDateTimeIST(v.created_at))}</td>
                                        <td>
                                            <div class="row-actions">
                                                <button type="button" class="btn btn-secondary btn-sm reassign-btn" data-id="${U.escapeHTML(v.id)}" data-shop="${U.escapeHTML(firstShopId)}" data-name="${U.escapeHTML(v.full_name || v.email || "Vendor")}">Assign Shop</button>
                                                <button type="button" class="btn btn-secondary btn-sm resend-btn" data-email="${U.escapeHTML(v.email || "")}">Resend Invite</button>
                                                <button type="button" class="btn btn-danger-outline btn-sm revoke-btn" data-id="${U.escapeHTML(v.id)}" data-name="${U.escapeHTML(v.email || v.full_name || "vendor")}">Revoke</button>
                                            </div>
                                        </td>
                                    </tr>
                                `;
                            }).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }

        renderRevokedList();
    }

    function renderRevokedList() {
        const { revokedTable } = getEl();
        if (!revokedTable) return;
        if (revokedVendors.length === 0) {
            revokedTable.innerHTML = `<p style="font-size:13px; color:var(--muted);">No revoked/disabled accounts loaded. Click <strong>Refresh Revoked List</strong> after deploying the Edge Function to inspect disabled accounts.</p>`;
            return;
        }
        revokedTable.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Account</th><th>Current Role</th><th>Disabled Until</th><th>Action</th></tr></thead>
                    <tbody>
                        ${revokedVendors.map((u) => `
                            <tr>
                                <td>
                                    <strong>${U.escapeHTML(u.full_name || "Disabled Vendor")}</strong>
                                    <div style="font-size:12px; color:var(--muted);">${U.escapeHTML(u.email || "—")}</div>
                                </td>
                                <td><span class="badge badge-inactive">${U.escapeHTML(u.role)}</span></td>
                                <td>${U.escapeHTML(U.formatDateTimeIST(u.banned_until))}</td>
                                <td>
                                    <button type="button" class="btn btn-success btn-sm restore-btn" data-id="${U.escapeHTML(u.id)}" data-name="${U.escapeHTML(u.email || u.full_name || "vendor")}">Restore Vendor</button>
                                </td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    async function loadRevokedVendors() {
        const { loadRevokedBtn, revokedTable } = getEl();
        if (loadRevokedBtn) {
            loadRevokedBtn.disabled = true;
            loadRevokedBtn.textContent = "Loading...";
        }
        try {
            const res = await callEdgeFunction({ action: "list_banned_users" });
            revokedVendors = Array.isArray(res.users) ? res.users : [];
            renderRevokedList();
            if (revokedVendors.length === 0 && revokedTable) {
                revokedTable.innerHTML = `<p style="font-size:13px; color:var(--muted);">No revoked or disabled vendor accounts found.</p>`;
            }
        } catch (err) {
            if (revokedTable) {
                revokedTable.innerHTML = `<div class="alert alert-warning" style="margin-bottom:0;">Could not load revoked accounts: ${U.escapeHTML(err.message)}</div>`;
            }
        } finally {
            if (loadRevokedBtn) {
                loadRevokedBtn.disabled = false;
                loadRevokedBtn.textContent = "Refresh Revoked List";
            }
        }
    }

    async function handleInviteSubmit(e) {
        e.preventDefault();
        const el = getEl();
        setBoxErr(el.err, "");

        el.sendBtn.disabled = true;
        el.sendBtn.textContent = "Inviting...";
        try {
            const res = await callEdgeFunction({
                action: "create_vendor",
                full_name: el.fullName.value.trim(),
                email: el.email.value.trim().toLowerCase(),
                shop_id: el.shopSelect.value,
                redirect_to: U.getVendorLoginUrl()
            });
            el.modal.classList.remove("open");
            el.form.reset();
            U.showToast(res.message || "Vendor invited!", "success");
            await window.VITAdminApp.refreshAll();
        } catch (err) {
            setBoxErr(el.err, err.message);
        } finally {
            el.sendBtn.disabled = false;
            el.sendBtn.textContent = "Send Invitation";
        }
    }

    async function handleReassignSubmit(e) {
        e.preventDefault();
        const el = getEl();
        setBoxErr(el.reassignErr, "");
        const vendorId = el.reassignVendorId.value;
        const newShopId = el.reassignShopSelect.value;
        if (!vendorId || !newShopId) return;

        el.reassignSaveBtn.disabled = true;
        el.reassignSaveBtn.textContent = "Updating...";

        try {
            // Atomic transaction via admin-only RPC (never leaves vendor unassigned on failure)
            const { error } = await sb.rpc("admin_reassign_vendor_shop", {
                p_vendor_id: vendorId,
                p_new_shop_id: newShopId
            });

            if (error) {
                throw new Error(
                    /admin_reassign_vendor_shop/i.test(error.message || "")
                        ? "Atomic reassignment RPC not installed yet. Run Migration 9 in Supabase SQL Editor first."
                        : error.message
                );
            }

            el.reassignModal.classList.remove("open");
            U.showToast("Vendor shop assignment updated atomically.", "success");
            await window.VITAdminApp.refreshAll();
        } catch (err) {
            setBoxErr(el.reassignErr, err.message);
        } finally {
            el.reassignSaveBtn.disabled = false;
            el.reassignSaveBtn.textContent = "Update Assignment";
        }
    }

    async function handleRestoreSubmit(e) {
        e.preventDefault();
        const el = getEl();
        setBoxErr(el.restoreErr, "");
        const vendorId = el.restoreVendorId.value;
        const shopId = el.restoreShopSelect.value;
        const name = el.restoreVendorName.textContent;

        if (!vendorId || !shopId) {
            setBoxErr(el.restoreErr, "Select an active shop to assign.");
            return;
        }

        const confirmed = window.confirm(`Restore vendor access for "${name}" and assign them to the selected shop?`);
        if (!confirmed) return;

        el.restoreSaveBtn.disabled = true;
        el.restoreSaveBtn.textContent = "Restoring...";
        try {
            const res = await callEdgeFunction({
                action: "restore_vendor",
                vendor_id: vendorId,
                shop_id: shopId
            });
            el.restoreModal.classList.remove("open");
            U.showToast(res.message || "Vendor restored.", "success");
            await Promise.all([window.VITAdminApp.refreshAll(), loadRevokedVendors()]);
        } catch (err) {
            setBoxErr(el.restoreErr, err.message);
        } finally {
            el.restoreSaveBtn.disabled = false;
            el.restoreSaveBtn.textContent = "Restore Vendor";
        }
    }

    function init(state) {
        appState = state;
        const el = getEl();

        el.inviteBtn.addEventListener("click", () => {
            setBoxErr(el.err, "");
            el.form.reset();
            fillShopOptions(el.shopSelect, "", true);
            el.modal.classList.add("open");
        });

        el.loadRevokedBtn?.addEventListener("click", loadRevokedVendors);
        el.form.addEventListener("submit", handleInviteSubmit);
        el.reassignForm.addEventListener("submit", handleReassignSubmit);
        el.restoreForm?.addEventListener("submit", handleRestoreSubmit);

        el.table.addEventListener("click", async (e) => {
            const reassign = e.target.closest(".reassign-btn");
            if (reassign) {
                setBoxErr(el.reassignErr, "");
                el.reassignVendorId.value = reassign.dataset.id;
                el.reassignVendorName.textContent = reassign.dataset.name;
                fillShopOptions(el.reassignShopSelect, reassign.dataset.shop, true);
                el.reassignModal.classList.add("open");
                return;
            }

            const resend = e.target.closest(".resend-btn");
            if (resend && resend.dataset.email) {
                resend.disabled = true;
                try {
                    const res = await callEdgeFunction({
                        action: "resend_invite",
                        email: resend.dataset.email,
                        redirect_to: U.getVendorLoginUrl()
                    });
                    U.showToast(res.message || "Reset/setup link sent.", "success");
                } catch (err) {
                    U.showToast(err.message, "error");
                } finally {
                    resend.disabled = false;
                }
                return;
            }

            const revoke = e.target.closest(".revoke-btn");
            if (revoke) {
                const ok = window.confirm(`Revoke vendor access for "${revoke.dataset.name}"? This immediately removes shop assignments, downgrades their role, and disables login via the Edge Function.`);
                if (!ok) return;
                revoke.disabled = true;
                try {
                    const res = await callEdgeFunction({
                        action: "revoke_vendor",
                        vendor_id: revoke.dataset.id,
                        ban_user: true
                    });
                    U.showToast(res.message || "Vendor revoked.", "success");
                    await Promise.all([window.VITAdminApp.refreshAll(), loadRevokedVendors()]);
                } catch (err) {
                    U.showToast(err.message, "error");
                    revoke.disabled = false;
                }
            }
        });

        el.revokedTable?.addEventListener("click", (e) => {
            const restore = e.target.closest(".restore-btn");
            if (!restore) return;
            setBoxErr(el.restoreErr, "");
            el.restoreVendorId.value = restore.dataset.id;
            el.restoreVendorName.textContent = restore.dataset.name;
            fillShopOptions(el.restoreShopSelect, "", true);
            el.restoreModal.classList.add("open");
        });
    }

    window.VITAdminVendors = { init, render };
})();
