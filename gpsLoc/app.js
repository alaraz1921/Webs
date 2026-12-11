import { db, clearSession, remainingTime, startedKey } from "./auth.js";
import { coordinates, googleUrl, mapTarget, navigationLinks, savedCoordinates, searchKey } from "./places.js";

const byId = id => document.getElementById(id);
const status = byId("status");
const access = byId("access");
const login = byId("login");
const logout = byId("logout");
const workspace = byId("workspace");
const search = byId("search-input");
const filter = byId("category-filter");
const rows = byId("place-rows");
const retry = byId("retry-list");
const placeDialog = byId("place-dialog");
const placeForm = byId("place-form");
const categoryDialog = byId("category-dialog");
const categoryForm = byId("category-form");
const mapDialog = byId("map-dialog");
const mapStatus = byId("map-status");
const mapContainer = byId("map");
const collator = new Intl.Collator("es", { sensitivity: "base" });

let userId = null;
let allowed = false;
let expiryTimer;
let loadSequence = 0;
let authSequence = 0;
let categories = [];
let places = [];
let editingPlace = null;
let editingCategory = null;
let resumeNewPlace = false;
let map;
let geocoding;
let lastGeocode = 0;
const geocoded = new Map();

function notice(node, message) {
  node.textContent = message;
  node.hidden = !message;
}

function formError(form, message) {
  notice(form.querySelector(".error"), message);
}

function element(tag, value = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function svgIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  return svg;
}

function iconAction(label, icon, action) {
  const isLink = typeof action === "string" && action !== "";
  const node = element(isLink ? "a" : "button", "", "icon");
  if (isLink) {
    node.href = action;
    node.target = "_blank";
    node.rel = "noopener noreferrer";
  } else {
    node.type = "button";
    node.disabled = !action;
    if (action) node.addEventListener("click", action);
  }
  node.title = label;
  node.setAttribute("aria-label", label);
  node.append(svgIcon(icon));
  return node;
}

function renderFilters() {
  const current = filter.value;
  filter.replaceChildren(new Option("Todas", ""), ...categories.map(({ nombre, id }) => new Option(nombre, id)));
  if (categories.some(category => category.id === current)) filter.value = current;
}

function renderPlaces() {
  const query = searchKey(search.value);
  const names = new Map(categories.map(category => [category.id, category.nombre]));
  const filtered = places.filter(place =>
    (!filter.value || place.categoria_id === filter.value) && searchKey(place.nombre).includes(query)
  );
  rows.replaceChildren();
  for (const place of filtered) {
    const nameCell = element("td");
    const detail = place.direccion || savedCoordinates(place)?.join(", ");
    const category = names.get(place.categoria_id) || "";
    nameCell.append(element("strong", place.nombre));
    if (detail) nameCell.append(element("div", detail, "place-detail"));
    nameCell.append(element("div", category, "place-detail row-category"));

    const categoryCell = element("td", "", "category-column");
    categoryCell.append(element("span", category, "badge"));
    const actionCell = element("td");
    const actions = element("div", "", "row-actions");
    const { google, waze } = navigationLinks(place);
    actions.append(
      iconAction("Abrir en Google Maps", "pin", google),
      iconAction("Abrir en Waze", "waze", waze),
      iconAction("Ver en el mapa de gpsLoc", "map-icon", () => void showMap(place)),
      iconAction("Editar localización", "edit", () => openPlace(place))
    );
    actionCell.append(actions);
    const row = element("tr");
    row.append(nameCell, categoryCell, actionCell);
    rows.append(row);
  }
  byId("list-summary").textContent = filtered.length === 0
    ? (places.length ? "No hay localizaciones que coincidan con la búsqueda." : "Aún no tienes localizaciones guardadas.")
    : filtered.length + (filtered.length === 1 ? " localización" : " localizaciones");
}

function checked({ data, error }) {
  if (error) throw error;
  return data;
}

async function allRows(table, columns) {
  const pageSize = 500;
  const result = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = checked(await db.from(table).select(columns).order("id").range(offset, offset + pageSize - 1));
    result.push(...page);
    if (page.length < pageSize) return result.sort((a, b) => collator.compare(a.nombre, b.nombre));
  }
}

