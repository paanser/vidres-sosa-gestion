const { readFile } = require("node:fs/promises");
const assert = require("node:assert/strict");

module.exports = async (page) => {
  await page.locator('#nav [data-page="proveedores"]').click();
  const quick = page.locator("#material-quick-form");
  const directory = page.getByRole("region", {
    name: "Directorio de proveedores",
  });
  const supplierSearch = directory.getByRole("searchbox", {
    name: "Buscar proveedor",
  });
  const catalog = page.locator("#supplier-products");
  const results = catalog.locator("#material-results");
  const detail = page.getByRole("region", { name: "Detalle del producto" });
  const backToDirectory = () =>
    catalog.getByRole("button", { name: "Proveedores" }).click();
  const backToProducts = () =>
    detail.getByRole("button", { name: "Volver a productos" }).click();
  await directory.waitFor();
  await directory
    .getByRole("button", { name: "Ver productos de ARAMAR" })
    .click();
  const first = catalog.locator('[data-open-product="aramar-1028100"]');
  await results.locator("[data-open-product]").first().waitFor();
  assert.equal(
    await catalog
      .locator('[data-catalog-view="list"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await results.locator("[data-open-product]").count(), 24);
  for (const term of [
    "1028100",
    "Barra 1996",
    "carriles",
    "124,14",
    "124.14",
    "146,05€",
  ]) {
    await catalog.locator("#material-search").fill(term);
    await first.waitFor();
  }
  await catalog.locator("#material-search").clear();
  await catalog.getByRole("button", { name: "Filtros" }).click();
  await catalog.locator("#material-category").selectOption("Correderas aéreas");
  await results.locator("[data-open-product]").first().waitFor();
  await catalog.locator("#material-search").fill("carriles");
  await first.waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await catalog.locator("#material-category").selectOption("");
  await catalog.locator("#material-toggle-filters").click();
  await catalog.locator('[data-catalog-view="grid"]').click();
  assert.ok(
    await first
      .locator("img")
      .evaluate((img) => img.complete && img.naturalWidth > 0),
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await first.click();
  const photo = detail.locator(".material-photo-panel");
  await photo.getByRole("button", { name: "Ampliar foto" }).click();
  await photo.getByRole("button", { name: "Cerrar" }).click();
  await photo
    .locator("input")
    .setInputFiles(
      require("node:path").resolve(
        __dirname,
        "../catalog-images/aramar/14.webp",
      ),
    );
  await photo.locator("[data-remove]").waitFor();
  await page.waitForFunction(() =>
    document.querySelector("[data-enlarge] img")?.src.startsWith("blob:"),
  );
  await detail.getByText("Editar producto", { exact: true }).click();
  await detail
    .locator('[data-edit-product] [name="name"]')
    .fill("Perfil ARAMAR de prueba");
  await detail.getByRole("button", { name: "Guardar producto" }).click();
  await detail
    .getByRole("heading", { name: "Perfil ARAMAR de prueba" })
    .waitFor();
  await page.reload();
  await page.locator('#nav [data-page="proveedores"]').click();
  await directory
    .getByRole("button", { name: "Ver productos de ARAMAR" })
    .click();
  await catalog.locator("#material-search").fill("Perfil ARAMAR de prueba");
  await first.click();
  await photo.locator("[data-remove]").click();
  await page.waitForFunction(() =>
    document.querySelector("[data-enlarge] img")?.src.endsWith("/14.webp"),
  );
  await backToProducts();
  await backToDirectory();
  console.log(
    "PASS ARAMAR: listado, precios, cuadrícula móvil, foto privada y nombre persistente",
  );
  assert.equal(await quick.isVisible(), false);
  assert.equal(await results.isVisible(), false);
  await page.locator("#material-new-supplier").click();
  const supplierEditor = page.locator("#supplier-editor");
  await supplierEditor.locator('[name="name"]').fill("Suministros Delta");
  await supplierEditor.locator('[name="contact"]').fill("Marta");
  await supplierEditor.locator('[name="email"]').fill("compras@example.com");
  await supplierEditor
    .getByRole("button", { name: "Guardar proveedor" })
    .click();
  const supplier = page.getByRole("region", { name: "Suministros Delta" });
  await supplier
    .getByText("Marta · compras@example.com")
    .waitFor({ state: "attached" });
  await supplierSearch.fill("suministros");
  assert.equal(
    await directory.locator("#supplier-count").innerText(),
    "1 proveedor",
  );
  await supplier
    .getByRole("button", { name: "Ver productos de Suministros Delta" })
    .click();
  await catalog.getByText("Aún no hay productos en este catálogo.").waitFor();
  assert.equal(await quick.isVisible(), false);
  await catalog.getByRole("button", { name: "Añadir producto" }).click();
  assert.equal(
    await quick.locator('[name="supplier"]').inputValue(),
    "Suministros Delta",
  );
  const names = [
    "Silicona neutra",
    "Perfil en U",
    "Guía superior",
    "Tornillo inox",
    "Junta negra",
  ];
  await quick.locator('[name="category"]').fill("Consumibles taller");
  await quick.locator('[name="supplier"]').fill("Suministros Delta");
  for (const [index, name] of names.entries()) {
    await quick.locator('[name="name"]').fill(name);
    await quick.locator('[name="price"]').fill(index === 1 ? "60" : "5");
    if (index === 1) {
      await quick.locator('[name="unit"]').fill("barra");
      await quick.locator("summary").click();
      await quick.locator('[name="barLength"]').fill("6");
    }
    await quick.locator('[name="price"]').press("Enter");
    await page
      .locator("#material-status")
      .filter({ hasText: name + " guardado." })
      .waitFor();
    assert.equal(
      await quick.locator('[name="category"]').inputValue(),
      "Consumibles taller",
    );
    assert.equal(
      await quick.locator('[name="supplier"]').inputValue(),
      "Suministros Delta",
    );
  }
  assert.equal(await results.locator("[data-open-product]").count(), 5);
  await results.getByRole("button", { name: "Silicona neutra" }).click();
  const silicone = page
    .locator(".material-card")
    .filter({ has: page.getByRole("heading", { name: names[0] }) });
  await silicone.getByText("Añadir otro proveedor/precio").click();
  const offer = silicone.locator("[data-add-offer]");
  await offer.locator('[name="supplier"]').fill("Proveedor Norte");
  await offer.locator('[name="price"]').fill("4,50");
  await offer.locator('[name="date"]').fill("2025-01-15");
  await offer.locator('[name="offerReference"]').fill("NORTE-450");
  await offer.getByRole("button", { name: "Añadir oferta" }).click();
  await silicone
    .locator(".material-offers li")
    .filter({ hasText: "Proveedor Norte" })
    .waitFor();
  assert.match(
    await silicone.locator(".material-best").textContent(),
    /Suministros Delta/,
  );
  assert.match(
    await silicone
      .locator(".material-offers li")
      .filter({ hasText: "Proveedor Norte" })
      .textContent(),
    /hace .*15\/01\/2025/,
  );
  await silicone
    .locator(".material-offers li")
    .filter({ hasText: "Suministros Delta" })
    .getByRole("button", { name: "Marcar preferida" })
    .click();
  await silicone
    .locator(".material-offers li")
    .filter({ hasText: "Suministros Delta" })
    .getByText("Preferida", { exact: true })
    .waitFor();
  await backToProducts();
  assert.match(
    await results.getByRole("button", { name: "Silicona neutra" }).innerText(),
    /5,00/,
  );
  await backToDirectory();
  assert.equal(await supplierSearch.inputValue(), "suministros");
  assert.equal(
    await supplier
      .getByRole("button", { name: "Ver productos de Suministros Delta" })
      .evaluate((button) => document.activeElement === button),
    true,
  );
  await supplierSearch.clear();
  await directory
    .getByRole("button", { name: "Ver productos de Proveedor Norte" })
    .click();
  assert.equal(await results.locator("[data-open-product]").count(), 1);
  assert.match(
    await results.getByRole("button", { name: "Silicona neutra" }).innerText(),
    /4,50/,
  );
  const search = catalog.getByRole("searchbox");
  await search.fill("sin coincidencias");
  await results.getByText("No hay productos para esta búsqueda.").waitFor();
  await search.fill("norte-450");
  await results.getByRole("button", { name: "Silicona neutra" }).click();
  await backToProducts();
  assert.equal(await search.inputValue(), "norte-450");
  await backToDirectory();
  await directory.getByRole("button", { name: "Todos los materiales" }).click();
  await catalog.getByRole("button", { name: "Filtros" }).click();
  await catalog
    .locator("#material-category")
    .selectOption("Consumibles taller");
  await catalog.getByRole("button", { name: "Filtros (1)" }).waitFor();
  await page.getByText("Categorías y margen sugerido").click();
  const settings = page.locator("#material-settings");
  await settings
    .locator('[name="oldCategory"]')
    .selectOption("Consumibles taller");
  await settings.locator('[name="category"]').fill("Consumibles de taller");
  await settings.locator('[name="margin"]').fill("12,5");
  await settings.getByRole("button", { name: "Guardar ajustes" }).click();
  await catalog
    .locator("#material-category option")
    .filter({ hasText: "Consumibles de taller" })
    .waitFor({ state: "attached" });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );

  await page.locator('#nav [data-page="presupuestos"]').click();
  await page.locator("#quote-new").click();
  await page.locator("#quote-client").fill("Cliente catálogo de prueba");
  const glass = page.locator('[data-line="0"]');
  await glass.locator('[data-field="w"]').fill("1.200");
  await glass.locator('[data-field="h"]').fill("1.200");
  await glass.locator('[data-field="glass"]').fill("Cristal de prueba");
  await glass.locator('[data-field="glass"]').blur();
  await glass.locator('[data-field="price"]').fill("100");
  await page.locator("#quote-energy-disabled").check();
  await page.locator("#quote-add-material").click();
  const dialog = page.locator("#quote-material-catalog");
  const selectMaterial = async (search, name) => {
    await dialog.locator("[data-material-picker] button").click();
    const searchDialog = page.locator(".select-search-dialog[open]");
    await searchDialog.getByRole("searchbox").fill(search);
    await searchDialog.getByRole("button", { name }).click();
  };
  const supplierFilter = dialog.locator("#quote-material-supplier");
  const categoryFilter = dialog.locator("#quote-material-category");
  await supplierFilter.selectOption("ARAMAR");
  await selectMaterial("124,14", "Perfil ARAMAR de prueba");
  assert.match(
    await dialog.locator("#quote-material-offer option").textContent(),
    /ARAMAR/,
  );
  await supplierFilter.selectOption("Proveedor Norte");
  await selectMaterial("silicona", names[0]);
  assert.equal(await dialog.locator("#quote-material-offer option").count(), 1);
  assert.match(
    await dialog.locator("#quote-material-offer option").textContent(),
    /Proveedor Norte/,
  );
  const category = await page.evaluate(
    (name) => VSCatalog.products().find((item) => item.name === name).category,
    names[0],
  );
  await categoryFilter.selectOption(category);
  assert.match(
    await dialog.locator("#quote-material-product").textContent(),
    /Silicona neutra/,
  );
  await dialog.locator("[data-material-picker] button").click();
  const quoteSearch = page
    .locator(".select-search-dialog[open]")
    .getByRole("searchbox");
  await quoteSearch.fill("Reuglass");
  assert.equal(
    await page
      .locator(".select-search-dialog[open] .select-search-results li")
      .count(),
    0,
  );
  await quoteSearch.press("Escape");
  await supplierFilter.selectOption("");
  await categoryFilter.selectOption("");

  const quantity = dialog.locator('[data-field="materialQuantity"]');
  const mode = dialog.locator('[data-field="extraMode"]');
  const margin = dialog.locator('[data-field="materialMargin"]');
  await selectMaterial("proveedor norte", names[0]);
  assert.match(
    await dialog.locator("#quote-material-offer option:checked").textContent(),
    /Suministros Delta.*5,00/,
  );
  const offerSelect = dialog.locator("#quote-material-offer");
  await offerSelect.selectOption({
    label: await offerSelect
      .locator("option")
      .filter({ hasText: "Proveedor Norte" })
      .textContent(),
  });
  assert.match(
    await offerSelect.locator("option:checked").textContent(),
    /4,50/,
  );
  await offerSelect.selectOption({
    label: await offerSelect
      .locator("option")
      .filter({ hasText: "Suministros Delta" })
      .textContent(),
  });
  assert.equal(await margin.inputValue(), "12.5");
  await dialog.getByRole("button", { name: "Añadir y seguir" }).click();
  assert.equal(
    await quantity.evaluate((input) => input.validity.valueMissing),
    true,
  );
  await quantity.fill("2");
  await margin.fill("0");
  await dialog.getByRole("button", { name: "Añadir y seguir" }).click();

  await selectMaterial("consumibles de taller", names[1]);
  await quantity.fill("3");
  await dialog.locator('[data-field="materialQuantityUnit"]').selectOption("m");
  await margin.fill("20");
  await mode.selectOption("included");
  await dialog.getByRole("button", { name: "Añadir y seguir" }).click();

  await dialog.getByText("Crear producto en el catálogo").click();
  const create = dialog.locator("[data-material-create]");
  for (const [field, value] of Object.entries({
    name: "Sellador en polvo",
    category: "Consumibles de taller",
    supplier: "Suministros Delta",
    unit: "kg",
    price: "2,50",
  }))
    await create.locator(`[name="${field}"]`).fill(value);
  await create
    .getByRole("button", { name: "Guardar y preparar partida" })
    .click();
  await quantity.fill("4");
  assert.equal(await mode.inputValue(), "included");
  await mode.selectOption("separate");
  await margin.fill("0");
  await dialog.getByRole("button", { name: "Añadir y cerrar" }).click();

  assert.deepEqual(
    await page
      .locator("#quote-lines .quote-line")
      .evaluateAll((rows) =>
        rows.map((row) => [
          row.dataset.line,
          row.querySelector('[data-field="description"], [data-field="glass"]')
            ?.value,
        ]),
      ),
    [
      ["0", "Cristal de prueba"],
      ["1", "Silicona neutra"],
      ["2", "Perfil en U"],
      ["3", "Sellador en polvo"],
    ],
    await dialog.locator("[data-material-notice]").textContent(),
  );
  const last = page.locator('[data-line="3"]');
  await last.locator('[data-field="materialQuantity"]').fill("5");
  await last.locator('[data-field="materialUnitPrice"]').fill("3");
  await page.locator("#quote-save").click();
  const saved = await page.waitForFunction(() =>
    VSStorage.read(VSStorage.keys.presupuestos, []).find(
      (quote) => quote.client === "Cliente catálogo de prueba",
    ),
  );
  const quote = await saved.jsonValue();
  assert.deepEqual(
    quote.lines
      .slice(1)
      .map((line) => [
        line.materialQuantity,
        line.materialMargin,
        line.extraMode,
      ]),
    [
      [2, 0, "separate"],
      [3, 20, "included"],
      [5, 0, "separate"],
    ],
  );
  assert.equal(quote.lines[1].materialSnapshot.price, 5);
  assert.equal(quote.lines[3].materialSnapshot.price, 2.5);
  assert.equal(quote.lines[3].materialUnitPrice, 3);

  await page.locator(".quote-document-options > summary").click();
  await page.locator('[data-pdf-option="unitPrice"]').check();
  await page.locator("#quote-pdf").click();
  const document = page.locator("#quote-print");
  const items = document.locator(".quote-doc-items tbody");
  await items
    .filter({ hasText: "Sellador en polvo" })
    .waitFor({ state: "attached" });
  assert.match(await items.textContent(), /Silicona neutra · 2 ud.*10,00/);
  assert.match(await items.textContent(), /Sellador en polvo · 5 kg.*15,00/);
  assert.match(await items.textContent(), /Cristal de prueba.*125,00.*180,00/);
  assert.doesNotMatch(
    await items.textContent(),
    /Perfil en U|Suministros Delta/,
  );
  assert.match(
    await document.locator(".quote-doc-totals").textContent(),
    /205,00.*43,05.*248,05/,
  );
  assert.equal(await page.locator("#quote-pdf-result a").count(), 0);
  const downloaded = page.waitForEvent("download");
  await page
    .locator("#quote-pdf-result")
    .getByRole("button", { name: "Guardar PDF", exact: true })
    .click();
  const pdf = await downloaded;
  assert.equal(pdf.suggestedFilename(), `Presupuesto-${quote.id}-cliente.pdf`);
  assert.equal(
    (await readFile(await pdf.path())).subarray(0, 5).toString(),
    "%PDF-",
  );
  await page.locator("#quote-pdf-internal").click();
  assert.match(
    await items.textContent(),
    /Perfil en U · 3 m.*Suministros Delta.*30,00.*6,00.*36,00/,
  );
  await page.locator("#quote-whatsapp").click();
  const message = await page
    .locator('#quote-message-form [name="mensaje"]')
    .inputValue();
  assert.match(message, /Cristal de prueba.*180,00/);
  assert.match(message, /Sellador en polvo · 5 kg.*15,00/);
  assert.doesNotMatch(message, /Perfil en U|Suministros Delta/);
  await page.locator("#quote-message-cancel").click();

  const after = await page.evaluate(async (id) => {
    const data = await VSBackup.snapshot();
    VSBackup.validate({
      ...data,
      presupuestos: data.presupuestos.filter((quote) => quote.id === id),
    });
    const values = VSBackup.toValues(data);
    const materials = values[VSStorage.keys.preciosMateriales];
    materials.find(
      (product) => product.name === "Silicona neutra",
    ).offers[0].price = 99;
    await VSStorage.write(VSStorage.keys.preciosMateriales, materials);
    return VSCalculations.quoteDetails(
      VSStorage.read(VSStorage.keys.presupuestos, []).find(
        (quote) => quote.id === id,
      ),
    ).totals;
  }, quote.id);
  assert.deepEqual(after, { base: 205, iva: 43.05, total: 248.05 });

  await page.locator('#nav [data-page="proveedores"]').click();
  await supplier
    .getByRole("button", { name: "Ficha de Suministros Delta" })
    .click();
  await supplierEditor.getByRole("button", { name: "Eliminar ficha" }).click();
  await supplierEditor
    .getByText("Reasigna sus productos antes de eliminar el proveedor.")
    .waitFor();
  await supplierEditor.locator('[name="name"]').fill("Delta Renovado");
  await supplierEditor
    .getByRole("button", { name: "Guardar proveedor" })
    .click();
  const renamed = page.getByRole("region", { name: "Delta Renovado" });
  await renamed
    .getByText("Marta · compras@example.com")
    .waitFor({ state: "attached" });
  await renamed
    .getByRole("button", { name: "Ver productos de Delta Renovado" })
    .click();
  await results.getByRole("button", { name: "Tornillo inox" }).click();
  await detail.getByText("Editar producto").click();
  await detail.getByRole("button", { name: "Eliminar producto" }).click();
  await detail.waitFor({ state: "hidden" });
  await results
    .getByRole("button", { name: "Tornillo inox" })
    .waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(
      (id) =>
        VSStorage.read(VSStorage.keys.presupuestos, []).find(
          (quote) => quote.id === id,
        ).lines[1].materialSnapshot.supplier,
      quote.id,
    ),
    "Suministros Delta",
  );
  await catalog.getByRole("button", { name: "Añadir producto" }).click();
  await quick.locator('[name="name"]').fill("Baranda con descuento");
  await quick.locator('[name="category"]').fill("Herrajes");
  await quick.locator('[name="price"]').fill("98");
  await quick
    .getByRole("checkbox", { name: "Tengo descuento de proveedor" })
    .check();
  await quick.locator('[name="discountPercent"]').fill("20");
  await require("./check-offer-pricing-browser.cjs")(quick);
  const preview = quick.locator("[data-price-preview]");
  assert.match(await preview.textContent(), /Tu coste de compra78,40/);
  assert.match(await preview.textContent(), /Beneficio bruto19,60/);
  assert.match(await preview.textContent(), /Margen sobre la venta20/);
  await quick.getByRole("button", { name: "Guardar y añadir otro" }).click();
  const baranda = results.getByRole("button", {
    name: "Baranda con descuento",
  });
  await baranda.click();
  const profitability = detail.locator(".material-profit");
  assert.match(await profitability.textContent(), /Precio de tarifa98,00/);
  await detail
    .getByRole("button", { name: "Editar precio y descuento" })
    .click();
  const discountForm = detail.locator("[data-current-offer] form");
  assert.equal(await discountForm.locator('[name="price"]').inputValue(), "98");
  assert.equal(
    await discountForm.locator('[name="discountPercent"]').inputValue(),
    "20",
  );
  await detail.getByText("Editar producto").click();
  const productForm = detail.locator("[data-edit-product]");
  await productForm.locator('[name="salePrice"]').fill("100");
  assert.match(
    await productForm.locator("[data-price-preview]").textContent(),
    /Beneficio bruto21,60/,
  );
  await productForm.getByRole("button", { name: "Guardar producto" }).click();
  await profitability.getByText("Venta al cliente", { exact: true }).waitFor();

  await page.locator('#nav [data-page="presupuestos"]').click();
  await page.locator("#quote-new").click();
  await page
    .locator(".quote-editor")
    .getByRole("heading", { name: "Presupuesto · Sin guardar", exact: true })
    .waitFor();
  await page.locator("#quote-client").fill("Cliente margen de Baranda");
  await page.locator("#quote-add-material").click();
  await selectMaterial("Baranda", "Baranda con descuento");
  const pricingMode = dialog.locator('[data-field="materialPricingMode"]');
  const fixedSale = dialog.locator('[data-field="materialSaleUnitPrice"]');
  const salePreview = dialog.locator("[data-material-quote-preview]");
  assert.equal(await pricingMode.inputValue(), "tariff");
  assert.match(await salePreview.textContent(), /PVP: 100,00/);
  await quantity.fill("1");
  await pricingMode.selectOption("quoteMargin");
  assert.match(await salePreview.textContent(), /PVP: 78,40.*venta a coste/i);
  await pricingMode.selectOption("customMargin");
  await dialog
    .locator('[data-field="materialMarginBase"]')
    .selectOption("list");
  await margin.fill("12,5");
  assert.match(
    await salePreview.textContent(),
    /PVP: 110,25.*Incremento sobre tarifa/,
  );
  await pricingMode.selectOption("fixed");
  assert.equal(await fixedSale.inputValue(), "100");
  await fixedSale.fill("0,00");
  assert.match(
    await salePreview.textContent(),
    /PVP: 0,00.*venta con pérdida/i,
  );
  await fixedSale.fill("98");
  await dialog
    .getByRole("button", { name: "Añadir y cerrar", exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => document.activeElement?.id === "quote-add-material",
  );
  const barandaQuoteResult = page.locator(".quote-material-result");
  assert.match(
    await barandaQuoteResult.textContent(),
    /PVP: 98,00.*Venta sin IVA: 98,00.*Beneficio: 19,60/,
  );
  const barandaClient = "Cliente margen de Baranda";
  const savedBarandaResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/state") &&
      response.request().method() === "PUT" &&
      response
        .request()
        .postDataJSON()
        .values["vs-quote-prototype-v1"]?.some(
          (quote) => quote.client === barandaClient,
        ),
    { timeout: 10000 },
  );
  const [response] = await Promise.all([
    savedBarandaResponse,
    page.locator("#quote-save").press("Enter"),
  ]).catch(async (error) => {
    const feedback = await page
      .locator(".vs-notices, .quote-validation-error")
      .allTextContents();
    throw Error(
      `No se recibió el guardado de Baranda. ${feedback.filter(Boolean).join(" ")}`,
      { cause: error },
    );
  });
  assert.equal(response.status(), 200, await response.text());
  const savedBaranda = await page.waitForFunction(
    (client) =>
      VSStorage.read(VSStorage.keys.presupuestos, []).find(
        (quote) => quote.client === client,
      ),
    barandaClient,
  );
  const [barandaLine] = (await savedBaranda.jsonValue()).lines;
  assert.equal(barandaLine.materialSnapshot.price, 78.4);
  assert.equal(barandaLine.materialPricingMode, "fixed");
  assert.equal(barandaLine.materialSaleUnitPrice, 98);
  await page.locator("#quote-pdf").click();
  await items
    .filter({ hasText: "Baranda con descuento" })
    .waitFor({ state: "attached" });
  assert.match(await items.textContent(), /Baranda con descuento.*98,00/);
  assert.doesNotMatch(await items.textContent(), /78,40|19,60|Delta Renovado/);

  await page.locator('#nav [data-page="proveedores"]').click();
  await renamed
    .getByRole("button", { name: "Ver productos de Delta Renovado" })
    .click();
  await baranda.click();
  await detail
    .getByRole("button", { name: "Editar precio y descuento" })
    .click();
  await discountForm
    .getByRole("checkbox", { name: "Tengo descuento de proveedor" })
    .uncheck();
  assert.equal(
    await discountForm.locator('[name="discountPercent"]').isVisible(),
    false,
  );
  await discountForm.getByRole("button", { name: "Guardar oferta" }).click();
  await detail
    .locator(".material-best")
    .getByText("98,00", { exact: false })
    .waitFor();
  const prices = await page.evaluate(
    (quoteId) => {
      const product = VSCatalog.products().find(
        (item) => item.name === "Baranda con descuento",
      );
      const quote = VSStorage.read(VSStorage.keys.presupuestos, []).find(
        (item) => item.id === quoteId,
      );
      return [
        product.offers[0].discountPercent ?? null,
        quote.lines[0].materialSnapshot.price,
      ];
    },
    (await savedBaranda.jsonValue()).id,
  );
  assert.deepEqual(prices, [null, 78.4]);

  await page.locator('#nav [data-page="inicio"]').click();
  console.log(
    "PASS catálogo y presupuestos: alta rápida, ofertas, cantidades, reparto, PDF, WhatsApp y copia JSON",
  );
};
