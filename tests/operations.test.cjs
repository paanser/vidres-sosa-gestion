const { test } = require("node:test");
const assert = require("node:assert/strict");
const { finances, overlaps, alerts } = require("../operations-model.js");
test("cobros parciales suman en céntimos y permiten saldo a favor", () => {
  assert.deepEqual(
    finances({
      venta: 0.3,
      ventaNeta: 0.3,
      pagos: [{ importe: 0.1 }, { importe: 0.2 }],
      costes: [{ importe: 0.1 }],
    }),
    {
      paid: 0.3,
      balance: 0,
      costs: 0.1,
      profit: 0.2,
      margin: 66.66666666666666,
    },
  );
  assert.equal(
    finances({ venta: 100, pagos: [{ importe: 120 }] }).balance,
    -20,
  );
});
test("agenda: intervalos adyacentes no chocan; otro responsable tampoco", () => {
  const a = {
    id: "a",
    fecha: "2026-11-13",
    hora: "10:00",
    duracion: 60,
    responsable: "Pau",
  };
  assert.equal(overlaps(a, { ...a, id: "b", hora: "11:00" }), false);
  assert.equal(overlaps(a, { ...a, id: "b", hora: "10:59" }), true);
  assert.equal(overlaps(a, { ...a, id: "b", responsable: "Otro" }), false);
  assert.equal(overlaps(a, { ...a, id: "b", duracion: "" }), false);
});
test("avisos siguen las recepciones parciales y la confirmación del montaje", () => {
  const j = {
    estado: "Para instalar",
    operativa: {
      pedidos: [
        {
          proveedor: "Fábrica",
          entrega: "2026-11-12",
          piezas: [{ cantidad: 8, recibidas: 6 }],
        },
      ],
    },
  };
  assert.equal(alerts(j, "2026-11-13").length, 2);
  j.operativa.pedidos[0].piezas[0].recibidas = 8;
  j.operativa.montajeConfirmado = true;
  assert.deepEqual(alerts(j, "2026-11-13"), []);
});
test("servidor valida pedidos, importes, firma y conserva expedientes antiguos", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const j = { id: "VS-TEST", cliente: "Obra", estado: "Pendiente" };
  const validate = (x) => checked({ [KEYS.trabajos]: [x] });
  assert.doesNotThrow(() => validate(j));
  const o = {
    venta: 121,
    ventaNeta: 100,
    pagos: [{ id: "p", importe: 30, concepto: "Señal", fecha: "2026-11-13" }],
    costes: [
      {
        id: "c",
        importe: 40,
        concepto: "Vidrio",
        fecha: "2026-11-13",
        tipo: "Material",
      },
    ],
    pedidos: [
      {
        id: "order",
        proveedor: "Fábrica",
        referencia: "",
        fecha: "2026-11-13",
        entrega: "",
        notas: "Cantos pulidos",
        piezas: [
          {
            id: "piece",
            ancho: 100,
            alto: 50,
            cantidad: 8,
            recibidas: 6,
            tipo: "Templado",
            espesor: "6",
            observaciones: "",
          },
        ],
      },
    ],
    cierre: {
      fecha: "2026-11-13",
      nombre: "Cliente",
      conforme: true,
      incidencias: "",
      pendiente: "",
      fotos: [],
      firma: [
        [
          [0, 0],
          [1, 1],
        ],
      ],
    },
  };
  assert.deepEqual(
    validate({ ...j, operativa: o })[KEYS.trabajos][0].operativa,
    o,
  );
  for (const change of [
    (o) => {
      o.ventaNeta = -1;
    },
    (o) => {
      o.pagos[0].importe = 0.001;
    },
    (o) => {
      o.pagos[0].fecha = "2026-02-30";
    },
    (o) => {
      o.pedidos[0].piezas[0].recibidas = 9;
    },
    (o) => {
      o.pedidos[0].piezas[0].ancho = 0;
    },
    (o) => {
      o.pedidos[0].piezas = [];
    },
    (o) => {
      o.cierre.firma = [[[2, 0]]];
    },
    (o) => {
      o.cierre.firma = [Array.from({ length: 601 }, () => [0, 0])];
    },
  ]) {
    const copy = structuredClone(o);
    change(copy);
    assert.throws(() => validate({ ...j, operativa: copy }));
  }
  assert.throws(() => validate({ ...j, duracion: "-1" }));
  assert.throws(() => validate({ ...j, hora: "25:30" }));
});

test("servidor: guarda vidrios cortados y rechaza piezas y orígenes inválidos", async () => {
  const { checked, KEYS } = await import("../worker/data.js");
  const job = { id: "VS-CORTADOS", cliente: "Obra", estado: "Pendiente" };
  const validate = (vidriosCortados) =>
    checked({
      [KEYS.trabajos]: [{ ...job, operativa: { venta: 121, vidriosCortados } }],
    })[KEYS.trabajos][0].operativa;
  const piece = {
    id: "glass-1",
    descripcion: "Espejo 4 mm",
    ancho: 55.2,
    alto: 32,
    cantidad: 2,
    matricula: "0004-Á<&>",
  };
  const valid = [
    piece,
    { ...piece, id: "glass-2", origen: { medicionId: "m" } },
    { ...piece, id: "glass-3", origen: { quoteId: "q", lineId: "l" } },
    { ...piece, id: "glass-4", origen: { quoteId: "q", lineIndex: 0 } },
  ];
  assert.deepEqual(validate(valid), { venta: 121, vidriosCortados: valid });
  for (const patch of [
    { id: "" },
    { descripcion: " " },
    { ancho: "55" },
    { alto: 0 },
    { cantidad: 1.5 },
    { matricula: 4 },
    { matricula: "m".repeat(101) },
    { origen: null },
    { origen: { quoteId: "q" } },
    { origen: { quoteId: "q", lineIndex: -1 } },
    { origen: { medicionId: "m", quoteId: "q" } },
  ])
    assert.throws(() => validate([{ ...piece, ...patch }]));
  assert.throws(() => validate(null));
  assert.throws(() => validate([piece, piece]));
  assert.throws(() => validate([valid[1], { ...valid[1], id: "another" }]));
  assert.throws(() =>
    validate(
      Array.from({ length: 201 }, (_, i) => ({ ...piece, id: "glass-" + i })),
    ),
  );
});
