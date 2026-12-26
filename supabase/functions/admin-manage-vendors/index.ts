// ============================================================
// VIT Canteen - Edge Function: admin-manage-vendors
// ------------------------------------------------------------
// Hardened server-side vendor provisioning & revocation.
//
// SECURITY GUARANTEES:
//   - SUPABASE_SERVICE_ROLE_KEY lives ONLY in Deno.env, NEVER in frontend.
//   - Strict CORS allowlist: rejects disallowed Origins with 403 and
//     never falls back to localhost.
//   - Validates request body is a plain JSON object before reading action.
//   - Verifies caller JWT via auth.getUser() AND verifies caller profile
//     role === 'admin' from public.profiles for EVERY action.
//   - Validates exact redirect URL origin AND pathname.
//   - create_vendor pre-checks existing email, verifies active shop,
//     and rolls back created Auth user/records on partial failure.
//   - resend_invite verifies target profile has role === 'vendor'.
//   - revoke_vendor validates target is a vendor, removes shop_vendors,
//     downgrades role to 'customer' (instant RLS block even on live JWTs),
//     and optionally bans login.
//   - restore_vendor refuses admins & unbanned customers, validates shop,
//     checks every Auth/DB error, and rolls back on partial failure.
//   - list_banned_users returns ONLY minimal non-sensitive fields for
//     revoked vendor restoration (no tokens, hashes, or metadata).
// ============================================================

import { createClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://ashish-rajput24.github.io"
];

const ALLOWED_REDIRECT_PATHS = new Set([
    "/vendor/login.html",
    "/VIT_college_website/vendor/login.html"
]);

const DEFAULT_REDIRECT_URL = "https://ashish-rajput24.github.io/VIT_college_website/vendor/login.html";

function getAllowedOrigins(): Set<string> {
    const extraOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean);
    return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extraOrigins]);
}

function getCorsHeaders(req: Request): { headers: Record<string, string>; originAllowed: boolean; hasOrigin: boolean } {
    const origin = (req.headers.get("origin") ?? "").trim();
    const hasOrigin = origin.length > 0;
    const allowed = getAllowedOrigins();
    const originAllowed = !hasOrigin || allowed.has(origin);

    const headers: Record<string, string> = {
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin"
    };

    // Only echo Access-Control-Allow-Origin for explicitly allowlisted origins
    if (hasOrigin && originAllowed) {
        headers["Access-Control-Allow-Origin"] = origin;
    }

    return { headers, originAllowed, hasOrigin };
}

function jsonResponse(body: Record<string, unknown>, status: number, corsHeaders: Record<string, string>): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
}

function isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function validateRedirectUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
    if (!rawUrl) {
        return { ok: true, url: DEFAULT_REDIRECT_URL };
    }
    try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            return { ok: false, error: "Invalid redirect URL protocol." };
        }
        const allowed = getAllowedOrigins();
        if (!allowed.has(parsed.origin)) {
            return { ok: false, error: "Redirect URL origin is not allowlisted." };
        }
        if (!ALLOWED_REDIRECT_PATHS.has(parsed.pathname)) {
            return { ok: false, error: "Redirect URL must point to vendor/login.html." };
        }
        if (parsed.search !== "" || parsed.hash !== "") {
            return { ok: false, error: "Redirect URL must not contain query parameters or hash fragments." };
        }
        return { ok: true, url: parsed.toString() };
    } catch {
        return { ok: false, error: "Malformed redirect URL." };
    }
}

function isUserCurrentlyBanned(authUser: { banned_until?: string | null } | null | undefined): boolean {
    if (!authUser || !authUser.banned_until) return false;
    const until = Date.parse(authUser.banned_until);
    return !Number.isNaN(until) && until > Date.now();
}

