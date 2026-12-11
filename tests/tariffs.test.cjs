const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync("utils.js", "utf8"), context);
vm.runInContext(fs.readFileSync("tariffs.js", "utf8"), context);
const tariffs = context.window.vidresTariffs;
test("Reuglass preserves net price columns and omits unavailable prices", () => {
  const items = tariffs.catalog([], { provider: "reuglass" });
  assert.equal(items.length, 277);
  const price = (name) =>
    items.find((item) => item.name === `Tarifa Reuglass · ${name}`)?.price;
  assert.equal(price("Float 4 · MF"), 16.72);
  assert.equal(price("Float 4 · Sustituciones"), undefined);
  assert.equal(price("Float 4 · Templado"), 29.95);
  assert.equal(price("Climaguard Premium 4 · Sustituciones"), 9.44);
  assert.equal(price("Laminado 33.2 · Templado"), undefined);
  assert.equal(price("Laminado 1212.2 · Templado"), 300);
  assert.equal(price("1010.2 DOT translucido · MF"), 222.75);
  assert.ok(items.every((item) => item.price > 0 && item.edge === 0));
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
});
test("Reuglass coexists with imported tariffs without mutating them", () => {
  const imported = [
    { id: "custom", name: "Existing glass", price: 42, edge: 3 },
  ];
  const before = JSON.stringify(imported);
  assert.equal(tariffs.catalog(imported, { provider: "reuglass" }).length, 277);
  assert.equal(tariffs.catalog(imported, { provider: "custom" }).length, 1);
  assert.equal(JSON.stringify(imported), before);
  assert.equal(tariffs.catalog([], { provider: "reuglass" }).length, 277);
  assert.match(tariffs.documentPanel("reuglass"), /recargos/);
  assert.ok(fs.existsSync("documents/tarifa-reuglass.pdf"));
});
test("Reuglass finds Guardian Sun and the full 44 range by composition and accents", () => {
  const find = (query) =>
    tariffs
      .catalog([], { provider: "reuglass" })
      .filter((item) => tariffs.matches(item, query));
  const guardian = find("4 + 4 guardián sun");
  assert.equal(guardian.length, 3);
  assert.deepEqual(
    Array.from(guardian, (item) => item.price),
    [33.33, 53.88, 58.86],
  );
  assert.equal(find("44 Guardian Sun").length, guardian.length);
  for (const variant of [
    "44.1",
    "44.2",
    "44.1 mate",
    "44.1 acústico",
    "44.2 acústico P2A",
    "44.1 color",
    "44.1 mate gris",
    "Espejo Espia 44.1",
    "44.4 P4A",
    "44.6 P5A",
  ]) {
    assert.ok(find(`laminado ${variant}`).length, variant);
  }
  assert.equal(find("4+4").length, find("44").length);
  assert.equal(find("guardian sun 44.1 MF").length, 0);
  assert.equal(find("4+4 inexistente").length, 0);
});
test("Control Glass 2026 catalog is complete, isolated and exact", () => {
  const cg = tariffs.catalog([], { provider: "controlglass" });
  const all = tariffs.catalog();
  assert.equal(
    all.length,
    tariffs.catalog([], { provider: "reuglass" }).length +
      cg.length +
      tariffs.catalog([], { provider: "agc" }).length,
  );
  assert.equal(new Set(all.map((item) => item.id)).size, all.length);
  assert.equal(cg.filter((item) => tariffs.isSubstitution(item)).length, 57);
  const price = (name) =>
    cg.find((item) => item.name === `Tarifa Control Glass · ${name}`)?.price;
  assert.equal(price("Float incoloro 4 mm · MF"), 14.63);
  assert.equal(price("Float incoloro 4 mm · Templado"), 21.0);
  assert.equal(price("Float incoloro 3 mm · Templado"), undefined);
  assert.equal(price("Neoceram (mín. 0,10 m²) · MF"), 345.0);
  assert.equal(price("Laminado Float incoloro 44.1 · MF"), 33.11);
  assert.equal(price("Protek P409 4+4 (9,5 mm · P4A) · MF"), 64.0);
  assert.equal(price("Protek GP611 12 mm (P6B) · MF"), 644.05);
  assert.equal(price("Defender DF433 BR4 32,5 mm · MF"), 247.17);
  assert.equal(price("Laminado 44.2 · Templado"), 64.18);
  assert.equal(price("Laminado 4+4.2 Guardian Sun · Sustituciones"), 46.57);
  assert.equal(
    price("SunGuard Royal Blue HD 20 6 mm templado · Sustituciones"),
    44.28,
  );
  assert.ok(cg.every((item) => item.price > 0 && item.edge === 0));
  assert.equal(tariffs.providerOf("controlglass-1-0"), "controlglass");
  assert.equal(
    tariffs.providerOf("Tarifa Control Glass · Float incoloro 4 mm · MF"),
    "controlglass",
  );
  assert.equal(tariffs.providerOf("reuglass-1-0"), "reuglass");
  assert.equal(tariffs.providerOf("custom-1"), "custom");
  assert.match(tariffs.glassTable("Protek", "controlglass"), /Protek P409/);
  assert.match(
    tariffs.glassTable("Guardian Sun", "controlglass"),
    /Suplementos Doble Acristalamiento/,
  );
  assert.match(
    tariffs.documentPanel("controlglass"),
    /tarifa-controlglass-2026\.pdf/,
  );
  assert.ok(fs.existsSync("documents/tarifa-controlglass-2026.pdf"));
});

