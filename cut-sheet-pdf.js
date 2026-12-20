"use strict";
(() => {
  const node = typeof module !== "undefined" && module.exports;
  const number = (n) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });
  function create(result, meta = {}) {
    if (!result.sheets.length || result.unplaced.length)
      throw Error("Revisa las piezas antes de generar el PDF.");
    const { jsPDF } = node
      ? require("./vendor/jspdf.umd.min.js")
      : window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" }),
      logo = node ? require("./brand-logo.js") : window.VSBrandLogo;
    logo.draw(doc, 14, 10, 57);
    doc.setFontSize(18);
    doc.text("HOJA DE CORTE", 196, 20, { align: "right" });
    const table = (options) =>
      doc.autoTable
        ? doc.autoTable(options)
        : require("./vendor/jspdf.plugin.autotable.min.js").autoTable(
            doc,
            options,
          );
    const quoteId = String(meta.quoteId || "").trim();
    const sourceLabel =
      meta.sourceLabel ||
      (meta.sourceType === "measurements"
        ? "ORIGEN: MEDICIÓN EN OBRA (DEFINITIVA)"
        : meta.sourceType === "quote"
          ? (
              "ORIGEN: PRESUPUESTO " +
              quoteId +
              " (ORIENTATIVAS — REVISAR ANTES DE CORTAR)"
            ).replace(/\s+/g, " ")
          : "");
    const orientative = meta.sourceType === "quote";
    if (sourceLabel) {
      doc.setFillColor(...(orientative ? [254, 243, 199] : [230, 244, 236]));
      doc.setDrawColor(...(orientative ? [180, 83, 9] : [19, 78, 59]));
      doc.rect(14, 26, 182, 7, "FD");
      doc.setFontSize(9);
      doc.setFont(undefined, "bold");
      doc.setTextColor(...(orientative ? [146, 64, 14] : [19, 78, 59]));
      doc.text(sourceLabel, 16, 30.8);
      doc.setFont(undefined, "normal");
      doc.setTextColor(0, 0, 0);
      doc.setDrawColor(0, 0, 0);
      doc.setFontSize(18);
    }
    table({
      startY: sourceLabel ? 36 : 29,
      theme: "plain",
      styles: { fontSize: 10, fillColor: [237, 247, 242] },
      body: [
        ["Cliente", meta.client || "-", "Referencia", meta.reference || "-"],
        [
          "Entrega",
          meta.delivery ? meta.delivery.split("-").reverse().join("/") : "-",
          "Formato",
          result.sheetWidthMm + " × " + result.sheetHeightMm + " mm",
        ],
        [
          "Pedido",
          result.total + " piezas · " + number(result.net / 1e6) + " m²",
          "Hojas",
          result.sheets.length +
            " · " +
            number(
              (100 * result.net) /
                (result.sheets.length *
                  result.sheetWidthMm *
                  result.sheetHeightMm),
            ) +
            " % aprovechado",
        ],
        [
          "Refile",
          result.trimMm + " mm",
          "Giro 90°",
          result.allowRotation ? "Permitido" : "Bloqueado",
        ],
      ],
    });
    table({
      startY: doc.lastAutoTable.finalY + 5,
      head: [
        [
          "ID",
          "Uds.",
          "Ancho mm",
          "Alto mm",
          "Vidrio / acabado",
          "m²",
          "Cortado",
        ],
      ],
      body: result.lines.map((l) => [
        l.id,
        l.qty,
        l.w,
        l.h,
        [l.glass, l.note].filter(Boolean).join(" · "),
        number((l.w * l.h * l.qty) / 1e6),
        "",
      ]),
      headStyles: { fillColor: [19, 78, 59] },
      styles: { fontSize: 9 },
      margin: { bottom: 17 },
      didDrawCell: (d) => {
        if (d.section === "body" && d.column.index === 6)
          doc.roundedRect(
            d.cell.x + d.cell.width / 2 - 2,
            d.cell.y + d.cell.height / 2 - 2,
            4,
            4,
            0.4,
            0.4,
            "S",
          );
      },
    });
    let y = doc.lastAutoTable.finalY + 9;
    for (const sheet of result.sheets) {
      if (y + 96 > 277) {
        doc.addPage();
        y = 17;
      }
      doc.setFontSize(11);
      doc.setTextColor("#134e3b");
      const title = doc.splitTextToSize(
        "HOJA " +
          sheet.globalSheetNumber +
          " DE " +
          result.sheets.length +
          " · " +
          sheet.glass,
        180,
      );
      doc.text(title, 14, y);
      y += 5 * title.length;
      doc.setFontSize(9);
      doc.text(
        result.sheetWidthMm +
          " × " +
          result.sheetHeightMm +
          " mm · " +
          sheet.placements.length +
          " piezas",
        14,
        y,
      );
      y += 5;
      const scale = Math.min(
        172 / result.sheetWidthMm,
        Math.min(104, 276 - y) / result.sheetHeightMm,
      );
      const left = 18;
      for (const r of [...sheet.offcuts, ...sheet.placements]) {
        const x = left + r.x * scale,
          top = y + r.y * scale,
          w = r.w * scale,
          h = r.h * scale;
        doc.setFillColor(
          r.pieceId ? "#e6f4ec" : r.usable ? "#fdf8eb" : "#f8faf9",
        );
        doc.setDrawColor(r.usable ? "#b48228" : "#134e3b");
        doc.setLineDashPattern(r.usable ? [1, 1] : [], 0);
        doc.rect(x, top, w, h, "FD");
        doc.setLineDashPattern([], 0);
        if (r.rotated && w > 12 && h > 12) {
          doc.line(x + w - 6, top + 2, x + w - 6, top + 5);
          doc.line(x + w - 6, top + 5, x + w - 2, top + 5);
          doc.line(x + w - 2, top + 5, x + w - 3.5, top + 3.5);
        }
        const label = r.pieceId
          ? r.pieceId + (r.rotated ? " 90°" : "")
          : r.usable
            ? "RETAL"
            : "";
        doc.setFontSize(8);
        if (label && doc.getTextWidth(label) < w && h > 4) {
          doc.text(label, x + w / 2, top + h / 2, { align: "center" });
          const size =
            r.w +
            " × " +
            r.h +
            (r.usable ? " · " + number((r.w * r.h) / 1e6) + " m²" : "");
          doc.setFontSize(7);
          if (doc.getTextWidth(size) < w && h > 12)
            doc.text(size, x + w / 2, top + h / 2 + 4, { align: "center" });
        }
      }
      for (const c of sheet.cuts) {
        const v = c.axis === "V";
        doc.setDrawColor(c.stage === 1 ? "#d9071b" : "#4f635b");
        doc.setLineWidth(c.stage === 1 ? 0.45 : 0.25);
        doc.setLineDashPattern([1.5, 1], 0);
        doc.line(
          left + (v ? c.pos : c.from) * scale,
          y + (v ? c.from : c.pos) * scale,
          left + (v ? c.pos : c.to) * scale,
          y + (v ? c.to : c.pos) * scale,
        );
      }
      doc.setLineDashPattern([], 0);
      doc.setDrawColor("#134e3b");
      doc.rect(
        left,
        y,
        result.sheetWidthMm * scale,
        result.sheetHeightMm * scale,
      );
      y += result.sheetHeightMm * scale + 5;
      const first = sheet.cuts[0];
      if (first) {
        doc.setFontSize(8);
        doc.text(
          "Primer corte " +
            (first.axis === "V" ? "vertical" : "horizontal") +
            " a " +
            first.pos +
            " mm desde el borde de la hoja",
          14,
          y,
        );
      }
      y += 10;
    }
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.text(
        "VIDRES SOSA · Hoja de corte · Página " +
          i +
          " / " +
          pages +
          (meta.sourceType === "measurements"
            ? " · Medición en obra"
            : meta.sourceType === "quote"
              ? (" · Presupuesto " + quoteId + " (orientativas)").replace(
                  /\s+/g,
                  " ",
                )
              : ""),
        14,
        290,
      );
    }
    return doc;
  }
  const api = { create };
  if (node) module.exports = api;
  else window.VSCutSheetPDF = api;
})();