async function loadPlaces() {
  const request = ++loadSequence;
  notice(byId("list-error"), "");
  retry.hidden = true;
  try {
    const [nextCategories, nextPlaces] = await Promise.all([
      allRows("gps_categorias", "id,nombre"),
      allRows("gps_localizaciones", "id,nombre,categoria_id,latitud,longitud,direccion,enlace_google,notas")
    ]);
    if (request !== loadSequence || !allowed) return false;
    categories = nextCategories;
    places = nextPlaces;
    renderFilters();
    renderPlaces();
    if (categoryDialog.open) renderCategories();
    return true;
  } catch (error) {
    if (request !== loadSequence || !allowed) return false;
    notice(byId("list-error"), "No se pudieron cargar las localizaciones. " + error.message);
    retry.hidden = false;
    return false;
  }
}

function resetWorkspace() {
  allowed = false;
  loadSequence++;
  categories = [];
  places = [];
  resumeNewPlace = false;
  editingPlace = null;
  editingCategory = null;
  search.value = "";
  geocoded.clear();
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
  cleanupMap();
  placeForm.reset();
  categoryForm.reset();
  byId("category-list").replaceChildren();
  filter.replaceChildren(new Option("Todas", ""));
  rows.replaceChildren();
  notice(byId("list-error"), "");
  retry.hidden = true;
  byId("list-summary").textContent = "";
  workspace.hidden = true;
}

function checkExpiry() {
  clearTimeout(expiryTimer);
  if (!userId) return;
  const remaining = remainingTime();
  if (remaining > 0) {
    expiryTimer = setTimeout(checkExpiry, remaining + 10);
    return;
  }
  void setSession(null);
  void db.auth.signOut({ scope: "local" });
}

async function setSession(session) {
  const request = ++authSequence;
  const nextId = session?.user.id ?? null;
  if (nextId !== userId || !nextId) resetWorkspace();
  userId = nextId;
  logout.hidden = !userId;
  access.hidden = Boolean(userId);
  if (!userId) {
    clearSession();
    notice(status, "");
    clearTimeout(expiryTimer);
    return;
  }
  checkExpiry();
  if (request !== authSequence) return;
  if (!allowed) notice(status, "Verificando autorización de gpsLoc…");
  try {
    const enabled = checked(await db.rpc("gps_usuario_habilitado"));
    if (request !== authSequence) return;
    if (!enabled) {
      resetWorkspace();
      notice(status, "Tu cuenta necesita autorización del administrador para usar gpsLoc.");
      return;
    }
    if (allowed) return;
    allowed = true;
    notice(status, "");
    workspace.hidden = false;
    byId("list-summary").textContent = "Cargando localizaciones…";
    await loadPlaces();
  } catch (error) {
    if (request !== authSequence) return;
    resetWorkspace();
    notice(status, "No se pudo verificar el acceso a gpsLoc. " + error.message);
  }
}

async function submit(form, operation) {
  if (form.dataset.busy) return;
  form.dataset.busy = "true";
  const controls = [...form.querySelectorAll("button")].filter(button => !button.disabled);
  for (const button of controls) button.disabled = true;
  formError(form, "");
  try { await operation(); }
  catch (error) {
    const message = ({
      "23503": "La categoría está en uso o ya no existe.",
      "23505": "Ya existe una categoría con ese nombre."
    })[error.code] || error.message;
    formError(form, message);
  } finally {
    delete form.dataset.busy;
    for (const button of controls) button.disabled = false;
  }
}

function openPlace(place = null) {
  if (!allowed) return;
  if (!place && !categories.length) {
    openCategories(true);
    return;
  }
  editingPlace = place?.id ?? null;
  placeForm.reset();
  formError(placeForm, "");
  byId("place-title").textContent = place ? "Editar localización" : "Nueva localización";
  byId("delete-place").hidden = !place;
  const fields = placeForm.elements;
  fields.categoria_id.replaceChildren(
    new Option("Selecciona una categoría", ""),
    ...categories.map(category => new Option(category.nombre, category.id))
  );
  fields.categoria_id.value = place?.categoria_id || filter.value || (categories.length === 1 ? categories[0].id : "");
  for (const key of ["nombre", "direccion", "enlace_google", "notas"]) fields[key].value = place?.[key] ?? "";
  fields.coordenadas.value = place ? savedCoordinates(place)?.join(", ") ?? "" : "";
  placeDialog.showModal();
  fields.nombre.focus();
}

