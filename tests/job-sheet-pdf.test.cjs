const { test } = require("node:test");
const assert = require("node:assert/strict");
global.jspdf = require("../vendor/jspdf.umd.min.js");
const { build } = require("../job-sheet-pdf.js");

test("La hoja normal es A4 de una página, con contacto y sin costes internos", () => {
  const job = {
    id: "VS-123",
    cliente: "Ana",
    descripcion: "Cambiar vidrio",
    operativa: { venta: 987654 },
    notas: "Llamar antes",
  };
  const before = JSON.stringify(job);
  const doc = build(job, { telefono: "600123456" });
  assert.equal(doc.getNumberOfPages(), 1);
  assert.ok(Math.abs(doc.internal.pageSize.getWidth() - 210) < 0.01);
  assert.ok(Math.abs(doc.internal.pageSize.getHeight() - 297) < 0.01);
  const commands = doc.internal.pages.flat().join("\n");
  for (const value of ["VS-123", "600123456", "Ana", "Llamar antes"])
    assert.ok(commands.includes(value));
  assert.ok(!commands.includes("987654"));
  assert.equal(JSON.stringify(job), before);
  assert.ok(doc.output("arraybuffer").byteLength > 1000);
});

test("la hoja de visita identifica la ubicación cuando está informada", () => {
  const commands = (job) => build(job).internal.pages.flat().join("\n");
  const job = { id: "VS-REF", cliente: "Rentalmar" };
  const sheet = commands({ ...job, referencia: " Hotel Mar · Hab. 204 " });
  assert.match(sheet, /Referencia \/ Ubicación/);
  assert.match(sheet, /Hotel Mar · Hab\. 204/);
  for (const referencia of [undefined, "  "])
    assert.doesNotMatch(
      commands({ ...job, referencia }),
      /Referencia \/ Ubicación/,
    );
});
test("Los textos largos continúan sin perder el final y reservan cuadrícula", () => {
  const doc = build({
    id: "VS-LARGO",
    descripcion: "Medidas de la ventana. ".repeat(1800) + "FIN_TRABAJO",
    notas: "Nota\n".repeat(100) + "FIN_NOTAS",
  });
  assert.ok(doc.getNumberOfPages() > 2);
  const pages = doc.internal.pages.slice(1);
  const commands = pages.flat().join("\n");
  assert.ok(commands.includes("FIN_TRABAJO"));
  assert.ok(commands.includes("FIN_NOTAS"));
  assert.ok(pages.every((page) => page.join("\n").includes("VS-LARGO")));
  const last = pages.at(-1).join("\n");
  assert.ok(last.includes("MEDIDAS, CROQUIS Y ANOTACIONES"));
  assert.ok((last.match(/ l\n/g) || []).length >= 60);
});

test("Se pueden imprimir expedientes sin datos opcionales", () => {
  assert.equal(build({ id: "VACIO" }).getNumberOfPages(), 1);
});

test("El logo VS se imprime bajo la cuadrícula con opacidad suave", () => {
  const doc = build({ id: "VS-LOGO" });
  const commands = doc.internal.pages[1].join("\n");
  const image = commands.indexOf("/GS1 gs");
  assert.ok(image > 0);
  assert.ok(commands.slice(image).includes(" c"));
  assert.ok((commands.slice(image).match(/ l\n/g) || []).length >= 60);
  const pdf = doc.output();
  assert.ok(pdf.includes("/ca 0.06"));
  assert.ok(!pdf.includes("/Subtype /Image"));
  assert.ok(!commands.includes("Cuadr"));
});

test("Las medidas y notas guardadas aparecen dentro de la cuadrícula", () => {
  const pieces = [
    {
      ancho: 120,
      alto: 80,
      cantidad: 2,
      tipo: "Templado",
      espesor: 6,
      observaciones: "Canto pulido",
      croquis: { notes: "NOTA_DEL_BLOC" },
    },
  ];
  const before = JSON.stringify(pieces);
  const doc = build({ id: "MEDIDO" }, {}, {}, pieces);
  const commands = doc.internal.pages.flat().join("\n");
  for (const value of [
    "Pieza 1",
    "120 cm",
    "80 cm",
    "Cantidad: 2",
    "Templado",
    "6 mm",
    "Canto pulido",
    "NOTA_DEL_BLOC",
  ])
    assert.ok(commands.includes(value), value);
  assert.equal(JSON.stringify(pieces), before);
});

