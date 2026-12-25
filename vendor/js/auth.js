/* ============================================================
   VIT Canteen Vendor Dashboard - Authentication & Role Guard
   ------------------------------------------------------------
   IMPORTANT:
   - Frontend checks are for UX routing only.
   - Real authorization is enforced by Supabase PostgreSQL RLS
     and triggers on every read, insert, update, and delete.
   - Never hardcode vendor UUIDs or shop IDs here.
============================================================ */

(function () {
    "use strict";

    const sb = window.vitSupabase;

    async function verifyVendorAccess() {
        if (!sb) {
            return { ok: false, code: "client_missing", message: "Supabase client failed to initialize. Check your internet connection and reload." };
        }

        const { data: userData, error: userErr } = await sb.auth.getUser();
        if (userErr || !userData || !userData.user) {
            return { ok: false, code: "unauthenticated", message: "Please sign in with your vendor account." };
        }

        const user = userData.user;

        // Fetch caller's profile from database (RLS permits reading only own profile)
        const { data: profile, error: profileErr } = await sb
            .from("profiles")
            .select("id, full_name, email, role")
            .eq("id", user.id)
            .maybeSingle();

        if (profileErr) {
            return { ok: false, code: "profile_error", message: `Could not verify your account profile: ${profileErr.message}` };
        }

        if (!profile) {
            return { ok: false, code: "profile_missing", message: "Your account profile was not found. Contact the canteen administrator." };
        }

        if (profile.role !== "vendor") {
            const roleLabel = profile.role || "unknown";
            const extra = profile.role === "admin"
                ? " Admin accounts use the Admin Dashboard (coming in the next phase), not the vendor portal."
                : " Only authorized shopkeeper/vendor accounts can access this dashboard.";
            return {
                ok: false,
                code: "not_vendor",
                role: profile.role,
                message: `Access denied. Your account role is "${roleLabel}".${extra}`
            };
        }

        // Fetch vendor's assigned shop(s) from shop_vendors (RLS returns only own rows)
        const { data: assignments, error: assignErr } = await sb
            .from("shop_vendors")
            .select("id, shop_id, created_at, shops(id, slug, name, description, image_url, contact_phone, is_open, display_order)")
            .eq("vendor_id", user.id);

        if (assignErr) {
            return { ok: false, code: "assignment_error", message: `Could not verify your shop assignment: ${assignErr.message}` };
        }

        const validAssignments = (assignments || []).filter((row) => row && row.shops);
        if (validAssignments.length === 0) {
            return {
                ok: false,
                code: "no_shop",
                message: "No shop is assigned to your vendor account yet. Please contact the VIT Canteen administrator."
            };
        }

        const primary = validAssignments[0];
        return {
            ok: true,
            user,
            profile,
            shop: primary.shops,
            assignmentId: primary.id,
            assignments: validAssignments
        };
    }

    async function signInVendor(email, password) {
        if (!sb) {
            return { ok: false, message: "Supabase client failed to initialize." };
        }

        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail || !password) {
            return { ok: false, message: "Please enter both your email address and password." };
        }

        const { data, error } = await sb.auth.signInWithPassword({
            email: cleanEmail,
            password
        });

        if (error) {
            return { ok: false, message: error.message || "Invalid email or password." };
        }

        if (!data || !data.user) {
            return { ok: false, message: "Sign-in did not return a valid session." };
        }

        const verification = await verifyVendorAccess();
        if (!verification.ok) {
            // Immediately sign out unauthorized users so no stale session remains
            await sb.auth.signOut();
            return verification;
        }

        return verification;
    }

    async function sendPasswordReset(email) {
        if (!sb) {
            return { ok: false, message: "Supabase client failed to initialize." };
        }
        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail) {
            return { ok: false, message: "Enter your vendor email address first, then click Forgot Password." };
        }
        const redirectTo = window.location.href.split("#")[0].split("?")[0];
        const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
        if (error) {
            return { ok: false, message: error.message || "Could not send password reset email." };
        }
        return { ok: true, message: `Password reset link sent to ${cleanEmail}. Check your inbox.` };
    }

    async function signOutVendor(reasonMessage) {
        try {
            if (window.VITRealtime && typeof window.VITRealtime.stop === "function") {
                window.VITRealtime.stop();
            }
            if (sb) {
                await sb.auth.signOut();
            }
        } catch (err) {
            console.warn("Sign out warning:", err);
        }

        const target = reasonMessage
            ? `login.html?reason=${encodeURIComponent(reasonMessage)}`
            : "login.html";
        window.location.replace(target);
    }

    window.VITAuth = {
        verifyVendorAccess,
        signInVendor,
        sendPasswordReset,
        signOutVendor
    };
})();
