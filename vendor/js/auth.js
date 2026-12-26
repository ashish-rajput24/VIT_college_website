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

    function isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    }

    function getVendorLoginUrl() {
        const url = new URL("login.html", window.location.href);
        url.search = "";
        url.hash = "";
        return url.toString();
    }

    function parseAuthCallbackParams() {
        const hashRaw = window.location.hash.startsWith("#")
            ? window.location.hash.slice(1)
            : window.location.hash;
        const hashParams = new URLSearchParams(hashRaw);
        const searchParams = new URLSearchParams(window.location.search);

        const get = (key) => hashParams.get(key) || searchParams.get(key) || "";

        const error = get("error");
        const errorCode = get("error_code");
        const errorDescription = get("error_description");
        const type = get("type");
        const mode = searchParams.get("mode") || "";
        const code = searchParams.get("code") || "";
        const hasAccessToken = hashParams.has("access_token");

        const hasError = Boolean(error || errorCode || errorDescription);
        const isRecovery = !hasError && (
            type === "recovery" ||
            mode === "recovery" ||
            (Boolean(code) && type !== "signup")
        );

        let friendlyError = "";
        if (hasError) {
            if (errorCode === "otp_expired") {
                friendlyError = "This password reset link has expired or has already been used. Please request a new reset link below.";
            } else if (errorCode === "flow_state_expired" || errorCode === "flow_state_not_found") {
                friendlyError = "This password reset link was opened in a different browser or has expired. Please request a new reset link below.";
            } else if (error === "access_denied") {
                friendlyError = errorDescription
                    ? `${errorDescription}. Please request a new reset link below.`
                    : "This password reset link is invalid or has expired. Please request a new reset link below.";
            } else {
                friendlyError = errorDescription
                    ? `${errorDescription}. Please request a new reset link below.`
                    : "Could not verify the password reset link. Please request a new reset link below.";
            }
        }

        return {
            error,
            errorCode,
            errorDescription,
            friendlyError,
            hasError,
            type,
            mode,
            code,
            hasAccessToken,
            isRecovery
        };
    }

    function clearAuthUrlParams() {
        try {
            const cleanUrl = getVendorLoginUrl();
            window.history.replaceState({}, document.title, cleanUrl);
        } catch {
            // Ignore history restrictions
        }
    }

    async function sendPasswordReset(email) {
        if (!sb) {
            return { ok: false, message: "Supabase client failed to initialize." };
        }
        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail) {
            return { ok: false, message: "Please enter your vendor email address." };
        }
        if (!isValidEmail(cleanEmail)) {
            return { ok: false, message: "Please enter a valid email address." };
        }
        const redirectTo = getVendorLoginUrl();
        const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
        if (error) {
            return { ok: false, message: error.message || "Could not send password reset email." };
        }
        return {
            ok: true,
            message: `If an account exists for ${cleanEmail}, a password reset link has been sent. Please open the newest email link.`
        };
    }

    async function updatePassword(newPassword) {
        if (!sb) {
            return { ok: false, message: "Supabase client failed to initialize." };
        }
        if (typeof newPassword !== "string" || newPassword.length < 8) {
            return { ok: false, message: "Password must be at least 8 characters long." };
        }
        if (newPassword.length > 128) {
            return { ok: false, message: "Password must be 128 characters or fewer." };
        }

        const { data, error } = await sb.auth.updateUser({ password: newPassword });
        if (error) {
            return { ok: false, message: error.message || "Could not update your password. Your recovery link may have expired." };
        }
        if (!data || !data.user) {
            return { ok: false, message: "Password update did not return a user session." };
        }
        return { ok: true, user: data.user, message: "Your password has been updated successfully." };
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
        updatePassword,
        signOutVendor,
        getVendorLoginUrl,
        parseAuthCallbackParams,
        clearAuthUrlParams
    };
})();
