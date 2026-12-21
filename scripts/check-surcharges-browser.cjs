const assert = require("node:assert/strict");
module.exports = async (page) => {
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await page.locator("#quote-new").click();
  const set = async (selector, value) => {
    await page.locator(selector).fill(value);
    await page.locator(selector).dispatchEvent("change");
  };
  await set("#quote-client", "Recargos prueba");
  await page.locator('[data-field="doubleGlazing"]').check();
  await set('[data-field="w"]', "3.000");
  await set('[data-field="h"]', "1.800");
  const notice = page.locator(".quote-surcharge-notice");
  assert.match(await notice.textContent(), /2.400 mm.*20 %.*5 m².*50 %/);
  assert.doesNotMatch(await notice.textContent(), /superior a 4 m²/);
  await page.locator("#quote-surcharges > summary").click();
  await page.locator('[data-surcharge-rule="area5"]').uncheck();
  assert.match(await notice.textContent(), /50 %: desactivado/);
  await page
    .locator(".quote-line details > summary")
    .filter({ hasText: "Formas y mecanizados" })
    .click();
  await page.locator('[data-field="surcharge_circles"]').check();
  assert.match(await notice.textContent(), /Círculos.*100 %/);
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read("vs-quote-prototype-v1", []).some(
      (q) => q.client === "Recargos prueba",
    ),
  );
  const saved = await page.evaluate(() =>
    VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.client === "Recargos prueba",
    ),
  );
  assert.equal(saved.pricing.surchargeRules.area5, false);
  assert.equal(saved.lines[0].surcharge_circles, true);
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  await page.locator(`button[data-load="${saved.id}"]`).click();
  assert.match(await notice.textContent(), /50 %: desactivado/);
  assert.match(await notice.textContent(), /Círculos.*100 %/);
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  await page.locator("#quote-quick").click();
  await page.locator('[data-field="doubleGlazing"]').check();
  await set("#quick-w", "3.000");
  await set("#quick-h", "1.800");
  assert.match(
    await page.locator("#quick-result").textContent(),
    /superior a 5 m²/,
  );
  await page.locator("#quote-surcharges > summary").click();
  await page.locator('[data-surcharge-rule="area5"]').uncheck();
  assert.match(
    await page.locator("#quick-result").textContent(),
    /50 %: desactivado/,
  );
  await page.locator("#quick-close").click();
  await page.locator(".quick-quote-editor").waitFor({ state: "hidden" });
  await page.evaluate(async (quote) => {
    const key = "vs-quote-prototype-v1";
    const legacyLine = {
      w: 275.4,
      h: 258.5,
      price: 29.95,
      thickness: 4,
      qty: 1,
      shape: 2,
    };
    const { surchargeRules, ...pricing } = quote.pricing;
    await VSStorage.write(key, [
      ...VSStorage.read(key, []),
      {
        ...quote,
        id: "P-LEGACY-RECARGOS",
        client: "Presupuesto anterior de prueba",
        pricing,
        lines: [
          legacyLine,
          { ...legacyLine, sizeSupplement: false },
          {
            ...quote.lines[0],
            surcharge_circles: false,
            surcharge_blunt: true,
          },
        ],
      },
    ]);
    vidresNavigate("inicio");
    vidresNavigate("presupuestos");
  }, saved);
  await page.locator('button[data-load="P-LEGACY-RECARGOS"]').click();
  const savedLine = page.locator('[data-line="0"]');
  assert.match(
    await savedLine.locator(".quote-result").textContent(),
    /Por medidas \(20 %\): 43,65/,
  );
  assert.match(
    await savedLine.locator(".quote-result").textContent(),
    /Por metraje \(20 %\): 43,65/,
  );
  assert.match(
    await savedLine.locator(".quote-result").textContent(),
    /Por forma:/,
  );
  assert.equal(await page.locator("[data-blunt-count]").count(), 0);
  await page.locator("#quote-mode-quick").click();
  assert.match(await page.locator("#quick-result").textContent(), /Por forma:/);
  await page.locator("#quote-mode-full").click();
  assert.match(
    await savedLine.locator(".quote-result").textContent(),
    /Por forma:/,
  );
  assert.equal(
    await savedLine.locator('[data-field="sizeSupplement"]').isChecked(),
    true,
  );
  assert.equal(
    await page.locator('[data-surcharge-rule="longSide"]').isChecked(),
    true,
  );
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  const duplicate = page.locator('[data-duplicate="P-LEGACY-RECARGOS"]');
  const options = duplicate.locator("xpath=ancestor::details");
  if (await options.count()) await options.locator("summary").click();
  await duplicate.click();
  const first = page.locator('[data-line="0"] .quote-result');
  const second = page.locator('[data-line="1"] .quote-result');
  assert.match(await first.textContent(), /Por medidas \(20 %\): 43,65/);
  assert.match(await first.textContent(), /Por metraje \(20 %\): 43,65/);
  assert.doesNotMatch(await second.textContent(), /Por medidas/);
  assert.match(await second.textContent(), /Por metraje \(20 %\): 43,65/);
  const third = page.locator('[data-line="2"] .quote-result');
  assert.match(await third.textContent(), /2.400 mm · 20 %: \d/);
  assert.match(await third.textContent(), /5 m² · 50 %: \d/);
  assert.match(await third.textContent(), /Punta roma · 20 %/);
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  await checkBluntPricing(page, set);
  await checkCombinedShapesAndMachining(page, set);
  console.log(
    "PASS recargos: detección, tramo único, formas históricas, duplicación, punta roma unitaria, formas combinables, mecanizados y MAPFRE en Rápido y Completo",
  );
};

