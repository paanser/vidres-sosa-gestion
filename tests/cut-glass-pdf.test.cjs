const assert = require("node:assert/strict");
const test = require("node:test");
const { create, summarize } = require("../cut-glass-pdf.js");
const piece = {
  descripcion: "Laminado",
  ancho: 120.5,
  alto: 80,
  cantidad: 2,
  matricula: " AB-123 ",
};
const job = {
  id: "VS-101",
  cliente: "Obra",
  operativa: { vidriosCortados: [piece] },
};
const content = (doc) => doc.internal.pages.flat().join("\n");
test("Vidrios: mm, superficie y cobertura por línea, sin redondeo de facturación", () => {
  const s = summarize([piece, { ...piece, cantidad: 1, matricula: " " }]);
  assert.equal(s.rows[0].width, 1205);
  assert.equal(s.rows[0].height, 800);
  assert.equal(s.rows[0].unit, 0.964);
  assert.equal(s.rows[0].total, 1.928);
  assert.equal(s.total, 2.892);
  assert.equal(s.units, 3);
  assert.equal(s.marked, 1);
  assert.equal(s.percent, 50);
  assert.equal(
    summarize([...Array(199).fill(piece), { ...piece, matricula: "" }]).percent,
    99.5,
  );
  assert.throws(() => create({}), /al menos una pieza/);
});
test("Vidrios: datos de medición, pedidos y cierre solo cuando proceden", () => {
  const plain = create(job);
  assert.equal(plain.getNumberOfPages(), 1);
  assert.doesNotMatch(
    content(plain),
    /Pedidos a proveedor|Cierre e incidencias|pendientes de registrar/,
  );
  const doc = create(
    {
      ...job,
      operativa: {
        vidriosCortados: [
          { ...piece, matricula: "", origen: { medicionId: "m1" } },
          { ...piece, origen: { quoteId: "P-123" } },
        ],
        pedidos: [
          { proveedor: "Fabrica", piezas: [{ cantidad: 5, recibidas: 2 }] },
        ],
        cierre: { conforme: false, incidencias: "Rotura" },
      },
    },
    {
      measurements: [
        { id: "m1", trabajo: job.id, observaciones: "Canto pulido" },
      ],
    },
  );
  const text = content(doc);
  for (const fragment of [
    "Pedidos a proveedor",
    "Cierre e incidencias",
    "Rotura",
    "5 / 2",
    "Canto pulido",
    "P-123",
    "pendientes de registrar",
  ])
    assert.ok(text.includes(fragment), fragment);
});
test("Vidrios: PDF multipágina con títulos, totales y numeración", () => {
  const doc = create({
    ...job,
    operativa: {
      vidriosCortados: Array.from({ length: 48 }, (_, i) => ({
        ...piece,
        matricula: "M" + i + "X".repeat(55),
      })),
    },
  });
  assert.ok(doc.getNumberOfPages() > 1);
  assert.equal(
    Buffer.from(doc.output("arraybuffer")).subarray(0, 5).toString(),
    "%PDF-",
  );
  assert.equal(content(doc).match(/TOTALES/g).length, 1);
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    const page = doc.internal.pages[i].join("\n");
    assert.ok(page.includes("Dimensiones"));
    assert.ok(page.includes(i + " / " + doc.getNumberOfPages()));
  }
});
