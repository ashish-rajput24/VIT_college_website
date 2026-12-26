/* ============================================================
   VIT Canteen Admin Dashboard - Overview Module
============================================================ */

(function () {
    "use strict";

    const U = window.VITAdminUtils;

    function render(state) {
        const shops = state.shops || [];
        const products = state.products || [];
        const orders = state.orders || [];
        const profiles = state.profiles || [];
        const assignments = state.assignments || [];

        const activeShops = shops.filter((s) => s.is_active !== false).length;
        const availProducts = products.filter((p) => p.is_available).length;
        const customers = profiles.filter((p) => p.role === "customer");
        const vendors = profiles.filter((p) => p.role === "vendor");
        const assignedVendorIds = new Set(assignments.map((a) => a.vendor_id));

        const activeOrders = orders.filter((o) => o.status !== "rejected" && o.status !== "cancelled");
        const grossRevenue = activeOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const paidRevenue = activeOrders.filter((o) => o.payment_status === "paid").reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const todayOrders = orders.filter((o) => U.isTodayIST(o.created_at)).length;
        const pendingOrders = orders.filter((o) => o.status === "pending").length;

        const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
        set("ov-total-shops", shops.length);
        set("ov-active-shops", `${activeShops} active`);
        set("ov-total-products", products.length);
        set("ov-avail-products", `${availProducts} available`);
        set("ov-total-orders", orders.length);
        set("ov-today-orders", `${todayOrders} today (IST)`);
        set("ov-total-revenue", U.formatINR(grossRevenue));
        set("ov-total-customers", customers.length);
        set("ov-total-vendors", vendors.length);
        set("ov-assigned-vendors", `${assignedVendorIds.size} assigned`);
        set("ov-paid-revenue", U.formatINR(paidRevenue));
        set("ov-pending-orders", pendingOrders);

        const badge = document.getElementById("nav-pending-badge");
        if (badge) {
            badge.textContent = String(pendingOrders);
            badge.classList.toggle("hidden", pendingOrders <= 0);
        }

        // Sales by shop chart
        const revByShop = new Map(shops.map((s) => [s.id, { label: s.name, value: 0 }]));
        activeOrders.forEach((o) => {
            const entry = revByShop.get(o.shop_id);
            if (entry) entry.value += Number(o.total_amount || 0);
        });
        U.renderBarChart(
            document.getElementById("ov-shop-sales"),
            Array.from(revByShop.values()).sort((a, b) => b.value - a.value),
            (v) => U.formatINR(v)
        );

        // Status breakdown chart
        const statusKeys = ["pending", "accepted", "preparing", "ready_for_pickup", "completed", "rejected", "cancelled"];
        const statusCounts = statusKeys.map((k) => ({
            label: U.STATUS_META[k].label,
            value: orders.filter((o) => o.status === k).length
        }));
        U.renderBarChart(document.getElementById("ov-status-breakdown"), statusCounts, (v) => `${v}`);

        // Recent orders table
        const recentEl = document.getElementById("ov-recent-orders");
        if (!recentEl) return;
        if (orders.length === 0) {
            recentEl.innerHTML = `<div class="state-box" style="padding:24px;"><p>No orders placed yet.</p></div>`;
            return;
        }
        const shopMap = new Map(shops.map((s) => [s.id, s.name]));
        const profileMap = new Map(profiles.map((p) => [p.id, p]));
        recentEl.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead><tr><th>Order ID</th><th>Shop</th><th>Customer</th><th>Placed</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead>
                    <tbody>
                        ${orders.slice(0, 8).map((o) => {
                            const sm = U.STATUS_META[o.status] || { label: o.status, cls: "badge-cancelled" };
                            const cust = profileMap.get(o.customer_id);
                            return `
                                <tr>
                                    <td><strong>${U.escapeHTML(o.order_number)}</strong></td>
                                    <td>${U.escapeHTML(shopMap.get(o.shop_id) || "—")}</td>
                                    <td>${U.escapeHTML(cust?.full_name || cust?.email || "—")}</td>
                                    <td>${U.escapeHTML(U.formatDateTimeIST(o.created_at))}</td>
                                    <td class="price-cell">${U.formatINR(o.total_amount)}</td>
                                    <td><span class="badge ${sm.cls}">${U.escapeHTML(sm.label)}</span></td>
                                    <td><span class="badge ${o.payment_status === "paid" ? "badge-paid" : "badge-unpaid"}">${U.escapeHTML(o.payment_status)}</span></td>
                                </tr>
                            `;
                        }).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    window.VITAdminOverview = { render };
})();
