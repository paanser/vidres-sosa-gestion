const test = require("node:test"),
  assert = require("node:assert/strict");
const { create } = require("../cut-sheet-pdf.js"),
  { optimize } = require("../cut-optimizer.js");
test("Plano PDF vectorial del pedido PETER", () => {
  const r = optimize(
    [
      [1355, 2008, 2],
      [1355, 731, 2],
      [1086, 731, 1],
      [905, 1912, 1],
    ].map(([widthMm, heightMm, qty]) => ({
      widthMm,
      heightMm,
      qty,
      glass: "4+4 Transparentes",
    })),
  );
  const doc = create(r, { client: "ALUMINIS AGUSTÍ", reference: "PETER" });
  const pdf = doc.output();
  for (const s of [
    "%PDF-",
    "HOJA DE CORTE",
    "ALUMINIS AGUSTÍ",
    "PETER",
    "RETAL",
    "Cortado",
    "90°",
  ])
    assert.ok(pdf.includes(s), s);
  assert.doesNotMatch(pdf, /\/Subtype \/Image/);
  assert.doesNotMatch(pdf, /ORIGEN:/);
});
test("PDF indica el origen de las medidas", () => {
  const r = optimize([{ widthMm: 1000, heightMm: 800, qty: 2, glass: "4+4" }]);
  const site = create(r, { sourceType: "measurements" }).output();
  assert.ok(site.includes("ORIGEN: MEDICI"));
  assert.ok(site.includes("DEFINITIVA"));
  assert.ok(site.includes("Medici"));
  assert.doesNotMatch(site, /\/Subtype \/Image/);
  const quote = create(r, {
    sourceType: "quote",
    quoteId: "P-2026-001",
  }).output();
  for (const s of [
    "ORIGEN: PRESUPUESTO P-2026-001",
    "ORIENTATIVAS",
    "Presupuesto P-2026-001 \\(orientativas",
  ])
    assert.ok(quote.includes(s), s);
  assert.doesNotMatch(quote, /\/Subtype \/Image/);
});
