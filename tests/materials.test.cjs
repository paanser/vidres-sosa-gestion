const assert = require("node:assert/strict");
const test = require("node:test");
const { quoteDetails, round2 } = require("../calculations.js");
const {
  normalizeProduct,
  defaultOffer,
  cheapest,
  discountedPrice,
  profitAtSalePrice,
} = require("../material-catalog.js");
const { setup } = require("./helpers/backend.cjs");

const legacy = {
  id: "perfil",
  name: "Perfil en U",
  category: "Perfiles",
  unit: "barra",
  supplier: "Norte",
  price: "30,50",
  date: "2025-03-08",
  length: 6,
  reference: "U-40",
};

test("el estado D1 conserva el formato original y valida las ofertas al editar un producto", async () => {
  const { KEYS, checked, state, stateStatements } =
    await import("../worker/data.js");
  const { DB } = setup();
  DB.db
    .prepare("INSERT INTO records(collection,id,ordinal,data) VALUES (?,?,0,?)")
    .run(KEYS.preciosMateriales, legacy.id, JSON.stringify(legacy));
  const { values } = await state(DB);
  assert.deepEqual(values[KEYS.preciosMateriales], [legacy]);
  await DB.batch(stateStatements(DB, checked(values)));
  assert.deepEqual((await state(DB)).values[KEYS.preciosMateriales], [legacy]);
  const product = normalizeProduct(legacy);
  values[KEYS.preciosMateriales] = [product];
  assert.deepEqual(product, {
    id: legacy.id,
    name: legacy.name,
    category: legacy.category,
    unit: legacy.unit,
    barLength: legacy.length,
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

test("el descuento de cada oferta conserva su tarifa y calcula el coste y el margen", async () => {
  const { KEYS, checked, state, stateStatements } =
    await import("../worker/data.js");
  const { DB } = setup();
  const offer = {
    id: "oferta-baranda",
    supplier: "Alzaga",
    listPrice: 98,
    discountPercent: 20,
    price: discountedPrice(98, 20),
  };
  assert.equal(offer.price, 78.4);
  assert.deepEqual(profitAtSalePrice(offer.price, 98), {
    profit: 19.6,
    marginPercent: 20,
  });
  assert.deepEqual(profitAtSalePrice(offer.price, 80), {
    profit: 1.6,
    marginPercent: 2,
  });
  assert.deepEqual(profitAtSalePrice(offer.price, 0), {
    profit: -78.4,
    marginPercent: null,
  });
  assert.equal(discountedPrice(0.01335, 20), 0.01068);
  assert.equal(discountedPrice(98, 100), 0);

  const product = {
    id: "baranda",
    name: "Baranda",
    category: "Herrajes",
    unit: "ud",
    salePrice: 110,
    offers: [offer, { id: "sin-descuento", supplier: "Norte", price: 85 }],
  };
  const values = { [KEYS.preciosMateriales]: [product] };
  await DB.batch(stateStatements(DB, checked(values)));
  const [saved] = (await state(DB)).values[KEYS.preciosMateriales];
  assert.deepEqual(saved, product);
  assert.equal(cheapest(saved).id, offer.id);
  offer.price = 98;
  assert.throws(() => checked(values), /El coste de compra no coincide/);
  offer.discountPercent = 101;
  assert.throws(() => checked(values), /Número no válido/);
});

test("la venta fija de un material usa sus unidades de compra y conserva su coste interno", () => {
  const baranda = line("Baranda", {
    materialQuantity: 3,
    materialQuantityUnit: "m",
    materialSaleUnitPrice: 98,
    materialMargin: 50,
  });
  Object.assign(baranda.materialSnapshot, {
    unit: "barra",
    barLength: 6,
    price: 78.4,
  });
  const quote = { lines: [baranda] };
  const [result] = quoteDetails(quote).lines;
  assert.deepEqual([result.cost, result.sale, result.margin], [39.2, 49, 9.8]);
  baranda.materialSaleUnitPrice = 0;
  assert.equal(quoteDetails(quote).lines[0].sale, 0);
  baranda.materialSaleUnitPrice = "";
  assert.equal(quoteDetails(quote).lines[0].sale, 58.8);
});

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
  assert.equal(result.materialCost, 184.01);
  assert.equal(result.materialMargin, 7.5);
  assert.equal(result.additionalAmount, 0);
  assert.equal(result.lines[0].materialCost, 144);
  assert.equal(result.lines[0].materialMargin, 0);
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

test("la tarifa inversa conserva el neto, incluidos límites de precisión", async () => {
  const {
    offerPricing,
    matchesDiscount,
    roundUnitPrice,
  } = require("../material-catalog.js");
  const { checked, KEYS } = await import("../worker/data.js");
  for (const [price, discount] of [
    [0, 0],
    [1.234567, 0],
    [0.123456, 31.123456],
    [0.000001, 99.9999],
    [1e12, 0],
  ]) {
    const offer = offerPricing(price, discount, "net");
    assert.equal(offer.price, price);
    assert.equal(
      offer.listPrice,
      roundUnitPrice(price / ((100 - discount) / 100)),
    );
    assert.ok(matchesDiscount(offer));
    const product = {
      ...normalizeProduct(legacy),
      offers: [{ id: "of", supplier: "Norte", ...offer }],
    };
    checked({ [KEYS.preciosMateriales]: [product] });
    product.offers[0].listPrice += 0.001;
    assert.throws(() => checked({ [KEYS.preciosMateriales]: [product] }));
  }
  assert.equal(offerPricing(80, 100, "list").price, 0);
  for (const args of [
    [0, 100, "net"],
    [1e12, 99, "net"],
    [1.0000001, 2, "net"],
    [NaN, 0, "list"],
    [0, Infinity, "list"],
    [-1, 0, "net"],
  ])
    assert.throws(() => offerPricing(...args));
});

test("los cuatro modos aplican la base de compra y el margen sin redondear el PVP unitario", async () => {
  const {
    materialPricing,
    defaultMaterialPricing,
  } = require("../calculations.js");
  const { checked, KEYS } = await import("../worker/data.js");
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const bar = line("Perfil", {
    materialQuantity: 3,
    materialQuantityUnit: "m",
  });
  Object.assign(bar.materialSnapshot, {
    unit: "barra",
    barLength: 6,
    price: 8,
    listPrice: 10,
    discountPercent: 20,
  });
  const quote = {
    id: "P",
    client: "Cliente",
    pricing: { margin: 25, marginMode: "sale" },
    lines: [bar],
  };
  function measure(fields, unitSale, sale) {
    quote.lines = [{ ...bar, ...fields }];
    checked({ [KEYS.presupuestos]: [quote] });
    const result = materialPricing(quote.lines[0], quote.pricing);
    assert.equal(result.unitSale, unitSale);
    assert.equal(result.sale, sale);
    assert.equal(result.cost, 4);
    assert.equal(result.profit, round2(sale - 4));
    assert.equal(result.vat, round2(sale * 0.21));
    const details = quoteDetails(quote);
    for (const entry of [details, details.lines[0]]) {
      assert.equal(entry.materialCost, 4);
      assert.equal(entry.materialMargin, round2(sale - 4));
      assert.equal(entry.additionalAmount, 0);
    }
    assert.equal(details.totals.base, sale);
    assert.equal(Number(quoteInvoice(quote).totals.base), sale);
  }
  measure(defaultMaterialPricing(bar.materialSnapshot, {}), 10, 5);
  bar.materialSnapshot.salePrice = 0;
  measure({ materialPricingMode: "tariff" }, 0, 0);
  measure({ materialPricingMode: "quoteMargin" }, 8 * (1 / (1 - 0.25)), 5.33);
  quote.pricing.margin = 50;
  measure({ materialPricingMode: "quoteMargin" }, 16, 8);
  measure(
    {
      materialPricingMode: "customMargin",
      materialMarginBase: "list",
      materialMarginMode: "cost",
      materialMargin: 10,
    },
    11,
    5.5,
  );
  measure(
    {
      materialPricingMode: "customMargin",
      materialMarginBase: "cost",
      materialMarginMode: "sale",
      materialMargin: 50,
    },
    16,
    8,
  );
  measure({ materialPricingMode: "fixed", materialSaleUnitPrice: 0 }, 0, 0);
  const loss = materialPricing(quote.lines[0], quote.pricing);
  assert.equal(loss.percentOnSale, null);
  assert.equal(loss.percentOnCost, -100);
  quote.lines[0].materialUnitPrice = 0;
  assert.equal(
    materialPricing(quote.lines[0], quote.pricing).percentOnCost,
    null,
  );
  assert.deepEqual(defaultMaterialPricing({}, { margin: 0 }), {
    materialPricingMode: "quoteMargin",
  });
  assert.equal(
    defaultMaterialPricing({}, { margin: "" }, { materialMargin: 12 })
      .materialMargin,
    12,
  );
  assert.equal(defaultMaterialPricing({}, {}).materialMargin, 0);
  for (const fields of [
    { materialPricingMode: "other" },
    { materialPricingMode: "tariff", materialMargin: 1 },
    { materialPricingMode: "fixed" },
    {
      materialPricingMode: "customMargin",
      materialMarginMode: "sale",
      materialMarginBase: "cost",
      materialMargin: 100,
    },
  ]) {
    quote.lines = [{ ...bar, ...fields }];
    assert.throws(() => checked({ [KEYS.presupuestos]: [quote] }));
  }
  delete bar.materialSnapshot.salePrice;
  delete bar.materialSnapshot.listPrice;
  delete bar.materialSnapshot.discountPercent;
  for (const fields of [
    { materialPricingMode: "tariff" },
    {
      materialPricingMode: "customMargin",
      materialMarginMode: "cost",
      materialMarginBase: "list",
      materialMargin: 2,
    },
  ]) {
    quote.lines = [{ ...bar, ...fields }];
    assert.throws(() => checked({ [KEYS.presupuestos]: [quote] }));
  }
});

test("la estimación fiscal de cada material puede diferir del IVA del presupuesto", () => {
  const { materialPricing } = require("../calculations.js");
  const part = line("Pieza incluida", {
    materialPricingMode: "fixed",
    materialSaleUnitPrice: 0.03,
    materialQuantity: 1,
    extraMode: "included",
  });
  const quote = {
    lines: [{ qty: 1, w: 100, h: 100, price: 0 }, part, part],
    pricing: { vat: 21 },
  };
  assert.equal(materialPricing(part, quote.pricing).vat, 0.01);
  const details = quoteDetails(quote);
  assert.equal(details.lines[0].includedMaterialSale, 0.06);
  assert.equal(details.lines[1].includedInGlass, true);
  assert.deepEqual(details.totals, { base: 0.06, iva: 0.01, total: 0.07 });
});

test("la previsualización interpreta decimales españoles sin convertir un precio erróneo en cero", async () => {
  const { materialPricing } = require("../calculations.js");
  const part = line("Material", {
    materialPricingMode: "fixed",
    materialSaleUnitPrice: "12,50",
  });
  assert.equal(materialPricing(part).sale, 25);
  for (const price of ["", "abc", "-1", Infinity, false]) {
    part.materialSaleUnitPrice = price;
    assert.equal(materialPricing(part), null);
  }
  part.materialSaleUnitPrice = "0,00";
  assert.equal(materialPricing(part).sale, 0);
  delete part.materialSaleUnitPrice;
  part.materialPricingMode = "quoteMargin";
  assert.equal(materialPricing(part, { margin: "12,5" }).sale, 6.75);
  const { checked, KEYS } = await import("../worker/data.js");
  part.materialPricingMode = "fixed";
  part.materialSaleUnitPrice = "12,50";
  assert.throws(() =>
    checked({
      [KEYS.presupuestos]: [{ id: "P", client: "Cliente", lines: [part] }],
    }),
  );
});
