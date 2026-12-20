const selectBySearch = require("./search-select-browser.cjs");
const assert = require("node:assert/strict");
module.exports = async (page, context, root) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const slowSave = async (route) => {
    if (route.request().method() === "PUT")
      await new Promise((resolve) => setTimeout(resolve, 150));
    await route.fallback();
  };
  await page.route("**/api/state", slowSave);
  await page.evaluate(async () => {
    const keys = VSStorage.keys,
      values = VSStorage.values();
    values[keys.trabajos].push({
      id: "VS-OPS",
      cliente: "Obra de prueba",
      referencia: "Portal norte · Local 2",
      descripcion: "Sustitución de templado",
      estado: "Para instalar",
      responsable: "Pau",
      fecha: "2026-11-13",
      hora: "10:00",
      duracion: "60",
    });
    values[keys.trabajos].push({
      id: "VS-OPS-B",
      cliente: "Conflicto",
      estado: "Pendiente",
      responsable: "Pau",
      fecha: "2026-11-13",
      hora: "10:30",
      duracion: "60",
    });
    values[keys.mediciones].push({
      id: "measure-ops",
      trabajo: "VS-OPS",
      ancho: 120,
      alto: 50,
      cantidad: 8,
      tipo: 'Templado "A" & <prueba>',
      espesor: "6",
      observaciones: "Canto pulido",
      croquis: {
        strokes: [
          {
            points: [
              [10, 10],
              [150, 10],
              [150, 100],
              [10, 100],
              [10, 10],
            ],
          },
        ],
        dims: [],
      },
    });
    values[keys.mediciones].push({
      id: "measure-ops-incomplete",
      trabajo: "VS-OPS",
      ancho: 33,
      alto: "",
      cantidad: 1,
      tipo: "Monolítico sin alto",
    });
    values[keys.presupuestos].push({
      id: "QUOTE-OPS-GLASS",
      job: "VS-OPS",
      client: "Obra de prueba",
      lines: [
        {
          kind: "aluminum",
          id: "715be10d-f1ba-448d-9e83-422734385597",
          description: "Puerta metálica",
          amount: 80,
        },
        {
          id: "7cef41ac-d24e-48b2-967c-5f3b2ac4dc60",
          parentAluminumId: "715be10d-f1ba-448d-9e83-422734385597",
          glass: "Vidrio laminado",
          w: 60,
          h: 40,
          qty: 1,
          price: 100,
          matricula: "0008-LÁM",
        },
        { kind: "concept", description: "Mano de obra auxiliar", amount: 10 },
        { tariff: "mapfre-2026-A2T", w: 35, h: 25, qty: 1 },
        { tariff: "mapfre-2026-ZB9", qty: 1, mapfrePrice: 55, mapfreTsr: true },
      ],
    });
    values[keys.proveedores].push({
      id: "supplier-ops",
      name: "Fábrica <prueba>",
    });
    await VSStorage.replaceValues(values);
    vidresReloadData();
    VSOperations.open();
  });
  const dialog = page.locator("#operations-dialog");
  await dialog
    .locator(".operations-alerts")
    .getByRole("button", { name: /Portal norte · Local 2/ })
    .waitFor();
  await dialog.locator('[name="week"]').fill("2026-11-13");
  await dialog.locator('[name="week"]').dispatchEvent("change");
  await dialog
    .locator("#operations-agenda")
    .getByRole("button", { name: /Portal norte · Local 2/ })
    .click();
  await dialog
    .getByRole("heading", {
      name: /Obra de prueba · Portal norte · Local 2 · VS-OPS/,
    })
    .waitFor();
  const submit = async () => {
    await dialog.locator('form button[type="submit"]').click();
    await dialog
      .getByText("Guardado y confirmado por el servidor.", { exact: true })
      .waitFor();
  };
  await dialog
    .getByRole("button", { name: "Vidrios cortados", exact: true })
    .click();
  await dialog
    .getByRole("button", { name: "+ Añadir vidrio / espejo", exact: true })
    .click();
  const report = dialog.getByRole("button", {
    name: "Informe técnico PDF",
    exact: true,
  });
  assert.equal(await report.count(), 0);
  const checkReport = async () => {
    assert.ok(await report.isVisible());
    await report.click();
    const save = dialog
      .locator("#operations-pdf")
      .getByRole("button", { name: "Guardar PDF", exact: true });
    await save.waitFor();
    assert.ok(
      await dialog.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth &&
          ["#operations-pdf", '[data-op-section="vidrios"]'].every((sel) => {
            const box = el.querySelector(sel);
            return box.scrollWidth <= box.clientWidth;
          }),
      ),
    );
    const pending = page.waitForEvent("download");
    await save.click();
    const pdf = await pending;
    assert.equal(pdf.suggestedFilename(), "vidrios-cortados-VS-OPS.pdf");
    assert.equal(
      (await require("node:fs/promises").readFile(await pdf.path()))
        .subarray(0, 5)
        .toString(),
      "%PDF-",
    );
  };
  const count = dialog.locator(".cut-glass-count");
  assert.equal(await count.count(), 0);
  const cutEditor = dialog.locator('[data-op-form="cut-glass-save"]');
  await cutEditor.locator('[name="descripcion"]').fill("Espejo 4 mm");
  const unit = await page.evaluate(() => VSMeasureInput.unit());
  const dimension = (cm) =>
    unit === "m"
      ? String(cm / 100)
      : unit === "mm"
        ? String(cm * 10)
        : String(cm);
  await cutEditor.locator('[name="ancho"]').fill(dimension(55));
  await cutEditor.locator('[name="alto"]').fill(dimension(49));
  await cutEditor.locator('[name="cantidad"]').fill("2");
  await cutEditor.locator('[name="matricula"]').fill("  0007-ÁRBOL <&>  ");
  assert.equal(
    await cutEditor.locator('[name="matricula"]').getAttribute("maxlength"),
    "100",
  );
  const geometry = () =>
    cutEditor.evaluate(
      (form) =>
        form.scrollWidth <= form.clientWidth &&
        document.documentElement.scrollWidth <= innerWidth,
    );
  assert.equal(await geometry(), true);
  await submit();
  const glasses = dialog.locator(
    '[data-op-section="vidrios"] .operations-card',
  );
  await checkReport();
  const manual = glasses.filter({ hasText: "Espejo 4 mm" });
  assert.equal(await count.textContent(), "1 pieza · 2 uds.");
  assert.equal(await manual.locator(".cut-glass-number").textContent(), "#1");
  assert.match(await manual.locator("p").first().textContent(), /· 2 ud\.$/);
  assert.equal(
    await manual.locator(".cut-glass-plate").textContent(),
    "Matrícula 0007-ÁRBOL <&>",
  );
  assert.ok(
    await manual.evaluate((card) => card.scrollWidth <= card.clientWidth),
  );
  await dialog
    .getByRole("button", { name: "Agenda y avisos", exact: true })
    .click();
  await dialog
    .locator("[data-op-job]")
    .locator("xpath=preceding-sibling::*[1]")
    .locator(".select-search-trigger")
    .click();
  const jobPicker = page.locator(".select-search-dialog:modal");
  await jobPicker.getByRole("searchbox").fill("07-arbol");
  await jobPicker
    .locator('.select-search-results button[value="VS-OPS"]')
    .click();
  await dialog
    .getByRole("button", { name: "Vidrios cortados", exact: true })
    .click();
  await manual.waitFor();
  const searchResults = await page.evaluate(() => {
    const records = VSStorage.read(VSStorage.keys.trabajos, []);
    return records
      .filter((job) => VSMilestones.matches(job, "job", "07-arbol"))
      .map((job) => job.id);
  });
  assert.deepEqual(searchResults, ["VS-OPS"]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await checkReport();
  await manual.getByRole("button", { name: "Editar" }).click();
  assert.equal(await geometry(), true);
  assert.equal(
    await cutEditor.locator('[name="matricula"]').inputValue(),
    "0007-ÁRBOL <&>",
  );
  await cutEditor.locator('[name="descripcion"]').fill("Espejo 4 mm revisado");
  await submit();
  assert.match(await manual.textContent(), /Espejo 4 mm revisado/);
  await manual.getByRole("button", { name: "Editar" }).click();
  await cutEditor.locator('[name="matricula"]').fill("SIN-GUARDAR");
  await page.evaluate(async () => {
    await VSStorage.updateValues((values) => {
      const job = values[VSStorage.keys.trabajos].find(
        (j) => j.id === "VS-OPS",
      );
      job.operativa.vidriosCortados[0].descripcion =
        "Espejo 4 mm revisado por otro usuario";
    });
  });
  await cutEditor.getByRole("button", { name: "Guardar" }).click();
  await dialog.getByText(/La pieza cambió o se eliminó/).waitFor();
  assert.equal(
    await cutEditor.locator('[name="matricula"]').inputValue(),
    "SIN-GUARDAR",
  );
  await dialog.getByRole("button", { name: /Volver a gestión/ }).click();
  assert.match(
    await manual.textContent(),
    /revisado por otro usuario.*0007-ÁRBOL/,
  );
  await dialog.getByRole("button", { name: "Traer piezas" }).click();
  const picker = dialog.locator('[data-op-form="cut-glass-pick"]');
  assert.equal(await picker.getByRole("checkbox").count(), 4);
  assert.equal(await picker.getByText("Mano de obra auxiliar").count(), 0);
  assert.equal(await picker.getByText("Puerta metálica").count(), 0);
  await picker.getByRole("checkbox", { name: /Monolítico sin alto/ }).check();
  await picker.getByRole("checkbox", { name: /Vidrio laminado/ }).check();
  await picker.getByRole("checkbox", { name: /Luna flotada/ }).check();
  await picker.getByRole("button", { name: "Revisar piezas" }).click();
  const imported = cutEditor.locator("fieldset");
  assert.equal(await imported.count(), 3);
  assert.equal(
    await imported.first().locator('[name="alto"]').inputValue(),
    "",
  );
  assert.equal(
    await imported.nth(1).locator('[name="matricula"]').inputValue(),
    "0008-LÁM",
  );
  await imported.first().locator('[name="alto"]').fill(dimension(21));
  await submit();
  const sources = await page.evaluate(() => {
    const keys = VSStorage.keys;
    const job = VSStorage.read(keys.trabajos, []).find(
      (j) => j.id === "VS-OPS",
    );
    const quote = VSStorage.read(keys.presupuestos, []).find(
      (q) => q.id === "QUOTE-OPS-GLASS",
    );
    const measure = VSStorage.measurements
      .get()
      .find((m) => m.id === "measure-ops-incomplete");
    return {
      glasses: job.operativa.vidriosCortados,
      plate: quote.lines[1].matricula,
      height: measure.alto,
    };
  });
  assert.deepEqual(
    sources.glasses.map((p) => p.origen),
    [
      undefined,
      { medicionId: "measure-ops-incomplete" },
      {
        quoteId: "QUOTE-OPS-GLASS",
        lineId: "7cef41ac-d24e-48b2-967c-5f3b2ac4dc60",
      },
      { quoteId: "QUOTE-OPS-GLASS", lineIndex: 3 },
    ],
  );
  assert.deepEqual(
    await glasses.locator(".cut-glass-number").allTextContents(),
    ["#1", "#2", "#3", "#4"],
  );
  assert.equal(await glasses.nth(1).locator(".cut-glass-plate").count(), 0);
  assert.equal(
    await count.textContent(),
    "4 piezas · " +
      sources.glasses.reduce((n, p) => n + p.cantidad, 0) +
      " uds.",
  );
  assert.equal(sources.glasses[1].alto, 21);
  assert.equal(sources.plate, "0008-LÁM");
  assert.equal(sources.height, "");
  await dialog.getByRole("button", { name: "Traer piezas" }).click();
  assert.equal(await picker.locator("input:disabled").count(), 2);
  assert.match(
    await picker
      .getByRole("checkbox", { name: /Luna flotada/ })
      .evaluate((input) => input.parentElement.textContent),
    /Comprueba si ya la trajiste/,
  );
  await dialog.getByRole("button", { name: /Volver a gestión/ }).click();
  await page.evaluate(() => (window.probarPregunta = true));
  await manual.getByRole("button", { name: "Eliminar" }).click();
  await page.locator("[data-question-cancel]").click();
  await manual.waitFor();
  await manual.getByRole("button", { name: "Eliminar" }).click();
  await page.locator("[data-question-accept]").click();
  await manual.waitFor({ state: "detached" });
  await page.evaluate(() => (window.probarPregunta = false));
  assert.equal(await glasses.count(), 3);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() =>
    VSStorage.measurements.replace(
      VSStorage.measurements
        .get()
        .filter((m) => m.id !== "measure-ops-incomplete"),
    ),
  );
  await dialog.getByRole("button", { name: "Pedidos", exact: true }).click();
  console.log(
    "PASS vidrios cortados: alta, edición, borrado, búsqueda, copia de mediciones y presupuestos, duplicados y 390/1280 px",
  );
  await dialog.locator('[data-op="order"]').click();
  await selectBySearch(
    page,
    "#operations-dialog [data-order-supplier]",
    "Fábrica <prueba>",
    "fabrica",
  );
  assert.equal(
    await dialog.locator('[name="proveedor"]').inputValue(),
    "Fábrica <prueba>",
  );
  await dialog.locator('[name="entrega"]').fill("2026-11-12");
  await dialog.locator('[name="reviewed"]').check();
  await submit();
  assert.equal(await dialog.locator("script").count(), 0);
  await dialog.locator('[data-op="receive"]').click();
  assert.match(
    await dialog.locator("#operations-title").textContent(),
    /Fábrica <prueba>/,
  );
  assert.match(
    await dialog.locator("form label").textContent(),
    /Templado "A" & <prueba>/,
  );
  assert.equal(await dialog.locator("prueba").count(), 0);
  await dialog.locator('input[type="number"]').fill("6");
  await submit();
  await dialog.getByText("6 de 8 piezas recibidas", { exact: true }).waitFor();
  await dialog.locator('[data-op="edit-order"]').click();
  await dialog.locator('[name="referencia"]').fill("FAB-2026");
  await submit();
  await dialog.locator('[data-op="order-pdf"]').click();
  assert.equal(await dialog.locator("#operations-pdf a").count(), 0);
  let downloadPromise = page.waitForEvent("download");
  await dialog
    .locator("#operations-pdf")
    .getByRole("button", { name: "Guardar PDF", exact: true })
    .click();
  let download = await downloadPromise;
  const fs = require("node:fs/promises");
  assert.ok(
    (await fs.readFile(await download.path())).subarray(0, 5).toString() ===
      "%PDF-",
  );
  // Supplier snapshots survive later changes to job measurements.
  await page.evaluate(async () => {
    const m = VSStorage.measurements.get();
    m.find((x) => x.id === "measure-ops").ancho = 999;
    await VSStorage.measurements.replace(m);
  });
  assert.equal(
    await page.evaluate(
      () =>
        VSStorage.read(VSStorage.keys.trabajos, []).find(
          (x) => x.id === "VS-OPS",
        ).operativa.pedidos[0].piezas[0].ancho,
    ),
    120,
  );
  await dialog.locator('[data-op="panel"][data-value="cobros"]').click();
  await dialog.locator('form[data-op-form="sale"] [name="venta"]').fill("1210");
  await dialog.locator('form[data-op-form="sale"] [type="submit"]').click();
  await dialog
    .getByText("Guardado y confirmado por el servidor.", { exact: true })
    .waitFor();
  await dialog.locator('[data-op="panel"][data-value="costes"]').click();
  await dialog
    .locator('form[data-op-form="net-sale"] [name="ventaNeta"]')
    .fill("1000");
  await dialog.locator('form[data-op-form="net-sale"] [type="submit"]').click();
  await dialog
    .getByText("Guardado y confirmado por el servidor.", { exact: true })
    .waitFor();
  await dialog.locator('[data-op="panel"][data-value="cobros"]').click();
  await dialog.locator('[data-op="payment"]').click();
  await dialog.locator('[name="concepto"]').fill("Anticipo transferencia");
  await dialog.locator('[name="importe"]').fill("210");
  await submit();
  await dialog.locator('[data-op="panel"][data-value="costes"]').click();
  await dialog.locator('[data-op="cost"]').click();
  await dialog.locator('[name="concepto"]').fill("Vidrio y montaje");
  await dialog.locator('[name="importe"]').fill("400");
  await submit();
  await dialog.getByText(/Beneficio provisional:/).waitFor();
  const balance = await page.evaluate(() =>
    VSOperationsModel.finances(
      VSStorage.read(VSStorage.keys.trabajos, []).find((x) => x.id === "VS-OPS")
        .operativa,
    ),
  );
  assert.equal(balance.balance, 1000);
  assert.equal(balance.costs, 400);
  await dialog.locator('[data-op="schedule"]').click();
  await dialog.locator('form [type="submit"]').click();
  await dialog
    .locator("[data-op-message]")
    .filter({ hasText: "ya tiene un trabajo" })
    .waitFor();
  await dialog.locator('[name="hora"]').fill("12:00");
  await dialog.locator('[name="confirmed"]').check();
  await submit();
  await dialog.locator('[data-op="panel"][data-value="montaje"]').click();
  await dialog.locator('[data-op="closure"]').click();
  await dialog.locator('[name="nombre"]').fill("Cliente prueba");
  await dialog.locator('[name="conforme"]').check();
  await dialog.locator('[name="incidencias"]').fill("Sin incidencias");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
    "base64",
  );
  await dialog
    .locator('[name="photos"]')
    .setInputFiles({ name: "montaje.png", mimeType: "image/png", buffer: png });
  await dialog.locator("canvas").scrollIntoViewIfNeeded();
  const canvas = await dialog.locator("canvas").boundingBox();
  await page.mouse.move(canvas.x + 20, canvas.y + 40);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 100, canvas.y + 90, { steps: 8 });
  await page.mouse.up();
  await submit();
  await dialog.locator('[data-op="close-pdf"]').click();
  const closurePdf = dialog.locator("#operations-pdf");
  await closurePdf.getByRole("button", { name: "Compartir PDF" }).waitFor();
  assert.equal(await closurePdf.locator("a").count(), 0);
  const closure = await page.evaluate(
    () =>
      VSStorage.read(VSStorage.keys.trabajos, []).find((x) => x.id === "VS-OPS")
        .operativa.cierre,
  );
  assert.ok(closure.firma.flat().length > 1);
  assert.equal(closure.fotos.length, 1);
  assert.match(closure.fotos[0], /^[a-f0-9]{32}$/);
  // Persist, reload and verify all business state through the real Worker fixture.
  await dialog.locator('[data-op="close"]').click();
  await page.reload();
  await page
    .locator("#nav button[disabled]")
    .first()
    .waitFor({ state: "detached" });
  await page.evaluate(() => VSOperations.open("VS-OPS"));
  await dialog.getByText("6 de 8 piezas recibidas", { exact: true }).waitFor();
  await dialog.locator('[data-op="panel"][data-value="montaje"]').click();
  await dialog.locator('[data-op="close-pdf"]').click();
  await closurePdf.getByRole("button", { name: "Guardar PDF" }).waitFor();
  await dialog.locator('[data-op="overview"]').click();
  await dialog.getByText(/Entrega vencida:/).waitFor();
  await dialog.locator('[data-op="drafts"]').click();
  await context.setOffline(true);
  await dialog.locator('[data-op="draft-new"]').click();
  await dialog.locator('[name="nombre"]').fill("Medición local");
  await dialog.locator('[name="ancho"]').fill("1.2");
  await dialog.locator('[name="alto"]').fill("0.5");
  await dialog
    .locator('[name="photos"]')
    .setInputFiles({ name: "medidas.png", mimeType: "image/png", buffer: png });
  await dialog.locator('form [type="submit"]').click();
  await dialog
    .getByText("Borrador guardado en este dispositivo.", { exact: true })
    .waitFor();
  await context.setOffline(false);
  await dialog.locator('[data-op="close"]').click();
  await page.reload();
  await page
    .locator("#nav button[disabled]")
    .first()
    .waitFor({ state: "detached" });
  await page.evaluate(() => VSOperations.open());
  await dialog.locator('[data-op="drafts"]').click();
  await dialog.locator('[data-op="draft-open"]').click();
  await selectBySearch(
    page,
    "form[data-op-form=draft-import] [name=job]",
    "VS-OPS",
  );
  const failPhoto = async (route) => {
    if (route.request().method() === "PUT") await route.abort("failed");
    else await route.fallback();
  };
  await page.route("**/api/files/*", failPhoto);
  await dialog
    .locator('form[data-op-form="draft-import"] [type="submit"]')
    .click();
  await dialog
    .locator("[data-op-message]")
    .filter({ hasText: "No se pudo guardar" })
    .waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        VSStorage.measurements
          .get()
          .filter((m) => m.id.startsWith("draft-") && m.trabajo === "VS-OPS")
          .length,
    ),
    1,
  );
  await page.unroute("**/api/files/*", failPhoto);
  await dialog
    .locator('form[data-op-form="draft-import"] [type="submit"]')
    .click();
  await dialog
    .getByText(
      "Medición y fotos confirmadas por el servidor. Se ha retirado el borrador local.",
      { exact: true },
    )
    .waitFor();
  assert.equal(
    await page.evaluate(
      () =>
        VSStorage.measurements
          .get()
          .filter((m) => m.id.startsWith("draft-") && m.trabajo === "VS-OPS")
          .length,
    ),
    1,
  );
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await dialog.locator('[data-op="overview"]').click();
    assert.equal(
      await dialog.evaluate((d) => d.scrollWidth > d.clientWidth + 1),
      false,
    );
    await page.screenshot({
      path: `${root}/test-results/operations-${width}.png`,
    });
    await page.evaluate(() => VSOperations.open("VS-OPS"));
  }
  await dialog.locator('[data-op="template"]').click();
  const question = page.getByRole("dialog", { name: "Nombre de la plantilla" });
  await question
    .getByRole("textbox", { name: "Nombre" })
    .fill("Plantilla de templado");
  await question.getByRole("button", { name: "Guardar" }).click();
  await dialog
    .locator("[data-op-message]")
    .filter({ hasText: "Plantilla guardada" })
    .waitFor();
  await dialog.locator('[data-op="close"]').click();
  await page.locator("#add").click();
  const templateId = await page.evaluate(
    () =>
      vidresPlantillasList().find((t) => t.nombre === "Plantilla de templado")
        .id,
  );
  await page.evaluate(() => (window.probarPregunta = true));
  await page.locator("#job-template").selectOption(templateId);
  await page
    .getByRole("dialog", { name: "Confirmar acción" })
    .getByRole("button", { name: "Confirmar" })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelector('#form [name="descripcion"]').value ===
      "Sustitución de templado",
  );
  await page.evaluate(() => (window.probarPregunta = false));
  assert.ok((await page.locator(".new-measure-piece").count()) > 0);
  await page.locator("#cancel").click();
  await page.locator('#nav [data-page="trabajos"]').click();
  const advanced = page.locator(".advanced-work-filters");
  if (!(await advanced.evaluate((details) => details.open)))
    await advanced.locator("summary").click();
  const jobScope = await page.locator("#job-scope").inputValue();
  await page.locator("#job-scope").selectOption("cobros");
  await page.locator('#content [data-id="VS-OPS"]').first().click();
  const expediente = page.locator("#expediente");
  await expediente
    .getByRole("button", { name: "Estado ▾ Pendiente de facturar" })
    .waitFor();

  assert.equal(await expediente.locator("[data-operations-job]").count(), 0);
  await expediente.locator('[data-exp-tab="gestion"]').click();
  assert.equal(await expediente.locator("#operations-dialog[open]").count(), 1);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const panel of ["pedidos", "vidrios", "cobros", "costes", "montaje"]) {
      await dialog.locator(`[data-op="panel"][data-value="${panel}"]`).click();
      assert.equal(
        await dialog.locator("[data-op-section]:visible").count(),
        1,
      );
      assert.equal(
        await dialog.locator(`[data-op-section="${panel}"]`).isVisible(),
        true,
      );
      assert.equal(
        await expediente.evaluate((d) => d.scrollWidth > d.clientWidth + 1),
        false,
      );
      assert.equal(
        await dialog.evaluate((d) => d.scrollWidth > d.clientWidth + 1),
        false,
      );
    }
    await page.screenshot({
      path: `${root}/test-results/gestion-integrada-${width}.png`,
    });
  }
  await dialog.locator('[data-op="panel"][data-value="cobros"]').click();
  await dialog.locator('[data-op="payment"]').click();
  await dialog.locator('[name="concepto"]').fill("Pago desde expediente");
  await dialog.locator('[name="importe"]').fill("10");
  await submit();
  await dialog.getByText(/Pago desde expediente/).waitFor();
  await dialog.locator('[data-op="payment"]').click();
  await dialog.locator('[data-op="back"]').click();
  assert.equal(
    await dialog.locator('[data-op-section="cobros"]').isVisible(),
    true,
  );
  await expediente.locator('[data-exp-tab="resumen"]').click();
  assert.equal(await expediente.locator("#operations-dialog").count(), 0);
  assert.equal(await dialog.isVisible(), false);
  await expediente.locator('[data-exp-tab="gestion"]').click();
  await dialog.getByText(/Pago desde expediente/).waitFor();
  await expediente.locator("[data-exp-close]").click();
  await page.evaluate(() => VSOperations.open());
  await dialog.locator('[data-op="close"]').click();
  await page.locator("#job-scope").selectOption(jobScope);
  await page.unroute("**/api/state", slowSave);
  console.log(
    "PASS pedidos con copia de medidas, recepción parcial, PDF, cobros, rentabilidad, solapamientos, firma/fotos y borradores offline con importación",
  );
};
