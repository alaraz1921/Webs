import { db, clearSession, remainingTime, startedKey } from "./auth.js";
import { coordinates, defaultNavigationLink, googleUrl, isShortGoogleMapsUrl, mapTarget, navigationLinks, savedCoordinates, searchKey } from "./places.js";
import { createMapView, createPointPreview, findAddress, findLinkAddress, reverseAddress } from "./map.js";
import { createAddressCopy, createCoordinateCopy } from "./coordinate-copy.js";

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
const placeDetailsDialog = byId("place-details-dialog");
const mobileList = window.matchMedia("(max-width: 625px)");
const placeForm = byId("place-form");
const pointDialog = byId("point-review-dialog");
const pointActions = byId("point-suggestion-actions");
const confirmPoint = byId("confirm-point");
const categoryDialog = byId("category-dialog");
const categoryForm = byId("category-form");
const messageDialog = byId("message-dialog");
const rowActionsDialog = byId("row-actions-dialog");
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
let draftController;
let addressLookup;
let addressRequestedFor;
let addressFromPoint = false;
let addressFromLink = false;
let mapsController;
let mapsLookup;
let suggestedPoint;
let coordinatesFromLink = false;
const pointPreview = createPointPreview({
  container: byId("point-review-map"),
  status: byId("point-review-status"),
  coordinatesLabel: byId("point-review-coordinates"),
  confirm: confirmPoint
});
const mapView = createMapView({
  onPick: point => openPlace(null, point),
  onEdit: openPlace
});

function notice(node, message) {
  node.textContent = message;
  node.hidden = !message;
}

function showDialog(title, message, { deletion = false } = {}) {
  if (messageDialog.open) return Promise.resolve(false);
  byId("message-title").textContent = title;
  byId("message-text").textContent = message;
  const dismiss = byId("message-dismiss");
  dismiss.textContent = deletion ? "Cancelar" : "Aceptar";
  dismiss.className = deletion ? "secondary" : "primary";
  byId("message-confirm").hidden = !deletion;
  messageDialog.returnValue = "";
  return new Promise(resolve => {
    messageDialog.addEventListener("close", () => resolve(messageDialog.returnValue === "confirm"), { once: true });
    messageDialog.showModal();
  });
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
  svg.classList.add("ui-icon");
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
    if (action.startsWith("https:")) {
      node.target = "_blank";
      node.rel = "noopener noreferrer";
    }
  } else {
    node.type = "button";
    node.disabled = !action;
    if (action) node.addEventListener("click", action);
  }
  node.title = label;
  node.setAttribute("aria-label", label);
  node.append(svgIcon(icon), element("span", label, "icon-label"));
  return node;
}

function placeActions(place) {
  const actions = element("div", "", "row-actions");
  const { google, waze } = navigationLinks(place);
  const { point, address } = mapTarget(place);
  const resolvePoint = address ? async () => (await findAddress(address))?.point : null;
  const { copy, feedback } = createCoordinateCopy(point, resolvePoint);
  const addressCopy = createAddressCopy(place.direccion);
  const defaultMap = defaultNavigationLink({ point, address });
  const copyButton = iconAction("Copiar coordenadas", "copy", copy);
  if (!copy) copyButton.title = "Esta localización no tiene coordenadas ni dirección disponibles.";
  actions.append(
    iconAction("Abrir en Google Maps", "pin", google),
    iconAction("Abrir en Waze", "waze", waze)
  );
  if (defaultMap) {
    actions.append(iconAction("Abrir en la app de mapas predeterminada", "navigation", defaultMap));
  }
  actions.append(
    iconAction("Ver en el mapa de gpsLoc", "map-icon", () => {
      if (rowActionsDialog.open) rowActionsDialog.close();
      openMap(place.id);
    }),
    copyButton
  );
  if (addressCopy.copy) {
    actions.append(iconAction("Copiar dirección", "clipboard", addressCopy.copy));
  }
  actions.append(
    iconAction("Editar localización", "edit", () => {
      if (rowActionsDialog.open) rowActionsDialog.close();
      openPlace(place);
    })
  );
  return { actions, feedback: [feedback, addressCopy.feedback].filter(Boolean) };
}

