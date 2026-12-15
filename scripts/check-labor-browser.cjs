const assert = require("node:assert/strict");

module.exports = async (page) => {
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const key = "vs-quote-prototype-v1";
  const fixture = await page.evaluate(async (key) => {
    const aluminum = crypto.randomUUID();
    const glass = {
      glass: "Float 6",
      w: 60,
      h: 60,
      qty: 1,
      price: 90,
      thickness: 6,
    };
    const q = {
      id: "PRUEBA-REPARTO",
      client: "Cliente reparto ficticio",
      clientSource: "quote",
      date: "2026-12-15",
      status: "Borrador",
      job: "",
      pricing: { margin: 0, vat: 21, energyDisabled: true },
      pdfOptions: { unitPrice: true },
      lines: [
        {
          kind: "aluminum",
          description: "Ventana blanca",
          id: aluminum,
          amount: 90,
          aluminumMargin: 0,
        },
        { ...glass, glass: "Vidrio vinculado ", parentAluminumId: aluminum },
        glass,
        { tariff: "mapfre-2026-A2T", w: 60, h: 60, qty: 1 },
        { kind: "concept", description: "Montaje de prueba", amount: 60 },
      ],
    };
    await VSStorage.write(key, [...VSStorage.read(key, []), q]);
    return q;
  }, key);
  await page.evaluate(() => vidresNavigate("presupuestos"));
  await page.locator(`button[data-load="${fixture.id}"]`).click();
  const concept = page.locator(".quote-concept");
  assert.equal(
    await concept.locator("[data-labor-mode]").inputValue(),
    "amount",
  );
  assert.equal(
    await concept.locator("[data-labor-distribution]").inputValue(),
    "separate",
  );
  await page.locator("#quote-pdf").click();
  const print = page.locator("#quote-print");
  assert.match(await print.textContent(), /Montaje de prueba/);
  const initialTotal = await print
    .locator(".quote-doc-totals tbody")
    .textContent();
  const initialDescriptions = (
    await print
      .locator(".quote-doc-items tbody tr > td:first-child")
      .allTextContents()
  ).filter((name) => name !== "Montaje de prueba");
  await concept.locator("[data-labor-mode]").selectOption("hours");
  await concept.locator("[data-labor-hours]").fill("1,25");
  await concept.locator("[data-labor-rate]").fill("48");
  assert.match(await concept.locator("[role=status]").textContent(), /60,00/);
  await concept.locator("[data-labor-distribution]").selectOption("allocate");
  assert.equal(await concept.locator("[data-labor-target]").count(), 2);
  assert.match(
    await concept.locator("[data-labor-label]").first().textContent(),
    /con vidrios vinculados/,
  );
  assert.match(
    await concept.locator("[role=status]").textContent(),
    /Selecciona al menos una/,
  );
  await concept.locator('[data-labor-target="0"]').check();
  await concept.locator('[data-labor-target="2"]').check();
  const shares = await concept.locator("[data-labor-share]").allTextContents();
  const number = (text) =>
    Number(text.replace(/[^\d,]/g, "").replace(",", "."));
  assert.equal(
    shares.reduce((sum, value) => sum + Math.round(number(value) * 100), 0),
    6000,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );

  await page.locator("#quote-pdf").click();
  assert.equal(
    await print.locator(".quote-doc-totals tbody").textContent(),
    initialTotal,
  );
  assert.deepEqual(
    await print
      .locator(".quote-doc-items tbody tr > td:first-child")
      .allTextContents(),
    initialDescriptions,
  );
  const saleRows = print.locator(".quote-doc-items tbody tr > td:last-child");
  const integratedPrices = (await saleRows.allTextContents()).slice(0, 2);
  assert.equal(
    (await saleRows.allTextContents()).reduce(
      (sum, value) => sum + Math.round(number(value) * 100),
      0,
    ),
    Math.round(
      number(
        await print.locator(".quote-doc-totals tbody td").first().textContent(),
      ) * 100,
    ),
  );
  await page.locator("#quote-pdf-internal").click();
  assert.match(await print.textContent(), /1,25 h × 48,00\s*€\/h/);
  assert.match(await print.textContent(), /Reparto de mano de obra/);
  assert.match(
    await print.textContent(),
    /Mano de obra y conceptos adicionales60,00/,
  );
  await page.locator("#quote-whatsapp").click();
  const message = await page
    .locator('#quote-message-dialog [name="mensaje"]')
    .inputValue();
  assert.doesNotMatch(
    message,
    /Montaje de prueba|Beneficio sin IVA|sin coste de materiales/,
  );
  assert.match(message, /Ventana blanca/);
  assert.match(message, /MAPFRE YYT/);
  for (const price of integratedPrices) assert.ok(message.includes(price));
  await page.locator("#quote-message-cancel").click();

  await page.locator("#quote-mode-quick").click();
  assert.match(
    await page.locator(".quick-quote-editor").textContent(),
    /mano de obra \(edición en Completo\)/,
  );
  await page.locator("#quote-mode-full").click();
  assert.equal(await concept.locator("[data-labor-target]:checked").count(), 2);
  await page.locator("#quote-save").click();
  await page.waitForFunction(
    ({ key, id }) =>
      VSStorage.read(key, [])
        .find((q) => q.id === id)
        ?.lines.some((line) => line.distributionTargetIds?.length === 2),
    { key, id: fixture.id },
  );
  await page.locator(`button[data-load="${fixture.id}"]`).click();
  assert.equal(await concept.locator("[data-labor-target]:checked").count(), 2);

  const originalShares = await concept
    .locator("[data-labor-share]")
    .allTextContents();
  await page.locator('.quote-aluminum [data-field="amount"]').fill("180");
  const recalculated = await concept
    .locator("[data-labor-share]")
    .allTextContents();
  assert.ok(number(recalculated[0]) > number(originalShares[0]));
  assert.ok(number(recalculated[1]) < number(originalShares[1]));
  assert.equal(
    recalculated.reduce(
      (sum, value) => sum + Math.round(number(value) * 100),
      0,
    ),
    6000,
  );

  await page.locator('[data-remove="2"]').click();
  assert.match(
    await concept.locator("[role=status]").textContent(),
    /ya no está disponible/,
  );
  const pdfBefore = await print.innerHTML();
  await page.locator("#quote-pdf").click();
  assert.equal(await print.innerHTML(), pdfBefore);
  await concept.locator("[data-labor-unavailable]").uncheck();
  assert.match(
    await concept.locator("[data-labor-share]").textContent(),
    /60,00/,
  );
  if (viewport) await page.setViewportSize(viewport);
  await page.evaluate(() => vidresNavigate("inicio"));
  console.log(
    "PASS reparto de mano de obra: horas, selección, móvil, PDF interno y cliente, WhatsApp, Rápido/Completo, persistencia y destino eliminado",
  );
};
