"use strict";
(() => {
  // Misma silueta de Vidres Sosa que utiliza el bloc de croquis.
  const logoPath = [
    { op: "m", c: [155.0, 0.0] },
    { op: "l", c: [171.0, 32.0] },
    { op: "l", c: [87.0, 233.0] },
    { op: "c", c: [80.0, 184.0, 56.0, 148.0, 0.0, 126.0] },
    { op: "c", c: [35.0, 115.0, 65.0, 128.0, 93.0, 154.0] },
    { op: "h", c: [] },
    { op: "m", c: [199.0, 89.0] },
    { op: "l", c: [299.0, 89.0] },
    { op: "l", c: [273.0, 115.0] },
    { op: "l", c: [191.0, 115.0] },
    { op: "c", c: [178.0, 115.0, 169.0, 120.0, 169.0, 131.0] },
    { op: "c", c: [169.0, 143.0, 180.0, 148.0, 194.0, 148.0] },
    { op: "l", c: [243.0, 148.0] },
    { op: "c", c: [277.0, 148.0, 298.0, 163.0, 298.0, 191.0] },
    { op: "c", c: [298.0, 218.0, 276.0, 233.0, 243.0, 233.0] },
    { op: "l", c: [137.0, 233.0] },
    { op: "l", c: [160.0, 206.0] },
    { op: "l", c: [244.0, 206.0] },
    { op: "c", c: [258.0, 206.0, 266.0, 201.0, 266.0, 191.0] },
    { op: "c", c: [266.0, 181.0, 257.0, 174.0, 243.0, 174.0] },
    { op: "l", c: [193.0, 174.0] },
    { op: "c", c: [159.0, 174.0, 137.0, 160.0, 137.0, 134.0] },
    { op: "c", c: [137.0, 107.0, 160.0, 89.0, 199.0, 89.0] },
    { op: "h", c: [] },
  ];
  // Vector lines stay visible even when printing without background graphics.

  function build(
    job,
    client = {},
    company = {},
    measurements = [],
    options = {},
  ) {
    const {
      measurePhotos = [],
      vectorDrawings = [],
      gridMode = "content",
      photoSize = "large",
      cleanNotes = "",
    } = options;
    if (!["content", "empty"].includes(gridMode))
      throw Error("Modo de cuadrícula no válido.");
    if (!Array.isArray(measurePhotos))
      throw Error("Lista de fotos de medidas no válida.");
    if (!Array.isArray(vectorDrawings))
      throw Error("Lista de dibujos vectoriales no válida.");
    const PHOTO_SIZES = {
      small: { maxWidth: 95, maxHeight: 55, minBreakHeight: 35 },
      medium: { maxWidth: 135, maxHeight: 85, minBreakHeight: 50 },
      large: { maxWidth: 170, maxHeight: Infinity, minBreakHeight: 60 },
    };
    const photoPreset = PHOTO_SIZES[photoSize];
    if (!photoPreset) throw Error("Tamaño de foto no válido.");
    const isEmptyGrid = gridMode === "empty";
    const activeMeasurements = isEmptyGrid ? [] : measurements;
    const activeMeasurePhotos = isEmptyGrid ? [] : measurePhotos;
    const activeVectorDrawings = isEmptyGrid ? [] : vectorDrawings;
    const trimmedNotes = isEmptyGrid
      ? ""
      : String(cleanNotes || "")
          .replace(/\t/g, " ")
          .trim();
    const doc = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
    const left = 15,
      width = 180,
      bottom = 280;
    let y;
    const text = (value) => String(value || "").replace(/\t/g, " ");
    function header(continued = false) {
      doc.setTextColor(30);
      doc.setFont("helvetica", "bold");
      const brand =
        typeof module !== "undefined" && module.exports
          ? require("./brand-logo.js")
          : window.VSBrandLogo;
      brand.draw(doc, left, 12, 85);
      doc.setFontSize(11);
      doc.text("HOJA DE VISITA", left + width, 19, { align: "right" });
      if (continued) {
        doc.setFontSize(9);
        doc.text("Continuación", left + width, 25, { align: "right" });
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      const lines = doc.splitTextToSize("Expediente: " + text(job.id), width);
      doc.text(lines, left, 33);
      y = 36 + lines.length * 4.5;
      doc.setDrawColor(100);
      doc.setLineWidth(0.25);
      doc.line(left, y, left + width, y);
      y += 7;
    }
    function next() {
      doc.addPage();
      header(true);
    }
    function field(label, value) {
      doc.setFontSize(10);
      const lines = doc.splitTextToSize(
        label + ": " + (text(value) || "—"),
        width,
      );
      for (const line of lines) {
        if (y > bottom - 5) next();
        doc.text(line, left, y);
        y += 4.2;
      }
      y += 1;
    }
    doc.setProperties({ title: "Hoja de visita · " + text(job.id) });
    header();
    field("Cliente", job.cliente || client.nombre);
    const reference = text(job.referencia).trim();
    if (reference) field("Referencia / Ubicación", reference);
    field("Teléfono", job.telefono || client.telefono);
    field("Dirección", job.direccion || client.direccion);
    field("Población", job.poblacion || client.poblacion);
    const planned = /^\d{4}-\d{2}-\d{2}$/.test(job.fecha || "")
      ? job.fecha.split("-").reverse().join("/")
      : job.fecha;
    field("Cita prevista", [planned, job.hora].filter(Boolean).join(" · "));
    field("Responsable", job.responsable);
    y += 2;
    field("Trabajo a realizar", job.descripcion);
    if (text(job.notas).trim()) field("Observaciones", job.notas);
    // A filled sheet uses the available first-page space; blank sheets retain room to write.
    if (
      bottom - y <
      (activeMeasurements.length ||
      activeMeasurePhotos.length ||
      activeVectorDrawings.length ||
      trimmedNotes
        ? 75
        : 142)
    )
      next();
    function grid() {
      y += 2;
      doc.text(
        "Fecha visita: ____ / ____ / ______    Operario: __________________________",
        left,
        y,
      );
      y += 8;
      doc.setFont("helvetica", "bold");
      doc.text("MEDIDAS, CROQUIS Y ANOTACIONES", left, y);
      doc.setFont("helvetica", "normal");
      y += 5;
      const height = Math.floor((bottom - y) / 5) * 5;
      const scale = Math.min(100 / 299, (height - 10) / 233);
      const logoX = left + (width - 299 * scale) / 2;
      const logoY = y + (height - 233 * scale) / 2;
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.06 }));
      doc.setFillColor(100);
      doc.path(
        logoPath.map(({ op, c }) => ({
          op,
          c: c.map((v, i) => v * scale + (i % 2 ? logoY : logoX)),
        })),
      );
      doc.fill();
      doc.restoreGraphicsState();
      doc.setDrawColor(190);
      doc.setLineWidth(0.1);
      for (let x = left; x <= left + width; x += 5)
        doc.line(x, y, x, y + height);
      for (let row = 0; row <= height; row += 5)
        doc.line(left, y + row, left + width, y + row);
      doc.setDrawColor(100);
      doc.setLineWidth(0.25);
      doc.rect(left, y, width, height);
      return { top: y, height };
    }
    let area = grid();
    let cursor = area.top + 6;
    function continueGrid() {
      next();
      area = grid();
      cursor = area.top + 6;
    }
    const fontSize = 9;
    const lineHeight = 4;
    doc.setFontSize(fontSize);
    const pieces = activeMeasurements.map((piece, index) => {
      const details = [
        piece.ancho != null && piece.ancho !== ""
          ? `Ancho: ${piece.ancho} cm`
          : "",
        piece.alto != null && piece.alto !== "" ? `Alto: ${piece.alto} cm` : "",
        piece.cantidad ? `Cantidad: ${piece.cantidad}` : "",
        piece.tipo,
        piece.espesor ? `Espesor: ${piece.espesor} mm` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      const sketch = piece.croquis;
      const lines = [
        `Pieza ${index + 1}`,
        details,
        piece.observaciones,
        sketch?.notes,
      ]
        .filter((value) => text(value).trim())
        .map((value) => doc.splitTextToSize(text(value), width - 10));
      const image =
        sketch?.strokes?.length || sketch?.dims?.length
          ? window.vidresSketch.preview(sketch)
          : null;
      const size = image ? doc.getImageProperties(image) : null;
      return {
        lines,
        image,
        imageHeight: size ? ((width - 10) * size.height) / size.width : 0,
      };
    });
    const textHeight = pieces.reduce(
      (sum, p) => sum + p.lines.flat().length * lineHeight + 3,
      0,
    );
    const imagesHeight = pieces.reduce(
      (sum, p) => sum + (p.image ? p.imageHeight + 2 : 0),
      0,
    );
    // Share the remaining space among drawings instead of moving a full-size drawing to page two.
    const imageScale = imagesHeight
      ? Math.min(1, Math.max(0, area.height - 12 - textHeight) / imagesHeight)
      : 1;
    for (const piece of pieces) {
      for (const [index, lines] of piece.lines.entries()) {
        for (const line of lines) {
          if (cursor + 2 > area.top + area.height - 4) continueGrid();
          doc.setFont("helvetica", index === 0 ? "bold" : "normal");
          doc.setFontSize(fontSize);
          doc.setTextColor(30);
          doc.text(line, left + 5, cursor);
          cursor += lineHeight;
        }
      }
      if (piece.image) {
        const height = Math.min(
          area.height - 12,
          Math.max(
            Math.min(30, piece.imageHeight),
            piece.imageHeight * imageScale,
          ),
        );
        const imageWidth = ((width - 10) * height) / piece.imageHeight;
        if (cursor + height > area.top + area.height - 4) continueGrid();
        doc.addImage(
          piece.image,
          "PNG",
          left + (width - imageWidth) / 2,
          cursor,
          imageWidth,
          height,
        );
        cursor += height + 2;
      }
      cursor += 3;
    }

    if (trimmedNotes) {
      if (cursor + 8 > area.top + area.height - 4) continueGrid();
      doc.setFont("helvetica", "bold");
      doc.setFontSize(fontSize);
      doc.setTextColor(30);
      doc.text("Notas transcritas (revisadas)", left + 5, cursor);
      cursor += lineHeight;
      doc.setFont("helvetica", "normal");
      const noteLines = doc.splitTextToSize(trimmedNotes, width - 10);
      for (const line of noteLines) {
        if (cursor + 2 > area.top + area.height - 4) continueGrid();
        doc.setFont("helvetica", "normal");
        doc.setFontSize(fontSize);
        doc.setTextColor(30);
        doc.text(line, left + 5, cursor);
        cursor += lineHeight;
      }
      cursor += 3;
    }

    const vectorApi =
      activeVectorDrawings.length &&
      (typeof module !== "undefined" && module.exports
        ? require("./measure-vector.js")
        : window.VSMeasureVector);
    for (const [index, drawing] of activeVectorDrawings.entries()) {
      const title = `Dibujo de medidas ${index + 1} de ${activeVectorDrawings.length}`;
      if (
        !drawing ||
        drawing.kind !== "contours" ||
        !Number.isSafeInteger(drawing.width) ||
        drawing.width <= 0 ||
        !Number.isSafeInteger(drawing.height) ||
        drawing.height <= 0 ||
        !Array.isArray(drawing.paths) ||
        !drawing.paths.length
      )
        throw Error(title + ": dibujo vectorial no válido.");
      for (const path of drawing.paths) {
        if (
          !Array.isArray(path) ||
          path.length < 3 ||
          path.some(
            (pt) =>
              !Array.isArray(pt) ||
              pt.length < 2 ||
              !Number.isFinite(pt[0]) ||
              !Number.isFinite(pt[1]),
          )
        )
          throw Error(title + ": trazos vectoriales no válidos.");
      }

      const cropTop =
        drawing.bounds &&
        Number.isFinite(drawing.bounds.minY) &&
        Number.isFinite(drawing.bounds.maxY) &&
        drawing.bounds.maxY > drawing.bounds.minY
          ? Math.max(0, Math.min(drawing.bounds.minY, drawing.height - 1))
          : 0;
      const cropBottom =
        drawing.bounds &&
        Number.isFinite(drawing.bounds.minY) &&
        Number.isFinite(drawing.bounds.maxY) &&
        drawing.bounds.maxY > drawing.bounds.minY
          ? Math.max(cropTop + 1, Math.min(drawing.bounds.maxY, drawing.height))
          : drawing.height;
      const cropHeight = cropBottom - cropTop;

      const baseScale = Math.min(
        photoPreset.maxWidth / drawing.width,
        photoPreset.maxHeight / drawing.height,
      );
      const idealHeight = cropHeight * baseScale;
      const gapAfterTitle = 5;
      const available = () =>
        area.top + area.height - 4 - cursor - gapAfterTitle;
      if (available() < Math.min(photoPreset.minBreakHeight, idealHeight))
        continueGrid();
      const drawHeight = Math.min(idealHeight, available());
      const scale = drawHeight / cropHeight;
      const drawWidth = drawing.width * scale;
      const offsetX = left + (width - drawWidth) / 2;
      const offsetY = cursor + gapAfterTitle;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(fontSize);
      doc.setTextColor(30);
      doc.text(title, left + 5, cursor);

      const batches = vectorApi.batchPathsForPdf(drawing.paths, 4000);
      doc.saveGraphicsState();
      doc.setFillColor(24, 32, 30);
      for (const batch of batches) {
        const ops = [];
        for (const path of batch) {
          ops.push({
            op: "m",
            c: [
              offsetX + path[0][0] * scale,
              offsetY + (path[0][1] - cropTop) * scale,
            ],
          });
          for (let i = 1; i < path.length; i++) {
            ops.push({
              op: "l",
              c: [
                offsetX + path[i][0] * scale,
                offsetY + (path[i][1] - cropTop) * scale,
              ],
            });
          }
          ops.push({ op: "h", c: [] });
        }
        doc.path(ops);
        doc.fillEvenOdd();
      }
      doc.restoreGraphicsState();
      cursor += gapAfterTitle + drawHeight + 5;
    }

    for (const [index, photo] of activeMeasurePhotos.entries()) {
      const title = `Foto de medidas ${index + 1} de ${activeMeasurePhotos.length}`;
      try {
        const {
          dataUrl,
          format,
          width: pixelsWide,
          height: pixelsHigh,
        } = photo;
        if (
          !["JPEG", "PNG"].includes(format) ||
          typeof dataUrl !== "string" ||
          !dataUrl.startsWith(
            "data:image/" + format.toLowerCase() + ";base64,",
          ) ||
          ![pixelsWide, pixelsHigh].every(
            (n) => Number.isSafeInteger(n) && n > 0,
          )
        )
          throw Error("Imagen no válida");
        const size = doc.getImageProperties(dataUrl);
        if (
          size.fileType !== format ||
          size.width !== pixelsWide ||
          size.height !== pixelsHigh
        )
          throw Error("Dimensiones o formato no válidos");

        const baseScale = Math.min(
          photoPreset.maxWidth / pixelsWide,
          photoPreset.maxHeight / pixelsHigh,
        );
        const idealHeight = pixelsHigh * baseScale;
        const gapAfterTitle = 5;
        const available = () =>
          area.top + area.height - 4 - cursor - gapAfterTitle;
        if (available() < Math.min(photoPreset.minBreakHeight, idealHeight))
          continueGrid();
        const height = Math.min(idealHeight, available());
        const imageWidth = (height * pixelsWide) / pixelsHigh;

        doc.setFont("helvetica", "bold");
        doc.setFontSize(fontSize);
        doc.setTextColor(30);
        doc.text(title, left + 5, cursor);
        doc.addImage(
          dataUrl,
          format,
          left + (width - imageWidth) / 2,
          cursor + gapAfterTitle,
          imageWidth,
          height,
        );
        cursor += gapAfterTitle + height + 5;
      } catch {
        throw Error(title + ": imagen no válida.");
      }
    }
    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
      doc.setPage(page);
      doc.setFontSize(8);
      doc.setTextColor(90);
      doc.text("Hoja de visita · " + page + " / " + pages, left, 289);
    }
    return doc;
  }
  if (typeof module !== "undefined" && module.exports)
    module.exports = { build };
  else window.VSJobSheetPDF = { build };
})();