function openPlaceDetails(place, category) {
  if (!allowed || placeDetailsDialog.open) return;
  const details = byId("place-details-fields");
  const feedback = byId("place-details-feedback");
  details.replaceChildren();
  notice(feedback, "");

  const fields = [
    ["Nombre", place.nombre],
    ["Categoría", category],
    ["Coordenadas", savedCoordinates(place)?.join(", ")],
    ["Dirección", place.direccion],
    ["Enlace de Google Maps", place.enlace_google],
    ["Notas", place.notas]
  ];
  for (const [label, value] of fields) {
    const name = element("label", label);
    const field = element(label === "Notas" ? "textarea" : "input");
    const id = "place-detail-" + details.childElementCount;
    field.id = id;
    field.readOnly = true;
    field.value = value ?? "";
    if (field.tagName === "TEXTAREA") field.rows = 3;
    name.htmlFor = id;

    const copy = value && (async () => {
      try {
        await navigator.clipboard.writeText(value);
        notice(feedback, "Copiado: " + label + ".");
      } catch {
        field.focus();
        field.select();
        notice(feedback, "El contenido está seleccionado para copiarlo manualmente.");
      }
    });
    const row = element("div", "", "place-detail-field");
    row.append(name, field, iconAction("Copiar " + label.toLocaleLowerCase("es"), "copy", copy));
    details.append(row);
  }
  byId("edit-place-details").onclick = () => {
    placeDetailsDialog.close();
    openPlace(place);
  };
  placeDetailsDialog.showModal();
}

function openRowActions(place) {
  if (rowActionsDialog.open) return;
  const { actions, feedback } = placeActions(place);
  actions.className = "row-dialog-actions";
  byId("row-actions-title").textContent = place.nombre;
  const content = byId("row-actions-content");
  content.replaceChildren(actions);
  content.append(...feedback);
  rowActionsDialog.showModal();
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
    const detailsButton = element("button", place.nombre, "row-detail-trigger");
    detailsButton.type = "button";
    detailsButton.setAttribute("aria-haspopup", "dialog");
    detailsButton.setAttribute("aria-controls", placeDetailsDialog.id);
    detailsButton.addEventListener("click", () => openPlaceDetails(place, category));
    nameCell.append(detailsButton, element("strong", place.nombre, "row-mobile-name"));
    if (detail) nameCell.append(element("div", detail, "place-detail"));
    nameCell.append(element("div", category, "place-detail row-category"));

    const categoryCell = element("td", "", "category-column");
    categoryCell.append(element("span", category, "badge"));
    const actionCell = element("td");
    const { actions, feedback } = placeActions(place);
    const menu = iconAction("Acciones de " + place.nombre, "more", () => openRowActions(place));
    menu.classList.add("row-menu-toggle");
    menu.setAttribute("aria-haspopup", "dialog");
    menu.setAttribute("aria-controls", rowActionsDialog.id);
    actionCell.append(menu, actions);
    nameCell.append(...feedback);
    const row = element("tr", "", "place-row");
    row.addEventListener("click", event => {
      if (mobileList.matches || event.target.closest("a, button, input")) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && row.contains(selection.anchorNode)) return;
      detailsButton.focus({ preventScroll: true });
      openPlaceDetails(place, category);
    });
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
    mapView.setSavedPlaces(places, categories);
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

async function reloadChangedPlace(id) {
  if (!await loadPlaces()) return;
  const route = new URLSearchParams(location.search);
  if (route.get("map") === "1" && route.get("id") === id) syncView();
}

function syncView() {
  const params = new URLSearchParams(location.search);
  const showingMap = allowed && params.get("map") === "1";
  document.body.classList.toggle("showing-map", showingMap);
  byId("map-view").hidden = !showingMap;

  if (showingMap) {
    const id = params.get("id");
    const place = id ? places.find(item => item.id === id) : null;
    document.title = (place?.nombre || "Mapa") + " · gpsLoc";
    void mapView.open(place, { missing: Boolean(id && !place) });
    byId("map-back").focus({ preventScroll: true });
  } else {
    document.title = "gpsLoc";
    mapView.close();
  }
}

function openMap(id = null) {
  if (!allowed) return;
  const url = new URL(location.href);
  url.searchParams.set("map", "1");
  if (id) url.searchParams.set("id", id);
  else url.searchParams.delete("id");
  history.pushState({ gpsLocMap: true }, "", url);
  syncView();
}

function returnToList() {
  if (history.state?.gpsLocMap) {
    history.back();
    return;
  }
  const url = new URL(location.href);
  url.searchParams.delete("map");
  url.searchParams.delete("id");
  history.replaceState(null, "", url);
  syncView();
  byId("open-map").focus({ preventScroll: true });
}

