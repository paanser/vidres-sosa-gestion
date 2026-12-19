const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const VSUtils = require("../utils.js");
const read = (name) =>
  fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("Fotos: límite, lote mixto y selección cancelada", () => {
  const valid = Object.freeze({ type: "image/jpeg", size: 20_000_000 });
  const batch = [
    valid,
    { ...valid, size: valid.size + 1 },
    { type: "text/plain", size: 1 },
    { ...valid, type: "image/png" },
  ];
  assert.deepEqual(batch.map(VSUtils.photoRejection), [
    null,
    "supera los 20 MB",
    "no es una imagen",
    null,
  ]);

  assert.ok(VSUtils.photoRejection(null));
});

test("Copia: ida y vuelta por la lista de claves permitidas, incluidas las mediciones", async () => {
  const state = { revision: 1, values: {} };
  const ctx = vm.createContext({
    addEventListener() {},
    structuredClone,
    localStorage: { getItem: () => null, setItem() {} },
    VSAuth: { json: async () => state },
    VSFiles: { verifiedFiles: async () => ({ photos: [], documents: [] }) },
  });
  ctx.window = ctx;
  vm.runInContext(read("storage.js"), ctx);
  await ctx.VSStorage.ready;
  const keys = ctx.VSStorage.keys;
  const names = [
    "trabajos",
    "clientes",
    "proveedores",
    "pedidosProveedores",
    "presupuestos",
    "tarifas",
    "preciosMateriales",
    "configuracion",
    "numeracion",
    "notas",
    "plantillas",
    "catalogo",
    "mediciones",
  ];
  for (const name of names)
    state.values[keys[name]] = ["configuracion", "numeracion"].includes(name)
      ? { name }
      : [{ id: name }];
  keys.privada = "private-test";
  vm.runInContext(read("backup.js"), ctx);
  const b = ctx.VSBackup;
  const data = JSON.parse(
    JSON.stringify(await b.encode(await b.snapshot(), false)),
  );
  assert.ok(!Object.hasOwn(data, "privada"));
  assert.deepEqual(JSON.parse(JSON.stringify(b.toValues(data))), state.values);
  delete data.pedidosProveedores;
  assert.ok(!Object.hasOwn(b.toValues(data), keys.pedidosProveedores));
});

function patterns() {
  return [
    [3, 3],
    [73, 51],
    [512, 431],
  ].map(([w, h]) => {
    const data = new Uint8ClampedArray(4 * w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const gray = 130 + Math.floor((x * 110) / w);
        const ink = (x + y) % 23 === 0 || x === 3 || y === h - 2;
        data.set(
          ink
            ? [5, 25, x % 2 ? 25 : 180, 255]
            : [gray, gray, gray, (x * y) % 256],
          (y * w + x) * 4,
        );
      }
    return [data, w, h];
  });
}
function scanner(source) {
  const window = {};
  vm.runInNewContext(source, {
    window,
    VSUtils,
    VSAuth: { json: async () => ({ files: [], revision: 0 }) },
    VSStorage: { revision: () => 0 },
  });
  return window.VSFiles.scanMeasureInk;
}
const digest = (bytes) =>
  require("node:crypto").createHash("sha256").update(bytes).digest("hex");
// Referencia anterior a la extracción del muestreo (4d6b59d).
test("Tinta: escáner y vectorización conservan sus salidas independientes", () => {
  const scan = scanner(read("files.js")),
    vector = require("../measure-vector.js");
  assert.deepEqual(
    patterns().map(([data, w, h]) => [
      digest(scan(data.slice(), w, h)),
      digest(vector.buildInkField(data, w, h).ink),
    ]),
    [
      [
        "2ce3f8d75e87c92d5c16423f54f723feefb6d58a693cc6b3159a22cd58200b9e",
        "2b76a6e6a743931925f16774d4049bb6dbfcbb6947a6c652c2e26f505095d9e8",
      ],
      [
        "3d6588c74c5d978853090621122799aa0ef953a4f7c153f7a1da1b43db2b80f3",
        "f4a01c10b214960476a136598e3dd7c41b54c38aeed455acd4f13cd4c1e1954d",
      ],
      [
        "92c56b7e9e4ec9e76d03394b51de02f32363760bf4e8502e9e935c0ca8537a57",
        "0cdaf8dfbfa7e48c1bd52b5466bcfac10c64a4c93041b3c3bfb468a7fca3db83",
      ],
    ],
  );
});

test("Arranque: versión, dependencias y precaché sin conexión", async () => {
  const scope = "https://example.test/gestion/",
    listeners = {},
    assets = new Set();
  const { version } = JSON.parse(read("version.json"));
  const cache = {
    addAll: async (requests) => {
      for (const r of requests) assets.add(r.url.slice(scope.length));
    },
    match: async (req, options) =>
      options.ignoreSearch &&
      assets.has(
        new URL(req.url).pathname.slice(new URL(scope).pathname.length),
      )
        ? new Response("cached")
        : undefined,
  };
  const self = {
    registration: { scope },
    location: new URL(scope),
    addEventListener: (name, fn) => (listeners[name] = fn),
    skipWaiting() {},
  };
  vm.runInNewContext(read("sw.js"), {
    self,
    URL,
    Request,
    Response,
    caches: {
      open: async (key) => {
        assert.ok(key.endsWith(":" + version));
        return cache;
      },
    },
    fetch: async () => {
      throw Error("offline");
    },
  });
  await new Promise((resolve) => listeners.install({ waitUntil: resolve }));
  const modules = JSON.parse(
    read("loader.js")
      .match(/const modules = (\[[\s\S]*?\]);/)[1]
      .replace(/,\s*\]/, "]"),
  );
  for (const [a, b] of [
    ["storage", "backup"],
    ["utils", "files"],
    ["utils", "measure-vector"],
    ["quote-list", "quotes"],
  ])
    assert.ok(modules.includes(a) && modules.indexOf(a) < modules.indexOf(b));
  for (const name of assets)
    if (name) assert.ok(fs.existsSync(path.join(__dirname, "..", name)), name);
  for (const name of ["auth.js", "loader.js", "pwa.js"])
    assert.ok(read("index.html").includes(name + "?v=" + version));
  for (const name of [
    "styles.css",
    "version.json",
    "index.html",
    "ai-config.js",
    "auth.js",
    "pwa.js",
    "loader.js",
    ...modules.map((m) => m + ".js"),
  ]) {
    assert.ok(assets.has(name), name);
    const response = await new Promise((resolve) =>
      listeners.fetch({
        request: new Request(scope + name + "?v=" + version),
        respondWith: resolve,
      }),
    );
    assert.equal(await response.text(), "cached");
  }
});
