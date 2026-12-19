const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const { setup } = require("./helpers/backend.cjs");
const schema = require("../supplier-order-schema.js");

const key = "vs-supplier-orders-v1";
const order = {
  id: "96c7d27a-409c-4603-adab-a5b1ff619a00",
  supplierName: "Proveedor de prueba",
  status: "draft",
  createdAt: "2026-01-01",
  lines: [
    {
      id: "linea-1",
      description: "Artículo",
      quantity: 0.5,
      unit: "m",
      unitPrice: 0,
    },
  ],
};

test("valida pedidos históricos, límites, referencias, estados y fechas", () => {
  const withLine = (fields) => ({
    ...order,
    lines: [{ ...order.lines[0], ...fields }],
  });
  for (const invalid of [
    null,
    {},
    Array(5001).fill(order),
    [order, order],
    [{ ...order, id: "otro" }],
    [{ ...order, supplierName: " " }],
    [{ ...order, notes: "a".repeat(1001) }],
    [{ ...order, createdAt: "2026-02-31" }],
    [{ ...order, createdAt: "ayer" }],
    [{ ...order, status: "nuevo" }],
    [{ ...order, status: "ordered" }],
    [{ ...order, status: "received", receivedAt: "2026-01-03" }],
    [
      {
        ...order,
        status: "received",
        orderedAt: "2026-01-03",
        receivedAt: "2026-01-02",
      },
    ],
    [{ ...order, status: "cancelled" }],
    [{ ...order, orderedAt: "2026-01-02" }],
    [
      {
        ...order,
        status: "ordered",
        orderedAt: "2026-01-02",
        receivedAt: "2026-01-03",
      },
    ],
    [{ ...order, lines: [] }],
    [{ ...order, lines: Array(201).fill(order.lines[0]) }],
    [{ ...order, lines: [order.lines[0], order.lines[0]] }],
    ...[
      { quantity: 0 },
      { quantity: "1" },
      { quantity: Infinity },
      { unitPrice: -1 },
      { unitPrice: NaN },
      { quoteLineId: "a".repeat(151) },
      { reference: "a".repeat(201) },
      { unit: "a".repeat(31) },
      { description: "" },
    ].map((fields) => [withLine(fields)]),
  ])
    assert.throws(() => schema.validate(invalid), /Pedido de proveedor/);
  for (const fields of [
    { status: "ordered", orderedAt: "2026-01-02" },
    {
      status: "received",
      orderedAt: "2026-01-02",
      receivedAt: "2026-01-02T18:42:00.012+01:00",
    },
    { status: "cancelled", cancelledAt: "2026-01-01" },
    { status: "cancelled", orderedAt: "2026-01-01", cancelledAt: "2026-01-02" },
    { supplierId: "proveedor-histórico", quoteId: "presupuesto-eliminado" },
    { lines: [{ ...order.lines[0], unitPrice: null }] },
  ])
    schema.validate([{ ...order, ...fields }]);
});

