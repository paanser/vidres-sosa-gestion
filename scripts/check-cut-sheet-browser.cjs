const assert = require("node:assert/strict");
module.exports = async (page) => {
  await page.evaluate(() => vidresNavigate("herramientas"));
  await page.locator('[data-tool-go="hoja-corte"]').click();
  const panel = page.locator(".cut-sheet-panel");
  for (const [i, [w, h, q]] of [
    [1355, 2008, 2],
    [1355, 731, 2],
    [1086, 731, 1],
    [905, 1912, 1],
  ].entries()) {
    if (i) await panel.locator("[data-add]").click();
    const row = panel.locator("fieldset").nth(i);
    for (const [k, v] of Object.entries({ widthMm: w, heightMm: h, qty: q }))
      await row.locator('[data-key="' + k + '"]').fill(String(v));
  }
  assert.match(
    await panel.locator("[role=status]").textContent(),
    /6 piezas.*2 hojas/,
  );
  assert.equal(await panel.locator("figure svg").count(), 2);
  for (const width of [320, 375, 390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  await panel.locator("[data-pdf]").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    panel.getByText("Guardar PDF", { exact: true }).click(),
  ]);
  const bytes = await require("node:fs/promises").readFile(
    await download.path(),
  );
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  await panel.locator("[data-back]").click();
  await page.evaluate(() => {
    const rows = (w) => [
      { widthMm: w, heightMm: 1000, qty: 2, glass: "Laminado 4+4" },
    ];
    VSCutSheet.open(
      {
        client: "Origen",
        reference: "P-1",
        activeSource: "measurements",
        sources: {
          measurements: rows(800),
          quote: { id: "P-2026-001", status: "Aceptado", rows: rows(950) },
        },
      },
      rows(800),
    );
  });
  const source = page.locator("dialog.cut-sheet-panel");
  await source.locator(".cut-source-banner.is-definitive").waitFor();
  assert.equal(await source.locator(".cut-source-btn").count(), 2);
  assert.equal(
    await source
      .locator('[data-source-btn="measurements"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(
      await source.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  await source.locator('[data-source-btn="quote"]').click();
  await source.locator(".cut-source-banner.is-orientative").waitFor();
  assert.match(
    await source.locator(".cut-source-banner").textContent(),
    /P-2026-001.*Orientativas/,
  );
  assert.equal(
    await source.locator('[data-key="widthMm"]').first().inputValue(),
    "950",
  );
  await source.locator("[data-pdf]").click();
  await source.getByText("Guardar PDF", { exact: true }).waitFor();
  await source.locator('[data-source-btn="measurements"]').click();
  assert.equal(
    await source.locator('[data-key="widthMm"]').first().inputValue(),
    "800",
  );
  await source.locator("[data-back]").click();
  await page.evaluate(() => vidresNavigate("inicio"));
  console.log("PASS hoja de corte: seis piezas, dos hojas, PDF y móvil");
};
