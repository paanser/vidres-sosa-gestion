const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const C = require("../calculations.js");

const ids = Array.from(
  { length: 5 },
  (_, i) => `00000000-0000-4000-8000-00000000000${i}`,
);
const aluminum = (index, amount) => ({
  id: ids[index],
  kind: "aluminum",
  description: `Aluminio ${index}`,
  amount,
});
const glass = {
  id: ids[2],
  glass: "Float 6",
  w: 60,
  h: 60,
  qty: 2,
  price: 100,
  thickness: 6,
  extraMode: "separate",
  extraDescription: "Transporte visible",
  extraAmount: 12.34,
};
const labor = (amount, ...distributionTargetIds) => ({
  kind: "concept",
  description: "Montaje",
  amount,
  distributionMode: "allocate",
  distributionTargetIds,
});
const quote = (lines) => ({
  id: "LABOR",
  client: "Cliente ficticio",
  lines,
  pricing: { vat: 21, energyMode: "m2", energy: 7, energySeparate: true },
});
const project = (lines) => {
  const q = quote(lines);
  return C.customerQuoteLines(q, C.quoteDetails(q));
};

test("horas decimales y tarifa se multiplican exactamente y se redondean una vez", () => {
  assert.equal(C.laborAmount("1,25", "0.02"), 0.03);
  assert.equal(C.laborAmount("2.50", "30,40"), 76);
  assert.equal(C.laborAmount(0, 1000000), 0);
  assert.equal(C.laborAmount(1000000, 1000000), 1e12);
  for (const invalid of [
    "",
    null,
    NaN,
    -2,
    "0.001",
    "1.2.3",
    "1000000.01",
    "1e2",
  ])
    assert.equal(C.laborAmount(invalid, 30), null);
});

test("las cuotas son independientes, deterministas y cuadran al céntimo tras reordenar", () => {
  const lines = [
    aluminum(0, 10),
    aluminum(1, 10),
    aluminum(2, 10),
    aluminum(3, 0),
    labor(0.02, ids[2], ids[1], ids[0], ids[3]),
    labor(0.01, ids[1], ids[0]),
    labor(0, ids[1]),
  ];
  const projection = project(lines);
  assert.equal(projection.errors.size, 0);
  assert.deepEqual(
    [...projection.allocations.get(4)],
    [
      [0, 1],
      [1, 1],
      [2, 0],
      [3, 0],
    ],
  );
  assert.deepEqual(
    [...projection.allocations.get(5)],
    [
      [0, 1],
      [1, 0],
    ],
  );
  assert.equal(projection.allocations.get(6).get(1), 0);
  assert.deepEqual(
    lines.slice(0, 4).map((_, i) => projection.sale(i)),
    [10.02, 10.01, 10, 0],
  );
  const reordered = [lines[2], lines[1], ...lines.slice(3), lines[0]];
  const again = project(reordered);
  assert.deepEqual(
    reordered.slice(0, 3).map((_, i) => again.sale(i)),
    [10, 10.01, 0],
  );
  assert.equal(again.sale(6), 10.02);
  const copied = structuredClone(lines);
  C.remapQuoteLineIds(copied, randomUUID);
  assert.notEqual(copied[0].id, lines[0].id);
  assert.deepEqual(copied[5].distributionTargetIds, [
    copied[1].id,
    copied[0].id,
  ]);
  assert.equal(project(copied).errors.size, 0);
});

