/* ============================================================
   VIT Canteen Admin Dashboard - Reports Module
   Revenue Definition:
   - Gross Active Revenue: sum of total_amount excluding
     rejected & cancelled orders (base menu prices; Value Xpress
     5% GST is collected separately at counter if applicable).
   - Collected Revenue: subset with payment_status = 'paid'.
   - Pending Collection: active unpaid cash_on_pickup orders.
============================================================ */

(function () {
    "use strict";

    const U = window.VITAdminUtils;
    let appState = null;

    function render() {
        const orders = appState.orders || [];
        const shops = appState.shops || [];
        const shopMap = new Map(shops.map((s) => [s.id, s.name]));

        const activeOrders = orders.filter((o) => o.status !== "rejected" && o.status !== "cancelled");
        const gross = activeOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const paid = activeOrders.filter((o) => o.payment_status === "paid").reduce((s, o) => s + Number(o.total_amount || 0), 0);
        const pendingCash = activeOrders.filter((o) => o.payment_status === "pending").reduce((s, o) => s + Number(o.total_amount || 0), 0);

        document.getElementById("rep-gross").textContent = U.formatINR(gross);
        document.getElementById("rep-paid").textContent = U.formatINR(paid);
        document.getElementById("rep-pending-cash").textContent = U.formatINR(pendingCash);

        // Daily sales (last 14 days, IST)
        const dailyRows = [];
        for (let i = 13; i >= 0; i--) {
            const d = new Date(Date.now() - i * 86400000);
            const key = U.getISTDateKey(d);
            const total = activeOrders
                .filter((o) => U.getISTDateKey(o.created_at) === key)
                .reduce((s, o) => s + Number(o.total_amount || 0), 0);
            dailyRows.push({ label: key.slice(5), value: total });
        }
        U.renderBarChart(document.getElementById("rep-daily"), dailyRows, (v) => U.formatINR(v));

        // Monthly sales (last 12 months, IST)
        const monthMap = new Map();
        const now = new Date();
        for (let i = 11; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            monthMap.set(key, 0);
        }
        activeOrders.forEach((o) => {
            const mk = U.getISTMonthKey(o.created_at);
            if (monthMap.has(mk)) monthMap.set(mk, monthMap.get(mk) + Number(o.total_amount || 0));
        });
        const monthlyRows = Array.from(monthMap.entries()).map(([k, v]) => ({ label: k, value: v }));
        U.renderBarChart(document.getElementById("rep-monthly"), monthlyRows, (v) => U.formatINR(v));

        // Shop-wise sales
        const shopSales = new Map(shops.map((s) => [s.id, { label: s.name, value: 0 }]));
        activeOrders.forEach((o) => {
            const e = shopSales.get(o.shop_id);
            if (e) e.value += Number(o.total_amount || 0);
        });
        U.renderBarChart(
            document.getElementById("rep-shop-sales"),
            Array.from(shopSales.values()).sort((a, b) => b.value - a.value),
            (v) => U.formatINR(v)
        );

        // Status counts
        const statuses = ["pending", "accepted", "preparing", "ready_for_pickup", "completed", "rejected", "cancelled"];
        U.renderBarChart(
            document.getElementById("rep-status-counts"),
            statuses.map((s) => ({ label: U.STATUS_META[s].label, value: orders.filter((o) => o.status === s).length })),
            (v) => `${v}`
        );

        // Best-selling products
        const itemStats = new Map();
        activeOrders.forEach((o) => {
            const sName = shopMap.get(o.shop_id) || "—";
            (o.order_items || []).forEach((it) => {
                const key = `${sName}::${it.product_name_snapshot}`;
                if (!itemStats.has(key)) {
                    itemStats.set(key, { name: it.product_name_snapshot, shop: sName, qty: 0, rev: 0 });
                }
                const st = itemStats.get(key);
                st.qty += Number(it.quantity || 0);
                st.rev += Number(it.subtotal || 0);
            });
        });

        const top = Array.from(itemStats.values()).sort((a, b) => b.qty - a.qty).slice(0, 15);
        const bestEl = document.getElementById("rep-best-sellers");
        if (top.length === 0) {
            bestEl.innerHTML = `<div class="state-box" style="padding:20px;"><p>No completed or active item sales yet.</p></div>`;
        } else {
            bestEl.innerHTML = `
                <div class="table-wrap">
                    <table style="min-width:480px;">
                        <thead><tr><th>#</th><th>Product</th><th>Shop</th><th>Qty Sold</th><th>Revenue</th></tr></thead>
                        <tbody>
                            ${top.map((t, i) => `
                                <tr>
                                    <td>${i + 1}</td>
                                    <td><strong>${U.escapeHTML(t.name)}</strong></td>
                                    <td>${U.escapeHTML(t.shop)}</td>
                                    <td>${t.qty}</td>
                                    <td class="price-cell">${U.formatINR(t.rev)}</td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `;
        }
    }

    function exportCSV() {
        const orders = appState.orders || [];
        const shopMap = new Map((appState.shops || []).map((s) => [s.id, s.name]));
        const profMap = new Map((appState.profiles || []).map((p) => [p.id, p]));
        const header = ["order_number", "shop", "customer_name", "customer_email", "status", "payment_status", "total_amount", "created_at_ist"];
        const lines = [header.join(",")];
        orders.forEach((o) => {
            const c = profMap.get(o.customer_id);
            lines.push([
                o.order_number,
                shopMap.get(o.shop_id) || "",
                c?.full_name || "",
                c?.email || "",
                o.status,
                o.payment_status,
                o.total_amount,
                U.formatDateTimeIST(o.created_at)
            ].map(U.csvEscape).join(","));
        });
        const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `vit-canteen-orders-${U.getISTDateKey(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    }

    function init(state) {
        appState = state;
        document.getElementById("export-csv-btn")?.addEventListener("click", exportCSV);
    }

    window.VITAdminReports = { init, render };
})();
