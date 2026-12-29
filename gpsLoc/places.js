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

export function isShortGoogleMapsUrl(url) {
  return (url.hostname === "maps.app.goo.gl" && /^\/[a-z0-9_-]+\/?$/i.test(url.pathname))
    || (url.hostname === "goo.gl" && /^\/maps\/[a-z0-9_-]+\/?$/i.test(url.pathname));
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

export function defaultNavigationLink({ point, address }, device = navigator) {
  const { userAgent, maxTouchPoints } = device;
  const destination = point?.join(",") || address?.trim();
  if (!destination) return "";
  if (/Android/.test(userAgent)) return "geo:0,0?q=" + encodeURIComponent(destination);

  const mobile = /iPhone|iPad/.test(userAgent);
  const desktopIpad = /Macintosh/.test(userAgent) && maxTouchPoints > 1;
  if (!mobile && !desktopIpad) return "";

  const version = userAgent.match(/(?:CPU (?:iPhone )?OS |Version\/)(\d+)[_.](\d+)/);
  if (version) {
    const [, major, minor] = version.map(Number);
    if (major < 18 || (major === 18 && minor < 4)) return "";
  }

  const parameter = point ? "coordinate" : "address";
  return "geo-navigation:///place?" + parameter + "=" + encodeURIComponent(destination);
}

export function mapTarget(place) {
  const point = savedCoordinates(place);
  if (point) return { point };
  if (place.direccion) return { address: place.direccion };

  const url = googleUrl(place.enlace_google);
  if (!url) return {};
  const query = url.searchParams.get("query") || url.searchParams.get("q") || url.searchParams.get("destination");
  const marker = url.pathname.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
  if (marker) {
    try { return { point: coordinates(marker.slice(1).join(",")) }; }
    catch { /* Se puede probar la búsqueda del enlace. */ }
  }
  if (query && !query.startsWith("place_id:")) {
    try { return { point: coordinates(query) }; }
    catch { return { address: query }; }
  }
  return {};
}

export function searchKey(value) {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");
}
