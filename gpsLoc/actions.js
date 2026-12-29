function svgIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.classList.add("ui-icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  return svg;
}

export function iconAction(label, icon, action) {
  const isLink = typeof action === "string" && action !== "";
  const node = document.createElement(isLink ? "a" : "button");
  node.className = "icon";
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
  const text = document.createElement("span");
  text.textContent = label;
  text.className = "icon-label";
  node.append(svgIcon(icon), text);
  return node;
}
