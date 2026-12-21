const { test } = require("node:test");
const assert = require("node:assert/strict");

test("servidor: admite presupuestos antiguos, conceptos libres y margen sin relajar la validación", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const glass = { w: 120, h: 60, qty: 1, price: 100, sides: [] };
  const q = { id: "P-PRUEBA", client: "Cliente ficticio", lines: [glass] };
  const validate = (quote) => checked({ [KEYS.presupuestos]: [quote] });
  assert.doesNotThrow(() => validate(q));
  const concept = {
    kind: "concept",
    description: "Montaje especial",
    amount: 100,
  };
  assert.doesNotThrow(() =>
    validate({
      ...q,
      lines: [concept],
      pricing: { margin: 20, marginMode: "sale" },
    }),
  );
  assert.doesNotThrow(() =>
    validate({
      ...q,
      lines: [
        {
          ...glass,
          extraDescription: "Transporte",
          extraAmount: 20,
          extraMode: "separate",
        },
      ],
      pricing: { margin: "", marginMode: "cost" },
    }),
  );
  for (const pricing of [
    { margin: -1 },
    { margin: "no" },
    { margin: 100, marginMode: "sale" },
    { margin: 101, marginMode: "sale" },
    { marginMode: "otro" },
  ])
    assert.throws(() => validate({ ...q, pricing }));
  for (const line of [
    { ...concept, amount: -1 },
    { ...concept, amount: "" },
    { ...concept, description: " " },
    { ...concept, description: "x".repeat(301) },
    { ...glass, extraAmount: -1 },
    { ...glass, extraAmount: 10, extraMode: "separate" },
    { ...glass, extraMode: "otro" },
    { ...glass, w: 0 },
    { ...glass, kind: "otro" },
  ])
    assert.throws(() => validate({ ...q, lines: [line] }));
});

test("servidor: conserva datos del cliente, presentación del PDF y logo, y rechaza valores inválidos", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const q = {
    id: "P-DOCUMENTO",
    client: "Cliente rápido",
    clientSource: "quote",
    clientData: {
      taxId: "NIF ejemplo",
      phone: "600000000",
      address: "Dirección",
      email: "cliente@example.com",
    },
    pdfOptions: { area: false, unitPrice: false, conditions: true },
    observations: "Montaje incluido",
    lines: [{ kind: "concept", description: "Trabajo", amount: 100 }],
  };
  const validate = (quote) => checked({ [KEYS.presupuestos]: [quote] });
  assert.deepEqual(validate(q)[KEYS.presupuestos][0], q);
  assert.equal(
    validate({ ...q, clientSource: "quick" })[KEYS.presupuestos][0]
      .clientSource,
    "quick",
  );
  for (const patch of [
    { clientSource: "otro" },
    { clientData: [] },
    { clientData: { address: "x".repeat(501) } },
    { clientData: { taxId: 10 } },
    { pdfOptions: [] },
    { pdfOptions: { area: "false" } },
    { pdfOptions: { unknown: true } },
    { observations: "x".repeat(3001) },
  ])
    assert.throws(() => validate({ ...q, ...patch }));
  const logo = "data:image/png;base64,aGVsbG8=";
  const config = { company: { name: "Vidres Sosa", logo } };
  assert.deepEqual(
    checked({ [KEYS.configuracion]: config })[KEYS.configuracion],
    config,
  );
  for (const logo of [
    "https://example.com/logo.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png;base64," + "A".repeat(9500),
  ])
    assert.throws(() =>
      checked({ [KEYS.configuracion]: { company: { logo } } }),
    );
});

test("servidor: aluminio y dibujo privado se conservan y validan", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const line = {
    kind: "aluminum",
    description: "Puerta\nDos hojas",
    amount: 800,
    aluminumMargin: 25,
    drawing: "data:image/jpeg;base64,/9j/",
  };
  const validate = (lines) =>
    checked({
      [KEYS.presupuestos]: [{ id: "P-ALU", client: "Prueba", lines }],
    });
  assert.deepEqual(validate([line])[KEYS.presupuestos][0].lines[0], line);
  for (const patch of [
    { amount: -1 },
    { description: " " },
    { aluminumMargin: -1 },
    { aluminumMargin: 10001 },
    { drawing: "https://example.com/x.jpg" },
    { drawing: "data:image/svg+xml;base64,PHN2Zz4=" },
    { drawing: "data:image/jpeg;base64," + "A".repeat(60000) },
  ]) {
    assert.throws(() => validate([{ ...line, ...patch }]));
  }
  assert.throws(() =>
    validate(
      Array.from({ length: 7 }, () => ({
        ...line,
        drawing: "data:image/jpeg;base64," + "A".repeat(59000),
      })),
    ),
  );
});