test("Los trazos y las cotas se imprimen como imagen y las notas largas continúan", () => {
  const seen = [];
  global.window = {
    vidresSketch: {
      preview(sketch) {
        seen.push(sketch);
        return (
          "data:image/png;base64," +
          require("node:fs")
            .readFileSync(
              require("node:path").join(__dirname, "../icons/icon-192.png"),
            )
            .toString("base64")
        );
      },
    },
  };
  try {
    for (const count of [1, 2]) {
      const compact = build(
        {
          id: "COMPACTO",
          cliente: "Cliente",
          telefono: "600123456",
          direccion: "Calle Mayor 12",
          descripcion: "Cambiar vidrio. ".repeat(30),
          notas: "Llamar antes",
        },
        {},
        {},
        Array.from({ length: count }, () => ({
          ancho: 120,
          alto: 80,
          cantidad: 1,
          croquis: {
            strokes: [
              {
                points: [
                  [1, 1],
                  [2, 2],
                ],
              },
            ],
            notes: "Nota del dibujo",
          },
        })),
      );
      assert.equal(
        compact.getNumberOfPages(),
        1,
        `${count} croquis en la primera hoja`,
      );
      assert.ok(compact.internal.pages[1].join("\n").includes("/I0 Do"));
    }
    seen.length = 0;
    const sketches = [
      {
        strokes: [
          {
            points: [
              [1, 1],
              [2, 2],
            ],
          },
        ],
      },
      {
        dims: [{ valor: "125" }],
        notes: "Nota extensa ".repeat(2200) + "FIN_BLOC",
      },
    ];
    const doc = build(
      { id: "DIBUJADO" },
      {},
      {},
      sketches.map((croquis) => ({ croquis })),
    );
    assert.deepEqual(seen, sketches);
    assert.ok(doc.output().includes("/Subtype /Image"));
    assert.ok(doc.getNumberOfPages() > 2);
    const pages = doc.internal.pages.slice(1);
    assert.ok(pages.at(-1).join("\n").includes("FIN_BLOC"));
    assert.ok(
      pages.every((p) =>
        p.join("\n").includes("MEDIDAS, CROQUIS Y ANOTACIONES"),
      ),
    );
  } finally {
    delete global.window;
  }
});

