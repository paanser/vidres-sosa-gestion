const assert = require("node:assert/strict");
module.exports = async (page) => {
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator("#quote-new").click();
  await page.locator("#quote-add-aluminum").click();
  assert.equal(await page.locator('[data-field="w"]').count(), 0);
  await page.locator("#quote-client").fill("Cliente aluminio ficticio");
  await page
    .locator('[data-field="description"]')
    .fill("Puerta de dos hojas\nBlanco <texto>");
  await page.locator('[data-field="amount"]').fill("800");
  await page.locator('[data-field="aluminumMargin"]').fill("25");
  const drawing = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 600;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 400, 600);
    ctx.strokeRect(20, 20, 360, 560);
    ctx.beginPath();
    ctx.moveTo(200, 20);
    ctx.lineTo(200, 580);
    ctx.stroke();
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.locator("[data-aluminum-upload]").setInputFiles({
    name: "puerta.png",
    mimeType: "image/png",
    buffer: Buffer.from(drawing, "base64"),
  });
  await page.locator(".quote-editor .quote-aluminum-drawing").waitFor();
  assert.match(
    await page.locator(".quote-aluminum-result").textContent(),
    /1\.?000,00/,
  );
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read("vs-quote-prototype-v1", []).some(
      (q) => q.client === "Cliente aluminio ficticio",
    ),
  );
  const saved = await page.evaluate(() =>
    VSStorage.read("vs-quote-prototype-v1", []).find(
      (q) => q.client === "Cliente aluminio ficticio",
    ),
  );
  assert.ok(saved.lines[0].drawing.startsWith("data:image/jpeg;base64,"));
  await page.reload();
  await page.waitForFunction(
    () =>
      typeof window.vidresNavigate === "function" &&
      !document.querySelector("#nav button").disabled,
  );
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator(`button[data-load="${saved.id}"]`).click();
  assert.equal(
    await page
      .locator(".quote-editor .quote-aluminum-drawing")
      .getAttribute("src"),
    saved.lines[0].drawing,
  );
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.locator("#quote-pdf").click();
  assert.equal(await page.locator("#quote-pdf-result a").count(), 0);
  const drawingDownload = await Promise.all([
    page.waitForEvent("download"),
    page
      .locator("#quote-pdf-result")
      .getByRole("button", { name: "Guardar PDF", exact: true })
      .click(),
  ]);
  const drawingBytes = await require("node:fs/promises").readFile(
    await drawingDownload[0].path(),
  );
  assert.equal(drawingBytes.subarray(0, 5).toString(), "%PDF-");
  assert.match(drawingBytes.toString("latin1"), /\/Subtype \/Image/);
  assert.equal(
    await page.locator("#quote-print .quote-aluminum-drawing").count(),
    1,
  );
  const pdf = await page.locator("#quote-print").textContent();
  assert.match(pdf, /Blanco <texto>/);
  assert.match(pdf, /1\.?210,00/);
  assert.doesNotMatch(pdf, /800,00|Coste interno|Margen añadido/);
  await page.locator("#quote-pdf-internal").click();
  assert.match(
    await page.locator("#quote-print").textContent(),
    /Coste materiales y vidrio800,00[\s\S]*Margen sobre materiales \(\+25 %\)200,00/,
  );
  await page.locator(`[data-saved-quote="${saved.id}"] summary`).click();
  await page.locator(`[data-duplicate="${saved.id}"]`).click();
  assert.equal(
    await page
      .locator(".quote-editor .quote-aluminum-drawing")
      .getAttribute("src"),
    saved.lines[0].drawing,
  );
  await page.locator("[data-remove-drawing]").click();
  assert.equal(
    await page.locator(".quote-editor .quote-aluminum-drawing").count(),
    0,
  );
  // Regresión: conceptos solos y un vidrio vacío nunca deben exigir medidas.
  await page.locator("#quote-new").click();
  await page.locator("#quote-add-concept").click();
  assert.equal(await page.locator('[data-field="w"]').count(), 0);
  await page.locator("#quote-client").fill("Solo conceptos PDF");
  await page.locator('[data-field="description"]').fill("Montaje sin vidrio");
  await page.locator('[data-field="amount"]').fill("560");
  await page.locator("#quote-add").click();
  await page.evaluate(() => {
    window.pdfWithoutGlassCount = 0;
    window.addEventListener(
      "vidres-pdf-ready",
      () => window.pdfWithoutGlassCount++,
    );
  });
  await page.locator("#quote-pdf").click();
  await page.waitForFunction(() => window.pdfWithoutGlassCount === 1);
  assert.equal(await page.locator('[data-field="w"]').count(), 0);
  assert.match(
    await page.locator("#quote-print").textContent(),
    /Montaje sin vidrio/,
  );
  await page.locator("#quote-pdf-internal").click();
  await page.waitForFunction(() => window.pdfWithoutGlassCount === 2);
  const conceptDocument = page.locator("#quote-print");
  const cells = await conceptDocument
    .locator(".quote-doc-items tbody td")
    .allTextContents();
  assert.equal(cells.length, 4);
  assert.deepEqual(cells.slice(0, 3), ["Montaje sin vidrio", "—", "—"]);
  assert.match(cells[3], /^560,00\s*€$/);
  assert.match(
    await conceptDocument.textContent(),
    /Coste materiales y vidrio0,00[\s\S]*Margen sobre materiales—[\s\S]*Mano de obra y conceptos adicionales560,00/,
  );
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read("vs-quote-prototype-v1", []).some(
      (q) =>
        q.client === "Solo conceptos PDF" &&
        q.lines.length === 1 &&
        q.lines[0].kind === "concept",
    ),
  );
  await page.locator("#quote-new").click();
  await page.locator("#quote-add-aluminum").click();
  await page.locator("#quote-client").fill("Solo aluminio PDF");
  await page.locator('[data-field="description"]').fill("Aluminio sin vidrio");
  await page.locator('[data-field="amount"]').fill("560");
  await page.locator('[data-field="aluminumMargin"]').fill("100");
  await page.locator("#quote-add").click();
  await page.locator("#quote-pdf").click();
  await page.waitForFunction(() => window.pdfWithoutGlassCount === 3);
  assert.match(await page.locator("#quote-print").textContent(), /1355,20/);
  const download = await Promise.all([
    page.waitForEvent("download"),
    page
      .locator("#quote-pdf-result")
      .getByRole("button", { name: "Guardar PDF", exact: true })
      .click(),
  ]);
  assert.match(
    download[0].suggestedFilename(),
    /^Presupuesto-.*-cliente\.pdf$/,
  );
  const bytes = await require("node:fs/promises").readFile(
    await download[0].path(),
  );
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  const streams = [
    ...bytes
      .toString("latin1")
      .matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g),
  ];
  const contents = streams
    .map((m) => {
      try {
        return require("node:zlib")
          .inflateSync(Buffer.from(m[1], "latin1"))
          .toString("latin1");
      } catch {
        return "";
      }
    })
    .join("\n");
  assert.match(contents, /Aluminio sin vidrio/);
  assert.match(contents, /1355,20/);
  assert.doesNotMatch(contents, /Coste interno|Margen a/);
  await download[0].saveAs(
    require("node:path").join(
      __dirname,
      "../test-results/aluminio-descarga-real.pdf",
    ),
  );
  // Compartir recibe un archivo PDF, no una llamada al diálogo de impresión.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files }) => {
        window.sharedQuotePDF = {
          type: files[0].type,
          size: files[0].size,
          name: files[0].name,
        };
      },
    });
  });
  await page.locator("#quote-pdf").click();
  await page
    .getByRole("button", { name: "Compartir PDF", exact: true })
    .click();
  const shared = await page.evaluate(() => window.sharedQuotePDF);
  assert.equal(shared.type, "application/pdf");
  assert.ok(shared.size > 1000);
  await page.evaluate(() => {
    delete navigator.canShare;
    delete navigator.share;
  });

  assert.equal(await page.locator('[data-field="w"]').count(), 0);
  // Un vidrio parcialmente cumplimentado se conserva y se explica el fallo.
  await page.locator("#quote-add").click();
  await page.locator('[data-field="w"]').fill("1.000");
  await page.locator("#quote-pdf").click();
  assert.equal(await page.evaluate(() => window.pdfWithoutGlassCount), 4);
  assert.equal(await page.locator('[data-field="w"]').count(), 1);
  assert.equal(
    await page
      .locator('[data-field="h"]')
      .evaluate((input) => input.checkValidity()),
    false,
  );
  await page.locator('[data-field="h"]').fill("1.000");
  await page.locator("#quote-pdf").click();
  assert.match(
    await page.locator('[data-line="1"] .quote-validation-error').textContent(),
    /precio de vidrio/,
  );
  await page.locator('[data-remove="1"]').click();
  await page.locator('[data-field="description"]').fill("");
  await page.locator("#quote-pdf").click();
  assert.match(
    await page.locator('[data-line="0"] .quote-validation-error').textContent(),
    /descripción/,
  );
  await page.locator('[data-remove="0"]').click();
  assert.equal(await page.locator(".quote-line").count(), 0);
  await page.evaluate(async () => {
    const key = VSStorage.keys.presupuestos;
    const quotes = VSStorage.read(key, []);
    quotes.push({
      id: "MATERIAL-LEGACY",
      client: "Cliente materiales ficticio",
      date: "2026-01-01",
      status: "Borrador",
      lines: [
        { kind: "material", description: "Herrajes de aluminio", amount: 80 },
      ],
    });
    await VSStorage.write(key, quotes);
    await vidresQuoteOpenSaved("MATERIAL-LEGACY");
  });
  await page.locator("#quote-add-concept").click();
  await page.locator("#quote-save").click();
  const materials = page.locator('[data-line="0"]');
  const labor = page.locator('[data-line="1"]');
  assert.equal(await materials.locator(".quote-validation-error").count(), 0);
  assert.equal(await labor.locator(".quote-validation-error").count(), 2);
  await materials.locator('[data-field="materialMargin"]').fill("25");
  assert.match(
    await materials.locator(".quote-material-result").textContent(),
    /100,00/,
  );
  await labor.locator("textarea").fill("Mano de obra");
  await labor.locator('[data-field="amount"]').fill("50");
  assert.equal(await labor.locator('[data-field$="Margin"]').count(), 0);
  await page.locator("#quote-client").fill("Cliente materiales ficticio");
  await page.locator("#quote-margin").fill("35");
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read("vs-quote-prototype-v1", []).some(
      (q) =>
        q.client === "Cliente materiales ficticio" &&
        q.lines[0].materialMargin === "25",
    ),
  );
  await page.locator("#quote-pdf").click();
  const materialPdf = await page.locator("#quote-print").textContent();
  assert.match(materialPdf, /Herrajes de aluminio100,00/);
  assert.match(materialPdf, /Mano de obra50,00/);
  assert.doesNotMatch(materialPdf, /80,00|Margen añadido/);
  await page.evaluate(() => window.vidresNavigate("inicio"));
  console.log(
    "PASS aluminio y materiales: dibujo, márgenes por partida, mano de obra, avisos en línea, guardado y PDF",
  );
  await checkLinkedGlass(page, saved.lines[0].drawing);
};

