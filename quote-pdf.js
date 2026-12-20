"use strict";
(() => {
  // Read the document's selected fields rather than the private quote record.
  function textOf(element) {
    if (!element) return "";
    const clone = element.cloneNode(true);
    clone.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    clone
      .querySelectorAll("img,svg,.quote-vector-drawing")
      .forEach((img) => img.remove());
    clone.querySelectorAll("h2, div, p").forEach((el) => {
      el.prepend("\n");
      el.append("\n");
    });
    return clone.textContent.trim();
  }
  function build(host) {
    const doc = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
    const margin = 14,
      width = 182,
      bottom = 278;
    // Accent colors match the vector logo.
    const green = [0, 170, 114],
      red = [217, 7, 27],
      darkGreen = [19, 78, 59],
      ink = [33, 47, 42],
      muted = [79, 99, 91],
      paleGreen = [237, 247, 242],
      rule = [216, 229, 222];
    let y = 45;
    doc.setProperties({ title: "Presupuesto · Vidres Sosa" });
    const logo = host.querySelector(".quote-doc-logo");
    if (logo?.dataset.vectorLogo === "true") {
      VSBrandLogo.draw(doc, margin, 15, 85);
    } else if (logo) {
      const p = doc.getImageProperties(logo.src);
      const scale = Math.min(85 / p.width, 16 / p.height);
      doc.addImage(logo.src, margin, 15, p.width * scale, p.height * scale);
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19);
      doc.setTextColor(...darkGreen);
      doc.text(
        textOf(host.querySelector(".quote-doc-company strong")),
        margin,
        21,
      );
    }
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...darkGreen);
    doc.setFontSize(23);
    doc.text("PRESUPUESTO", 196, 23, { align: "right" });
    doc.setFontSize(10);
    doc.setTextColor(...red);
    doc.text(textOf(host.querySelector(".quote-doc-reference")), 196, 30, {
      align: "right",
    });
    doc.setFillColor(...green);
    doc.rect(margin, 36, width - 16, 1.2, "F");
    doc.setFillColor(...red);
    doc.rect(196 - 16, 36, 16, 1.2, "F");
    const internal = host.querySelector(".quote-doc-internal");
    if (internal) {
      doc.setFontSize(10);
      doc.setTextColor(...red);
      doc.text(textOf(internal), margin, y);
      y += 6;
    }
    const table = ({ styles, ...options }) => {
      doc.autoTable({
        startY: y,
        margin: { left: margin, right: margin, top: 14, bottom: 19 },
        theme: "striped",
        styles: {
          font: "helvetica",
          fontSize: 10,
          cellPadding: 3.5,
          overflow: "linebreak",
          textColor: ink,
          lineWidth: { bottom: 0.2 },
          lineColor: rule,
          valign: "middle",
          ...styles,
        },
        headStyles: { fillColor: darkGreen, textColor: 255 },
        alternateRowStyles: { fillColor: paleGreen },
        ...options,
      });
      y = doc.lastAutoTable.finalY + (internal ? 2.5 : 5);
    };
    const paragraph = (text, bold = false) => {
      if (!text) return;
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(10);
      doc.setTextColor(...(bold ? darkGreen : ink));
      for (const line of doc.splitTextToSize(text, width)) {
        if (y + 5 > bottom) {
          doc.addPage();
          y = 18;
        }
        doc.text(line, margin, y);
        y += 4.5;
      }
      y += 3;
    };
    const client = host.querySelector(".quote-doc-client");
    const clientDetails = client.cloneNode(true);
    clientDetails.querySelector("h2")?.remove();
    table({
      theme: "plain",
      head: [["EMPRESA", textOf(client.querySelector("h2"))]],
      body: [
        [
          textOf(host.querySelector(".quote-doc-company")),
          textOf(clientDetails),
        ],
      ],
      headStyles: {
        fillColor: paleGreen,
        textColor: darkGreen,
        fontSize: 9,
        cellPadding: { top: 3, bottom: 1, left: 4, right: 4 },
      },
      bodyStyles: { fillColor: paleGreen, valign: "top", cellPadding: 4 },
      columnStyles: { 0: { cellWidth: 91 }, 1: { cellWidth: 91 } },
    });
    const dates = [...host.querySelectorAll(".quote-doc-dates p")];
    if (dates.length) {
      table({
        theme: "plain",
        styles: { cellPadding: { top: 2, bottom: 3, left: 4, right: 4 } },
        body: [dates.map(textOf)],
        bodyStyles: { textColor: muted, fontSize: 9 },
      });
    }
    for (const costs of host.querySelectorAll(".quote-glass-cost")) {
      table({
        head: [
          [{ content: textOf(costs.caption), colSpan: 3 }],
          [...costs.tHead.rows[0].cells].map(textOf),
        ],
        body: [...costs.tBodies[0].rows].map((row) =>
          [...row.cells].map(textOf),
        ),
        styles: {
          fontSize: 9,
          cellPadding: { top: 0.65, bottom: 0.65, left: 2, right: 2 },
        },
        rowPageBreak: "avoid",
        columnStyles: {
          0: { cellWidth: 102 },
          1: { cellWidth: 40, halign: "right" },
          2: { cellWidth: 40, halign: "right" },
        },
        didParseCell({ cell, column, row, section }) {
          if (section === "head" && row.index === 1 && column.index > 0)
            cell.styles.halign = "right";
          if (
            section === "body" &&
            costs.tBodies[0].rows[row.index].classList.contains(
              "quote-cost-subtotal",
            )
          )
            cell.styles.fontStyle = "bold";
        },
      });
    }
    paragraph(textOf(host.querySelector(".quote-cost-rounding")));
    const items = host.querySelector(".quote-doc-items");
    const headers = [...items.querySelectorAll("thead th")].map(textOf);
    const rows = [...items.querySelectorAll("tbody tr")];
    // Each drawing follows its emitted concept, including integrated glass.
    const pictures = new Map(),
      body = [],
      sourceRows = [];
    rows.forEach((row, index) => {
      const cells = [...row.cells].map(textOf);
      const figure = row.querySelector(
        ".quote-vector-drawing[data-vector-spec]",
      );
      const ref = "Croquis " + (index + 1);
      if (figure) cells[0] = ref + " · " + cells[0];
      sourceRows.push(row);
      body.push(cells);
      if (figure) {
        const scene = VSQuoteVector.compile(
          JSON.parse(figure.dataset.vectorSpec),
          { dimensions: figure.dataset.dimensions !== "false" },
        );
        const [, , w, h] = scene.view;
        const scale = Math.min(118 / w, 76 / h, 0.54 / scene.u);
        const legend = [...scene.legend];
        doc.setFont("helvetica", "bold").setFontSize(8);
        for (const d of scene.dims) {
          if (!d.text) continue;
          if (doc.getTextWidth(d.text) + 0.6 > (d.end - d.start) * scale) {
            legend.push((d.vertical ? "Alto " : "Ancho ") + d.text);
            d.text = "";
          }
        }
        const picture = { scene, w: w * scale, h: h * scale };
        const caption = [ref, ...legend].join("\n");
        const graphic = [
          {
            content: caption,
            colSpan: headers.length,
            styles: {
              halign: "center",
              fontStyle: "normal",
              fontSize: 9,
              textColor: darkGreen,
              cellPadding: { top: picture.h + 6, bottom: 3, left: 5, right: 5 },
            },
          },
        ];
        pictures.set(graphic, picture);
        body.push(graphic);
        sourceRows.push(row);
        return;
      }
      const img = row.querySelector(".quote-aluminum-drawing");
      if (img) {
        const p = doc.getImageProperties(img.src);
        const scale = Math.min(52 / p.width, 40 / p.height);
        pictures.set(cells, {
          src: img.src,
          w: p.width * scale,
          h: p.height * scale,
        });
      }
    });
    table({
      head: [headers],
      body,
      rowPageBreak: "avoid",
      styles: internal ? { cellPadding: 2.5 } : undefined,
      columnStyles: { 0: { cellWidth: headers.length === 2 ? 140 : "auto" } },
      didParseCell(data) {
        if (data.column.index > 0) data.cell.styles.halign = "right";
        if (data.column.index === headers.length - 1) {
          data.cell.styles.minCellWidth = 26;
          data.cell.styles.fontStyle = "bold";
        }
        if (internal && data.section === "body") {
          const classes = sourceRows[data.row.index].classList;
          if (classes.contains("quote-doc-aluminum-subtotal")) {
            data.cell.styles.fillColor = rule;
            data.cell.styles.fontStyle = "bold";
          }
          if (
            data.column.index === 0 &&
            !pictures.get(data.row.raw)?.scene &&
            classes.contains("quote-doc-linked-glass")
          )
            data.cell.styles.cellPadding = {
              top: 2.5,
              bottom: 2.5,
              left: 7,
              right: 2.5,
            };
        }
        if (
          data.section === "body" &&
          data.column.index === 0 &&
          pictures.has(data.row.raw)
        ) {
          const img = pictures.get(data.row.raw);
          if (img.scene) return;
          data.cell.styles.cellPadding = {
            top: img.h + 6,
            bottom: 3,
            left: 3,
            right: 3,
          };
        }
      },
      didDrawCell(data) {
        if (
          data.section === "body" &&
          data.column.index === 0 &&
          pictures.has(data.row.raw)
        ) {
          const img = pictures.get(data.row.raw);
          // AutoTable reuses the same raw row when a long concept spans pages.
          pictures.delete(data.row.raw);
          if (img.scene) {
            VSQuoteVector.drawPdf(doc, img.scene, {
              x: data.cell.x + (data.cell.width - img.w) / 2,
              y: data.cell.y + 3,
              w: Math.min(data.cell.width - 6, img.w),
              h: img.h,
            });
            return;
          }
          doc.addImage(
            img.src,
            "JPEG",
            data.cell.x + 3,
            data.cell.y + 3,
            img.w,
            img.h,
          );
        }
      },
    });
    host.querySelectorAll(".quote-doc-notes").forEach((section) => {
      paragraph(textOf(section.querySelector("h2")), true);
      paragraph(textOf(section.querySelector("p")));
    });
    for (const internalCost of [...host.children].filter(
      (el) => el.tagName === "P",
    ))
      paragraph(textOf(internalCost));
    const breakdown = host.querySelector(".quote-internal-breakdown");
    if (breakdown) {
      table({
        head: [
          [{ content: textOf(breakdown.querySelector("h4")), colSpan: 2 }],
        ],
        body: [...breakdown.querySelectorAll(".quote-summary-rows > div")].map(
          (row) => [
            textOf(row.querySelector("dt")),
            textOf(row.querySelector("dd")),
          ],
        ),
        columnStyles: {
          0: { cellWidth: 122 },
          1: { cellWidth: 60, halign: "right" },
        },
        styles: {
          fontSize: 9,
          cellPadding: { top: 0.8, bottom: 0.8, left: 3, right: 3 },
        },
        pageBreak: "avoid",
      });
    }
    const profit = host.querySelector(".quote-profit-summary");
    if (profit) {
      const tone = {
        gain: paleGreen,
        loss: [253, 232, 232],
        warning: [255, 246, 221],
        pending: [241, 245, 249],
      }[profit.dataset.profitTone];
      const subtitle = [".quote-profit-basis", ".quote-profit-warning"]
        .map((selector) =>
          textOf(profit.querySelector(selector)).replace("−", "-"),
        )
        .filter(Boolean)
        .join("\n");
      table({
        theme: "plain",
        body: [
          [
            textOf(profit.querySelector(".quote-profit-value > span")),
            textOf(profit.querySelector(".quote-profit-value strong")),
          ],
          ...(subtitle
            ? [
                [
                  {
                    content: subtitle,
                    colSpan: 2,
                    styles: { fontSize: 9, fontStyle: "normal" },
                  },
                ],
              ]
            : []),
        ],
        bodyStyles: { fillColor: tone, fontStyle: "bold", fontSize: 13 },
        styles: { cellPadding: { top: 1.4, bottom: 1.4, left: 3, right: 3 } },
        columnStyles: {
          0: { cellWidth: 105 },
          1: { cellWidth: 77, halign: "right" },
        },
        pageBreak: "avoid",
      });
    }
    const summary = [...host.querySelectorAll(".quote-doc-summary span")];
    paragraph(summary.map(textOf).join("   ·   "));
    const totals = host.querySelector(".quote-doc-totals");
    table({
      head: [[...totals.querySelectorAll("thead th")].map(textOf)],
      body: [[...totals.querySelectorAll("tbody td")].map(textOf)],
      pageBreak: "avoid",
      styles: {
        fontSize: 10,
        cellPadding: 4,
        fontStyle: "bold",
        halign: "right",
      },
      columnStyles: {
        0: { cellWidth: 53 },
        1: { cellWidth: 53 },
        2: { cellWidth: 76 },
      },
      headStyles: { fillColor: paleGreen, textColor: darkGreen },
      bodyStyles: { fillColor: paleGreen, fontSize: 13 },
      alternateRowStyles: { fillColor: paleGreen },
      didParseCell({ cell, column, section }) {
        if (column.index !== 2) return;
        cell.styles.fillColor = section === "head" ? darkGreen : paleGreen;
        cell.styles.textColor = section === "head" ? 255 : darkGreen;
        if (section === "body") cell.styles.fontSize = 19;
      },
    });
    paragraph(textOf(host.querySelector(".quote-doc-footer > p")));
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...muted);
      doc.setDrawColor(...rule);
      doc.setLineWidth(0.25);
      doc.line(margin, 283, 196, 283);
      doc.text("VIDRES SOSA", margin, 289);
      doc.text(`Página ${i} / ${pages}`, 196, 289, { align: "right" });
    }
    return { blob: doc.output("blob"), pages };
  }
  function show(host, filename) {
    const { blob, pages } = build(host);
    const file = new File([blob], filename, { type: "application/pdf" });
    let panel = document.querySelector("#quote-pdf-result");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "quote-pdf-result";
      panel.className = "quote-pdf-result";
      document
        .querySelector(".quote-editor, .quick-quote-editor")
        .appendChild(panel);
    }
    const message = `${host.querySelector(".quote-doc-internal") ? "PDF interno preparado · No entregar al cliente" : "PDF preparado"} · ${pages} ${pages === 1 ? "página" : "páginas"}. Pulsa Compartir PDF para enviarlo como archivo adjunto o Guardar PDF para descargarlo en tu dispositivo.`;
    VSShowPDFActions(panel, file, message);
    panel.scrollIntoView({ block: "nearest" });
    window.dispatchEvent(
      new CustomEvent("vidres-pdf-ready", {
        detail: { blob, filename, pages },
      }),
    );
  }
  function invalidate() {
    document.querySelector("#quote-pdf-result")?.remove();
  }
  for (const name of ["input", "change"])
    document.addEventListener(name, (e) => {
      if (e.target.closest(".quote-editor, .quick-quote-editor")) invalidate();
    });
  window.addEventListener("vidres-data-restored", invalidate);
  function create(host, filename) {
    return new File([build(host).blob], filename, { type: "application/pdf" });
  }
  window.VSQuotePDF = { show, create, invalidate };
})();
