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
    VSAuth: { json: async () => ({ files: [] }) },
    VSUtils: {},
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
