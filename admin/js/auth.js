/* ============================================================
   VIT Canteen Admin Dashboard - Auth & Admin Role Guard
   Frontend check is for UX only; real enforcement is PostgreSQL
   RLS + server-side Edge Function admin verification.
============================================================ */

(function () {
    "use strict";

    const sb = window.vitAdminSupabase;

    function getAdminLoginUrl() {
        const url = new URL("login.html", window.location.href);
        url.search = "";
        url.hash = "";
        return url.toString();
    }

    function parseAuthCallbackParams() {
        const hashRaw = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : window.location.hash;
        const hashParams = new URLSearchParams(hashRaw);
        const searchParams = new URLSearchParams(window.location.search);
        const get = (k) => hashParams.get(k) || searchParams.get(k) || "";

        const error = get("error");
        const errorCode = get("error_code");
        const errorDescription = get("error_description");
        const type = get("type");
        const mode = searchParams.get("mode") || "";
        const code = searchParams.get("code") || "";
        const hasError = Boolean(error || errorCode || errorDescription);
        const isRecovery = !hasError && (type === "recovery" || mode === "recovery" || (Boolean(code) && type !== "signup"));

        let friendlyError = "";
        if (hasError) {
            friendlyError = errorCode === "otp_expired"
                ? "This password reset link has expired or was already used. Request a new link below."
                : (errorDescription || "Could not verify the reset link. Request a new link below.");
        }

        return { hasError, error, errorCode, friendlyError, isRecovery };
    }

    function clearAuthUrlParams() {
        try {
            window.history.replaceState({}, document.title, getAdminLoginUrl());
        } catch {
            // Ignore
        }
    }

    async function verifyAdminAccess() {
        if (!sb) return { ok: false, code: "no_client", message: "Supabase client failed to initialize." };

        const { data: userData, error: userErr } = await sb.auth.getUser();
        if (userErr || !userData?.user) {
            return { ok: false, code: "unauthenticated", message: "Please sign in with an administrator account." };
        }

        const { data: profile, error: profErr } = await sb
            .from("profiles")
            .select("id, full_name, email, role")
            .eq("id", userData.user.id)
            .maybeSingle();

        if (profErr) return { ok: false, code: "profile_error", message: profErr.message };
        if (!profile) return { ok: false, code: "profile_missing", message: "Admin profile not found." };
        if (profile.role !== "admin") {
            return {
                ok: false,
                code: "not_admin",
                message: `Access denied. Your account role is "${profile.role}". Administrator role required.`
            };
        }

        return { ok: true, user: userData.user, profile };
    }

    async function signInAdmin(email, password) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };
        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail || !password) return { ok: false, message: "Enter both email and password." };

        const { error } = await sb.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) return { ok: false, message: error.message || "Invalid email or password." };

        const check = await verifyAdminAccess();
        if (!check.ok) {
            await sb.auth.signOut().catch(() => {});
            return check;
        }
        return check;
    }

    async function sendPasswordReset(email) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };
        const cleanEmail = (email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return { ok: false, message: "Please enter a valid admin email address." };
        }
        const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, { redirectTo: getAdminLoginUrl() });
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: `Password reset link sent to ${cleanEmail}.` };
    }

    async function updatePassword(newPassword) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };
        if (typeof newPassword !== "string" || newPassword.length < 8) {
            return { ok: false, message: "Password must be at least 8 characters long." };
        }
        const { error } = await sb.auth.updateUser({ password: newPassword });
        if (error) return { ok: false, message: error.message };
        return { ok: true };
    }

    async function signOutAdmin(reason) {
        try {
            if (window.VITAdminApp?.stopRealtime) window.VITAdminApp.stopRealtime();
            if (sb) await sb.auth.signOut();
        } catch {
            // Ignore
        }
        window.location.replace(reason ? `login.html?reason=${encodeURIComponent(reason)}` : "login.html");
    }

    window.VITAdminAuth = {
        verifyAdminAccess,
        signInAdmin,
        sendPasswordReset,
        updatePassword,
        signOutAdmin,
        parseAuthCallbackParams,
        clearAuthUrlParams,
        getAdminLoginUrl
    };
})();
