/* ============================================================
   VIT Canteen Vendor Dashboard - Overview Module
   Computes all metrics from live Supabase orders & products.
============================================================ */

(function () {
    "use strict";

    const U = window.VITUtils;

    function updatePendingBadge(count) {
        const badge = document.getElementById("nav-pending-badge");
        if (!badge) return;
        badge.textContent = String(count);
        badge.classList.toggle("hidden", count <= 0);
    }

    function renderOverviewFromState(ctx) {
        const orders = ctx.orders || [];
        const products = ctx.products || [];
        const shop = ctx.shop;

        // Shop banner
        const bannerName = document.getElementById("overview-shop-name");
        const bannerDesc = document.getElementById("overview-shop-desc");
        const bannerImg = document.getElementById("overview-shop-img");
        const toggleBtn = document.getElementById("overview-toggle-shop-btn");

        if (bannerName) bannerName.textContent = shop.name;
        if (bannerDesc) bannerDesc.textContent = shop.description || "Manage orders, menu items, and availability for your shop.";
        if (bannerImg) {
            const src = U.safeImageUrl(shop.image_url);
            if (src) {
                bannerImg.src = src;
                bannerImg.alt = shop.name;
                bannerImg.classList.remove("hidden");
            } else {
                bannerImg.classList.add("hidden");
            }
        }
        if (toggleBtn) {
            toggleBtn.textContent = shop.is_open ? "Close Shop" : "Open Shop";
            toggleBtn.className = shop.is_open ? "btn btn-danger-outline" : "btn btn-success";
        }

        // Compute real stats (IST day boundary for "today")
        const todayOrders = orders.filter((o) => U.isTodayIST(o.created_at));
        const todayRevenue = todayOrders
            .filter((o) => o.status !== "rejected" && o.status !== "cancelled")
            .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

        const counts = {
            pending: 0,
            accepted: 0,
            preparing: 0,
            ready_for_pickup: 0,
            completed: 0
        };
        orders.forEach((o) => {
            if (Object.prototype.hasOwnProperty.call(counts, o.status)) {
                counts[o.status] += 1;
            }
        });

        const availableCount = products.filter((p) => p.is_available).length;

        const setText = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(val);
        };

        setText("stat-today-orders", todayOrders.length);
        setText("stat-today-date", `IST • ${U.getISTDateKey(new Date())}`);
        setText("stat-today-revenue", U.formatINR(todayRevenue));
        setText("stat-pending", counts.pending);
        setText("stat-accepted", counts.accepted);
        setText("stat-preparing", counts.preparing);
        setText("stat-ready", counts.ready_for_pickup);
        setText("stat-completed", counts.completed);
        setText("stat-menu-count", products.length);
        setText("stat-menu-avail", `${availableCount} available`);

        // Settings mini-stats stay in sync too
        setText("settings-menu-total", products.length);
        setText("settings-orders-total", orders.length);

        updatePendingBadge(counts.pending);
        renderRecentOrders(orders);
    }

    function renderRecentOrders(orders) {
        const container = document.getElementById("overview-recent-orders");
        if (!container) return;

        if (!orders || orders.length === 0) {
            container.innerHTML = `
                <div class="state-box">
                    <div class="state-icon">&#128230;</div>
                    <h4>No orders yet</h4>
                    <p>When customers place orders for your shop, they will appear here in real time.</p>
                </div>
            `;
            return;
        }

        const recent = orders.slice(0, 6);
        const rows = recent.map((order) => {
            const meta = U.STATUS_META[order.status] || { label: order.status, badgeClass: "badge-cancelled" };
            const payMeta = U.PAYMENT_STATUS_META[order.payment_status] || { label: order.payment_status, badgeClass: "pay-muted" };
            const itemCount = (order.order_items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
            const itemsSummary = (order.order_items || [])
                .map((it) => `${it.quantity}× ${it.product_name_snapshot}`)
                .join(", ") || "—";

            return `
                <tr>
                    <td><strong>${U.escapeHTML(order.order_number)}</strong></td>
                    <td>${U.escapeHTML(U.formatDateTimeIST(order.created_at))}</td>
                    <td style="max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${U.escapeHTML(itemsSummary)}">
                        ${U.escapeHTML(itemsSummary)} <span style="color: var(--muted);">(${itemCount})</span>
                    </td>
                    <td class="price-cell">${U.formatINR(order.total_amount)}</td>
                    <td><span class="badge ${meta.badgeClass}">${U.escapeHTML(meta.label)}</span></td>
                    <td><span class="badge ${payMeta.badgeClass}">${U.escapeHTML(payMeta.label)}</span></td>
                </tr>
            `;
        }).join("");

        container.innerHTML = `
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Order ID</th>
                            <th>Placed At</th>
                            <th>Items</th>
                            <th>Total</th>
                            <th>Status</th>
                            <th>Payment</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    }

    window.VITDashboard = {
        render: renderOverviewFromState,
        updatePendingBadge
    };
})();