async function savePlace() {
  const data = new FormData(placeForm);
  const nombre = data.get("nombre").trim();
  if (!nombre) throw new Error("Introduce un nombre para la localización.");
  const [latitud, longitud] = coordinates(data.get("coordenadas")) ?? [null, null];
  const enlace = data.get("enlace_google").trim();
  const url = googleUrl(enlace);
  if (enlace && !url) throw new Error("Introduce un enlace HTTPS de Google Maps.");
  const row = {
    nombre, categoria_id: data.get("categoria_id"), latitud, longitud,
    direccion: data.get("direccion").trim() || null,
    enlace_google: url?.href ?? null,
    notas: data.get("notas").trim() || null
  };
  const table = db.from("gps_localizaciones");
  const change = editingPlace ? table.update(row).eq("id", editingPlace) : table.insert(row);
  checked(await change.select("id").single());
  placeDialog.close();
  await loadPlaces();
}

function resetCategoryForm(category = null) {
  editingCategory = category?.id ?? null;
  byId("category-label").textContent = category ? "Editar categoría" : "Nueva categoría";
  byId("cancel-category").hidden = !category;
  categoryForm.elements.nombre.value = category?.nombre ?? "";
  formError(categoryForm, "");
}

function renderCategories() {
  const list = byId("category-list");
  list.replaceChildren();
  for (const category of categories) {
    const item = element("li");
    const actions = element("div", "", "actions");
    const remove = element("button", "Eliminar", "quiet");
    remove.type = "button";
    remove.disabled = places.some(place => place.categoria_id === category.id);
    remove.title = remove.disabled ? "Reasigna sus localizaciones antes de eliminar esta categoría" : "";
    remove.setAttribute("aria-label", "Eliminar " + category.nombre);
    remove.onclick = () => {
      if (categoryForm.dataset.busy || !confirm("¿Eliminar la categoría «" + category.nombre + "»?")) return;
      void submit(categoryForm, async () => {
        checked(await db.from("gps_categorias").delete().eq("id", category.id).select("id").single());
        if (editingCategory === category.id) resetCategoryForm();
        await loadPlaces();
      });
    };
    actions.append(iconAction("Editar " + category.nombre, "edit", () => {
      if (categoryForm.dataset.busy) return;
      resetCategoryForm(category);
      categoryForm.elements.nombre.focus();
    }), remove);
    item.append(element("span", category.nombre), actions);
    list.append(item);
  }
}

function openCategories(forNewPlace = false) {
  resumeNewPlace = forNewPlace;
  resetCategoryForm();
  renderCategories();
  categoryDialog.showModal();
  categoryForm.elements.nombre.focus();
}

async function saveCategory() {
  const nombre = categoryForm.elements.nombre.value.trim();
  if (!nombre) throw new Error("Introduce un nombre para la categoría.");
  const table = db.from("gps_categorias");
  const change = editingCategory ? table.update({ nombre }).eq("id", editingCategory) : table.insert({ nombre });
  checked(await change.select("id").single());
  resetCategoryForm();
  const refreshed = await loadPlaces();
  if (refreshed && resumeNewPlace && categoryDialog.open) {
    resumeNewPlace = false;
    categoryDialog.close();
    openPlace();
  }
}

function cleanupMap() {
  geocoding?.abort();
  geocoding = null;
  map?.remove();
  map = null;
  mapContainer.hidden = true;
  byId("map-title").textContent = "";
  notice(mapStatus, "");
}

async function geocode(address, signal) {
  if (geocoded.has(address)) return geocoded.get(address);
  if (Date.now() - lastGeocode < 1000) throw new Error("Espera un segundo antes de consultar otra dirección.");
  lastGeocode = Date.now();
  const parameters = new URLSearchParams({ q: address, format: "jsonv2", limit: "1" });
  const result = await fetch("https://nominatim.openstreetmap.org/search?" + parameters, { signal });
  if (!result.ok) throw new Error("No se pudo buscar la dirección en OpenStreetMap.");
  const [match] = await result.json();
  const point = match ? coordinates(match.lat + "," + match.lon) : null;
  if (point) geocoded.set(address, point);
  return point;
}

