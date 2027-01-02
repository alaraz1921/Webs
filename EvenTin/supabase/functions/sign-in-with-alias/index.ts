import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store"
};

function json(body: unknown, status: number) {
    return Response.json(body, { status, headers });
}

serve(async (request) => {
    if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers });
    }
    if (request.method !== "POST") {
        return json({ error: "Method not allowed" }, 405);
    }

    const payload = await request.json().catch(() => null);
    const alias = typeof payload?.alias === "string" ? payload.alias.trim().toLowerCase() : "";
    const password = payload?.password;
    if (!/^[a-z0-9][a-z0-9._-]{1,39}$/.test(alias) || typeof password !== "string" || !password) {
        return json({ error: "Invalid credentials" }, 401);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !publicKey || !serviceKey) {
        return json({ error: "Sign-in unavailable" }, 503);
    }

    const options = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(url, serviceKey, options);
    const { data: profile, error: lookupError } = await admin.from("eventin_profiles")
        .select("id")
        .eq("login_alias", alias)
        .maybeSingle();
    if (lookupError) return json({ error: "Sign-in unavailable" }, 503);
    if (!profile) return json({ error: "Invalid credentials" }, 401);

    const { data: account, error: accountError } = await admin.auth.admin.getUserById(profile.id);
    if (accountError && accountError.status !== 404) {
        return json({ error: "Sign-in unavailable" }, 503);
    }
    if (!account?.user?.email) return json({ error: "Invalid credentials" }, 401);

    const client = createClient(url, publicKey, options);
    const { data, error } = await client.auth.signInWithPassword({ email: account.user.email, password });
    if (error?.status === 429) return json({ error: "Too many attempts" }, 429);
    if (error || !data.session || data.user?.id !== profile.id) {
        return json({ error: "Invalid credentials" }, 401);
    }

    return json({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token
    }, 200);
});
