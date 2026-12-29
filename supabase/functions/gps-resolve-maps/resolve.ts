const mapsHost = /^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
const decimal = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const pair = new RegExp("^\\s*(" + decimal + ")\\s*,\\s*(" + decimal + ")\\s*$");
const marker = new RegExp("!3d(" + decimal + ")!4d(" + decimal + ")(?=!|$)");

export function parseShortMapsUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    const prefix = url.hostname === "maps.app.goo.gl" ? "" : url.hostname === "goo.gl" ? "/maps" : null;
    if (prefix === null || !url.pathname.startsWith(prefix + "/")) return null;
    return /^\/[a-z0-9_-]+\/?$/i.test(url.pathname.slice(prefix.length)) ? url : null;
  } catch {
    return null;
  }
}

function toPoint(match: RegExpMatchArray | null): [number, number] | null {
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

function readPoint(url: URL, parts: string[]): [number, number] | null {
  if (parts[2] === "place") {
    const data = parts.find(part => part.startsWith("data="));
    const exactPoint = toPoint(data?.match(marker) ?? null);
    if (exactPoint) return exactPoint;
  }

  if (parts[2] === "dir") {
    return toPoint((url.searchParams.get("destination") ?? "").match(pair));
  }

  for (const key of ["query", "q"]) {
    const point = toPoint((url.searchParams.get(key) ?? "").match(pair));
    if (point) return point;
  }

  if (parts[2] === "place" || parts[2] === "search") {
    try {
      return toPoint(decodeURIComponent(parts[3] ?? "").replaceAll("+", " ").match(pair));
    } catch {
      return null;
    }
  }
  return null;
}

function readDestination(url: URL) {
  if (url.protocol !== "https:" || url.port || url.username || url.password || !mapsHost.test(url.hostname)) return null;
  const parts = url.pathname.split("/");
  if (parts[1] !== "maps" && !(url.hostname.startsWith("maps.") && url.pathname === "/")) return null;

  const query = parts[2] === "dir"
    ? url.searchParams.get("destination")
    : url.searchParams.get("query") || url.searchParams.get("q");
  const text = query?.trim().replace(/\s+/g, " ") ?? "";
  const address = text.length <= 500 && text.includes(",") && /\p{L}/u.test(text) && !/^place_id:/i.test(text)
    ? text
    : null;
  return { point: readPoint(url, parts), address };
}

export async function resolveMapsDestination(initialUrl: URL, signal: AbortSignal) {
  let shortUrl = parseShortMapsUrl(initialUrl.href);
  for (let hop = 0; shortUrl && hop < 3; hop++) {
    const response = await fetch(shortUrl, { redirect: "manual", signal });
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return null;
    const next = new URL(location, shortUrl);
    shortUrl = parseShortMapsUrl(next.href);
    if (!shortUrl) return readDestination(next);
  }
  return null;
}
