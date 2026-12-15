const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { inflateSync } = require("node:zlib");

function pageCommands(bytes) {
  const pdf = bytes.toString("latin1");
  return Array.from(
    pdf.matchAll(
      /<<\s*\/Length (\d+)\s*\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g,
    ),
    (stream) => {
      const start = stream.index + stream[0].length;
      return inflateSync(
        bytes.subarray(start, start + Number(stream[1])),
      ).toString("latin1");
    },
  ).join("\n");
}

// These uploads and jobs live only in the browser runner's simulated server.
module.exports = async function checkJobSheetPhotos(page) {
  const exp = page.locator("#expediente");
  const modal = page.locator("#exp-sheet-dialog");
  const result = modal.locator("#exp-sheet-result");
  const launcher = exp.locator("[data-exp-sheet]");
  const close = modal.getByRole("button", { name: "Cerrar hoja de visita" });
  const generate = modal.getByRole("button", {
    name: "Generar PDF",
    exact: true,
  });
  const vectorMode = modal.getByRole("radio", { name: /Dibujo vectorizado/ });
  const photoMode = modal.getByRole("radio", { name: /Foto adjunta/ });
  const emptyMode = modal.getByRole("radio", { name: /Cuadrícula vacía/ });
  const ids = await page.evaluate(
    async (first) => {
      const currentJob = vidresGetJobs().find((job) => job.id === first);
      const second = "VS-PRUEBA-HOJA-2";
      await VSStorage.write(VSStorage.keys.trabajos, [
        ...vidresGetJobs(),
        {
          ...currentJob,
          id: second,
          cliente: "Hoja sin fotos de medidas",
          referencia: "Hotel Mar · Hab. 204",
        },
      ]);
      vidresReloadData();

      const canvas = document.createElement("canvas");
      canvas.width = 140;
      canvas.height = 80;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fcdb88";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#15523e";
      ctx.fillRect(0, 0, 70, 30);
      ctx.font = "16px sans-serif";
      ctx.fillText("850 mm", 50, 60);
      const jpeg = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg"),
      );
      // EXIF orientation 6: the 140 × 80 source is displayed 80 × 140.
      const exif = Uint8Array.from([
        255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, 1,
        0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
      ]);
      const rotated = new Blob([jpeg.slice(0, 2), exif, jpeg.slice(2)], {
        type: "image/png",
      });
      const corrupt = new Blob(
        [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])],
        { type: "image/png" },
      );
      const save = async (trabajo, tipo, nombre, blob, fecha, nota = "") =>
        (
          await VSFiles.put("photos", {
            id: crypto.randomUUID(),
            trabajo,
            tipo,
            nombre,
            blob,
            fecha,
            nota,
          })
        ).id;
      const tilted = await save(
        first,
        "medidas",
        "Medida EXIF.png",
        rotated,
        "2020-01-02",
        "NOTA_PRIVADA <img>",
      );
      const normal = await save(
        first,
        "normal",
        "Foto general excluida.jpg",
        jpeg,
        "2020-01-01",
      );
      const external = await save(
        second,
        "normal",
        "Foto de otro trabajo.jpg",
        jpeg,
        "2020-01-01",
      );
      return {
        first,
        second,
        tilted,
        normal,
        external,
        corrupt: await save(
          first,
          "medidas",
          "Prueba de imagen dañada.png",
          corrupt,
          "2020-01-03",
        ),
      };
    },
    await exp.locator("[data-exp-reference]").textContent(),
  );

  const chooseJob = async (job) => {
    if (await modal.isVisible()) await close.click();
    if (await exp.isVisible()) await exp.locator("[data-exp-close]").click();
    await page
      .locator('.job-card [data-id="' + job + '"]')
      .first()
      .click();
    assert.equal(await exp.locator("[data-exp-reference]").textContent(), job);
  };
  const savePdf = async () => {
    const pending = page.waitForEvent("download");
    await result
      .getByRole("button", { name: "Guardar PDF", exact: true })
      .click();
    const file = await pending;
    const bytes = await fs.readFile(await file.path());
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    return bytes;
  };
  const resultReady = () =>
    result.getByRole("button", { name: "Guardar PDF", exact: true }).waitFor();
  const options = modal.locator(".exp-sheet-photo-list input");
  await launcher.click();
  await vectorMode.waitFor();
  assert.equal(await vectorMode.isChecked(), true);
  assert.equal(await photoMode.isVisible(), true);
  assert.equal(await emptyMode.isVisible(), true);
  assert.deepEqual(
    await options
      .evaluateAll((list) => list.map((el) => el.getAttribute("aria-label")))
      .then((list) => list.slice(0, 2)),
    ["Incluir Medida EXIF.png", "Incluir Prueba de imagen dañada.png"],
  );
  assert.equal(await options.count(), 3);
  assert.equal(
    await modal.getByText("NOTA_PRIVADA <img>", { exact: true }).count(),
    1,
  );
  assert.equal(
    await modal.locator(".exp-sheet-photo-description img").count(),
    0,
  );

  // Vista previa vectorizada y sensibilidad
  await modal
    .locator("[data-vector-status]")
    .getByText(/contornos detectados/)
    .waitFor();
  const hasInkPixels = await modal
    .locator("[data-vector-preview]")
    .evaluate((canvas) => {
      const data = canvas
        .getContext("2d")
        .getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 60 && data[i + 1] < 60 && data[i + 2] < 60) return true;
      }
      return false;
    });
  assert.equal(hasInkPixels, true);
  await modal.getByRole("button", { name: "Lápiz flojo" }).click();
  await modal
    .locator("[data-vector-sensitivity-label]")
    .getByText("Lápiz flojo (80 %)")
    .waitFor();

  // Generar PDF vectorial con Medida EXIF.png
  await options.nth(1).uncheck();
  await options.nth(2).uncheck();
  await generate.click();
  let bytes = await savePdf();
  assert.match(pageCommands(bytes), /Dibujo de medidas 1 de 1/);
  assert.match(pageCommands(bytes), /\bf\*/);
  assert.doesNotMatch(bytes.toString("latin1"), /\/Subtype \/Image/);
  assert.doesNotMatch(
    pageCommands(bytes),
    /NOTA_PRIVADA|Medida EXIF|\/api\/files/,
  );
  await result.getByRole("button", { name: "Volver a opciones" }).click();
  await vectorMode.waitFor();

  // Cuadrícula vacía
  await emptyMode.check();
  await generate.click();
  bytes = await savePdf();
  assert.doesNotMatch(pageCommands(bytes), /Foto de medidas|Dibujo de medidas/);
  assert.doesNotMatch(bytes.toString("latin1"), /\/Subtype \/Image/);
  await result.getByRole("button", { name: "Volver a opciones" }).click();

  // Cambiar a Foto adjunta y probar validación de selección vacía
  await photoMode.check();
  await options.nth(0).uncheck();
  assert.equal(await generate.isDisabled(), true);
  await modal.getByText(/Selecciona al menos una foto/).waitFor();

  const tilted = modal.getByRole("checkbox", {
    name: "Incluir Medida EXIF.png",
    exact: true,
  });
  const corrupt = modal.getByRole("checkbox", {
    name: "Incluir Prueba de imagen dañada.png",
    exact: true,
  });
  await tilted.check();
  await corrupt.check();
  await generate.click();
  await modal.getByText(/No se pudo preparar .*imagen dañada/).waitFor();
  assert.equal(await result.isVisible(), false);
  await corrupt.uncheck();

  const tiltedUrl = "**/api/files/" + ids.tilted;
  const unavailable = async (route) =>
    route.fulfill({
      status: 404,
      json: { error: "No disponible" },
      headers: { "Access-Control-Allow-Origin": "https://paanser.github.io" },
    });
  await page.route(tiltedUrl, unavailable);
  await modal.getByRole("button", { name: "Reintentar", exact: true }).click();
  await modal.getByText(/No se pudo preparar .*Medida EXIF/).waitFor();
  await page.unroute(tiltedUrl, unavailable);
  await modal.getByRole("button", { name: "Reintentar", exact: true }).click();
  bytes = await savePdf();
  assert.match(pageCommands(bytes), /Foto de medidas 1 de 1/);
  assert.doesNotMatch(
    pageCommands(bytes),
    /NOTA_PRIVADA|Medida EXIF|\/api\/files/,
  );
  assert.match(
    bytes.toString("latin1"),
    /\/Subtype \/Image\s+\/Width 80\s+\/Height 140/,
  );

  await result.getByRole("button", { name: "Volver a opciones" }).click();
  // Produce a PDF containing two selected images and number them in stable order.
  await options.nth(2).check();
  await generate.click();
  bytes = await savePdf();
  const commands = pageCommands(bytes);
  const title1 = commands.indexOf("Foto de medidas 1 de 2");
  const title2 = commands.indexOf("Foto de medidas 2 de 2");
  assert.ok(title1 >= 0 && title2 > title1);
  assert.ok((commands.match(/\/I\d+ Do/g) || []).length >= 2);

  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 750 });
    if (await result.isVisible())
      await result.getByRole("button", { name: "Volver a opciones" }).click();
    const bounds = await modal.boundingBox();
    assert.ok(
      bounds.x >= 0 &&
        bounds.x + bounds.width <= width &&
        bounds.y + bounds.height <= 750,
    );
    assert.ok(await generate.isVisible());
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  assert.equal(
    await launcher.evaluate((el) => el === document.activeElement),
    true,
  );

  // Pruebas de tamaño de foto, modo escáner e IA sobre ids.first.
  await launcher.click();
  await photoMode.waitFor();
  await photoMode.check();
  const sizeSelect = modal.locator("[data-sheet-photo-size]");
  const scannerCheck = modal.locator("[data-sheet-scanner]");
  assert.equal(await sizeSelect.inputValue(), "medium");
  await sizeSelect.selectOption("small");
  await scannerCheck.check();
  await options.nth(1).uncheck();
  await options.nth(2).uncheck();
  await generate.click();
  await resultReady();
  const scannerPdf = await savePdf();
  assert.match(scannerPdf.toString("latin1"), /\/SMask/);
  await result.getByRole("button", { name: "Volver a opciones" }).click();
  await vectorMode.waitFor();

  const checkDialogViewport = async (width, height) => {
    await page.setViewportSize({ width, height });
    const metrics = await modal.evaluate((dlg) => {
      const overflow = dlg.scrollWidth > dlg.clientWidth;
      const smallFonts = Array.from(
        dlg.querySelectorAll("input:not([type=checkbox]), select, textarea"),
      )
        .filter((el) => el.offsetParent !== null)
        .map((el) => parseFloat(getComputedStyle(el).fontSize))
        .filter((px) => px < 16);
      return { overflow, smallFonts };
    });
    assert.equal(metrics.overflow, false);
    if (width <= 900) assert.deepEqual(metrics.smallFonts, []);
  };
  await checkDialogViewport(1440, 900);
  await checkDialogViewport(390, 844);

  const aiRoute = "**/ai/leer-medidas";
  const fail503 = (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "La IA no está configurada" }),
    });
  await page.route(aiRoute, fail503);
  await modal.locator("[data-sheet-read-ai]").click();
  await modal
    .getByText(/La lectura con IA no está configurada en el servidor/)
    .waitFor();
  await page.unroute(aiRoute, fail503);

  const okAi = (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        transcripcion: "Ventana salon 140 x 90 cm",
        piezas: [
          {
            anchoCm: 140,
            altoCm: 90,
            cantidad: 1,
            tipo: "Laminado",
            espesor: "",
            observaciones: "Composición 4+4",
          },
        ],
        avisos: ["Revisar ancho"],
        reviewRequired: true,
      }),
    });
  await page.route(aiRoute, okAi);
  await modal.locator("[data-sheet-read-ai]").click();
  const review = modal.locator("#exp-sheet-ai-review");
  await review.waitFor({ state: "visible" });
  await review.getByText("Revisar ancho").waitFor();
  await checkDialogViewport(390, 844);
  await review
    .locator("[data-ai-transcript]")
    .fill("Ventana salon revisada 142 x 90 cm");
  await review.locator("[data-ai-save-pieces]").click();
  await review.getByText("1 pieza(s) guardadas en Mediciones.").waitFor();
  assert.equal(
    await page.evaluate(
      (jobId) =>
        VSStorage.measurements
          .get()
          .some((m) => m.trabajo === jobId && Number(m.ancho) === 140),
      ids.first,
    ),
    true,
  );
  await review.locator("[data-ai-apply-sheet]").click();
  await resultReady();
  assert.match(
    pageCommands(await savePdf()),
    /Ventana salon revisada 142 x 90 cm/,
  );
  await page.unroute(aiRoute, okAi);
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });

  // Con pieza guardada en Mediciones, Cuadrícula vacía omite Pieza 1.
  await launcher.click();
  await emptyMode.waitFor();
  await emptyMode.check();
  await generate.click();
  await resultReady();
  const emptyWithPiecesPdf = await savePdf();
  assert.doesNotMatch(pageCommands(emptyWithPiecesPdf), /Pieza 1/);
  assert.doesNotMatch(
    emptyWithPiecesPdf.toString("latin1"),
    /\/Subtype \/Image/,
  );
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });

  const listUrl = "**/api/files";
  const listOffline = (route) => route.abort("internetdisconnected");
  await page.route(listUrl, listOffline);
  await launcher.click();
  await modal
    .getByText("No se pudo consultar la lista de fotos de medidas.")
    .waitFor();
  await modal.getByRole("button", { name: "Generar sin fotos" }).click();
  await resultReady();
  assert.doesNotMatch(pageCommands(await savePdf()), /Foto de medidas/);
  await page.unroute(listUrl, listOffline);
  await result.getByRole("button", { name: "Volver a opciones" }).click();
  await vectorMode.waitFor();

  // Hold a selected image response, close, and open another expediente.
  await photoMode.check();
  await modal.locator('[data-sheet-thumb="0"]:visible').waitFor();
  await options.nth(1).uncheck();
  await options.nth(2).uncheck();
  let started, release, handled;
  const reached = new Promise((resolve) => {
    started = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const done = new Promise((resolve) => {
    handled = resolve;
  });
  const hold = async (route) => {
    started();
    await gate;
    await route.abort("aborted").catch(() => {});
    handled();
  };
  await page.route(tiltedUrl, hold);
  await generate.click();
  await reached;
  await modal.getByText("Preparando foto 1 de 1…").waitFor();
  assert.equal(await result.isVisible(), false);
  await chooseJob(ids.second);
  await launcher.click();
  await resultReady();
  release();
  await done;
  await page.unroute(tiltedUrl, hold);
  assert.equal(
    await generate.isVisible(),
    false,
    "Con cero fotos no hay paso de opciones",
  );
  const secondSheet = pageCommands(await savePdf());
  assert.doesNotMatch(secondSheet, /Foto de medidas/);
  assert.match(secondSheet, /Hotel Mar · Hab\. 204/);

  await chooseJob(ids.first);
  await page.evaluate(async (ids) => {
    await VSStorage.refresh();
    await VSFiles.refresh();
    for (const id of [ids.tilted, ids.normal, ids.external, ids.corrupt])
      await VSFiles.remove("photos", id);
    await VSStorage.measurements.replace(
      VSStorage.measurements
        .get()
        .filter(
          (m) =>
            !(
              m.trabajo === ids.first &&
              Number(m.ancho) === 140 &&
              m.observaciones === "Composición 4+4"
            ),
        ),
    );
    await VSStorage.write(
      VSStorage.keys.trabajos,
      vidresGetJobs().filter((job) => job.id !== ids.second),
    );
    vidresReloadData();
  }, ids);
  console.log(
    "PASS hoja de visita: cero, una y varias fotos, EXIF, PDF real, errores, selección, cancelación y foco",
  );
};
