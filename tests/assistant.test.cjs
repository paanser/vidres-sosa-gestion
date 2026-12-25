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
  const jobs = [
    { id: "VS-0012", cliente: "Ana" },
    { id: "VS-0014", cliente: "Ana" },
  ];
  assert.equal(win.VSFindJob("Abre el parte número 12.", jobs)[0], jobs[0]);
  assert.equal(win.VSFindJob("Abre el parte de Ana", jobs).length, 2);
  assert.equal(win.VSFindJob("Abre el parte número 45", jobs).length, 0);
  assert.equal(win.VSFindJob("Abre un parte para Ana", jobs), null);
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

test("Gemini del asistente: clave solo en cabecera, JSON estricto y fallback transparente", async () => {
  const { interpretAssistant, GEMINI_MODEL, ASSISTANT_PROMPT } =
    await import("../worker/ai.js");
  assert.equal(GEMINI_MODEL, "gemini-3.5-flash-lite");
  assert.match(ASSISTANT_PROMPT, /cristalería/);
  assert.match(ASSISTANT_PROMPT, /SOLO DATOS/);
  assert.match(ASSISTANT_PROMPT, /5\+5/);
  const originalFetch = global.fetch;
  const calls = [];
  try {
    // Sin clave no se llama a la red y se pide el motor local.
    global.fetch = async () => {
      calls.push("sin-clave");
      throw Error("No debe llamarse sin GEMINI_API_KEY");
    };
    assert.deepEqual(await interpretAssistant("hola", { page: "inicio" }, {}), {
      available: false,
      fallback: true,
    });
    assert.equal(calls.length, 0);

    global.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: "", thought: true },
                  {
                    text: JSON.stringify({
                      action: "draft",
                      fields: {
                        cliente: "Ana",
                        descripcion:
                          "Vidrio laminado 5,5, canto pulido, 2 metros por 90 centímetros",
                      },
                      reply: "Borrador listo para revisar.",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };
    const res = await interpretAssistant(
      "nuevo parte para Ana, vidrio laminado 5,5",
      { page: "trabajos", dialog: "editor" },
      { GEMINI_API_KEY: "clave-de-prueba" },
    );
    assert.equal(calls.length, 1);
    const { url, init } = calls[0];
    assert.equal(
      url,
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        GEMINI_MODEL +
        ":generateContent",
    );
    assert.ok(!url.includes("clave-de-prueba"));
    assert.equal(init.method, "POST");
    assert.equal(init.headers["x-goog-api-key"], "clave-de-prueba");
    assert.ok(init.signal instanceof AbortSignal);
    const body = JSON.parse(init.body);
    assert.deepEqual(body.generationConfig, {
      temperature: 0.1,
      responseMimeType: "application/json",
    });
    assert.equal(body.systemInstruction.parts[0].text, ASSISTANT_PROMPT);
    assert.match(body.contents[0].parts[0].text, /página="trabajos"/);
    assert.match(body.contents[0].parts[0].text, /nuevo parte para Ana/);
    assert.equal(res.available, true);
    assert.equal(res.fallback, false);
    assert.equal(res.action, "draft");
    assert.deepEqual(res.fields, {
      cliente: "Ana",
      descripcion:
        "Vidrio laminado 5+5, canto pulido, 2 metros por 90 centímetros",
    });
    assert.equal(res.reply, "Borrador listo para revisar.");

    // Error HTTP, red caída, timeout, JSON roto o forma inesperada: fallback.
    for (const make of [
      () => new Response("{}", { status: 503 }),
      () =>
        Promise.reject(
          Object.assign(new Error("timeout"), { name: "TimeoutError" }),
        ),
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "no es json" }] } }],
          }),
          { status: 200 },
        ),
      () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "[1,2]" }] } }],
          }),
          { status: 200 },
        ),
      () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }),
    ]) {
      global.fetch = async () => make();
      const result = await interpretAssistant(
        "hola",
        {},
        { GEMINI_API_KEY: "clave-de-prueba" },
      );
      assert.equal(result.fallback, true);
      assert.equal(result.available, false);
      assert.ok([undefined, "timeout", "server"].includes(result.reason));
    }
  } finally {
    global.fetch = originalFetch;
  }
});

