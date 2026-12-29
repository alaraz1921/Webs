export function createCoordinateCopy(point, resolvePoint) {
  return createCopy(point?.join(", "), resolvePoint && (async () => (await resolvePoint())?.join(", ")), {
    label: "Coordenadas para copiar",
    copied: "Coordenadas copiadas.",
    manual: "No se pudieron copiar automáticamente. Puedes copiarlas desde el campo."
  });
}

export function createTomTomCopy({ address, point }) {
  return createCopy(address || point?.join(", "), null, {
    label: "Destino para TomTom",
    copied: "Destino copiado. Abre TomTom, pégalo en Buscar y comprueba el punto en el mapa.",
    manual: "Copia el destino desde el campo y pégalo en Buscar en TomTom."
  });
}

function createCopy(text, resolveText, { label, copied, manual }) {
  if (!text && !resolveText) return { copy: null, feedback: null };

  const feedback = document.createElement("div");
  const status = document.createElement("p");
  status.className = "coordinate-copy-status";
  status.setAttribute("role", "status");
  const field = document.createElement("input");
  field.className = "coordinate-copy-value";
  field.type = "text";
  field.readOnly = true;
  field.setAttribute("aria-label", label);
  field.hidden = true;
  feedback.append(status, field);

  async function copy(event) {
    const button = event.currentTarget;
    field.hidden = true;
    status.textContent = "";
    if (!text) {
      button.disabled = true;
      status.textContent = "Buscando coordenadas…";
      try {
        text = await resolveText();
      } catch {
        status.textContent = "No se pudieron buscar las coordenadas. Inténtalo de nuevo.";
        return;
      } finally {
        button.disabled = false;
      }
      if (!button.isConnected) return;
      if (!text) {
        status.textContent = "No se encontraron coordenadas para esta dirección.";
        return;
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      status.textContent = copied;
    } catch {
      status.textContent = manual;
      field.value = text;
      field.hidden = false;
      field.focus();
      field.select();
    }
  }

  return { copy, feedback };
}