async function checkBluntPricing(page, set) {
  const count = page.locator("[data-blunt-count]");
  const price = page.locator("[data-blunt-price]");
  const quickResult = page.locator("#quick-result");
  const save = page.locator("#quick-save");
  const key = "vs-quote-prototype-v1";
  await page.evaluate(() => vidresNavigate("ajustes-tarifas"));
  const reu = page.locator('[data-blunt-tariff="reuglass"]');
  await reu.locator("xpath=ancestor::details").locator("summary").click();
  await reu.locator("input").fill("3,25");
  await reu.locator("button").click();
  await reu.getByText("Precio guardado.").waitFor();
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  await set("#quick-client", "Puntas romas");
  await set("#quick-w", "0,420");
  await set("#quick-h", "0,420");
  await set("#quick-qty", "3");
  const shapes = page
    .locator(".quote-supplements > summary")
    .filter({ hasText: "Formas y mecanizados" });
  await shapes.click();
  await page.locator('[data-field="surcharge_blunt"]').check();
  assert.equal(await price.inputValue(), "3.25");
  for (const invalid of ["0", "1.5", "", "101"]) {
    await count.fill(invalid);
    assert.match(await quickResult.textContent(), /1 y 100/);
  }
  await count.fill("2");
  assert.match(await quickResult.textContent(), /2 por pieza × 3 ud.*19,50/);
  await page.locator("#quote-mode-full").click();
  assert.equal(await count.inputValue(), "2");
  await page.locator("#quote-mode-quick").click();
  await page.locator("#quick-provider").selectOption("agc");
  await page
    .locator("#quick-glass")
    .selectOption({ index: 1 }, { force: true });
  assert.equal(await price.inputValue(), "");
  assert.match(
    await quickResult.textContent(),
    /Precio de punta roma pendiente en tarifa/,
  );
  await save.click();
  assert.equal(
    await page.evaluate(
      (k) =>
        VSStorage.read(k, []).filter((q) => q.client === "Puntas romas").length,
      key,
    ),
    0,
  );
  await price.fill("2,50");
  assert.match(await quickResult.textContent(), /2 por pieza × 3 ud.*15,00/);
  await save.click();
  await page.waitForFunction(
    (k) => VSStorage.read(k, []).some((q) => q.client === "Puntas romas"),
    key,
  );
  const saved = await page.evaluate(
    (k) => VSStorage.read(k, []).findLast((q) => q.client === "Puntas romas"),
    key,
  );
  assert.equal(saved.lines[0].bluntCount, "2");
  assert.equal(saved.lines[0].bluntUnitPrice, 2.5);
  assert.equal(saved.lines[0].bluntTariffId, "agc");
  await page.locator(".quote-editor").waitFor();
  await page.evaluate(async () => {
    const key = "vs-config-v1";
    const config = VSStorage.read(key, {});
    await VSStorage.write(key, {
      ...config,
      bluntPrices: { ...config.bluntPrices, agc: { bluntUnitPrice: 99 } },
    });
  });
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  await page.locator(`button[data-load="${saved.id}"]`).click();
  assert.equal(await price.inputValue(), "2.5");
  assert.match(
    await page.locator(".quote-glass-cost").textContent(),
    /Punta roma.*15,00/,
  );
  await page.locator("#quote-pdf-internal").click();
  await page
    .locator("#quote-pdf-result")
    .getByText(/PDF interno preparado/)
    .waitFor();
  assert.match(
    await page.locator("#quote-print .quote-glass-cost").textContent(),
    /Punta roma.*15,00/,
  );
  await page.locator("#quote-close").click();
  await page.locator("#quote-quick").click();
  await page.locator("#quick-provider").selectOption("mapfre");
  await page
    .locator('[data-mapfre-field="code"]')
    .selectOption("mapfre-2026-A4T", { force: true });
  await set('[data-mapfre-field="w"]', "0,420");
  await set('[data-mapfre-field="h"]', "0,420");
  await page.locator('[data-mapfre-blunt="enabled"]').check();
  await count.fill("2");
  await page.locator('[data-mapfre-blunt="finish"]').selectOption("beveled");
  await set('[data-mapfre-blunt="thickness"]', "7");
  assert.match(await quickResult.textContent(), /Selecciona el código MAPFRE/);
  await page.locator('[data-mapfre-blunt="code"]').selectOption("V4T");
  assert.match(
    await quickResult.textContent(),
    /V4T.*2 por pieza × 1 ud.*22,38/,
  );
  assert.equal(await price.count(), 0);
  await page.locator("#quote-mode-full").click();
  assert.match(
    await page.locator(".quote-line .quote-result").textContent(),
    /V4T.*22,38/,
  );
  await set("#quote-client", "MAPFRE puntas romas");
  await page.locator("#quote-pdf").click();
  await page
    .locator("#quote-pdf-result")
    .getByText(/PDF preparado/)
    .waitFor();
  assert.match(
    await page.locator("#quote-print .quote-doc-items").textContent(),
    /V4T.*22,38/,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  await page.locator("#quote-quick").click();
  await page.locator('[data-field="doubleGlazing"]').check();
  await set("#quick-w", "0,420");
  await set("#quick-h", "0,420");
  await page.locator('[data-field="mixedFaceTariffs"]').check();
  const face = page.locator('[data-field="faceTwo"]');
  const foreign = await face
    .locator("option")
    .evaluateAll(
      (options) =>
        options.find((option) => option.value.startsWith("controlglass-"))
          .value,
    );
  await face.selectOption(foreign, { force: true });
  await page
    .locator(".quick-double details > summary")
    .filter({ hasText: "Formas y mecanizados" })
    .click();
  await page.locator('[data-field="surcharge_blunt"]').check();
  await count.fill("3");
  const source = page.locator("[data-blunt-source]");
  assert.equal(await source.inputValue(), "");
  assert.equal(await price.count(), 0);
  assert.match(
    await quickResult.textContent(),
    /Precio de punta roma pendiente/,
  );
  await source.selectOption("reuglass");
  assert.equal(await price.inputValue(), "3.25");
  assert.match(await quickResult.textContent(), /3 por pieza × 1 ud.*9,75/);
  await source.selectOption("controlglass");
  assert.equal(await price.inputValue(), "");
  await page.locator("#quick-close").click();
  await page.locator(".quick-quote-editor").waitFor({ state: "hidden" });
}

async function checkCombinedShapesAndMachining(page, set) {
  const key = "vs-quote-prototype-v1";
  const prevViewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  await set("#quick-client", "Formas y mecanizados");
  await set("#quick-w", "1,000");
  await set("#quick-h", "1,000");
  await set("#quick-qty", "1");
  await page
    .locator("#quick-glass")
    .selectOption({ index: 1 }, { force: true });
  await page
    .locator(".quote-supplements > summary")
    .filter({ hasText: "Formas y mecanizados" })
    .click();
  await page.locator('[data-field="surcharge_irregular"]').check();
  await page.locator('[data-field="surcharge_blunt"]').check();
  await page.locator("[data-blunt-count]").fill("1");
  await page.locator("[data-machining-add]").click();
  await page
    .locator('[data-machining-row="0"] [data-machining-field="type"]')
    .selectOption("escuadra");
  await page
    .locator('[data-machining-row="0"] [data-machining-field="count"]')
    .fill("1");
  await page
    .locator('[data-machining-row="0"] [data-machining-field="unitPrice"]')
    .fill("18");
  await page.locator("[data-machining-add]").click();
  await page
    .locator('[data-machining-row="1"] [data-machining-field="type"]')
    .selectOption("taladro");
  await page
    .locator('[data-machining-row="1"] [data-machining-field="count"]')
    .fill("2");
  await page
    .locator('[data-machining-row="1"] [data-machining-field="unitPrice"]')
    .fill("5");
  const quickText = await page.locator("#quick-result").textContent();
  assert.match(quickText, /Formas irregulares · 200 %/);
  assert.match(quickText, /Punta roma: 1 por pieza × 1 ud\./);
  assert.match(quickText, /Escuadra \/ cajeado: 1 por pieza × 1 ud\. × 18,00/);
  assert.match(quickText, /Taladro: 2 por pieza × 1 ud\. × 5,00/);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.locator("#quick-save").click();
  await page.waitForFunction(
    (k) =>
      VSStorage.read(k, []).some((q) => q.client === "Formas y mecanizados"),
    key,
  );
  const saved = await page.evaluate(
    (k) =>
      VSStorage.read(k, []).findLast(
        (q) => q.client === "Formas y mecanizados",
      ),
    key,
  );
  assert.equal(saved.lines[0].surcharge_irregular, true);
  assert.equal(saved.lines[0].surcharge_blunt, true);
  assert.equal(saved.lines[0].machining.length, 2);
  await page.locator(".quote-editor").waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  // PDF cliente: precio integrado + detalle descriptivo sin precios de mecanizados
  await page.locator("#quote-pdf").click();
  await page
    .locator("#quote-pdf-result")
    .getByText(/PDF preparado/)
    .waitFor();
  const clientDoc = await page
    .locator("#quote-print .quote-doc-items")
    .textContent();
  assert.match(
    clientDoc,
    /Incluye: forma irregular, 1 punta roma, 1 escuadra, 2 taladros/,
  );
  assert.doesNotMatch(clientDoc, /18,00 €\/ud/);
  // PDF interno: desglose completo con importes
  await page.locator("#quote-pdf-internal").click();
  await page
    .locator("#quote-pdf-result")
    .getByText(/PDF interno preparado/)
    .waitFor();
  const internalDoc = await page
    .locator("#quote-print .quote-glass-cost")
    .textContent();
  assert.match(internalDoc, /Formas irregulares/);
  assert.match(internalDoc, /Punta roma · 1 por pieza/);
  assert.match(
    internalDoc,
    /Escuadra \/ cajeado · 1 por pieza × 1 ud\. × 18,00/,
  );
  assert.match(internalDoc, /Taladro · 2 por pieza × 1 ud\. × 5,00/);
  // Hoja de corte: notas con formas y mecanizados
  const cutRows = await page.evaluate(
    (q) => window.VSCutSheet.fromQuote(q),
    saved,
  );
  assert.match(
    cutRows[0].note,
    /forma irregular.*1 punta roma.*1 escuadra.*2 taladros/,
  );
  // Expediente: workDescriptions con formas y mecanizados
  const expSummary = await page.evaluate(async (id) => {
    const jobId = window.vidresGetJobs()[0]?.id;
    const k = "vs-quote-prototype-v1";
    const list = VSStorage.read(k, []).map((q) =>
      q.id === id ? { ...q, job: jobId } : q,
    );
    await VSStorage.write(k, list);
    return window.vidresQuotesForJob(jobId).find((q) => q.id === id);
  }, saved.id);
  assert.match(
    expSummary.workDescriptions[0],
    /forma irregular, 1 punta roma, 1 escuadra, 2 taladros/,
  );
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  if (prevViewport) await page.setViewportSize(prevViewport);
}
