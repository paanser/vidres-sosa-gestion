"use strict";
(() => {
  function normalize(s) {
    return String(s ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/×/g, "x")
      .replace(/\s*([+/])\s*/g, "$1")
      .replace(/\blaminad[oa]\b/g, "laminar")
      .replace(/\bacidado\b/g, "mate")
      .replace(/(\d)mm\b/g, "$1 mm")
      .replace(/[^a-z0-9+/]+/g, " ")
      .trim();
  }
  const words = (s) =>
    normalize(s)
      .split(" ")
      .filter(
        (t) =>
          t.length > 1 &&
          ![
            "de",
            "la",
            "el",
            "para",
            "con",
            "ud",
            "cm",
            "mm",
            "vidrio",
            "cristal",
            "aluminio",
            "retal",
          ].includes(t),
      );
  const spec = (s) =>
    s.match(/\b\d+(?:[+/]\d+)+\b/)?.[0] || s.match(/\b\d{1,2}\b/)?.[0];
  const finishes = [
    "espejo",
    "bronce",
    "gris",
    "parsol",
    "mate",
    "templado",
    "incoloro",
    "bajo emisivo",
    "blanco",
    "negro",
    "verde",
    "azul",
    "transparente",
    "satinado",
    "plata",
    "rojo",
  ];
  function compatible(line, item, glass) {
    const ref = normalize(line.reference || line.materialSnapshot?.reference);
    const a = normalize(
      [
        line.glass,
        glass && !spec(normalize(line.glass)) ? line.thickness : "",
        line.description,
        line.materialSnapshot?.name,
        line.color,
        line.finish,
        ref,
      ].join(" "),
    );
    const b = normalize(
      [item.descripcion, item.grosor_o_serie, item.acabado_color].join(" "),
    );
    const has = (s, t) => (" " + s + " ").includes(" " + t + " ");
    if (finishes.some((t) => has(a, t) !== has(b, t))) return false;
    if (glass) {
      if (
        spec(a) !== spec(b) ||
        (line.doubleGlazing && !spec(a)?.includes("/"))
      )
        return false;
      const family = (s) =>
        s.includes("+") || has(s, "laminar")
          ? "laminar"
          : s.includes("/") || has(s, "camara")
            ? "camara"
            : has(s, "espejo")
              ? "espejo"
              : "simple";
      if (family(a) !== family(b)) return false;
      return !!spec(a) || (!!a && a === b);
    }
    if (ref && has(b, ref)) return true;
    const tokens = words(a);
    return (
      !!tokens.length &&
      (a === b ||
        (new Set(tokens.filter((t) => has(b, t))).size >= 2 &&
          tokens.filter((t) => /\d/.test(t)).every((t) => has(b, t)) &&
          words(b)
            .filter((t) => /\d/.test(t))
            .every((t) => has(a, t))))
    );
  }
  function findMatches(line, items) {
    const glass = !line.kind || line.kind === "glass",
      aluminum = line.kind === "aluminum";
    const cats = glass
      ? ["vidrio"]
      : aluminum
        ? ["aluminio"]
        : line.kind === "material"
          ? [
              "herraje",
              "otro",
              ...(/perfil|gu[ií]a/i.test(line.description) ? ["aluminio"] : []),
            ]
          : line.kind === "concept"
            ? ["herraje", "otro", "aluminio"]
            : [];
    const measure = String(line.description || "").match(
      /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)\b/i,
    );
    const side = (axis, key, index) =>
      Number(line.vectorSpec?.[axis]) ||
      Number(line[key]) * 10 ||
      (measure
        ? Number(measure[index].replace(",", ".")) *
          (measure[3].toLowerCase() === "cm" ? 10 : 1)
        : 0);
    const w = side("widthMm", "w", 1),
      h = side("heightMm", "h", 2);
    if (glass && !(w > 0 && h > 0)) return [];
    const matches = [];
    for (const item of items) {
      if (
        item.estado !== "disponible" ||
        !(item.cantidad >= 1) ||
        !cats.includes(item.categoria) ||
        !compatible(
          measure
            ? { ...line, description: line.description.replace(measure[0], "") }
            : line,
          item,
          glass,
        )
      )
        continue;
      const x = item.ancho_mm,
        y = item.alto_mm;
      const measured = w > 0 && h > 0;
      if ((w || h) && !measured) continue;
      if (!measured && item.categoria === "aluminio" && (x || y)) continue;
      const direct = x >= w && y >= h,
        rotated = measured && !direct && x >= h && y >= w;
      if (measured && !direct && !rotated) continue;
      const waste = measured ? x * y - w * h : 0;
      // Las unidades de cámara y el vidrio templado solo sirven a medida exacta.
      if (
        glass &&
        waste &&
        (line.doubleGlazing ||
          /templado|camara|\d\/\d/.test(
            normalize(
              [item.descripcion, item.grosor_o_serie, item.acabado_color].join(
                " ",
              ),
            ),
          ))
      )
        continue;
      matches.push({
        item,
        rotated,
        waste,
        type: !measured ? "reference" : waste === 0 ? "exact" : "cuttable",
        saving:
          item.valor_estimado == null
            ? null
            : item.valor_estimado * (measured ? (w * h) / (x * y) : 1),
      });
    }
    return matches.sort((a, b) => a.waste - b.waste);
  }
  const api = { findMatches, normalize };
  if (typeof module !== "undefined") module.exports = api;
  else window.VSStockMatching = api;
})();
