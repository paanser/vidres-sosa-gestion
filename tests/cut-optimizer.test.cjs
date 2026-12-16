const test = require("node:test"),
  assert = require("node:assert/strict");
const { optimize, assignPieceId } = require("../cut-optimizer.js");
const row = (widthMm, heightMm, qty = 1, glass = "4+4") => ({
  widthMm,
  heightMm,
  qty,
  glass,
});
test("Pedido PETER: particiones guillotina y conservación de superficie", () => {
  const rows = [
    row(1355, 2008, 2),
    row(1355, 731, 2),
    row(1086, 731),
    row(905, 1912),
  ];
  const r = optimize(rows);
  assert.equal(r.sheets.length, 2);
  assert.equal(r.total, 6);
  assert.deepEqual(r.unplaced, []);
  function verify(n, x, y, w, h) {
    assert.deepEqual([n.x, n.y, n.w, n.h], [x, y, w, h]);
    if (n.kind !== "cut") return;
    const v = n.axis === "V",
      k = n.pos - (v ? x : y);
    assert.ok(k > 0 && k < (v ? w : h));
    assert.deepEqual([n.from, n.to], v ? [y, y + h] : [x, x + w]);
    verify(n.first, x, y, v ? k : w, v ? h : k);
    verify(
      n.second,
      v ? x + k : x,
      v ? y : y + k,
      v ? w - k : w,
      v ? h : h - k,
    );
  }
  for (const s of r.sheets) verify(s.tree, 0, 0, 3210, 2550);
  assert.ok(r.sheets[1].offcuts.some((o) => o.usable && o.w * o.h > 2500000));
  assert.deepEqual(optimize(rows), r);
});
test("Giro, agrupación, refile y límites", () => {
  assert.equal(
    optimize([row(1300, 2700)]).sheets[0].placements[0].rotated,
    true,
  );
  assert.equal(
    optimize([row(1300, 2700)], { allowRotation: false }).unplaced.length,
    1,
  );
  assert.equal(optimize([row(3210, 2550)]).sheets[0].cuts.length, 0);
  assert.equal(optimize([row(3210, 2550)], { trimMm: 5 }).unplaced.length, 1);
  assert.equal(
    optimize([row(20, 30, 1, " Maté "), row(20, 30, 1, "mate"), row(20, 30)])
      .sheets.length,
    2,
  );
  assert.throws(() => optimize([row(20, 20, 501)]));
  assert.equal(assignPieceId(26), "AA");
});
