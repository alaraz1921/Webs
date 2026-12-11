import { db, remainingTime, startedKey } from "./auth.js";
import { coordinates, mapTarget } from "./places.js";

const title = document.getElementById("map-title");
const container = document.getElementById("map");
const status = document.getElementById("map-status");
const notes = document.getElementById("map-notes");
const loginLink = document.getElementById("map-login");
const id = new URLSearchParams(location.search).get("id");
const validId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

let map;
let pending;
let userId;
let expiryTimer;

function showMessage(message) {
  status.textContent = message;
  status.hidden = !message;
}

function resetMap() {
  pending?.abort();
  map?.remove();
  pending = null;
  map = null;
  container.hidden = true;
  title.textContent = "Mapa";
  title.removeAttribute("title");
  document.title = "gpsLoc · Mapa";
  notes.textContent = "";
  notes.hidden = true;
}

async function geocode(address, signal) {
  const parameters = new URLSearchParams({ q: address, format: "jsonv2", limit: "1" });
  const result = await fetch("https://nominatim.openstreetmap.org/search?" + parameters, { signal });
  if (!result.ok) throw new Error("No se pudo buscar la dirección en OpenStreetMap.");
  const [match] = await result.json();
  return match ? coordinates(match.lat + "," + match.lon) : null;
}

function renderMap(place, point) {
  const marker = [Math.max(-85.05112878, Math.min(85.05112878, point[0])), point[1]];
  showMessage("");
  container.hidden = false;
  map = window.L.map(container).setView(marker, 16);
  window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).on("tileerror", () => showMessage("No se pudo cargar el fondo del mapa.")).addTo(map);
  const markerName = document.createElement("span");
  markerName.textContent = place.nombre;
  window.L.circleMarker(marker, { radius: 8, color: "#fff", weight: 3, fillColor: "#205843", fillOpacity: 1 })
    .addTo(map).bindTooltip(markerName);
}

async function loadMap() {
  const controller = new AbortController();
  pending = controller;
  const { signal } = controller;
  showMessage("Cargando la localización…");
  try {
    const { data: place, error } = await db.from("gps_localizaciones")
      .select("nombre,latitud,longitud,direccion,enlace_google,notas")
      .eq("id", id).abortSignal(signal).maybeSingle();
    if (signal.aborted) return;
    if (error) throw new Error("No se pudo cargar la localización. Prueba a recargar esta pestaña.");
    if (!place) throw new Error("La localización no está disponible para esta cuenta.");
    title.textContent = place.nombre;
    title.title = place.nombre;
    document.title = place.nombre + " · gpsLoc";
    notes.textContent = place.notas || "";
    notes.hidden = !place.notas;

    if (!window.L) throw new Error("No se pudo cargar el mapa. Comprueba tu conexión.");
    const target = mapTarget(place);
    if (!target.point && !target.address) {
      throw new Error("Añade coordenadas o una dirección para ver este lugar en el mapa.");
    }
    if (target.address) showMessage("Buscando dirección en OpenStreetMap…");
    const point = target.point ?? await geocode(target.address, signal);
    if (signal.aborted) return;
    if (!point) throw new Error("No se encontró la dirección. Prueba a guardar las coordenadas.");
    renderMap(place, point);
  } catch (error) {
    if (!signal.aborted) showMessage(error.message);
  }
}

function checkExpiry() {
  clearTimeout(expiryTimer);
  if (!userId) return;
  const remaining = remainingTime();
  if (remaining > 0) expiryTimer = setTimeout(checkExpiry, remaining + 10);
  else setSession(null);
}

function setSession(session) {
  const nextId = remainingTime() > 0 ? session?.user.id ?? null : null;
  if (userId === nextId) return;
  resetMap();
  userId = nextId;
  loginLink.hidden = Boolean(userId);
  checkExpiry();
  if (userId) void loadMap();
  else showMessage("Inicia sesión en gpsLoc para ver esta localización.");
}

if (!id || !validId.test(id)) {
  showMessage("Abre el mapa desde una localización de gpsLoc.");
  loginLink.hidden = false;
} else if (!db) {
  showMessage("No se pudo conectar con gpsLoc. Comprueba tu conexión.");
} else {
  db.auth.onAuthStateChange((_event, session) => {
    // Deja que Supabase libere su bloqueo antes de consultar la localización.
    setTimeout(() => setSession(session), 0);
  });
  window.addEventListener("focus", checkExpiry);
  window.addEventListener("storage", event => {
    if (event.key === startedKey || event.key === null) checkExpiry();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkExpiry(); });
}
