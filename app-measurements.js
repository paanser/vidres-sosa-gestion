"use strict";
(() => {
  const { esc } = VSUtils;
  function measurementArea(m) {
    const w = Number(m.ancho),
      h = Number(m.alto),
      qty = Number(m.cantidad);
    return Number.isFinite(w) &&
      Number.isFinite(h) &&
      Number.isFinite(qty) &&
      w > 0 &&
      h > 0 &&
      qty > 0
      ? (w * h * qty) / 10000
      : 0;
  }
  function measurementsHtml(measurements, jobs) {
    const total = measurements.reduce((n, m) => n + measurementArea(m), 0);
    return (
      '<section class="panel"><div class="measure-heading"><div><h2>Mediciones por pieza</h2><p class="muted">Medidas reales en centímetros. No se aplica aquí el redondeo de facturación.</p></div><button type="button" class="primary" id="measure-add">+ Añadir pieza</button></div><p><strong>' +
      measurements.length +
      " piezas · " +
      total.toFixed(4) +
      " m² reales</strong></p>" +
      (!measurements.length
        ? '<div class="empty-state">No hay mediciones. Añade la primera pieza.</div>'
        : '<div class="measure-list">' +
          measurements
            .map((m) => {
              const job = jobs.find((j) => j.id === m.trabajo);
              return (
                '<article class="measure-card"><div><strong>' +
                esc(job ? VSUtils.jobLabel(job) : m.trabajo) +
                "</strong><p>" +
                esc(m.tipo) +
                " · " +
                esc(m.espesor || "Espesor sin indicar") +
                " mm · " +
                esc(m.cantidad) +
                " ud.</p><p>" +
                VSUtils.formatMeters(m.ancho) +
                " × " +
                VSUtils.formatMeters(m.alto) +
                " m · <strong>" +
                measurementArea(m).toFixed(4) +
                ' m²</strong></p><p class="muted">' +
                esc(m.observaciones || "") +
                '</p></div><div><button type="button" data-measure-edit="' +
                esc(m.id) +
                '">Editar</button><button type="button" data-measure-delete="' +
                esc(m.id) +
                '">Eliminar</button></div></article>'
              );
            })
            .join("") +
          "</div>") +
      "</section>"
    );
  }
  window.VSMeasurementsView = { measurementsHtml, measurementArea };
})();
