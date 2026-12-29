import { parseShortMapsUrl, resolveMapsDestination } from "./resolve.ts";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store"
};

function json(status: number, body: object) {
  return Response.json(body, { status, headers });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "unauthorized" });

  let url;
  try {
    url = parseShortMapsUrl((await request.json())?.url);
  } catch {
    return json(400, { error: "invalid_link" });
  }
  if (!url) return json(400, { error: "invalid_link" });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const apiKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !apiKey) return json(503, { error: "unavailable" });

    const permission = await fetch(supabaseUrl + "/rest/v1/rpc/gps_usuario_habilitado", {
      method: "POST",
      headers: { authorization, apikey: apiKey, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5000)
    });
    if (permission.status === 401) return json(401, { error: "unauthorized" });
    if (permission.status === 403) return json(403, { error: "forbidden" });
    if (!permission.ok) return json(503, { error: "unavailable" });
    if (await permission.json() !== true) return json(403, { error: "forbidden" });

    const destination = await resolveMapsDestination(url, AbortSignal.timeout(5000));
    return json(200, destination ?? { point: null, address: null });
  } catch {
    return json(502, { error: "resolve_failed" });
  }
});