test("FacturaDirecta usa el precio base mostrado en cada partida y conserva base, IVA, unidades y textos", async () => {
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const lines = [
    aluminum(0, 130),
    { ...glass, id: ids[4], parentAluminumId: ids[0] },
    glass,
    {
      kind: "material",
      description: "Herrajes",
      amount: 25,
      extraMode: "included",
    },
    { tariff: "mapfre-2026-A2T", w: 60, h: 60, qty: 1 },
    {
      ...labor(72.31, ids[0], ids[2]),
      laborInputMode: "hours",
      laborHours: "1,00",
      laborHourlyRate: 72.31,
    },
  ];
  const q = quote(lines);
  q.pricing.priceMode = "fixed";
  q.pricing.fixedPrice = 120;
  const separate = structuredClone(q);
  delete separate.lines[5].distributionMode;
  delete separate.lines[5].distributionTargetIds;
  const original = C.quoteDetails(separate);
  assert.deepEqual(C.quoteDetails(q), original);
  const distribution = C.customerQuoteLines(q, original);
  assert.equal(distribution.errors.size, 0);
  const weights = [
    original.lines[0].sale +
      original.lines[1].sale +
      original.lines[1].includedMaterialSale,
    original.lines[2].glassSale,
  ];
  assert.equal(
    distribution.allocations.get(5).get(0),
    Math.round((7231 * weights[0]) / (weights[0] + weights[1])),
  );
  assert.equal(
    [...distribution.allocations.get(5).values()].reduce((a, b) => a + b),
    7231,
  );
  const invoice = quoteInvoice(q);
  const before = quoteInvoice(separate);
  assert.deepEqual(invoice.totals, before.totals);
  assert.deepEqual(
    invoice.lines.map((l) => l.description),
    before.lines
      .filter((l) => l.description !== "Montaje")
      .map((l) => l.description),
  );
  assert.deepEqual(
    invoice.lines.slice(2),
    before.lines.slice(2).filter((line) => line.description !== "Montaje"),
  );
  assert.equal(invoice.lines[0].unitPrice, distribution.sale(0).toFixed(2));
  assert.equal(invoice.lines[1].unitPrice, distribution.sale(2).toFixed(2));
  assert.equal(
    invoice.lines.reduce(
      (sum, line) =>
        sum + Math.round(Number(line.unitPrice) * line.quantity * 100),
      0,
    ),
    Math.round(Number(invoice.totals.base) * 100),
  );
});

test("Worker y emisión rechazan manos de obra incompletas, manipuladas o dirigidas a partidas incompatibles", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const primary = aluminum(0, 25);
  const independent = { ...glass, id: ids[1] };
  const linked = { ...glass, parentAluminumId: ids[0] };
  const mapfre = {
    id: ids[3],
    tariff: "mapfre-2026-A2T",
    w: 60,
    h: 60,
    qty: 1,
  };
  const save = (q) => checked({ [KEYS.presupuestos]: [q] });
  const valid = quote([primary, independent, labor(10, ids[0])]);
  assert.doesNotThrow(() => save(valid));
  assert.doesNotThrow(() =>
    save(quote([{ kind: "concept", description: "Antes", amount: 12 }])),
  );
  assert.doesNotThrow(() =>
    save(
      quote([
        {
          kind: "concept",
          description: "Sin coste",
          amount: 0,
          laborInputMode: "hours",
          laborHours: 0,
          laborHourlyRate: 20,
        },
      ]),
    ),
  );
  for (const lines of [
    [primary, labor(0)],
    [aluminum(0, 0), labor(10, ids[0])],
    [primary, labor(10, ids[0], ids[0])],
    [primary, labor(10, ids[4])],
    [primary, linked, labor(10, ids[2])],
    [primary, mapfre, labor(10, ids[3])],
    [{ ...independent, id: "manual" }, labor(10, "manual")],
    [primary, { ...independent, id: ids[0] }, labor(10, ids[0])],
    [
      primary,
      {
        ...labor(10, ids[0]),
        laborInputMode: "hours",
        laborHours: "1,02",
        laborHourlyRate: 10,
      },
    ],
    [primary, { ...labor(10, ids[0]), distributionMode: "separate" }],
    [{ ...primary, distributionMode: "allocate" }],
  ]) {
    const invalid = quote(lines);
    assert.throws(() => save(invalid));
    assert.throws(() => quoteInvoice(invalid));
  }
});