function pngPhoto(width, height, note = "") {
  const { crc32, deflateSync } = require("node:zlib");
  function chunk(name, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const content = Buffer.concat([Buffer.from(name), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(content));
    return Buffer.concat([length, content, crc]);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  const pixels = Buffer.alloc(height * (1 + width * 3), 140);
  for (let y = 0; y < height; y++) pixels[y * (1 + width * 3)] = 0;
  const bytes = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return {
    dataUrl: "data:image/png;base64," + bytes.toString("base64"),
    format: "PNG",
    width,
    height,
    nota: note,
  };
}
function imagePlacement(doc, page) {
  const toMm = (pt) => Number(pt) / doc.internal.scaleFactor;
  return Array.from(
    doc.internal.pages[page]
      .join("\n")
      .matchAll(/^([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm\n\/I\d+ Do/gm),
    ([, width, height, x, fromBottom]) => ({
      width: toMm(width),
      height: toMm(height),
      x: toMm(x),
      bottom: doc.internal.pageSize.getHeight() - toMm(fromBottom),
    }),
  );
}

test("Omitir fotos conserva la cuadrícula, el texto y las páginas de cuatro argumentos", () => {
  const job = { id: "SHEET-OLD", descripcion: "Ajustar ventana" };
  const measures = [
    { ancho: 85, alto: 180, croquis: { notes: "Nota existente" } },
  ];
  assert.deepEqual(
    build(job, {}, {}, measures, { measurePhotos: [] }).internal.pages,
    build(job, {}, {}, measures).internal.pages,
  );
});

test("Las fotos de medidas mantienen proporción y orden, dentro de la cuadrícula tras las piezas", () => {
  const landscape = pngPhoto(80, 40, "NOTA_PRIVADA_FOTO");
  const portrait = pngPhoto(40, 80);
  const croquis = { dims: [{ valor: "85" }], notes: "NOTA_DEL_CROQUIS" };
  global.window = { vidresSketch: { preview: () => pngPhoto(90, 30).dataUrl } };
  try {
    const photos = [landscape, portrait];
    const before = JSON.stringify(photos);
    const doc = build({ id: "DOS-FOTOS" }, {}, {}, [{ ancho: 85, croquis }], {
      measurePhotos: photos,
    });
    const first = doc.internal.pages[1].join("\n");
    const second = doc.internal.pages[2].join("\n");
    assert.equal(doc.getNumberOfPages(), 2);
    assert.ok(first.indexOf("NOTA_DEL_CROQUIS") < first.indexOf("/I0 Do"));
    assert.ok(
      first.indexOf("/I0 Do") < first.indexOf("Foto de medidas 1 de 2"),
    );
    assert.ok(
      first.indexOf("Foto de medidas 1 de 2") < first.indexOf("/I1 Do"),
    );
    assert.match(second, /MEDIDAS, CROQUIS Y ANOTACIONES/);
    assert.match(second, /Foto de medidas 2 de 2/);
    assert.match(first, /Hoja de visita .* 1 \/ 2/);
    assert.match(second, /Hoja de visita .* 2 \/ 2/);
    assert.doesNotMatch(first + second, /NOTA_PRIVADA_FOTO/);
    const bounds = [
      imagePlacement(doc, 1).at(-1),
      imagePlacement(doc, 2).at(-1),
    ];
    for (const [index, box] of bounds.entries()) {
      assert.ok(
        Math.abs(
          box.width / box.height - photos[index].width / photos[index].height,
        ) < 0.001,
      );
      assert.ok(box.width <= 170.01);
      assert.ok(box.height >= 60 && box.bottom <= 276);
      assert.ok(box.x >= 20 && box.x + box.width <= 190.01);
      assert.ok(Math.abs(box.x + box.width / 2 - 105) < 0.01);
    }
    assert.equal(JSON.stringify(photos), before);
    assert.ok(doc.output().includes("/Subtype /Image"));
  } finally {
    delete global.window;
  }
});

test("La foto apaisada aprovecha menos de 60 mm cuando cabe completa", () => {
  const job = { id: "PANORAMA" };
  const measures = [{ observaciones: "renglón\n".repeat(26) }];
  const wide = build(job, {}, {}, measures, {
    measurePhotos: [pngPhoto(100, 15)],
  });
  assert.equal(wide.getNumberOfPages(), 1);
  assert.ok(Math.abs(imagePlacement(wide, 1)[0].height - 25.5) < 0.01);
  const tall = build(job, {}, {}, measures, {
    measurePhotos: [pngPhoto(20, 40)],
  });
  assert.equal(tall.getNumberOfPages(), 2);
  assert.equal(imagePlacement(tall, 1).length, 0);
  assert.equal(imagePlacement(tall, 2).length, 1);
});

test("Una foto corrupta, con formato incorrecto o dimensiones falsas se rechaza", () => {
  const photo = pngPhoto(20, 40);
  for (const image of [
    { ...photo, dataUrl: "data:image/png;base64,ABCD" },
    { ...photo, format: "SVG" },
    { ...photo, width: 21 },
    { ...photo, height: Infinity },
  ])
    assert.throws(
      () => build({ id: "ERR" }, {}, {}, [], { measurePhotos: [image] }),
      /Foto de medidas 1 de 1: imagen no válida/,
    );
});

test("photoSize ajusta el tamaño manteniendo proporción y deja más espacio en pequeño y mediano", () => {
  const photo = pngPhoto(40, 30);
  const small = build({ id: "SZ-S" }, {}, {}, [], {
    measurePhotos: [photo],
    photoSize: "small",
  });
  const medium = build({ id: "SZ-M" }, {}, {}, [], {
    measurePhotos: [photo],
    photoSize: "medium",
  });
  const large = build({ id: "SZ-L" }, {}, {}, [], {
    measurePhotos: [photo],
    photoSize: "large",
  });
  const sBox = imagePlacement(small, 1)[0];
  const mBox = imagePlacement(medium, 1)[0];
  const lBox = imagePlacement(large, 1)[0];
  assert.ok(sBox.width <= 95.01 && sBox.height <= 55.01);
  assert.ok(mBox.width <= 135.01 && mBox.height <= 85.01);
  assert.ok(lBox.width <= 170.01);
  assert.ok(sBox.bottom < mBox.bottom && mBox.bottom < lBox.bottom);
  assert.ok(
    Math.abs(sBox.width / sBox.height - 40 / 30) < 0.001 &&
      Math.abs(mBox.width / mBox.height - 40 / 30) < 0.001,
  );
  assert.throws(
    () =>
      build({ id: "SZ-ERR" }, {}, {}, [], {
        measurePhotos: [photo],
        photoSize: "huge",
      }),
    /Tamaño de foto no válido/,
  );
});

test("scanMeasureInk elimina fondo/sombra y conserva el trazo de tinta con alfa alto", () => {
  const vm = require("node:vm");
  const fs = require("node:fs");
  const win = {};
  const ctx = vm.createContext({
    window: win,
    VSAuth: { json: async () => ({ files: [], revision: 0 }) },
    VSStorage: { revision: () => 0 },
    VSUtils: require("../utils.js"),
    crypto: globalThis.crypto,
  });
  vm.runInContext(fs.readFileSync(require.resolve("../files.js"), "utf8"), ctx);
  const w = 64,
    h = 64;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const bg = 210 + Math.round((x / w) * 25);
      rgba[i] = bg;
      rgba[i + 1] = bg;
      rgba[i + 2] = bg;
      rgba[i + 3] = 255;
    }
  }
  for (let x = 28; x <= 34; x++) {
    for (let y = 28; y <= 34; y++) {
      const i = (y * w + x) * 4;
      rgba[i] = 20;
      rgba[i + 1] = 30;
      rgba[i + 2] = 120;
      rgba[i + 3] = 255;
    }
  }
  win.VSFiles.scanMeasureInk(rgba, w, h);
  assert.equal(rgba[(5 * w + 5) * 4 + 3], 0);
  assert.ok(rgba[(31 * w + 31) * 4 + 3] > 200);
});

test("cleanNotes pinta las notas transcritas revisadas dentro de la cuadrícula y pagina si son largas", () => {
  const shortDoc = build({ id: "CN-1" }, {}, {}, [], {
    cleanNotes: "Ventana cocina: 120 x 85 cm laminar 4+4",
  });
  assert.equal(shortDoc.getNumberOfPages(), 1);
  const text1 = shortDoc.internal.pages[1].join("\n");
  assert.match(text1, /Notas transcritas/);
  assert.match(text1, /Ventana cocina: 120 x 85 cm laminar 4\+4/);

  const longDoc = build({ id: "CN-2" }, {}, {}, [], {
    cleanNotes: Array.from(
      { length: 65 },
      (_, i) => `Línea de nota ${i + 1}: 100 x 80 cm`,
    ).join("\n"),
  });
  assert.ok(longDoc.getNumberOfPages() >= 2);
});

const VSMeasureVector = require("../measure-vector.js");

function makeSynthImage(w, h, paintFn) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const bg = Math.round(130 + (x / w) * 105);
      rgba[i] = bg;
      rgba[i + 1] = bg;
      rgba[i + 2] = bg;
      rgba[i + 3] = 255;
      paintFn?.(rgba, x, y, i, w, h);
    }
  }
  return rgba;
}

