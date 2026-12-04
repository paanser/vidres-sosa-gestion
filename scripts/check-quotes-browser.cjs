const selectBySearch = require("./search-select-browser.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

// Se ejecuta desde check-browser.cjs contra su servidor simulado y datos ficticios.
module.exports = async function checkQuotes(page, context, root) {
  const originalConfig = await page.evaluate(() =>
    VSStorage.read("vs-config-v1", {}),
  );
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator("#quote-new").click();
  const checkRegularGlass = async (selector) => {
    const options = page.locator(selector).locator("option");
    assert.ok(await options.filter({ hasText: /Laminado 44\.1 · MF/ }).count());
    assert.equal(
      await options.filter({ hasText: /· Sustituciones/ }).count(),
      0,
    );
    assert.equal(
      await page
        .locator('[data-field="faceOne"], [data-field="faceTwo"]')
        .count(),
      0,
    );
  };
  await checkRegularGlass('[data-field="tariff"]');
  const set = async (selector, value) => {
    await page.locator(selector).fill(value);
    await page.locator(selector).dispatchEvent("change");
  };
  await page.evaluate(() => {
    window.quotePrintCount = 0;
    window.print = () => window.quotePrintCount++;
  });
  await set("#quote-client", "Cliente ficticio de prueba");
  assert.equal(await page.locator("#quote-minimum-area").inputValue(), "auto");
  await set('[data-field="w"]', "0.200");
  await set('[data-field="h"]', "0.300");
  assert.match(await page.locator(".quote-result").textContent(), /0.5000 m²/);
  await page.locator('[data-field="doubleGlazing"]').check();
  for (const field of ["faceOne", "faceTwo"]) {
    assert.ok(
      await page
        .locator(
          `[data-field="${field}"] option[data-search-text$="· Laminado 44.1 · Sustituciones"]`,
        )
        .count(),
    );
  }
  assert.match(await page.locator(".quote-result").textContent(), /0.7000 m²/);
  await page.locator("#quote-minimum-area").selectOption("0.35");
  assert.match(await page.locator(".quote-result").textContent(), /0.3500 m²/);
  await page.locator("#quote-minimum-area").selectOption("1");
  assert.match(await page.locator(".quote-result").textContent(), /1.0000 m²/);
  await page.locator("#quote-minimum-area").selectOption("auto");
  await page.locator('[data-field="doubleGlazing"]').uncheck();
  await checkRegularGlass('[data-field="tariff"]');

  assert.equal(await page.locator('[name="quote-margin-mode"]').count(), 0);
  await selectBySearch(
    page,
    '[data-field="tariff"]',
    "reuglass-2-0",
    "16,72 float",
  );
  assert.equal(
    await page.locator('[data-field="price"]').inputValue(),
    "16.72",
  );
  assert.match(
    await page.locator('[data-field="glass"]').inputValue(),
    /Float 4/,
  );
  await set('[data-field="w"]', "1.000");
  await set('[data-field="h"]', "1.000");
  const initialEdgePrice = await page
    .locator('[data-field="edgePrice"]')
    .inputValue();
  await set('[data-field="edgePrice"]', "10");
  await set('[data-field="qty"]', "2");
  await page.locator('[data-edge="top"]').check();
  await page.locator('[data-edge="left"]').check();
  assert.match(
    await page.locator(".quote-result").textContent(),
    /Canto: 2.00 ml × 1 pieza\(s\) de vidrio · Unidades: 2/,
  );
  assert.match(await page.locator(".quote-result").textContent(), /74,79/);
  await page.locator('[data-edge="top"]').uncheck();
  await page.locator('[data-edge="left"]').uncheck();
  await set('[data-field="edgePrice"]', initialEdgePrice);
  await set('[data-field="qty"]', "1");
  await page.locator("#quote-pdf").click();
  assert.match(await page.locator("#quote-print").textContent(), /Float 4/);
  assert.doesNotMatch(
    await page.locator("#quote-print").textContent(),
    /Tarifa|Reuglass|· MF/,
  );
  await page.locator('[data-field="doubleGlazing"]').check();
  assert.equal(await page.locator('[data-field="price"]').inputValue(), "27");
  assert.match(
    await page.locator('[data-field="glass"]').inputValue(),
    /4\/16\/4/,
  );
  await selectBySearch(page, '[data-field="faceOne"]', "reuglass-3-1");
  assert.equal(
    await page.locator('[data-field="price"]').inputValue(),
    "35.98",
  );
  assert.match(
    await page.locator('[data-field="glass"]').inputValue(),
    /5\/16\/4/,
  );
  await selectBySearch(page, '[data-field="faceTwo"]', "reuglass-4-1");
  assert.equal(
    await page.locator('[data-field="price"]').inputValue(),
    "46.73",
  );
  await set('[data-field="doubleBase"]', "30");
  assert.equal(
    await page.locator('[data-field="price"]').inputValue(),
    "49.73",
  );
  await page.locator("#quote-pdf").click();
  assert.match(
    await page.locator("#quote-print").textContent(),
    /Doble acristalamiento 5\/16\/6 · Float 5 \/ Float 6/,
  );
  assert.doesNotMatch(
    await page.locator("#quote-print").textContent(),
    /Tarifa|Reuglass|Sustituciones/,
  );
  await set('[data-field="doubleComposition"]', "4/20/4");
  await selectBySearch(page, '[data-field="faceOne"]', "reuglass-44-1");
  assert.match(
    await page.locator('[data-field="glass"]').inputValue(),
    /44\.2\/20\/6 · Guardian Sun 44\.2 P2A/,
  );
  await selectBySearch(page, '[data-field="faceOne"]', "");
  assert.match(
    await page.locator('[data-field="glass"]').inputValue(),
    /4\/20\/6/,
  );
  await page.locator('[data-field="doubleGlazing"]').uncheck();
  await selectBySearch(page, '[data-field="tariff"]', "");

  await set('[data-field="glass"]', "Vidrio especial sin tarifa");
  await set('[data-field="w"]', "1.200");
  await set('[data-field="h"]', "1.200");
  await set('[data-field="price"]', "100");
  await page.locator('[data-field="extraMode"]').selectOption("included");
  await set('[data-field="extraDescription"]', "Montaje interno reservado");
  await set('[data-field="extraAmount"]', "50");
  await set("#quote-margin", "20");
  assert.match(
    await page.locator(".quote-grand-total").textContent(),
    /269,59/,
  );
  assert.match(
    await page.locator(".quote-line-sale").textContent(),
    /Precio de esta partida sin IVA: 222,80/,
  );
  await page.locator("#quote-add").click();
  const second = page.locator('.quote-line[data-line="1"]');
  await set('.quote-line[data-line="1"] [data-field="w"]', "1.000");
  await set('.quote-line[data-line="1"] [data-field="h"]', "1.000");
  await set('.quote-line[data-line="1"] [data-field="price"]', "50");
  await set('.quote-line[data-line="1"] [data-field="qty"]', "2");
  assert.match(
    await second.locator(".quote-line-sale").textContent(),
    /124,85/,
  );
  assert.match(
    await page
      .locator('.quote-line[data-line="0"] .quote-line-sale')
      .textContent(),
    /222,80/,
  );
  await page.locator("#quote-margin").fill("0");
  assert.match(
    await second.locator(".quote-line-sale").textContent(),
    /104,04/,
  );
  await set("#quote-margin", "20");
  await second.locator("[data-remove]").click();
  await page.locator("#quote-add-concept").click();
  const description = 'Trabajo especial <img src=x onerror="alert(1)">';
  await set('[data-field="description"]', description);
  await set('[data-field="amount"]', "100");
  assert.match(
    await page.locator(".quote-grand-total").textContent(),
    /390,59/,
  );
  await page.locator("#quote-pdf").click();
  let client = await page.locator("#quote-print").textContent();
  assert.match(client, /390,59/);
  assert.ok(client.includes(description));
  assert.doesNotMatch(client, /Coste|Margen|Montaje interno reservado/);
  assert.equal(
    await page.locator("#quote-print img:not(.quote-doc-logo)").count(),
    0,
  );
  await page.locator("#quote-whatsapp").click();
  let message = await page
    .locator('#quote-message-form [name="mensaje"]')
    .inputValue();
  assert.match(message, /390,59/);
  assert.doesNotMatch(message, /Coste|Margen|Montaje interno reservado/);
  await page.locator("#quote-message-cancel").click();
  await page.locator('[data-field="extraMode"]').selectOption("separate");
  await page.locator("#quote-pdf").click();
  client = await page.locator("#quote-print").textContent();
  assert.match(client, /Montaje interno reservado/);
  assert.match(client, /50,00/);
  assert.match(client, /390,59/);
  await page.locator("#quote-whatsapp").click();
  message = await page
    .locator('#quote-message-form [name="mensaje"]')
    .inputValue();
  assert.match(message, /Montaje interno reservado:.*50,00/);
  await page.locator("#quote-message-cancel").click();
  await page.locator("#quote-pdf-internal").click();
  const internal = await page.locator("#quote-print").textContent();
  assert.match(internal, /No entregar al cliente/);
  assert.match(internal, /Coste interno/);
  assert.match(internal, /coste del cristal.*20 %/);
  assert.match(internal, /Montaje interno reservado/);
  assert.match(internal, /390,59/);

  const internalBreakdown = page.locator("#quote-print .quote-glass-cost");
  assert.equal(await internalBreakdown.count(), 1);
  assert.equal(
    await internalBreakdown.locator("tbody").textContent(),
    await page
      .locator(".quote-total-breakdown .quote-glass-cost tbody")
      .textContent(),
  );
  assert.match(internal, /PDF interno|No entregar al cliente/);
  assert.match(
    await page.locator("#quote-pdf-result").textContent(),
    /PDF interno preparado/,
  );

  // El porcentaje comercial inválido y los costes negativos no se guardan.
  const key = "vs-quote-prototype-v1";
  const countBefore = await page.evaluate(
    (key) => VSStorage.read(key, []).length,
    key,
  );
  await set("#quote-margin", "-1");
  await page.locator("#quote-save").click();
  assert.equal(
    await page.evaluate((key) => VSStorage.read(key, []).length, key),
    countBefore,
  );
  await set("#quote-margin", "20");
  await set('[data-field="amount"]', "-5");
  await page.locator("#quote-save").click();
  assert.equal(
    await page.evaluate((key) => VSStorage.read(key, []).length, key),
    countBefore,
  );
  await set('[data-field="amount"]', "100");
  await page.locator("#quote-save").click();
  await page.waitForFunction(
    (key) =>
      VSStorage.read(key, []).some(
        (q) => q.client === "Cliente ficticio de prueba",
      ),
    key,
  );
  const saved = await page.evaluate(
    (key) =>
      VSStorage.read(key, []).find(
        (q) => q.client === "Cliente ficticio de prueba",
      ),
    key,
  );
  assert.equal(saved.pricing.marginMode, "cost");
  assert.equal(saved.pricing.marginScope, "glass");
  assert.equal(saved.lines[0].extraMode, "separate");
  assert.equal(saved.lines[1].description, description);
  await page.reload();
  await page.locator("#title").filter({ hasText: "Inicio" }).waitFor();
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator(`[data-saved-quote="${saved.id}"] summary`).click();
  await page.getByRole("button", { name: "Editar partidas" }).click();
  assert.equal(
    await page
      .locator("#quote-lines-title")
      .evaluate((title) => document.activeElement === title),
    true,
  );
  assert.match(
    await page.locator(".quote-grand-total").textContent(),
    /390,59/,
  );
  assert.equal(
    await page.locator('[data-field="description"]').inputValue(),
    description,
  );
  await page.locator(`[data-saved-quote="${saved.id}"] summary`).click();
  await page.locator(`[data-duplicate="${saved.id}"]`).click();
  assert.match(
    await page.locator(".quote-grand-total").textContent(),
    /390,59/,
  );
  assert.equal(await page.locator('[data-field="price"]').inputValue(), "100");

  await fs.mkdir(path.join(root, "test-results"), { recursive: true });
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Desbordamiento a ${width} px`,
    );
    for (const selector of [
      "#quote-margin",
      '[data-field="amount"]',
      "#quote-pdf",
      "#quote-pdf-internal",
    ]) {
      assert.ok(await page.locator(selector).isVisible());
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.width > 30 && box.x >= 0 && box.x + box.width <= width + 1);
    }
    const edges = page.locator(".quote-edge-panel");
    const edgeBox = await edges.boundingBox();
    assert.ok(
      edgeBox.height < 210,
      `Cantos demasiado altos a ${width} px: ${edgeBox.height}`,
    );
    const controls = await edges.locator(".quote-edge-options label").all();
    for (const control of controls) {
      const box = await control.boundingBox();
      assert.ok(
        box.height >= 44 && box.x >= 0 && box.x + box.width <= width + 1,
      );
    }
    await edges.screenshot({
      path: path.join(root, "test-results", `canto-pulido-${width}.png`),
    });
    await page.screenshot({
      path: path.join(root, "test-results", `presupuesto-${width}.png`),
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // Un presupuesto puede contener solo un concepto libre, sin vidrio.
  await page.locator('[data-remove="0"]').click();
  assert.equal(await page.locator('[data-field="w"]').count(), 0);
  assert.match(
    await page.locator(".quote-grand-total").textContent(),
    /121,00/,
  );
  await page.locator("#quote-save").click();
  await page.waitForFunction(
    (key) =>
      VSStorage.read(key, []).some(
        (q) => q.lines.length === 1 && q.lines[0].kind === "concept",
      ),
    key,
  );
  await page.locator("#quote-pdf").click();
  assert.match(await page.locator("#quote-print").textContent(), /121,00/);
  await page.evaluate(() => window.vidresNavigate("ajustes-general"));
  await set("#cfg-energy", "0.5");
  await page.locator("#cfg-save").click();
  await page
    .getByText("Configuración guardada en el servidor.", { exact: true })
    .waitFor();
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  await checkRegularGlass("#quick-glass");
  assert.equal(await page.locator("#quote-energy").count(), 0);
  await set("#quick-w", "1.000");
  await set("#quick-h", "1.000");
  await page.locator('[data-field="doubleGlazing"]').check();
  await selectBySearch(page, '[data-field="faceOne"]', "reuglass-3-1");
  assert.match(await page.locator(".quick-double").textContent(), /35,98/);
  await selectBySearch(page, '[data-field="faceTwo"]', "reuglass-4-1");
  assert.match(await page.locator(".quick-double").textContent(), /46,73/);
  assert.equal(
    await page.locator('[data-field="thickness"]').inputValue(),
    "11",
  );
  assert.match(await page.locator("#quick-result").textContent(), /27.50 kg/);
  const energyDisabled = page.locator("#quote-energy-disabled");
  const quickTotal = await page
    .locator("#quick-result .quote-grand-total")
    .textContent();
  await energyDisabled.check();
  assert.equal(await page.locator("#quote-energy-settings").isVisible(), false);
  assert.notEqual(
    await page.locator("#quick-result .quote-grand-total").textContent(),
    quickTotal,
  );
  await energyDisabled.uncheck();
  assert.equal(
    await page.locator("#quick-result .quote-grand-total").textContent(),
    quickTotal,
  );
  await page.locator("#quick-save").click();
  await page.waitForFunction(
    (key) =>
      VSStorage.read(key, []).some(
        (q) => q.lines[0].doubleGlazing && q.lines[0].price === 46.73,
      ),
    key,
  );
  assert.equal(
    await page.locator('[data-field="doubleGlazing"]').isChecked(),
    true,
  );
  assert.match(
    await page.locator('[data-field="glass"]').inputValue(),
    /5\/16\/6/,
  );
  console.log(
    "PASS doble acristalamiento en presupuesto rápido: base, ambas sustituciones y guardado",
  );
  await set('[data-field="thickness"]', "10");
  assert.equal(await page.locator("#quote-energy").count(), 0);
  await page.locator('[data-edge="top"]').check();
  const before = await page.locator(".quote-total-breakdown").textContent();
  await page.locator('[data-edge="bottom"]').check();
  await page.locator('[data-edge="left"]').check();
  await page.locator('[data-edge="right"]').check();
  assert.match(
    await page.locator(".quote-line-metrics").textContent(),
    /Canto total: 8.00 ml/,
  );
  assert.match(
    await page.locator(".quote-line-metrics").textContent(),
    /Peso vidrio: 25.00 kg/,
  );
  assert.match(before, /12,50/);
  assert.match(
    await page.locator(".quote-total-breakdown").textContent(),
    /12,50/,
  );
  assert.equal(await page.locator("#quote-energy-polishing").count(), 0);
  await page.locator("#quote-save").click();
  await page.waitForFunction(
    (key) =>
      VSStorage.read(key, []).some(
        (q) => q.pricing.energy === "0.5" && q.lines[0].sides.length === 4,
      ),
    key,
  );
  await page.reload();
  await page.waitForFunction(
    () => window.vidresQuoteOpenSaved && window.vidresNavigate,
  );
  await page.evaluate(async () => {
    const quote = VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.pricing.energy === "0.5",
    );
    await vidresQuoteOpenSaved(quote.id);
  });
  assert.equal(await page.locator("#quote-energy").count(), 0);
  assert.match(
    await page.locator(".quote-line-metrics").textContent(),
    /Canto total: 8.00 ml/,
  );
  console.log(
    "PASS energía independiente del pulido, doble con 8 ml y persistencia tras recargar",
  );
  const savedId = await page.evaluate(
    () =>
      VSStorage.read("vs-quote-prototype-v1", []).find(
        (q) => q.pricing.energy === "0.5",
      ).id,
  );
  await page.evaluate(() => window.vidresNavigate("ajustes-general"));
  await set("#cfg-energy", "0.8");
  await page.locator("#cfg-save").click();
  await page
    .getByText("Configuración guardada en el servidor.", { exact: true })
    .waitFor();
  await page.evaluate((id) => window.vidresQuoteOpenSaved(id), savedId);
  assert.equal(await page.locator("#quote-energy").count(), 0);
  assert.match(
    await page.locator(".quote-total-breakdown").textContent(),
    /12,50/,
  );
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  const duplicate = page.locator(`[data-duplicate="${savedId}"]`);
  const options = duplicate.locator("xpath=ancestor::details");
  if (await options.count()) await options.locator("summary").click();
  await duplicate.click();
  assert.equal(await page.locator("#quote-energy").count(), 0);
  assert.match(
    await page.locator(".quote-total-breakdown").textContent(),
    /20,00/,
  );
  await page.locator("#quote-new").click();
  assert.equal(await page.locator("#quote-energy").count(), 0);
  // Un presupuesto antiguo con tarifa cero puede actualizarse expresamente.
  const zeroId = await page.evaluate(async () => {
    const key = "vs-quote-prototype-v1";
    const list = VSStorage.read(key, []);
    const q = list.find((q) => q.pricing.energy === "0.5");
    q.pricing.energy = "0";
    await VSStorage.write(key, list);
    await vidresQuoteOpenSaved(q.id);
    return q.id;
  });
  assert.match(
    await page.locator(".quote-energy").textContent(),
    /recargo a cero/,
  );
  await page.locator("#quote-energy-refresh").click();
  assert.match(
    await page.locator(".quote-total-breakdown").textContent(),
    /20,00/,
  );
  assert.equal(await page.locator("#quote-energy-refresh").count(), 0);
  await page.locator('[data-field="edgeMode"]').selectOption("manual");
  await set('[data-field="edgePrice"]', "3,5");
  assert.match(
    await page.locator(".quote-line-metrics").textContent(),
    /Importe del pulido: 28,00/,
  );
  await page.locator("#quote-energy-separate").check();
  const totalWithEnergy = await page
    .locator(".quote-grand-total")
    .textContent();
  await energyDisabled.check();
  assert.notEqual(
    await page.locator(".quote-grand-total").textContent(),
    totalWithEnergy,
  );
  await page.locator("#quote-pdf").click();
  assert.doesNotMatch(
    await page.locator("#quote-print").textContent(),
    /Recargo energético/,
  );
  await page.locator("#quote-save").click();
  await page.waitForFunction((id) => {
    const quote = VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.id === id,
    );
    return (
      quote?.lines[0].edgePrice === "3.5" &&
      quote.pricing.energyDisabled === true
    );
  }, zeroId);
  await page.reload();
  await page.waitForFunction(
    () => window.vidresQuoteOpenSaved && window.vidresNavigate,
  );
  await page.evaluate((id) => vidresQuoteOpenSaved(id), zeroId);
  assert.equal(await energyDisabled.isChecked(), true);
  await energyDisabled.uncheck();
  assert.equal(
    await page.locator(".quote-grand-total").textContent(),
    totalWithEnergy,
  );
  assert.equal(await page.locator("#quote-energy-separate").isChecked(), true);
  assert.equal(
    await page.locator('[data-field="edgeMode"]').inputValue(),
    "manual",
  );
  assert.equal(
    await page.locator('[data-field="edgePrice"]').inputValue(),
    "3.5",
  );
  // Tarifa con canto y vidrio de prueba, sin registros reales.
  await page.evaluate(async () => {
    const key = "vs-tariffs-prototype-v1";
    await VSStorage.write(key, [
      ...VSStorage.read(key, []),
      { id: "test-edge", name: "Float 4 prueba pulido", price: 20, edge: 6 },
      {
        id: "test-edge-second",
        name: "Otra tarifa pulido",
        price: 25,
        edge: 9,
      },
    ]);
  });
  await page.locator("#quote-quick").click();
  await set("#quick-w", "1.000");
  await set("#quick-h", "1.000");
  await selectBySearch(page, "#quick-glass", "test-edge");
  await set('[data-field="edgePrice"]', "4,5");
  await page.locator('[data-quick-edge="top"]').check();
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Pulido · [^€]*€\/ml4,50[^€]*€4,50/,
  );
  await page.locator('[data-field="edgeMode"]').selectOption("tariff");
  assert.equal(
    await page.locator('[data-field="edgePrice"]').inputValue(),
    "6",
  );
  assert.equal(
    await page.locator('[data-field="edgePrice"]').getAttribute("readonly"),
    "",
  );
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Pulido · [^€]*€\/ml6,00[^€]*€6,00/,
  );
  await selectBySearch(
    page,
    '[data-field="edgeTariff"]',
    "test-edge-second",
    "9,00",
  );
  assert.equal(await page.locator("#quick-glass").inputValue(), "test-edge");
  assert.equal(
    await page.locator('[data-field="edgePrice"]').inputValue(),
    "9",
  );
  await set("#quick-qty", "2");
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Pulido · [^€]*€\/ml9,00[^€]*€18,00/,
  );
  await set("#quick-qty", "1");
  await selectBySearch(page, '[data-field="edgeTariff"]', "test-edge");
  assert.equal(
    await page.locator('[data-field="edgePrice"]').inputValue(),
    "6",
  );
  await page.locator('[data-field="doubleGlazing"]').check();
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Pulido · [^€]*€\/ml12,00[^€]*€12,00/,
  );
  await page.locator("#quick-save").click();
  await page.waitForSelector("#quote-save");
  assert.equal(
    await page.locator('[data-field="edgeMode"]').inputValue(),
    "tariff",
  );
  assert.equal(
    await page.locator('[data-field="edgeTariff"]').inputValue(),
    "test-edge",
  );
  await selectBySearch(page, '[data-field="edgeTariff"]', "test-edge-second");
  assert.equal(
    await page.locator('[data-field="edgePrice"]').inputValue(),
    "9",
  );
  assert.match(
    await page.locator(".quote-line-metrics").textContent(),
    /Importe del pulido: 18,00/,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read("vs-quote-prototype-v1", []).some(
      (q) => q.lines[0].edgeTariff === "test-edge-second",
    ),
  );
  await page.reload();
  await page.waitForFunction(
    () => window.vidresQuoteOpenSaved && window.vidresNavigate,
  );
  await page.evaluate(async () => {
    const quote = VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.lines[0].edgeTariff === "test-edge-second",
    );
    await vidresQuoteOpenSaved(quote.id);
  });
  assert.equal(
    await page.locator('[data-field="edgeTariff"]').inputValue(),
    "test-edge-second",
  );
  assert.equal(
    await page.locator('[data-field="edgePrice"]').inputValue(),
    "9",
  );
  await page.locator('[data-field="edgeMode"]').selectOption("manual");
  await set('[data-field="edgePrice"]', "2,5");
  assert.match(
    await page.locator(".quote-line-metrics").textContent(),
    /Importe del pulido: 5,00/,
  );
  await page.evaluate(() =>
    VSStorage.write(
      "vs-tariffs-prototype-v1",
      VSStorage.read("vs-tariffs-prototype-v1", []).filter(
        (t) => !["test-edge", "test-edge-second"].includes(t.id),
      ),
    ),
  );
  console.log(
    "PASS recargo antiguo cero actualizado, pulido manual y por tarifa, doble, rápido y persistencia",
  );
  await page.evaluate(
    (c) => VSStorage.write("vs-config-v1", c),
    originalConfig,
  );
  console.log(
    "PASS tarifa desde Ajustes: normal, rápido, duplicado y conservación de guardados",
  );
  // Reproduce un presupuesto de dos piezas, incluido el redondeo del cristal.
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  const exampleId = "P-TEST-DESGLOSE";
  await page.evaluate(async (id) => {
    const key = "vs-quote-prototype-v1";
    const quote = {
      id,
      client: "Cliente ficticio de desglose",
      date: "2026-11-23",
      pricing: {
        marginScope: "glass",
        marginMode: "cost",
        margin: 80,
        energyMode: "kg",
        energy: 0.32,
        vat: 21,
      },
      lines: [
        {
          w: 200,
          h: 200,
          qty: 2,
          glass: "Plata incolora 5",
          price: 32.58,
          thickness: 5,
          edgePrice: 3,
          sides: ["top", "bottom", "left", "right"],
          extraDescription: "Montaje y marco",
          extraAmount: 200,
        },
      ],
    };
    await VSStorage.write(key, [...VSStorage.read(key, []), quote]);
    await vidresQuoteOpenSaved(id);
    window.addEventListener(
      "vidres-pdf-ready",
      (event) => {
        window.breakdownPDF = event.detail;
      },
      { once: true },
    );
  }, exampleId);
  const summary = page.locator(".quote-total-breakdown");
  const costRows = await summary
    .locator(".quote-glass-cost tbody tr")
    .allTextContents();
  assert.match(costRows[0], /4,1616 m²8,3232 m²/);
  assert.match(
    costRows.find((row) => row.startsWith("Cristal")),
    /32,58\s*€\/m²135,58\s*€271,17/,
  );
  const glassSaleRow = costRows.findIndex((row) =>
    row.startsWith("Cristal con recargo"),
  );
  assert.match(costRows[glassSaleRow], /58,64\s*€\/m²244,05\s*€488,11/);
  assert.match(costRows[glassSaleRow + 1], /^Pulido/);
  assert.match(
    costRows.find((row) => row.startsWith("Vidrios a precio de venta")),
    /316,06\s*€632,11/,
  );
  assert.match(
    costRows.find((row) => row.startsWith("Pulido")),
    /24,00\s*€48,00/,
  );
  assert.match(
    costRows.find((row) => row.startsWith("Recargo energético")),
    /16,00\s*€32,00/,
  );
  assert.match(await summary.textContent(), /551,17.*280,94.*832,11.*1006,85/);
  assert.match(await summary.textContent(), /se muestran redondeados/);
  await page.locator("#quote-pdf-internal").click();
  assert.deepEqual(
    await page
      .locator("#quote-print .quote-glass-cost tbody tr")
      .allTextContents(),
    costRows,
  );
  assert.equal(await page.evaluate(() => window.breakdownPDF?.pages), 1);
  const margin = page.locator("#quote-margin");
  await margin.fill("120");
  assert.match(
    await summary
      .getByRole("row", { name: /Cristal con recargo/ })
      .textContent(),
    /71,68\s*€\/m²298,29\s*€596,57/,
  );
  await margin.fill("140");
  assert.match(
    await summary
      .getByRole("row", { name: /Cristal con recargo/ })
      .textContent(),
    /78,19\s*€\/m²325,40\s*€650,81/,
  );
  assert.match(
    await summary.getByRole("row", { name: /Montaje y marco/ }).textContent(),
    /200,00\s*€/,
  );
  const catalogKey = "vs-material-prices-v1";
  const originalPrices = await page.evaluate(
    (key) => VSStorage.read(key, []),
    catalogKey,
  );
  const catalog = page.locator("#quote-material-catalog");
  await page.evaluate(() => vidresNavigate("ajustes-tarifas"));
  assert.equal(await page.locator("#settings-material-prices").count(), 0);
  await page.locator("summary").getByText("Tarifa Reuglass").click();
  await page.locator("#tariff-glass-search").fill("Float 4");
  assert.equal(await page.locator("#tariff-glass-results tbody tr").count(), 1);
  await page.getByText("Añadir tarifa de vidrio", { exact: true }).click();
  const glassForm = page.locator("#glass-tariff-form");
  await glassForm
    .locator('[name="glass"]')
    .fill("Vidrio de catálogo de prueba");
  await glassForm.locator('[name="price"]').fill("39,95");
  await glassForm.getByRole("button", { name: "Guardar tarifa" }).click();
  await page.getByText("Tarifa guardada.", { exact: true }).waitFor();
  await page
    .locator(".quote-saved")
    .filter({ hasText: "Vidrio de catálogo de prueba" })
    .getByRole("button", { name: "Eliminar" })
    .click();
  await page
    .getByText("Vidrio de catálogo de prueba", { exact: false })
    .waitFor({ state: "hidden" });
  await page.evaluate(() => vidresNavigate("proveedores"));
  assert.equal(await page.locator("#tariff-glass-search").count(), 0);
  const supplierList = page.getByRole("region", {
    name: "Lista de proveedores",
  });
  const productList = page.getByRole("region", { name: "Lista de productos" });
  const views = page.getByRole("group", { name: "Vistas del catálogo" });
  const allProducts = views.getByRole("button", { name: /^Productos/ });
  const allSuppliers = views.getByRole("button", { name: /^Proveedores/ });
  await supplierList.getByRole("button", { name: "Nuevo proveedor" }).click();
  const supplierEditor = page.locator("#supplier-editor");
  await supplierEditor.locator('[name="name"]').fill("Alzaga");
  await supplierEditor.locator('[name="contact"]').fill("Marta");
  await supplierEditor.locator('[name="email"]').fill("compras@example.com");
  await supplierEditor
    .getByRole("button", { name: "Guardar proveedor" })
    .click();
  await supplierList
    .getByRole("button", { name: /Alzaga.*0 productos/ })
    .waitFor();
  await allProducts.click();
  await productList
    .getByText("Todavía no hay productos registrados.")
    .waitFor();
  await page.locator("#settings-material-prices").click();
  await catalog.locator('[name="name"]').fill("Barra 40x40 negro mate");
  await catalog.locator('[name="supplier"]').fill("Alzaga");
  await catalog.locator('[name="reference"]').fill("BAR-4040");
  await catalog.locator('[name="category"]').selectOption("Perfiles");
  await catalog.locator('[name="barLength"]').fill("6,35");
  await catalog.locator('[name="price"]').fill("44");
  await catalog.locator('[name="date"]').fill("2026-12-01");
  await catalog.getByRole("button", { name: "Guardar precio" }).click();
  await catalog.getByText("Precio guardado.").waitFor();
  const picker = page.locator(".select-search-dialog");
  const selectBar = async (term) => {
    await catalog.locator(".select-search-trigger").click();
    const search = picker.getByRole("searchbox");
    await search.fill("material no encontrado");
    await picker.getByText("No hay opciones que coincidan.").waitFor();
    await search.fill(term);
    assert.deepEqual(
      await picker.locator(".select-search-group").allTextContents(),
      ["Alzaga"],
    );
    await picker.getByRole("button", { name: /Barra 40x40/ }).click();
  };
  await page.evaluate(async () => {
    const key = VSStorage.keys.preciosMateriales;
    await VSStorage.write(key, [
      ...VSStorage.read(key, []),
      {
        id: "silicona-catalogo",
        name: "Silicona neutra",
        supplier: "Suministros Delta",
        category: "Siliconas",
        unit: "cartucho",
        price: 5,
      },
    ]);
  });
  await catalog.getByRole("button", { name: "Cerrar" }).click();
  await productList.getByRole("heading", { name: "Perfiles" }).waitFor();
  await productList.getByRole("heading", { name: "Siliconas" }).waitFor();
  await allSuppliers.click();
  await supplierList.getByText("Alzaga", { exact: true }).waitFor();
  await supplierList
    .getByRole("button", { name: /Alzaga.*1 producto/ })
    .click();
  const supplierDetail = page.getByRole("region", { name: "Alzaga" });
  await supplierDetail.getByRole("button", { name: /Barra 40x40/ }).waitFor();
  await supplierDetail.getByText("Marta · compras@example.com").waitFor();
  await supplierDetail.getByRole("button", { name: "Editar ficha" }).click();
  await supplierEditor.getByRole("button", { name: "Eliminar ficha" }).click();
  await supplierEditor
    .getByText("Reasigna sus productos", { exact: false })
    .waitFor();
  await supplierEditor.getByRole("button", { name: "Cancelar" }).click();
  assert.equal(await supplierDetail.getByText("Silicona neutra").count(), 0);
  await supplierDetail.getByRole("button", { name: "Añadir producto" }).click();
  assert.equal(
    await catalog.locator('[name="supplier"]').inputValue(),
    "Alzaga",
  );
  await catalog.getByRole("button", { name: "Cerrar" }).click();
  await supplierDetail
    .getByRole("button", { name: "← Volver a proveedores" })
    .click();
  await allProducts.click();
  const product = productList.getByRole("button", { name: /Barra 40x40/ });
  assert.match(
    await product.textContent(),
    /Alzaga · 6,35 m\s*44,00\s*€por barra/,
  );
  const search = productList.getByRole("searchbox", {
    name: "Buscar producto",
  });
  await search.fill("delta silicona");
  await productList.getByText("Silicona neutra").waitFor();
  assert.equal(await product.count(), 0);
  await search.fill("BAR-4040");
  await product.waitFor();
  await search.clear();
  await productList.locator("[data-product-supplier]").selectOption("alzaga");
  assert.equal(await productList.getByText("Silicona neutra").count(), 0);
  await productList.locator("[data-product-supplier]").selectOption("");
  await page.evaluate(() => vidresNavigate("presupuestos"));
  assert.equal(
    await page
      .getByRole("button", { name: "Precios de materiales", exact: true })
      .count(),
    0,
  );
  const insertBars = async () => {
    await page.locator("#quote-add-material").click();
    assert.doesNotMatch(
      await catalog.locator('[name="materialId"]').textContent(),
      /€/,
    );
    await selectBar("alzaga 40x40");
    await catalog.getByText("Última compra: 01/12/2026").waitFor();
    await catalog.locator('[name="quantity"]').fill("2");
    await catalog.getByRole("button", { name: "Añadir partida" }).click();
    await catalog.waitFor({ state: "hidden" });
  };
  await insertBars();
  const lastLine = page.locator("#quote-lines .quote-line").last();
  assert.equal(
    await lastLine.locator('[data-field="description"]').inputValue(),
    "Barra 40x40 negro mate · 2 barras de 6,35 m",
  );
  assert.equal(await lastLine.locator('[data-field="amount"]').count(), 0);
  await lastLine.locator('[data-field="materialMargin"]').fill("25");
  assert.match(
    await lastLine.locator(".quote-material-result").textContent(),
    /110,00/,
  );
  await page.locator("#quote-save").click();
  await page.waitForFunction(
    (id) =>
      Number(
        VSStorage.read(VSStorage.keys.presupuestos, [])
          .find((q) => q.id === id)
          ?.lines.at(-1)?.amount,
      ) === 88,
    exampleId,
  );

  await page.evaluate(() => vidresNavigate("proveedores"));
  await product.click();
  assert.equal(
    await catalog.locator('[name="name"]').inputValue(),
    "Barra 40x40 negro mate",
  );
  await catalog.locator('[name="price"]').fill("49");
  await catalog.getByRole("button", { name: "Guardar precio" }).click();
  await catalog.getByText("Precio guardado.").waitFor();
  await catalog.getByRole("button", { name: "Cerrar" }).click();
  await productList
    .getByRole("button", { name: /49,00\s*€ por barra/ })
    .waitFor();
  await page.evaluate(() => vidresNavigate("presupuestos"));
  assert.match(
    await lastLine.locator(".quote-material-result").textContent(),
    /110,00/,
  );
  await insertBars();
  assert.match(
    await lastLine.locator(".quote-material-result").textContent(),
    /98,00/,
  );
  assert.equal(
    await page.evaluate(
      (id) =>
        Number(
          VSStorage.read(VSStorage.keys.presupuestos, [])
            .find((q) => q.id === id)
            .lines.at(-1).amount,
        ),
      exampleId,
    ),
    88,
  );
  await page.evaluate(() => vidresNavigate("proveedores"));
  await page.locator("#settings-material-prices").click();
  await selectBar("alzaga");
  await catalog.getByRole("button", { name: "Eliminar material" }).click();
  await catalog.getByText("Material eliminado.").waitFor();
  await catalog.getByRole("button", { name: "Cerrar" }).click();
  await product.waitFor({ state: "detached" });
  await productList.getByText("Silicona neutra").waitFor();
  await allSuppliers.click();
  await supplierList
    .getByRole("button", { name: /Alzaga.*0 productos/ })
    .click();
  await supplierDetail.getByRole("button", { name: "Editar ficha" }).click();
  await supplierEditor.getByRole("button", { name: "Eliminar ficha" }).click();
  await supplierList.getByText("Alzaga").waitFor({ state: "hidden" });
  await page.evaluate(() => vidresNavigate("presupuestos"));
  assert.match(
    await lastLine.locator(".quote-material-result").textContent(),
    /98,00/,
  );
  await page.evaluate(({ key, prices }) => VSStorage.write(key, prices), {
    key: catalogKey,
    prices: originalPrices,
  });
  await page.evaluate(async (id) => {
    const key = "vs-quote-prototype-v1";
    await VSStorage.write(
      key,
      VSStorage.read(key, []).filter((q) => q.id !== id),
    );
    vidresNavigate("inicio");
  }, exampleId);
  console.log(
    "PASS presupuestos: incremento solo vidrio y tarifas Reuglass, extras, concepto libre, PDF interno/cliente, WhatsApp, validación, persistencia y 390/768/1024/1440 px",
  );
};
