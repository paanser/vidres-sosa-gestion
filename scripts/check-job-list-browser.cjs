const assert = require("node:assert/strict");
module.exports = async (page) => {
  const previousPreferences = await page.evaluate(() => ({
    order: localStorage.getItem("vidres-job-order-v1:" + VSAuth.user.id),
    clientsView: localStorage.getItem(
      "vidres-section-view-v1:" + VSAuth.user.id + ":clientes",
    ),
    view: localStorage.getItem(
      "vidres-section-view-v1:" + VSAuth.user.id + ":trabajos",
    ),
  }));
  await page.evaluate(async () => {
    window.jobListOriginal = window.vidresGetJobs();
    window.jobListOriginalQuotes = VSStorage.read(
      VSStorage.keys.presupuestos,
      [],
    );
    const fixture = (id, cliente, responsable, fecha, referencia) => ({
      id,
      cliente: "OrdenFixture " + cliente,
      responsable,
      estado: "Pendiente",
      fecha: "2027-01-01",
      descripcion: "Prueba de orden y filtros",
      ...(referencia ? { referencia } : {}),
      operativa: {
        vidriosCortados: [
          {
            id: "piece-" + id,
            descripcion: "Vidrio",
            ancho: 20,
            alto: 30,
            cantidad: 1,
            matricula: "00-ÁBC-95",
          },
        ],
      },
      historial: fecha ? [{ de: "", a: "Pendiente", fecha }] : [],
    });
    await VSStorage.patchValues({
      [VSStorage.keys.trabajos]: [
        ...window.jobListOriginal,
        fixture("ORDER-10", "Zeta", "Pau", "2026-11-10T12:00:00Z"),
        fixture(
          "ORDER-2",
          "Ana",
          "Pau",
          "2026-11-11T12:00:00Z",
          "Hotel Mar · Hab. 204",
        ),
        fixture(
          "ORDER-3",
          "Ana",
          "Otro",
          "2026-11-11T14:00:00Z",
          "Hotel Sol · Hab. 108",
        ),
        fixture("ORDER-4", "Sin fecha", "Pau", ""),
        {
          ...fixture("ARCHIVED-1", "Archivo", "Pau", ""),
          cliente: "Otro archivo",
          estado: "Finalizado",
          archivadoEn: "2026-11-12T10:00:00Z",
        },
      ],
      [VSStorage.keys.presupuestos]: [
        ...window.jobListOriginalQuotes,
        {
          id: "QUOTE-ORDER-2",
          job: "ORDER-2",
          client: "OrdenFixture Ana",
          status: "Borrador",
          lines: [{ kind: "concept", description: "Oferta", amount: 50 }],
        },
      ],
    });
    window.vidresReloadData();
    window.vidresNavigate("trabajos");
  });
  const refs = () => page.locator(".job-ref").allTextContents();
  await page.locator("#search").fill("00abc95");
  assert.equal(await page.locator("[data-piece-job]").count(), 4);
  await page.locator("#job-search-archive").check();
  await page.locator('[data-piece-job="ARCHIVED-1"]').click();
  await page
    .locator('#operations-dialog [data-op-section="vidrios"]:visible')
    .waitFor();
  await page.locator('#operations-dialog [data-op="close"]').click();
  await page.locator("#job-search-archive").uncheck();
  await page.locator("#search").fill("OrdenFixture");
  assert.deepEqual(
    await page.locator(".job-ref-label:visible").allTextContents(),
    ["Hotel Sol · Hab. 108", "Hotel Mar · Hab. 204"],
  );
  assert.equal(
    await page
      .locator(".job-card:visible h3")
      .filter({ hasText: "OrdenFixture Ana" })
      .count(),
    2,
  );
  const quoteBadges = page.locator(".job-meta .job-quote-check");
  assert.equal(await quoteBadges.count(), 1);
  assert.equal(
    await page
      .locator(".job-card")
      .filter({ has: quoteBadges })
      .locator(".job-ref")
      .textContent(),
    "ORDER-2",
  );
  assert.equal(previousPreferences.order, null);
  assert.equal(await page.locator("#job-order").inputValue(), "creation:desc");
  assert.deepEqual(await refs(), ["ORDER-3", "ORDER-2", "ORDER-10", "ORDER-4"]);
  await page.locator(".advanced-work-filters summary").click();
  await page.locator('[data-filter="createdFrom"]').fill("2026-11-11");
  await page.locator('[data-filter="createdTo"]').fill("2026-11-11");
  assert.deepEqual(await refs(), ["ORDER-3", "ORDER-2"]);
  await page.locator('[data-filter="responsable"]').selectOption("Pau");
  assert.deepEqual(await refs(), ["ORDER-2"]);
  await page.locator("#job-scope").selectOption("todos");
  assert.deepEqual(await refs(), ["ORDER-2"]);
  await page.locator("[data-section-customize]").click();
  await page.locator("[data-section-view]").selectOption("compact");
  await page.locator('[data-section-field="description"]').uncheck();
  await page.locator("[data-section-close]").click();
  assert.deepEqual(await refs(), ["ORDER-2"]);
  await page.locator('[data-filter="createdTo"]').fill("");
  await page.locator('[data-filter="createdFrom"]').fill("2026-11-12");
  assert.equal(await page.locator(".empty-state").count(), 1);
  await page.locator("[data-jobs-clear]").click();
  await page.locator("#search").fill("OrdenFixture");
  assert.equal((await refs()).length, 4);
  await page.locator("#job-order").selectOption("cliente:asc");
  assert.deepEqual(await refs(), ["ORDER-2", "ORDER-3", "ORDER-4", "ORDER-10"]);
  for (const width of [320, 390, 768, 1280]) {
    assert.equal(await page.locator(".job-ref-label:visible").count(), 2);
    await page.setViewportSize({ width, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
  }
  for (const width of [320, 390, 600]) {
    await page.setViewportSize({ width, height: 844 });
    const title = await page.locator("#title").boundingBox();
    const actions = await page.locator(".header-actions").boundingBox();
    const add = await page.locator("#add").boundingBox();
    const search = await page.locator("#search").boundingBox();
    assert.ok(title.x + title.width <= actions.x, `Cabecera a ${width}px`);
    assert.ok(add.x + add.width <= width);
    assert.ok(add.y + add.height <= search.y, `Nuevo parte a ${width}px`);
    assert.equal(
      await page.locator(".work-results [data-section-customize]").count(),
      1,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.vidresNavigate("inicio");
    window.vidresNavigate("trabajos");
  });
  assert.equal(await page.locator("#job-order").inputValue(), "cliente:asc");
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("vidres-job-order-v1:" + VSAuth.user.id),
    ),
    "cliente:asc",
  );
  await page.locator("#search").fill("Hab. 204");
  assert.deepEqual(await refs(), ["ORDER-2"]);
  await page.locator('.job-open[data-id="ORDER-2"]').click();
  const exp = page.locator("#expediente");
  assert.equal(
    await exp.locator("[data-exp-work-ref]").textContent(),
    "Hotel Mar · Hab. 204",
  );
  await exp.getByText("Referencia / Ubicación:", { exact: true }).waitFor();
  await exp.locator("[data-exp-edit]").click();
  const field = page.locator('#form [name="referencia"]');
  assert.equal(await field.inputValue(), "Hotel Mar · Hab. 204");
  assert.equal(await field.getAttribute("maxlength"), "120");
  await field.fill("  Hotel Mar · Hab. 205  ");
  await page.locator('#form button[type="submit"]').click();
  await page.waitForFunction(
    () =>
      vidresGetJobs().find((j) => j.id === "ORDER-2")?.referencia ===
      "Hotel Mar · Hab. 205",
  );
  if (await exp.isVisible()) await exp.locator("[data-exp-close]").click();
  await page.evaluate(() => vidresNavigate("clientes"));
  await page.locator("#client-search").fill("Hab. 205");
  const client = page.locator(".client-card:visible");
  assert.equal(await client.count(), 1);
  const openHistory = async (count) => {
    const history = client.locator('details[data-result-field="history"]');
    assert.ok(await history.isVisible());
    assert.equal(await history.evaluate((el) => el.open), false);
    const summary = history.locator("summary");
    assert.equal(
      await summary.textContent(),
      "Historial de trabajos (" + count + ")",
    );
    await summary.click();
  };
  await openHistory(2);
  assert.equal(await client.locator(".job-ref-label:visible").count(), 2);
  await page.evaluate(() => vidresNavigate("trabajos"));
  await page
    .locator("#job-order")
    .selectOption(previousPreferences.order || "creation:desc");
  await page.locator("[data-jobs-clear]").click();
  await page.locator(".advanced-work-filters summary").click();
  await page.locator("#job-scope").selectOption("activos");
  await page.evaluate(() => vidresQuoteOpenSaved("QUOTE-ORDER-2"));
  await page.locator("#quote-status").selectOption("Aceptado");
  await page.locator("#quote-save").click();
  const choice = page.locator("#accepted-job");
  await choice.locator('[value="keep"]').click();
  await page.locator("#quote-close").click();
  await page.locator(".quote-editor").waitFor({ state: "hidden" });
  await page.evaluate(async () => {
    await VSStorage.updateValues((v) => {
      const q = v[VSStorage.keys.presupuestos].find(
        (q) => q.id === "QUOTE-ORDER-2",
      );
      if (
        q.status !== "Aceptado" ||
        v[VSStorage.keys.trabajos].find((j) => j.id === "ORDER-2").estado !==
          "Pendiente"
      )
        throw Error("La aceptación alteró el parte");
      q.status = "Enviado";
      q.seguimiento = "2020-01-01";
    });
    vidresNavigate("inicio");
  });
  await page
    .locator('[data-followup-status="Aceptado"][data-quote-id="QUOTE-ORDER-2"]')
    .click();
  await choice.locator("select").selectOption("Medido");
  await choice.locator('[value="change"]').click();
  await page.waitForFunction(
    () => vidresGetJobs().find((j) => j.id === "ORDER-2").estado === "Medido",
  );
  await page.evaluate(async () => {
    await VSStorage.refresh();
    vidresReloadData();
    vidresNavigate("trabajos");
  });
  assert.equal(
    await page.evaluate(
      () =>
        vidresGetJobs()
          .find((j) => j.id === "ORDER-2")
          .historial.at(-1).a,
    ),
    "Medido",
  );
  console.log(
    "PASS aceptación desde editor e Inicio, conservar o cambiar parte, historial tras recarga",
  );
  const before = page.viewportSize();
  const attachments = await page.evaluate(async () => {
    const key = "vidres-section-view-v1:" + VSAuth.user.id + ":clientes";
    localStorage.removeItem(
      "vidres-clientes-history-default-v1:" + VSAuth.user.id,
    );
    localStorage.setItem(
      key,
      JSON.stringify({ view: "cards", hidden: ["history", "contact"] }),
    );
    const jobs = vidresGetJobs();
    const archived = jobs.find((j) => j.id === "ARCHIVED-1");
    archived.cliente = "Isabel Gómez";
    archived.descripcion = "Espejos para Isabel " + "x".repeat(150);
    const states = [
      "Pendiente",
      "Para instalar",
      "Instalado pendiente de cobro",
      "Finalizado",
    ];
    await VSStorage.patchValues({
      [VSStorage.keys.trabajos]: [
        ...jobs,
        ...states.map((estado, i) => ({
          id: "ISA-" + i,
          estado,
          cliente: "Isabel  Gomez",
          descripcion: "Vidrio",
          fecha: "2026-11-0" + (i + 1),
        })),
      ],
    });
    vidresReloadData();
    const files = [];
    for (const kind of ["photos", "documents"]) {
      const blob =
        kind === "photos"
          ? await new Promise((resolve) =>
              document.createElement("canvas").toBlob(resolve),
            )
          : new Blob(["Prueba"], { type: "text/plain" });
      const file = await VSFiles.put(kind, {
        id: crypto.randomUUID(),
        trabajo: archived.id,
        nombre: kind === "photos" ? "espejo.png" : "espejo.txt",
        tipo: "normal",
        fecha: new Date().toISOString(),
        blob,
      });
      files.push([kind, file.id]);
    }
    vidresNavigate("clientes");
    return files;
  });
  const rows = client.locator(".client-job-item:visible");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => vidresNavigate("clientes"));
    await page.locator("#client-search").fill("Isabel");
    assert.equal(await client.count(), 1);
    await openHistory(5);
    assert.equal(await rows.count(), 5);
    assert.equal(
      await rows
        .locator(".pill")
        .evaluateAll(
          (nodes) =>
            new Set(nodes.map((n) => getComputedStyle(n).backgroundColor)).size,
        ),
      5,
    );
    assert.ok(
      await rows.evaluateAll(
        (nodes) =>
          document.documentElement.scrollWidth <= innerWidth &&
          nodes.every(
            (n) =>
              n.scrollWidth <= n.clientWidth &&
              n.querySelector("button").offsetHeight >= 44,
          ),
      ),
    );
    const archived = rows.filter({ hasText: "Archivado" });
    assert.match(await archived.textContent(), /Sin presupuesto en app/);
    await archived.getByRole("button", { name: "Abrir ficha" }).click();
    await exp.locator(".exp-status-pill.archivado").waitFor();
    await exp.locator('[data-exp-tab="fotos"]').click();
    await exp.locator("#exp-photos [data-exp-photo-open]").waitFor();
    await exp.locator('[data-exp-tab="documentos"]').click();
    await exp.getByText("espejo.txt", { exact: true }).waitFor();
    await exp.locator("[data-exp-close]").click();
    assert.equal(await page.locator("#client-search").inputValue(), "Isabel");
  }
  await page.locator("[data-section-customize]").click();
  await page.locator('[data-section-field="history"]').uncheck();
  await page.locator("[data-section-close]").click();
  await page.evaluate(async (files) => {
    for (const [kind, id] of files) await VSFiles.remove(kind, id);
    vidresNavigate("inicio");
    vidresNavigate("clientes");
  }, attachments);
  assert.equal(
    await page.locator('details[data-result-field="history"]:visible').count(),
    0,
  );
  await page.setViewportSize(before);
  await page.evaluate(async (previous) => {
    for (const [key, value] of [
      ["vidres-job-order-v1:" + VSAuth.user.id, previous.order],
      ["vidres-section-view-v1:" + VSAuth.user.id + ":trabajos", previous.view],
      [
        "vidres-section-view-v1:" + VSAuth.user.id + ":clientes",
        previous.clientsView,
      ],
    ]) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
    await VSStorage.patchValues({
      [VSStorage.keys.trabajos]: window.jobListOriginal,
      [VSStorage.keys.presupuestos]: window.jobListOriginalQuotes,
    });
    window.vidresReloadData();
    window.vidresNavigate("inicio");
  }, previousPreferences);
  console.log(
    "PASS orden inicial por creación, orden personal, filtros y vista compacta en móvil",
  );
};
