const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { ...corsHeaders, "Cache-Control": "no-store" } });
}

function isHttps(url: URL) {
  return url.protocol === "https:" && !url.username && !url.password && !url.port;
}

function shortMapsUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!isHttps(url)) return null;
    const modern = url.hostname === "maps.app.goo.gl" && /^\/[\w-]+\/?$/.test(url.pathname);
    const legacy = url.hostname === "goo.gl" && /^\/maps\/[\w-]+\/?$/.test(url.pathname);
    if (!modern && !legacy) return null;
    // La ruta identifica el enlace. Los parámetros no se necesitan para resolverlo.
    url.hash = "";
    url.search = "";
    return url;
  } catch {
    return null;
  }
}

function isMapsDestination(url: URL) {
  return isHttps(url)
    && /^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(url.hostname)
    && (url.pathname === "/maps" || url.pathname.startsWith("/maps/")
      || (url.hostname.startsWith("maps.") && url.pathname === "/"));
}

async function resolveRedirect(start: URL) {
  const signal = AbortSignal.timeout(6000);
  let current = start;
  const visited = new Set<string>();
  for (let hop = 0; hop < 5; hop++) {
    if (visited.has(current.href)) return null;
    visited.add(current.href);
    const response = await fetch(current, { redirect: "manual", signal });
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || !redirectStatuses.has(response.status)) return null;

    const target = new URL(location, current);
    if (isMapsDestination(target)) return target.href;
    const next = shortMapsUrl(target.href);
    if (!next) return null;
    current = next;
  }
  return null;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return reply({ error: "Método no permitido." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "Sesión no válida." }, 401);
  const apiUrl = Deno.env.get("SUPABASE_URL");
  const apiKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!apiUrl || !apiKey) return reply({ error: "Función no configurada." }, 503);

  let url;
  try {
    if (Number(request.headers.get("Content-Length")) > 4096) {
      return reply({ error: "Solicitud demasiado larga." }, 413);
    }
    const body = await request.text();
    if (body.length > 4096) return reply({ error: "Solicitud demasiado larga." }, 413);
    url = shortMapsUrl(JSON.parse(body)?.url);
  } catch {
    return reply({ error: "Solicitud no válida." }, 400);
  }
  if (!url) return reply({ error: "Introduce un enlace corto de Google Maps." }, 400);

  try {
    // PostgREST valida el JWT y la función comprueba los permisos con la identidad del usuario.
    const access = await fetch(new URL("/rest/v1/rpc/gps_usuario_habilitado", apiUrl), {
      method: "POST",
      headers: { apikey: apiKey, Authorization: authorization, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(3000),
    });
    if (access.status === 401) return reply({ error: "Sesión no válida." }, 401);
    if (!access.ok || await access.json() !== true) return reply({ error: "Acceso no autorizado." }, 403);

    const destination = await resolveRedirect(url);
    if (!destination) return reply({ error: "No se pudo encontrar el destino en Google Maps." }, 422);
    return reply({ url: destination });
  } catch {
    return reply({ error: "No se pudo resolver el enlace corto." }, 502);
  }
});
