const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const mapfre = require("../mapfre-tariff.js");
const calculations = require("../calculations.js");

const line = (code, fields = {}) => ({
  tariff: "mapfre-2026-" + code,
  qty: 1,
  ...fields,
});
const checksum = (data) => createHash("sha256").update(data).digest("hex");

test("MAPFRE reproduce los códigos, descripciones, unidades y precios cotejados con el PDF", () => {
  assert.equal(
    checksum(readFileSync(path.join(__dirname, "..", mapfre.pdf))),
    "1c8f8de1db2fb8d43f5c8e8db35a43c690b08a135fc121c79bc531a198bed64a",
  );
  assert.equal(mapfre.catalog.length, 213);
  assert.equal(new Set(mapfre.catalog.map((entry) => entry.id)).size, 213);
  assert.equal(
    checksum(JSON.stringify(mapfre.catalog)),
    "7511c9e8c43097090019a9c4de9951369a8b1faf58bd704c5eafc05446ada63e",
  );
  assert.deepEqual(
    mapfre.catalog
      .filter((item) => item.price === null)
      .map((item) => item.code),
    ["X8T", "ZB9"],
  );
  assert.deepEqual(
    mapfre.search("bÍsel r1t").map((item) => item.code),
    ["R1T"],
  );
  assert.equal(mapfre.intervention.price, 19.18);
});

test("MAPFRE factura medidas reales y distingue m², m, ud. y h", () => {
  const lines = [
    line("A2T", { w: 51, h: 43, qty: 2, price: 99 }),
    line("R1T", { w: 51, h: 43, qty: 2 }),
    line("U1T", { qty: 2 }),
    line("ZA8", { qty: "1.5" }),
  ];
  const result = calculations.quoteDetails({
    lines,
    pricing: {
      priceMode: "fixed",
      fixedPrice: 999,
      minimumArea: "1",
      energy: 999,
      margin: 55,
    },
  });
  assert.deepEqual(
    result.lines.map((result) => [
      result.mapfre.entry.unit,
      result.mapfre.quantity,
      result.sale,
    ]),
    [
      ["m²", 0.4386, 17.59],
      ["m", 1.02, 3.68],
      ["ud", 2, 11.4],
      ["h", 1.5, 36.36],
    ],
  );
  assert.equal(result.mapfre.interventionAmount, 19.18);
  assert.equal(result.totals.base, 88.21);
  assert.equal(result.cost, 0);
  assert.equal(result.margin, 0);
  for (const entry of [result, ...result.lines]) {
    assert.equal(entry.materialCost, 0);
    assert.equal(entry.materialMargin, 0);
    assert.equal(entry.additionalAmount, 0);
  }
});

test("YYT cuenta una vez por presupuesto y puede omitirse al facturar la misma intervención", () => {
  const lines = [line("U1T"), line("U1T"), line("Y1T"), line("ZA8")];
  const result = (quote) => calculations.quoteDetails(quote).mapfre;
  assert.equal(result({ lines }).interventionAmount, 19.18);
  assert.equal(result({ lines: lines.slice(2) }).interventionAmount, 0);
  assert.equal(
    result(JSON.parse(JSON.stringify({ lines, mapfreIntervention: false })))
      .interventionAmount,
    0,
  );
  assert.equal(result({ lines: [line("YYT")] }).incomplete, true);
});

test("MAPFRE exige el precio autorizado y avisa desde 500 € sin IVA", () => {
  for (const code of ["X8T", "ZB9"]) {
    assert.equal(mapfre.lineDetails(line(code)).amount, null);
    assert.equal(
      mapfre.lineDetails(line(code, { mapfrePrice: 75 })).amount,
      null,
    );
    assert.equal(
      mapfre.lineDetails(
        line(code, { mapfrePrice: "12,50", mapfreTsr: true, qty: 2 }),
      ).amount,
      25,
    );
  }
  for (const [price, expected] of [
    [499.99, false],
    [500, true],
    [500.01, true],
  ]) {
    const lines = [line("ZB9", { mapfrePrice: price, mapfreTsr: true })];
    assert.equal(
      calculations.quoteDetails({ lines, pricing: { vat: 21 } }).mapfre
        .notifyTsr,
      expected,
    );
  }
});

