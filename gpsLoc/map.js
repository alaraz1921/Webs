import { coordinates, defaultNavigationLink, mapTarget, navigationLinks } from "./places.js";
import { createAddressCopy, createCoordinateCopy } from "./coordinate-copy.js";

const leafletUrl = "https://unpkg.com/leaflet@1.9.4/dist/";
const geocoderUrl = "https://photon.komoot.io/";
const geocodingCache = new Map();
const tileError = "No se pudo cargar el fondo del mapa.";
const categoryPalette = [
  "#24588f", "#a23727", "#60429b", "#087785", "#8d560a",
  "#99326e", "#304f9f", "#5c596f", "#80523c", "#40566e"
];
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

export async function findAddress(query, signal = new AbortController().signal) {
  const match = await lookup("api/", { q: query }, signal);
  if (!match) return null;
  const [lng, lat] = match.geometry.coordinates;
  return { point: coordinates(lat + "," + lng), label: match.properties.name || query };
}

export async function findLinkAddress(address, signal) {
  const [name, ...parts] = address.split(",");
  const shortName = name.split(/\s*[-–—]\s+/u)[0].trim();
  const streetAddress = parts.join(",").trim();
  const queries = new Set([address, shortName, streetAddress].filter(Boolean));
  for (const query of queries) {
    signal.throwIfAborted();
    const result = await findAddress(query, signal);
    if (result) return result;
  }
  return null;
}

export async function reverseAddress([lat, lng], signal) {
  const match = await lookup("reverse", { lat: String(lat), lon: String(lng), radius: "0.5" }, signal);
  if (!match) return "";
  const { name, street, housenumber, postcode, district, city, county, state, country } = match.properties;
  const streetAddress = [street, housenumber].filter(Boolean).join(" ");
  const locality = [postcode, city || district || county].filter(Boolean).join(" ");
  return [...new Set([streetAddress || name, locality, state, country].filter(Boolean))].join(", ").slice(0, 500);
}

function mapPosition([lat, lng]) {
  return [Math.max(-85.05112878, Math.min(85.05112878, lat)), lng];
}

function baseTiles(api) {
  return api.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  });
}

export function createPointPreview({ container, status, coordinatesLabel, confirm }) {
  let map;
  let generation = 0;

  function close() {
    generation++;
    map?.remove();
    map = null;
    confirm.disabled = true;
  }

  function selectedPoint() {
    const { lat, lng } = map.getCenter().wrap();
    return [Number(lat.toFixed(7)), Number(lng.toFixed(7))];
  }

  async function open(point) {
    close();
    const opening = generation;
    status.textContent = "Cargando mapa…";
    coordinatesLabel.textContent = "";
    try {
      const api = await loadLeaflet();
      if (opening !== generation) return;
      map = api.map(container).setView(mapPosition(point), 16);
      const showCoordinates = () => { coordinatesLabel.textContent = selectedPoint().join(", "); };
      map.on("moveend", showCoordinates);
      showCoordinates();
      baseTiles(api)
        .on("tileload", () => {
          confirm.disabled = false;
          status.textContent = "";
        })
        .on("tileerror", () => {
          if (confirm.disabled) status.textContent = tileError;
        })
        .addTo(map);
    } catch (error) {
      if (opening === generation) status.textContent = error.message;
    }
  }

  return { open, close, selectedPoint };
}

function categoryColor(index) {
  const hue = (index * 137.507764) % 360;
  return categoryPalette[index] ?? "hsl(" + hue.toFixed(2) + " 64% 34%)";
}

function markerFill(colors) {
  if (colors.size === 1) return colors.values().next().value;
  const step = 100 / colors.size;
  const stops = [...colors].sort().map((color, index) =>
    color + " " + (index * step) + "% " + ((index + 1) * step) + "%"
  );
  return "conic-gradient(" + stops.join(", ") + ")";
}

function popupEntry(place, point, category, editPlace) {
  const entry = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = place.nombre;
  const actions = document.createElement("div");
  actions.className = "map-popup-actions";
  const { google, waze } = navigationLinks(place);
  const defaultMap = defaultNavigationLink({ point });
  const links = [
    ["Google Maps", google],
    ["Waze", waze || navigationLinks({ latitud: point[0], longitud: point[1] }).waze],
    defaultMap
      ? ["Abrir en la app de mapas predeterminada", defaultMap]
      : ["Abrir en Apple Maps", "https://maps.apple.com/place?" + new URLSearchParams({ coordinate: point.join(",") })]
  ];
  for (const [label, url] of links) {
    if (!url) continue;
    const link = document.createElement("a");
    link.className = "secondary";
    link.href = url;
    if (url.startsWith("https:")) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    link.textContent = label;
    actions.append(link);
  }
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "secondary";
  edit.textContent = "Editar";
  edit.setAttribute("aria-label", "Editar " + place.nombre);
  edit.onclick = () => editPlace(place);
  const { copy, feedback } = createCoordinateCopy(point);
  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "secondary";
  copyButton.textContent = "Copiar coordenadas";
  copyButton.onclick = copy;
  const addressCopy = createAddressCopy(place.direccion);
  actions.append(edit, copyButton);
  if (addressCopy.copy) {
    const addressButton = document.createElement("button");
    addressButton.type = "button";
    addressButton.className = "secondary";
    addressButton.textContent = "Copiar dirección";
    addressButton.onclick = addressCopy.copy;
    actions.append(addressButton);
  }
  entry.append(heading);
  if (category) {
    const label = document.createElement("div");
    label.className = "saved-place-category";
    label.textContent = category.name;
    label.style.setProperty("--saved-marker-fill", category.color);
    entry.append(label);
  }
  entry.append(actions, feedback);
  if (addressCopy.feedback) entry.append(addressCopy.feedback);
  return entry;
}

