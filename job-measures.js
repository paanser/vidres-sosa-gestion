"use strict";
(() => {
  const section = document.querySelector("#new-job-measures");
  const list = section.querySelector(".new-measure-list");
  let sequence = 0;
  const fields = [
    "ancho",
    "alto",
    "cantidad",
    "espesor",
    "tipo",
    "observaciones",
  ];
  function updateArea(row) {
    const input = (key) =>
      row.querySelector('[data-new-measure="' + key + '"]');
    const area = VSMeasurementsView.measurementArea({
      ancho: VSMeasureInput.read(input("ancho")).cm,
      alto: VSMeasureInput.read(input("alto")).cm,
      cantidad: input("cantidad").value,
    });
    row.querySelector(":scope > output").textContent =
      area.toFixed(4) + " m² reales";
  }
  function createPiece() {
    const row = document.createElement("fieldset");
    row.className = "new-measure-piece";
    row.innerHTML = `<legend>Pieza ${++sequence}</legend>
      <div class="measure-fields">
        <label>Ancho (${VSMeasureInput.unit()})<input data-measure data-measure-optional data-measure-suggestions data-new-measure="ancho" type="text" inputmode="decimal"></label>
        <label>Alto (${VSMeasureInput.unit()})<input data-measure data-measure-optional data-measure-suggestions data-new-measure="alto" type="text" inputmode="decimal"></label>
        <label>Cantidad<input data-new-measure="cantidad" type="number" inputmode="numeric" min="1" step="1" value="1" required></label>
        <label>Espesor (mm)<input data-new-measure="espesor" type="number" inputmode="decimal" min="0" step="0.1"></label>
      </div>
      <label>Tipo de vidrio<select data-new-measure="tipo"><option>Laminado</option><option>Templado</option><option>Cámara</option><option>Monolítico</option><option>Otro</option></select></label>
      <label>Observaciones de la pieza<textarea data-new-measure="observaciones" rows="2" maxlength="500"></textarea></label>
      <div class="new-measure-sketch"></div><output aria-live="polite">0.0000 m² reales</output>
      <button type="button" data-new-measure-remove>Quitar pieza</button>`;
    VSMeasureInput.init(row);
    window.vidresSketch.mount(
      row.querySelector(".new-measure-sketch"),
      undefined,
      {
        onUseDims: async ({ ancho, alto }) => {
          const setMeasure = async (key, value) => {
            if (value == null) return;
            const input = row.querySelector(`[data-new-measure="${key}"]`);
            if (!input) return;
            if (
              input.value.trim() !== "" &&
              !(await VSUI.confirm(
                `El campo ${key} ya tiene ${input.value}. ¿Sustituirlo por ${value}?`,
              ))
            )
              return;
            VSMeasureInput.set(input, value);
            updateArea(row);
          };
          await setMeasure("ancho", ancho);
          await setMeasure("alto", alto);
        },
      },
    );
    return row;
  }
  function addPiece(draw = false) {
    const row = createPiece();
    list.appendChild(row);
    if (draw)
      window.vidresSketch.open(row.querySelector(".new-measure-sketch"));
    else row.querySelector("input").focus();
  }
  section
    .querySelector("#new-measure-add")
    .addEventListener("click", () => addPiece());
  section
    .querySelector("#new-measure-draw")
    .addEventListener("click", () => addPiece(true));
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-new-measure-remove]");
    if (button) {
      const row = button.closest("fieldset");
      window.vidresSketch.destroy(row.querySelector(".new-measure-sketch"));
      row.remove();
    }
  });
  list.addEventListener("input", (event) => {
    const row = event.target.closest("fieldset");
    if (row) updateArea(row);
  });
  window.vidresNewMeasures = {
    reset(editing) {
      list
        .querySelectorAll(".new-measure-sketch")
        .forEach((host) => window.vidresSketch.destroy(host));
      list.replaceChildren();
      sequence = 0;
      section.hidden = Boolean(editing);
    },
    applyTemplatePieces(piezas = []) {
      list
        .querySelectorAll(".new-measure-sketch")
        .forEach((host) => window.vidresSketch.destroy(host));
      list.replaceChildren();
      sequence = 0;
      for (const p of piezas || []) {
        const row = createPiece();
        if (p.tipo)
          row.querySelector('[data-new-measure="tipo"]').value = p.tipo;
        if (p.espesor)
          row.querySelector('[data-new-measure="espesor"]').value = p.espesor;
        if (p.observaciones)
          row.querySelector('[data-new-measure="observaciones"]').value =
            p.observaciones;
        list.appendChild(row);
      }
    },
    async read(jobId) {
      if (!(await VSMeasureInput.validate(list)))
        throw Error("Revisa las medidas de las piezas.");
      return [...list.querySelectorAll("fieldset")].map((row) => ({
        id: "M-" + crypto.randomUUID(),
        trabajo: jobId,
        croquis: window.vidresSketch.read(
          row.querySelector(".new-measure-sketch"),
        ),
        ...Object.fromEntries(
          fields.map((key) => [
            key,
            ["ancho", "alto"].includes(key)
              ? VSMeasureInput.read(
                  row.querySelector(`[data-new-measure="${key}"]`),
                ).cm
              : row.querySelector(`[data-new-measure="${key}"]`).value.trim(),
          ]),
        ),
      }));
    },
  };
})();