function resetWorkspace() {
  allowed = false;
  loadSequence++;
  categories = [];
  places = [];
  cancelAddressLookup();
  cancelMapsLookup();
  syncView();
  mapView.setSavedPlaces(places, categories);
  editingPlace = null;
  editingCategory = null;
  search.value = "";
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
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
    if (allowed && userId === nextId && !document.body.classList.contains("showing-map")) syncView();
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

function populatePlaceCategories(selected) {
  const field = placeForm.elements.categoria_id;
  field.replaceChildren(
    new Option("Selecciona una categoría", ""),
    ...categories.map(category => new Option(category.nombre, category.id))
  );
  field.value = selected;
  byId("new-category-for-place").hidden = categories.length > 0;
}

function cancelAddressLookup() {
  draftController?.abort();
  draftController = null;
  addressLookup = null;
  notice(byId("address-status"), "");
}

function coordinatesChanged() {
  cancelAddressLookup();
  addressRequestedFor = null;
  if (addressFromPoint) {
    placeForm.elements.direccion.value = "";
    addressFromPoint = false;
  }
}

function requestAddressForCoordinates() {
  const value = coordinateField.value.trim();
  if (!value || value === addressRequestedFor || placeForm.elements.direccion.value.trim()) return;
  let point;
  try { point = coordinates(value); }
  catch { return; }
  addressRequestedFor = value;
  addressLookup = fillAddress(point);
}

async function fillAddress(point) {
  const { direccion } = placeForm.elements;
  const addressStatus = byId("address-status");
  const controller = new AbortController();
  const { signal } = controller;
  draftController = controller;
  notice(addressStatus, "Buscando una dirección para este punto…");
  try {
    const address = await reverseAddress(point, signal);
    if (!placeDialog.open || signal.aborted || direccion.value.trim()) return;
    if (address) {
      direccion.value = address;
      addressFromPoint = true;
    }
    notice(addressStatus, address ? "" : "Puedes escribir la dirección si la conoces.");
  } catch {
    if (placeDialog.open && !signal.aborted) notice(addressStatus, "No se encontró una dirección automática. Puedes escribirla.");
  }
}

function clearSuggestedPoint() {
  suggestedPoint = null;
  pointActions.hidden = true;
  if (pointDialog.open) pointDialog.close();
  pointPreview.close();
}

function cancelMapsLookup() {
  mapsController?.abort();
  mapsController = null;
  mapsLookup = null;
  clearSuggestedPoint();
  notice(byId("google-link-status"), "");
}

function applyLinkCoordinates(point) {
  coordinateField.value = point.join(", ");
  coordinatesFromLink = true;
  notice(byId("google-link-status"), "Coordenadas del enlace añadidas.");
  requestAddressForCoordinates();
}

async function fillPlaceFromLink(url) {
  const controller = new AbortController();
  mapsController = controller;
  const { signal } = controller;
  const status = byId("google-link-status");
  const timeout = setTimeout(() => controller.abort("timeout"), 12000);
  notice(status, "Buscando el lugar del enlace…");

  try {
    const { data, error } = await db.functions.invoke("gps-resolve-maps", {
      body: { url: url.href },
      signal
    });
    clearTimeout(timeout);
    if (signal.aborted) throw signal.reason;
    if (!placeDialog.open || coordinateField.value.trim()) return;
    if (error) throw error;
    const point = Array.isArray(data?.point) ? coordinates(data.point.join(",")) : null;
    const address = typeof data?.address === "string" ? data.address.trim() : "";
    const { direccion } = placeForm.elements;
    if (address && !direccion.value.trim()) {
      direccion.value = address;
      addressFromLink = true;
    }

    if (point) {
      applyLinkCoordinates(point);
      if (addressFromLink) notice(status, "Dirección y coordenadas del enlace añadidas.");
    } else if (address && direccion.value.trim() === address) {
      await suggestPointForLink(address, signal);
    } else {
      notice(status, "El enlace no incluye coordenadas. Puedes introducirlas a mano.");
    }
  } catch {
    if (mapsController === controller && placeDialog.open) {
      notice(status, "No se pudieron obtener datos del enlace. Puedes introducirlos a mano.");
    }
  } finally {
    clearTimeout(timeout);
    if (mapsController === controller) {
      mapsController = null;
      mapsLookup = null;
    }
  }
}

async function suggestPointForLink(address, signal) {
  const status = byId("google-link-status");
  const unavailable = "No se encontró un punto para esta dirección. Puedes introducir las coordenadas a mano.";
  notice(status, "Buscando un punto para esta dirección…");
  try {
    const result = await findLinkAddress(address, AbortSignal.any([signal, AbortSignal.timeout(10000)]));
    if (signal.aborted || !placeDialog.open || placeForm.elements.direccion.value.trim() !== address) return;
    if (!result) {
      notice(status, unavailable);
      return;
    }
    suggestedPoint = result;
    pointActions.hidden = false;
    notice(status, "Se encontró un punto aproximado. Revísalo en el mapa.");
  } catch {
    if (!signal.aborted && placeDialog.open && placeForm.elements.direccion.value.trim() === address) {
      notice(status, unavailable);
    }
  }
}

function openPlace(place = null, point = null) {
  if (!allowed || placeDialog.open) return;
  cancelAddressLookup();
  cancelMapsLookup();
  coordinatesFromLink = false;
  addressFromPoint = false;
  addressFromLink = false;
  addressRequestedFor = null;
  editingPlace = place?.id ?? null;
  placeForm.reset();
  formError(placeForm, "");
  byId("place-title").textContent = place ? "Editar localización" : "Nueva localización";
  byId("delete-place").hidden = !place;
  const fields = placeForm.elements;
  populatePlaceCategories(place?.categoria_id || filter.value || (categories.length === 1 ? categories[0].id : ""));
  for (const key of ["nombre", "direccion", "enlace_google", "notas"]) fields[key].value = place?.[key] ?? "";
  fields.coordenadas.value = (point ?? (place && savedCoordinates(place)))?.join(", ") ?? "";
  placeDialog.showModal();
  fields.nombre.focus();
  if (point) requestAddressForCoordinates();
}

async function savePlace() {
  const owner = userId;
  while (placeDialog.open && allowed && owner === userId) {
    if (!editingPlace) requestAddressForCoordinates();
    const pendingAddress = addressLookup;
    const pendingMaps = mapsLookup;
    if (!pendingAddress && !pendingMaps) break;
    await Promise.all([pendingAddress, pendingMaps]);
    if (addressLookup === pendingAddress && mapsLookup === pendingMaps) break;
  }
  if (!placeDialog.open || !allowed || owner !== userId) return;
  if (suggestedPoint) throw new Error("Confirma el punto en el mapa u omítelo antes de guardar.");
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
  const { id } = checked(await change.select("id").single());
  placeDialog.close();
  await reloadChangedPlace(id);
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
    remove.onclick = async () => {
      if (categoryForm.dataset.busy) return;
      const confirmed = await showDialog("¿Eliminar la categoría?", "Se eliminará «" + category.nombre + "».", { deletion: true });
      if (!confirmed || !allowed || !categoryDialog.open) return;
      await submit(categoryForm, async () => {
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

function openCategories() {
  resetCategoryForm();
  renderCategories();
  categoryDialog.showModal();
  categoryForm.elements.nombre.focus();
}

async function saveCategory() {
  const nombre = categoryForm.elements.nombre.value.trim();
  if (!nombre) throw new Error("Introduce un nombre para la categoría.");
  const table = db.from("gps_categorias");
  const editing = editingCategory;
  const change = editing ? table.update({ nombre }).eq("id", editing) : table.insert({ nombre });
  const saved = checked(await change.select("id,nombre").single());
  if (!editing && placeDialog.open && categoryDialog.open) {
    categories = [...categories.filter(category => category.id !== saved.id), saved]
      .sort((a, b) => collator.compare(a.nombre, b.nombre));
    populatePlaceCategories(saved.id);
    categoryDialog.close();
    placeForm.elements.categoria_id.focus();
  }
  resetCategoryForm();
  await loadPlaces();
}

rowActionsDialog.addEventListener("close", () => {
  if (!rowActionsDialog.open) byId("row-actions-content").replaceChildren();
});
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
byId("new-category-for-place").onclick = () => openCategories();
byId("open-map").onclick = () => openMap();
byId("map-back").onclick = returnToList;
window.addEventListener("popstate", () => {
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
  cancelAddressLookup();
  cancelMapsLookup();
  syncView();
  if (allowed && byId("map-view").hidden) byId("open-map").focus({ preventScroll: true });
});
placeDetailsDialog.addEventListener("close", () => {
  if (placeDetailsDialog.open) return;
  byId("edit-place-details").onclick = null;
  byId("place-details-fields").replaceChildren();
  notice(byId("place-details-feedback"), "");
});
placeDialog.addEventListener("close", () => {
  if (placeDialog.open) return;
  cancelAddressLookup();
  cancelMapsLookup();
});
const coordinateField = placeForm.elements.coordenadas;
const googleLinkField = placeForm.elements.enlace_google;
byId("review-point").onclick = () => {
  if (!placeDialog.open || !suggestedPoint || pointDialog.open) return;
  byId("point-review-match").textContent = suggestedPoint.label;
  pointDialog.showModal();
  void pointPreview.open(suggestedPoint.point);
};
pointDialog.addEventListener("close", () => {
  if (!pointDialog.open) pointPreview.close();
});
confirmPoint.onclick = () => {
  if (!placeDialog.open || !pointDialog.open || !suggestedPoint || confirmPoint.disabled) return;
  const point = pointPreview.selectedPoint();
  clearSuggestedPoint();
  applyLinkCoordinates(point);
  notice(byId("google-link-status"), "Punto confirmado. Puedes guardar la localización.");
  formError(placeForm, "");
  coordinateField.focus();
};
byId("skip-point").onclick = () => {
  clearSuggestedPoint();
  notice(byId("google-link-status"), "Puedes guardar la dirección sin coordenadas.");
  formError(placeForm, "");
  googleLinkField.focus();
};
googleLinkField.addEventListener("input", () => {
  cancelMapsLookup();
  if (addressFromLink) {
    placeForm.elements.direccion.value = "";
    addressFromLink = false;
  }
  if (coordinatesFromLink) {
    coordinateField.value = "";
    coordinatesFromLink = false;
    coordinatesChanged();
  }
  if (coordinateField.value.trim()) return;
  const url = googleUrl(googleLinkField.value.trim());
  if (!url) return;
  if (isShortGoogleMapsUrl(url)) {
    mapsLookup = fillPlaceFromLink(url);
  } else if (/^\/maps\/(?:place|search)(?:\/|$)/.test(url.pathname)) {
    const { point } = mapTarget({ enlace_google: url.href });
    if (point) applyLinkCoordinates(point);
  }
});
let pastingCoordinates = false;
coordinateField.addEventListener("paste", () => {
  pastingCoordinates = true;
  setTimeout(() => { pastingCoordinates = false; }, 0);
});
coordinateField.addEventListener("input", event => {
  const pasted = pastingCoordinates || event.inputType === "insertFromPaste";
  pastingCoordinates = false;
  coordinatesFromLink = false;
  cancelMapsLookup();
  coordinatesChanged();
  if (pasted) requestAddressForCoordinates();
});
coordinateField.addEventListener("change", requestAddressForCoordinates);
placeForm.elements.direccion.addEventListener("input", () => {
  if (suggestedPoint || (addressFromLink && mapsController)) cancelMapsLookup();
  cancelAddressLookup();
  addressFromPoint = false;
  addressFromLink = false;
  addressRequestedFor = coordinateField.value.trim();
});
placeForm.onsubmit = event => {
  event.preventDefault();
  void submit(placeForm, savePlace);
};
categoryForm.onsubmit = event => {
  event.preventDefault();
  void submit(categoryForm, saveCategory);
};
byId("delete-place").onclick = async () => {
  const selected = editingPlace;
  if (!selected || placeForm.dataset.busy) return;
  const name = places.find(place => place.id === selected)?.nombre;
  const message = name ? "Se eliminará «" + name + "»." : "Se eliminará la localización seleccionada.";
  const confirmed = await showDialog("¿Eliminar la localización?", message, { deletion: true });
  if (!confirmed || !allowed || !placeDialog.open || editingPlace !== selected) return;
  await submit(placeForm, async () => {
    const { id } = checked(await db.from("gps_localizaciones").delete().eq("id", selected).select("id").single());
    placeDialog.close();
    await reloadChangedPlace(id);
  });
};

document.addEventListener("invalid", event => {
  const field = event.target;
  if (!field.form) return;
  event.preventDefault();
  if (messageDialog.open) return;
  const label = field.getAttribute("aria-label") || field.labels?.[0]?.firstChild?.textContent?.trim();
  const message = field.validity.valueMissing && label
    ? "Completa el campo «" + label + "»."
    : field.validationMessage;
  void showDialog("Revisa el formulario", message).then(() => {
    if (field.getClientRects().length) field.focus();
  });
}, true);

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