test("catálogo AGC separado de Reuglass y Control Glass", () => {
  const groups = tariffs.agcGroups();
  assert.equal(groups.length, 333);
  assert.ok(groups.every((g) => !/#¡REF!/i.test(g.name)));
  assert.ok(!groups.some((g) => /Clearsight double AR 6mm/i.test(g.name)));
  assert.ok(
    groups.every(
      (g) =>
        (g.prices.neto === null || g.prices.neto > 0) &&
        (g.prices.he === null || g.prices.he > 0) &&
        g.prices.mf > 0,
    ),
  );

  const clearlite4 = groups.find((g) => g.name === "Planibel Clearlite 4mm");
  assert.deepEqual(
    { ...clearlite4.prices },
    { neto: 7.45, he: 8.57, mf: 11.92 },
  );
  const matelux4 = groups.find((g) => g.name === "Matelux Clear 4mm");
  assert.deepEqual({ ...matelux4.prices }, { neto: 13.75, he: 15.81, mf: 22 });

  const pyrobel7 = groups.find((g) => g.name === "Pyrobel 07mm");
  assert.deepEqual({ ...pyrobel7.prices }, { neto: null, he: null, mf: 210 });
  const br2 = groups.find((g) => g.name === "Stratobel Security BR2-S 902-7-B");
  assert.deepEqual({ ...br2.prices }, { neto: null, he: null, mf: 171.71 });
  const xray = groups.find(
    (g) => g.name === "PROTECTIVE GLASS X-RAY LX (2MMPb) 9 MM",
  );
  assert.deepEqual({ ...xray.prices }, { neto: null, he: null, mf: 3500 });

  assert.equal(tariffs.providerOf(clearlite4.ids.mf), "agc");
  assert.deepEqual(
    { ...tariffs.agcModeOf(clearlite4.ids.he) },
    {
      groupId: clearlite4.groupId,
      mode: "he",
    },
  );
  assert.equal(tariffs.agcTariffFor(clearlite4.groupId, "he").price, 8.57);
  assert.equal(tariffs.agcTariffFor(pyrobel7.groupId, "neto").mode, "mf");

  const agcCatalog = tariffs.catalog([], { provider: "agc" });
  assert.ok(agcCatalog.every((item) => tariffs.providerOf(item) === "agc"));
  assert.ok(agcCatalog.every((item) => item.price > 0));

  const all = tariffs.catalog([]);
  assert.equal(new Set(all.map((item) => item.id)).size, all.length);

  const table = tariffs.glassTable("Planibel Clearlite 4mm", "agc");
  assert.match(table, /Precio neto/);
  assert.match(table, /HE Cortada/);
  assert.match(table, /11,92/);
  assert.doesNotMatch(tariffs.documentPanel("agc"), /\.pdf/i);
});
