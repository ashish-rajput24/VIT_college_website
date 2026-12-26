/* ============================================================
   VIT Canteen Admin Dashboard - Orders Management Module
============================================================ */

(function () {
    "use strict";

    const sb = window.vitAdminSupabase;
    const U = window.VITAdminUtils;

    let appState = null;

    function getEl() {
        return {
            table: document.getElementById("admin-orders-table"),
            countNote: document.getElementById("ord-count-note"),
            search: document.getElementById("ord-search"),
            shopFilter: document.getElementById("ord-shop-filter"),
            statusFilter: document.getElementById("ord-status-filter"),
            dateFrom: document.getElementById("ord-date-from"),
            dateTo: document.getElementById("ord-date-to"),
            modal: document.getElementById("order-detail-modal"),
            modalTitle: document.getElementById("ord-modal-title"),
            modalBody: document.getElementById("ord-modal-body")
        };
    }

    function populateShops() {
        const { shopFilter } = getEl();
        if (!shopFilter) return;
        const prev = shopFilter.value || "all";
        const shops = appState.shops || [];
        shopFilter.innerHTML = `<option value="all">All Shops</option>` +
            shops.map((s) => `<option value="${U.escapeHTML(s.id)}">${U.escapeHTML(s.name)}</option>`).join("");
        if (prev === "all" || shops.some((s) => s.id === prev)) shopFilter.value = prev;
    }

    function render() {
        populateShops();
        const el = getEl();
        if (!el.table) return;

        const shopMap = new Map((appState.shops || []).map((s) => [s.id, s.name]));
        const profMap = new Map((appState.profiles || []).map((p) => [p.id, p]));
        const all = appState.orders || [];

        const q = (el.search?.value || "").trim().toLowerCase();
        const sf = el.shopFilter?.value || "all";
        const stf = el.statusFilter?.value || "all";
        const df = el.dateFrom?.value || "";
        const dt = el.dateTo?.value || "";

        const filtered = all.filter((o) => {
            if (sf !== "all" && o.shop_id !== sf) return false;
            if (stf !== "all" && o.status !== stf) return false;
            const dKey = U.getISTDateKey(o.created_at);
            if (df && dKey < df) return false;
            if (dt && dKey > dt) return false;
            if (q) {
                const cust = profMap.get(o.customer_id);
                const hay = `${o.order_number} ${shopMap.get(o.shop_id) || ""} ${cust?.full_name || ""} ${cust?.email || ""}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (el.countNote) el.countNote.textContent = `Showing ${filtered.length} of ${all.length} order(s)`;
        if (filtered.length === 0) {
            el.table.innerHTML = `<div class="state-box"><p>No matching orders found.</p></div>`;
            return;
        }

        el.table.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Order ID</th><th>Shop</th><th>Customer</th><th>Placed (IST)</th><th>Total</th><th>Status</th><th>Payment</th><th>Details</th></tr></thead>
                    <tbody>
                        ${filtered.slice(0, 200).map((o) => {
                            const sm = U.STATUS_META[o.status] || { label: o.status, cls: "badge-cancelled" };
                            const cust = profMap.get(o.customer_id);
                            return `
                                <tr>
                                    <td><strong>${U.escapeHTML(o.order_number)}</strong></td>
                                    <td>${U.escapeHTML(shopMap.get(o.shop_id) || "—")}</td>
                                    <td>
                                        <div><strong>${U.escapeHTML(cust?.full_name || "Customer")}</strong></div>
                                        <div style="font-size:12px; color:var(--muted);">${U.escapeHTML(cust?.email || "")}</div>
                                    </td>
                                    <td>${U.escapeHTML(U.formatDateTimeIST(o.created_at))}</td>
                                    <td class="price-cell">${U.formatINR(o.total_amount)}</td>
                                    <td><span class="badge ${sm.cls}">${U.escapeHTML(sm.label)}</span></td>
                                    <td><span class="badge ${o.payment_status === "paid" ? "badge-paid" : "badge-unpaid"}">${U.escapeHTML(o.payment_status)}</span></td>
                                    <td><button type="button" class="btn btn-secondary btn-sm view-ord-btn" data-id="${U.escapeHTML(o.id)}">View</button></td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    function openOrderModal(order) {
        const el = getEl();
        const shopMap = new Map((appState.shops || []).map((s) => [s.id, s.name]));
        const cust = (appState.profiles || []).find((p) => p.id === order.customer_id);
        const sm = U.STATUS_META[order.status] || { label: order.status, cls: "badge-cancelled" };

        el.modalTitle.textContent = `Order ${order.order_number}`;
        const itemsHtml = (order.order_items || []).map((i) => `
            <tr>
                <td>${U.escapeHTML(i.product_name_snapshot)}</td>
                <td>${U.formatINR(i.unit_price_snapshot)}</td>
                <td>${i.quantity}</td>
                <td class="price-cell">${U.formatINR(i.subtotal)}</td>
            </tr>
        `).join("");

        el.modalBody.innerHTML = `
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
                <div>
                    <div><strong>Shop:</strong> ${U.escapeHTML(shopMap.get(order.shop_id) || "—")}</div>
                    <div><strong>Customer:</strong> ${U.escapeHTML(cust?.full_name || "—")} (${U.escapeHTML(cust?.email || "—")})</div>
                    <div><strong>Placed:</strong> ${U.escapeHTML(U.formatDateTimeIST(order.created_at))}</div>
                </div>
                <div style="text-align:right;">
                    <span class="badge ${sm.cls}">${U.escapeHTML(sm.label)}</span>
                    <div style="margin-top:6px;"><strong>Total: ${U.formatINR(order.total_amount)}</strong></div>
                    <div style="font-size:12px; color:var(--muted);">Cash on Pickup (${U.escapeHTML(order.payment_status)})</div>
                </div>
            </div>

            <div class="table-wrap" style="margin-bottom:16px;">
                <table style="min-width:400px;">
                    <thead><tr><th>Item Snapshot</th><th>Unit Price</th><th>Qty</th><th>Subtotal</th></tr></thead>
                    <tbody>${itemsHtml}</tbody>
                </table>
            </div>

            <div class="form-grid-2">
                <div class="form-group">
                    <label for="adm-ord-status">Update Status (Admin)</label>
                    <select id="adm-ord-status" class="form-control">
                        ${Object.entries(U.STATUS_META).map(([k, v]) => `<option value="${k}" ${k === order.status ? "selected" : ""}>${v.label}</option>`).join("")}
                    </select>
                </div>
                <div class="form-group">
                    <label for="adm-ord-pay">Update Payment Status</label>
                    <select id="adm-ord-pay" class="form-control">
                        ${["pending", "paid", "refunded", "void"].map((k) => `<option value="${k}" ${k === order.payment_status ? "selected" : ""}>${k}</option>`).join("")}
                    </select>
                </div>
            </div>
            <button type="button" class="btn btn-primary" id="adm-save-order-btn" data-id="${U.escapeHTML(order.id)}">Save Order Update</button>
        `;

        document.getElementById("adm-save-order-btn")?.addEventListener("click", async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            const status = document.getElementById("adm-ord-status").value;
            const payment_status = document.getElementById("adm-ord-pay").value;
            const { error } = await sb.from("orders").update({ status, payment_status }).eq("id", order.id);
            btn.disabled = false;
            if (error) { U.showToast(`Update failed: ${error.message}`, "error"); return; }
            el.modal.classList.remove("open");
            U.showToast(`Updated ${order.order_number}`, "success");
            await window.VITAdminApp.refreshAll();
        });

        el.modal.classList.add("open");
    }

    function init(state) {
        appState = state;
        const el = getEl();
        [el.search, el.shopFilter, el.statusFilter, el.dateFrom, el.dateTo].forEach((ctrl) => {
            ctrl?.addEventListener("input", render);
            ctrl?.addEventListener("change", render);
        });
        el.table.addEventListener("click", (e) => {
            const btn = e.target.closest(".view-ord-btn");
            if (!btn) return;
            const o = appState.orders.find((x) => x.id === btn.dataset.id);
            if (o) openOrderModal(o);
        });
    }

    window.VITAdminOrders = { init, render };
})();