test("VSMeasureVector extrae contornos y huecos sobre degradado e ignora motas", () => {
  const w = 120;
  const h = 100;
  const rgba = makeSynthImage(w, h, (buf, x, y, i) => {
    // Mota aislada de 1 px
    if (x === 10 && y === 10) {
      buf[i] = buf[i + 1] = buf[i + 2] = 20;
    }
    // Rectángulo hueco (marco) de 4 px de grosor
    const inOuter = x >= 30 && x <= 80 && y >= 25 && y <= 75;
    const inInner = x >= 35 && x <= 75 && y >= 30 && y <= 70;
    if (inOuter && !inInner) {
      buf[i] = 25;
      buf[i + 1] = 35;
      buf[i + 2] = 110;
    }
  });
  const drawing = VSMeasureVector.vectorizeRgba(rgba, w, h, {
    sensitivity: 50,
  });
  assert.equal(drawing.kind, "contours");
  assert.ok(
    drawing.paths.length >= 2,
    "Debe extraer contorno exterior y hueco interior",
  );
  assert.ok(drawing.bounds.minX >= 25 && drawing.bounds.maxX <= 85);
});

test("VSMeasureVector detecta lápiz flojo al subir la sensibilidad", () => {
  const w = 100;
  const h = 80;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let val = 210;
      if (x >= 25 && x <= 75 && y >= 36 && y <= 40) val = 190; // trazo tenue sobre fondo 210
      rgba[i] = rgba[i + 1] = rgba[i + 2] = val;
      rgba[i + 3] = 255;
    }
  }
  const field = VSMeasureVector.buildInkField(rgba, w, h);
  const low = VSMeasureVector.vectorizeField(field, { sensitivity: 20 });
  const high = VSMeasureVector.vectorizeField(field, { sensitivity: 80 });
  assert.equal(low.paths.length, 0);
  assert.ok(high.paths.length >= 1);
});