test("servidor: valida y conserva la selección de metraje mínimo", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const validate = (minimumArea) =>
    checked({
      [KEYS.presupuestos]: [
        {
          id: "P-MIN",
          client: "Cliente",
          lines: [{ w: 20, h: 30, qty: 1, price: 100 }],
          pricing: { minimumArea },
        },
      ],
    });
  for (const value of ["auto", "0.35", "0.5", "0.7", "1", 0.7])
    assert.equal(
      validate(value)[KEYS.presupuestos][0].pricing.minimumArea,
      value,
    );
  for (const value of ["", -1, 0, 2, {}, true])
    assert.throws(() => validate(value));
});

test("perfiles de cliente y precio por oferta se conservan y validan en D1", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const client = {
    nombre: "Perfil",
    priceProfile: { mode: "markup", value: 80 },
  };
  const quote = {
    id: "P-PERFIL",
    client: "Perfil",
    lines: [{ w: 100, h: 100, qty: 1, price: 20 }],
    pricing: { priceMode: "fixed", fixedPrice: 50 },
  };
  const data = { [KEYS.clientes]: [client], [KEYS.presupuestos]: [quote] };
  assert.equal(checked(data)[KEYS.clientes][0].priceProfile.value, 80);
  for (const profile of [
    { mode: "otro", value: 1 },
    { mode: "fixed", value: -1 },
    { mode: "markup", value: "NaN" },
  ]) {
    assert.throws(() =>
      checked({ [KEYS.clientes]: [{ ...client, priceProfile: profile }] }),
    );
  }
  for (const pricing of [
    { priceMode: "otro" },
    { priceMode: "fixed", fixedPrice: -1 },
    { priceMode: "fixed" },
  ]) {
    assert.throws(() =>
      checked({ [KEYS.presupuestos]: [{ ...quote, pricing }] }),
    );
  }
});

test("clientes homónimos conservan identidades y presupuesto sin parte", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const values = {
    [KEYS.clientes]: [
      { nombre: "Ana", telefono: "600000001" },
      { id: "cliente-nuevo", nombre: "Ana", telefono: "600000002" },
    ],
    [KEYS.presupuestos]: [
      {
        id: "P-SIN-PARTE",
        client: "Ana",
        clientId: "cliente-nuevo",
        job: "",
        lines: [{ kind: "concept", description: "Montaje", amount: 100 }],
      },
    ],
  };
  const result = checked(values);
  assert.deepEqual(result[KEYS.clientes], values[KEYS.clientes]);
  assert.deepEqual(result[KEYS.presupuestos], values[KEYS.presupuestos]);
  assert.throws(() =>
    checked({
      [KEYS.clientes]: [
        { id: "mismo-id", nombre: "Ana" },
        { id: "mismo-id", nombre: "Otra" },
      ],
    }),
  );
});

test("servidor: conserva la matrícula de vidrio y valida su tipo y longitud", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const validate = (line) =>
    checked({
      [KEYS.presupuestos]: [
        { id: "P-MAT", client: "Cliente ficticio", lines: [line] },
      ],
    })[KEYS.presupuestos][0].lines[0];
  const glass = { w: 120, h: 60, qty: 2, price: 100, sides: [] };
  for (const line of [glass, { ...glass, tariff: "mapfre-2026-A2T" }]) {
    assert.deepEqual(validate(line), line);
    for (const matricula of ["", "0007-Á <&>", "x".repeat(100)])
      assert.equal(validate({ ...line, matricula }).matricula, matricula);
    for (const matricula of [null, 7, [], {}, "x".repeat(101)])
      assert.throws(
        () => validate({ ...line, matricula }),
        /Matrícula no válida/,
      );
  }
});

