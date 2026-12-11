export function coordinates(value) {
  if (!value.trim()) return null;
  const parts = value.split(",").map(part => part.trim());
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
  if (parts.length !== 2 || !parts.every(part => decimal.test(part))) {
    throw new Error("Introduce la latitud y la longitud separadas por coma, con punto decimal.");
  }
  const [lat, lng] = parts.map(Number);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    throw new Error("La latitud debe estar entre −90 y 90 y la longitud entre −180 y 180.");
  }
  return [lat, lng];
}

export function googleUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname;
    const isGoogle = /^(?:(?:www|maps)\.)?google\.(?:com|es|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host);
    const isMaps = url.pathname === "/maps" || url.pathname.startsWith("/maps/");
    if (host === "maps.app.goo.gl" || (host === "goo.gl" && isMaps)
        || (isGoogle && (isMaps || (host.startsWith("maps.") && url.pathname === "/")))) return url;
  } catch { /* El enlace es opcional. */ }
  return null;
}

export function savedCoordinates(place) {
  return place.latitud == null || place.longitud == null ? null : [place.latitud, place.longitud];
}

export function navigationLinks(place) {
  const point = savedCoordinates(place)?.join(",");
  const query = point || place.direccion;
  const google = googleUrl(place.enlace_google)?.href
    || (query && "https://www.google.com/maps/search/?" + new URLSearchParams({ api: "1", query }));
  const waze = query && "https://waze.com/ul?" + new URLSearchParams({
    ...(point ? { ll: point } : { q: query }), navigate: "yes"
  });
  return { google, waze };
}

export function isShortGoogleUrl(url) {
  return url.hostname === "maps.app.goo.gl" || url.hostname === "goo.gl";
}

function decodeMapsValue(value) {
  try { return decodeURIComponent(value); }
  catch { return value; }
}

function mapsPoint(value) {
  try { return coordinates(value); }
  catch { return null; }
}

export function googleMapTarget(url) {
  if (!url || isShortGoogleUrl(url)) return {};
  const path = decodeMapsValue(url.pathname);
  const marker = path.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
  if (marker) {
    const point = mapsPoint(marker.slice(1).join(","));
    if (point) return { point };
  }

  const query = ["destination", "query", "q"].map(key => url.searchParams.get(key)?.trim())
    .find(value => value && !/^place_id:/i.test(value));
  const pathPart = url.pathname.match(/^\/maps\/(?:place|search)\/([^/]+)/)?.[1];
  const placeName = pathPart ? decodeMapsValue(pathPart.replace(/\+/g, " ")).trim() : "";
  for (const value of [query, placeName]) {
    const point = value && mapsPoint(value);
    if (point) return { point };
  }
  if (query && !/^[\s+\d.,-]+$/.test(query)) return { address: query };
  if (placeName && !placeName.startsWith("@") && !/^[\s+\d.,-]+$/.test(placeName)) {
    return { address: placeName };
  }

  const center = path.match(/\/\@(-?[\d.]+),(-?[\d.]+)(?:[,/]|$)/);
  for (const value of [url.searchParams.get("ll"), url.searchParams.get("center"), center?.slice(1).join(",")]) {
    const point = value && mapsPoint(value);
    if (point) return { point };
  }
  return {};
}

export function mapTarget(place) {
  const point = savedCoordinates(place);
  if (point) return { point };
  if (place.direccion) return { address: place.direccion };
  return googleMapTarget(googleUrl(place.enlace_google));
}

export function searchKey(value) {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");
}
