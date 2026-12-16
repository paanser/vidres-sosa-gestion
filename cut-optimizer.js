"use strict";
(() => {
  function assignPieceId(i) {
    let id = "";
    do {
      id = String.fromCharCode(65 + (i % 26)) + id;
      i = Math.floor(i / 26) - 1;
    } while (i >= 0);
    return id;
  }
  const area = (r) => r.w * r.h;
  const normalizeGlassKey = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase() || "vidrio-sin-especificar";
  function integer(v, min, max, label) {
    const n = Number(v);
    if (v === "" || !Number.isInteger(n) || n < min || n > max)
      throw Error(label + " debe estar entre " + min + " y " + max + ".");
    return n;
  }
  const free = (x, y, w, h, stage) => ({ kind: "free", x, y, w, h, stage });
  function split(node, axis, length, sheet) {
    const { x, y, w, h, stage } = node,
      vertical = axis === "V";
    if (length === (vertical ? w : h)) return node;
    const first = free(
      x,
      y,
      vertical ? length : w,
      vertical ? h : length,
      stage + 1,
    );
    const second = vertical
      ? free(x + length, y, w - length, h, stage + 1)
      : free(x, y + length, w, h - length, stage + 1);
    const cut = {
      axis,
      pos: (vertical ? x : y) + length,
      from: vertical ? y : x,
      to: vertical ? y + h : x + w,
      stage,
    };
    Object.assign(node, { kind: "cut", ...cut, first, second });
    sheet.cuts.push(cut);
    sheet.offcuts.push(second);
    return first;
  }
  function pack(pieces, opt, rule) {
    const sheets = [];
    for (const piece of pieces) {
      let best;
      function scan(sheet) {
        for (const node of sheet.offcuts) {
          for (const rotated of opt.allowRotation && piece.w !== piece.h
            ? [false, true]
            : [false]) {
            const w = rotated ? piece.h : piece.w,
              h = rotated ? piece.w : piece.h,
              dx = node.w - w,
              dy = node.h - h;
            if (dx < 0 || dy < 0) continue;
            const score = [
              Math.min(dx, dy),
              area(node) - w * h,
              Math.max(dx, dy),
            ][rule];
            if (!best || score < best.score)
              best = { sheet, node, w, h, dx, dy, rotated, score };
          }
        }
      }
      for (const sheet of sheets) scan(sheet);
      if (!best) {
        const tree = free(opt.trimMm, opt.trimMm, opt.w, opt.h, 1);
        const sheet = { tree, cuts: [], offcuts: [tree], placements: [] };
        sheets.push(sheet);
        scan(sheet);
      }
      const { sheet, node, w, h, dx, dy, rotated } = best;
      sheet.offcuts.splice(sheet.offcuts.indexOf(node), 1);
      const vertical = [
        dx < dy,
        dx >= dy,
        Math.max(w * dy, dx * node.h) >= Math.max(node.w * dy, dx * h),
      ][rule];
      const strip = split(node, vertical ? "V" : "H", vertical ? w : h, sheet);
      const placed = split(
        strip,
        vertical ? "H" : "V",
        vertical ? h : w,
        sheet,
      );
      Object.assign(placed, {
        kind: "piece",
        pieceId: piece.id,
        rotated,
        instanceIndex: piece.instanceIndex,
      });
      sheet.placements.push(placed);
    }
    let usable = 0,
      largest = 0,
      cuts = 0;
    for (const sheet of sheets) {
      cuts += sheet.cuts.length;
      for (const r of sheet.offcuts) {
        r.usable = Math.min(r.w, r.h) >= opt.minSide && area(r) >= opt.minArea;
        if (r.usable) {
          usable += area(r);
          largest = Math.max(largest, area(r));
        }
      }
    }
    return { sheets, score: [sheets.length, -usable, -largest, cuts] };
  }
  function optimize(rows, options = {}) {
    const sheetWidthMm = integer(
        options.sheetWidthMm ?? 3210,
        100,
        10000,
        "Ancho de hoja",
      ),
      sheetHeightMm = integer(
        options.sheetHeightMm ?? 2550,
        100,
        10000,
        "Alto de hoja",
      ),
      trimMm = integer(options.trimMm ?? 0, 0, 100, "Refile");
    const opt = {
      w: sheetWidthMm - 2 * trimMm,
      h: sheetHeightMm - 2 * trimMm,
      trimMm,
      allowRotation: options.allowRotation !== false,
      minSide: options.minOffcutSideMm ?? 300,
      minArea: options.minOffcutAreaMm2 ?? 250000,
    };
    if (Math.min(opt.w, opt.h) <= 0)
      throw Error("El refile consume toda la hoja.");
    const groups = new Map(),
      unplaced = [],
      lines = [];
    let total = 0,
      net = 0;
    for (const [i, row] of rows.entries()) {
      const id = assignPieceId(i),
        w = integer(row.widthMm, 1, 10000, id + " · Ancho"),
        h = integer(row.heightMm, 1, 10000, id + " · Alto"),
        qty = integer(row.qty, 1, 500, id + " · Unidades");
      total += qty;
      if (total > 500) throw Error("Máximo 500 piezas por pedido.");
      const glass = String(row.glass || "Vidrio sin especificar").trim(),
        key = normalizeGlassKey(glass);
      const line = { id, w, h, qty, glass, note: row.note || "" };
      lines.push(line);
      net += area(line) * qty;
      if (
        !(w <= opt.w && h <= opt.h) &&
        !(opt.allowRotation && h <= opt.w && w <= opt.h)
      ) {
        unplaced.push({
          id,
          reason:
            h <= opt.w && w <= opt.h
              ? "Activa el giro de 90° o usa una hoja mayor."
              : "Supera las medidas útiles de la hoja.",
        });
        continue;
      }
      if (!groups.has(key)) groups.set(key, { glass, pieces: [] });
      for (let j = 1; j <= qty; j++)
        groups.get(key).pieces.push({ ...line, instanceIndex: j });
    }
    const sheets = [];
    const longest = (p) => Math.max(p.w, p.h);
    for (const group of groups.values()) {
      let best;
      for (const sort of [
        area,
        longest,
        (p) => p.w + p.h,
        (p) => Math.min(p.w, p.h),
      ]) {
        const sorted = [...group.pieces].sort(
          (a, b) =>
            sort(b) - sort(a) || longest(b) - longest(a) || area(b) - area(a),
        );
        for (let rule = 0; rule < 3; rule++) {
          const trial = pack(sorted, opt, rule);
          const k = best
            ? trial.score.findIndex((v, i) => v !== best.score[i])
            : -1;
          if (!best || (k >= 0 && trial.score[k] < best.score[k])) best = trial;
        }
      }
      // Repack small sheets behind a single primary cut to retain a full strip.
      for (const [index, sheet] of best.sheets.entries()) {
        if (sheet.placements.length > 12) continue;
        const batch = sheet.placements.map((p) =>
          group.pieces.find(
            (v) => v.id === p.pieceId && v.instanceIndex === p.instanceIndex,
          ),
        );
        let bestArea = Math.max(
          0,
          ...sheet.offcuts.filter((r) => r.usable).map(area),
        );
        for (const axis of ["V", "H"]) {
          const vertical = axis === "V",
            limit = vertical ? opt.w : opt.h;
          const sides = new Set(
            batch.flatMap((p) =>
              opt.allowRotation ? [p.w, p.h] : [vertical ? p.w : p.h],
            ),
          );
          const candidates = new Set(sides);
          for (const a of sides) for (const b of sides) candidates.add(a + b);
          for (const length of [...candidates].sort((a, b) => a - b)) {
            const remaining = limit - length,
              amount = remaining * (vertical ? opt.h : opt.w);
            if (
              remaining < opt.minSide ||
              amount <= bestArea ||
              amount < opt.minArea
            )
              continue;
            const small = {
              ...opt,
              w: vertical ? length : opt.w,
              h: vertical ? opt.h : length,
            };
            if (
              batch.some(
                (p) =>
                  !(p.w <= small.w && p.h <= small.h) &&
                  !(opt.allowRotation && p.h <= small.w && p.w <= small.h),
              )
            )
              continue;
            for (let rule = 0; rule < 3; rule++) {
              const trial = pack(batch, small, rule);
              if (trial.sheets.length !== 1) continue;
              const next = trial.sheets[0];
              const full = free(trimMm, trimMm, opt.w, opt.h, 1);
              for (const c of next.cuts) c.stage++;
              function deepen(n) {
                n.stage++;
                if (n.kind === "cut") {
                  deepen(n.first);
                  deepen(n.second);
                }
              }
              deepen(next.tree);
              const outer = { cuts: [], offcuts: [] };
              split(full, axis, length, outer);
              full.first = next.tree;
              outer.offcuts[0].usable = true;
              next.tree = full;
              next.offcuts.push(...outer.offcuts);
              next.cuts.unshift(...outer.cuts);
              best.sheets[index] = next;
              bestArea = amount;
              break;
            }
          }
        }
      }
      best.sheets.sort(
        (a, b) =>
          Math.max(0, ...a.offcuts.filter((r) => r.usable).map(area)) -
          Math.max(0, ...b.offcuts.filter((r) => r.usable).map(area)),
      );
      best.sheets.forEach((s, i) =>
        sheets.push({
          ...s,
          glass: group.glass,
          sheetNumber: i + 1,
          globalSheetNumber: sheets.length + 1,
        }),
      );
    }
    return {
      lines,
      sheets,
      total,
      net,
      unplaced,
      sheetWidthMm,
      sheetHeightMm,
      trimMm,
      allowRotation: opt.allowRotation,
    };
  }
  const api = { optimize, assignPieceId, normalizeGlassKey };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.VSCutOptimizer = api;
})();
