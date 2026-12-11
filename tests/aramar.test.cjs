const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const material = require("../material-catalog.js");
const rows = require("../data/aramar-catalog.json");
const api = require("../aramar-catalog.js");
test("ARAMAR: catálogo, imágenes, proveedor existente y descuentos válidos al guardar", async () => {
  assert.equal(rows.length, 5371);
  assert.equal(new Set(rows.map((r) => r.r)).size, 5371);
  const images = new Set(rows.filter((r) => r.i).map((r) => r.i + ".webp"));
  assert.equal(images.size, 2102);
  assert.deepEqual(
    new Set(fs.readdirSync(path.join(__dirname, "../catalog-images/aramar"))),
    images,
  );
  for (const r of rows)
    assert.ok([r.l, r.n, r.d].every((n) => Number.isFinite(n) && n >= 0));
  global.VSMaterialCatalog = material;
  const previous = global.fetch;
  try {
    global.fetch = async () => Response.json(rows);
    await api.load();
    const existing = { id: "p1", name: "Aramar Comercial" };
    assert.equal(api.supplier([existing]), existing);
    const all = api.merge([], existing);
    const first = all.find((p) => p.reference === "1028100");
    assert.match(first.name, /Barra 1996/);
    assert.ok(all.every((p) => material.matchesDiscount(p.offers[0])));
    assert.equal(first.offers[0].supplierId, existing.id);
    assert.match(
      api.prices(api.row(first.id).n, first.offers[0].listPrice),
      /124,14/,
    );
    const override = { ...first, name: "Perfil personalizado" };
    assert.equal(api.merge([override], existing).length, 5371);
    assert.equal(api.merge([override], existing)[0], override);
  } finally {
    global.fetch = previous;
  }
});
