const selectBySearch = require("./search-select-browser.cjs");
const assert = require("node:assert/strict");
const path = require("node:path");
const checkPhotoViewer = require("./check-photo-viewer-browser.cjs");

module.exports = async function checkQuoteMeasures(page, context, root) {
  const description = "Ventana: 100 × 80 cm\nRevisar <img> del croquis";
  const fixture = await page.evaluate(async (description) => {
    const jobs = vidresGetJobs(),
      measures = vidresGetMeasurements(),
      config = VSStorage.read(VSStorage.keys.configuracion, {}),
      quotes = VSStorage.read(VSStorage.keys.presupuestos, []),
      first = jobs[0],
      second = {
        ...first,
        id: "VS-REFERENCIA-2",
        cliente: "Rocío de prueba",
        direccion: "Carrer de la Plata, 255",
        descripcion: description,
      };
    await VSStorage.patchValues({
      [VSStorage.keys.configuracion]: {
        ...config,
        unit: "cm",
        energyMode: "kg",
        energy: "0.5",
      },
      [VSStorage.keys.trabajos]: [...jobs, second],
      [VSStorage.keys.mediciones]: measures.map((m) => ({
        ...m,
        ancho: 100,
        alto: 80,
        espesor: "6",
        observaciones: "Medida original <img src=x onerror=alert(1)>",
        croquis: {
          pageHeight: 700,
          notes: "Revisar hueco antes de instalar",
          strokes: [
            {
              color: "#17251e",
              width: 3,
              points: [
                [100, 100],
                [500, 100],
                [500, 450],
              ],
            },
          ],
          dims: [{ id: "D-REF", a: [100, 100], b: [500, 100], valor: "100" }],
        },
      })),
    });
    const paper = (
        await VSFiles.all("photos", { trabajo: first.id, tipo: "medidas" })
      )[0],
      otherPhoto = await VSFiles.put("photos", {
        ...paper,
        id: crypto.randomUUID(),
        trabajo: second.id,
        nombre: "otro-parte.jpg",
      }),
      normalPhoto = await VSFiles.put("photos", {
        ...paper,
        id: crypto.randomUUID(),
        tipo: "normal",
        nombre: "foto-trabajo.jpg",
      });
    vidresReloadData();
    await vidresQuoteStartForJob(
      first.id,
      first.cliente,
      vidresGetMeasurements().filter((m) => m.trabajo === first.id),
    );
    return {
      jobs,
      measures,
      config,
      quotes,
      first: first.id,
      second: second.id,
      paper: paper.id,
      otherPhoto: otherPhoto.id,
      normalPhoto: normalPhoto.id,
    };
  }, description);
  assert.deepEqual(
    await page
      .locator("#quote-measures")
      .evaluate((panel) => [
        panel.nextElementSibling?.querySelector('[data-field="w"]')?.dataset
          .field,
        panel.nextElementSibling?.querySelector('[data-field="h"]')?.dataset
          .field,
      ]),
    ["w", "h"],
  );
  const fileRequests = [],
    track = (request) => {
      const id = new URL(request.url()).pathname.match(
        /^\/api\/files\/([^/]+)$/,
      )?.[1];
      if (request.method() === "GET" && id) fileRequests.push(id);
    };
  page.on("request", track);
  assert.equal(await page.locator("#quote-job").inputValue(), fixture.first);
  assert.equal(
    await page.locator("#quote-measures").getAttribute("open"),
    null,
  );
  await page.locator("#quote-measures > summary").click();
  await page.locator("[data-quote-paper] img").waitFor();
  assert.deepEqual(fileRequests, [fixture.paper]);
  assert.match(
    await page.locator("#quote-measures").textContent(),
    /100 × 80 cm · 1 ud. · Espesor: 6 mm/,
  );
  assert.match(
    await page.locator("#quote-measures").textContent(),
    /Revisar hueco antes de instalar/,
  );
  assert.equal(await page.locator(".quote-measure-grid img").count(), 1);
  assert.equal(await page.locator("[data-quote-paper] img").count(), 1);
  for (const selector of [
    ".quote-measure-grid [data-quote-reference]",
    "[data-quote-paper] [data-quote-reference]",
  ]) {
    await page.locator(selector).click();
    await page.locator("#measure-photo-viewer").waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector("#measure-photo-viewer img");
      return image.complete && image.naturalWidth > 0;
    });
    await page.locator(".measure-photo-close").click();
  }
  await page.locator('[data-field="price"]').fill("100");
  await page.locator('[data-field="price"]').dispatchEvent("change");
  assert.equal(
    await page.locator("#quote-measures").evaluate((panel) => panel.open),
    true,
  );
  assert.deepEqual(fileRequests, [fixture.paper]);
  assert.equal(
    await page.locator('[data-field="thickness"]').inputValue(),
    "6",
  );
  assert.equal(await page.locator("#quote-energy").count(), 0);
  await page.locator("#quote-energy-separate").check();
  await page.locator("#quote-pdf").click();
  await page.locator("#quote-pdf-result").waitFor();
  assert.equal(await page.locator("#quote-print .quote-doc-energy").count(), 1);
  const totalWithSeparateEnergy = await page
    .locator("#quote-print .quote-doc-totals")
    .textContent();
  await page.locator("#quote-energy-separate").uncheck();
  await page.locator("#quote-pdf").click();
  assert.equal(await page.locator("#quote-print .quote-doc-energy").count(), 0);
  assert.equal(
    await page.locator("#quote-print .quote-doc-totals").textContent(),
    totalWithSeparateEnergy,
  );
  await page.locator("#quote-energy-separate").check();
  await page.locator("#quote-save").click();
  await page.waitForFunction(() =>
    VSStorage.read(VSStorage.keys.presupuestos, []).some((q) => q.job),
  );
  const saved = await page.evaluate(
    (job) =>
      VSStorage.read(VSStorage.keys.presupuestos, []).find((q) => q.job === job)
        .id,
    fixture.first,
  );
  await page.locator("#quote-new").click();
  await page.locator(`button[data-load="${saved}"]`).click();
  assert.equal(await page.locator("#quote-energy-separate").isChecked(), true);
  await page.locator("#quote-measures > summary").click();
  await page.locator("[data-quote-paper] img").waitFor();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      `Desbordamiento a ${width}px`,
    );
    await page.screenshot({
      path: path.join(root, "test-results", `medidas-presupuesto-${width}.png`),
      fullPage: true,
    });
  }
  // La unidad del presupuesto cambia; las medidas originales siguen guardadas en cm.
  await page.evaluate(async () => {
    await VSStorage.write(VSStorage.keys.configuracion, {
      ...VSStorage.read(VSStorage.keys.configuracion, {}),
      unit: "mm",
    });
    vidresNavigate("inicio");
    vidresNavigate("presupuestos");
  });
  assert.match(
    await page.locator("#quote-measures").textContent(),
    /1000 × 800 mm/,
  );
  await selectBySearch(page, "#quote-job", fixture.second, "rocio plata");
  await page.locator("#quote-measures > summary").click();
  await page.locator('[data-quote-paper] img[alt="otro-parte.jpg"]').waitFor();
  assert.equal(await page.locator(".quote-measure-grid article").count(), 0);
  const jobDescription = page.locator(
    "#quote-measures h3:text-is('Descripción del trabajo') + p",
  );
  assert.equal(await jobDescription.innerText(), description);
  assert.equal(await jobDescription.locator("img").count(), 0);
  assert.doesNotMatch(
    await page.locator("#quote-measures").textContent(),
    /Revisar hueco/,
  );
  assert.equal(await page.locator('[data-field="price"]').inputValue(), "100");
  await selectBySearch(page, "#quote-job", "");
  assert.equal(await page.locator("#quote-measures").count(), 0);

  // Un fallo de descarga se puede reintentar sin salir del presupuesto.
  const failPhoto = (route) =>
    route.fulfill({
      status: 503,
      body: "Fallo de prueba",
      headers: { "Access-Control-Allow-Origin": "https://paanser.github.io" },
    });
  const photoUrl = `**/api/files/${fixture.paper}`;
  await context.route(photoUrl, failPhoto);
  await selectBySearch(page, "#quote-job", fixture.first);
  await page.locator("#quote-measures > summary").click();
  await page.locator("#quote-measures-retry").waitFor();
  await context.unroute(photoUrl, failPhoto);
  await page.locator("#quote-measures-retry").click();
  await page.locator("[data-quote-paper] img").waitFor();

  // Si cambia el parte durante la descarga, la foto anterior no se muestra.
  await selectBySearch(page, "#quote-job", "");
  let releasePhoto;
  const gate = new Promise((resolve) => {
      releasePhoto = resolve;
    }),
    delayedPhoto = async (route) => {
      await gate;
      await route.fallback();
    };
  await context.route(photoUrl, delayedPhoto);
  await selectBySearch(page, "#quote-job", fixture.first);
  const started = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === `/api/files/${fixture.paper}`,
  );
  await page.locator("#quote-measures > summary").click();
  await started;
  await selectBySearch(page, "#quote-job", fixture.second, "rocio plata");
  await page.locator("#quote-measures > summary").click();
  await page.locator('[data-quote-paper] img[alt="otro-parte.jpg"]').waitFor();
  const finished = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/files/${fixture.paper}`,
  );
  releasePhoto();
  await (await finished).finished();
  await context.unroute(photoUrl, delayedPhoto);
  assert.equal(
    await page.locator('[data-quote-paper] img[alt="medida.png"]').count(),
    0,
  );

  await page.locator("#quote-quick").click();
  await page.evaluate((id) => vidresQuoteOpenSaved(id), saved);
  assert.equal(await page.locator("#quote-job").inputValue(), fixture.first);
  await page.locator("#quote-quick").click();
  await page.evaluate(
    (id) => vidresQuoteStartForJob(id, "Otro parte"),
    fixture.second,
  );
  assert.equal(await page.locator("#quote-job").inputValue(), fixture.second);
  await page.evaluate((id) => VSFiles.remove("photos", id), fixture.otherPhoto);
  await selectBySearch(page, "#quote-job", fixture.first);
  await selectBySearch(page, "#quote-job", fixture.second, "rocio plata");
  await page.locator("#quote-measures > summary").click();
  await page
    .locator("[data-quote-paper]")
    .filter({ hasText: "No hay fotos de medidas" })
    .waitFor();
  page.off("request", track);
  const quoteSummary = await page.evaluate(
    async ({ job, saved }) => {
      const quotes = VSStorage.read(VSStorage.keys.presupuestos, []);
      const second = {
        id: "P-RESUMEN-2",
        client: "Cliente de prueba",
        job,
        pricing: { vat: 10 },
        lines: [{ kind: "concept", description: "Montaje <img>", amount: 180 }],
      };
      await VSStorage.patchValues({
        [VSStorage.keys.presupuestos]: [second, ...quotes],
      });
      return [second, quotes.find((q) => q.id === saved)].map((quote) => {
        const { base, total } = VSCalculations.quoteDetails(quote).totals;
        return {
          id: quote.id,
          base: VSUtils.money(base),
          total: VSUtils.money(total),
          profit: VSUtils.money(vidresQuoteProfitInfo(quote).amount),
        };
      });
    },
    { job: fixture.first, saved },
  );

  await page.locator('[data-page="trabajos"]').click();
  await page.locator(`.job-card [data-id="${fixture.first}"]`).first().click();
  const summary = page.locator("#exp-body");
  assert.doesNotMatch(
    await summary.textContent(),
    /Peso del vidrio|Recargo energético/,
  );
  const cards = summary.locator("[data-exp-quote-summary]");
  assert.equal(await cards.count(), quoteSummary.length);
  for (const quote of quoteSummary) {
    const card = cards.filter({ hasText: quote.id });
    assert.deepEqual(
      await card.locator(".exp-quote-totals strong").allTextContents(),
      [quote.base, quote.total],
    );
    assert.equal(
      await card.locator(".quote-profit-value strong").textContent(),
      quote.profit,
    );
  }
  assert.match(
    await cards.filter({ hasText: saved }).textContent(),
    /1000 × 800 mm/,
  );
  const concept = cards.filter({ hasText: "P-RESUMEN-2" });
  assert.equal(await concept.locator("li").textContent(), "Montaje <img>");
  assert.equal(await concept.locator("img").count(), 0);

  const jobDialog = page.locator("#expediente");
  await checkPhotoViewer(page, context, fixture);
  const quotesTab = jobDialog.locator('[data-exp-tab="presupuestos"]');
  const back = page.getByRole("button", { name: "Volver al expediente" });
  const checkJobReturn = async () => {
    await jobDialog.waitFor();
    assert.equal(
      await jobDialog.locator("[data-exp-reference]").textContent(),
      fixture.first,
    );
    assert.equal(await quotesTab.getAttribute("aria-selected"), "true");
    assert.equal(
      await jobDialog.locator(`[data-exp-quote="${saved}"]`).count(),
      1,
    );
    assert.equal(
      await page
        .locator('#nav [aria-current="page"]')
        .getAttribute("data-page"),
      "trabajos",
    );
  };
  await quotesTab.click();
  for (const quote of quoteSummary) {
    const item = jobDialog
      .locator(".exp-quote-item")
      .filter({ has: page.locator(`[data-exp-quote="${quote.id}"]`) });
    assert.equal(
      await item.locator(".quote-profit-value strong").textContent(),
      quote.profit,
    );
  }
  await jobDialog.locator("[data-exp-new-quote]").click();
  await jobDialog.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#quote-job").inputValue(), fixture.first);
  await page.locator("#quote-margin").fill("17");
  await page.evaluate(() => (window.probarPregunta = true));
  await back.click();
  const confirm = page.locator("#vs-question");
  await confirm
    .getByText("¿Descartar los cambios del presupuesto sin guardar?")
    .waitFor();
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await back.waitFor();
  assert.equal(await page.locator("#quote-margin").inputValue(), "17");
  await back.click();
  await confirm.getByRole("button", { name: "Confirmar" }).click();
  await checkJobReturn();
  await page.evaluate(() => (window.probarPregunta = false));

  const oldViewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 540 });
  const offset = await summary.evaluate((el) => {
    el.scrollTop = 70;
    return el.scrollTop;
  });
  assert.ok(offset > 0);
  await quotesTab.click();
  assert.equal(await summary.evaluate((el) => el.scrollTop), offset);
  await jobDialog
    .locator(`[data-exp-quote="${saved}"]`)
    .evaluate((button) => button.click());
  await jobDialog.waitFor({ state: "hidden" });
  await back.click();
  await checkJobReturn();
  assert.equal(await summary.evaluate((el) => el.scrollTop), offset);
  await page.setViewportSize(oldViewport);

  await jobDialog.locator('[data-exp-tab="medidas"]').click();
  await jobDialog.locator("[data-exp-quote-measures]").click();
  await jobDialog.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#quote-job").inputValue(), fixture.first);
  await back.click();
  await checkJobReturn();
  await page.locator("[data-exp-close]").click();

  await page.locator('#nav [data-page="presupuestos"]').click();
  await page.locator("#quote-new").click();
  await page.getByRole("button", { name: "Volver a presupuestos" }).click();
  await page.locator(".quote-saved-panel").waitFor();
  assert.equal(await jobDialog.isVisible(), false);
  await page.locator('#nav [data-page="trabajos"]').click();

  await page.locator(`.job-card [data-id="${fixture.second}"]`).first().click();
  assert.equal(await cards.count(), 0);
  assert.equal(
    await summary
      .getByRole("heading", { name: "Presupuestos", exact: true })
      .count(),
    0,
  );
  await page.locator("[data-exp-close]").click();

  await page.evaluate(async (f) => {
    await VSFiles.remove("photos", f.normalPhoto);
    await VSStorage.patchValues({
      [VSStorage.keys.trabajos]: f.jobs,
      [VSStorage.keys.mediciones]: f.measures,
      [VSStorage.keys.configuracion]: f.config,
      [VSStorage.keys.presupuestos]: f.quotes,
    });
    vidresReloadData();
    vidresNavigate("inicio");
  }, fixture);
  await page.setViewportSize({ width: 390, height: 844 });
  console.log(
    "PASS medidas en presupuestador: piezas, notas escapadas, croquis, fotos filtradas, ampliación, edición, reapertura, cm/mm, reintento y 320/390/768/1440 px",
  );
  console.log(
    "PASS volver desde un presupuesto nuevo, guardado o creado desde medidas a los presupuestos del mismo expediente",
  );
};
