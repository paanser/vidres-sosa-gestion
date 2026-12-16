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
  await page.evaluate(() => vidresNavigate("inicio"));
  console.log("PASS hoja de corte: seis piezas, dos hojas, PDF y móvil");
};
