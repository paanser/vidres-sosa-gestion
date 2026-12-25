const assert = require("node:assert/strict");
if (require.main === module) {
  process.env.STOCK_ONLY = "1";
  require("./check-browser.cjs");
}
module.exports = async (page) => {
  page.setDefaultTimeout(6000);
  const el = (s) => page.locator(s);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await el('#nav [data-page="proveedores"]').click();
    const stock = el('#supplier-directory [data-go="stock"]');
    await stock.waitFor();
    assert.equal(await stock.innerText(), "Stock y retales");
    const box = await stock.boundingBox();
    assert.ok(
      box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 844,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await stock.click();
    await el("#stock-new").waitFor();
  }
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await el('[data-go="stock"]').first().click();
  await el("#stock-new").click();
  await el("#stock-file").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await el("#stock-preview").waitFor();
  for (const [k, v] of Object.entries({
    descripcion: "Float 4",
    ancho_mm: "1800",
    alto_mm: "950",
    valor_estimado: "72",
  }))
    await el('#stock-form [name="' + k + '"]').fill(v);
  await el('[data-location="CAB-2"]').click();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await el('#stock-form [type="submit"]').click();
  await el('#stock-list [data-stock-action="photo"]').click();
  await el(".stock-viewer button").click();
  await el("#stock-filter input").fill("no existe");
  assert.equal(await el("#stock-list article").count(), 0);
  await el("#stock-filter input").fill("cab-2");
  await el("#stock-list article").waitFor();
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await el("#quote-quick").click();
  const option = await el("#quick-glass option").evaluateAll(
    (nodes) =>
      nodes.find((n) => /float 4/i.test(n.textContent))?.value ||
      nodes[1]?.value,
  );
  await el("#quick-glass").selectOption(option, { force: true });
  for (const [k, v] of [
    ["w", "0.900"],
    ["h", "1.700"],
  ]) {
    await el("#quick-" + k).fill(v);
    await el("#quick-" + k).dispatchEvent("change");
  }
  console.log(await el("#quick-glass option:checked").textContent());
  const banner = el(".stock-match-banner");
  await banner.waitFor();
  assert.match(await banner.innerText(), /CAB-2/);
  await page.setViewportSize({ width: 1280, height: 844 });
  await el("#quick-to-full").click();
  await el(".quote-line .stock-match-banner").waitFor();
  assert.match(await banner.innerText(), /Recortable/);
  await banner.locator('[data-stock-action="usado"]').click();
  await banner.waitFor({ state: "detached" });
  await page.evaluate(() => vidresNavigate("stock"));
  await el("#stock-list article").waitFor();
  assert.match(await el("#stock-list").innerText(), /usado/);
  console.log("Stock OK");
};
