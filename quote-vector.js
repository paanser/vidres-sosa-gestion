"use strict";
(() => {
  const ALU_COLORS = [
    {
      id: "ral_9016",
      code: "RAL 9016",
      name: "Blanco Tráfico",
      hex: "#F1F0EA",
    },
    { id: "ral_9010", code: "RAL 9010", name: "Blanco Puro", hex: "#F4F2E8" },
    {
      id: "ral_7016",
      code: "RAL 7016",
      name: "Gris Antracita",
      hex: "#383E42",
    },
    { id: "ral_7012", code: "RAL 7012", name: "Gris Basalto", hex: "#4E5451" },
    { id: "ral_7022", code: "RAL 7022", name: "Gris Umbra", hex: "#4B4D46" },
    {
      id: "ral_7035",
      code: "RAL 7035",
      name: "Gris Perla / Luminoso",
      hex: "#CBD0CC",
    },
    {
      id: "ral_9006",
      code: "RAL 9006",
      name: "Aluminio Blanco / Plata",
      hex: "#A1A1A0",
    },
    { id: "ral_9005", code: "RAL 9005", name: "Negro Intenso", hex: "#18191B" },
    { id: "ral_9011", code: "RAL 9011", name: "Negro Grafito", hex: "#27292B" },
    { id: "ral_1015", code: "RAL 1015", name: "Marfil Claro", hex: "#E6D2B5" },
    { id: "ral_8014", code: "RAL 8014", name: "Marrón Sepia", hex: "#4A3526" },
    {
      id: "ral_8017",
      code: "RAL 8017",
      name: "Marrón Chocolate",
      hex: "#442F29",
    },
    { id: "ral_6005", code: "RAL 6005", name: "Verde Musgo", hex: "#114232" },
    { id: "ral_6009", code: "RAL 6009", name: "Verde Abeto", hex: "#27352A" },
    { id: "ral_5010", code: "RAL 5010", name: "Azul Genciana", hex: "#0E4275" },
    {
      id: "anod_plata",
      code: "Anodizado",
      name: "Plata Natural",
      hex: "#C0C5C9",
    },
    { id: "anod_bronce", code: "Anodizado", name: "Bronce", hex: "#7A634E" },
    {
      id: "madera_roble",
      code: "Madera",
      name: "Roble Dorado",
      hex: "#A66E38",
    },
    { id: "madera_nogal", code: "Madera", name: "Nogal", hex: "#5C3A21" },
  ].map((c) => ({ ...c, strokeHex: "#1e293b" }));
  const FINISHES = { matte: "Mate", gloss: "Brillo", textured: "Texturado" };
  const frameColor = (p) =>
    ALU_COLORS.find((c) => c.id === (p.frameColor ?? "ral_9016"));
  // Los croquis antiguos de puerta podían llevar cajón. Se ignora sin modificar el original.
  const shutter = (s) =>
    s.template === "alu_door" ? 0 : s.params.shutterBoxMm || 0;
  const TEMPLATES = {
    circle: ["mirror", "Redondo"],
    capsule: ["mirror", "Cápsula"],
    arch: ["mirror", "Arco"],
    rounded: ["mirror", "Puntas romas"],
    trapezoid: ["mirror", "Trapecio"],
    l_cut: ["glass", "Escuadra L"],
    chamfer: ["glass", "Chaflán"],
    notch: ["glass", "Cajeado"],
    alu_fixed: ["aluminum", "Marco fijo"],
    alu_sliding: ["aluminum", "Corredera"],
    alu_window: ["aluminum", "Oscilobatiente / Practicable"],
    alu_door: ["aluminum", "Puerta"],
  };
  const openings = [
    "fixed",
    "turn_left",
    "turn_right",
    "tilt_turn_left",
    "tilt_turn_right",
    "tilt",
    "slide_left",
    "slide_right",
  ];
  const corners = ["TL", "TR", "BR", "BL"];
  const mm = (n) =>
    Number.isFinite(n) && n >= 0 && n <= 1000000 && Number.isInteger(n * 10);
  function validate(s) {
    const check = (ok, message = "Revisa los parámetros del croquis.") => {
      if (!ok) throw Error(message);
    };
    const keys = (obj, allowed) =>
      check(
        obj &&
          typeof obj === "object" &&
          !Array.isArray(obj) &&
          Object.keys(obj).every((k) => allowed.split(" ").includes(k)),
      );
    keys(s, "v family template widthMm heightMm params overrides");
    const { template: t, family, widthMm: w, heightMm: h, params: p } = s;
    check(
      s.v === 1 &&
        s.overrides == null &&
        typeof t === "string" &&
        Object.hasOwn(TEMPLATES, t) &&
        TEMPLATES[t][0] === family,
    );
    check(
      mm(w) && mm(h) && w > 0 && h > 0,
      "Introduce medidas positivas con precisión de 0,1 mm.",
    );
    const positive = (n) => mm(n) && n > 0;
    switch (t) {
      case "circle":
        keys(p, "diameterMm");
        check(
          p.diameterMm === w && w === h,
          "El diámetro debe coincidir con ambos lados.",
        );
        break;
      case "capsule":
        keys(p, "orientation");
        check(
          p.orientation === "vertical"
            ? h >= w
            : p.orientation === "horizontal" && w >= h,
          "La orientación no coincide con el lado largo.",
        );
        break;
      case "arch": {
        keys(p, "archMode springHeightMm");
        const rise = h - p.springHeightMm;
        check(
          mm(p.springHeightMm) &&
            rise > 0 &&
            (p.archMode === "semicircle"
              ? Math.abs(rise - w / 2) < 1e-7
              : p.archMode === "segmental" && rise <= w / 2 + 1e-7),
          "Revisa el arranque. La flecha debe ser positiva y como máximo la mitad del ancho.",
        );
        break;
      }
      case "rounded":
        keys(p, "uniform rTL rTR rBR rBL");
        check(
          typeof p.uniform === "boolean" &&
            corners.every(
              (c) =>
                mm(p["r" + c]) &&
                p["r" + c] <= Math.min(w, h) / 2 &&
                (!p.uniform || p["r" + c] === p.rTL),
            ),
          "Cada radio debe caber en la mitad del lado menor.",
        );
        break;
      case "trapezoid":
        keys(
          p,
          "slopeMode bottomWidthMm topWidthMm leftHeightMm rightHeightMm align",
        );
        check(
          ["left", "center", "right"].includes(p.align) &&
            p.bottomWidthMm === w &&
            positive(p.leftHeightMm) &&
            positive(p.rightHeightMm) &&
            Math.max(p.leftHeightMm, p.rightHeightMm) === h &&
            (p.slopeMode === "roof"
              ? p.topWidthMm === w
              : p.slopeMode === "top_base" &&
                positive(p.topWidthMm) &&
                p.topWidthMm <= w &&
                p.leftHeightMm === p.rightHeightMm),
          "Revisa las bases y alturas del trapecio.",
        );
        break;
      case "l_cut":
      case "chamfer": {
        const l = t === "l_cut";
        keys(p, l ? "corner cutWidthMm cutHeightMm" : "corner cutXMm cutYMm");
        const x = l ? p.cutWidthMm : p.cutXMm,
          y = l ? p.cutHeightMm : p.cutYMm;
        check(
          corners.includes(p.corner) &&
            positive(x) &&
            positive(y) &&
            x < w &&
            y < h,
          "El recorte debe ser menor que la pieza.",
        );
        break;
      }
      case "notch": {
        keys(p, "edge offsetMm notchWidthMm notchDepthMm");
        const horizontal = ["top", "bottom"].includes(p.edge);
        check(
          (horizontal || ["left", "right"].includes(p.edge)) &&
            mm(p.offsetMm) &&
            positive(p.notchWidthMm) &&
            positive(p.notchDepthMm) &&
            p.offsetMm + p.notchWidthMm <= (horizontal ? w : h) + 1e-7 &&
            p.notchDepthMm < (horizontal ? h : w),
          "El cajeado debe quedar dentro del borde.",
        );
        break;
      }
      default: {
        keys(
          p,
          "leaves leafWidthsMm topTransom bottomFixedMm leftFixedMm rightFixedMm doorPanelMm leafOpenings shutterBoxMm frameColor frameFinish",
        );
        keys(p.topTransom, "heightMm opening");
        check(
          (p.frameColor === undefined ||
            (typeof p.frameColor === "string" && frameColor(p))) &&
            (p.frameFinish === undefined ||
              (typeof p.frameFinish === "string" &&
                Object.hasOwn(FINISHES, p.frameFinish))),
          "Selecciona un color y acabado válidos.",
        );
        const n = p.leaves;
        const box = p.shutterBoxMm;
        check(
          t !== "alu_door" ||
            p.frameColor === undefined ||
            box === undefined ||
            box === 0,
          "La puerta no admite cajón de persiana.",
        );
        check(
          box === undefined ||
            box === 0 ||
            (mm(box) && box >= 50 && box <= 600),
          "El alto del cajón debe estar entre 50 y 600 mm, con precisión de 0,1 mm.",
        );
        check(
          t !== "alu_sliding" || n >= 2,
          "La corredera necesita dos o tres hojas.",
        );
        check(
          [1, 2, 3].includes(n) &&
            Array.isArray(p.leafOpenings) &&
            p.leafOpenings.length === n &&
            p.leafOpenings.every(
              (o) =>
                openings.includes(o) && (t !== "alu_fixed" || o === "fixed"),
            ) &&
            ["fixed", "tilt"].includes(p.topTransom.opening),
        );
        check(
          [
            p.leftFixedMm,
            p.rightFixedMm,
            p.bottomFixedMm,
            p.doorPanelMm,
            p.topTransom.heightMm,
          ].every(mm) &&
            (t === "alu_door" ? p.bottomFixedMm === 0 : p.doorPanelMm === 0),
        );
        const inner = w - p.leftFixedMm - p.rightFixedMm;
        check(
          inner > 1e-7 &&
            h - p.topTransom.heightMm - p.bottomFixedMm - p.doorPanelMm > 1e-7,
          "Los fijos y el panel sándwich deben dejar espacio para el vidrio.",
        );
        const widths = p.leafWidthsMm;
        check(
          widths === null ||
            (Array.isArray(widths) &&
              widths.length === n &&
              widths.every(positive) &&
              Math.abs(widths.reduce((a, b) => a + b, 0) - inner) < 1e-7),
          "La suma de las hojas debe coincidir con el hueco central.",
        );
      }
    }
    return true;
  }
  function boundingBoxCm(s) {
    validate(s);
    return {
      wCm: s.widthMm / 10,
      hCm: Math.round((s.heightMm + shutter(s)) * 10) / 100,
    };
  }
  const fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");
  function compile(s, { dimensions = true, thumbnail = false } = {}) {
    validate(s);
    const { template: t, params: p, widthMm: w, heightMm: h } = s;
    // El marco conserva el origen. El cajón ocupa las ordenadas negativas.
    const box = shutter(s),
      total = h + box;
    const u = Math.max(w, total) / 100,
      paths = [],
      rects = [],
      lines = [],
      dims = [],
      labels = [];
    const line = (x, y, X, Y, dash = false, weight = 0.45) =>
      lines.push({ x, y, X, Y, dash, weight });
    const rect = (x, y, width, height, fill = "#eef7f4") =>
      rects.push({ x, y, width, height, fill });
    const path = [];
    const add = (op, ...pts) => path.push({ op, pts });
    const polygon = (points) =>
      points.forEach(([x, y], i) => add(i ? "L" : "M", x, y));
    // Piecewise circular arcs, each spanning at most a quadrant.
    function arc(cx, cy, r, start, end) {
      const count = Math.ceil(Math.abs(end - start) / (Math.PI / 2)),
        step = (end - start) / count;
      for (let i = 0; i < count; i++) {
        const a = start + i * step,
          b = a + step,
          k = (4 / 3) * Math.tan(step / 4);
        const x = Math.cos(a),
          y = Math.sin(a),
          X = Math.cos(b),
          Y = Math.sin(b);
        add(
          "C",
          cx + r * (x - k * y),
          cy + r * (y + k * x),
          cx + r * (X + k * Y),
          cy + r * (Y - k * X),
          cx + r * X,
          cy + r * Y,
        );
      }
    }
    const pi = Math.PI;
    const notes = [],
      legend = [];
    const sides = {
      left: "izquierda",
      right: "derecha",
      center: "centrada",
      top: "superior",
      bottom: "inferior",
    };
    const cornersText = {
      TL: "superior izquierda",
      TR: "superior derecha",
      BL: "inferior izquierda",
      BR: "inferior derecha",
    };
    // Put small partial dimensions in the legend when there is no space between ticks.
    function partial(vertical, start, end, value = end - start) {
      if (end - start < 0.001) return;
      const text = fmt(value);
      dims.push({
        vertical,
        start,
        end,
        offset: (vertical ? w : h) + 9 * u,
        text: end - start >= (text.length * 3.9 + 3) * u ? text : "",
      });
    }
    if (["circle", "capsule", "rounded"].includes(t)) {
      const [a, b, c, d] = corners.map((k) =>
        t === "rounded" ? p["r" + k] : Math.min(w, h) / 2,
      );
      add("M", a, 0);
      add("L", w - b, 0);
      arc(w - b, b, b, -pi / 2, 0);
      add("L", w, h - c);
      arc(w - c, h - c, c, 0, pi / 2);
      add("L", d, h);
      arc(d, h - d, d, pi / 2, pi);
      add("L", 0, a);
      arc(a, a, a, pi, pi * 1.5);
      if (t === "rounded")
        notes.push(
          p.uniform
            ? "4 × R" + fmt(a)
            : "Radios sup. izq./der. " +
                fmt(a) +
                " / " +
                fmt(b) +
                " · inf. izq./der. " +
                fmt(d) +
                " / " +
                fmt(c),
        );
      if (t === "capsule") notes.push("R" + fmt(a));
    } else if (t === "arch") {
      const f = h - p.springHeightMm,
        r = (w * w) / (8 * f) + f / 2,
        angle = 2 * Math.atan((2 * f) / w);
      add("M", 0, h);
      add("L", 0, f);
      arc(w / 2, r, r, -pi / 2 - angle, -pi / 2 + angle);
      add("L", w, h);
      partial(true, f, h);
      notes.push("Arranque " + fmt(p.springHeightMm) + " · R" + fmt(r));
    } else if (t === "trapezoid") {
      const x =
        (w - p.topWidthMm) * { left: 0, center: 0.5, right: 1 }[p.align];
      polygon([
        [0, h],
        [x, h - p.leftHeightMm],
        [x + p.topWidthMm, h - p.rightHeightMm],
        [w, h],
      ]);
      notes.push(
        p.slopeMode === "roof"
          ? "Alto máximo " +
              fmt(h) +
              " · Izq. " +
              fmt(p.leftHeightMm) +
              " · Der. " +
              fmt(p.rightHeightMm)
          : "Base superior " + fmt(p.topWidthMm) + " · " + sides[p.align],
      );
    } else if (t === "notch") {
      const { edge, offsetMm: a, notchWidthMm: b, notchDepthMm: d } = p;
      const side = edge === "left" || edge === "right",
        W = side ? h : w,
        H = side ? w : h;
      polygon(
        [
          ...(a ? [[0, 0]] : []),
          ...(a ? [[a, 0]] : []),
          [a, d],
          [a + b, d],
          ...(a + b < W
            ? [
                [a + b, 0],
                [W, 0],
              ]
            : []),
          [W, H],
          [0, H],
        ].map(([x, y]) =>
          side
            ? [edge === "right" ? w - y : y, x]
            : [x, edge === "bottom" ? h - y : y],
        ),
      );
      partial(side, 0, a);
      partial(side, a, a + b);
      const far = edge === "bottom" || edge === "right";
      partial(!side, far ? H - d : 0, far ? H : d);
      notes.push(
        "Borde " +
          sides[edge] +
          " · Inicio " +
          fmt(a) +
          " · Boca " +
          fmt(b) +
          " × " +
          fmt(d),
      );
    } else if (t === "chamfer" || t === "l_cut") {
      const x = p.cutXMm ?? p.cutWidthMm,
        y = p.cutYMm ?? p.cutHeightMm;
      polygon(
        [
          [x, 0],
          [w, 0],
          [w, h],
          [0, h],
          [0, y],
          ...(t === "l_cut" ? [[x, y]] : []),
        ].map(([a, b]) => [
          p.corner.endsWith("R") ? w - a : a,
          p.corner.startsWith("B") ? h - b : b,
        ]),
      );
      const dx = p.corner.endsWith("R") ? w - x : x,
        dy = p.corner.startsWith("B") ? h - y : y;
      partial(false, 0, dx);
      partial(false, dx, w);
      partial(true, 0, dy);
      partial(true, dy, h);
      notes.push(
        "Esquina " +
          cornersText[p.corner] +
          " · X " +
          fmt(x) +
          " · Y " +
          fmt(y),
      );
      if (t === "l_cut") notes.push("Resto " + fmt(w - x) + " × " + fmt(h - y));
    } else {
      const {
          leftFixedMm: L,
          rightFixedMm: R,
          bottomFixedMm: B,
          doorPanelMm: D,
        } = p,
        T = p.topTransom.heightMm;
      const W = w - L - R,
        H = h - T - B;
      const widths = p.leafWidthsMm || Array(p.leaves).fill(W / p.leaves);
      if (box) {
        rect(0, -box, w, box, "#e1ebe7");
        const bands = Math.min(5, Math.max(1, Math.floor(box / (1.6 * u))));
        for (let i = 1; i < bands; i++)
          line(0, (-box * i) / bands, w, (-box * i) / bands, false, 0.18);
        dims.push(
          {
            vertical: true,
            start: -box,
            end: 0,
            offset: -7 * u,
            text: fmt(box) + " mm",
          },
          {
            vertical: true,
            start: -box,
            end: h,
            offset: -18 * u,
            text: fmt(total) + " mm",
          },
        );
      }
      const color = frameColor(p);
      const channels = color.hex
        .match(/[\dA-F]{2}/gi)
        .map((v) => parseInt(v, 16));
      const innerStroke =
        channels.reduce((n, v) => n + v, 0) < 410 ? "#ffffff" : "#1e293b";
      const panelSpans = [];
      rect(0, 0, w, h, color.hex);
      function pane(x, y, a, b, opening, panel = 0) {
        if (!a || !b) return;
        const m = Math.min(1.6 * u, a / 10, (b - panel) / 10);
        rect(x + m, y + m, a - 2 * m, b - 2 * m, color.hex);
        rects.at(-1).stroke = innerStroke;
        const inset = opening === "fixed" ? m : 2 * m;
        x += inset;
        y += inset;
        a -= 2 * inset;
        b -= 2 * inset;
        if (!panel) rect(x, y, a, b);
        if (panel) {
          const bar = Math.min(m, (b - panel) / 4);
          rect(x, y, a, b - panel - bar);
          rect(x, y + b - panel - bar, a, bar, color.hex);
          const tint = color.hex.replace(/[0-9A-F]{2}/g, (pair) =>
            Math.round(191 + parseInt(pair, 16) / 4).toString(16),
          );
          rect(x, y + b - panel, a, panel, tint);
          panelSpans.push([y, y + b - panel - bar, y + b - panel, y + b]);
          b -= panel + bar;
        }
        const X = x + a,
          Y = y + b,
          cx = x + a / 2,
          cy = y + b / 2;
        const left = opening.endsWith("left");
        if (opening === "fixed") {
          line(cx - m, cy, cx + m, cy);
          line(cx, cy - m, cx, cy + m);
        }
        if (opening.includes("turn")) {
          const hinge = left ? x : X,
            handle = left ? X : x;
          line(hinge, y, handle, cy, true);
          line(hinge, Y, handle, cy, true);
          const grip = handle + (left ? -1 : 1) * m * 1.6;
          line(handle, cy, grip, cy, false, 0.9);
          line(grip, cy - m, grip, cy + m, false, 1.15);
        }
        if (opening.startsWith("tilt")) {
          line(x, Y, cx, y, true);
          line(X, Y, cx, y, true);
          if (opening === "tilt") line(cx - m, y, cx + m, y, false, 1.25);
        }
        if (opening.startsWith("slide")) {
          const dx = (left ? -1 : 1) * a * 0.26;
          line(cx - dx, cy, cx + dx, cy);
          for (const sign of [-1, 1])
            line(
              cx + dx,
              cy,
              cx + dx * 0.5,
              cy +
                sign *
                  Math.min(
                    b * 0.25,
                    Math.abs(dx),
                    Math.max(u, Math.min(b * 0.18, Math.abs(dx) * 0.4)),
                  ),
            );
        }
      }
      pane(0, 0, w, T, p.topTransom.opening);
      pane(0, h - B, w, B, "fixed");
      pane(0, T, L, H, "fixed");
      pane(w - R, T, R, H, "fixed");
      let x = L;
      widths.forEach((v, i) => {
        pane(x, T, v, H, p.leafOpenings[i], D);
        x += v;
      });
      function divisions(parts, vertical) {
        parts = parts.filter(Boolean);
        if (parts.length < 2) return;
        let at = 0;
        const small =
          !(vertical && D) &&
          parts.some((n) => n < (fmt(n).length * 3.9 + 3) * u);
        for (const n of parts) {
          dims.push({
            vertical,
            start: at,
            end: at + n,
            offset: vertical ? w + 9 * u : h + 9 * u,
            text: small ? "" : fmt(n),
            size:
              vertical && D
                ? Math.min(6.6 * u, n / (fmt(n).length * 0.68 + 1))
                : undefined,
          });
          at += n;
        }
        if (small)
          notes.push(
            (vertical ? "Altos " : "Anchos ") + parts.map(fmt).join(" + "),
          );
      }
      if (
        !p.leafWidthsMm &&
        p.leaves > 1 &&
        Math.abs(Math.round((W * 10) / p.leaves) * p.leaves - W * 10) > 1e-6
      ) {
        notes.push(p.leaves + " iguales sobre " + fmt(W) + " mm");
        divisions([L, W, R], false);
      } else divisions([L, ...widths, R], false);
      if (D) {
        const [a, b, c, d] = panelSpans[0];
        legend.push("Panel sándwich");
        for (const [start, end] of [
          [0, T],
          [a, b],
          [c, d],
        ])
          partial(true, start, end);
        notes.push(
          "Vidrio visible " + fmt(b - a) + " mm · Panel " + fmt(D) + " mm",
        );
      } else divisions([T, H, B], true);
      const names = {
        fixed: "fija",
        turn_left: "practicable izq.",
        turn_right: "practicable der.",
        tilt_turn_left: "oscilobatiente izq.",
        tilt_turn_right: "oscilobatiente der.",
        tilt: "abatible",
        slide_left: "corredera izq.",
        slide_right: "corredera der.",
      };
      legend.push(
        "Hojas de izquierda a derecha: " +
          p.leafOpenings.map((v) => names[v]).join(" / "),
      );
      legend.unshift(
        "Vista interior · " +
          color.code +
          " " +
          color.name +
          (p.frameFinish ? " (" + FINISHES[p.frameFinish] + ")" : ""),
      );
    }
    if (path.length) {
      add("Z");
      paths.push(path);
    }
    dims.push({
      start: 0,
      end: w,
      offset: -box - 7 * u,
      text: (t === "circle" ? "Ø " : "") + fmt(w) + " mm",
    });
    if (t === "trapezoid" && p.slopeMode === "roof") {
      dims.push({
        vertical: true,
        start: h - p.leftHeightMm,
        end: h,
        offset: -7 * u,
        text: fmt(p.leftHeightMm) + " mm",
      });
      partial(true, h - p.rightHeightMm, h);
    } else if (t !== "circle")
      dims.push({
        vertical: true,
        start: 0,
        end: h,
        offset: -7 * u,
        text: fmt(h) + " mm",
      });
    // Las cotas cortas se leen en la leyenda, nunca fuera de su tramo.
    for (const d of dims) {
      if (!d.text) continue;
      if (!d.vertical && d.offset < 0 && w < (d.text.length * 4 + 2) * u) {
        notes.push("Ancho " + d.text);
        d.text = "";
      } else if (
        d.vertical &&
        d.offset < 0 &&
        box &&
        d.offset === -7 * u &&
        d.end - d.start < (d.text.length * 4 + 2) * u
      ) {
        notes.push((d.start < 0 ? "Cajón " : "Marco ") + d.text);
        d.text = "";
      } else if (
        d.vertical &&
        d.offset < 0 &&
        d.end - d.start < (d.text.length * 4 + 2) * u
      ) {
        notes.push((box ? "Total " : "Alto ") + d.text);
        d.text = "";
      }
    }
    if (!dimensions || thumbnail) dims.length = 0;
    else legend.push(...notes);
    if (thumbnail) legend.length = 0;
    const lower = dims.some((d) => !d.vertical && d.offset > 0) ? 20 : 9;
    const view = dims.length
      ? [
          -(box ? 29 : 18) * u,
          -box - 18 * u,
          w + (box ? 47 : 36) * u,
          total + (lower + 20) * u,
        ]
      : [-2 * u, -box - 2 * u, w + 4 * u, total + 4 * u];
    return {
      legend,
      view,
      stroke: s.family === "aluminum" ? frameColor(p).strokeHex : ink,
      paths,
      lines,
      rects,
      dims,
      labels,
      u,
    };
  }

  // Both renderers use the same millimetre geometry, ticks and label anchors.
  function paint(scene, pen) {
    const { u } = scene;
    scene.paths.forEach((p) => pen.path(p));
    scene.rects.forEach((r) => pen.rect(r));
    scene.lines.forEach((l) =>
      pen.line(l.x, l.y, l.X, l.Y, l.weight * u, l.dash),
    );
    for (const {
      start,
      end,
      offset,
      vertical,
      text,
      anchor,
      size,
    } of scene.dims) {
      const stroke = (a, b, c, d) =>
        vertical
          ? pen.line(b, a, d, c, 0.32 * u)
          : pen.line(a, b, c, d, 0.32 * u);
      stroke(start, offset, end, offset);
      for (const n of [start, end])
        stroke(n - u, offset + u, n + u, offset - u);
      if (text) {
        const mid = anchor ?? (start + end) / 2;
        pen.text(
          text,
          vertical ? offset - 4.5 * u : mid,
          vertical ? mid : offset - 4.5 * u,
          size ?? 6.6 * u,
          vertical,
        );
      }
    }
    for (const l of scene.labels)
      pen.text(
        l.text,
        l.x,
        l.y,
        l.size ?? Math.min(6.2, 184 / l.text.length) * u,
        false,
      );
  }
  const ink = "#134e3b";
  function toSvg(scene, opts = {}) {
    const svg = [];
    const safe = (text) =>
      String(text)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    paint(scene, {
      path: (p) =>
        svg.push(
          `<path d="${p.map(({ op, pts }) => op + pts.join(" ")).join(" ")}" fill="#eef7f4"/>`,
        ),
      rect: (r) =>
        svg.push(
          `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" fill="${r.fill}" stroke="${r.stroke || scene.stroke}"/>`,
        ),
      line: (x, y, X, Y, size, dash) =>
        svg.push(
          `<line x1="${x}" y1="${y}" x2="${X}" y2="${Y}" stroke-width="${size}" ${dash ? 'stroke-dasharray="' + 2 * scene.u + " " + scene.u + '"' : ""}/>`,
        ),
      text: (text, x, y, size, vertical) =>
        svg.push(
          `<text transform="translate(${x} ${y}) rotate(${vertical ? -90 : 0})" fill="${ink}" stroke="none" text-anchor="middle" dominant-baseline="central" font-family="Arial,sans-serif" font-size="${size}" font-weight="600">${safe(text)}</text>`,
        ),
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${safe(opts.title || "Croquis acotado")}" viewBox="${scene.view.join(" ")}" stroke="${scene.stroke}" stroke-width="${0.6 * scene.u}" stroke-linejoin="round">${svg.join("")}</svg>`;
  }
  function drawPdf(doc, scene, box) {
    const [x, y, w, h] = scene.view,
      k = Math.min(box.w / w, box.h / h);
    const X = (v) => box.x + (box.w - w * k) / 2 + (v - x) * k,
      Y = (v) => box.y + (box.h - h * k) / 2 + (v - y) * k;
    const font = doc.getFont(),
      size = doc.getFontSize(),
      color = doc.getTextColor();
    doc.saveGraphicsState();
    try {
      doc
        .setDrawColor(scene.stroke)
        .setTextColor(ink)
        .setLineWidth(0.6 * scene.u * k)
        .setFont("helvetica", "bold");
      paint(scene, {
        path: (p) =>
          doc
            .setFillColor("#eef7f4")
            .path(
              p.map(({ op, pts }) => ({
                op: op === "Z" ? "h" : op.toLowerCase(),
                c: pts.map((v, i) => (i % 2 ? Y(v) : X(v))),
              })),
            )
            .fillStroke(),
        rect: (r) =>
          doc
            .setDrawColor(r.stroke || scene.stroke)
            .setFillColor(r.fill)
            .rect(X(r.x), Y(r.y), k * r.width, k * r.height, "FD"),
        line: (a, b, c, d, width, dash) => {
          doc.setDrawColor(scene.stroke);
          if (dash) doc.setLineDashPattern([2 * scene.u * k, scene.u * k], 0);
          doc.setLineWidth(width * k).line(X(a), Y(b), X(c), Y(d));
          if (dash) doc.setLineDashPattern([], 0);
        },
        text: (text, a, b, s, vertical) => {
          doc.setFontSize((s * k * 72) / 25.4);
          const half = doc.getTextWidth(text) / 2;
          doc.text(
            text,
            X(a) + (vertical ? s * k * 0.32 : -half),
            Y(b) + (vertical ? half : s * k * 0.32),
            { angle: vertical ? 90 : 0 },
          );
        },
      });
    } finally {
      doc.restoreGraphicsState();
      doc
        .setFont(font.fontName, font.fontStyle)
        .setFontSize(size)
        .setTextColor(color);
    }
  }
  const api = {
    ALU_COLORS,
    FINISHES,
    frameColor,
    TEMPLATES,
    validate,
    boundingBoxCm,
    compile,
    toSvg,
    drawPdf,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.VSQuoteVector = api;
})();
