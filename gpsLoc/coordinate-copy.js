export function createCoordinateCopy(point, resolvePoint) {
  if (!point && !resolvePoint) return { copy: null, feedback: null };

  const feedback = document.createElement("div");
  const status = document.createElement("p");
  status.className = "coordinate-copy-status";
  status.setAttribute("role", "status");
  const field = document.createElement("input");
  field.className = "coordinate-copy-value";
  field.type = "text";
  field.readOnly = true;
  field.setAttribute("aria-label", "Coordenadas para copiar");
  field.hidden = true;
  feedback.append(status, field);

  async function copy(event) {
    const button = event.currentTarget;
    field.hidden = true;
    status.textContent = "";
    if (!point) {
      button.disabled = true;
      status.textContent = "Buscando coordenadas…";
      try {
        point = await resolvePoint();
      } catch {
        status.textContent = "No se pudieron buscar las coordenadas. Inténtalo de nuevo.";
        return;
      } finally {
        button.disabled = false;
      }
      if (!button.isConnected) return;
      if (!point) {
        status.textContent = "No se encontraron coordenadas para esta dirección.";
        return;
      }
    }

    const text = point.join(", ");
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Coordenadas copiadas.";
    } catch {
      status.textContent = "No se pudieron copiar automáticamente. Puedes copiarlas desde el campo.";
      field.value = text;
      field.hidden = false;
      field.focus();
      field.select();
    }
  }

  return { copy, feedback };
}
