const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../calculations.js");
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≈ ${expected}`);
const rules = Object.fromEntries(C.surchargeRules.map((r) => [r.id, true]));
const config = {
  minimumArea: "auto",
  surchargeRules: rules,
  marginScope: "glass",
  margin: 20,
  vat: 21,
};
const line = {
  doubleGlazing: true,
  w: 250,
  h: 200,
  price: 40,
  qty: 1,
  thickness: 8,
};
const unitBlunt = {
  bluntPricingVersion: 1,
  bluntCount: 2,
  bluntUnitPrice: 3.25,
  bluntBaseProvider: "reuglass",
  bluntTariffId: "reuglass",
};
const small = { ...line, w: 42, h: 42, qty: 3 };
test("punta roma unitaria por pieza sustituye porcentajes y mínimos", () => {
  for (const [family, oldAmount] of [
    ["mono", 21],
    ["laminated", 30],
    ["double", 30],
  ]) {
    const doubleGlazing = family === "double";
    const baseline = { ...small, doubleGlazing, supplementFamily: family };
    const shape = doubleGlazing ? { surcharge_blunt: true } : { shape: 2 };
    const legacy = C.calc({ ...baseline, ...shape }, config);
    const current = C.calc({ ...baseline, ...shape, ...unitBlunt }, config);
    const single = C.calc(
      { ...baseline, ...shape, ...unitBlunt, bluntCount: "1", qty: 1 },
      config,
    );
    close(legacy.total - C.calc(baseline, config).total, oldAmount);
    close(current.total - C.calc(baseline, config).total, 19.5);
    assert.equal(current.blunt.amount, 19.5);
    assert.equal(single.blunt.amount, 3.25);
    assert.equal(
      current.surcharges.some((r) => r.id === "blunt"),
      false,
    );
    assert.equal(current.shape, 0);
    if (doubleGlazing)
      assert.equal(
        C.calc(
          { ...baseline, ...shape, ...unitBlunt },
          {
            surchargeRules: { blunt: false },
          },
        ).blunt.amount,
        0,
      );
  }
  for (const value of [0, -1, 1.5, "", null, 101, "1e1", false])
    assert.equal(
      C.calc(
        { ...small, surcharge_blunt: true, ...unitBlunt, bluntCount: value },
        config,
      ).blunt.count,
      null,
    );
  const pending = {
    ...small,
    surcharge_blunt: true,
    ...unitBlunt,
    bluntUnitPrice: null,
  };
  assert.match(C.calc(pending, config).blunt.missing, /pendiente/);
  assert.equal(
    C.calc({ ...pending, bluntUnitPrice: 0 }, config).blunt.missing,
    "",
  );
});

test("el Worker diferencia presupuestos históricos, fuentes y precios configurados", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const save = (glass) =>
    checked({
      [KEYS.presupuestos]: [
        {
          id: "P-ROMA",
          client: "Prueba",
          date: "2026-12-15",
          lines: [glass],
          pricing: { vat: 21 },
        },
      ],
    })[KEYS.presupuestos][0].lines[0];
  const old = { ...small, surcharge_blunt: true };
  assert.deepEqual(save(old), old);
  assert.deepEqual(save({ ...old, doubleGlazing: false, shape: 2 }), {
    ...old,
    doubleGlazing: false,
    shape: 2,
  });
  for (const provider of ["reuglass", "controlglass", "agc", "custom"]) {
    const id = provider === "custom" ? "custom:glass-1" : provider;
    const updated = {
      ...old,
      ...unitBlunt,
      doubleGlazing: false,
      shape: 2,
      tariff: provider === "custom" ? "glass-1" : provider + "-1",
      bluntTariffId: id,
      bluntBaseProvider: provider,
    };
    assert.deepEqual(save(updated), updated);
    assert.throws(
      () => save({ ...updated, bluntTariffId: "manual" }),
      /no coincide/,
    );
  }
  assert.doesNotThrow(() =>
    save({
      ...old,
      ...unitBlunt,
      faceOne: "controlglass-1",
      faceTwo: "reuglass-1",
    }),
  );
  for (const count of [0, -1, 2.5, "", 101])
    assert.throws(
      () => save({ ...old, ...unitBlunt, bluntCount: count }),
      /1 y 100/,
    );
  for (const price of [null, "", -1, true, 1.001])
    assert.throws(
      () => save({ ...old, ...unitBlunt, bluntUnitPrice: price }),
      /pendiente/,
    );
  assert.doesNotThrow(() =>
    checked({
      [KEYS.configuracion]: {
        bluntPrices: {
          reuglass: { bluntUnitPrice: 0 },
          agc: { bluntUnitPrice: null },
        },
      },
      [KEYS.tarifas]: [
        { id: "glass-1", name: "Vidrio", price: 18, bluntUnitPrice: 4.5 },
      ],
    }),
  );
  assert.throws(
    () =>
      checked({
        [KEYS.configuracion]: {
          bluntPrices: { mapfre: { bluntUnitPrice: 3 } },
        },
      }),
    /Tarifa/,
  );
  assert.throws(
    () =>
      checked({
        [KEYS.tarifas]: [
          { id: "glass-1", name: "Vidrio", price: 18, bluntUnitPrice: -1 },
        ],
      }),
    /Precio/,
  );
});

test("cada tarifa resuelve su precio sin buscar alternativas", () => {
  global.window = {};
  require("../tariffs.js");
  const { bluntPrice, bluntTariffId } = window.vidresTariffs;
  const config = {
    bluntPrices: {
      reuglass: { bluntUnitPrice: 1 },
      controlglass: { bluntUnitPrice: 2 },
    },
  };
  const custom = [
    { id: "1", bluntUnitPrice: 3 },
    { id: "2", bluntUnitPrice: 0 },
  ];
  assert.equal(bluntPrice("reuglass", config, custom), 1);
  assert.equal(bluntPrice("controlglass", config, custom), 2);
  assert.equal(bluntPrice("agc", config, custom), null);
  assert.equal(bluntPrice("mapfre", config, custom), null);
  assert.equal(bluntPrice(bluntTariffId("custom", "1"), config, custom), 3);
  assert.equal(bluntPrice(bluntTariffId("custom", "2"), config, custom), 0);
  assert.equal(bluntPrice(bluntTariffId("custom", "3"), config, custom), null);
});
const applied = (l) =>
  C.calc({ ...line, ...l }, config)
    .surcharges.filter((r) => r.applied)
    .map((r) => r.id);
test("umbrales estrictos por pieza y un solo tramo de superficie", () => {
  assert.deepEqual(applied({ w: 200, h: 200 }), []);
  assert.deepEqual(applied({ w: 240, h: 100 }), []);
  assert.deepEqual(applied({ w: 240.001, h: 100 }), ["longSide"]);
  assert.deepEqual(applied({}), ["longSide", "area4"]); // exactamente 5 m²
  assert.deepEqual(applied({ w: 250.001 }), ["longSide", "area5"]);
  assert.deepEqual(applied({ w: 400 }), ["longSide", "area5"]); // exactamente 8 m²
  assert.deepEqual(applied({ w: 400.001 }), ["longSide", "area8"]);
  assert.deepEqual(applied({ w: 100, h: 100, qty: 10 }), []);
});
test("suma de recargos sin cantos ni energía y casillas reversibles", () => {
  const l = { ...line, qty: 2, edgePrice: 10, sides: ["top"], thickness: 8 };
  const c = C.calc(l, { ...config, energyMode: "kg", energy: 0.5 });
  close(c.surcharge, 185.0688); // (20 % + 25 %) de 205,632 € × 2 (medidas comerciales)
  assert.equal(c.energy, 100);
  close(c.total, 796.3328); // vidrio 411,264 + cantos 100 + energía 100 + recargos 185,0688
  const off = C.calc(l, {
    ...config,
    surchargeRules: { ...rules, area4: false },
  });
  close(off.surcharge, 82.2528);
  assert.equal(off.surcharges.find((r) => r.id === "area4").applied, false);
  close(C.calc(l, {}).surcharge, c.surcharge); // presupuestos anteriores sin reglas guardadas
  assert.equal(C.calc({ ...l, doubleGlazing: false }, config).surcharge, 0);
});
test("mínimos y cantidades de formas por pieza, sin recargo para piezas incompletas", () => {
  const l = {
    ...line,
    w: 20,
    h: 20,
    qty: 3,
    surcharge_angles: 2,
    surcharge_curves: 1,
    surcharge_irregular: true,
  };
  const c = C.calc(l, config);
  assert.equal(c.area, 0.7);
  assert.equal(c.surcharge, (24 + 30 + 75) * 3);
  assert.equal(C.calc({ ...l, w: "" }, config).surcharge, 0);
  for (const kind of ["concept", "aluminum"])
    assert.equal(C.calc({ ...l, kind }, config).surcharge, 0);
});
test("recargos en venta, IVA, tarifa fija y FacturaDirecta", async () => {
  const q = { lines: [line], pricing: config };
  const d = C.quoteDetails(q);
  close(d.lines[0].surcharge, 92.5344);
  assert.equal(d.cost, 298.17);
  assert.equal(d.margin, 59.63);
  assert.equal(d.materialCost, 298.17);
  assert.equal(d.materialMargin, 59.63);
  assert.deepEqual(d.totals, { base: 357.8, iva: 75.14, total: 432.94 });
  assert.equal(
    C.quoteDetails({
      ...q,
      pricing: { ...config, priceMode: "fixed", fixedPrice: 60 },
    }).totals.base,
    400.99,
  );
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const invoice = quoteInvoice(q);
  assert.equal(invoice.lines[0].unitPrice, "357.80");
  const { checked, KEYS } = await import("../worker/data.js");
  const saved = { ...q, id: "P-1", client: "Prueba", date: "2026-11-18" };
  assert.doesNotThrow(() => checked({ [KEYS.presupuestos]: [saved] }));
  assert.throws(() =>
    checked({
      [KEYS.presupuestos]: [
        { ...saved, pricing: { ...config, surchargeRules: { area4: "true" } } },
      ],
    }),
  );
  assert.throws(() =>
    checked({
      [KEYS.presupuestos]: [
        { ...saved, lines: [{ ...line, surcharge_angles: 1.5 }] },
      ],
    }),
  );
});

test("formas combinables, punta roma independiente y mecanizados por unidad en simple, laminado y cámara", async () => {
  const monoBase = {
    doubleGlazing: false,
    supplementFamily: "mono",
    w: 50,
    h: 50,
    price: 20,
    qty: 2,
    thickness: 4,
    tariff: "reuglass-1",
  };
  // Forma irregular + 1 punta roma en vidrio monolítico
  const irregularBlunt = C.calc(
    {
      ...monoBase,
      surcharge_irregular: true,
      surcharge_blunt: true,
      bluntPricingVersion: 1,
      bluntCount: 1,
      bluntUnitPrice: 3.25,
      bluntTariffId: "reuglass",
      bluntBaseProvider: "reuglass",
    },
    config,
  );
  assert.equal(irregularBlunt.shape, 0);
  assert.equal(irregularBlunt.surcharges.length, 1);
  assert.equal(irregularBlunt.surcharges[0].id, "irregular");
  close(irregularBlunt.surcharges[0].amount, 150); // min 75 * 2 ud.
  assert.equal(irregularBlunt.blunt.amount, 6.5); // 1 * 2 * 3.25
  assert.deepEqual(
    C.glassWorkSummary(
      {
        ...monoBase,
        surcharge_irregular: true,
        surcharge_blunt: true,
        bluntPricingVersion: 1,
        bluntCount: 1,
        bluntUnitPrice: 3.25,
        bluntTariffId: "reuglass",
      },
      irregularBlunt,
    ),
    ["forma irregular", "1 punta roma"],
  );

  // Punta roma + 1 escuadra + 2 taladros en vidrio monolítico
  const bluntMachiningLine = {
    ...monoBase,
    surcharge_blunt: true,
    bluntPricingVersion: 1,
    bluntCount: 1,
    bluntUnitPrice: 3.25,
    bluntTariffId: "reuglass",
    bluntBaseProvider: "reuglass",
    machining: [
      { type: "escuadra", count: 1, unitPrice: 18 },
      { type: "taladro", count: 2, unitPrice: 5.5 },
    ],
  };
  const bm = C.calc(bluntMachiningLine, config);
  assert.equal(bm.blunt.amount, 6.5);
  assert.equal(bm.machiningTotal, 58); // (1*2*18) + (2*2*5.5) = 36 + 22
  close(bm.total, 20 + 6.5 + 58); // vidrio 0.5*20*2 = 20 + 6.5 + 58 = 84.5
  assert.deepEqual(C.glassWorkSummary(bluntMachiningLine, bm), [
    "1 punta roma",
    "1 escuadra",
    "2 taladros",
  ]);

  // Múltiples ángulos y curvas aditivos en monolítico, laminado y cámara
  for (const [family, doubleGlazing, angleMin, curveMin] of [
    ["mono", false, 7, 15],
    ["laminated", false, 10, 20],
    ["double", true, 12, 30],
  ]) {
    const multi = C.calc(
      {
        ...monoBase,
        doubleGlazing,
        supplementFamily: family,
        surcharge_angles: 2,
        surcharge_curves: 1,
      },
      config,
    );
    close(multi.surcharge, (angleMin * 2 + curveMin) * 2);
  }

  // Margen, tarifa fija, beneficio y FacturaDirecta cuadran al céntimo
  const quote = {
    id: "P-MEC",
    client: "Cliente Mecanizados",
    date: "2026-12-21",
    lines: [
      {
        ...bluntMachiningLine,
        surcharge_irregular: true,
      },
    ],
    pricing: config,
  };
  const details = C.quoteDetails(quote);
  assert.equal(details.materialCost, 234.5); // 20 + 150 + 6.5 + 58
  assert.equal(details.totals.base, 281.4); // 234.5 * 1.2
  assert.equal(C.quoteProfit(details, quote).status, "ready");
  const { quoteInvoice } = await import("../worker/facturadirecta.js");
  const inv = quoteInvoice(quote);
  assert.equal(inv.lines[0].unitPrice, "281.40");

  // Mecanizado incompleto deja beneficio pendiente y bloquea FacturaDirecta
  const incompleteQuote = {
    ...quote,
    lines: [
      {
        ...monoBase,
        machining: [{ type: "otro", label: "", count: 1, unitPrice: 10 }],
      },
    ],
  };
  const incDetails = C.quoteDetails(incompleteQuote);
  assert.equal(C.quoteProfit(incDetails, incompleteQuote).status, "pending");
  assert.throws(() => quoteInvoice(incompleteQuote), /mecanizados/i);

  // Worker valida punta roma combinada con forma en simple y valida machining[]
  const { checked, KEYS } = await import("../worker/data.js");
  const save = (glass) =>
    checked({
      [KEYS.presupuestos]: [{ ...quote, lines: [glass] }],
    })[KEYS.presupuestos][0].lines[0];
  assert.doesNotThrow(() => save(quote.lines[0]));
  assert.throws(
    () =>
      save({
        ...monoBase,
        machining: [{ type: "invalido", count: 1, unitPrice: 10 }],
      }),
    /Tipo de mecanizado/,
  );
  assert.throws(
    () =>
      save({
        ...monoBase,
        machining: [{ type: "otro", label: "   ", count: 1, unitPrice: 10 }],
      }),
    /descripción del mecanizado/,
  );
  assert.throws(
    () =>
      save({
        ...monoBase,
        machining: [{ type: "escuadra", count: 0, unitPrice: 10 }],
      }),
    /1 y 100/,
  );
  assert.throws(
    () =>
      save({
        ...monoBase,
        machining: [{ type: "escuadra", count: 1, unitPrice: -5 }],
      }),
    /Precio de mecanizado/,
  );
  assert.throws(
    () =>
      save({
        ...monoBase,
        machining: Array.from({ length: 21 }, () => ({
          type: "taladro",
          count: 1,
          unitPrice: 5,
        })),
      }),
    /Demasiados mecanizados/,
  );
  assert.throws(
    () =>
      save({
        kind: "aluminum",
        description: "Marco",
        amount: 100,
        machining: [{ type: "escuadra", count: 1, unitPrice: 10 }],
      }),
    /Mecanizados no válidos/,
  );
});
