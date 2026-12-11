import { coordinates, mapTarget } from "./places.js";

const leafletUrl = "https://unpkg.com/leaflet@1.9.4/dist/";
const geocoderUrl = "https://photon.komoot.io/";
const geocodingCache = new Map();
const tileError = "No se pudo cargar el fondo del mapa.";
let leaflet;

function loadLeaflet() {
  if (!leaflet) {
    const styles = document.createElement("link");
    styles.rel = "stylesheet";
    styles.href = leafletUrl + "leaflet.css";
    styles.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
    const script = document.createElement("script");
    script.src = leafletUrl + "leaflet.js";
    script.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    leaflet = Promise.all([styles, script].map(node => new Promise((resolve, reject) => {
      node.crossOrigin = "anonymous";
      node.onload = resolve;
      node.onerror = () => reject(new Error("No se pudo cargar el mapa. Comprueba tu conexión."));
      document.head.append(node);
    }))).then(() => window.L).catch(error => {
      styles.remove();
      script.remove();
      leaflet = null;
      throw error;
    });
  }
  return leaflet;
}

async function lookup(path, query, signal) {
  const params = new URLSearchParams({ ...query, limit: "1", lang: "default" });
  const url = new URL(path + "?" + params, geocoderUrl).href;
  if (geocodingCache.has(url)) return geocodingCache.get(url);

  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  if (!response.ok) throw new Error("El servicio de direcciones no está disponible. Inténtalo de nuevo.");
  const { features } = await response.json();
  const match = features[0] ?? null;
  if (geocodingCache.size >= 100) geocodingCache.delete(geocodingCache.keys().next().value);
  geocodingCache.set(url, match);
  return match;
}

async function findAddress(query, signal) {
  const match = await lookup("api/", { q: query }, signal);
  if (!match) return null;
  const [lng, lat] = match.geometry.coordinates;
  return { point: coordinates(lat + "," + lng), label: match.properties.name || query };
}

export async function reverseAddress([lat, lng], signal) {
  const match = await lookup("reverse", { lat: String(lat), lon: String(lng), radius: "0.5" }, signal);
  if (!match) return "";
  const { name, street, housenumber, postcode, district, city, county, state, country } = match.properties;
  const streetAddress = [street, housenumber].filter(Boolean).join(" ");
  const locality = [postcode, city || district || county].filter(Boolean).join(" ");
  return [...new Set([streetAddress || name, locality, state, country].filter(Boolean))].join(", ").slice(0, 500);
}

export function createMapView({ onPick }) {
  const container = document.getElementById("map");
  const title = document.getElementById("map-title");
  const notes = document.getElementById("map-notes");
  const status = document.getElementById("map-status");
  const form = document.getElementById("map-search");
  const search = form.elements.query;
  const submit = document.getElementById("map-search-submit");
  const pick = document.getElementById("map-pick");
  const pickLabel = document.getElementById("map-pick-label");
  let map;
  let leafletApi;
  let marker;
  let pending;
  let selecting = false;

  function message(value) {
    status.textContent = value;
    status.hidden = !value;
  }

  function setPicking(value) {
    selecting = value;
    pick.setAttribute("aria-pressed", String(value));
    pickLabel.textContent = value ? "Cancelar selección" : "Añadir localización";
    container.classList.toggle("map-picking", value);
    message(value ? "Pulsa en el mapa para elegir el punto." : "");
  }

  function nextRequest() {
    pending?.abort();
    pending = new AbortController();
    return pending.signal;
  }

  function close() {
    pending?.abort();
    map?.remove();
    map = null;
    marker = null;
    container.hidden = true;
    search.value = "";
    submit.disabled = true;
    pick.disabled = true;
    setPicking(false);
  }

  function mark(point, label) {
    const [lat, lng] = point;
    const position = [Math.max(-85.05112878, Math.min(85.05112878, lat)), lng];
    marker?.remove();
    marker = leafletApi.circleMarker(position, { radius: 8, color: "#fff", weight: 3, fillColor: "#205843", fillOpacity: 1 })
      .addTo(map);
    if (label) {
      const tooltip = document.createElement("span");
      tooltip.textContent = label;
      marker.bindTooltip(tooltip);
    }
    return position;
  }

  async function open(place, missing = false) {
    close();
    const signal = nextRequest();
    const name = place?.nombre || "Mapa";
    title.textContent = name;
    title.title = name;
    notes.textContent = place?.notas || "";
    notes.hidden = !place?.notas;
    message("Cargando mapa…");
    try {
      leafletApi = await loadLeaflet();
      if (signal.aborted) return;
      container.hidden = false;
      map = leafletApi.map(container).setView([40.2, -3.7], 6);
      leafletApi.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      }).on("tileerror", () => { if (!status.textContent) message(tileError); })
        .on("tileload", () => { if (status.textContent === tileError) message(""); })
        .addTo(map);
      map.on("click", ({ latlng }) => {
        if (!selecting) return;
        const { lat, lng } = latlng.wrap();
        const point = [Number(lat.toFixed(7)), Number(lng.toFixed(7))];
        setPicking(false);
        mark(point);
        onPick(point);
      });
      submit.disabled = false;
      pick.disabled = false;
      if (!place) {
        message(missing ? "La localización no está disponible para esta cuenta." : "");
        return;
      }
      const target = mapTarget(place);
      if (target.address) message("Buscando dirección…");
      const point = target.point ?? (target.address && (await findAddress(target.address, signal))?.point);
      if (signal.aborted) return;
      if (!point) {
        message("No se pudo situar esta localización. Puedes buscar una dirección o unas coordenadas.");
        return;
      }
      map.setView(mark(point, place.nombre), 16);
      message("");
    } catch (error) {
      if (!signal.aborted) message(error.name === "TimeoutError" ? "La búsqueda tardó demasiado." : error.message);
    }
  }

  pick.onclick = () => {
    if (!map) return;
    if (!selecting) pending?.abort();
    setPicking(!selecting);
  };

  form.onsubmit = async event => {
    event.preventDefault();
    const query = search.value.trim();
    if (!map || !query) return;
    const signal = nextRequest();
    setPicking(false);
    try {
      const rawPoint = query.includes(",") && /^[\s+\d.,-]+$/.test(query) ? coordinates(query) : null;
      if (!rawPoint) message("Buscando dirección…");
      const result = rawPoint ? { point: rawPoint } : await findAddress(query, signal);
      if (signal.aborted) return;
      if (!result) {
        message("No se encontró esa dirección.");
        return;
      }
      map.setView(mark(result.point, result.label), 16);
      message("");
    } catch (error) {
      if (!signal.aborted) message(error.name === "TimeoutError" ? "La búsqueda tardó demasiado." : error.message);
    }
  };
  return { open, close };
}
