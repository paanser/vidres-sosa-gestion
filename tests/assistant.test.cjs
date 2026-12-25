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

test("dictados naturales de iPhone abren un borrador de parte", () => {
  const frase =
    "Vidres Sosa, quiero abrir un parte de trabajo que se llama Marta López, vidrio laminado 5,5 canto pulido 2 por 90 para instalar";
  const r = intent(frase, "inicio");
  assert.equal(r.action, "draft");
  assert.match(r.text, /^que se llama Marta/);
  for (const f of [
    "hola, necesito hacer un parte de trabajo para García",
    "oye, me gustaría crear un parte para Ana",
    "abrir un parte de trabajo",
    "puedes preparar un nuevo parte cliente Pedro",
    "hazme un parte de trabajo para García",
    "ábreme un parte para Ana",
    "necesito un parte para García",
    "quiero un parte de trabajo",
    "Vidres Sosa, quiero abrir un parte de trabajo que se llama Cliente Ejemplo. Vidrio laminado 5+,5. Canto pulido, 2 metros por 90 centímetros, para instalar en una ventana de la cocina.",
  ])
    assert.equal(intent(f, "trabajos").action, "draft", f);
  assert.equal(
    intent(
      "Vidres Sosa, quiero abrir un parte de trabajo que se llama Cliente Ejemplo. Vidrio laminado 5+,5.",
    ).text,
    "que se llama Cliente Ejemplo. Vidrio laminado 5+,5",
  );
  assert.equal(intent("abre parte VS-0001").type, "trabajos");
  assert.equal(intent("abre trabajos").action, "go");
  assert.equal(intent("abre el parte de García").action, "search");
  assert.equal(intent("trabajos de hoy").action, "search");
});

test("el parser extrae cliente y descripción técnica sin perder medidas", () => {
  const vm = require("node:vm"),
    fs = require("node:fs");
  const el = new Proxy(
    { addEventListener() {}, maxLength: 500 },
    { get: (t, k) => (k in t ? t[k] : el) },
  );
  const win = {
    addEventListener() {},
  };
  vm.runInNewContext(fs.readFileSync(__dirname + "/../voice.js", "utf8"), {
    window: win,
    document: { querySelector: () => el },
    navigator: {},
  });
  const { values, uncertain } = win.VSPartParser(
    "que se llama Marta López, vidrio laminado 5,5 canto pulido 2 por 90 para instalar",
  );
  assert.equal(values.cliente, "Marta López");
  assert.match(values.descripcion, /laminado 5\+5 canto pulido 2 por 90/);
  assert.match(values.descripcion, /instalar/);
  assert.ok(uncertain.includes("composición del vidrio"));
  const dos = win.VSPartParser(
    "cliente Ana, vidrio laminado 5+,5 canto pulido",
  );
  assert.match(dos.values.descripcion, /laminado 5\+5/);
  const ok = win.VSPartParser("cliente Ana, vidrio laminado 5+5 canto pulido");
  assert.equal(ok.uncertain.length, 0);
  for (const frase of [
    "que se llama Marta López. Vidrio laminado 5+,5. Canto pulido, 2 metros por 90 centímetros, para instalar en una ventana de la cocina.",
    "que se llama Marta López. Vidrio laminado 5 más 5. Canto pulido, 2 metros por 90 centímetros, para instalar en una ventana de la cocina.",
    "que se llama Marta López. Vidrio laminado 5.5. Canto pulido, 2 metros por 90 centímetros, para instalar en una ventana de la cocina.",
  ]) {
    const r = win.VSPartParser(frase);
    assert.equal(r.values.cliente, "Marta López", frase);
    assert.match(r.values.descripcion, /laminado 5\+5/, frase);
    assert.match(r.values.descripcion, /2 metros por 90 centímetros/, frase);
    assert.match(r.values.descripcion, /instalar/, frase);
    assert.ok(r.uncertain.includes("composición del vidrio"), frase);
  }
  const literal = win.VSPartParser(
    "que se llama cliente ejemplo. Vidrio laminado 5 más 5. Canto pulido, 2 metros por 90 centímetros, para instalar.",
  );
  assert.equal(literal.values.cliente, "cliente ejemplo");
  assert.match(literal.values.descripcion, /laminado 5\+5/);
});
