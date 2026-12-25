/* ============================================================
   VIT Canteen Vendor Dashboard - Orders Management Module
   - Loads orders & order_items scoped to assigned shop
   - Enforces valid status lifecycle transitions
   - Respects RLS (customer profile PII is not exposed to vendors)
============================================================ */

(function () {
    "use strict";

    const sb = window.vitSupabase;
    const U = window.VITUtils;

    let appCtx = null;
    let activeStatus = "all";
    let highlightedOrderIds = new Set();

    function getElements() {
        return {
            errorBox: document.getElementById("orders-error"),
            listContainer: document.getElementById("orders-list-container"),
            searchInput: document.getElementById("orders-search"),
            dateFilter: document.getElementById("orders-date-filter"),
            statusTabs: document.getElementById("order-status-tabs"),
            refreshBtn: document.getElementById("orders-refresh-btn")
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

    function getFilteredOrders() {
        const { searchInput, dateFilter } = getElements();
        const query = (searchInput?.value || "").trim().toLowerCase();
        const dateMode = dateFilter?.value || "all";

        return (appCtx.orders || []).filter((o) => {
            if (activeStatus !== "all" && o.status !== activeStatus) return false;
            if (dateMode === "today" && !U.isTodayIST(o.created_at)) return false;
            if (query) {
                const itemsText = (o.order_items || []).map((i) => i.product_name_snapshot).join(" ");
                const hay = `${o.order_number} ${o.customer_id} ${itemsText}`.toLowerCase();
                if (!hay.includes(query)) return false;
            }
            return true;
        });
    }

    function renderActionButtons(order) {
        const allowed = U.ALLOWED_TRANSITIONS[order.status] || [];
        if (allowed.length === 0) {
            return `<span style="font-size: 12.5px; color: var(--muted); font-weight: 600;">No further actions (terminal status).</span>`;
        }

        const buttons = [];
        if (order.status === "pending") {
            buttons.push(`<button type="button" class="btn btn-success btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="accepted">Accept Order</button>`);
            buttons.push(`<button type="button" class="btn btn-danger-outline btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="rejected">Reject</button>`);
        } else if (order.status === "accepted") {
            buttons.push(`<button type="button" class="btn btn-info btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="preparing">Start Preparing</button>`);
            buttons.push(`<button type="button" class="btn btn-danger-outline btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="rejected">Reject</button>`);
        } else if (order.status === "preparing") {
            buttons.push(`<button type="button" class="btn btn-primary btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="ready_for_pickup">Mark Ready for Pickup</button>`);
        } else if (order.status === "ready_for_pickup") {
            if (order.payment_status === "pending") {
                buttons.push(`<button type="button" class="btn btn-success btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="completed" data-mark-paid="true">Complete &amp; Mark Paid</button>`);
                buttons.push(`<button type="button" class="btn btn-secondary btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="ready_for_pickup" data-mark-paid="true">Mark Paid Only</button>`);
            } else {
                buttons.push(`<button type="button" class="btn btn-success btn-sm order-action-btn" data-id="${U.escapeHTML(order.id)}" data-status="completed">Mark Completed</button>`);
            }
        }

        return buttons.join("");
    }

    function renderOrders() {
        const { listContainer } = getElements();
        if (!listContainer) return;

        const allOrders = appCtx.orders || [];
        const filtered = getFilteredOrders();

        if (allOrders.length === 0) {
            listContainer.innerHTML = `
                <div class="state-box">
                    <div class="state-icon">&#128230;</div>
                    <h4>No orders received yet</h4>
                    <p>New orders placed by students for <strong>${U.escapeHTML(appCtx.shop.name)}</strong> will appear here automatically.</p>
                </div>
            `;
            return;
        }

        if (filtered.length === 0) {
            listContainer.innerHTML = `
                <div class="state-box">
                    <div class="state-icon">&#128269;</div>
                    <h4>No orders match this filter</h4>
                    <p>Try selecting "All" status or clearing your search.</p>
                </div>
            `;
            return;
        }

        listContainer.innerHTML = `<div class="orders-grid">` + filtered.map((order) => {
            const meta = U.STATUS_META[order.status] || { label: order.status, badgeClass: "badge-cancelled" };
            const payMeta = U.PAYMENT_STATUS_META[order.payment_status] || { label: order.payment_status, badgeClass: "pay-muted" };
            const isNew = highlightedOrderIds.has(order.id);
            const itemsHtml = (order.order_items || []).map((item) => `
                <li>
                    <span><span class="order-item-qty">${U.escapeHTML(item.quantity)}&times;</span> ${U.escapeHTML(item.product_name_snapshot)}</span>
                    <strong>${U.formatINR(item.subtotal)}</strong>
                </li>
            `).join("") || `<li style="color: var(--muted);">No line items found.</li>`;

            return `
                <article class="order-card ${isNew ? "order-new" : ""}" data-order-id="${U.escapeHTML(order.id)}">
                    <div class="order-card-head">
                        <div>
                            <div class="order-num">${U.escapeHTML(order.order_number)}</div>
                            <div class="order-time">${U.escapeHTML(U.formatDateTimeIST(order.created_at))}</div>
                        </div>
                        <div class="order-badges">
                            <span class="badge ${meta.badgeClass}">${U.escapeHTML(meta.label)}</span>
                            <span class="badge ${payMeta.badgeClass}">${U.escapeHTML(payMeta.label)}</span>
                        </div>
                    </div>

                    <div class="order-customer">
                        <span><strong>Customer Ref:</strong> #${U.escapeHTML(U.shortRef(order.customer_id))}</span>
                        <span>Cash on Pickup</span>
                    </div>

                    <ul class="order-items-list">${itemsHtml}</ul>

                    <div class="order-card-foot">
                        <div>
                            <span class="order-total-label">Order Total</span>
                            <span class="order-total-value">${U.formatINR(order.total_amount)}</span>
                        </div>
                    </div>

                    <div class="order-actions">${renderActionButtons(order)}</div>
                </article>
            `;
        }).join("") + `</div>`;
    }

    async function loadOrders(options) {
        showError("");
        const opts = options || {};
        const { listContainer } = getElements();

        const { data, error } = await sb
            .from("orders")
            .select(`
                id,
                order_number,
                customer_id,
                shop_id,
                total_amount,
                status,
                payment_method,
                payment_status,
                created_at,
                updated_at,
                order_items (
                    id,
                    product_id,
                    product_name_snapshot,
                    unit_price_snapshot,
                    quantity,
                    subtotal
                )
            `)
            .eq("shop_id", appCtx.shop.id)
            .order("created_at", { ascending: false })
            .limit(200);

        if (error) {
            showError(`Failed to load orders: ${error.message}`);
            if (listContainer && !opts.silent) {
                listContainer.innerHTML = `
                    <div class="state-box">
                        <div class="state-icon">&#9888;</div>
                        <h4>Could not load orders</h4>
                        <p>${U.escapeHTML(error.message)}</p>
                    </div>
                `;
            }
            return;
        }

        appCtx.orders = data || [];
        renderOrders();
        window.VITDashboard.render(appCtx);
    }

    async function updateOrderStatus(orderId, nextStatus, markPaid, buttonEl) {
        const card = buttonEl.closest(".order-card");
        const buttons = card ? card.querySelectorAll("button") : [buttonEl];
        buttons.forEach((b) => { b.disabled = true; });

        const payload = { status: nextStatus };
        if (markPaid) {
            payload.payment_status = "paid";
        }

        const { error } = await sb
            .from("orders")
            .update(payload)
            .eq("id", orderId)
            .eq("shop_id", appCtx.shop.id);

        if (error) {
            buttons.forEach((b) => { b.disabled = false; });
            U.showToast(`Order update rejected: ${error.message}`, "error");
            return;
        }

        highlightedOrderIds.delete(orderId);
        const label = (U.STATUS_META[nextStatus] || {}).label || nextStatus;
        U.showToast(
            markPaid && nextStatus === "ready_for_pickup"
                ? "Order marked as Paid"
                : `Order updated to ${label}`,
            "success"
        );
        await loadOrders({ silent: true });
    }

    function markOrderHighlighted(orderId) {
        highlightedOrderIds.add(orderId);
        setTimeout(() => {
            highlightedOrderIds.delete(orderId);
            const el = document.querySelector(`.order-card[data-order-id="${orderId}"]`);
            el?.classList.remove("order-new");
        }, 18000);
    }

    function init(ctx) {
        appCtx = ctx;
        const el = getElements();

        el.searchInput.addEventListener("input", renderOrders);
        el.dateFilter.addEventListener("change", renderOrders);
        el.refreshBtn.addEventListener("click", () => loadOrders());

        el.statusTabs.addEventListener("click", (event) => {
            const btn = event.target.closest(".tab-btn");
            if (!btn) return;
            el.statusTabs.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activeStatus = btn.dataset.status || "all";
            renderOrders();
        });

        el.listContainer.addEventListener("click", (event) => {
            const btn = event.target.closest(".order-action-btn");
            if (!btn) return;
            const orderId = btn.dataset.id;
            const nextStatus = btn.dataset.status;
            const markPaid = btn.dataset.markPaid === "true";

            if (nextStatus === "rejected") {
                const confirmed = window.confirm("Reject this order? Rejected orders cannot be reopened.");
                if (!confirmed) return;
            }

            updateOrderStatus(orderId, nextStatus, markPaid, btn);
        });
    }

    window.VITOrders = {
        init,
        loadOrders,
        markOrderHighlighted
    };
})();
