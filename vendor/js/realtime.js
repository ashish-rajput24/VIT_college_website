/* ============================================================
   VIT Canteen Vendor Dashboard - Supabase Realtime Module
   Subscribes to postgres_changes on public.orders filtered by
   the vendor's assigned shop_id (also enforced by RLS).
============================================================ */

(function () {
    "use strict";

    const sb = window.vitSupabase;
    const U = window.VITUtils;

    let channel = null;

    function setConnectionPill(state) {
        const pill = document.getElementById("realtime-pill");
        if (!pill) return;

        if (state === "live") {
            pill.className = "status-pill pill-live";
            pill.innerHTML = `<span class="pill-dot"></span> Live`;
        } else if (state === "connecting") {
            pill.className = "status-pill pill-connecting";
            pill.innerHTML = `<span class="pill-dot"></span> Connecting...`;
        } else {
            pill.className = "status-pill pill-offline";
            pill.innerHTML = `<span class="pill-dot"></span> Offline`;
        }
    }

    function start(shopId) {
        stop();
        if (!sb || !shopId) {
            setConnectionPill("offline");
            return;
        }

        setConnectionPill("connecting");

        channel = sb
            .channel(`vendor-orders-${shopId}`)
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "orders",
                    filter: `shop_id=eq.${shopId}`
                },
                async (payload) => {
                    if (payload.eventType === "INSERT" && payload.new) {
                        const orderNum = payload.new.order_number || "New order";
                        U.showToast(`New order received: ${orderNum}`, "warning");
                        U.playNotificationChime();
                        window.VITOrders.markOrderHighlighted(payload.new.id);
                    }
                    await window.VITOrders.loadOrders({ silent: true });
                }
            )
            .subscribe((status) => {
                if (status === "SUBSCRIBED") {
                    setConnectionPill("live");
                } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
                    setConnectionPill("offline");
                } else {
                    setConnectionPill("connecting");
                }
            });
    }

    function stop() {
        if (channel && sb) {
            sb.removeChannel(channel);
            channel = null;
        }
        setConnectionPill("offline");
    }

    window.addEventListener("beforeunload", stop);

    window.VITRealtime = {
        start,
        stop
    };
})();
