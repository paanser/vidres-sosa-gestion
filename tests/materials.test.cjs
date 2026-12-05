const assert = require("node:assert/strict");
const test = require("node:test");
const { quoteDetails, round2 } = require("../calculations.js");
const { defaultOffer, cheapest } = require("../material-catalog.js");
const { setup } = require("./helpers/backend.cjs");

const legacy = {
  id: "perfil",
  name: "Perfil en U",
  category: "Perfiles",
  unit: "barra",
  supplier: "Norte",
  price: "30,50",
  date: "2025-03-08",
  barLength: 6,
  reference: "U-40",
};

test("el estado D1 lee y reescribe los registros antiguos manteniendo la referencia del producto", async () => {
  const { KEYS, checked, state, stateStatements } =
    await import("../worker/data.js");
  const { DB } = setup();
  DB.db
    .prepare("INSERT INTO records(collection,id,ordinal,data) VALUES (?,?,0,?)")
    .run(KEYS.preciosMateriales, legacy.id, JSON.stringify(legacy));
  const { values } = await state(DB);
  const [product] = values[KEYS.preciosMateriales];
  assert.deepEqual(product, {
    id: legacy.id,
    name: legacy.name,
    category: legacy.category,
    unit: legacy.unit,
    barLength: legacy.barLength,
    reference: legacy.reference,
    offers: [
      {
        id: legacy.id,
        supplier: "Norte",
        price: 30.5,
        date: legacy.date,
        reference: legacy.reference,
      },
    ],
  });
  const first = product.offers[0];
  const other = { id: "sur", supplier: "Sur", price: 25, date: "2025-04-04" };
  product.offers.push(other);
  product.preferredOfferId = first.id;
  assert.equal(cheapest(product), other);
  assert.equal(defaultOffer(product), first);
  await DB.batch(stateStatements(DB, checked(values)));
  assert.deepEqual(
    (await state(DB)).values[KEYS.preciosMateriales],
    values[KEYS.preciosMateriales],
  );
  product.preferredOfferId = "ausente";
  assert.throws(() => checked(values), /Oferta preferida no válida/);
});

function line(description, fields) {
  return {
    kind: "material",
    description,
    materialSnapshot: {
      productId: legacy.id,
      offerId: "oferta-1",
      name: description,
      supplier: "Norte",
      unit: "ud",
      price: 3,
    },
    materialQuantity: 2,
    ...fields,
  };
}

test("el reparto por m² conserva los céntimos y no modifica los costes internos", () => {
  const glass = { qty: 1, w: 120, h: 120, price: 100 };
  const small = line("Junta", {
    materialUnitPrice: 0.01,
    materialQuantity: 1,
    extraMode: "included",
  });
  const quote = { lines: [glass, { ...glass, qty: 2 }, glass, small] };
  const details = quoteDetails(quote);
  assert.deepEqual(
    details.lines.slice(0, 3).map((part) => part.includedMaterialSale),
    [0, 0.01, 0],
  );
  assert.equal(details.lines[3].includedInGlass, true);
  assert.equal(details.lines[1].sale, 288);
  assert.equal(details.lines[1].glassSale, 288.01);
  assert.equal(details.cost, 576.01);
  assert.deepEqual(details.totals, {
    base: 576.01,
    iva: 120.96,
    total: 696.97,
  });

  const previous = line("Antiguo", {
    kind: "material",
    materialSnapshot: undefined,
    material: legacy.id,
    amount: 80,
    materialMargin: 25,
  });
  const materialOnly = quoteDetails({
    lines: [small, previous],
    pricing: { marginMode: "sale" },
  });
  assert.equal(materialOnly.lines[0].includedInGlass, undefined);
  assert.equal(materialOnly.lines[1].sale, 100);
});

test("FacturaDirecta conserva la cantidad, el importe y el reparto del documento de cliente", async () => {
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const { checked, KEYS } = await import("../worker/data.js");
  const { classicEstimateXml } =
    await import("../worker/facturadirecta-classic.js");
  const bars = line("Perfil en U", {
    materialQuantity: 3,
    materialQuantityUnit: "m",
    materialMargin: 20,
    materialMarginMode: "sale",
    extraMode: "included",
  });
  Object.assign(bars.materialSnapshot, {
    unit: "barra",
    barLength: 6,
    price: 60,
  });
  const separate = line("Herraje", {
    materialQuantity: 3,
    materialUnitPrice: 3.335,
    materialMargin: "",
  });
  const quote = {
    id: "P-MAT",
    client: "Cliente",
    date: "2026-02-01",
    lines: [
      { qty: 1, w: 120, h: 120, price: 100, glass: "Cristal" },
      bars,
      separate,
    ],
  };
  checked({ [KEYS.presupuestos]: [quote] });
  const invoice = quoteInvoice(quote);
  const result = quoteDetails(quote);
  assert.deepEqual(
    result.lines.map((part) => [part.cost, part.margin, part.sale]),
    [
      [144, 0, 144],
      [30, 7.5, 37.5],
      [10.01, 0, 10.01],
    ],
  );
  assert.equal(invoice.lines.length, 2);
  assert.equal(invoice.lines[0].unitPrice, "181.50");
  assert.equal(invoice.lines[1].quantity, 3);
  assert.equal(invoice.lines[1].description, "Herraje · ud");
  assert.equal(
    round2(invoice.lines[1].quantity * Number(invoice.lines[1].unitPrice)),
    10.01,
  );
  assert.deepEqual(invoice.totals, {
    base: "191.51",
    vat: "40.22",
    total: "231.73",
  });
  const xml = classicEstimateXml({ ...invoice, clientId: 1 });
  assert.match(xml, /Herraje · ud<\/description><quantity>3<\/quantity>/);
  assert.doesNotMatch(xml, /Perfil en U|Norte/);
  bars.materialSnapshot.barLength = undefined;
  assert.throws(
    () => checked({ [KEYS.presupuestos]: [quote] }),
    /Número no válido/,
  );
});
