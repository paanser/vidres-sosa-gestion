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
  const matricula = page.getByLabel("Matrícula (opcional)");
  assert.equal(await matricula.count(), 0);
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
  const plate = '0007-PRIVÁDA <span id="matricula-inyectada">X</span>';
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
  assert.doesNotMatch(
    message,
    /Coste|Margen|Beneficio sin IVA|Montaje interno reservado/,
  );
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
  assert.match(internal, /Coste materiales y vidrio/);
  assert.match(internal, /Beneficio sin IVA/);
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
  await page.evaluate(
    async ({ key, id, plate }) => {
      const records = VSStorage.read(key, []);
      records.find((q) => q.id === id).lines[0].matricula = plate;
      await VSStorage.write(key, records);
    },
    { key, id: saved.id, plate },
  );
  saved.lines[0].matricula = plate;
  await page.reload();
  await page.locator("#title").filter({ hasText: "Inicio" }).waitFor();
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  const search = page.locator("#quote-search");
  for (const view of ["Tarjetas", "Lista compacta"]) {
    await page.locator("[data-section-customize]").click();
    await page.locator("[data-section-view]").selectOption({ label: view });
    await page.locator("[data-section-close]").click();
    await search.fill("07-privada");
    await page
      .locator('[data-saved-quote="' + saved.id + '"]:not([hidden])')
      .waitFor();
    await search.fill("MAT-QUE-NO-EXISTE");
    await page.locator("#quote-search-empty").waitFor();
    await search.fill("");
  }
  assert.equal(
    await page.evaluate(
      (q) => VSMilestones.matches(q, "job", "07-privada"),
      saved,
    ),
    false,
  );
  await page.locator(`[data-saved-quote="${saved.id}"] summary`).click();
  await page.getByRole("button", { name: "Editar partidas" }).click();
  assert.equal(
    await page
      .locator("#quote-lines-title")
      .evaluate((title) => document.activeElement === title),
    true,
  );
  assert.equal(await matricula.count(), 0);
  await page.locator("#quote-mode-quick").click();
  assert.equal(await matricula.count(), 0);
  await page.locator("#quote-mode-full").click();
  const savedAgain = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/state") &&
      response.request().method() === "PUT" &&
      response.ok(),
  );
  await set('[data-field="description"]', description + " revisado");
  await page.locator("#quote-save").click();
  await savedAgain;
  await page.waitForFunction(
    ({ key, id, plate, description }) =>
      VSStorage.read(key, []).some(
        (q) =>
          q.id === id &&
          q.lines[0].matricula === plate &&
          q.lines[1].description === description,
      ),
    { key, id: saved.id, plate, description: description + " revisado" },
  );
  await set('[data-field="description"]', description);
  await page.locator("#quote-pdf-internal").click();
  assert.ok(
    (await page.locator("#quote-print").textContent()).includes(
      "Matrícula: " + plate,
    ),
  );
  assert.equal(await page.locator("#matricula-inyectada").count(), 0);
  await page.locator("#quote-whatsapp").click();
  assert.doesNotMatch(
    await page.locator('#quote-message-form [name="mensaje"]').inputValue(),
    /PRIVÁDA/,
  );
  await page.locator("#quote-message-cancel").click();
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
  await page
    .getByRole("heading", { name: "Presupuesto · Sin guardar", exact: true })
    .waitFor();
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
          matricula: "0008-Á <&>",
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
  const internalSummary = summary.locator(".quote-price-summary");
  const amounts = await internalSummary
    .locator(".quote-internal-breakdown dd")
    .allTextContents();
  assert.deepEqual(
    amounts.map((text) => text.replace(/\s*€$/, "")),
    ["351,17", "280,94", "200,00"],
  );
  assert.match(
    await internalSummary.locator(".quote-profit-summary strong").textContent(),
    /480,94/,
  );
  assert.match(
    await internalSummary.locator(".quote-sale-summary").textContent(),
    /832,11[\s\S]*1006,85/,
  );
  assert.match(
    costRows.find((row) => row.startsWith("Margen añadido")),
    /^Margen añadido \(\+80 %\)/,
  );
  assert.match(await summary.textContent(), /se muestran redondeados/);
  await page.locator("#quote-pdf-internal").click();
  assert.deepEqual(
    await page
      .locator("#quote-print .quote-glass-cost tbody tr")
      .allTextContents(),
    costRows,
  );
  assert.equal(await page.evaluate(() => window.breakdownPDF?.pages), 2);
  const internalBytes = Buffer.from(
    await page.evaluate(async () => [
      ...new Uint8Array(await window.breakdownPDF.blob.arrayBuffer()),
    ]),
  );
  const { inflateSync } = require("node:zlib");
  const extract = (bytes) =>
    [
      ...bytes
        .toString("latin1")
        .matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g),
    ]
      .map(([, stream]) => {
        try {
          return inflateSync(Buffer.from(stream, "latin1")).toString("latin1");
        } catch {
          return "";
        }
      })
      .join("\n");
  assert.match(extract(internalBytes), /Beneficio sin IVA/);
  assert.match(extract(internalBytes), /480,94/);
  assert.match(extract(internalBytes), /Matrícula: 0008-Á <&>/);
  assert.match(
    await page.locator("#quote-print").textContent(),
    /Margen sobre materiales \(\+80 %\)/,
  );
  await page.locator("#quote-pdf").click();
  const clientBytes = Buffer.from(
    await page.evaluate(async () => {
      const file = VSQuotePDF.create(
        document.querySelector("#quote-print"),
        "cliente.pdf",
      );
      return [...new Uint8Array(await file.arrayBuffer())];
    }),
  );
  assert.doesNotMatch(
    extract(clientBytes),
    /Beneficio sin IVA|Coste materiales y vidrio|480,94|0008-Á/,
  );
  assert.doesNotMatch(
    await page.locator("#quote-print").textContent(),
    /Coste materiales y vidrio|Margen añadido|Margen sobre materiales|Mano de obra y conceptos adicionales|Beneficio sin IVA/,
  );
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
  // Selector bidireccional Presupuesto rápido <-> Modo completo (móvil 390px y escritorio).
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  const beforeQuickCount = await page.evaluate(
    () => VSStorage.read("vs-quote-prototype-v1", []).length,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#quote-quick").click();
  // El descarte del borrador anterior puede esperar la confirmación del diálogo.
  await page.locator("#quick-client").waitFor();
  assert.equal(
    await page.locator("#quote-mode-quick").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page.locator("#quote-mode-full").getAttribute("aria-pressed"),
    "false",
  );
  assert.deepEqual(
    await page.locator(".quote-mode-switch button").allTextContents(),
    ["Vidrio", "Aluminio + Vidrio", "Completo"],
  );
  await set("#quick-client", "Cliente rápido reversible");
  await set("#quick-w", "1.200");
  await set("#quick-h", "0.800");
  const quickTariffId = await page.evaluate(
    () =>
      Array.from(document.querySelector("#quick-glass").options).find(
        (o) => o.value,
      )?.value,
  );
  assert.ok(quickTariffId);
  await selectBySearch(page, "#quick-glass", quickTariffId);
  await page.locator('[data-quick-edge="top"]').check();
  const quickSwitchBox = await page.locator("#quote-mode-full").boundingBox();
  const quickUpgradeBox = await page.locator("#quick-to-full").boundingBox();
  assert.ok(quickSwitchBox && quickSwitchBox.height >= 44);
  assert.ok(quickUpgradeBox && quickUpgradeBox.height >= 44);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );

  const beforeCompact = await page.locator(".quote-grand-total").textContent();
  await page.locator("#quote-mode-aluminum").click();
  assert.deepEqual(
    await page
      .locator(".quote-mode-switch [aria-pressed=true]")
      .allTextContents(),
    ["Aluminio + Vidrio"],
  );
  assert.equal(
    await page.locator(".quote-grand-total").textContent(),
    beforeCompact,
  );
  assert.equal(
    await page.locator('.quote-line [data-field="w"]').inputValue(),
    "1.200",
  );
  await page.locator("#quote-mode-quick").click();
  assert.equal(await page.locator("#quick-glass").inputValue(), quickTariffId);
  assert.equal(await page.locator('[data-quick-edge="top"]').isChecked(), true);

  // 1. Rápido -> Completo sin guardar ni crear "Sin cliente".
  await page.locator("#quick-to-full").click();
  assert.equal(
    await page.locator("#quote-mode-full").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page.evaluate(
      () => VSStorage.read("vs-quote-prototype-v1", []).length,
    ),
    beforeQuickCount,
  );
  assert.equal(
    await page.locator("#quote-client").inputValue(),
    "Cliente rápido reversible",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="w"]')
      .inputValue(),
    "1.200",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-edge="top"]')
      .isChecked(),
    true,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );

  // 2. Completo -> Rápido con múltiples partidas, margen 25 % y parte vinculado.
  const firstJobId = await page.evaluate(
    () => (window.vidresGetJobs?.() || [])[0]?.id || "",
  );
  if (firstJobId) {
    await page.locator("#quote-job").selectOption(firstJobId);
    await page.locator("#quote-job").dispatchEvent("change");
  }
  await set("#quote-margin", "25");
  await page.locator("#quote-add").click();
  await set('.quote-line[data-line="1"] [data-field="w"]', "0.500");
  await set('.quote-line[data-line="1"] [data-field="h"]', "0.500");
  await selectBySearch(
    page,
    '.quote-line[data-line="1"] [data-field="tariff"]',
    quickTariffId,
  );
  await page.locator("#quote-add-concept").click();
  await set(
    '.quote-line[data-line="2"] [data-field="description"]',
    "Desplazamiento prueba",
  );
  await set('.quote-line[data-line="2"] [data-field="amount"]', "40");
  const fullTotalText = await page.locator(".quote-grand-total").textContent();

  await page.locator("#quote-mode-quick").click();
  assert.match(
    await page.locator(".quick-hidden-notice").textContent(),
    /1 vidrio adicional.*1 partida sin vidrio/,
  );
  assert.doesNotMatch(
    await page.locator(".quick-hidden-notice").textContent(),
    /margen 25 %/,
  );
  assert.equal(await page.locator("#quote-margin").isVisible(), true);
  assert.equal(await page.locator("#quote-margin").inputValue(), "25");
  assert.equal(
    await page.locator("#quick-result .quote-grand-total").textContent(),
    fullTotalText,
  );
  // Margen editable en vivo en Rápido (móvil 390px y escritorio 1280px).
  await set("#quote-margin", "35");
  const withMargin35 = await page
    .locator("#quick-result .quote-grand-total")
    .textContent();
  assert.notEqual(withMargin35, fullTotalText);
  await page.setViewportSize({ width: 1280, height: 844 });
  assert.equal(await page.locator("#quote-margin").isVisible(), true);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await set("#quote-margin", "25");
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Margen sobre materiales \(\+25,01 %\)8,71[\s\S]*Mano de obra y conceptos adicionales40,00/,
  );
  assert.match(
    await page
      .locator("#quick-result .quote-profit-summary strong")
      .textContent(),
    /48,71/,
  );
  await set("#quick-w", "1.400");
  await page.locator("#quote-mode-full").click();
  assert.equal(await page.locator(".quote-line").count(), 3);
  assert.equal(await page.locator("#quote-margin").inputValue(), "25");
  if (firstJobId) {
    assert.equal(await page.locator("#quote-job").inputValue(), firstJobId);
  }
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="w"]')
      .inputValue(),
    "1.400",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="2"] [data-field="description"]')
      .inputValue(),
    "Desplazamiento prueba",
  );

  // 3. Completo -> Rápido sin ninguna línea de vidrio.
  await page.locator('.quote-line[data-line="1"] [data-remove]').click();
  await page.locator('.quote-line[data-line="0"] [data-remove]').click();
  assert.equal(await page.locator(".quote-line").count(), 1);
  await page.locator("#quote-mode-quick").click();
  assert.match(
    await page.locator(".quick-hidden-notice").textContent(),
    /sin línea de vidrio activa/,
  );
  assert.match(await page.locator("#quick-result").textContent(), /48,40/);
  await page.locator("#quote-mode-full").click();
  assert.equal(await page.locator(".quote-line").count(), 1);
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="description"]')
      .inputValue(),
    "Desplazamiento prueba",
  );

  // 4. Vidrio con precio manual en Completo -> Rápido -> Completo.
  await page.locator("#quote-add").click();
  await set('.quote-line[data-line="1"] [data-field="w"]', "1.000");
  await set('.quote-line[data-line="1"] [data-field="h"]', "1.000");
  await set('.quote-line[data-line="1"] [data-field="glass"]', "Manual 6mm");
  await set('.quote-line[data-line="1"] [data-field="price"]', "50");
  await page.locator("#quote-mode-quick").click();
  assert.match(
    await page.locator(".quick-hidden-notice").textContent(),
    /vidrio manual \(Manual 6mm\)/,
  );
  await page.locator("#quote-mode-full").click();
  assert.equal(
    await page
      .locator('.quote-line[data-line="1"] [data-field="glass"]')
      .inputValue(),
    "Manual 6mm",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="1"] [data-field="price"]')
      .inputValue(),
    "50",
  );

  // 5. Validación con #quote-pricing-panel plegado en Completo y escritorio.
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(
    await page.locator("#quote-pricing-panel").getAttribute("open"),
    "",
  );
  await page.locator("#quote-pricing-panel > summary").click();
  assert.equal(
    await page.locator("#quote-pricing-panel").getAttribute("open"),
    null,
  );
  await page.evaluate(() => {
    const sel = document.querySelector("#quote-price-mode");
    sel.value = "fixed";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    const fp = document.querySelector("#quote-fixed-price");
    fp.value = "";
    fp.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.locator("#quote-save").click();
  assert.equal(
    await page.locator("#quote-pricing-panel").getAttribute("open"),
    "",
  );
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "quote-fixed-price",
  );

  // 5b. Presupuesto rápido sin crear ficha de cliente + WhatsApp solo texto por defecto + promoción manual.
  await page.locator("#quote-close").click();
  const discardBtn = page.locator("#vs-question [data-question-accept]");
  if (await discardBtn.isVisible()) await discardBtn.click();
  const clientsBeforeQuick = await page.evaluate(
    () => VSStorage.read("vidres-clientes-v1", []).length,
  );
  await page.locator("#quote-quick").click();
  await page.locator("#quick-client").waitFor();
  assert.equal(await page.locator("#quick-save-client").isChecked(), false);
  await set("#quick-client", "Sra. balcón sin ficha");
  await page.locator(".quick-quote-editor .quote-customer summary").click();
  await set('[data-quote-client="phone"]', "699887766");
  await set("#quick-w", "1.000");
  await set("#quick-h", "1.000");
  await selectBySearch(page, "#quick-glass", quickTariffId);
  await page.locator("#quick-whatsapp").click();
  assert.equal(
    await page
      .locator('[data-message-format="text"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page.locator("#quote-message-attachment").isHidden(),
    true,
  );
  assert.equal(
    await page.locator('#quote-message-form [type="submit"]').textContent(),
    "Abrir WhatsApp",
  );
  await page.locator("#quote-message-cancel").click();
  await page.locator("#quick-save").click();
  await page.locator("#quote-promote-client").waitFor();
  assert.equal(
    await page.evaluate(() => VSStorage.read("vidres-clientes-v1", []).length),
    clientsBeforeQuick,
  );
  const quickSavedId = await page.evaluate(
    () =>
      VSStorage.read("vs-quote-prototype-v1", []).find(
        (q) => q.client === "Sra. balcón sin ficha",
      )?.id,
  );
  assert.ok(quickSavedId);
  await page.locator("#quote-promote-client").click();
  await page.locator("#quote-promote-client").waitFor({ state: "detached" });
  assert.equal(
    await page.evaluate(() => VSStorage.read("vidres-clientes-v1", []).length),
    clientsBeforeQuick + 1,
  );
  await page.evaluate(async (id) => {
    await VSStorage.write(
      "vs-quote-prototype-v1",
      VSStorage.read("vs-quote-prototype-v1", []).filter((q) => q.id !== id),
    );
    await VSStorage.write(
      "vidres-clientes-v1",
      VSStorage.read("vidres-clientes-v1", []).filter(
        (c) => c.nombre !== "Sra. balcón sin ficha",
      ),
    );
  }, quickSavedId);
  await page.locator("#quote-close").click();

  // 6. Control Glass 2026 separado de Reuglass en Consultor, Ajustes y Presupuestos (Rápido y Completo).
  await page.evaluate(() => window.vidresNavigate("consultor"));
  assert.equal(
    await page.locator("#consult-provider").inputValue(),
    "reuglass",
  );
  assert.doesNotMatch(
    await page.locator("#consult-results").textContent(),
    /Tarifa Control Glass/,
  );
  await page.locator("#consult-provider").selectOption("controlglass");
  await page.locator("#consult-provider").dispatchEvent("change");
  assert.match(
    await page.locator("#consult-results").textContent(),
    /Tarifa Control Glass · Float incoloro 4 mm · MF/,
  );
  assert.doesNotMatch(
    await page.locator("#consult-results").textContent(),
    /Tarifa Reuglass/,
  );
  assert.ok(
    await page
      .locator('a[href="documents/tarifa-controlglass-2026.pdf"]')
      .count(),
  );

  await page.evaluate(() => window.vidresNavigate("ajustes-tarifas"));
  await page.locator("summary").getByText("Tarifa Control Glass 2026").click();
  await page.locator("#tariff-cg-search").fill("Protek P409");
  assert.match(
    await page.locator("#tariff-cg-results").textContent(),
    /Protek P409 4\+4/,
  );
  assert.ok(
    await page
      .locator('a[href="documents/tarifa-controlglass-2026.pdf"]')
      .count(),
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  assert.equal(await page.locator("#quick-provider").inputValue(), "reuglass");
  assert.equal(
    await page.locator('#quick-glass option[value^="controlglass-"]').count(),
    0,
  );
  await page.locator("#quick-provider").selectOption("controlglass");
  await page.locator("#quick-provider").dispatchEvent("change");
  assert.equal(
    await page.locator('#quick-glass option[value^="reuglass-"]').count(),
    0,
  );
  assert.ok(
    await page.locator('#quick-glass option[value^="controlglass-"]').count(),
  );
  await set("#quick-w", "1.000");
  await set("#quick-h", "1.000");
  await page.locator('.quick-double [data-field="doubleGlazing"]').check();
  assert.equal(
    await page.locator('.quick-double [data-field="doubleBase"]').inputValue(),
    "",
  );
  assert.equal(
    await page
      .locator(
        '.quick-double [data-field="faceOne"] option[value^="reuglass-"]',
      )
      .count(),
    0,
  );
  assert.ok(
    await page
      .locator(
        '.quick-double [data-field="faceOne"] option[value^="controlglass-sub-"]',
      )
      .count(),
  );
  await set('.quick-double [data-field="doubleBase"]', "30");
  await selectBySearch(
    page,
    '.quick-double [data-field="faceOne"]',
    "controlglass-sub-1",
    "Float 5 mm",
  );
  assert.match(await page.locator("#quick-result").textContent(), /34,47/);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.locator("#quote-mode-full").click();
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="tariffProvider"]')
      .inputValue(),
    "controlglass",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="doubleBase"]')
      .inputValue(),
    "30",
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.evaluate(() => window.vidresNavigate("consultor"));
  await page.locator("#consult-provider").selectOption("agc");
  await page.locator("#consult-provider").dispatchEvent("change");
  assert.match(
    await page.locator("#consult-results").textContent(),
    /Precio neto.*HE Cortada.*MF/,
  );
  await page.evaluate(() => window.vidresNavigate("ajustes-tarifas"));
  await page.locator("summary").getByText("Tarifa AGC").click();
  await set("#tariff-agc-search", "Matelux Clear 4mm");
  assert.match(
    await page.locator("#tariff-agc-results").textContent(),
    /13,75.*15,81.*22,00/,
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  await page.locator("#quick-provider").selectOption("agc");
  await page.locator("#quick-provider").dispatchEvent("change");
  assert.equal(
    await page.locator('#quick-glass option[value^="reuglass-"]').count(),
    0,
  );
  assert.equal(
    await page.locator('#quick-glass option[value^="controlglass-"]').count(),
    0,
  );
  assert.ok(await page.locator('#quick-glass option[value^="agc-"]').count());
  await set("#quick-w", "1.000");
  await set("#quick-h", "1.000");
  await selectBySearch(page, "#quick-glass", "agc-3", "Planibel Clearlite 4mm");
  assert.equal(await page.locator("#quick-agc-mode").inputValue(), "mf");
  assert.match(await page.locator("#quick-result").textContent(), /11,92/);
  await page.locator("#quick-agc-mode").selectOption("he");
  await page.locator("#quick-agc-mode").dispatchEvent("change");
  assert.match(await page.locator("#quick-result").textContent(), /8,57/);
  await page.locator("#quick-agc-mode").selectOption("neto");
  await page.locator("#quick-agc-mode").dispatchEvent("change");
  assert.match(await page.locator("#quick-result").textContent(), /7,45/);
  await selectBySearch(page, "#quick-glass", "agc-263", "Pyrobel 07mm");
  assert.equal(await page.locator("#quick-agc-mode").inputValue(), "mf");
  assert.equal(
    await page.locator('#quick-agc-mode option[value="neto"]').isDisabled(),
    true,
  );
  assert.equal(
    await page.locator('#quick-agc-mode option[value="he"]').isDisabled(),
    true,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
  await page.locator("#quote-mode-full").click();
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="tariffProvider"]')
      .inputValue(),
    "agc",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="agcMode"]')
      .inputValue(),
    "mf",
  );
  await set("#quote-client", "Cliente AGC Prueba");
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read("vs-quote-prototype-v1", []).some(
      (q) => q.client === "Cliente AGC Prueba",
    ),
  );
  await page.reload();
  await page.waitForFunction(
    () => window.vidresQuoteOpenSaved && window.vidresNavigate,
  );
  await page.evaluate(async () => {
    const quote = VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.client === "Cliente AGC Prueba",
    );
    await vidresQuoteOpenSaved(quote.id);
  });
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="tariffProvider"]')
      .inputValue(),
    "agc",
  );
  assert.equal(
    await page
      .locator('.quote-line[data-line="0"] [data-field="agcMode"]')
      .inputValue(),
    "mf",
  );
  await page.evaluate(async () => {
    const key = "vs-quote-prototype-v1";
    await VSStorage.write(
      key,
      VSStorage.read(key, []).filter((q) => q.client !== "Cliente AGC Prueba"),
    );
  });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.evaluate(() => vidresNavigate("consultor"));
  await page.locator("#consult-provider").selectOption("mapfre");
  await set("#consult-search", "x8t");
  assert.match(
    await page.locator("#consult-results").textContent(),
    /X8T.*Según TSR/,
  );
  assert.equal(await page.locator("#consult-results tbody tr").count(), 1);
  const pdf = page.locator(
    'a[href="documents/tarifa-mapfre-tarragona-2026.pdf"]',
  );
  assert.equal(await pdf.count(), 1);
  await page.getByText("Condiciones de aplicación (págs. 2–3)").click();
  assert.ok(await page.getByText(/YYT se aplica una sola vez/).isVisible());
  for (const provider of ["reuglass", "agc", "controlglass"]) {
    await page.locator("#consult-provider").selectOption(provider);
    assert.equal(await page.locator("#consult-search").inputValue(), "");
    assert.doesNotMatch(
      await page.locator("#consult-results").textContent(),
      /X8T|Según TSR/,
    );
    assert.equal(await pdf.count(), 0);
  }
  await page.evaluate(() => vidresNavigate("ajustes-tarifas"));
  await page.getByText("MAPFRE 2026 · Aseguradora", { exact: true }).click();
  await set("#tariff-mapfre-search", "ZA8");
  assert.match(
    await page.locator("#tariff-mapfre-results").textContent(),
    /ZA8.*h.*24,24/,
  );
  assert.ok(await pdf.isVisible());
  await page.evaluate(() => vidresNavigate("proveedores"));
  assert.equal(
    await page.getByText("MAPFRE 2026 · Aseguradora", { exact: true }).count(),
    0,
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  await page.locator("#quick-provider").selectOption("mapfre");
  const code = page.locator('[data-mapfre-field="code"]');
  assert.equal(await code.locator("option").count(), 213);
  assert.equal(
    await code.locator('option[value="mapfre-2026-YYT"]').count(),
    0,
  );
  assert.equal(await page.locator("#quick-glass, .quick-double").count(), 0);
  await selectBySearch(
    page,
    '[data-mapfre-field="code"]',
    "mapfre-2026-A2T",
    "A2T",
  );
  await set('[data-mapfre-field="w"]', "0.510");
  await set('[data-mapfre-field="h"]', "0.430");
  assert.match(
    await page.locator("#quick-result").textContent(),
    /0,2193 m².*8,79/,
  );
  assert.match(await page.locator("#quick-result").textContent(), /27,97/);
  await page.locator("#quote-mapfre-intervention").uncheck();
  await page.locator("#quote-mode-full").click();
  assert.equal(await code.inputValue(), "mapfre-2026-A2T");
  assert.match(
    await page.locator(".quote-result").textContent(),
    /0,2193 m².*8,79/,
  );
  assert.equal(
    await page.locator("#quote-mapfre-intervention").isChecked(),
    false,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("#quote-mode-quick").click();
  await selectBySearch(
    page,
    '[data-mapfre-field="code"]',
    "mapfre-2026-ZB9",
    "ZB9",
  );
  assert.equal(await matricula.count(), 0);
  assert.equal(await page.locator(".quote-grand-total").count(), 0);
  assert.equal(
    await page
      .locator("#quick-result .quote-profit-summary strong")
      .textContent(),
    "Pendiente",
  );
  assert.equal(await page.locator('[data-mapfre-field="w"]').count(), 0);
  await set('[data-mapfre-field="price"]', "500,00");
  await page.locator('[data-mapfre-field="tsr"]').check();
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Informar al TSR/,
  );
  assert.match(
    await page.locator("#quick-result .quote-profit-summary").textContent(),
    /500,00[\s\S]*MAPFRE: sin coste de materiales registrado/,
  );
  assert.equal(await page.locator("#quote-mapfre-intervention").count(), 0);
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      configurable: true,
      value: async (text) => {
        window.mapfreCopy = text;
      },
    });
  });
  await page.locator("#quick-copy").click();
  assert.match(
    await page.evaluate(() => window.mapfreCopy),
    /MAPFRE ZB9.*1 ud.*500,00/,
  );
  assert.doesNotMatch(
    await page.evaluate(() => window.mapfreCopy),
    /Beneficio sin IVA|sin coste de materiales/,
  );
  await page.locator("#quote-mode-full").click();
  await set("#quote-client", "Cliente MAPFRE Prueba");
  await page.locator("#quote-save").click();
  const mapfreQuote = () =>
    VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.client === "Cliente MAPFRE Prueba",
    );
  await page.waitForFunction(mapfreQuote);
  const savedMapfre = await page.evaluate(mapfreQuote);
  assert.equal(Number(savedMapfre.lines[0].mapfrePrice), 500);
  assert.equal(savedMapfre.lines[0].mapfreTsr, true);
  assert.equal(savedMapfre.mapfreIntervention, false);
  await page.reload();
  await page.waitForFunction(
    () => window.vidresQuoteOpenSaved && window.vidresNavigate,
  );
  await page.evaluate((id) => vidresQuoteOpenSaved(id), savedMapfre.id);
  assert.equal(await code.inputValue(), "mapfre-2026-ZB9");
  await page.locator("#quote-pdf").click();
  assert.match(
    await page.locator("#quote-print").textContent(),
    /MAPFRE ZB9.*1 ud.*500,00/,
  );
  assert.equal(
    await page.locator("#quote-print .quote-profit-summary").count(),
    0,
  );
  await page.locator("#quote-pdf-internal").click();
  assert.match(
    await page.locator("#quote-print .quote-profit-warning").textContent(),
    /MAPFRE: sin coste de materiales registrado/,
  );
  await page.locator(`[data-saved-quote="${savedMapfre.id}"] summary`).click();
  await page.locator(`[data-duplicate="${savedMapfre.id}"]`).click();
  assert.equal(await code.inputValue(), "mapfre-2026-ZB9");
  assert.equal(
    await page.locator('[data-mapfre-field="tsr"]').isChecked(),
    true,
  );
  await page.evaluate(async (id) => {
    const key = "vs-quote-prototype-v1";
    await VSStorage.write(
      key,
      VSStorage.read(key, []).filter((quote) => quote.id !== id),
    );
    vidresNavigate("inicio");
  }, savedMapfre.id);
  console.log(
    "PASS MAPFRE: consulta y ajustes aislados, presupuesto rápido y completo, TSR, YYT, móvil, guardado y PDF",
  );

  // Dejar el editor limpio para la comprobación siguiente de vistas.
  await page.evaluate(() => vidresNavigate("inicio"));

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