test("el catálogo y cálculo comercial quedan aislados del baremo", () => {
  global.window = {};
  global.VSMapfreTariff = mapfre;
  require("../tariffs.js");
  const { catalog, providerOf } = window.vidresTariffs;
  assert.equal(providerOf("mapfre-2026-X8T"), "mapfre");
  assert.equal(catalog([], { provider: "mapfre" }).length, 213);
  for (const provider of [
    undefined,
    "reuglass",
    "agc",
    "controlglass",
    "custom",
  ]) {
    assert.ok(
      catalog([], { provider }).every(
        (item) => !mapfre.isLine({ tariff: item.id }),
      ),
    );
  }
  const lines = [
    { tariff: "reuglass-2-0", qty: 2, w: 51, h: 43, price: 16.72 },
    { tariff: "agc-3-mf", qty: 1, w: 45, h: 71, price: 11.92 },
  ];
  const pricing = { margin: 12, energy: 1 };
  const old = calculations.quoteDetails({ lines, pricing });
  const result = calculations.quoteDetails({
    lines: [...lines, line("U1T")],
    pricing,
  });
  assert.deepEqual(result.lines.slice(0, 2), old.lines);
  assert.equal(result.cost, old.cost);
  assert.equal(result.margin, old.margin);
  assert.equal(result.mapfre.subtotal, 24.88);
  assert.equal(result.materialCost, old.materialCost);
  assert.equal(result.materialMargin, old.materialMargin);
  assert.equal(
    result.totals.base,
    calculations.round2(
      result.materialCost +
        result.materialMargin +
        result.additionalAmount +
        result.mapfre.subtotal,
    ),
  );
});

test("MAPFRE cobra el código V por punta con su propio acabado, tramo y facturación", async () => {
  const glass = mapfre.catalog.find(mapfre.supportsBlunt);
  const measures = { qty: 3, w: 42, h: 48 };
  const piece = line(glass.code, {
    ...measures,
    bluntPricingVersion: 1,
    bluntCount: 2,
  });
  const base = mapfre.lineDetails(line(glass.code, measures)).amount;
  const { checked, KEYS } = await import("../worker/data.js");
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const save = (item) =>
    checked({
      [KEYS.presupuestos]: [
        {
          id: "P-ROMA-MAPFRE",
          client: "Prueba",
          date: "2026-12-15",
          lines: [item],
        },
      ],
    });
  for (const [finish, thickness, code, price] of [
    ["polished", 6, "V1T", 4.87],
    ["polished", 8, "V2T", 6.69],
    ["polished", 15, "V3T", 10.49],
    ["beveled", 6, "V4T", 11.19],
    ["beveled", 12, "V5T", 13.99],
    ["beveled", 15, "V6T", 19.83],
  ]) {
    const selected = {
      ...piece,
      mapfreBluntFinish: finish,
      mapfreBluntThickness: String(thickness),
    };
    const result = mapfre.lineDetails(selected);
    assert.equal(result.blunt.entry.code, code);
    assert.equal(result.blunt.amount, calculations.round2(price * 6));
    assert.equal(
      result.amount,
      calculations.round2(base + result.blunt.amount),
    );
    assert.doesNotThrow(() => save(selected));
    const quote = {
      lines: [selected],
      pricing: { margin: 150, minimumArea: "auto" },
    };
    const details = calculations.quoteDetails(quote);
    assert.equal(
      details.mapfre.subtotal,
      calculations.round2(result.amount + 19.18),
    );
    assert.equal(details.margin, 0);
    const invoice = quoteInvoice(quote);
    assert.match(invoice.lines[1].description, new RegExp(code));
    assert.equal(invoice.lines[1].quantity, 6);
    assert.equal(invoice.lines[1].unitPrice, price.toFixed(2));
  }
  const gap = {
    ...piece,
    mapfreBluntFinish: "beveled",
    mapfreBluntThickness: "7",
  };
  assert.match(mapfre.lineDetails(gap).missing, /Selecciona el código/);
  assert.throws(() => save(gap), /Selecciona el código/);
  assert.doesNotThrow(() => save({ ...gap, mapfreBluntCode: "V4T" }));
  assert.throws(
    () => save({ ...gap, mapfreBluntCode: "V1T" }),
    /Selecciona el código/,
  );
  assert.throws(
    () => save({ ...gap, bluntTariffId: "agc" }),
    /su propio baremo/,
  );
  assert.equal(mapfre.lineDetails(line("V1T", { qty: 2 })).amount, 9.74);
});

test("FacturaDirecta conserva código y cantidad de baremo, y rechaza precios pendientes", async () => {
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const invoice = quoteInvoice({
    lines: [line("R1T", { w: 150 }), line("ZA8", { qty: 1.5 })],
  });
  assert.deepEqual(
    invoice.lines.map(({ description, quantity }) => [
      description.match(/MAPFRE (\w+)/)[1],
      quantity,
    ]),
    [
      ["R1T", 1.5],
      ["ZA8", 1.5],
      ["YYT", 1],
    ],
  );
  assert.ok(invoice.lines[0].description.endsWith(" · m"));
  assert.ok(invoice.lines[1].description.endsWith(" · h"));
  assert.equal(invoice.totals.base, "60.96");
  assert.throws(
    () => quoteInvoice({ lines: [line("ZB9")] }),
    /Completa las partidas MAPFRE/,
  );
});