test("VSMeasureVector respeta techo de vértices y descarta mancha sólida de borde", () => {
  const w = 120;
  const h = 100;
  const ink = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      // Mancha sólida tocando el borde izquierdo (> 8% del área)
      if (x <= 30 && y <= 50) ink[y * w + x] = 200;
      // Marco hueco interior en x >= 60
      const inOuter = x >= 60 && x <= 100 && y >= 30 && y <= 70;
      const inInner = x >= 65 && x <= 95 && y >= 35 && y <= 65;
      if (inOuter && !inInner) ink[y * w + x] = 200;
    }
  }
  const drawing = VSMeasureVector.vectorizeField(
    { width: w, height: h, ink },
    { sensitivity: 50, maxVertices: 200 },
  );
  assert.ok(drawing.vertexCount <= 200);
  assert.ok(drawing.paths.length >= 1);
  // El marco interior (x >= 60) debe sobrevivir tras descartar la mancha del borde (x <= 30)
  assert.ok(drawing.bounds.minX >= 50);
});

test("VSJobSheetPDF.build dibuja vectorDrawings con f* sin /Subtype /Image, respeta photoSize y pagina", () => {
  const makeDrawing = (w, h) => ({
    kind: "contours",
    width: w,
    height: h,
    bounds: { minX: 10, minY: 10, maxX: w - 10, maxY: h - 10 },
    paths: [
      [
        [10, 10],
        [w - 10, 10],
        [w - 10, h - 10],
        [10, h - 10],
      ],
    ],
  });
  const docSmall = build({ id: "VEC-S" }, {}, {}, [], {
    vectorDrawings: [makeDrawing(400, 300)],
    photoSize: "small",
  });
  const docLarge = build({ id: "VEC-L" }, {}, {}, [], {
    vectorDrawings: [makeDrawing(400, 300)],
    photoSize: "large",
  });
  const pdfSmall = docSmall.output();
  const cmdSmall = docSmall.internal.pages[1].join("\n");
  assert.ok(!pdfSmall.includes("/Subtype /Image"));
  assert.ok(cmdSmall.includes("f*"));
  assert.ok(cmdSmall.includes("Dibujo de medidas 1 de 1"));
  assert.ok(docLarge.output("arraybuffer").byteLength < 120000);

  // Varios dibujos grandes deben paginar con continueGrid()
  const multiDoc = build({ id: "VEC-M" }, {}, {}, [], {
    vectorDrawings: [
      makeDrawing(400, 350),
      makeDrawing(400, 350),
      makeDrawing(400, 350),
    ],
    photoSize: "large",
  });
  assert.ok(multiDoc.getNumberOfPages() >= 2);
});

test("gridMode empty omite piezas guardadas, notas y dibujos dejando cuadrícula limpia", () => {
  const doc = build(
    { id: "EMPTY-1" },
    {},
    {},
    [
      {
        ancho: 100,
        alto: 80,
        cantidad: 1,
        tipo: "Templado",
        croquis: { notes: "CROQUIS_OCULTO" },
      },
    ],
    {
      gridMode: "empty",
      cleanNotes: "NOTA_OCULTA",
    },
  );
  const commands = doc.internal.pages.flat().join("\n");
  const pdf = doc.output();
  assert.ok(!commands.includes("Pieza 1"));
  assert.ok(!commands.includes("CROQUIS_OCULTO"));
  assert.ok(!commands.includes("NOTA_OCULTA"));
  assert.ok(!pdf.includes("/Subtype /Image"));
  assert.ok(commands.includes("MEDIDAS, CROQUIS Y ANOTACIONES"));
});

test("VSJobSheetPDF.build valida vectorDrawings y gridMode de forma defensiva", () => {
  assert.throws(
    () => build({ id: "ERR-1" }, {}, {}, [], { gridMode: "otro" }),
    /Modo de cuadrícula no válido/,
  );
  assert.throws(
    () =>
      build({ id: "ERR-2" }, {}, {}, [], {
        vectorDrawings: [
          { kind: "contours", width: 100, height: 100, paths: [] },
        ],
      }),
    /dibujo vectorial no válido/,
  );
});
