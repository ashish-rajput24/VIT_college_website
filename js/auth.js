/* ============================================================
   VIT Canteen Customer Website - Supabase Auth Module
   Handles Sign Up (optional student_id), Sign In, Sign Out,
   Email Confirmation, Password Reset & PASSWORD_RECOVERY.
   Uses ONLY the customer storageKey (separate from vendor/).
============================================================ */

(function () {
    "use strict";

    const sb = window.vitCustomerSupabase;
    const U = window.VITSiteUtils;

    const listeners = new Set();
    let state = {
        user: null,
        profile: null,
        initialized: false,
        inRecovery: false
    };

    function emit() {
        listeners.forEach((fn) => {
            try {
                fn({ ...state });
            } catch (err) {
                console.error("Auth listener error:", err);
            }
        });
    }

    function onChange(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    }

    function isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    }

    function parseAuthCallbackParams() {
        const hashRaw = window.location.hash.startsWith("#")
            ? window.location.hash.slice(1)
            : window.location.hash;
        const hashParams = new URLSearchParams(hashRaw);
        const searchParams = new URLSearchParams(window.location.search);
        const get = (k) => hashParams.get(k) || searchParams.get(k) || "";

        const error = get("error");
        const errorCode = get("error_code");
        const errorDescription = get("error_description");
        const type = get("type");
        const code = searchParams.get("code") || "";
        const hasError = Boolean(error || errorCode || errorDescription);
        const isRecovery = !hasError && type === "recovery";
        const isSignupConfirm = !hasError && (type === "signup" || type === "email");
        const isPKCE = !hasError && Boolean(code);

        let friendlyError = "";
        if (hasError) {
            if (errorCode === "otp_expired") {
                friendlyError = "This email link has expired or has already been used. Please request a new link.";
            } else if (errorCode === "flow_state_expired" || errorCode === "flow_state_not_found") {
                friendlyError = "This email link was opened in a different browser or has expired. Please try again.";
            } else {
                friendlyError = errorDescription || "Email verification failed. Please request a new link.";
            }
        }

        return {
            hasError,
            error,
            errorCode,
            errorDescription,
            friendlyError,
            type,
            code,
            isRecovery,
            isSignupConfirm,
            isPKCE
        };
    }

    function clearAuthUrlParams() {
        try {
            window.history.replaceState({}, document.title, U.getCurrentCleanUrl());
        } catch {
            // Ignore history restrictions
        }
    }

    async function loadProfile(user) {
        if (!sb || !user) return null;
        const { data, error } = await sb
            .from("profiles")
            .select("id, full_name, student_id, email, role")
            .eq("id", user.id)
            .maybeSingle();
        if (error) {
            console.warn("Could not fetch profile:", error.message);
            return null;
        }
        return data;
    }

    async function signUp({ fullName, studentId, email, password }) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };

        const cleanName = (fullName || "").trim();
        const cleanStudentId = (studentId || "").trim();
        const cleanEmail = (email || "").trim().toLowerCase();

        if (!cleanName) return { ok: false, message: "Please enter your full name." };
        if (!cleanEmail || !isValidEmail(cleanEmail)) {
            return { ok: false, message: "Please enter a valid email address." };
        }
        if (typeof password !== "string" || password.length < 8) {
            return { ok: false, message: "Password must be at least 8 characters long." };
        }

        const redirectTo = U.getSiteRootUrl();
        const metadata = { full_name: cleanName };
        if (cleanStudentId) {
            metadata.student_id = cleanStudentId;
        }

        const { data, error } = await sb.auth.signUp({
            email: cleanEmail,
            password,
            options: {
                data: metadata,
                emailRedirectTo: redirectTo
            }
        });

        if (error) {
            const raw = (error.message || "").toLowerCase();
            if (raw.includes("already registered") || raw.includes("user already exists")) {
                return { ok: false, message: "An account with this email already exists. Please sign in instead." };
            }
            if (raw.includes("profiles_student_id_uidx") || raw.includes("database error saving new user")) {
                return {
                    ok: false,
                    message: cleanStudentId
                        ? "That PRN / Roll Number may already be registered. Leave it blank or check your number and try again."
                        : "Could not create your account right now. Please try again."
                };
            }
            return { ok: false, message: error.message || "Sign-up failed. Please try again." };
        }

        // Email confirmation enabled: session is null until user clicks email link
        if (!data || !data.session) {
            return {
                ok: true,
                needsConfirmation: true,
                message: `Account created! Please check ${cleanEmail} and click the confirmation link to activate your account before signing in.`
            };
        }

        state.user = data.user;
        state.profile = await loadProfile(data.user);
        emit();
        return {
            ok: true,
            needsConfirmation: false,
            message: `Welcome to VIT Canteen, ${cleanName.split(/\s+/)[0]}!`
        };
    }

    async function signIn({ email, password }) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };

        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail || !password) {
            return { ok: false, message: "Please enter both your email address and password." };
        }

        const { data, error } = await sb.auth.signInWithPassword({
            email: cleanEmail,
            password
        });

        if (error) {
            const raw = (error.message || "").toLowerCase();
            if (raw.includes("email not confirmed")) {
                return {
                    ok: false,
                    needsConfirmation: true,
                    message: "Please confirm your email address first by clicking the link we sent to your inbox."
                };
            }
            return { ok: false, message: error.message || "Invalid email or password." };
        }

        state.user = data.user;
        state.profile = await loadProfile(data.user);
        state.inRecovery = false;
        emit();
        return {
            ok: true,
            user: data.user,
            profile: state.profile,
            message: `Welcome back, ${getDisplayName()}!`
        };
    }

    async function resendConfirmation(email) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };
        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail || !isValidEmail(cleanEmail)) {
            return { ok: false, message: "Enter your registered email address first." };
        }
        const { error } = await sb.auth.resend({
            type: "signup",
            email: cleanEmail,
            options: { emailRedirectTo: U.getSiteRootUrl() }
        });
        if (error) return { ok: false, message: error.message || "Could not resend confirmation email." };
        return { ok: true, message: `Confirmation email sent to ${cleanEmail}. Check your inbox.` };
    }

    async function sendPasswordReset(email) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };
        const cleanEmail = (email || "").trim().toLowerCase();
        if (!cleanEmail || !isValidEmail(cleanEmail)) {
            return { ok: false, message: "Please enter a valid email address." };
        }
        const redirectTo = U.getSiteRootUrl();
        const { error } = await sb.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
        if (error) return { ok: false, message: error.message || "Could not send password reset email." };
        return {
            ok: true,
            message: `If an account exists for ${cleanEmail}, a password reset link has been sent. Open the newest link in your inbox.`
        };
    }

    async function updatePassword(newPassword) {
        if (!sb) return { ok: false, message: "Supabase client failed to initialize." };
        if (typeof newPassword !== "string" || newPassword.length < 8) {
            return { ok: false, message: "New password must be at least 8 characters long." };
        }
        const { data, error } = await sb.auth.updateUser({ password: newPassword });
        if (error) {
            return { ok: false, message: error.message || "Could not update password. Your recovery link may have expired." };
        }
        state.inRecovery = false;
        state.user = data?.user || state.user;
        emit();
        return { ok: true, message: "Your password has been updated successfully!" };
    }

    async function signOut() {
        if (!sb) return;
        try {
            await sb.auth.signOut();
        } catch (err) {
            console.warn("Sign out warning:", err);
        }
        state.user = null;
        state.profile = null;
        state.inRecovery = false;
        emit();
    }

    function getDisplayName() {
        const full = state.profile?.full_name || state.user?.user_metadata?.full_name || "";
        if (full.trim()) return full.trim().split(/\s+/)[0];
        const email = state.profile?.email || state.user?.email || "";
        return email ? email.split("@")[0] : "Student";
    }

    function getState() {
        return { ...state };
    }

    async function init(callbacks) {
        const cb = callbacks || {};
        const urlParams = parseAuthCallbackParams();
        if (urlParams.isRecovery) {
            state.inRecovery = true;
        }

        if (!sb) {
            state.initialized = true;
            emit();
            return urlParams;
        }

        sb.auth.onAuthStateChange(async (event, session) => {
            if (event === "PASSWORD_RECOVERY") {
                state.inRecovery = true;
                state.user = session?.user || state.user;
                clearAuthUrlParams();
                emit();
                if (typeof cb.onRecovery === "function") cb.onRecovery();
                return;
            }
            if (event === "SIGNED_IN" && session?.user) {
                state.user = session.user;
                state.profile = await loadProfile(session.user);
                emit();
            } else if (event === "SIGNED_OUT") {
                state.user = null;
                state.profile = null;
                state.inRecovery = false;
                emit();
            }
        });

        const { data } = await sb.auth.getSession();
        if (data?.session?.user) {
            state.user = data.session.user;
            state.profile = await loadProfile(data.session.user);
        } else if (urlParams.isRecovery) {
            state.inRecovery = false;
        }

        state.initialized = true;
        emit();

        if (urlParams.hasError && typeof cb.onError === "function") {
            clearAuthUrlParams();
            cb.onError(urlParams);
        } else if (urlParams.isRecovery && data?.session && typeof cb.onRecovery === "function") {
            clearAuthUrlParams();
            cb.onRecovery();
        } else if (urlParams.isSignupConfirm && typeof cb.onConfirmed === "function") {
            clearAuthUrlParams();
            cb.onConfirmed();
        }

        return urlParams;
    }

    window.VITSiteAuth = {
        init,
        onChange,
        getState,
        getDisplayName,
        signUp,
        signIn,
        signOut,
        resendConfirmation,
        sendPasswordReset,
        updatePassword,
        parseAuthCallbackParams,
        clearAuthUrlParams
    };
})();
