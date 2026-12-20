"use strict";
(() => {
  const node = typeof module !== "undefined" && module.exports;
  const green = "#134e3b",
    mint = "#edf7f2",
    ink = "#212f2a",
    muted = "#4f635b",
    red = "#d9071b";
  const join = (...items) => items.filter(Boolean).join(" · ");
  const date = (value) =>
    value ? String(value).slice(0, 10).split("-").reverse().join("/") : "-";
  const area = (n) =>
    n.toLocaleString("es-ES", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    });
  const mm = (n) => n.toLocaleString("es-ES", { maximumFractionDigits: 10 });
  function summarize(records = []) {
    if (!records.length)
      throw Error("Añade al menos una pieza para generar el informe.");
    const rows = records.map((p) => {
      const unit = (p.ancho * p.alto) / 10000;
      return {
        ...p,
        matricula: p.matricula?.trim() || "",
        width: p.ancho * 10,
        height: p.alto * 10,
        unit,
        total: unit * p.cantidad,
      };
    });
    const marked = rows.filter((r) => r.matricula).length;
    return {
      rows,
      marked,
      percent: Math.round((marked * 1000) / rows.length) / 10,
      units: rows.reduce((s, r) => s + Number(r.cantidad), 0),
      total: rows.reduce((s, r) => s + r.total, 0),
    };
  }
  function create(
    job,
    { company = {}, measurements = [], issued = new Date() } = {},
  ) {
    const op = job.operativa || {},
      { rows, marked, percent, units, total } = summarize(op.vidriosCortados);
    const { jsPDF } = node
      ? require("./vendor/jspdf.umd.min.js")
      : window.jspdf;
    const logo = node ? require("./brand-logo.js") : window.VSBrandLogo;
    const doc = new jsPDF({
      unit: "mm",
      format: "a4",
      orientation: "portrait",
      compress: true,
    });
    const stamp =
      issued.toLocaleDateString("es-ES", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }) +
      " " +
      issued.toLocaleTimeString("es-ES", {
        hour: "2-digit",
        minute: "2-digit",
      });
    const utils = node ? null : window.VSUtils;
    const observations = new Map(
      measurements
        .filter((m) => m.trabajo === job.id)
        .map((m) => [m.id, m.observaciones]),
    );
    const text = (
      value,
      x,
      y,
      size,
      color = ink,
      bold = false,
      align = "left",
    ) =>
      doc
        .setFont("helvetica", bold ? "bold" : "normal")
        .setFontSize(size)
        .setTextColor(color)
        .text(value, x, y, { align });
    const table = (options) => {
      const config = {
        margin: { left: 14, right: 14, top: 19, bottom: 23 },
        theme: "plain",
        styles: {
          fontSize: 8,
          cellPadding: 1.9,
          textColor: ink,
          valign: "middle",
          overflow: "linebreak",
        },
        headStyles: {
          fillColor: green,
          textColor: "#ffffff",
          fontStyle: "bold",
        },
        alternateRowStyles: { fillColor: "#f3f7f5" },
        rowPageBreak: "avoid",
        ...options,
      };
      if (doc.autoTable) doc.autoTable(config);
      else
        require("./vendor/jspdf.plugin.autotable.min.js").autoTable(
          doc,
          config,
        );
      return doc.lastAutoTable.finalY;
    };
    const room = (y, h) => {
      if (y + h <= 274) return y;
      doc.addPage();
      return 19;
    };
    logo.draw(doc, 14, 12, 58);
    text(
      "INFORME TÉCNICO · VIDRIOS CORTADOS",
      196,
      16,
      13,
      green,
      true,
      "right",
    );
    text(
      "TRAZABILIDAD Y CONTROL DE MATRÍCULAS",
      196,
      22,
      9,
      muted,
      true,
      "right",
    );
    text("Exp. " + job.id, 196, 30, 10, green, true, "right");
    text("Emitido el " + stamp, 196, 35, 8, muted, false, "right");
    doc.setFont("helvetica", "normal").setFontSize(8);
    const companyLines = [
      join(company.name, company.nif),
      company.address,
      join(company.phone, company.email),
    ]
      .filter(Boolean)
      .flatMap((v) => doc.splitTextToSize(v, 86));
    if (companyLines.length) text(companyLines, 14, 28, 8, muted);
    let y = Math.max(40, 29 + companyLines.length * 3.4);
    doc
      .setFillColor("#00aa72")
      .rect(14, y, 157, 1, "F")
      .setFillColor(red)
      .rect(171, y, 25, 1, "F");
    const label = { fontStyle: "bold", textColor: green, cellWidth: 25 };
    y = table({
      startY: y + 4,
      columnStyles: { 0: label, 1: { cellWidth: 70 }, 2: label },
      body: [
        [
          "Obra / cliente",
          job.cliente || "-",
          "Estado",
          join(
            utils?.jobStatusLabel(job.estado) || job.estado,
            job.archivadoEn && "Archivado",
          ),
        ],
        [
          "Referencia",
          utils?.jobReference(job) || job.referencia || "-",
          "Responsable",
          job.responsable || "-",
        ],
        [
          "Dirección",
          join(job.direccion, job.poblacion) || "-",
          "Alta / cita",
          join(
            date(
              utils?.jobCreatedDate(job) ||
                job.historial?.find((h) => h.de === "")?.fecha,
            ),
            date(job.fecha),
          ),
        ],
      ],
    });
    y = room(y + 5, 45);
    doc.setFillColor(mint).roundedRect(14, y, 182, 19, 2, 2, "F");
    [
      ["LÍNEAS", String(rows.length)],
      ["UNIDADES", String(units)],
      ["SUPERFICIE", area(total) + " m²"],
      [
        "CON MATRÍCULA",
        marked +
          " de " +
          rows.length +
          " · " +
          percent.toLocaleString("es-ES") +
          " %",
      ],
    ].forEach(([title, value], i) => {
      const x = [18, 51, 86, 140][i];
      text(title, x, y + 6, 7, muted, true);
      text(value, x, y + 14, 12, green, true);
    });
    y += 24;
    if (marked < rows.length) {
      text(
        "Matrículas pendientes de registrar: " + (rows.length - marked),
        14,
        y,
        8,
        red,
        true,
      );
      y += 5;
    }
    const right = { halign: "right" };
    y = table({
      startY: y,
      head: [
        [
          "#",
          "Matrícula / Lote",
          "Descripción / Vidrio",
          "Dimensiones\n(mm)",
          "Uds.",
          "m² ud.",
          "m² total",
          "Origen",
        ],
      ],
      columnStyles: {
        0: { cellWidth: 11 },
        1: { cellWidth: 27 },
        2: { cellWidth: 46 },
        3: { cellWidth: 27 },
        4: { cellWidth: 12, ...right },
        5: { cellWidth: 16, ...right },
        6: { cellWidth: 18, ...right },
        7: { cellWidth: 25 },
      },
      body: rows.map((r, i) => {
        const source = r.origen,
          obs = observations.get(source?.medicionId);
        return [
          "#" + (i + 1),
          r.matricula
            ? { content: r.matricula, styles: { fontStyle: "bold" } }
            : { content: "Sin matrícula", styles: { textColor: muted } },
          [r.descripcion, obs].filter(Boolean).join("\n"),
          mm(r.width) + " × " + mm(r.height),
          r.cantidad,
          area(r.unit),
          area(r.total),
          source?.medicionId
            ? "Medición"
            : source?.quoteId
              ? "Presup. " + source.quoteId
              : "Alta manual",
        ];
      }),
      showFoot: "lastPage",
      footStyles: { fillColor: mint, textColor: green, fontStyle: "bold" },
      foot: [
        [
          { content: "TOTALES", colSpan: 4 },
          { content: String(units), styles: right },
          "",
          { content: area(total), styles: right },
          "",
        ],
      ],
    });
    function section(title, head, body, columnStyles) {
      y = room(y + 9, 28);
      text(title, 14, y + 3, 10, green, true);
      y = table({ startY: y + 6, head: [head], body, columnStyles });
    }
    if (op.pedidos?.length)
      section(
        "Pedidos a proveedor vinculados",
        [
          "Proveedor",
          "Referencia",
          "Pedido",
          "Entrega",
          "Pedidas / recibidas",
          "Notas de fabricación",
        ],
        op.pedidos.map((p) => {
          const sum = (key) =>
            p.piezas.reduce((s, x) => s + Number(x[key] || 0), 0);
          return [
            p.proveedor,
            p.referencia || "-",
            date(p.fecha),
            date(p.entrega),
            sum("cantidad") + " / " + sum("recibidas"),
            p.notas || "-",
          ];
        }),
        {
          0: { cellWidth: 31 },
          1: { cellWidth: 26 },
          2: { cellWidth: 21 },
          3: { cellWidth: 21 },
          4: { cellWidth: 23 },
        },
      );
    const c = op.cierre;
    if (c || job.notas?.trim())
      section(
        "Cierre e incidencias registradas",
        ["Registro", "Detalle"],
        [
          [
            "Cierre",
            c &&
              join(
                date(c.fecha),
                c.nombre,
                c.conforme ? "Conforme" : "Con incidencias",
              ),
          ],
          ["Incidencias", c?.incidencias],
          ["Pendiente", c?.pendiente],
          ["Notas del expediente", job.notas],
        ].filter((row) => row[1]?.trim()),
        { 0: { cellWidth: 38, fontStyle: "bold" } },
      );
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      if (i > 1) {
        text("VIDRES SOSA   /   VIDRIOS CORTADOS", 14, 12, 9, green, true);
        text("Exp. " + job.id, 196, 12, 9, green, true, "right");
      }
      doc.setDrawColor("#a8cabb").setLineWidth(0.3).line(14, 278, 196, 278);
      text(
        "VIDRES SOSA · Informe técnico de vidrios cortados · Exp. " +
          job.id +
          " · " +
          stamp,
        14,
        283,
        8,
        green,
        true,
      );
      text("Página " + i + " / " + pages, 196, 283, 8, green, true, "right");
      text(
        "Registro de corte del expediente para la trazabilidad de lotes y la gestión de incidencias con el fabricante o proveedor.",
        14,
        288,
        7,
        muted,
      );
    }
    return doc;
  }
  const api = { create, summarize };
  if (node) module.exports = api;
  else window.VSCutGlassPDF = api;
})();
