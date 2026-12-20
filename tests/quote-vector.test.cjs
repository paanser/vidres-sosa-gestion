const test = require("node:test"),
  assert = require("node:assert/strict"),
  V = require("../quote-vector.js"),
  { jsPDF } = require("../vendor/jspdf.umd.min.js");
const alu = {
  leaves: 2,
  leafWidthsMm: null,
  topTransom: { heightMm: 150, opening: "tilt" },
  bottomFixedMm: 0,
  leftFixedMm: 100,
  rightFixedMm: 100,
  doorPanelMm: 0,
  leafOpenings: ["turn_left", "slide_right"],
};
const params = {
  circle: { diameterMm: 800 },
  capsule: { orientation: "vertical" },
  arch: { archMode: "semicircle", springHeightMm: 800 },
  rounded: { uniform: true, rTL: 30, rTR: 30, rBR: 30, rBL: 30 },
  trapezoid: {
    slopeMode: "roof",
    align: "center",
    bottomWidthMm: 800,
    topWidthMm: 800,
    leftHeightMm: 500,
    rightHeightMm: 1200,
  },
  l_cut: { corner: "TR", cutWidthMm: 150, cutHeightMm: 220 },
  chamfer: { corner: "BR", cutXMm: 80, cutYMm: 100 },
  notch: { edge: "right", offsetMm: 80, notchDepthMm: 40, notchWidthMm: 80 },
  alu_fixed: { ...alu, leafOpenings: ["fixed", "fixed"] },
  alu_sliding: { ...alu, leafOpenings: ["slide_right", "slide_left"] },
  alu_window: alu,
  alu_door: { ...alu, doorPanelMm: 200 },
};
const spec = (template, extra = {}) => ({
  v: 1,
  family: V.TEMPLATES[template][0],
  template,
  widthMm: 800,
  heightMm: template === "circle" ? 800 : 1200,
  params: { ...params[template], ...extra },
  overrides: null,
});

for (const t of Object.keys(params))
  test("Croquis acotado y PDF nativo: " + t, () => {
    const s = spec(t),
      scene = V.compile(s);
    assert.deepEqual(V.boundingBoxCm(s), {
      wCm: 80,
      hCm: t === "circle" ? 80 : 120,
    });
    const svg = V.toSvg(scene, { title: '"<script>' });
    assert.match(svg, /^<svg .*<\/svg>$/);
    assert.doesNotMatch(svg, /NaN|Infinity|<script/);
    const doc = new jsPDF();
    V.drawPdf(doc, scene, { x: 10, y: 15, w: 64, h: 48 });
    const pdf = Buffer.from(doc.output("arraybuffer")).toString("latin1");
    assert.match(pdf, /^%PDF/);
    assert.doesNotMatch(pdf, /\/Image\b/);
    if (["circle", "capsule", "rounded", "arch"].includes(t)) {
      assert.match(pdf, / c\n/);
      assert.ok(scene.paths[0].some((o) => o.op === "C"));
    }
  });
test("Croquis: geometrías imposibles y propiedades no admitidas", () => {
  for (const s of [
    spec("rounded", { rTL: 401 }),
    spec("notch", { offsetMm: 1180 }),
    spec("l_cut", { cutWidthMm: 800 }),
    spec("arch", { springHeightMm: 0 }),
    { ...spec("arch"), heightMm: 300 },
    spec("alu_window", { leafWidthsMm: [500, 500] }),
    spec("alu_window", { leafOpenings: ["<svg>", "fixed"] }),
    spec("chamfer", { corner: "__proto__" }),
    spec("circle", { html: "<script>" }),
    { ...spec("circle"), overrides: { cutouts: [] } },
    { ...spec("capsule"), widthMm: 11.11 },
  ])
    assert.throws(() => V.validate(s));
});
test("Croquis: arcos rebajados, hojas, aperturas y fijos", () => {
  const arch = V.compile(
    spec("arch", { archMode: "segmental", springHeightMm: 1000 }),
  );
  assert.match(arch.legend.join(" "), /R500/);
  for (const leaves of [1, 2, 3])
    for (const mode of [
      "fixed",
      "turn_left",
      "turn_right",
      "tilt_turn_left",
      "tilt_turn_right",
      "tilt",
      "slide_left",
      "slide_right",
    ]) {
      const scene = V.compile(
        spec("alu_window", {
          leaves,
          leafWidthsMm: Array(leaves).fill(600 / leaves),
          bottomFixedMm: 80,
          leafOpenings: Array(leaves).fill(mode),
        }),
      );
      assert.match(scene.legend.join(" "), /Vista interior/);
      assert.ok(scene.dims.length >= 7);
    }
});

