const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const C = require("../calculations.js");

const parentId = "bd50ee74-58f3-448e-98aa-583d5cc9beab";
const secondParentId = "4acbd1e7-7f6f-4d60-a722-73d785e09bc2";
const aluminum = { kind: "aluminum", description: "Puerta", amount: 80 };
const glass = {
  glass: "Float 6",
  w: 60,
  h: 60,
  qty: 2,
  price: 100,
  thickness: 6,
};
const extraGlass = {
  ...glass,
  glass: "Acidado",
  qty: 3,
  price: 50,
  extraMode: "separate",
  extraDescription: "Montaje",
  extraAmount: 12.34,
};
const pricing = {
  priceMode: "fixed",
  fixedPrice: 125,
  energyMode: "m2",
  energy: 5,
  energySeparate: true,
  vat: 21,
};
const quote = (lines) => ({
  id: "P-VINCULO",
  client: "Prueba de integración",
  date: "2026-12-15",
  lines,
  pricing,
});
const link = (line, id = parentId) => ({ ...line, parentAluminumId: id });
const parent = { ...aluminum, id: parentId };

test("aluminio independiente, uno o varios vidrios y grupos reordenados conservan totales", () => {
  for (const lines of [
    [aluminum, glass],
    [parent, link(glass)],
    [
      link(extraGlass),
      { ...aluminum, id: secondParentId },
      parent,
      link(glass, secondParentId),
      link(glass),
    ],
  ]) {
    assert.equal(C.aluminumLinkError(lines), "");
    const breakdown = C.quoteDetails(quote(lines));
    const before = C.quoteDetails(
      quote(lines.map(({ id, parentAluminumId, ...line }) => line)),
    );
    assert.deepEqual(breakdown, before);
    const { parents, children } = C.aluminumGroups(lines, breakdown.lines);
    assert.equal(parents.size, lines.length > 2 ? 2 : lines[0].id ? 1 : 0);
    assert.equal(
      children.size,
      lines.filter((line) => line.parentAluminumId).length,
    );
    for (const [index, group] of parents) {
      for (const field of [
        "sale",
        "materialCost",
        "materialMargin",
        "additionalAmount",
      ]) {
        assert.equal(
          group[field],
          C.round2(
            breakdown.lines[index][field] +
              group.glass.reduce(
                (sum, i) => sum + breakdown.lines[i][field],
                0,
              ),
          ),
        );
      }
      assert.equal(
        group.sale,
        C.round2(
          group.materialCost + group.materialMargin + group.additionalAmount,
        ),
      );
    }
  }
});

test("el servidor rechaza MAPFRE, duplicados, destinos inválidos, ciclos y huérfanos", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const save = (lines) => checked({ [KEYS.presupuestos]: [quote(lines)] });
  assert.doesNotThrow(() => save([aluminum, glass]));
  assert.doesNotThrow(() => save([link(glass), parent]));
  const cases = [
    [[parent, link({ ...glass, tariff: "mapfre-2026-A2T" })], /MAPFRE/],
    [
      [parent, link({ kind: "concept", description: "Transporte", amount: 5 })],
      /Solo se pueden vincular vidrios/,
    ],
    [[parent, { ...aluminum, id: parentId }], /duplicados/],
    [[{ ...parent, id: "no-uuid" }], /Identificador de aluminio/],
    [[link(glass)], /no tiene una partida de aluminio válida/],
    [
      [{ ...glass, id: parentId }, link(glass)],
      /no tiene una partida de aluminio válida/,
    ],
    [
      [{ ...parent, parentAluminumId: parentId }],
      /Solo se pueden vincular vidrios/,
    ],
    [
      [parent, { ...glass, parentAluminumId: null }],
      /no tiene una partida de aluminio válida/,
    ],
  ];
  for (const [lines, error] of cases) {
    assert.match(C.aluminumLinkError(lines), error);
    assert.throws(() => save(lines), error);
  }
});

test("duplicar remapea los vínculos, conserva datos y no completa IDs de partidas antiguas", () => {
  const original = [
    link(glass),
    parent,
    aluminum,
    { ...glass, id: secondParentId },
  ];
  const copy = structuredClone(original);
  C.remapQuoteLineIds(copy, randomUUID);
  assert.notEqual(copy[1].id, original[1].id);
  assert.equal(copy[0].parentAluminumId, copy[1].id);
  assert.equal(original[0].parentAluminumId, parentId);
  assert.equal(copy[2].id, undefined);
  assert.notEqual(copy[3].id, original[3].id);
  assert.equal(C.aluminumLinkError(copy), "");
  assert.deepEqual(
    C.quoteDetails(quote(copy)),
    C.quoteDetails(quote(original)),
  );
});

test("FacturaDirecta cobra una sola partida y conserva extras, energía y materiales asignados", async () => {
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const included = {
    kind: "material",
    description: "Herrajes",
    amount: 13,
    extraMode: "included",
  };
  const hidden = {
    ...glass,
    extraMode: "included",
    extraDescription: "Nota interna",
    extraAmount: 2,
  };
  const integrated = quote([link(extraGlass), included, parent, link(hidden)]);
  const separate = quote([extraGlass, included, aluminum, hidden]);
  const invoice = quoteInvoice(integrated);
  assert.deepEqual(invoice.totals, quoteInvoice(separate).totals);
  assert.equal(invoice.lines.length, 1);
  assert.equal(invoice.lines[0].quantity, 1);
  assert.equal(invoice.lines[0].unitPrice, invoice.totals.base);
  assert.match(
    invoice.lines[0].description,
    /Puerta\nAcidado .*3 ud\. · Montaje · Recargo energético\nFloat 6 .*2 ud\./,
  );
  assert.doesNotMatch(invoice.lines[0].description, /Nota interna|€|Herrajes/);
});
