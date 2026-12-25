const test = require("node:test"),
  assert = require("node:assert/strict"),
  { findMatches } = require("../stock-matching.js");
const item = {
  estado: "disponible",
  cantidad: 1,
  categoria: "vidrio",
  descripcion: "Laminar",
  grosor_o_serie: "5+5",
  ancho_mm: 1800,
  alto_mm: 950,
  valor_estimado: 100,
};
const line = { glass: "Laminado 5 + 5", w: 90, h: 170 };
test("Stock: cm a mm, giro, prioridad exacta y valor proporcional", () => {
  const results = findMatches(line, [
    item,
    { ...item, ancho_mm: 900, alto_mm: 1700 },
  ]);
  assert.equal(results[0].type, "exact");
  assert.equal(results[1].type, "cuttable");
  assert.equal(results[1].rotated, true);
  assert.ok(results[1].saving < 100);
});
test("Stock: descarta medidas, espesores, acabados y estados incompatibles", () => {
  for (const patch of [
    { estado: "usado" },
    { estado: "reservado" },
    { cantidad: 0 },
    { ancho_mm: 1699 },
    { alto_mm: null },
    { grosor_o_serie: "4+4" },
    { acabado_color: "mate" },
    { descripcion: "espejo" },
  ])
    assert.deepEqual(findMatches(line, [{ ...item, ...patch }]), []);
});
test("Stock: perfiles por serie y medida, herrajes por referencia", () => {
  const profile = {
    ...item,
    categoria: "aluminio",
    descripcion: "Perfil serie",
    grosor_o_serie: "4500",
  };
  assert.equal(
    findMatches(
      { kind: "aluminum", description: "Perfil serie 4500 1700 x 900 mm" },
      [profile],
    ).length,
    1,
  );
  assert.equal(
    findMatches(
      { kind: "aluminum", description: "Perfil serie 4500 1900 x 900 mm" },
      [profile],
    ).length,
    0,
  );
  assert.equal(
    findMatches({ kind: "material", reference: "T-32" }, [
      {
        ...item,
        categoria: "herraje",
        descripcion: "Bisagra T-32",
        ancho_mm: null,
        alto_mm: null,
      },
    ]).length,
    1,
  );
});

test("Stock: solo encaje exacto en templados y cámaras", () => {
  for (const glass of ["Templado 6", "Cámara 4/16/4"]) {
    const request = { ...line, glass, doubleGlazing: glass.includes("/") },
      available = { ...item, descripcion: glass, grosor_o_serie: "" };
    assert.equal(findMatches(request, [available]).length, 0);
    assert.equal(
      findMatches({ ...request, w: 180, h: 95 }, [available]).length,
      1,
    );
  }
});