test("Cajón opcional, cotas separadas en SVG y PDF y altura total", () => {
  for (const t of ["alu_fixed", "alu_sliding", "alu_window"]) {
    for (const shutterBoxMm of [0, 50, 150, 185.5, 300, 600]) {
      const s = spec(t, { shutterBoxMm }),
        scene = V.compile(s),
        doc = new jsPDF();
      assert.equal(V.boundingBoxCm(s).hCm, (1200 + shutterBoxMm) / 10);
      V.drawPdf(doc, scene, { x: 10, y: 15, w: 64, h: 48 });
      const svg = V.toSvg(scene),
        pdf = doc.output();
      for (const n of shutterBoxMm
        ? [1200, shutterBoxMm, 1200 + shutterBoxMm]
        : [1200]) {
        const text = String(n).replace(".", ",") + " mm";
        assert.ok(
          (svg.includes(">" + text + "<") && pdf.includes("(" + text + ")")) ||
            scene.legend.includes("Cajón " + text),
        );
      }
      assert.equal(
        scene.rects.some(
          (r) => r.y === -shutterBoxMm && r.height === shutterBoxMm,
        ),
        !!shutterBoxMm,
      );
    }
    for (const shutterBoxMm of [-1, 49.9, 600.1, 150.01, null, "150"])
      assert.throws(() => V.validate(spec(t, { shutterBoxMm })));
  }
  assert.throws(() =>
    V.validate(
      spec("alu_sliding", { leaves: 1, leafOpenings: ["slide_right"] }),
    ),
  );
  assert.throws(() =>
    V.validate(spec("alu_fixed", { leafOpenings: ["fixed", "turn_left"] })),
  );
});

test("Puerta lisa, panel opcional y cajón antiguo ignorado", () => {
  const clear = spec("alu_door", { doorPanelMm: 0, shutterBoxMm: 150 });
  assert.equal(V.boundingBoxCm(clear).hCm, 120);
  assert.doesNotMatch(V.toSvg(V.compile(clear)), /Panel sándwich|1350 mm/);
  const scene = V.compile(
    spec("alu_door", {
      doorPanelMm: 900,
      topTransom: { heightMm: 0, opening: "fixed" },
    }),
  );
  const panel = scene.rects.find((r) => r.height === 900);
  assert.ok(
    scene.dims.some(
      (d) =>
        d.vertical && d.start === panel.y && d.end === panel.y + panel.height,
    ),
  );
  assert.ok(scene.dims.some((d) => d.vertical && d.text === "900"));
  assert.equal(scene.legend.filter((s) => s === "Panel sándwich").length, 1);
  const doc = new jsPDF();
  V.drawPdf(doc, scene, { x: 10, y: 15, w: 70, h: 60 });
  assert.doesNotMatch(doc.output(), /Panel sándwich/);
  assert.throws(() => V.validate(spec("alu_door", { doorPanelMm: 1050 })));
});
test("Carta de aluminio y acabado en SVG y PDF", () => {
  assert.equal(V.ALU_COLORS.length, 19);
  for (const c of V.ALU_COLORS) {
    const scene = V.compile(
      spec("alu_window", { frameColor: c.id, frameFinish: "textured" }),
    );
    assert.ok(V.toSvg(scene).includes(c.hex));
    const doc = new jsPDF();
    const original = doc.setFillColor;
    const colors = [];
    doc.setFillColor = function (color) {
      colors.push(color);
      return original.call(this, color);
    };
    V.drawPdf(doc, scene, { x: 10, y: 15, w: 70, h: 60 });
    assert.ok(colors.includes(c.hex));
    assert.match(scene.legend.join(" "), /Texturado/);
    assert.doesNotMatch(doc.output(), /Vista interior/);
  }
  assert.match(V.toSvg(V.compile(spec("alu_door"))), /#F1F0EA/);
});

test("Privacidad y miniaturas de todas las plantillas", () => {
  for (const t of Object.keys(params)) {
    const s = spec(t),
      clean = V.compile(s, { dimensions: false }),
      thumb = V.compile(s, { thumbnail: true });
    assert.equal(clean.dims.length, 0);
    assert.equal(thumb.legend.length, 0);
    assert.doesNotMatch(V.toSvg(clean), /<text/);
    assert.doesNotMatch(clean.legend.join(" "), /mm|Inicio|R30|Corte|Altos/);
    assert.deepEqual(clean.rects, V.compile(s).rects);
    assert.deepEqual(clean.paths, V.compile(s).paths);
  }
});
test("Reparto, cotas cortas, contraste, cuatro orientaciones", () => {
  const wide = V.compile({
    ...spec("alu_sliding", {
      leftFixedMm: 0,
      rightFixedMm: 0,
      shutterBoxMm: 180,
      frameColor: "ral_9005",
    }),
    widthMm: 3000,
    heightMm: 350,
  });
  assert.ok(wide.legend.includes("Marco 350 mm"));
  assert.ok(wide.rects.some((r) => r.stroke === "#ffffff"));
  const three = V.compile({
    ...spec("alu_fixed", {
      leaves: 3,
      leafOpenings: Array(3).fill("fixed"),
      leftFixedMm: 0,
      rightFixedMm: 0,
    }),
    widthMm: 1000,
  });
  assert.ok(three.legend.includes("3 iguales sobre 1000 mm"));
  for (const corner of ["TL", "TR", "BL", "BR"])
    for (const t of ["l_cut", "chamfer"])
      assert.match(
        V.compile(spec(t, { corner })).legend.join(" "),
        /Esquina .*X .*Y/,
      );
  for (const edge of ["left", "right", "bottom", "top"])
    assert.doesNotMatch(
      V.toSvg(V.compile(spec("notch", { edge, offsetMm: 0 }))),
      /NaN/,
    );
});
