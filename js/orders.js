/* ============================================================
   VIT Canteen Customer Website - Order History & Live Tracking
   - Displays authenticated customer's own orders (RLS enforced)
   - Live Supabase Realtime status updates scoped by customer_id
   - Allows cancelling ONLY pending orders (also enforced by DB)
============================================================ */

(function () {
    "use strict";

    const sb = window.vitCustomerSupabase;
    const U = window.VITSiteUtils;

    let orders = [];
    let activeFilter = "all";
    let realtimeChannel = null;
    let currentUserId = null;

    function setRealtimePill(state) {
        const pill = document.getElementById("orders-live-pill");
        if (!pill) return;
        if (state === "live") {
            pill.className = "live-pill live-on";
            pill.textContent = "● Live Updates";
        } else if (state === "connecting") {
            pill.className = "live-pill live-wait";
            pill.textContent = "● Connecting...";
        } else {
            pill.className = "live-pill live-off";
            pill.textContent = "● Offline";
        }
    }

    function stopRealtime() {
        if (realtimeChannel && sb) {
            sb.removeChannel(realtimeChannel);
            realtimeChannel = null;
        }
        setRealtimePill("off");
    }

    function startRealtime(userId) {
        stopRealtime();
        if (!sb || !userId) return;
        setRealtimePill("connecting");

        realtimeChannel = sb
            .channel(`customer-orders-${userId}`)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "orders",
                    filter: `customer_id=eq.${userId}`
                },
                async (payload) => {
                    if (payload.eventType === "UPDATE" && payload.new) {
                        const meta = U.STATUS_META[payload.new.status] || { label: payload.new.status };
                        U.showToast(`Order ${payload.new.order_number || ""} updated: ${meta.label}`);
                    }
                    await loadOrders({ silent: true });
                }
            )
            .subscribe((status) => {
                if (status === "SUBSCRIBED") setRealtimePill("live");
                else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") setRealtimePill("off");
                else setRealtimePill("connecting");
            });
    }

    function renderProgressBar(status) {
        const meta = U.STATUS_META[status];
        if (!meta || meta.step < 0) {
            const label = status === "rejected"
                ? "This order was rejected by the shop."
                : "This order was cancelled.";
            return `<div class="order-terminal-banner ${status === "rejected" ? "banner-rejected" : "banner-cancelled"}">${U.escapeHTML(label)}</div>`;
        }

        const stepsHtml = U.ORDER_STEPS.map((step, idx) => {
            const cls = idx < meta.step
                ? "step-done"
                : idx === meta.step
                    ? "step-current"
                    : "step-todo";
            return `
                <div class="tracker-step ${cls}">
                    <span class="tracker-dot">${idx < meta.step ? "&#10003;" : idx + 1}</span>
                    <span class="tracker-label">${U.escapeHTML(step.label)}</span>
                </div>
            `;
        }).join("");

        return `<div class="order-tracker">${stepsHtml}</div>`;
    }

    function filterOrders() {
        if (activeFilter === "all") return orders;
        if (activeFilter === "active") {
            return orders.filter((o) => ["pending", "accepted", "preparing", "ready_for_pickup"].includes(o.status));
        }
        if (activeFilter === "closed") {
            return orders.filter((o) => ["rejected", "cancelled"].includes(o.status));
        }
        return orders.filter((o) => o.status === activeFilter);
    }

    function renderOrders() {
        const listEl = document.getElementById("customer-orders-list");
        const countEl = document.getElementById("orders-count-note");
        if (!listEl) return;

        const filtered = filterOrders();
        if (countEl) {
            countEl.textContent = orders.length === 0
                ? ""
                : `Showing ${filtered.length} of ${orders.length} order${orders.length === 1 ? "" : "s"}`;
        }

        if (orders.length === 0) {
            listEl.innerHTML = `
                <div class="empty-state">
                    <p style="font-size: 38px; margin-bottom: 10px;">&#128230;</p>
                    <h3 style="margin-bottom: 6px;">No orders yet</h3>
                    <p style="margin-bottom: 16px;">Browse our 6 canteen shops and place your first order.</p>
                    <a href="index.html#categories" class="btn-primary">Explore Shops</a>
                </div>
            `;
            return;
        }

        if (filtered.length === 0) {
            listEl.innerHTML = `
                <div class="empty-state">
                    <p>No orders match the selected filter.</p>
                </div>
            `;
            return;
        }

        listEl.innerHTML = filtered.map((order) => {
            const meta = U.STATUS_META[order.status] || { label: order.status, cls: "status-cancelled" };
            const payMeta = U.PAYMENT_STATUS_META[order.payment_status] || { label: order.payment_status, cls: "pay-muted" };
            const shopName = order.shops?.name || "Canteen Shop";
            const shopHref = order.shops?.slug ? U.getShopPageHref(order.shops.slug, "") : "";
            const isValueXpress = order.shops?.slug === window.VIT_SITE_CONFIG.VALUE_XPRESS_SLUG;

            const itemsHtml = (order.order_items || []).map((item) => `
                <li>
                    <span><strong>${U.escapeHTML(item.quantity)}&times;</strong> ${U.escapeHTML(item.product_name_snapshot)} <span class="order-unit-price">(${U.formatINR(item.unit_price_snapshot)} each)</span></span>
                    <strong>${U.formatINR(item.subtotal)}</strong>
                </li>
            `).join("");

            const cancelBtn = order.status === "pending"
                ? `<button type="button" class="btn-cancel-order" data-cancel-id="${U.escapeHTML(order.id)}" data-cancel-num="${U.escapeHTML(order.order_number)}">Cancel Order</button>`
                : "";

            return `
                <article class="history-order-card" data-order-id="${U.escapeHTML(order.id)}">
                    <div class="history-order-head">
                        <div>
                            <div class="history-order-num">${U.escapeHTML(order.order_number)}</div>
                            <div class="history-order-shop">
                                ${shopHref ? `<a href="${U.escapeHTML(shopHref)}">${U.escapeHTML(shopName)}</a>` : U.escapeHTML(shopName)}
                                &bull; ${U.escapeHTML(U.formatDateTimeIST(order.created_at))}
                            </div>
                        </div>
                        <div class="history-badges">
                            <span class="status-badge ${meta.cls}">${U.escapeHTML(meta.label)}</span>
                            <span class="status-badge ${payMeta.cls}">${U.escapeHTML(payMeta.label)}</span>
                        </div>
                    </div>

                    ${renderProgressBar(order.status)}

                    <ul class="history-items-list">${itemsHtml}</ul>

                    ${isValueXpress ? `<p class="history-gst-note">${U.escapeHTML(window.VIT_SITE_CONFIG.GST_NOTICE)}</p>` : ""}

                    <div class="history-order-foot">
                        <div>
                            <span class="history-pay-method">Payment: Cash on Pickup</span>
                            <strong class="history-total">Total: ${U.formatINR(order.total_amount)}</strong>
                        </div>
                        <div class="history-actions">
                            ${shopHref ? `<a href="${U.escapeHTML(shopHref)}" class="btn-outline btn-sm-link">View Shop</a>` : ""}
                            ${cancelBtn}
                        </div>
                    </div>
                </article>
            `;
        }).join("");

        listEl.querySelectorAll("[data-cancel-id]").forEach((btn) => {
            btn.addEventListener("click", () => {
                cancelOrder(btn.dataset.cancelId, btn.dataset.cancelNum, btn);
            });
        });
    }

    async function cancelOrder(orderId, orderNumber, btn) {
        const ok = window.confirm(`Cancel pending order ${orderNumber}? This cannot be undone.`);
        if (!ok) return;

        btn.disabled = true;
        btn.textContent = "Cancelling...";

        const { error } = await sb
            .from("orders")
            .update({ status: "cancelled" })
            .eq("id", orderId);

        if (error) {
            btn.disabled = false;
            btn.textContent = "Cancel Order";
            U.showToast(error.message || "Could not cancel order. It may already have been accepted.", "error");
            await loadOrders({ silent: true });
            return;
        }

        U.showToast(`Order ${orderNumber} cancelled.`);
        await loadOrders({ silent: true });
    }

    async function loadOrders(options) {
        const listEl = document.getElementById("customer-orders-list");
        const errorEl = document.getElementById("orders-error");
        const opts = options || {};
        if (!listEl || !sb) return;

        errorEl?.classList.add("hidden");

        if (!opts.silent) {
            listEl.innerHTML = `<div class="empty-state"><div class="loading-spinner"></div><p>Loading your orders...</p></div>`;
        }

        const { data, error } = await sb
            .from("orders")
            .select(`
                id,
                order_number,
                shop_id,
                total_amount,
                status,
                payment_method,
                payment_status,
                created_at,
                updated_at,
                shops ( id, name, slug, image_url ),
                order_items (
                    id,
                    product_id,
                    product_name_snapshot,
                    unit_price_snapshot,
                    quantity,
                    subtotal
                )
            `)
            .order("created_at", { ascending: false })
            .limit(100);

        if (error) {
            if (errorEl) {
                errorEl.textContent = `Could not load orders: ${error.message}`;
                errorEl.classList.remove("hidden");
            }
            listEl.innerHTML = `<div class="empty-state"><p>Failed to load your orders. Please refresh the page.</p></div>`;
            return;
        }

        orders = data || [];
        renderOrders();
    }

    function initOrdersPage() {
        const signedOutBox = document.getElementById("orders-signed-out");
        const signedInBox = document.getElementById("orders-signed-in");
        if (!signedOutBox || !signedInBox) return;

        document.getElementById("orders-login-btn")?.addEventListener("click", () => {
            window.VITCustomerApp?.openAuthModal("signin");
        });

        document.getElementById("orders-refresh-btn")?.addEventListener("click", () => {
            loadOrders();
        });

        document.getElementById("orders-filter-tabs")?.addEventListener("click", (e) => {
            const btn = e.target.closest(".tab-btn");
            if (!btn) return;
            document.querySelectorAll("#orders-filter-tabs .tab-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            activeFilter = btn.dataset.filter || "all";
            renderOrders();
        });

        const syncAuthState = async (authState) => {
            if (!authState.user) {
                currentUserId = null;
                orders = [];
                stopRealtime();
                signedOutBox.classList.remove("hidden");
                signedInBox.classList.add("hidden");
                return;
            }
            signedOutBox.classList.add("hidden");
            signedInBox.classList.remove("hidden");
            if (currentUserId !== authState.user.id) {
                currentUserId = authState.user.id;
                await loadOrders();
                startRealtime(currentUserId);
            }
        };

        window.VITSiteAuth.onChange(syncAuthState);
        if (window.VITSiteAuth.getState().initialized) {
            syncAuthState(window.VITSiteAuth.getState());
        }

        window.addEventListener("beforeunload", stopRealtime);
    }

    window.VITSiteOrders = {
        initOrdersPage,
        loadOrders,
        stopRealtime
    };
})();