async function showMap(place) {
  cleanupMap();
  byId("map-title").textContent = place.nombre;
  mapDialog.showModal();
  const controller = new AbortController();
  geocoding = controller;
  try {
    if (!window.L) throw new Error("No se pudo cargar el mapa. Comprueba tu conexión.");
    const target = mapTarget(place);
    if (!target.point && !target.address) {
      throw new Error("Añade coordenadas o una dirección para ver este lugar en el mapa.");
    }
    if (target.address) notice(mapStatus, "Buscando dirección en OpenStreetMap…");
    const point = target.point ?? await geocode(target.address, controller.signal);
    if (controller.signal.aborted || !mapDialog.open) return;
    if (!point) throw new Error("No se encontró la dirección. Prueba a guardar las coordenadas.");
    notice(mapStatus, "");
    mapContainer.hidden = false;
    const marker = [Math.max(-85.05112878, Math.min(85.05112878, point[0])), point[1]];
    map = L.map(mapContainer).setView(marker, 16);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).on("tileerror", () => notice(mapStatus, "No se pudo cargar el fondo del mapa.")).addTo(map);
    L.circleMarker(marker, { radius: 8, color: "#fff", weight: 3, fillColor: "#205843", fillOpacity: 1 })
      .addTo(map).bindTooltip(element("span", place.nombre));
    if (place.notas) notice(mapStatus, place.notas);
  } catch (error) {
    if (!controller.signal.aborted) notice(mapStatus, error.message);
  }
}

search.addEventListener("input", renderPlaces);
filter.addEventListener("change", renderPlaces);
retry.onclick = () => void loadPlaces();
byId("add-place").onclick = () => openPlace();
byId("manage-categories").onclick = () => openCategories();
byId("cancel-category").onclick = () => resetCategoryForm();
document.querySelectorAll("[data-close]").forEach(button => {
  button.onclick = () => button.closest("dialog").close();
});
for (const [dialog, form] of [[placeDialog, placeForm], [categoryDialog, categoryForm]]) {
  dialog.addEventListener("cancel", event => {
    if (form.dataset.busy) event.preventDefault();
  });
}
categoryDialog.addEventListener("close", () => { if (!categoryDialog.open) resumeNewPlace = false; });
mapDialog.addEventListener("close", () => { if (!mapDialog.open) cleanupMap(); });
placeForm.onsubmit = event => {
  event.preventDefault();
  void submit(placeForm, savePlace);
};
categoryForm.onsubmit = event => {
  event.preventDefault();
  void submit(categoryForm, saveCategory);
};
byId("delete-place").onclick = () => {
  if (!editingPlace || !confirm("¿Eliminar esta localización?")) return;
  void submit(placeForm, async () => {
    checked(await db.from("gps_localizaciones").delete().eq("id", editingPlace).select("id").single());
    placeDialog.close();
    await loadPlaces();
  });
};

login.onsubmit = event => {
  event.preventDefault();
  void submit(login, async () => {
    clearSession();
    const { email, password } = login.elements;
    checked(await db.auth.signInWithPassword({ email: email.value.trim(), password: password.value }));
    login.reset();
  });
};

logout.onclick = async () => {
  logout.disabled = true;
  try { checked(await db.auth.signOut({ scope: "local" })); }
  catch (error) { notice(status, "No se pudo cerrar sesión. " + error.message); }
  finally { logout.disabled = false; }
};

if (db) {
  db.auth.onAuthStateChange((_event, session) => {
    // Deja que Supabase libere su bloqueo de autenticación antes de realizar la RPC.
    setTimeout(() => void setSession(session), 0);
  });
  window.addEventListener("focus", checkExpiry);
  window.addEventListener("storage", event => {
    if (event.key === startedKey || event.key === null) checkExpiry();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkExpiry(); });
} else {
  notice(status, "No se pudo cargar el acceso a gpsLoc. Comprueba tu conexión y recarga la página.");
}

const install = byId("install");
let installPrompt;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  install.hidden = false;
});
install.onclick = async () => {
  const prompt = installPrompt;
  installPrompt = null;
  install.hidden = true;
  await prompt?.prompt();
};
window.addEventListener("appinstalled", () => { install.hidden = true; });
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(error => console.warn("gpsLoc:", error));
}
