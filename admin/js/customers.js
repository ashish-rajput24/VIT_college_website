/* ============================================================
   VIT Canteen Admin Dashboard - Customer Management Module
   Reads public.profiles only (never exposes sensitive auth data).
============================================================ */

(function () {
    "use strict";

    const U = window.VITAdminUtils;
    let appState = null;

    function getEl() {
        return {
            table: document.getElementById("admin-customers-table"),
            countNote: document.getElementById("cust-count-note"),
            search: document.getElementById("cust-search"),
            modal: document.getElementById("customer-modal"),
            modalTitle: document.getElementById("cust-modal-title"),
            modalBody: document.getElementById("cust-modal-body")
        };
    }

    function render() {
        const el = getEl();
        if (!el.table) return;

        const customers = (appState.profiles || []).filter((p) => p.role === "customer");
        const orders = appState.orders || [];
        const q = (el.search?.value || "").trim().toLowerCase();

        const filtered = customers.filter((c) => {
            if (!q) return true;
            return `${c.full_name || ""} ${c.email || ""} ${c.student_id || ""}`.toLowerCase().includes(q);
        });

        if (el.countNote) el.countNote.textContent = `Showing ${filtered.length} of ${customers.length} customer(s)`;
        if (filtered.length === 0) {
            el.table.innerHTML = `<div class="state-box"><p>No matching customers found.</p></div>`;
            return;
        }

        el.table.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Name</th><th>Email</th><th>PRN / Student ID</th><th>Orders</th><th>Total Spent</th><th>Joined</th><th>History</th></tr></thead>
                    <tbody>
                        ${filtered.map((c) => {
                            const cOrders = orders.filter((o) => o.customer_id === c.id);
                            const spent = cOrders
                                .filter((o) => o.status !== "rejected" && o.status !== "cancelled")
                                .reduce((s, o) => s + Number(o.total_amount || 0), 0);
                            return `
                                <tr>
                                    <td><strong>${U.escapeHTML(c.full_name || "—")}</strong></td>
                                    <td>${U.escapeHTML(c.email || "—")}</td>
                                    <td>${U.escapeHTML(c.student_id || "—")}</td>
                                    <td>${cOrders.length}</td>
                                    <td class="price-cell">${U.formatINR(spent)}</td>
                                    <td>${U.escapeHTML(U.formatDateTimeIST(c.created_at))}</td>
                                    <td><button type="button" class="btn btn-secondary btn-sm view-cust-btn" data-id="${U.escapeHTML(c.id)}">Orders</button></td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    function openCustomerModal(customer) {
        const el = getEl();
        const shopMap = new Map((appState.shops || []).map((s) => [s.id, s.name]));
        const cOrders = (appState.orders || []).filter((o) => o.customer_id === customer.id);

        el.modalTitle.textContent = customer.full_name || customer.email || "Customer Orders";
        if (cOrders.length === 0) {
            el.modalBody.innerHTML = `<div class="state-box"><p>This customer has not placed any orders yet.</p></div>`;
        } else {
            el.modalBody.innerHTML = `
                <div class="table-wrap">
                    <table style="min-width:460px;">
                        <thead><tr><th>Order ID</th><th>Shop</th><th>Date</th><th>Total</th><th>Status</th></tr></thead>
                        <tbody>
                            ${cOrders.map((o) => {
                                const sm = U.STATUS_META[o.status] || { label: o.status, cls: "badge-cancelled" };
                                return `
                                    <tr>
                                        <td><strong>${U.escapeHTML(o.order_number)}</strong></td>
                                        <td>${U.escapeHTML(shopMap.get(o.shop_id) || "—")}</td>
                                        <td>${U.escapeHTML(U.formatDateTimeIST(o.created_at))}</td>
                                        <td class="price-cell">${U.formatINR(o.total_amount)}</td>
                                        <td><span class="badge ${sm.cls}">${U.escapeHTML(sm.label)}</span></td>
                                    </tr>
                                `;
                            }).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }
        el.modal.classList.add("open");
    }

    function init(state) {
        appState = state;
        const el = getEl();
        el.search.addEventListener("input", render);
        el.table.addEventListener("click", (e) => {
            const btn = e.target.closest(".view-cust-btn");
            if (!btn) return;
            const c = appState.profiles.find((p) => p.id === btn.dataset.id);
            if (c) openCustomerModal(c);
        });
    }

    window.VITAdminCustomers = { init, render };
})();