export function createMapView({ onPick, onEdit }) {
  const container = document.getElementById("map");
  const title = document.getElementById("map-title");
  const notes = document.getElementById("map-notes");
  const status = document.getElementById("map-status");
  const form = document.getElementById("map-search");
  const search = form.elements.query;
  const submit = document.getElementById("map-search-submit");
  const categoryControl = document.getElementById("map-category");
  const categoryFilter = document.getElementById("map-category-filter");
  const legend = document.getElementById("map-legend");
  const legendCategories = document.getElementById("map-legend-categories");
  const pick = document.getElementById("map-pick");
  const locate = document.getElementById("map-locate");
  const pickLabel = document.getElementById("map-pick-label");
  let map;
  let leafletApi;
  let savedIcon;
  let marker;
  let locationMarker;
  let pending;
  let selecting = false;
  let savedPlaces = [];
  let markerCategories = new Map();
  let savedLayer;
  let savedRequest;
  let autoFit = false;

  function stopAutoFit() {
    autoFit = false;
  }

  function editPlace(place) {
    stopAutoFit();
    onEdit(place);
  }

  for (const event of ["pointerdown", "wheel", "keydown"]) {
    container.addEventListener(event, stopAutoFit, { passive: true });
  }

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
    savedRequest?.abort();
    savedLayer = null;
    map?.remove();
    map = null;
    marker = null;
    locationMarker = null;
    container.hidden = true;
    search.value = "";
    submit.disabled = true;
    categoryControl.hidden = true;
    legend.hidden = true;
    categoryFilter.value = "";
    pick.disabled = true;
    locate.disabled = true;
    setPicking(false);
  }

  function mark(point, label) {
    const position = mapPosition(point);
    marker?.remove();
    marker = leafletApi.circleMarker(position, { radius: 8, color: "#fff", weight: 3, fillColor: "#24588f", fillOpacity: 1 })
      .addTo(map);
    if (label) {
      const tooltip = document.createElement("span");
      tooltip.textContent = label;
      marker.bindTooltip(tooltip);
    }
    return position;
  }

  function addSavedMarker(place, point, layer, group) {
    if (!group) {
      const position = mapPosition(point);
      const popup = document.createElement("div");
      popup.className = "saved-place-popup";
      savedIcon ??= leafletApi.divIcon({
        className: "saved-map-marker", iconSize: [26, 26], iconAnchor: [13, 26], popupAnchor: [0, -26]
      });
      const pin = leafletApi.marker(position, { icon: savedIcon, title: place.nombre, alt: place.nombre })
        .bindPopup(popup, { maxHeight: Math.min(420, Math.max(140, map.getSize().y - 85)) }).addTo(layer);
      group = { pin, position, popup, colors: new Set() };
    }
    const category = markerCategories.get(place.categoria_id);
    const color = category?.color ?? "#52637a";
    const element = group.pin.getElement();
    if (!group.colors.has(color)) {
      group.colors.add(color);
      element.style.setProperty("--saved-marker-fill", markerFill(group.colors));
    }
    group.popup.append(popupEntry(place, point, category, editPlace));
    if (group.popup.childElementCount > 1) {
      const label = group.popup.childElementCount + " localizaciones guardadas aquí";
      element.title = label;
      element.setAttribute("aria-label", label);
      if (group.pin.isPopupOpen()) group.pin.getPopup().update();
    }
    return group;
  }

  async function renderSavedPlaces() {
    savedRequest?.abort();
    savedRequest = new AbortController();
    const { signal } = savedRequest;
    const layer = savedLayer;
    layer.clearLayers();
    const groups = new Map();
    const addresses = new Map();
    let shown = 0;

    function addMarker(place, point) {
      const key = mapPosition(point).join(",");
      groups.set(key, addSavedMarker(place, point, layer, groups.get(key)));
      shown++;
    }

    function fitMarkers() {
      if (!autoFit || !groups.size) return;
      map.fitBounds([...groups.values()].map(group => group.position), {
        maxZoom: 16, padding: [40, 40], animate: false
      });
    }

    const selectedCategory = categoryFilter.value;
    legend.hidden = Boolean(selectedCategory) || markerCategories.size === 0;
    const visiblePlaces = selectedCategory
      ? savedPlaces.filter(place => place.categoria_id === selectedCategory)
      : savedPlaces;
    for (const place of visiblePlaces) {
      const { point, address } = mapTarget(place);
      if (point) addMarker(place, point);
      else if (address) {
        if (!addresses.has(address)) addresses.set(address, []);
        addresses.get(address).push(place);
      }
    }
    fitMarkers();

    const total = visiblePlaces.length;
    if (selectedCategory && total === 0) {
      notes.hidden = false;
      notes.textContent = "Esta categoría no tiene localizaciones guardadas.";
      return;
    }
    notes.hidden = addresses.size === 0;
    notes.textContent = addresses.size ? "Situando localizaciones por dirección…" : "";
    let remainingAddresses = addresses.size;
    for (const [address, places] of addresses) {
      let result;
      try {
        result = await findAddress(address, signal);
      } catch {
        break;
      }
      if (signal.aborted) return;
      if (result?.point) {
        for (const place of places) addMarker(place, result.point);
        fitMarkers();
      }
      if (--remainingAddresses > 0) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        if (signal.aborted) return;
      }
    }
    if (signal.aborted) return;
    const unavailable = total - shown;
    notes.hidden = unavailable === 0;
    notes.textContent = unavailable
      ? (unavailable === 1 ? "1 localización sin ubicar" : unavailable + " localizaciones sin ubicar")
      : "";
  }

  function setSavedPlaces(places, categories) {
    savedPlaces = places;
    const categoriesById = [...categories].sort((a, b) => a.id.localeCompare(b.id));
    markerCategories = new Map(categoriesById.map(({ id, nombre }, index) =>
      [id, { name: nombre, color: categoryColor(index) }]
    ));
    legendCategories.replaceChildren(...categories.map(({ id }) => {
      const { name, color } = markerCategories.get(id);
      const item = document.createElement("li");
      item.textContent = name;
      item.style.setProperty("--saved-marker-fill", color);
      return item;
    }));
    const selected = categoryFilter.value;
    categoryFilter.replaceChildren(
      new Option("Todas", ""),
      ...categories.map(({ nombre, id }) => new Option(nombre, id))
    );
    categoryFilter.value = categories.some(category => category.id === selected) ? selected : "";
    if (savedLayer) void renderSavedPlaces();
  }

  categoryFilter.onchange = () => {
    if (!savedLayer) return;
    autoFit = true;
    void renderSavedPlaces();
  };

  async function open(place, { missing = false } = {}) {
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
      baseTiles(leafletApi).on("tileerror", () => { if (!status.textContent) message(tileError); })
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
      locate.disabled = false;
      if (!place) {
        message(missing ? "La localización no está disponible para esta cuenta." : "");
        if (!missing) {
          autoFit = true;
          savedLayer = leafletApi.layerGroup().addTo(map);
          categoryControl.hidden = false;
          await renderSavedPlaces();
        }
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
      const { position } = addSavedMarker(place, point, map);
      map.setView(position, 16);
      message("");
    } catch (error) {
      if (!signal.aborted) message(error.name === "TimeoutError" ? "La búsqueda tardó demasiado." : error.message);
    }
  }

  pick.onclick = () => {
    if (!map) return;
    stopAutoFit();
    if (!selecting) {
      pending?.abort();
      map.closePopup();
    }
    setPicking(!selecting);
  };

  locate.onclick = () => {
    if (!map) return;
    if (!window.isSecureContext || !navigator.geolocation) {
      message("Tu navegador no puede obtener la ubicación en esta página.");
      return;
    }
    stopAutoFit();
    const signal = nextRequest();
    setPicking(false);
    locate.disabled = true;
    signal.addEventListener("abort", () => { locate.disabled = !map; }, { once: true });
    message("Buscando tu ubicación…");

    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (signal.aborted) return;
      locate.disabled = false;
      const position = mapPosition([coords.latitude, coords.longitude]);
      if (locationMarker) {
        locationMarker.setLatLng(position);
      } else {
        const icon = leafletApi.divIcon({ className: "current-map-marker", iconSize: [21, 21], iconAnchor: [10, 10] });
        locationMarker = leafletApi.marker(position, {
          icon, keyboard: false, interactive: false, zIndexOffset: 1000
        }).addTo(map);
        const element = locationMarker.getElement();
        element.setAttribute("role", "img");
        element.setAttribute("aria-label", "Mi ubicación");
      }
      map.setView(position, 16);
      message("");
    }, error => {
      if (signal.aborted) return;
      locate.disabled = false;
      const messages = {
        1: "Permite el acceso a tu ubicación en el navegador para usar este botón.",
        2: "No se pudo determinar tu ubicación. Inténtalo de nuevo.",
        3: "Se agotó el tiempo para obtener tu ubicación. Inténtalo de nuevo."
      };
      message(messages[error.code] || "No se pudo obtener tu ubicación.");
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  };

  form.onsubmit = async event => {
    event.preventDefault();
    const query = search.value.trim();
    if (!map || !query) return;
    stopAutoFit();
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
  return { open, close, setSavedPlaces };
}
