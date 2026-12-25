const test = require("node:test"),
  assert = require("node:assert/strict"),
  { intent, match } = require("../assistant-engine.js");
test("asistente limita órdenes y usa contexto", () => {
  assert.equal(intent("elimina los trabajos").action, "help");
  assert.equal(intent("abre usuarios").action, "help");
  assert.equal(intent("busca Ana", "clientes").type, "clientes");
  assert.equal(intent("abre el parte número 123").type, "trabajos");
  assert.equal(intent("nota comprar vidrio").action, "note");
  assert.equal(intent("nuevo parte cliente Ana").action, "draft");
});
test("stock con rotación, estado y medidas explícitas", () => {
  const q = intent("¿Tenemos algún retal de espejo de 80 por 120 cm?");
  const i = { estado: "disponible", ancho_mm: 1200, alto_mm: 800 };
  assert.ok(match(q, i, "Espejo"));
  assert.ok(!match(q, { ...i, estado: "usado" }, "Espejo"));
  assert.ok(!match(q, { ...i, alto_mm: 790 }, "Espejo"));
  assert.ok(!intent("stock espejo 80 por 120").size[2]);
});

test("agenda y seguimiento", () => {
  assert.equal(intent("Qué trabajos tenemos mañana").type, "trabajos");
  const q = intent("presupuestos pendientes de reclamar");
  assert.ok(match(q, { status: "Enviado" }, ""));
  assert.ok(!match(q, { status: "Aceptado" }, ""));
});
