const assert = require("node:assert/strict");

module.exports = async function checkPhotoViewer(page, context, fixture) {
  const size = page.viewportSize();
  const job = page.locator("#expediente");
  const viewer = page.getByRole("dialog", { name: "Visor de fotografías" });
  const image = viewer.locator("img");
  const stage = viewer.getByRole("region", { name: "Imagen ampliada" });
  const next = viewer.getByRole("button", { name: "Siguiente" });
  const prev = viewer.getByRole("button", { name: "Anterior" });
  const share = viewer.getByRole("button", { name: "Compartir" });
  const save = viewer.getByRole("button", { name: "Guardar" });
  const zoom = viewer.locator("[data-viewer-reset]");
  const close = viewer.getByRole("button", {
    name: "Cerrar visor de fotografías",
  });
  const status = viewer.getByRole("status");
  const photoTab = job.getByRole("tab", { name: "Fotos", exact: true });
  const summaryTab = job.getByRole("tab", { name: "Resumen", exact: true });
  const measureTab = job.getByRole("tab", { name: "Mediciones", exact: true });

  const data = await page.evaluate(async (jobId) => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 400;
    const drawing = canvas.getContext("2d");
    drawing.fillStyle = "#15523e";
    drawing.fillRect(0, 0, canvas.width, canvas.height);
    const make = async (nombre, tipo, mime, declaredMime = "image/jpeg") => {
      const png = await new Promise((resolve) => canvas.toBlob(resolve, mime));
      return (
        await VSFiles.put("photos", {
          trabajo: jobId,
          id: crypto.randomUUID(),
          tipo,
          nombre,
          blob: new Blob([png], { type: declaredMime }),
          fecha: new Date().toISOString(),
        })
      ).id;
    };
    return {
      png: await make("Prueba: plano.jpg", "normal", "image/png"),
      jpeg: await make("Marco.png", "normal", "image/jpeg"),
      paper: await make(
        "Papel temporal.webp",
        "medidas",
        "image/webp",
        "image/webp",
      ),
    };
  }, fixture.first);
  await photoTab.click();
  await job
    .locator('#exp-photos [data-exp-photo-open="' + data.png + '"]')
    .waitFor();
  await summaryTab.click();
  const summaryPhoto = job.locator(
    '#exp-summary-photos [data-exp-photo-open="' + data.png + '"]',
  );

  await page.evaluate(() => {
    const realRevoke = URL.revokeObjectURL;
    window.photoViewerRevoked = [];
    URL.revokeObjectURL = (url) => {
      photoViewerRevoked.push(url);
      realRevoke.call(URL, url);
    };
    window.restorePhotoViewerRevoke = () => {
      URL.revokeObjectURL = realRevoke;
      delete window.restorePhotoViewerRevoke;
      delete window.photoViewerRevoked;
    };
  });
  const expectIndex = async (count, name) => {
    await viewer
      .locator("[data-viewer-count]")
      .getByText(count, { exact: true })
      .waitFor();
    assert.equal(await image.getAttribute("alt"), name);
  };
  const zoomValue = async (value) => {
    await zoom.getByText(value, { exact: true }).waitFor();
  };
  const expectRevoked = async (url) =>
    page.waitForFunction((value) => photoViewerRevoked.includes(value), url);

  await page.setViewportSize({ width: 320, height: 640 });
  await summaryPhoto.click();
  await viewer.waitFor();
  await expectIndex("2 de 3", "Prueba: plano.jpg");
  await viewer.locator("[data-viewer-save]:enabled").waitFor();
  assert.equal(await viewer.evaluate((el) => el.offsetHeight), 640);
  assert.equal(
    await viewer.evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  assert.equal(await job.isVisible(), true);

  const firstUrl = await image.getAttribute("src");
  await page.keyboard.press("ArrowRight");
  await expectIndex("3 de 3", "Marco.png");
  assert.equal(await next.isDisabled(), true);
  await expectRevoked(firstUrl);
  const jpegUrl = await image.getAttribute("src");
  const jpegDownload = page.waitForEvent("download");
  await save.click();
  const jpeg = await jpegDownload;
  assert.equal(jpeg.suggestedFilename(), "Marco.jpg");

  await prev.click();
  await expectIndex("2 de 3", "Prueba: plano.jpg");
  await expectRevoked(jpegUrl);
  await share.evaluate(async (button) => {
    window.viewerShareCalls = [];
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => true,
    });
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ files }) => {
        viewerShareCalls.push({
          name: files[0].name,
          type: files[0].type,
          active: navigator.userActivation.isActive,
        });
        throw new DOMException("Cancelado", "AbortError");
      },
    });
    window.viewerShareDownloads = 0;
    window.originalPhotoDownload = window.VSDownloadFile;
    window.VSDownloadFile = (file) => {
      viewerShareDownloads++;
      originalPhotoDownload(file);
    };
  });
  await share.click();
  assert.deepEqual(
    await page.evaluate(() => ({
      records: viewerShareCalls,
      downloads: viewerShareDownloads,
    })),
    {
      records: [{ name: "Prueba_ plano.png", type: "image/png", active: true }],
      downloads: 0,
    },
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: () => Promise.reject(new DOMException("Error", "DataError")),
    });
  });
  await share.click();
  await status.getByText(/No se pudo abrir el menú/).waitFor();
  assert.equal(await page.evaluate(() => viewerShareDownloads), 0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => false,
    });
  });
  const fallback = page.waitForEvent("download");
  await share.click();
  assert.equal((await fallback).suggestedFilename(), "Prueba_ plano.png");
  assert.equal(await page.evaluate(() => viewerShareDownloads), 1);
  await status.getByText(/Adjunta el archivo/).waitFor();
  await page.evaluate(() => {
    delete navigator.share;
    delete navigator.canShare;
    window.VSDownloadFile = originalPhotoDownload;
    delete window.originalPhotoDownload;
  });

  await stage.dblclick();
  await zoomValue("200 %");
  const rect = await stage.boundingBox();
  const x = Math.round(rect.x + rect.width / 2);
  const y = Math.round(rect.y + rect.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -2500);
  await zoomValue("400 %");
  await page.mouse.down();
  await page.mouse.move(rect.x + 2, y, { steps: 4 });
  await page.mouse.up();
  const limits = await stage.evaluate((el) => {
    const img = el.querySelector("img");
    const matrix = new DOMMatrixReadOnly(getComputedStyle(img).transform);
    return {
      x: matrix.e,
      max: (img.offsetWidth * matrix.a - el.clientWidth) / 2,
    };
  });
  assert.ok(limits.x < 0 && limits.x >= -limits.max - 1);
  await zoom.click();
  await zoomValue("100 %");

  const touch = await context.newCDPSession(page);
  try {
    const emit = (type, touchPoints) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints });
    await emit("touchStart", [
      { x: x - 25, y, id: 1 },
      { x: x + 25, y, id: 2 },
    ]);
    await emit("touchMove", [
      { x: x - 50, y, id: 1 },
      { x: x + 50, y, id: 2 },
    ]);
    await emit("touchEnd", []);
    await zoomValue("200 %");
    await zoom.click();
    for (let tap = 0; tap < 2; tap++) {
      await emit("touchStart", [{ x, y, id: 1 }]);
      await emit("touchEnd", []);
    }
    await zoomValue("200 %");
  } finally {
    await touch.detach();
  }
  await page.setViewportSize({ width: 700, height: 380 });
  assert.equal(await viewer.evaluate((el) => el.offsetHeight), 380);
  await prev.click();
  await viewer
    .locator("[data-viewer-count]")
    .getByText("1 de 3", { exact: true })
    .waitFor();
  await zoomValue("100 %");
  assert.equal(await prev.isDisabled(), true);
  const closingUrl = await image.getAttribute("src");
  await page.keyboard.press("Escape");
  await viewer.waitFor({ state: "hidden" });
  await expectRevoked(closingUrl);
  assert.equal(await job.isVisible(), true);
  assert.equal(
    await summaryPhoto.evaluate((el) => el === document.activeElement),
    true,
  );
  await job.getByRole("button", { name: "Ver todas (3)" }).click();
  const galleryPhoto = job.locator(
    '#exp-photos [data-exp-photo-open="' + data.jpeg + '"]',
  );
  await galleryPhoto.click();
  await expectIndex("3 de 3", "Marco.png");
  await close.click();
  await viewer.waitFor({ state: "hidden" });

  // Release a pending read after changing tabs. It must not reopen the viewer.
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () {
      Blob.prototype.arrayBuffer = read;
      return new Promise((resolve) => {
        window.resumePhotoRead = () => {
          delete window.resumePhotoRead;
          resolve(read.call(this));
        };
      });
    };
  });
  await galleryPhoto.click();
  await page.waitForFunction(
    () => typeof window.resumePhotoRead === "function",
  );

  await page.evaluate(() => {
    const all = VSFiles.all;
    VSFiles.all = async () => {
      VSFiles.all = all;
      throw new Error("Fallo simulado de las fotos");
    };
  });
  await measureTab.click();
  const paperCount = job.locator("[data-exp-paper-count]");
  await paperCount.getByText("No disponible", { exact: true }).waitFor();
  await page.evaluate(() => window.resumePhotoRead());
  assert.equal(await viewer.isVisible(), false);
  await page.evaluate(() => {
    const all = VSFiles.all;
    VSFiles.all = (...args) => {
      VSFiles.all = all;
      return new Promise((resolve) => {
        window.resumePaperList = () => {
          delete window.resumePaperList;
          return all(...args).then(resolve);
        };
      });
    };
  });
  await measureTab.click();
  assert.equal(await paperCount.textContent(), "Cargando…");
  await job.locator("[data-exp-close]").click();
  await page
    .locator('.job-card [data-id="' + fixture.second + '"]')
    .first()
    .click();
  await measureTab.click();
  await paperCount.getByText("0", { exact: true }).waitFor();
  assert.equal(
    await job.locator("[data-exp-quote-measures]").isDisabled(),
    true,
  );
  await page.evaluate(() => window.resumePaperList());
  assert.equal(await paperCount.textContent(), "0");
  assert.equal(
    await job.locator("#exp-paper-photos [data-exp-paper-open]").count(),
    0,
  );
  await job.locator("[data-exp-close]").click();
  await page
    .locator('.job-card [data-id="' + fixture.first + '"]')
    .first()
    .click();
  await measureTab.click();
  await paperCount.getByText("2", { exact: true }).waitFor();
  const paper = job.locator(
    '#exp-paper-photos [data-exp-paper-open="' + data.paper + '"]',
  );
  await paper.waitFor();
  assert.equal(await viewer.isVisible(), false);
  await paper.click();
  await expectIndex("2 de 2", "Papel temporal.webp");
  const converted = page.waitForEvent("download");
  await save.click();
  assert.equal((await converted).suggestedFilename(), "Papel temporal.png");
  await close.click();
  await viewer.waitFor({ state: "hidden" });

  const note = job.locator('[data-exp-photo-note="' + data.paper + '"]');
  await note.fill("Nota de prueba guardada");
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/files/" + data.paper) &&
      response.request().method() === "PUT" &&
      response.ok(),
  );
  await note.blur();
  await saved;
  await summaryTab.click();
  await measureTab.click();
  assert.equal(await note.inputValue(), "Nota de prueba guardada");
  await job
    .locator('#exp-paper-photos [data-exp-delete-photo="' + data.paper + '"]')
    .click();
  await paper.waitFor({ state: "detached" });
  await paperCount.getByText("1", { exact: true }).waitFor();
  await job
    .locator('#exp-paper-photos [data-exp-paper-open="' + fixture.paper + '"]')
    .click();
  await viewer
    .locator("[data-viewer-count]")
    .getByText("1 de 1", { exact: true })
    .waitFor();
  assert.equal(await prev.isDisabled(), true);
  assert.equal(await next.isDisabled(), true);
  await close.click();
  await viewer.waitFor({ state: "hidden" });
  await photoTab.click();
  await job
    .locator('#exp-photos [data-exp-delete-photo="' + data.jpeg + '"]')
    .click();
  await galleryPhoto.waitFor({ state: "detached" });
  await page.evaluate(async (id) => {
    window.restorePhotoViewerRevoke();
    await VSFiles.remove("photos", id);
  }, data.png);
  await summaryTab.click();
  await page.setViewportSize(size);
  console.log(
    "PASS visor de fotos: galerías, teclado, zoom, pellizco simulado, archivos, cancelación, notas y borrado",
  );
};