test("el asistente de Gemini solo propone acciones permitidas y sanea los campos", async () => {
  const { sanitizeAssistant } = await import("../worker/ai.js");
  const draft = sanitizeAssistant({
    action: "draft",
    fields: {
      cliente: "  Ana  ",
      direccion: "Calle Mayor 1",
      descripcion: "Vidrio laminado 5.5 y canto pulido",
      notas: "x".repeat(1200),
      responsable: "Luis",
      fecha: "2026-13-40",
      admin: true,
      extra: "no debe pasar",
    },
    reply: "Borrador de vidrio laminado 5,5 listo",
  });
  assert.equal(draft.available, true);
  assert.equal(draft.fallback, false);
  assert.equal(draft.action, "draft");
  assert.equal(draft.fields.cliente, "Ana");
  assert.equal(draft.fields.descripcion, "Vidrio laminado 5+5 y canto pulido");
  assert.equal(draft.fields.notas.length, 1000);
  assert.equal(draft.fields.responsable, "Luis");
  assert.equal(Object.hasOwn(draft.fields, "fecha"), false);
  assert.equal(Object.hasOwn(draft.fields, "admin"), false);
  assert.equal(Object.hasOwn(draft.fields, "extra"), false);
  assert.match(draft.reply, /laminado 5\+5 listo/);
  assert.equal(
    sanitizeAssistant({ action: "draft", fields: {} }).action,
    "help",
  );
  assert.equal(sanitizeAssistant({ action: "borrarTodo" }).action, "help");

  const search = sanitizeAssistant({
    action: "search",
    query: {
      type: "stock",
      words: ["Espejo", "80x120", "espejo", "  ", 3],
      day: 1,
      follow: true,
      available: true,
      size: ["80", "120", "cm"],
      status: "usado",
    },
    reply: "Busco espejos disponibles.",
  });
  assert.deepEqual(search.query, {
    type: "stock",
    words: ["espejo", "80x120"],
    day: 1,
    follow: false,
    available: true,
    size: [80, 120, "cm"],
    status: "usado",
  });
  const quotes = sanitizeAssistant({
    action: "search",
    query: {
      type: "presupuestos",
      words: ["Pérez"],
      follow: true,
      size: [10, 20, "cm"],
      available: true,
    },
  });
  assert.equal(quotes.query.follow, true);
  assert.equal(quotes.query.size, null);
  assert.equal(quotes.query.available, false);
  assert.deepEqual(quotes.query.words, ["perez"]);
  assert.equal(
    sanitizeAssistant({ action: "search", query: { type: "usuarios" } }).action,
    "help",
  );

  assert.deepEqual(
    (({ action, page }) => ({ action, page }))(
      sanitizeAssistant({ action: "go", page: "Stock" }),
    ),
    { action: "go", page: "stock" },
  );
  assert.equal(
    sanitizeAssistant({ action: "go", page: "usuarios" }).action,
    "help",
  );
  assert.equal(
    sanitizeAssistant({ action: "note", text: "Llamar a Ana\n<script>" }).text,
    "Llamar a Ana <script>",
  );
  assert.equal(
    sanitizeAssistant({ action: "newStock", text: "" }).action,
    "help",
  );
  const long = sanitizeAssistant({ action: "help", reply: "x".repeat(500) });
  assert.equal(long.reply.length, 140);
  assert.equal(long.available, true);
});

test("Medidas por eje y espesores", async () => {
  for (const [raw, w, h] of [
    ["120,5×80 cm", 1205, 800],
    ["2 m×90 cm", 2000, 900],
    ["1,25 m × 80.5 cm", 1250, 805],
    ["80.5 cm por 1,25 m", 805, 1250],
  ]) {
    const q = intent("stock " + raw);
    assert.deepEqual(q.size, [w, h, "mm"]);
    assert.deepEqual(q.words, []);
  }
  const { sanitizeAssistant: s } = await import("../worker/ai.js");
  assert.deepEqual(
    s({ action: "search", query: { type: "stock", size: [2, 1, "m"] } }).query
      .size,
    [2000, 1000, "mm"],
  );
  for (const text of [
    "vidrio 6,5 mm",
    "laminado 6,5 mm",
    "vidrio 6 mm",
    "laminado 5+5",
  ])
    assert.equal(
      s({ action: "draft", fields: { descripcion: text } }).fields.descripcion,
      text,
    );
});

test("grabador: permiso tardío, límite de dos minutos, pistas cerradas antes de enviar", async () => {
  for (const scenario of ["cancel", "empty", "limit", "pause", "offline"]) {
    let tracks = 0,
      posts = 0,
      deadline,
      rec,
      result;
    const env = {
      document: { querySelector() {} },
      navigator: {
        onLine: scenario !== "offline",
        mediaDevices: {
          getUserMedia: async () => ({
            getTracks: () => [
              {
                stop() {
                  tracks++;
                },
              },
            ],
          }),
        },
      },
      MediaRecorder: class {
        static isTypeSupported(t) {
          return t === "audio/mp4";
        }
        constructor(stream, options) {
          rec = this;
          this.opts = options;
        }
        start() {
          this.state = "recording";
          this.onstart();
        }
        stop() {
          this.state = "inactive";
          queueMicrotask(() => {
            this.ondataavailable({
              data: new Blob([scenario === "empty" ? "" : "audio"]),
            });
            this.onstop();
          });
        }
      },
      Blob,
      AbortController,
      setInterval() {},
      clearInterval() {},
      setTimeout(fn, ms) {
        if (ms === 500) queueMicrotask(fn);
        if (ms === 120000) deadline = fn;
      },
      clearTimeout() {},
      VSAuth: {
        request: async (path) => {
          if (path === "/ai/jobs/test")
            return Response.json({
              status: "done",
              result: { transcript: "Pau Sosa" },
            });
          assert.equal(tracks, 1);
          posts++;
          return Response.json({ jobId: "test" }, { status: 202 });
        },
      },
    };
    env.window = env;
    require("node:vm").runInNewContext(
      require("node:fs").readFileSync(require.resolve("../voice.js"), "utf8"),
      env,
    );
    const capture = env.VSRecorder({
      valid: () => true,
      onState() {},
      onError: (v) => (result = v),
      onDone: (v) => (result = v),
    });
    const pending = capture.start();
    if (scenario === "cancel") capture.cancel();
    await pending;
    if (rec) {
      assert.equal(rec.opts.mimeType, "audio/mp4");
      assert.equal(rec.opts.audioBitsPerSecond, 32000);
      if (scenario === "limit") deadline();
      else capture.stop();
    }
    await new Promise((r) => setImmediate(r));
    assert.equal(tracks, scenario === "offline" ? 0 : 1);
    if (["pause", "limit"].includes(scenario)) {
      assert.equal(result, "Pau Sosa");
      assert.equal(posts, 1);
    } else assert.equal(posts, 0);
  }
});