test("servidor: croquis por tipo, compatibilidad JPEG y límites", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const validate = (...lines) =>
    checked({ [KEYS.presupuestos]: [{ id: "P-V", client: "Prueba", lines }] });
  const vectorSpec = {
    v: 1,
    family: "mirror",
    template: "circle",
    widthMm: 800,
    heightMm: 800,
    params: { diameterMm: 800 },
    overrides: null,
  };
  const glass = { w: 80, h: 80, qty: 1, price: 50, sides: [], vectorSpec };
  const aluminum = { kind: "aluminum", description: "Puerta", amount: 100 };
  const door = {
    ...aluminum,
    vectorSpec: {
      ...vectorSpec,
      template: "alu_door",
      family: "aluminum",
      params: {
        leaves: 1,
        leafWidthsMm: null,
        topTransom: { heightMm: 0, opening: "fixed" },
        leftFixedMm: 0,
        rightFixedMm: 0,
        bottomFixedMm: 0,
        doorPanelMm: 200,
        leafOpenings: ["turn_left"],
      },
    },
  };
  for (const template of [
    "alu_fixed",
    "alu_sliding",
    "alu_window",
    "alu_door",
  ]) {
    for (const shutterBoxMm of [0, 150, 300, 601]) {
      const params = {
        ...door.vectorSpec.params,
        leaves: 2,
        leafOpenings:
          template === "alu_sliding"
            ? ["slide_right", "slide_left"]
            : ["fixed", "fixed"],
        doorPanelMm: template === "alu_door" ? 200 : 0,
        shutterBoxMm,
      };
      const verify = () =>
        validate({
          ...door,
          vectorSpec: { ...door.vectorSpec, template, params },
        });
      if (shutterBoxMm === 601) assert.throws(verify, (e) => e.status === 400);
      else assert.doesNotThrow(verify);
    }
  }
  for (const [frameColor, frameFinish, ok] of [
    ["ral_7016", "textured", true],
    ["madera_roble", "matte", true],
    ["invalid", "gloss", false],
    ["ral_9016", "x", false],
  ]) {
    const verify = () =>
      validate({
        ...door,
        vectorSpec: {
          ...door.vectorSpec,
          params: { ...door.vectorSpec.params, frameColor, frameFinish },
        },
      });
    if (ok) assert.doesNotThrow(verify);
    else assert.throws(verify, (e) => e.status === 400);
  }
  assert.throws(
    () =>
      validate({
        ...door,
        vectorSpec: {
          ...door.vectorSpec,
          params: {
            ...door.vectorSpec.params,
            frameColor: "ral_9016",
            shutterBoxMm: 150,
          },
        },
      }),
    (e) => e.status === 400,
  );
  const jpeg = { ...aluminum, drawing: "data:image/jpeg;base64,AAAA" };
  assert.doesNotThrow(() => validate(glass, door, jpeg));
  const padded = { ...vectorSpec, x: "" };
  const n = 8000 - Buffer.byteLength(JSON.stringify(padded));
  for (const [size, status] of [
    [n, 400],
    [n + 1, 413],
  ])
    assert.throws(
      () =>
        validate({ ...glass, vectorSpec: { ...padded, x: "x".repeat(size) } }),
      (e) => e.status === status,
    );
  assert.doesNotThrow(() => validate(...Array(200).fill(glass)));
  assert.throws(
    () => validate(...Array(201).fill(glass)),
    (e) => e.status === 400,
  );
  assert.throws(
    () => validate({ ...glass, vectorSpec: { ...vectorSpec, v: 2 } }),
    (e) => e.status === 400,
  );
  for (const line of [
    { ...glass, w: 60 },
    { ...door, drawing: jpeg.drawing },
    { ...glass, kind: "concept" },
    { ...glass, vectorSpec: { ...vectorSpec, overrides: [] } },
    { ...glass, vectorSpec: door.vectorSpec },
  ])
    assert.throws(
      () => validate(line),
      (e) => e.status === 400,
    );
  assert.throws(
    () =>
      validate({
        ...glass,
        vectorSpec: { ...vectorSpec, x: "ñ".repeat(4100) },
      }),
    (e) => e.status === 413,
  );
  assert.throws(
    () =>
      validate(
        ...Array(6).fill({
          ...jpeg,
          drawing: "data:image/jpeg;base64," + "A".repeat(58300),
        }),
        door,
      ),
    (e) => e.status === 413,
  );
});