test("D1 aislada conserva pedidos omitidos y revierte conflictos en guardado y restauración", async () => {
  const env = setup();
  const worker = (await import("../worker/worker.js")).default;
  let token;
  async function call(path, body, expected = 200, method = "POST") {
    const request = new Request("https://worker.invalid" + path, {
      method,
      headers: {
        Origin: "https://paanser.github.io",
        "Content-Type": "application/json",
        ...(token && { Authorization: "Bearer " + token }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const response = await worker.fetch(request, env);
    const result = await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    return result;
  }
  token = (
    await call("/auth/login", {
      usuario: "pau",
      password: env.ADMIN_INITIAL_PASSWORD,
    })
  ).token;
  token = (
    await call("/auth/change-password", {
      actual: env.ADMIN_INITIAL_PASSWORD,
      password: "changed-fixture-123",
    })
  ).token;
  const save = (revision, values, status) =>
    call("/api/state", { revision, values }, status, "PUT");
  const start = (revision) => call("/admin/imports", { revision });
  const commit = (imp, values, status) =>
    call("/admin/imports/" + imp.id, { values, files: [] }, status);
  await save(0, { [key]: [order] });
  assert.deepEqual((await save(1, {})).values[key], [order]);
  const outdated = await start(2);
  const latest = { ...order, notes: "Revisión simultánea" };
  await save(2, { [key]: [latest] });
  await save(2, {}, 409);
  await commit(outdated, {}, 409);
  await commit(await start(3), { [key]: null }, 400);
  assert.deepEqual((await commit(await start(3), {})).values[key], [latest]);
  await save(4, { [key]: null }, 400);
  assert.deepEqual((await save(4, { [key]: [] })).values[key], []);
  await save(5, { [key]: [order] });
  const interrupted = await start(6);
  env.DB.db
    .exec(`CREATE TRIGGER test_import_failure BEFORE UPDATE OF status ON imports
    WHEN NEW.status='committed' BEGIN SELECT RAISE(ABORT,'REVISION_CONFLICT'); END;`);
  await commit(interrupted, { [key]: [] }, 409);
  const restored = await call("/api/state", null, 200, "GET");
  assert.equal(restored.revision, 6);
  assert.deepEqual(restored.values[key], [order]);
  env.DB.db.exec("DROP TRIGGER test_import_failure");
  await commit(await start(6), { [key]: [] });
  assert.deepEqual(
    (await call("/api/state", null, 200, "GET")).values[key],
    [],
  );
});

test("copia completa y restauración local distinguen ausencia, lista vacía y datos malformados", async () => {
  const local = new Map(),
    confirmations = [],
    commits = [];
  const storage = {
    window: { addEventListener() {} },
    VSAuth: { json: async () => ({ revision: 0, values: {} }) },
  };
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../storage.js"), "utf8"),
    storage,
  );
  const ctx = vm.createContext({
    VSStorage: {
      keys: storage.window.VSStorage.keys,
      local: { getItem: () => true },
      measurements: { get: () => [] },
      read: (k, fallback) => (k === key ? [order] : fallback),
      revision: () => 3,
    },
    VSFiles: { verifiedFiles: async () => ({ photos: [], documents: [] }) },
    VSSupplierOrderSchema: schema,
    indexedDB: { databases: async () => [] },
    localStorage: { getItem: (k) => local.get(k) ?? null },
    VSAuth: {
      user: { rol: "administrador" },
      json: async (url, method, body) => {
        if (url === "/admin/imports") return { id: "test" };
        commits.push(body);
      },
    },
    confirm: (text) => {
      confirmations.push(text);
      return true;
    },
    alert() {},
    location: { reload() {} },
    document: { querySelector: () => null },
  });
  ctx.window = ctx;
  for (const name of ["backup", "migration"])
    vm.runInContext(
      fs.readFileSync(require.resolve("../" + name + ".js"), "utf8"),
      ctx,
    );
  const backup = ctx.VSBackup;
  backup.download = () => {};
  const snapshot = await backup.snapshot();
  const full = await backup.encode(snapshot, true);
  assert.deepEqual(backup.toValues(backup.validate(full))[key], [order]);
  const old = { ...full };
  delete old.pedidosProveedores;
  assert.equal(key in backup.toValues(backup.validate(old)), false);
  assert.throws(
    () => backup.validate({ ...old, pedidosProveedores: [{}] }),
    /Pedido/,
  );
  const file = (data) => ({
    size: 200,
    text: async () => JSON.stringify(data),
  });
  await backup.importFile(file(old));
  assert.equal(key in commits.at(-1).values, false);
  assert.match(confirmations[0], /conservarán los 1 pedidos/);
  await backup.importFile(file({ ...old, pedidosProveedores: [] }));
  assert.equal(commits.at(-1).values[key].length, 0);
  assert.match(confirmations[2], /por los 0 de la copia/);
  assert.equal(
    "pedidosProveedores" in (await ctx.VSMigration.localData()),
    false,
  );
  local.set(key, "[]");
  assert.equal(
    (await ctx.VSMigration.localData()).pedidosProveedores.length,
    0,
  );
  for (const invalid of ["{", "null", "{}"]) {
    local.set(key, invalid);
    await assert.rejects(ctx.VSMigration.localData());
  }
});