Deno.serve(async (req: Request) => {
    const { headers: corsHeaders, originAllowed, hasOrigin } = getCorsHeaders(req);

    // Reject disallowed browser origins explicitly (never fall back to localhost)
    if (hasOrigin && !originAllowed) {
        return jsonResponse({ error: "Origin not allowed." }, 403, corsHeaders);
    }

    if (req.method === "OPTIONS") {
        return new Response("ok", { status: 200, headers: corsHeaders });
    }

    if (req.method !== "POST") {
        return jsonResponse({ error: "Method not allowed." }, 405, corsHeaders);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
        return jsonResponse({ error: "Server configuration missing." }, 500, corsHeaders);
    }

    // 1. Authenticate caller from Authorization header JWT
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
        return jsonResponse({ error: "Missing authorization token." }, 401, corsHeaders);
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData?.user) {
        return jsonResponse({ error: "Invalid or expired session." }, 401, corsHeaders);
    }

    // 2. Verify caller has role === 'admin' on the server
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: callerProfile, error: profileErr } = await adminClient
        .from("profiles")
        .select("id, role")
        .eq("id", userData.user.id)
        .maybeSingle();

    if (profileErr || !callerProfile || callerProfile.role !== "admin") {
        return jsonResponse({ error: "Forbidden: administrator role required." }, 403, corsHeaders);
    }

    // 3. Parse and validate JSON object body
    let rawBody: unknown;
    try {
        rawBody = await req.json();
    } catch {
        return jsonResponse({ error: "Invalid JSON request body." }, 400, corsHeaders);
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
        return jsonResponse({ error: "Request body must be a JSON object." }, 400, corsHeaders);
    }

    const body = rawBody as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action.trim() : "";

    try {
        // ------------------------------------------------------------
        // ACTION: list_banned_users (minimal fields for Restore Vendor UI)
        // ------------------------------------------------------------
        if (action === "list_banned_users") {
            const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
                page: 1,
                perPage: 200
            });
            if (listErr) {
                return jsonResponse({ error: `Could not list accounts: ${listErr.message}` }, 500, corsHeaders);
            }

            const bannedAuthUsers = (listData?.users ?? []).filter((u) => isUserCurrentlyBanned(u));
            if (bannedAuthUsers.length === 0) {
                return jsonResponse({ ok: true, users: [] }, 200, corsHeaders);
            }

            const ids = bannedAuthUsers.map((u) => u.id);
            const { data: profiles, error: profErr } = await adminClient
                .from("profiles")
                .select("id, full_name, email, role")
                .in("id", ids);

            if (profErr) {
                return jsonResponse({ error: `Could not load profiles: ${profErr.message}` }, 500, corsHeaders);
            }

            const profMap = new Map((profiles ?? []).map((p) => [p.id, p]));
            const result = bannedAuthUsers
                .map((u) => {
                    const p = profMap.get(u.id);
                    // Only surface banned non-admin customer profiles (revoked vendors)
                    if (!p || p.role === "admin") return null;
                    return {
                        id: u.id,
                        email: p.email ?? u.email ?? "",
                        full_name: p.full_name ?? "",
                        role: p.role,
                        banned_until: u.banned_until ?? null
                    };
                })
                .filter(Boolean);

            return jsonResponse({ ok: true, users: result }, 200, corsHeaders);
        }

        // ------------------------------------------------------------
        // ACTION: create_vendor (failure-safe with rollback + pre-check)
        // ------------------------------------------------------------
        if (action === "create_vendor") {
            const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
            const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
            const shopId = typeof body.shop_id === "string" ? body.shop_id.trim() : "";
            const rawRedirect = typeof body.redirect_to === "string" ? body.redirect_to.trim() : "";

            const redirectCheck = validateRedirectUrl(rawRedirect);
            if (!redirectCheck.ok) {
                return jsonResponse({ error: redirectCheck.error }, 400, corsHeaders);
            }
            if (!fullName || fullName.length > 120) {
                return jsonResponse({ error: "Valid vendor full name (1-120 chars) is required." }, 400, corsHeaders);
            }
            if (!isValidEmail(email)) {
                return jsonResponse({ error: "Valid vendor email address is required." }, 400, corsHeaders);
            }
            if (!isValidUuid(shopId)) {
                return jsonResponse({ error: "Valid shop_id is required." }, 400, corsHeaders);
            }

            // Pre-check existing profile email so we never overwrite an admin or customer
            const { data: existingProfile, error: existingErr } = await adminClient
                .from("profiles")
                .select("id, role")
                .eq("email", email)
                .maybeSingle();

            if (existingErr) {
                return jsonResponse({ error: `Could not verify existing email: ${existingErr.message}` }, 500, corsHeaders);
            }
            if (existingProfile) {
                return jsonResponse(
                    { error: `An account with email "${email}" already exists (role: ${existingProfile.role}). Cannot create a duplicate vendor account.` },
                    409,
                    corsHeaders
                );
            }

            // Confirm shop exists and is active (if is_active column is present)
            const { data: shop, error: shopErr } = await adminClient
                .from("shops")
                .select("*")
                .eq("id", shopId)
                .maybeSingle();

            if (shopErr || !shop) {
                return jsonResponse({ error: "Assigned shop not found." }, 404, corsHeaders);
            }
            if ("is_active" in shop && shop.is_active === false) {
                return jsonResponse({ error: `Shop "${shop.name}" is deactivated. Activate it before assigning a new vendor.` }, 400, corsHeaders);
            }

            // Invite user via Supabase Auth (sends secure password setup email)
            const { data: inviteData, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(
                email,
                {
                    data: { full_name: fullName },
                    redirectTo: redirectCheck.url
                }
            );

            if (inviteErr || !inviteData?.user) {
                return jsonResponse(
                    { error: inviteErr?.message || "Could not invite vendor user (email may already exist)." },
                    400,
                    corsHeaders
                );
            }

            const newUserId = inviteData.user.id;

            // Wrap post-invite steps with full rollback cleanup on any failure
            try {
                const { error: upsertErr } = await adminClient
                    .from("profiles")
                    .upsert(
                        {
                            id: newUserId,
                            full_name: fullName,
                            email,
                            role: "vendor"
                        },
                        { onConflict: "id" }
                    );

                if (upsertErr) {
                    throw new Error(`Profile update failed: ${upsertErr.message}`);
                }

                const { error: assignErr } = await adminClient
                    .from("shop_vendors")
                    .insert({
                        shop_id: shopId,
                        vendor_id: newUserId,
                        assigned_by: callerProfile.id
                    });

                if (assignErr) {
                    throw new Error(`Shop assignment failed: ${assignErr.message}`);
                }
            } catch (setupErr) {
                // Roll back partial records: delete shop_vendors & Auth user (cascades profiles)
                await adminClient.from("shop_vendors").delete().eq("vendor_id", newUserId);
                const { error: delUserErr } = await adminClient.auth.admin.deleteUser(newUserId);
                const baseMsg = setupErr instanceof Error ? setupErr.message : "Vendor setup failed.";
                const cleanupNote = delUserErr
                    ? ` WARNING: Auth user cleanup failed (${delUserErr.message}); remove user ${newUserId} manually.`
                    : " Partial Auth user and profile were rolled back.";
                return jsonResponse({ error: baseMsg + cleanupNote }, 500, corsHeaders);
            }

            return jsonResponse(
                {
                    ok: true,
                    vendor_id: newUserId,
                    email,
                    full_name: fullName,
                    shop_id: shop.id,
                    shop_name: shop.name,
                    message: `Invitation sent to ${email} and assigned to ${shop.name}.`
                },
                201,
                corsHeaders
            );
        }

        // ------------------------------------------------------------
        // ACTION: resend_invite (vendor role verified first)
        // ------------------------------------------------------------
        if (action === "resend_invite") {
            const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
            const rawRedirect = typeof body.redirect_to === "string" ? body.redirect_to.trim() : "";

            const redirectCheck = validateRedirectUrl(rawRedirect);
            if (!redirectCheck.ok) {
                return jsonResponse({ error: redirectCheck.error }, 400, corsHeaders);
            }
            if (!isValidEmail(email)) {
                return jsonResponse({ error: "Valid email address is required." }, 400, corsHeaders);
            }

            const { data: targetProfile, error: targetErr } = await adminClient
                .from("profiles")
                .select("id, role")
                .eq("email", email)
                .maybeSingle();

            if (targetErr) {
                return jsonResponse({ error: `Could not verify vendor profile: ${targetErr.message}` }, 500, corsHeaders);
            }
            if (!targetProfile) {
                return jsonResponse({ error: "No account found for that email address." }, 404, corsHeaders);
            }
            if (targetProfile.role !== "vendor") {
                return jsonResponse({ error: `Refused: resend_invite is only allowed for vendor accounts (target role: ${targetProfile.role}).` }, 403, corsHeaders);
            }

            const { error: resetErr } = await callerClient.auth.resetPasswordForEmail(email, {
                redirectTo: redirectCheck.url
            });
            if (resetErr) {
                return jsonResponse({ error: resetErr.message || "Could not send password setup email." }, 400, corsHeaders);
            }

            return jsonResponse(
                { ok: true, message: `Password setup email sent to ${email}.` },
                200,
                corsHeaders
            );
        }

        // ------------------------------------------------------------
        // ACTION: revoke_vendor (immediate RLS lockout + Auth ban)
        // ------------------------------------------------------------
        if (action === "revoke_vendor") {
            const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
            const banUser = body.ban_user !== false;

            if (!isValidUuid(vendorId)) {
                return jsonResponse({ error: "Valid vendor_id is required." }, 400, corsHeaders);
            }
            if (vendorId === callerProfile.id) {
                return jsonResponse({ error: "You cannot revoke your own admin account." }, 400, corsHeaders);
            }

            const { data: targetProfile, error: targetErr } = await adminClient
                .from("profiles")
                .select("id, role, email")
                .eq("id", vendorId)
                .maybeSingle();

            if (targetErr || !targetProfile) {
                return jsonResponse({ error: "Vendor profile not found." }, 404, corsHeaders);
            }
            if (targetProfile.role === "admin") {
                return jsonResponse({ error: "Cannot revoke an admin account using vendor revocation." }, 403, corsHeaders);
            }
            if (targetProfile.role !== "vendor") {
                return jsonResponse({ error: `Account is not currently a vendor (role: ${targetProfile.role}).` }, 400, corsHeaders);
            }

            // Capture existing shop assignments in case role downgrade fails and we want to restore
            const { data: priorAssignments } = await adminClient
                .from("shop_vendors")
                .select("shop_id, vendor_id, assigned_by")
                .eq("vendor_id", vendorId);

            // 1. Downgrade role to 'customer' FIRST (immediately invalidates vendor RLS checks)
            const { error: roleErr } = await adminClient
                .from("profiles")
                .update({ role: "customer" })
                .eq("id", vendorId);
            if (roleErr) {
                return jsonResponse({ error: `Failed to revoke vendor role: ${roleErr.message}` }, 500, corsHeaders);
            }

            // 2. Remove all shop assignments immediately
            const { error: delErr } = await adminClient
                .from("shop_vendors")
                .delete()
                .eq("vendor_id", vendorId);
            if (delErr) {
                // Role is already downgraded so access is blocked; surface error clearly
                return jsonResponse(
                    { error: `Vendor role was downgraded to customer (access blocked), but shop assignment cleanup failed: ${delErr.message}` },
                    500,
                    corsHeaders
                );
            }

            // 3. Optionally ban Auth user so they cannot sign in or refresh sessions
            if (banUser) {
                const { error: banErr } = await adminClient.auth.admin.updateUserById(vendorId, {
                    ban_duration: "876000h"
                });
                if (banErr) {
                    return jsonResponse(
                        {
                            ok: true,
                            banned: false,
                            prior_shops_removed: priorAssignments?.length ?? 0,
                            warning: `Role and shop access revoked immediately, but Auth ban returned: ${banErr.message}`
                        },
                        200,
                        corsHeaders
                    );
                }
            }

            return jsonResponse(
                {
                    ok: true,
                    vendor_id: vendorId,
                    banned: banUser,
                    message: banUser
                        ? "Vendor access revoked immediately and login disabled."
                        : "Vendor role and shop assignments revoked."
                },
                200,
                corsHeaders
            );
        }

        // ------------------------------------------------------------
        // ACTION: restore_vendor (strict checks + rollback safety)
        // ------------------------------------------------------------
        if (action === "restore_vendor") {
            const vendorId = typeof body.vendor_id === "string" ? body.vendor_id.trim() : "";
            const shopId = typeof body.shop_id === "string" ? body.shop_id.trim() : "";

            if (!isValidUuid(vendorId)) {
                return jsonResponse({ error: "Valid vendor_id is required." }, 400, corsHeaders);
            }
            if (!isValidUuid(shopId)) {
                return jsonResponse({ error: "A valid shop_id must be selected when restoring a vendor." }, 400, corsHeaders);
            }

            // 1. Validate target profile (NEVER downgrade admin or promote arbitrary unbanned customer)
            const { data: targetProfile, error: targetErr } = await adminClient
                .from("profiles")
                .select("id, role, email, full_name")
                .eq("id", vendorId)
                .maybeSingle();

            if (targetErr) {
                return jsonResponse({ error: `Could not load target profile: ${targetErr.message}` }, 500, corsHeaders);
            }
            if (!targetProfile) {
                return jsonResponse({ error: "Target profile not found." }, 404, corsHeaders);
            }
            if (targetProfile.role === "admin") {
                return jsonResponse({ error: "Forbidden: cannot modify an admin account via restore_vendor." }, 403, corsHeaders);
            }
            if (targetProfile.role === "vendor") {
                return jsonResponse({ error: "Account is already an active vendor." }, 409, corsHeaders);
            }

            // 2. Verify Auth user exists AND is currently banned (confirms revoked vendor, not normal customer)
            const { data: authData, error: authGetErr } = await adminClient.auth.admin.getUserById(vendorId);
            if (authGetErr || !authData?.user) {
                return jsonResponse({ error: authGetErr?.message || "Auth user not found." }, 404, corsHeaders);
            }
            if (!isUserCurrentlyBanned(authData.user)) {
                return jsonResponse(
                    { error: "Refused: target account is an active customer, not a revoked/banned vendor. Cannot promote arbitrary customers." },
                    403,
                    corsHeaders
                );
            }

            // 3. Validate target shop exists and is active (before modifying account)
            const { data: shop, error: shopErr } = await adminClient
                .from("shops")
                .select("*")
                .eq("id", shopId)
                .maybeSingle();

            if (shopErr || !shop) {
                return jsonResponse({ error: "Selected shop not found." }, 404, corsHeaders);
            }
            if ("is_active" in shop && shop.is_active === false) {
                return jsonResponse({ error: `Shop "${shop.name}" is deactivated. Activate it before assigning a vendor.` }, 400, corsHeaders);
            }

            // 4. Unban Auth user (check error!)
            const { error: unbanErr } = await adminClient.auth.admin.updateUserById(vendorId, {
                ban_duration: "none"
            });
            if (unbanErr) {
                return jsonResponse({ error: `Failed to unban vendor login: ${unbanErr.message}` }, 500, corsHeaders);
            }

            // 5. Restore role = 'vendor' (rollback ban on failure)
            const { error: roleErr } = await adminClient
                .from("profiles")
                .update({ role: "vendor" })
                .eq("id", vendorId);
            if (roleErr) {
                await adminClient.auth.admin.updateUserById(vendorId, { ban_duration: "876000h" });
                return jsonResponse({ error: `Failed to restore vendor role (account re-banned): ${roleErr.message}` }, 500, corsHeaders);
            }

            // 6. Replace any stray assignments and insert the explicitly chosen shop (rollback on failure)
            const { error: clearErr } = await adminClient
                .from("shop_vendors")
                .delete()
                .eq("vendor_id", vendorId);
            if (clearErr) {
                await adminClient.from("profiles").update({ role: "customer" }).eq("id", vendorId);
                await adminClient.auth.admin.updateUserById(vendorId, { ban_duration: "876000h" });
                return jsonResponse({ error: `Failed to clear previous assignments (rolled back): ${clearErr.message}` }, 500, corsHeaders);
            }

            const { error: assignErr } = await adminClient
                .from("shop_vendors")
                .insert({
                    shop_id: shopId,
                    vendor_id: vendorId,
                    assigned_by: callerProfile.id
                });
            if (assignErr) {
                await adminClient.from("profiles").update({ role: "customer" }).eq("id", vendorId);
                await adminClient.auth.admin.updateUserById(vendorId, { ban_duration: "876000h" });
                return jsonResponse({ error: `Failed to assign shop (rolled back): ${assignErr.message}` }, 500, corsHeaders);
            }

            return jsonResponse(
                {
                    ok: true,
                    vendor_id: vendorId,
                    shop_id: shop.id,
                    shop_name: shop.name,
                    message: `Vendor account restored and assigned to ${shop.name}.`
                },
                200,
                corsHeaders
            );
        }

        return jsonResponse({ error: `Unknown action: ${action}` }, 400, corsHeaders);
    } catch (err) {
        const message = err instanceof Error ? err.message : "Unexpected server error.";
        return jsonResponse({ error: message }, 500, corsHeaders);
    }
});