async function checkLinkedGlass(page, drawing) {
  const id = "P-TEST-ALUMINIO-INTEGRADO";
  const previousViewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const seed = {
    id,
    client: "Aluminio integrado ficticio",
    date: "2026-12-15",
    pricing: {
      vat: 21,
      margin: 20,
      energyMode: "m2",
      energy: 5,
      energySeparate: true,
    },
    lines: [
      {
        glass: "Float de prueba",
        w: 60,
        h: 60,
        qty: 2,
        price: 100,
        thickness: 6,
        extraMode: "separate",
        extraDescription: "Montaje integrado",
        extraAmount: 14,
      },
      {
        kind: "aluminum",
        description: "Puerta integrada",
        amount: 80,
        aluminumMargin: 25,
        drawing,
      },
      { tariff: "mapfre-2026-A2T", w: 50, h: 60, qty: 1 },
    ],
  };
  await page.evaluate(async (quote) => {
    const key = VSStorage.keys.presupuestos;
    await VSStorage.write(key, [...VSStorage.read(key, []), quote]);
    await vidresQuoteOpenSaved(quote.id);
  }, seed);
  const aluminum = page.locator(".quote-aluminum");
  const linked = page.locator(".quote-aluminum-glass");
  const picker = aluminum.locator("[data-aluminum-glass-picker]");
  assert.deepEqual(
    await picker
      .locator("option")
      .evaluateAll((options) => options.map((o) => o.value)),
    ["", "0"],
  );
  const baseline = await page.locator(".quote-grand-total").textContent();
  await picker.selectOption("0");
  await aluminum.getByRole("button", { name: "Vincular vidrio" }).click();
  assert.equal(await linked.count(), 1);
  assert.equal(
    await aluminum
      .locator("xpath=following-sibling::*[1]")
      .getAttribute("data-line"),
    "0",
  );
  assert.equal(
    await page.locator(".quote-grand-total").textContent(),
    baseline,
  );
  assert.equal(
    await linked
      .locator('[data-field="tariffProvider"] option[value="mapfre"]')
      .isDisabled(),
    true,
  );
  await linked.locator('[data-field="tariffProvider"]').evaluate((select) => {
    select.value = "mapfre";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page
    .getByText(
      "Un vidrio de tarifa MAPFRE no puede vincularse a una partida de aluminio.",
      { exact: true },
    )
    .and(page.locator(".vs-notices"))
    .waitFor();
  assert.equal(
    await linked.locator('[data-field="tariffProvider"]').inputValue(),
    "reuglass",
  );
  await aluminum
    .getByRole("button", { name: "Añadir vidrio a esta partida" })
    .click();
  assert.equal(await linked.count(), 2);
  const newGlass = linked.last();
  for (const [field, value] of [
    ["w", "1.200"],
    ["h", "0.600"],
    ["glass", "Laminado integrado 6 mm"],
  ]) {
    await newGlass.locator(`[data-field="${field}"]`).fill(value);
  }
  await newGlass.locator('[data-field="glass"]').press("Tab");
  await newGlass.locator('[data-field="price"]').fill("45");
  await newGlass.locator('[data-field="price"]').blur();
  await aluminum.locator("[data-aluminum-total]").waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  const integratedTotal = await page
    .locator(".quote-grand-total")
    .textContent();
  await page.locator("#quote-mode-quick").click();
  assert.match(
    await page.locator(".quick-hidden-notice").textContent(),
    /2 vidrios vinculados a aluminio/,
  );
  assert.equal(
    await page.locator("#quick-result .quote-grand-total").textContent(),
    integratedTotal,
  );
  await page.locator("#quote-mode-full").click();
  await page.locator("#quote-save").click();
  const read = () =>
    page.evaluate(
      (id) =>
        VSStorage.read(VSStorage.keys.presupuestos, []).find(
          (q) => q.id === id,
        ),
      id,
    );
  await page.waitForFunction(
    (id) =>
      VSStorage.read(VSStorage.keys.presupuestos, [])
        .find((q) => q.id === id)
        ?.lines.filter((line) => line.parentAluminumId).length === 2,
    id,
  );
  const saved = await read();
  assert.match(saved.lines[1].id, /^[0-9a-f-]{36}$/);
  assert.equal(saved.lines[0].parentAluminumId, saved.lines[1].id);
  assert.equal(saved.lines[3].parentAluminumId, saved.lines[1].id);
  assert.equal(Number(saved.lines[3].w), 120);
  assert.equal(Number(saved.lines[3].price), 45);
  assert.equal(saved.lines[2].tariff, "mapfre-2026-A2T");
  await page.evaluate((id) => vidresQuoteOpenSaved(id), id);
  assert.equal(await linked.count(), 2);
  const expected = await page.evaluate((q) => {
    const breakdown = VSCalculations.quoteDetails(q);
    const group = VSCalculations.aluminumGroups(
      q.lines,
      breakdown.lines,
    ).parents.get(1);
    const amounts = (line) =>
      [line.materialCost, line.materialMargin, line.sale].map(VSUtils.money);
    return {
      sale: VSUtils.money(group.customerSale),
      internal: [
        amounts(breakdown.lines[1]),
        ...group.glass.map((index) => amounts(breakdown.lines[index])),
        amounts(group),
      ],
      totals: Object.values(breakdown.totals).map(VSUtils.money),
      profit: VSUtils.money(VSCalculations.quoteProfit(breakdown, q).amount),
    };
  }, saved);
  await page.locator("#quote-pdf").click();
  const rows = page.locator("#quote-print .quote-doc-items tbody tr");
  const grouped = rows.filter({ hasText: "Puerta integrada" });
  await grouped.waitFor({ state: "attached" });
  assert.equal(await rows.count(), 3); // Aluminio integrado, vidrio MAPFRE y YYT.
  assert.equal(await grouped.locator("img.quote-aluminum-drawing").count(), 1);
  assert.match(
    await grouped.textContent(),
    /Float de prueba.*2 ud\..*Montaje integrado.*Recargo energético.*Laminado integrado 6 mm/,
  );
  assert.equal(await grouped.locator("td").last().textContent(), expected.sale);
  assert.equal(
    await page
      .locator("#quote-print .quote-doc-extra, #quote-print .quote-doc-energy")
      .count(),
    0,
  );
  await page.locator("#quote-pdf-internal").click();
  await page
    .locator("#quote-print .quote-doc-internal")
    .waitFor({ state: "attached" });
  assert.equal(await rows.count(), 6);
  const internalRows = await rows.evaluateAll((items) =>
    items.map((row) => ({
      className: row.className,
      drawing: row.querySelectorAll("img.quote-aluminum-drawing").length,
      label: row.cells[0].textContent,
      amounts: [...row.cells].slice(1).map((cell) => cell.textContent),
    })),
  );
  assert.deepEqual(
    internalRows
      .slice(0, 4)
      .map(({ className, drawing, amounts }) => [className, drawing, amounts]),
    [
      ["quote-doc-aluminum-parent", 1, expected.internal[0]],
      ["quote-doc-linked-glass", 0, expected.internal[1]],
      ["quote-doc-linked-glass", 0, expected.internal[2]],
      ["quote-doc-aluminum-subtotal", 0, expected.internal[3]],
    ],
  );
  assert.match(internalRows[0].label, /Puerta integrada.*\+25 % sobre coste/);
  assert.match(
    internalRows[1].label,
    /Float de prueba.*2 ud\..*Montaje integrado.*Recargo energético.*\+20 % sobre coste.*Adicional incluido en la venta sin margen/,
  );
  assert.match(internalRows[2].label, /^Laminado integrado 6 mm/);
  assert.equal(internalRows[3].label, "Subtotal aluminio + vidrios");
  assert.match(internalRows[4].label, /^MAPFRE A2T/);
  assert.match(internalRows[5].label, /^MAPFRE YYT/);
  assert.deepEqual(
    await page.locator("#quote-print .quote-doc-totals td").allTextContents(),
    expected.totals,
  );
  assert.equal(
    await page.locator("#quote-print .quote-profit-value strong").textContent(),
    expected.profit,
  );
  assert.equal(await page.locator("#quote-print .quote-glass-cost").count(), 2);
  await checkInternalAluminumPricing(page, saved);
  await checkLargeIntegratedPdf(page, saved);
  await page.locator("#quote-whatsapp").click();
  await page.locator("#quote-message-dialog[open]").waitFor();
  const message = await page
    .locator("#quote-message-form textarea")
    .inputValue();
  assert.ok(message.includes(`Puerta integrada: ${expected.sale}`));
  assert.match(
    message,
    /\n  Float de prueba[^\n]*Montaje integrado[^\n]*\n  Laminado integrado 6 mm/,
  );
  assert.doesNotMatch(message, /Subtotal|Margen configurado|sin margen/);
  await page.locator("#quote-message-cancel").click();
  await linked
    .last()
    .getByRole("button", { name: "Desvincular vidrio" })
    .click();
  assert.equal(await linked.count(), 1);
  assert.equal(
    await page.locator(".quote-grand-total").textContent(),
    integratedTotal,
  );
  const remove = aluminum.getByRole("button", {
    name: "Eliminar",
    exact: true,
  });
  const dialog = page.getByRole("dialog", {
    name: "Eliminar partida de aluminio",
  });
  await remove.click();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  assert.equal(await linked.count(), 1);
  await remove.click();
  await dialog
    .getByRole("button", { name: "Dejar los vidrios independientes" })
    .click();
  await aluminum.waitFor({ state: "detached" });
  assert.equal(await aluminum.count(), 0);
  assert.equal(await linked.count(), 0);
  assert.equal(await page.locator(".quote-line").count(), 3);
  await page.locator("#quote-add-aluminum").click();
  assert.equal(await aluminum.count(), 1);
  await aluminum.locator("[data-aluminum-glass-picker]").selectOption("0");
  await aluminum.getByRole("button", { name: "Vincular vidrio" }).click();
  await remove.click();
  await dialog
    .getByRole("button", { name: "Eliminar también los vidrios" })
    .click();
  await aluminum.waitFor({ state: "detached" });
  assert.equal(await page.locator(".quote-line").count(), 2);
  if (previousViewport) await page.setViewportSize(previousViewport);
  await page.evaluate(() => vidresNavigate("inicio"));
  console.log(
    "PASS aluminio integrado: alta, vínculo y desvínculo, MAPFRE, móvil, Rápido/Completo, guardado, PDF, WhatsApp y eliminación",
  );
}

async function checkInternalAluminumPricing(page, saved) {
  const variants = await page.evaluate((quote) => {
    const docs = VSQuoteDocuments.create({
      config: () => ({}),
      clientData: () => ({}),
      details: VSCalculations.quoteDetails,
      isNonGlass: VSCalculations.isNonGlass,
      glassName: (line) => line.glass,
      measures: () => "Medidas de prueba",
      pricing: (quote) => quote.pricing,
      pdfOptions: () => ({}),
      addDays: (date) => date,
    });
    const [glass, aluminum, mapfre, independent] = quote.lines;
    delete independent.parentAluminumId;
    const host = document.createElement("section");
    const render = (pricing, source = glass) => {
      docs.renderQuoteDocument(
        host,
        { ...quote, lines: [source, aluminum, mapfre, independent], pricing },
        true,
      );
      return [...host.querySelectorAll(".quote-doc-items tbody tr")].map(
        (row) => ({ label: row.cells[0].textContent, row: row.className }),
      );
    };
    return {
      fixed: render({ priceMode: "fixed", fixedPrice: "90", margin: "15" }),
      sale: render({ margin: "35,5", marginMode: "sale" }),
      glass: render({ margin: 0, marginScope: "glass", marginMode: "sale" }),
      missing: render({}),
      unlinked: render({}, { ...glass, parentAluminumId: undefined }),
    };
  }, saved);
  assert.match(variants.fixed[1].label, /Tarifa fija de venta por m²/);
  assert.doesNotMatch(variants.fixed[1].label, /15 %/);
  assert.match(variants.sale[1].label, /\+35,5 % sobre venta sin IVA/);
  assert.match(
    variants.glass[1].label,
    /0 % sobre coste del cristal, canto pulido y recargos/,
  );
  assert.match(variants.missing[1].label, /Margen configurado no disponible/);
  assert.equal(variants.fixed[2].label, "Subtotal aluminio + vidrio");
  assert.equal(variants.fixed[4].row, "");
  assert.ok(variants.unlinked.every(({ row }) => !row));
}

async function checkLargeIntegratedPdf(page, saved) {
  const { pdf, amount, internalPdf } = await page.evaluate(async (q) => {
    const aluminum = q.lines[1];
    q.pdfOptions = { dimensions: false, quantity: false, unitPrice: true };
    q.lines = [
      aluminum,
      ...Array.from({ length: 68 }, (_, index) => ({
        ...q.lines[0],
        glass: `Referencia ${String(index + 1).padStart(3, "0")} vidrio laminado de prueba para la puerta integrada`,
        extraMode: "included",
      })),
      {
        kind: "concept",
        description: "Mano de obra oculta en PDF multipágina",
        amount: 12.34,
        distributionMode: "allocate",
        distributionTargetIds: [aluminum.id],
      },
    ];
    const docs = VSQuoteDocuments.create({
      config: () => ({}),
      clientData: () => ({}),
      details: VSCalculations.quoteDetails,
      isNonGlass: VSCalculations.isNonGlass,
      glassName: (line) => line.glass,
      measures: (w, h) => `${w} × ${h} cm`,
      pricing: (quote) => quote.pricing,
      pdfOptions: (quote) => quote.pdfOptions,
      addDays: (date) => date,
    });
    const host = document.createElement("section");
    docs.renderQuoteDocument(host, q);
    const cells = host.querySelector(".quote-doc-items tbody tr").cells;
    if (
      cells.length !== 3 ||
      cells[1].textContent ||
      /ud\.|0,600/.test(cells[0].textContent)
    )
      throw Error(
        "El grupo muestra una cantidad, medida o precio unitario oculto.",
      );
    const amount = cells[2].textContent.replace(/[^\d,]/g, "");
    const createPdf = async () =>
      Array.from(
        new Uint8Array(
          await VSQuotePDF.create(
            host,
            "presupuesto-integrado.pdf",
          ).arrayBuffer(),
        ),
      );
    const pdf = await createPdf();
    docs.renderQuoteDocument(host, q, true);
    return { pdf, amount, internalPdf: await createPdf() };
  }, saved);
  const { binary, text } = readPdf(pdf);
  assert.ok([...binary.matchAll(/\/Type \/Page\b/g)].length > 1);
  assert.match(text, /Referencia 001/);
  assert.match(text, /Referencia 068/);
  assert.doesNotMatch(
    text,
    /Mano de obra oculta|Subtotal aluminio|Margen configurado/,
  );
  assert.equal([...text.matchAll(/\/I\d+ Do\b/g)].length, 1);
  assert.equal(
    [...text.matchAll(/\(([^()]*)\) Tj/g)].filter(
      ([, cell]) => cell.replace(/[^\d,]/g, "") === amount,
    ).length,
    2, // Un importe de grupo y la misma base imponible en el resumen.
  );
  const internal = readPdf(internalPdf);
  assert.ok([...internal.binary.matchAll(/\/Type \/Page\b/g)].length > 1);
  assert.equal([...internal.text.matchAll(/\/I\d+ Do\b/g)].length, 1);
  const firstGlass = internal.text.lastIndexOf("Referencia 001");
  const lastGlass = internal.text.lastIndexOf("Referencia 068");
  const subtotal = internal.text.indexOf("Subtotal aluminio + vidrios");
  assert.ok(firstGlass > -1 && lastGlass > firstGlass && subtotal > lastGlass);
  assert.match(internal.text, /Reparto de mano de obra/);
}

function readPdf(pdf) {
  const { inflateSync } = require("node:zlib");
  const binary = Buffer.from(pdf).toString("latin1");
  const text = [...binary.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .map(([, stream]) => {
      try {
        return inflateSync(Buffer.from(stream, "latin1")).toString("latin1");
      } catch {
        return stream;
      }
    })
    .join("\n");
  return { binary, text };
}
