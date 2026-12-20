// Progressive enhancement: without JavaScript every explanation is visible.
document.querySelectorAll("[data-doc-diagram]").forEach((diagram) => {
  const svg = diagram.querySelector("svg");
  const layers = Array.from(diagram.querySelectorAll("[data-diagram-key]"));
  const panels = Array.from(diagram.querySelectorAll("[data-diagram-panel]"));
  const region = diagram.querySelector(".doc-diagram-panels");
  const instruction = diagram.querySelector("[data-diagram-instruction]");

  if (!svg || !region || !instruction || !layers.length ||
      layers.length !== panels.length ||
      !layers.every((layer) => panels.some((panel) =>
        panel.dataset.diagramPanel === layer.dataset.diagramKey))) {
    return;
  }

  function select(key) {
    layers.forEach((layer) => {
      layer.setAttribute("aria-pressed", String(layer.dataset.diagramKey === key));
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.diagramPanel !== key;
    });
  }

  svg.setAttribute("role", "group");
  region.setAttribute("aria-live", "polite");
  layers.forEach((layer) => {
    const key = layer.dataset.diagramKey;
    layer.setAttribute("role", "button");
    layer.setAttribute("tabindex", "0");
    layer.setAttribute("aria-label", layer.dataset.diagramTitle);
    layer.setAttribute("aria-controls", region.id);

    layer.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") select(key);
    });
    layer.addEventListener("focus", () => select(key));
    layer.addEventListener("click", () => select(key));
    layer.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        select(key);
      }
    });
  });

  select(layers[0].dataset.diagramKey);
  instruction.hidden = false;
});
