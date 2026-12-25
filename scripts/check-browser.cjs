const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const { setup } = require(root + "/tests/helpers/backend.cjs");
const measureFixture = {
  name: "medida.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==",
    "base64",
  ),
};

async function checkActionGeometry(page, selector, { icons, together } = {}) {
  const boxes = await page.locator(selector).evaluateAll((buttons) =>
    buttons
      .filter((button) => button.getClientRects().length)
      .map((button) => {
        const box = button.getBoundingClientRect();
        const icon = button.querySelector(":scope > svg");
        const label = button.querySelector(":scope > span");
        const text = document.createRange();
        text.selectNodeContents(label || button);
        const textBounds = text.getBoundingClientRect();
        const textBox = label?.getBoundingClientRect() ?? textBounds;
        const iconBox = icon?.getBoundingClientRect();
        const start = iconBox?.left ?? textBox.left;
        const end = textBox.width ? textBox.right : iconBox?.right;
        return {
          top: box.top,
          width: box.width,
          height: box.height,
          inViewport: box.left >= -1 && box.right <= innerWidth + 1,
          fits:
            start >= box.left - 1 &&
            end <= box.right + 1 &&
            textBounds.left >= textBox.left - 1 &&
            textBounds.right <= textBox.right + 1,
          centered:
            Math.abs(start + end - box.left - box.right) <= 2 &&
            Math.abs(
              textBounds.left + textBounds.right - textBox.left - textBox.right,
            ) <= 2 &&
            (!textBox.height ||
              Math.abs(textBox.top + textBox.bottom - box.top - box.bottom) <=
                3) &&
            (!iconBox ||
              Math.abs(iconBox.top + iconBox.bottom - box.top - box.bottom) <=
                2),
          iconWidth: iconBox?.width,
          iconHeight: iconBox?.height,
          iconDecorative: icon?.getAttribute("aria-hidden") === "true",
        };
      }),
  );
  assert.ok(boxes.length >= 2, selector);
  for (const box of boxes) {
    assert.ok(
      box.inViewport && box.fits && box.centered,
      selector + " " + JSON.stringify(box),
    );
    assert.ok(box.width >= 44 && box.height >= 44, selector);
    if (icons) {
      assert.equal(box.iconWidth, boxes[0].iconWidth, selector);
      assert.equal(box.iconHeight, boxes[0].iconHeight, selector);
      assert.ok(box.iconWidth >= 16 && box.iconDecorative, selector);
    }
    if (together) assert.equal(box.top, boxes[0].top, selector);
    if (box.top === boxes[0].top)
      assert.equal(box.height, boxes[0].height, selector);
  }
  return boxes;
}

async function checkJobActionButtons(page) {
  const viewport = page.viewportSize();
  await page.locator("#add").click();
  const photos = "#editor .measure-photo-actions .exp-upload";
  for (const width of [375, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await checkActionGeometry(page, photos, { icons: true, together: true });
    await checkActionGeometry(page, ".new-measure-actions > button", {
      icons: true,
      together: true,
    });
    await checkActionGeometry(page, "#editor .actions > button", {
      together: true,
    });
    assert.deepEqual(
      await page.locator("#cancel").evaluate((cancel) => {
        const style = getComputedStyle(cancel);
        return [style.color, style.backgroundColor, style.borderTopStyle].map(
          (value) => value.replaceAll(" ", ""),
        );
      }),
      ["rgb(21,82,62)", "rgb(239,248,243)", "solid"],
    );
    await page.locator(".new-job-measures").screenshot({
      path: path.join(root, "test-results", `botones-medidas-${width}.png`),
    });
    await page.locator("#editor .actions").screenshot({
      path: path.join(root, "test-results", `botones-pie-parte-${width}.png`),
    });
  }
  await page.setViewportSize({ width: 375, height: 900 });
  await page.evaluate(() =>
    document
      .querySelector("#editor")
      .style.setProperty("--vs-reading-scale", "1.5"),
  );
  const enlarged = await checkActionGeometry(page, photos, { icons: true });
  assert.ok(enlarged[1].top > enlarged[0].top);
  await page.evaluate(() =>
    document
      .querySelector("#editor")
      .style.removeProperty("--vs-reading-scale"),
  );

  const camera = page.locator(".job-measure-photo[capture]");
  const gallery = page.locator(".job-measure-photo[multiple]");
  assert.equal(await camera.getAttribute("capture"), "environment");
  assert.equal(await gallery.getAttribute("capture"), null);
  assert.equal(await camera.getAttribute("accept"), "image/*");
  assert.equal(await gallery.getAttribute("accept"), "image/*");
  const [cameraPicker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.locator(photos).first().click(),
  ]);
  assert.equal(cameraPicker.isMultiple(), false);
  await cameraPicker.setFiles([]);
  await camera.focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await gallery.evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(
    await gallery.evaluate(
      (el) => getComputedStyle(el.parentElement).outlineStyle,
    ),
    "solid",
  );
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    gallery.press("Space", { delay: 75 }),
  ]);
  assert.equal(picker.isMultiple(), true);
  await picker.setFiles([
    measureFixture,
    { ...measureFixture, name: "segunda-medida.png" },
  ]);
  await page.waitForFunction(
    () =>
      document.querySelectorAll("#job-measure-photo-list figure").length === 2,
  );
  await page.locator("#cancel").click();
  await page.setViewportSize(viewport);
  console.log(
    "PASS botones de parte centrados a 375/390/1280 px, texto ampliado y galería por teclado",
  );
}

async function checkMobileFields(page) {
  const failures = await page
    .locator("input, select, textarea")
    .evaluateAll((fields) =>
      fields
        .filter((field) => field.getClientRects().length > 0)
        .filter((field) => {
          const bounds = field.getBoundingClientRect();
          return (
            parseFloat(getComputedStyle(field).fontSize) < 16 ||
            bounds.left < -1 ||
            bounds.right > innerWidth + 1
          );
        })
        .map((field) => field.id || field.name || field.outerHTML),
    );
  assert.deepEqual(
    failures,
    [],
    "Campos móviles legibles y dentro de pantalla",
  );
}

async function checkJobClientMatches(page) {
  const prior = await page.evaluate(async () => {
    const { clientes, trabajos, presupuestos } = VSStorage.keys;
    const lines = [{ kind: "concept", description: "Prueba", amount: 20 }];
    const saved = Object.fromEntries(
      [clientes, trabajos, presupuestos].map((key) => [
        key,
        VSStorage.read(key, []),
      ]),
    );
    await VSStorage.patchValues({
      [trabajos]: [
        ...saved[trabajos],
        {
          id: "VS-AUTOCOMPLETE",
          cliente: "Histórico de Parte",
          direccion: "Dirección histórica",
          telefono: "600 123 000",
          estado: "Pendiente",
        },
      ],
      [presupuestos]: [
        ...saved[presupuestos],
        {
          id: "P-AUTOCOMPLETE",
          client: "Histórico de Presupuesto",
          clientData: {
            address: "Dirección del presupuesto",
            phone: "600 124 000",
          },
          lines,
        },
        { id: "P-AUTOCOMPLETE-DUP", client: "HISTÓRICO DE PARTE", lines },
        { id: "P-AUTOCOMPLETE-NO", client: "Sin cliente", lines },
      ],
    });
    vidresReloadData();
    await VSStorage.write(clientes, [
      ...saved[clientes],
      {
        id: "client-autocomplete-north",
        nombre: "Árgo Servicios",
        telefono: "600 300 001",
        direccion: "Calle Norte 1",
      },
      {
        id: "client-autocomplete-south",
        nombre: "Árgo Servicios",
        telefono: "600 300 002",
        direccion: "Calle Sur 2",
      },
      {
        id: "client-autocomplete-long",
        nombre: "Conjunto Industrial Zona Norte ".repeat(3),
        direccion: "Avenida principal de instalaciones logísticas 120",
      },
      {
        id: "client-autocomplete-escaped",
        nombre: 'Fixture <span data-untrusted-label="literal">',
        direccion: "<b>Dirección literal</b>",
      },
      ...Array.from({ length: 14 }, (_, i) => ({
        id: "client-autocomplete-limit-" + i,
        nombre: "Aforo de prueba " + i,
      })),
    ]);
    return saved;
  });
  const editor = page.locator("#editor");
  const input = editor.getByRole("textbox", { name: "Cliente", exact: true });
  const list = editor.getByRole("group", { name: "Coincidencias de clientes" });
  const options = list.getByRole("button");
  const status = editor.locator("#job-client-match-status");
  const phone = editor.locator("[name=telefono]");
  const address = editor.locator("[name=direccion]");
  const choice = editor.locator("#client-address-choice");
  const open = () => page.locator("#add").click();
  const close = () => editor.locator("#cancel").click();
  const viewport = page.viewportSize();
  try {
    await open();
    assert.equal(await input.getAttribute("list"), null);
    assert.equal(await input.getAttribute("autocomplete"), "off");
    assert.equal(await options.count(), 0);
    await input.fill("ARGO SERV");
    assert.equal(await options.count(), 2);
    assert.equal(await status.textContent(), "2 coincidencias.");
    assert.equal(
      await input.evaluate((el) => el === document.activeElement),
      true,
    );
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await list.scrollIntoViewIfNeeded();
      const bounds = await list.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
      for (const button of await options.all()) {
        const box = await button.boundingBox();
        assert.ok(
          box && box.height >= 44 && box.x >= 0 && box.x + box.width <= width,
        );
      }
      await fs.mkdir(path.join(root, "test-results"), { recursive: true });
      await editor.screenshot({
        path: path.join(root, "test-results", `parte-clientes-${width}.png`),
      });
    }
    await input.fill("Árgo Servicios");
    assert.equal(
      await phone.inputValue(),
      "",
      "Un nombre homónimo no elige una ficha de manera implícita",
    );
    await options.filter({ hasText: "Calle Sur 2" }).click();
    assert.equal(await input.inputValue(), "Árgo Servicios");
    assert.equal(await phone.inputValue(), "600 300 002");
    assert.equal(await address.inputValue(), "Calle Sur 2");
    assert.equal(await choice.evaluate((el) => el.checkValidity()), false);
    assert.equal(await options.count(), 0);

    await input.fill("HISTORICO parte");
    assert.equal(await options.count(), 1);
    await options.first().click();
    assert.equal(await input.inputValue(), "Histórico de Parte");
    assert.equal(await phone.inputValue(), "");
    assert.equal(await address.inputValue(), "");
    assert.equal(await choice.isVisible(), false);
    await input.fill("historico presupuesto");
    await input.press("Tab");
    assert.equal(
      await options.first().evaluate((el) => el === document.activeElement),
      true,
    );
    await options.first().press("Enter");
    assert.equal(await input.inputValue(), "Histórico de Presupuesto");
    assert.equal(await phone.inputValue(), "");
    assert.equal(await address.inputValue(), "");
    assert.equal(await editor.evaluate((el) => el.open), true);

    await address.fill("Dirección de medidas ya escrita");
    await phone.fill("600 400 007");
    await input.fill("argo Norte");
    await input.press("ArrowDown");
    assert.equal(
      await options.first().evaluate((el) => el === document.activeElement),
      true,
    );
    await options.first().press("Escape");
    assert.equal(await options.count(), 0);
    assert.equal(await editor.evaluate((el) => el.open), true);
    assert.equal(
      await input.evaluate((el) => el === document.activeElement),
      true,
    );
    await input.fill("ARGO NORTE 1");
    await input.press("Enter");
    await options.first().press("Enter");
    assert.equal(await address.inputValue(), "Dirección de medidas ya escrita");
    assert.equal(await phone.inputValue(), "600 400 007");
    await choice.selectOption("other");
    assert.equal(await address.inputValue(), "Dirección de medidas ya escrita");
    await input.fill("Nombre libre sin ficha");
    await input.press("Enter");
    assert.equal(await options.count(), 0);
    assert.equal(await editor.evaluate((el) => el.open), true);
    assert.match(await status.textContent(), /Sin coincidencias/);
    assert.equal(await choice.isVisible(), false);
    assert.equal(await address.inputValue(), "Dirección de medidas ya escrita");
    assert.equal(await phone.inputValue(), "600 400 007");

    await input.fill("AFORO");
    assert.equal(await options.count(), 12);
    assert.match(await status.textContent(), /12 de 14/);
    await input.fill("CONJUNTO zona");
    assert.equal(await options.count(), 1);
    assert.match(
      await options.first().textContent(),
      /instalaciones logísticas 120/,
    );
    await input.fill("Fixture literal");
    assert.equal(await options.count(), 1);
    assert.match(
      await options.first().textContent(),
      /<span data-untrusted-label="literal">/,
    );
    assert.equal(await list.locator("[data-untrusted-label], b").count(), 0);
    await close();
    await open();
    assert.equal(await options.count(), 0);
    assert.equal(await input.inputValue(), "");
    assert.equal(
      await editor
        .locator('#known-clients option[value="Histórico de Presupuesto"]')
        .count(),
      1,
    );
    assert.equal(
      await editor
        .locator('#known-clients option[value="Sin cliente"]')
        .count(),
      0,
    );
  } finally {
    if (await editor.isVisible()) await close();
    await page.evaluate(async (saved) => {
      await VSStorage.patchValues(saved);
      vidresReloadData();
    }, prior);
    await page.setViewportSize(viewport);
  }
  console.log(
    "PASS sugerencias de clientes de partes y presupuestos, homónimos, contactos protegidos, teclado y escritorio/móvil",
  );
}

async function checkManualNotice(page, context, full) {
  const tile = page.locator('[data-tool-go="ajustes-avisos"]');
  assert.equal(
    await tile.evaluate((el) => el.previousElementSibling.dataset.toolGo),
    "ajustes-notificaciones",
  );
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await tile.click();
  await page.getByRole("heading", { name: "Avisos", exact: true }).waitFor();
  const field = page.getByRole("textbox", { name: "Texto del aviso" });
  const button = page.getByRole("button", {
    name: "Enviar aviso",
    exact: true,
  });
  const form = page.locator("#manual-notice-form");
  const status = form.getByRole("status");
  assert.equal(await field.isVisible(), true);
  assert.equal(await button.isDisabled(), true);
  assert.equal(
    await page
      .getByText("El aviso puede verse en la pantalla bloqueada.", {
        exact: true,
      })
      .isVisible(),
    true,
  );
  await checkMobileFields(page);

  const submissions = [];
  const url =
    "https://vidres-sosa-ia.pausosagomez.workers.dev/notifications/send";
  const send = () =>
    form.dispatchEvent("submit", { bubbles: true, cancelable: true });
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let reply = { total: 0, sent: 0, failed: 0 };
  let replyStatus = 200;
  let disconnect = false;
  const intercept = async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    submissions.push(route.request().postDataJSON());
    if (full && submissions.length === 1) await gate;
    if (disconnect) return route.abort("failed");
    return route.fulfill({
      status: replyStatus,
      json: reply,
      headers: { "Access-Control-Allow-Origin": "https://paanser.github.io" },
    });
  };
  await context.route(url, intercept);
  try {
    await field.fill("   ");
    assert.equal(await button.isDisabled(), true);
    await send();
    assert.equal(submissions.length, 0);
    if (full) {
      await field.fill("🧰".repeat(201));
      assert.equal(await button.isDisabled(), true);
      assert.equal(await field.getAttribute("aria-invalid"), "true");
      assert.equal(
        await page.locator("#manual-notice-count").textContent(),
        "201 / 200 caracteres",
      );
      await send();
      assert.equal(submissions.length, 0);
      await field.fill("🧰".repeat(200));
      assert.equal(await button.isEnabled(), true);
      assert.equal(
        await page.locator("#manual-notice-count").textContent(),
        "200 / 200 caracteres",
      );
    }
    const message = "<b> & 🧰";
    await field.fill(" " + message + " ");
    await button.click();
    if (full) {
      await status.getByText("Enviando aviso…").waitFor();
      assert.equal(await button.isDisabled(), true);
      await send();
      release();
    }
    await status
      .getByText("No hay dispositivos suscritos para recibir el aviso.")
      .waitFor();
    assert.deepEqual(submissions, [{ message }]);

    if (full) {
      reply = { total: 2, sent: 1, failed: 1 };
      await button.click();
      await status
        .getByText(
          "1 de 2 aceptados por el servicio de notificaciones. Fallidos: 1.",
        )
        .waitFor();
      assert.equal(await field.inputValue(), " " + message + " ");
      reply = {
        total: 3,
        sent: 1,
        failed: 2,
        reasons: [
          { code: "http_403", count: 1 },
          { code: "timeout", count: 1 },
        ],
      };
      await button.click();
      await status
        .getByText(
          "Motivos: El servicio denegó el envío: 1. El servicio tardó demasiado: 1.",
        )
        .waitFor();
      reply = {
        total: 4,
        sent: 1,
        failed: 3,
        reasons: [{ code: "<b>fixture-private-marker</b>", count: 3 }],
      };
      await button.click();
      await status
        .getByText(
          "1 de 4 aceptados por el servicio de notificaciones. Fallidos: 3.",
          { exact: true },
        )
        .waitFor();
      assert.equal(await status.locator("b").count(), 0);
      assert.equal(await field.inputValue(), " " + message + " ");
      replyStatus = 429;
      reply = { error: "Límite de solicitudes alcanzado. <b>Espera</b>" };
      await button.click();
      await status.getByText(reply.error, { exact: true }).waitFor();
      assert.equal(await status.locator("b").count(), 0);
      assert.equal(await field.inputValue(), " " + message + " ");
      disconnect = true;
      await button.click();
      await status
        .getByText(
          "No se pudo confirmar el envío. El aviso podría haberse enviado.",
          { exact: true },
        )
        .waitFor();
      assert.equal(await field.inputValue(), " " + message + " ");
      assert.equal(submissions.length, 6);
      disconnect = false;
      replyStatus = 200;
      reply = { total: 2, sent: 2, failed: 0 };
      await button.click();
      await status
        .getByText(
          "2 de 2 aceptados por el servicio de notificaciones. Fallidos: 0.",
        )
        .waitFor();
      assert.equal(await field.inputValue(), "");
      assert.equal(await button.isDisabled(), true);
    }
    await page
      .getByRole("button", { name: "← Volver a Ajustes", exact: true })
      .click();
    await tile.waitFor();
  } finally {
    release();
    await context.unroute(url, intercept);
    await page.setViewportSize(viewport);
  }
}

(async () => {
  const worker = (await import("../worker/worker.js")).default,
    env = setup(),
    errors = [],
    requests = [];
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
    headless: true,
    args: ["--no-sandbox"],
  });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  await context.route(
    "https://paanser.github.io/vidres-sosa-gestion/**",
    async (route) => {
      const rel =
        new URL(route.request().url()).pathname.replace(
          "/vidres-sosa-gestion/",
          "",
        ) || "index.html";
      if (
        rel.includes("..") ||
        (rel.includes("/") &&
          !rel.startsWith("icons/") &&
          !rel.startsWith("vendor/") &&
          rel !== "data/aramar-catalog.json" &&
          !/^catalog-images\/aramar\/\d+\.webp$/.test(rel))
      )
        return route.fulfill({ status: 404, body: "" });
      let data;
      try {
        data = await fs.readFile(path.join(root, rel));
      } catch {
        return route.fulfill({ status: 404, body: "" });
      }
      const ext = path.extname(rel);
      await route.fulfill({
        body: data,
        contentType:
          {
            ".js": "text/javascript",
            ".css": "text/css",
            ".html": "text/html",
            ".json": "application/json",
            ".png": "image/png",
            ".webp": "image/webp",
            ".svg": "image/svg+xml",
            ".woff2": "font/woff2",
          }[ext] || "text/plain",
      });
    },
  );
  await context.route(
    "https://vidres-sosa-ia.pausosagomez.workers.dev/**",
    async (route) => {
      const original = route.request();
      requests.push(new URL(original.url()).pathname);
      const r = await worker.fetch(
        new Request(original.url(), {
          method: original.method(),
          headers: original.headers(),
          ...(original.method() === "GET" || original.method() === "OPTIONS"
            ? {}
            : { body: original.postDataBuffer() }),
        }),
        env,
      );

      try {
        await route.fulfill({
          status: r.status,
          headers: Object.fromEntries(r.headers),
          body: Buffer.from(await r.arrayBuffer()),
        });
      } catch (error) {
        // Closing the sheet can abort a pending metadata or image GET.
        if (
          original.method() !== "GET" ||
          !/\/api\/files(?:\/|$)/.test(new URL(original.url()).pathname) ||
          !error.message.includes("Route is already handled")
        )
          throw error;
      }
    },
  );
  await context.addInitScript(() => {
    localStorage.setItem(
      "vidres-last-backup-v1",
      new Date(Date.now() - 15 * 86400000).toISOString(),
    );
    new MutationObserver(() => {
      const question = document.querySelector("#vs-question[open]");
      if (
        question &&
        !window.probarPregunta &&
        question.querySelector("[data-question-field]").hidden
      )
        question.querySelector("[data-question-accept]").click();
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto("https://paanser.github.io/vidres-sosa-gestion/");
  await page.locator("#login-form").waitFor();
  await checkMobileFields(page);
  assert.equal(await page.locator(".layout").isVisible(), false);
  assert.deepEqual(requests, []);
  await page.locator("#login-form [name=usuario]").fill("pau");
  await page.locator("#login-password").fill("temporary-fixture");
  await page.locator("#login-form [type=submit]").click();
  await page.locator("#password-form").waitFor({ state: "visible" });
  assert.equal(await page.locator(".layout").isVisible(), false);
  assert.ok(!requests.includes("/api/state"));
  await page.locator("#password-form [name=actual]").fill("temporary-fixture");
  await page.locator("#new-password").fill("changed-fixture-123");
  await page
    .locator("#password-form [name=confirmacion]")
    .fill("changed-fixture-123");
  await page.locator("#password-form [type=submit]").click();
  const homeTitle = page.getByRole("heading", { name: "Inicio", exact: true });
  await homeTitle.waitFor();
  for (const width of [320, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    const title = await homeTitle.boundingBox();
    const actions = await page.locator(".header-actions").boundingBox();
    assert.ok(title && actions);
    assert.ok(title.width > 1 && title.x + title.width <= actions.x);
    assert.ok(title.y < actions.y + actions.height);
    assert.ok(actions.y < title.y + title.height);
    assert.equal(
      await page
        .locator(".home-page .clients-page-heading > .muted")
        .isVisible(),
      false,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator("#nav button[disabled]")
    .first()
    .waitFor({ state: "detached" });
  assert.equal(await page.locator(".backup-reminder").count(), 0);
  const nav = page.locator("#nav");
  for (const [section, title] of [
    ["trabajos", "Trabajos activos"],
    ["presupuestos", "Presupuestos"],
    ["clientes", "Clientes"],
    ["inicio", "Inicio"],
  ]) {
    const tab = nav.locator(`[data-page="${section}"]`);
    await tab.click();
    assert.equal(await page.locator("#title").textContent(), title);
    assert.equal(
      await nav.locator(".active").getAttribute("data-page"),
      section,
    );
    assert.equal(
      await nav.evaluate((el) => getComputedStyle(el).position),
      "fixed",
    );
    assert.equal(
      await nav.evaluate((el) => getComputedStyle(el).backgroundColor),
      "rgb(255, 255, 255)",
    );
    await tab.locator('svg[aria-hidden="true"]').waitFor();
  }
  // Verificar el importe inicial y usar una tarifa cero explícita en las
  // demás pruebas que comprueban precios de vidrio sin recargo.
  await page.evaluate(() => window.vidresNavigate("ajustes-general"));
  assert.equal(await page.locator("#cfg-energy").inputValue(), "0.314");
  assert.equal(await page.locator("#cfg-energy").getAttribute("step"), "0.001");
  await page.locator("#cfg-energy").fill("0.314");
  assert.equal(
    await page.locator("#cfg-energy").evaluate((el) => el.validity.valid),
    true,
  );
  await page.locator("#cfg-save").click();
  await page.waitForFunction(
    () => VSStorage.read("vs-config-v1", {}).energy === "0.314",
  );
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await page.locator("#quote-quick").click();
  for (const field of ["#quick-w", "#quick-h"]) {
    await page.locator(field).fill("1.000");
    await page.locator(field).dispatchEvent("change");
  }
  await require("./search-select-browser.cjs")(
    page,
    "#quick-glass",
    "reuglass-2-0",
  );
  assert.match(await page.locator(".quote-energy").textContent(), /0,314/);
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Peso vidrio: 10.00 kg/,
  );
  assert.match(
    await page.locator("#quick-result").textContent(),
    /Recargo energético3,14/,
  );
  const quickResult = page.locator("#quick-result");
  await page.locator("#quick-w").fill("2.754");
  await page.locator("#quick-h").fill("2.585");
  await require("./search-select-browser.cjs")(
    page,
    "#quick-glass",
    "reuglass-2-2",
  );
  assert.match(await quickResult.textContent(), /Por medidas \(20 %\): 43,65/);
  assert.match(await quickResult.textContent(), /Por metraje \(20 %\): 43,65/);
  assert.match(await quickResult.textContent(), /Base imponible327,87/);
  await page.getByText("Recargos por medidas", { exact: true }).click();
  const sizeSupplement = page.locator('[data-field="sizeSupplement"]');
  await sizeSupplement.uncheck();
  assert.doesNotMatch(await quickResult.textContent(), /Por medidas/);
  assert.match(await quickResult.textContent(), /Por metraje \(20 %\): 43,65/);
  assert.match(await quickResult.textContent(), /Base imponible284,23/);
  await sizeSupplement.check();
  assert.match(await quickResult.textContent(), /Base imponible327,87/);
  await page.evaluate(() => (window.probarPregunta = true));
  await page.locator("#quick-close").click();
  await page.getByRole("dialog", { name: "Confirmar acción" }).waitFor();
  await page.evaluate(async () => {
    const question = document.querySelector("#vs-question");
    const closed = new Promise((resolve) =>
      question.addEventListener("close", resolve, { once: true }),
    );
    question.querySelector("[data-question-accept]").click();
    window.vidresNavigate("ajustes-general");
    await closed;
    window.probarPregunta = false;
  });
  assert.equal(await page.locator("#cfg-energy").inputValue(), "0.314");
  await page.locator("#cfg-energy").fill("0");
  await page.locator("#cfg-save").click();
  await page.waitForFunction(
    () => VSStorage.read("vs-config-v1", {}).energy === "0",
  );
  await page.evaluate(() => window.vidresNavigate("inicio"));
  assert.equal(await page.locator(".operations-summary").count(), 0);
  assert.equal(await page.locator('#nav [data-page="calendario"]').count(), 0);
  await page.locator('[data-home-view="calendar"]').click();
  await page.locator(".operations-summary").waitFor();
  assert.equal(await page.locator("#title").textContent(), "Inicio");
  assert.equal(
    await page
      .locator('#nav [data-page="inicio"]')
      .getAttribute("aria-current"),
    "page",
  );
  assert.equal(
    await page
      .locator('[data-home-view="calendar"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.locator('[data-month="1"]').click();
  await page.locator('[data-month="0"]').click();
  await page.locator('#nav [data-page="clientes"]').click();
  assert.equal(await page.locator("#title").textContent(), "Clientes");
  assert.equal(
    await page
      .locator('#nav [data-page="clientes"]')
      .getAttribute("aria-current"),
    "page",
  );
  assert.equal(
    await page
      .locator('.header-actions [data-page="ajustes"]')
      .getAttribute("aria-current"),
    null,
  );
  assert.equal(await page.locator('[data-go="herramientas"]').count(), 0);
  await page.locator('#nav [data-page="inicio"]').click();
  await page.locator('[data-home-view="dashboard"]').click();
  const assertHomeAppearance = async () => {
    await page.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('#nav [data-page="inicio"]'))
          .backgroundColor === "rgb(21, 82, 62)",
    );
    const firstStat = page.locator(".simple-stats .stat").first();
    assert.equal(
      await firstStat.evaluate((stat) => getComputedStyle(stat).borderTopWidth),
      "1px",
    );
    assert.equal(
      await firstStat
        .locator("b")
        .evaluate((number) => getComputedStyle(number).color),
      "rgb(21, 82, 62)",
    );
  };
  await assertHomeAppearance();
  assert.equal(await page.locator(".operations-summary").count(), 0);
  assert.equal(await page.locator("#home-customize").isVisible(), false);
  const personalizeButton = await page
    .locator("[data-home-customize]")
    .boundingBox();
  assert.ok(personalizeButton.y > 630, "Botón en la parte inferior de Inicio");
  await page.locator("[data-home-customize]").click();
  await page.locator("[data-home-close]").click();
  assert.equal(await page.locator("#home-customize").isVisible(), false);
  await page.locator("[data-home-customize]").click();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#home-customize").isVisible(), false);
  await page.locator("[data-home-customize]").click();
  await page.locator('[name="blocks"][value="jobs"]').uncheck();
  await page.locator('#home-preferences-form button[type="submit"]').click();
  await page.getByText("Preferencias guardadas en tu cuenta.").waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "Próximos trabajos" }).count(),
    0,
  );
  await page.reload();
  await page.locator("[data-home-customize]").click();
  assert.equal(
    await page.locator('[name="blocks"][value="jobs"]').isChecked(),
    false,
  );
  await page.locator("#home-preferences-form select").selectOption("calendar");
  await page.locator('#home-preferences-form button[type="submit"]').click();
  await page.locator(".cal-agenda").waitFor();
  const agendaMode = page.locator('[data-cal-mode="agenda"]');
  const monthMode = page.locator('[data-cal-mode="month"]');
  assert.equal(await agendaMode.getAttribute("aria-pressed"), "true");
  await monthMode.click();
  await page.locator(".cal-grid").waitFor();
  assert.equal(await monthMode.getAttribute("aria-pressed"), "true");
  await agendaMode.click();
  await page.locator(".cal-agenda").waitFor();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await page.locator(".cal-grid").waitFor();
  assert.equal(await monthMode.getAttribute("aria-pressed"), "true");
  await page.locator('[data-home-view="dashboard"]').click();
  await assertHomeAppearance();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator(".cal-agenda").waitFor();
  await page.locator("[data-home-customize]").click();
  await page.locator("[data-home-reset]").click();
  await page.getByRole("heading", { name: "Próximos trabajos" }).waitFor();
  console.log(
    "PASS inicio personal: ocultar bloques, recargar, calendario y restablecer",
  );
  const openFloatingSettings = async () => {
    await page.locator('.header-actions [data-page="ajustes"]').click();
    await page.locator('[data-tool-go="ajustes-flotantes"]').click();
  };
  await openFloatingSettings();
  const floatingForm = page.locator("#floating-preferences-form");
  const floatingBar = page.locator("#floating-actions");
  const floatingOption = (key) => floatingForm.locator('[value="' + key + '"]');
  assert.equal(await floatingOption("crear").count(), 0);
  assert.equal(await floatingOption("personalizar").isChecked(), true);
  await floatingOption("personalizar").uncheck();
  await floatingOption("nota").check();
  await floatingForm.getByRole("button", { name: "Guardar botones" }).click();
  await floatingForm.getByText("Botones guardados en tu cuenta.").waitFor();
  await page.reload();
  await floatingBar.getByRole("button", { name: "Nueva nota" }).click();
  await page.locator("#quick-note-dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await floatingBar.getByRole("button").count(), 1);
  assert.equal(await page.locator(".simple-stats svg").count(), 0);
  await openFloatingSettings();
  await floatingOption("nota").uncheck();
  await floatingForm.getByRole("button", { name: "Guardar botones" }).click();
  await floatingForm.getByText("Botones guardados en tu cuenta.").waitFor();
  assert.equal(await floatingBar.isVisible(), false);
  await floatingForm.getByRole("button", { name: "Restablecer" }).click();
  await floatingForm.getByText("Botones guardados en tu cuenta.").waitFor();
  await page.locator('#nav [data-page="inicio"]').click();
  await floatingBar
    .getByRole("button", { name: "Personalizar inicio" })
    .waitFor();
  console.log(
    "PASS botones flotantes de texto, guardado, recarga, acción directa, ocultar todos y restablecer",
  );
  console.log("PASS login, cambio obligatorio y carga privada");
  if (process.env.VECTOR_ONLY === "1") {
    await require("./check-quote-vector-browser.cjs")(page, root);
    assert.deepEqual(errors, []);
    await browser.close();
    return;
  }
  if (process.env.MATERIALS_ONLY === "1") {
    await require("./check-materials-browser.cjs")(page);
    await require("./check-supplier-orders-browser.cjs")(page);
    assert.deepEqual(errors, []);
    await browser.close();
    return;
  }
  if (process.env.ASSISTANT_ONLY === "1") {
    await require("./check-assistant-browser.cjs")(page);
    assert.deepEqual(errors, []);
    await browser.close();
    return;
  }
  if (process.env.VOICE_ONLY === "1") {
    await require("./check-voice-browser.cjs")(page);
    assert.deepEqual(errors, []);
    await browser.close();
    return;
  }
  if (process.env.STOCK_ONLY === "1") {
    await require("./check-stock-browser.cjs")(page);
    assert.deepEqual(errors, []);
    await browser.close();
    return;
  }
  if (process.env.SURCHARGES_ONLY === "1") {
    await require("./check-surcharges-browser.cjs")(page);
    assert.deepEqual(errors, []);
    await browser.close();
    return;
  }
  if (process.env.OPERATIONS_ONLY === "1") {
    await fs.mkdir(path.join(root, "test-results"), { recursive: true });
    await require("./check-operations-browser.cjs")(page, context, root);
    assert.deepEqual(errors, []);
    await require("./check-milestones-browser.cjs")(page);
    await require("./check-quote-share-browser.cjs")(page);
    await browser.close();
    return;
  }
  assert.deepEqual(
    await page
      .locator("#nav [data-page]")
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.page)),
    ["inicio", "trabajos", "presupuestos", "clientes", "proveedores"],
  );
  assert.equal(await page.locator(".global-text-controls").count(), 0);
  assert.equal(await page.locator("[data-text-scale]").count(), 0);
  await page.locator('.header-actions [data-page="ajustes"]').click();
  await page.locator('[data-text-scale="1"]').click();
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue("--vs-text-scale"),
    ),
    "1.1",
  );
  await page.locator('[data-text-scale="-1"]').click();
  await page.locator('[data-text-scale="-1"]').click();
  assert.ok(
    await page
      .locator("#expediente .exp-tabs button")
      .first()
      .evaluate(
        (button) => parseFloat(getComputedStyle(button).fontSize) >= 12,
      ),
  );
  await page.locator('[data-text-scale="0"]').click();
  assert.equal(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue("--vs-text-scale"),
    ),
    "1",
  );
  assert.equal(
    await page.evaluate(() => {
      const e = new Event("touchmove", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "touches", { value: [{}, {}] });
      document.querySelector("#title").dispatchEvent(e);
      return e.defaultPrevented;
    }),
    true,
  );
  await page.locator('#nav [data-page="inicio"]').click();
  assert.equal(await page.locator("[data-text-scale]").count(), 0);
  console.log(
    "PASS tamaño de letra solo en Ajustes y bloqueo de pellizco general",
  );

  await context.setOffline(true);
  await page
    .locator("#save-status")
    .filter({ hasText: "Sin conexión" })
    .waitFor();
  await context.setOffline(false);
  await page
    .locator("#save-status")
    .filter({ hasText: /^Guardado$/ })
    .waitFor();
  const stateUrl = "https://vidres-sosa-ia.pausosagomez.workers.dev/api/state";
  const failWrite = (route) =>
    route.request().method() === "PUT"
      ? route.abort("failed")
      : route.fallback();
  await context.route(stateUrl, failWrite);
  const error = await page.evaluate(() =>
    VSStorage.patchValues({}).then(
      () => "",
      (e) => e.message,
    ),
  );
  assert.ok(error);
  const saveStatus = page.locator("#save-status");
  assert.equal(await saveStatus.textContent(), "Error");
  assert.match(await saveStatus.getAttribute("title"), /No se pudo guardar/);
  await context.unroute(stateUrl, failWrite);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const slowWrite = async (route) => {
    if (route.request().method() === "PUT") await gate;
    return route.fallback();
  };
  await context.route(stateUrl, slowWrite);
  const saving = page.evaluate(() => VSStorage.patchValues({}));
  await page.locator("#save-status").filter({ hasText: "Guardando" }).waitFor();
  release();
  await saving;
  await page
    .locator("#save-status")
    .filter({ hasText: /^Guardado$/ })
    .waitFor();
  await context.unroute(stateUrl, slowWrite);
  const conflictWrite = (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "Conflicto de prueba" }),
          headers: {
            "Access-Control-Allow-Origin": "https://paanser.github.io",
          },
        })
      : route.fallback();
  await context.route(stateUrl, conflictWrite);
  await page.evaluate(() => VSStorage.patchValues({}).catch(() => {}));
  assert.equal(await saveStatus.textContent(), "Error");
  const conflictBanner = page.locator("#sync-conflict-banner");
  const refreshButton = conflictBanner.getByRole("button", {
    name: "Recargar datos del servidor",
  });
  await conflictBanner.waitFor();
  assert.equal(await page.evaluate(() => VSStorage.hasConflict()), true);
  await context.unroute(stateUrl, conflictWrite);
  const failRefresh = (route) =>
    route.request().method() === "GET"
      ? route.abort("failed")
      : route.fallback();
  await context.route(stateUrl, failRefresh);
  await refreshButton.click();
  await conflictBanner.getByText(/No se pudieron actualizar/).waitFor();
  assert.equal(await refreshButton.isEnabled(), true);
  assert.equal(await page.evaluate(() => VSStorage.hasConflict()), true);
  await context.unroute(stateUrl, failRefresh);
  await refreshButton.click();
  await conflictBanner.waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => VSStorage.hasConflict()), false);
  await page.getByText("Datos actualizados desde el servidor.").waitFor();
  console.log(
    "PASS guardado: desconexión, fallo, espera, confirmación y conflicto del servidor",
  );
  // Simulate a publication from another device: update the server directly,
  // without updating this tab's in-memory storage.
  const beforeRefresh = await page.evaluate(() => {
    window.refreshFixtureJobs = VSStorage.read(VSStorage.keys.trabajos, []);
    return window.vidresGetJobs().length;
  });
  await page.evaluate(async () => {
    const state = await VSAuth.json("/api/state");
    state.values[VSStorage.keys.trabajos] = [
      ...window.refreshFixtureJobs,
      {
        id: "remote-refresh-fixture",
        cliente: "Trabajo de otro dispositivo",
        descripcion: "Publicado mientras la app está abierta",
        estado: "Pendiente",
        fecha: "2026-11-13",
        prioridad: "Normal",
      },
    ];
    await VSAuth.json("/api/state", "PUT", {
      revision: state.revision,
      values: state.values,
    });
  });
  assert.equal(
    await page.evaluate(() => window.vidresGetJobs().length),
    beforeRefresh,
  );
  async function pull(distance) {
    await page.evaluate((distance) => {
      window.scrollTo(0, 0);
      const target = document.querySelector("#title");
      const touch = (y) =>
        new Touch({ identifier: 1, target, clientX: 160, clientY: y });
      target.dispatchEvent(
        new TouchEvent("touchstart", { bubbles: true, touches: [touch(80)] }),
      );
      target.dispatchEvent(
        new TouchEvent("touchmove", {
          bubbles: true,
          cancelable: true,
          touches: [touch(80 + distance)],
        }),
      );
      target.dispatchEvent(
        new TouchEvent("touchend", { bubbles: true, touches: [] }),
      );
    }, distance);
  }
  const readsBefore = requests.filter((p) => p === "/api/state").length;
  await pull(35);
  assert.equal(requests.filter((p) => p === "/api/state").length, readsBefore);
  await pull(120);
  await page.waitForFunction(
    () =>
      document.querySelector(".pull-refresh-label").textContent ===
      "Actualizado",
  );
  assert.equal(
    await page.evaluate(() => window.vidresGetJobs().length),
    beforeRefresh + 1,
  );
  assert.equal(await page.locator(".layout").evaluate((el) => el.inert), false);
  const indicator = page.locator(".pull-refresh");
  assert.equal(await indicator.isVisible(), true);
  assert.equal(
    await indicator.locator(".pull-refresh-circle").isVisible(),
    false,
  );
  await indicator.waitFor({ state: "hidden", timeout: 5000 });
  await context.route("**/api/state", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Sin conexión" }),
    }),
  );
  await pull(120);
  await page.waitForFunction(() =>
    document
      .querySelector(".pull-refresh-label")
      .textContent.startsWith("No se pudo actualizar"),
  );
  assert.equal(
    await page.evaluate(() => window.vidresGetJobs().length),
    beforeRefresh + 1,
  );
  await context.unroute("**/api/state");
  await page.evaluate(async () => {
    await VSStorage.write(VSStorage.keys.trabajos, window.refreshFixtureJobs);
    window.vidresReloadData();
  });
  console.log(
    "PASS deslizar actualiza trabajos remotos; gesto corto y fallo de red conservan datos y sesión",
  );

  await require("./check-job-list-browser.cjs")(page);
  await require("./check-meters-browser.cjs")(page, context, root);
  await require("./check-client-link-browser.cjs")(page);
  await require("./check-price-profiles-browser.cjs")(page);
  await require("./check-quotes-browser.cjs")(page, context, root);
  await require("./check-quote-views-browser.cjs")(page, context, root);
  await require("./check-quote-document-browser.cjs")(page, context, root);
  await require("./check-aluminum-browser.cjs")(page);
  await require("./check-quote-vector-browser.cjs")(page, root);
  await require("./check-labor-browser.cjs")(page);
  await require("./check-materials-browser.cjs")(page);
  await require("./check-supplier-orders-browser.cjs")(page);

  await page.evaluate(async () => {
    await VSStorage.write(VSStorage.keys.clientes, [
      {
        nombre: "Cliente registrado",
        telefono: "+34 612 345 678",
        direccion: "Calle Fiscal 10",
      },
    ]);
    vidresReloadData();
  });
  await page.evaluate(() => window.vidresNavigate("clientes"));
  await checkMobileFields(page);
  assert.equal(
    await page.locator("#client-results.section-compact").count(),
    0,
  );
  assert.equal(
    await page.locator(".client-card > p").first().isVisible(),
    false,
  );
  await page.locator("[data-section-customize]").click();
  await page.locator("[data-section-view]").selectOption("compact");
  await page.locator('[data-section-field="address"]').check();
  await page.evaluate(() => {
    vidresNavigate("inicio");
    vidresNavigate("clientes");
  });
  assert.equal(
    await page.locator("#client-results.section-compact").count(),
    1,
  );
  assert.equal(
    await page.locator(".client-card > p").first().isVisible(),
    true,
  );
  await page.locator("[data-section-customize]").click();
  await page.locator("[data-section-reset]").click();
  assert.equal(
    await page.locator("#client-results.section-compact").count(),
    0,
  );
  await page.locator("[data-section-close]").click();
  for (const query of [
    "registrado",
    "fiscal 10",
    "CLIENTE",
    "612345678",
    "612-345-678",
    "no-coincide",
  ]) {
    await page.locator("#client-search").fill(query);
    assert.equal(
      await page.locator(".client-card:visible").count(),
      query === "no-coincide" ? 0 : 1,
    );
    assert.equal(await page.locator("#client-search").inputValue(), query);
  }
  await page.locator("#client-search").fill("");
  assert.equal(await page.locator(".client-card:visible").count(), 1);
  assert.equal(await page.locator("#client-no-results").isVisible(), false);
  await page.locator("#client-add").click();
  const newClient = page.locator("#client-editor");
  const newClientName = newClient.locator('[name="nombre"]');
  assert.equal(await newClientName.inputValue(), "");
  await newClientName.fill("Cliente nuevo de prueba");
  await newClient.getByRole("button", { name: "Guardar ficha" }).click();
  await page
    .getByRole("heading", { name: "Cliente nuevo de prueba" })
    .waitFor();
  assert.equal(await newClient.isVisible(), false);
  await page.evaluate(async () => {
    const key = VSStorage.keys.clientes;
    await VSStorage.write(
      key,
      VSStorage.read(key, []).filter(
        (client) => client.nombre !== "Cliente nuevo de prueba",
      ),
    );
    vidresReloadData();
  });
  await page.evaluate(() => window.vidresNavigate("inicio"));
  console.log(
    "PASS buscador de clientes por nombre, dirección y sin resultados",
  );
  await page.locator("#add").click();
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    for (const scale of [0.9, 1, 1.5]) {
      await page.evaluate((value) => {
        document.documentElement.style.setProperty("--vs-text-scale", value);
      }, String(scale));
      await checkMobileFields(page);
      await page.locator("#form [name=descripcion]").fill("Texto de prueba");
      await page.locator("#form [name=descripcion]").blur();
      await checkMobileFields(page);
    }
  }
  await page.evaluate(() => {
    document.documentElement.style.setProperty("--vs-text-scale", "1");
  });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log("PASS campos móviles sin texto pequeño ni recortes al escribir");
  assert.equal(await page.locator("#form [name=duracion]").isVisible(), true);
  assert.equal(
    await page.locator("#form [name=responsable]").inputValue(),
    await page.evaluate(() => VSAuth.user.nombre),
  );
  await page.waitForFunction(
    () =>
      document.querySelector("#form select[name=responsable]").options.length >
      0,
  );
  assert.equal(await page.locator("#start-template").count(), 0);
  assert.equal(await page.locator("#form [name=facturado]").count(), 0);
  assert.equal(
    await page.locator(".job-extra-fields [name=hora]").isVisible(),
    true,
  );
  assert.equal(
    await page
      .locator('#known-clients option[value="Cliente registrado"]')
      .count(),
    1,
  );
  await page.locator("#form [name=cliente]").fill("CLÍENTE regis");
  await page
    .locator("#job-client-matches")
    .getByRole("button", { name: /^Usar Cliente registrado/ })
    .click();
  assert.equal(
    await page.locator("#form [name=telefono]").inputValue(),
    "+34 612 345 678",
  );
  assert.equal(
    await page.locator("#form [name=direccion]").inputValue(),
    "Calle Fiscal 10",
  );
  assert.equal(
    await page
      .locator("#client-address-choice")
      .evaluate((el) => el.checkValidity()),
    false,
  );
  await page.locator("#client-address-choice").selectOption("other");
  assert.equal(await page.locator("#form [name=direccion]").inputValue(), "");
  await page.locator("#form [name=direccion]").fill("Calle Medidas 20");
  await page.locator("#form [name=poblacion]").fill("  La Seu d’Urgell  ");
  await page.locator("#form [name=telefono]").fill("  +34 611 222 333  ");
  await page.locator("#form button[type=submit]").click();
  await page.waitForFunction(() => !document.querySelector("#editor").open);
  const saved = await page.evaluate(() => ({
    job: vidresGetJobs().find((j) => j.cliente === "Cliente registrado"),
    client: VSStorage.read(VSStorage.keys.clientes, [])[0],
  }));
  assert.equal(saved.job.direccion, "Calle Medidas 20");
  assert.equal(saved.job.poblacion, "La Seu d’Urgell");
  assert.equal(saved.job.telefono, "+34 611 222 333");
  assert.equal(saved.client.telefono, "+34 612 345 678");
  assert.equal(saved.client.direccion, "Calle Fiscal 10");
  await page.evaluate(() => window.vidresNavigate("inicio"));
  await checkJobClientMatches(page);
  await checkJobActionButtons(page);
  await require("./check-cut-sheet-browser.cjs")(page);
  assert.equal(await page.locator(".quick-notes h2").textContent(), "Notas");
  assert.equal(
    await page.locator("#nav #add, #nav #quick-note-add").count(),
    0,
  );
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    if (width <= 600) {
      const tabs = await page.locator("#nav button").evaluateAll((buttons) =>
        buttons.map((button) => {
          const box = button.getBoundingClientRect();
          const label = button.querySelector("span");
          return {
            y: box.y,
            right: box.right,
            height: box.height,
            labelFits: label.scrollWidth <= button.clientWidth,
            iconAbove:
              button.querySelector("svg").getBoundingClientRect().bottom <=
              label.getBoundingClientRect().top,
          };
        }),
      );
      assert.equal(tabs.length, 5);
      assert.ok(
        tabs.every(
          (tab) =>
            tab.y === tabs[0].y &&
            tab.right <= width &&
            tab.height >= 44 &&
            tab.labelFits &&
            tab.iconAbove,
        ),
        `Menú móvil a ${width}px: ${JSON.stringify(tabs)}`,
      );
    }
    const bounds = await page.locator(".header-actions").boundingBox();
    const titleBounds = await page.locator("#title").boundingBox();
    assert.ok(bounds.x >= titleBounds.x + titleBounds.width);
    assert.ok(bounds.x + bounds.width <= width);
    assert.equal(
      await page.locator("#add").getAttribute("aria-label"),
      "Nuevo parte",
    );
    assert.equal(
      await page.locator("#quick-note-add").getAttribute("aria-label"),
      "Nueva nota",
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#quick-note-add").click();
  assert.equal(await page.locator("#quick-note-dialog").isVisible(), true);
  assert.equal(
    await page.locator("#quick-note-title").textContent(),
    "Nueva nota",
  );
  await page.locator("#quick-note-cancel").click();
  await page.locator("[data-note-new]").click();
  assert.equal(
    await page
      .locator('#quick-note-clients option[value="Cliente registrado"]')
      .count(),
    1,
  );
  await page
    .locator("#quick-note-form [name=texto]")
    .fill("Nota que debe conservarse");
  await page
    .locator("#quick-note-form [name=cliente]")
    .fill("Cliente registrado");
  await page.locator("#quick-note-form [name=cliente]").press("Tab");
  await page.locator("#quick-note-form [type=submit]").click();
  await page.waitForFunction(() =>
    VSStorage.read("vidres-notas-v1", []).some(
      (n) => n.texto === "Nota que debe conservarse",
    ),
  );
  const note = page
    .locator(".quick-note")
    .filter({ hasText: "Nota que debe conservarse" });
  await note.locator("strong").click();
  assert.equal(await note.count(), 1);
  assert.equal(await note.locator("input[type=checkbox]").count(), 0);
  await note.locator("summary").click();
  assert.equal(await note.locator("[data-note-delete]").isVisible(), true);
  assert.equal(
    await page.evaluate(
      () =>
        VSStorage.read("vidres-notas-v1", []).find(
          (n) => n.texto === "Nota que debe conservarse",
        ).hecha,
    ),
    false,
  );
  await page.reload();
  await page.locator(".quick-notes").waitFor();
  assert.equal(
    await page.getByText("Nota que debe conservarse", { exact: true }).count(),
    1,
  );
  await note.locator("summary").click();
  await note.locator("[data-note-edit]").click();
  await page.locator("#quick-note-form [name=aviso]").fill("2026-12-20");
  await page.locator("#quick-note-form [name=hora]").fill("14:30");
  await page.locator("#quick-note-form [type=submit]").click();
  await page.locator("#quick-note-dialog").waitFor({ state: "hidden" });
  await page.locator("[data-note-new]").click();
  await page
    .locator("#quick-note-form [name=texto]")
    .fill("Segunda nota sin fecha ni hora");
  await page.locator("#quick-note-form [type=submit]").click();
  await page.locator("#quick-note-dialog").waitFor({ state: "hidden" });
  await page.reload();
  await page.locator(".quick-notes").waitFor();
  assert.match(await note.textContent(), /2026-12-20 · 14:30/);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const boxes = await page.locator(".quick-note").evaluateAll((cards) =>
      cards.slice(0, 2).map((card) => {
        const r = card.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }),
    );
    assert.equal(boxes.length, 2);
    assert.ok(Math.abs(boxes[0].y - boxes[1].y) < 1);
    assert.ok(boxes[1].x > boxes[0].x);
    for (const box of boxes)
      assert.ok(Math.abs(box.width - box.height) < 2, "Nota cuadrada");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.vidresNavigate("presupuestos"));
  await checkActionGeometry(page, "#quote-quick, #quote-new, #quote-settings", {
    icons: true,
  });
  await page.locator("#quote-new").click();
  assert.equal(
    await page
      .locator('#quote-clients option[value="Cliente registrado"]')
      .count(),
    1,
  );
  await page.locator("#quote-client").fill("Cliente registrado");
  await page.locator("#quote-client").dispatchEvent("change");
  await page.locator("#quote-quick").click();
  await page.locator("#quick-client").waitFor();
  assert.equal(
    await page
      .locator('#quick-quote-clients option[value="Cliente registrado"]')
      .count(),
    1,
  );
  await page.locator("#quick-close").click();
  await page.locator("#quote-new").waitFor();
  await page.evaluate(() => window.vidresNavigate("inicio"));
  console.log(
    "PASS notas sin borrado al tocar, Más opciones y clientes en todos los formularios",
  );
  await page.evaluate((id) => vidresOpenJobEditor(id), saved.job.id);
  assert.equal(
    await page.locator("#form [name=poblacion]").inputValue(),
    "La Seu d’Urgell",
  );
  assert.equal(
    await page.locator("#form [name=telefono]").inputValue(),
    "+34 611 222 333",
  );
  await page.locator("#form [name=poblacion]").fill("Puigcerdà");
  await page.locator("#form [name=telefono]").fill("+34 611 222 444");
  await page.locator("#form button[type=submit]").click();
  await page.waitForFunction(() => !document.querySelector("#editor").open);
  await page.reload();
  await page.waitForFunction(
    () => typeof window.vidresOpenJobEditor === "function",
  );
  await page.evaluate(() => window.vidresAppReady);
  await page.evaluate((id) => vidresOpenJobEditor(id), saved.job.id);
  assert.equal(
    await page.locator("#form [name=poblacion]").inputValue(),
    "Puigcerdà",
  );
  assert.equal(
    await page.locator("#form [name=telefono]").inputValue(),
    "+34 611 222 444",
  );
  assert.equal(
    await page.locator("#form [name=direccion]").inputValue(),
    "Calle Medidas 20",
  );
  await page.locator("#cancel").click();
  await page.locator("#add").click();
  assert.equal(await page.locator("#form [name=poblacion]").inputValue(), "");
  assert.equal(await page.locator("#form [name=telefono]").inputValue(), "");
  await page.locator("#form [name=cliente]").fill("Cliente registrado");
  assert.equal(
    await page.locator("#form [name=direccion]").inputValue(),
    "Calle Fiscal 10",
  );
  await page.locator("#client-address-choice").selectOption("same");
  await page.locator("#cancel").click();
  await page.evaluate(async (id) => {
    await VSStorage.write(
      VSStorage.keys.trabajos,
      vidresGetJobs().filter((j) => j.id !== id),
    );
    vidresReloadData();
  }, saved.job.id);
  console.log(
    "PASS nuevo parte: población y teléfono independientes, edición, recarga y reapertura",
  );

  await page.locator("#add").click();
  await page.locator("#form [name=cliente]").fill("Cliente de navegador");
  await page.locator("#form [name=descripcion]").fill("Prueba completa");
  await page.locator("#new-measure-add").click();
  assert.deepEqual(
    await page.evaluate(async () => {
      const piece = (await vidresNewMeasures.read("TEST"))[0];
      return [piece.ancho, piece.alto];
    }),
    [null, null],
  );

  await page.locator("[data-new-measure=ancho]").fill("85");
  await page
    .locator(".new-measure-piece")
    .getByRole("button", { name: "0,85 m", exact: true })
    .click();
  assert.equal(
    await page.locator("[data-new-measure=ancho]").inputValue(),
    "0,85",
  );
  await page.locator("[data-new-measure=ancho]").fill("1.000");
  await page.locator("[data-new-measure=alto]").fill("0.800");
  assert.equal(
    await page.locator(".new-measure-piece > output").textContent(),
    "0.8000 m² reales",
  );
  await page
    .locator(".job-measure-photo")
    .first()
    .setInputFiles(measureFixture);
  let releasePart;
  const partGate = new Promise((resolve) => {
    releasePart = resolve;
  });
  const holdPart = async (route) => {
    if (route.request().method() === "PUT") await partGate;
    return route.fallback();
  };
  await context.route(stateUrl, holdPart);
  await page.locator("#form [type=submit]").click();
  await page
    .locator("#editor [data-save-status]")
    .filter({ hasText: "Guardando" })
    .waitFor({ state: "visible" });
  releasePart();

  await page.locator("#editor").waitFor({ state: "hidden" });
  await context.unroute(stateUrl, holdPart);
  assert.equal(
    env.DB.db
      .prepare(
        "SELECT COUNT(*) c FROM records WHERE collection='vidres-sosa-demo-v01'",
      )
      .get().c,
    1,
  );
  assert.equal(
    env.DB.db
      .prepare(
        "SELECT COUNT(*) c FROM records WHERE collection='vidres-mediciones-servidor-v1'",
      )
      .get().c,
    1,
  );
  assert.equal(env.DB.db.prepare("SELECT COUNT(*) c FROM files").get().c, 1);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("vidres-sosa-demo-v01")),
    null,
  );
  const measurementId = await page.evaluate(
    () => VSStorage.measurements.get()[0].id,
  );
  await page.evaluate((id) => vidresOpenMeasurement(id), measurementId);
  assert.equal(
    await page.locator("#measure-form [name=ancho]").inputValue(),
    "1.000",
  );

  const widthInput = page.locator("#measure-form [name=ancho]");
  await widthInput.evaluate((input) => {
    input.value = "1.234,56";
    input.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }),
    );
  });
  assert.equal(await widthInput.inputValue(), "1.234,56");
  assert.equal(await widthInput.getAttribute("aria-invalid"), "true");
  await widthInput.fill("85");
  assert.equal(await widthInput.inputValue(), "85");
  await page
    .locator("#measure-form")
    .getByRole("button", { name: "0,85 m", exact: true })
    .click();
  assert.equal(await widthInput.inputValue(), "0,85");
  await widthInput.evaluate((input) => {
    input.value = "001.234";
    input.setSelectionRange(4, 6);
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  });
  assert.deepEqual(
    await widthInput.evaluate((input) => [
      input.value,
      input.selectionStart,
      input.selectionEnd,
    ]),
    ["1,234", 2, 4],
  );
  await page.locator("#measure-form [name=alto]").fill("0.830");
  assert.equal(
    await page.locator("#measure-area").textContent(),
    "1.0242 m² reales",
  );
  await page.locator("#measure-form [type=submit]").click();
  await page.locator("#measure-editor").waitFor({ state: "hidden" });
  assert.deepEqual(
    await page.evaluate(() => {
      const m = VSStorage.measurements.get()[0];
      return [m.ancho, m.alto];
    }),
    [123.4, 83],
  );
  // Guardar y recuperar un croquis sin rellenar ancho ni alto, también en móvil.
  await page.evaluate(() =>
    vidresOpenMeasurement(null, vidresGetJobs()[0].id, true),
  );
  const sketchCanvas = page.locator(".sketch-expanded[open] canvas");
  const sketchBounds = await sketchCanvas.boundingBox();
  await page.mouse.move(sketchBounds.x + 30, sketchBounds.y + 30);
  await page.mouse.down();
  await page.mouse.move(sketchBounds.x + 130, sketchBounds.y + 80, {
    steps: 5,
  });
  await page.mouse.up();

  const sketch = page.locator(".sketch-expanded[open]");
  const sketchViewport = page.viewportSize();
  for (const [width, height] of [
    [320, 570],
    [670, 360],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    const controlBounds = await sketch
      .locator("button:visible")
      .evaluateAll((buttons) =>
        buttons.map((button) => {
          const { left, right, top, bottom, height } =
            button.getBoundingClientRect();
          return (
            left >= 0 &&
            right <= innerWidth &&
            top >= 0 &&
            bottom <= innerHeight &&
            height >= 44
          );
        }),
      );
    assert.ok(controlBounds.every(Boolean), "Controles del bloc en pantalla");
    await page.waitForFunction(() => {
      const canvas = document
        .querySelector(".sketch-expanded[open] canvas")
        .getBoundingClientRect();
      return (
        canvas.height > 100 &&
        canvas.width > 100 &&
        canvas.top >= 0 &&
        canvas.bottom <= innerHeight
      );
    });
  }
  await page.setViewportSize(sketchViewport);
  await page.evaluate(() => (window.probarPregunta = true));
  const sketchState = () =>
    page.evaluate(() =>
      vidresSketch.read(document.querySelector("#measure-sketch")),
    );
  assert.ok(await sketch.locator("[data-sketch-undo]").isEnabled());
  const original = await sketchState();
  await sketch.locator("[data-sketch-grid]").click();
  assert.equal(
    await sketch.locator("[data-sketch-grid]").getAttribute("aria-pressed"),
    "true",
  );
  assert.deepEqual(
    await sketchState(),
    original,
    "La rejilla no cambia el modelo",
  );
  await sketch.locator("[data-sketch-pen]").click();
  await sketch.getByRole("button", { name: "Rojo", exact: true }).click();
  assert.equal(
    await sketch.locator("[data-sketch-pen]").getAttribute("aria-expanded"),
    "false",
  );
  await sketch.locator("[data-sketch-pen]").click();
  await sketch.locator("[data-sketch-width='10']").click();
  const drawStroke = async (x1, y1, x2, y2) => {
    const bounds = await sketchCanvas.boundingBox();
    await page.mouse.move(
      bounds.x + bounds.width * x1,
      bounds.y + bounds.height * y1,
    );
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + bounds.width * x2,
      bounds.y + bounds.height * y2,
      { steps: 8 },
    );
    await page.mouse.up();
  };
  await drawStroke(0.25, 0.35, 0.75, 0.35);
  const lastStroke = (await sketchState()).strokes.at(-1);
  assert.equal(lastStroke.color, "#b42318");
  assert.equal(lastStroke.width, 10);
  assert.equal(lastStroke.points.length, 2, "La línea se endereza");
  await sketch.locator("[data-sketch-undo]").click();
  assert.ok(
    (await sketchState()).strokes.at(-1).points.length > 2,
    "Deshacer recupera los puntos originales",
  );
  await sketch.locator("[data-sketch-redo]").click();
  assert.deepEqual((await sketchState()).strokes.at(-1), lastStroke);
  await sketch.locator("[data-sketch-eraser]").click();
  await sketch.locator("[data-eraser-width='24']").click();
  await drawStroke(0.4, 0.3, 0.41, 0.4);
  assert.equal((await sketchState()).strokes.at(-1).tool, "eraser");
  assert.equal((await sketchState()).strokes.at(-1).width, 24);
  await sketch.locator("[data-sketch-pen]").click();
  await page.keyboard.press("Escape");
  assert.ok(await sketch.isVisible());
  assert.equal(
    await sketch.locator("[data-sketch-pen]").getAttribute("aria-expanded"),
    "false",
  );

  const canvasPoint = async (x, y) => {
    const bounds = await sketchCanvas.boundingBox();
    await page.mouse.click(
      bounds.x + bounds.width * x,
      bounds.y + bounds.height * y,
    );
  };
  const makeDimension = async (x1, y1, x2, y2) => {
    await sketch.locator("[data-sketch-cota]").click();
    await canvasPoint(x1, y1);
    await canvasPoint(x2, y2);
  };
  const keypad = page.locator(".sketch-keypad[open]");
  const cota = keypad.locator(".sketch-keypad-value");
  await makeDimension(0.25, 0.55, 0.75, 0.55);
  await cota.fill("85");
  await keypad.getByRole("button", { name: "0,85 m", exact: true }).click();
  await keypad.locator('[data-keypad-unit="mm"]').click();
  assert.equal(await cota.inputValue(), "850");
  await keypad.locator("[data-kp-accept]").click();
  await keypad.waitFor({ state: "hidden" });
  assert.deepEqual(
    (await sketchState()).dims.map(({ valor, unit }) => [valor, unit]),
    [["850", "mm"]],
  );

  await canvasPoint(0.5, 0.55);
  await sketch.locator("[data-dim-edit]").click();
  assert.equal(await cota.inputValue(), "850");
  assert.equal(
    await keypad
      .locator('[data-keypad-unit="mm"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  await cota.fill("12,");
  await keypad.locator('[data-keypad-unit="cm"]').click();
  assert.equal(await cota.inputValue(), "12,");
  assert.match(
    await keypad.locator("[data-keypad-feedback]").textContent(),
    /Corrige/,
  );
  await cota.fill("12,5");
  await keypad.locator('[data-keypad-unit="m"]').click();
  assert.match(
    await keypad.locator("[data-keypad-feedback]").textContent(),
    /sin perder precisión/,
  );
  await keypad.locator("[data-kp-cancel]").click();
  assert.equal((await sketchState()).dims[0].valor, "850");
  await sketch.locator("[data-dim-edit]").click();
  await keypad.locator('[data-keypad-unit="cm"]').click();
  assert.equal(await cota.inputValue(), "85");
  await keypad.locator("[data-kp-accept]").click();
  assert.equal((await sketchState()).dims[0].unit, "cm");

  await makeDimension(0.2, 0.62, 0.2, 0.82);
  await cota.fill("7");
  await cota.press("Enter");
  await page.locator("#vs-question [data-question-cancel]").click();
  assert.equal(await keypad.isVisible(), true);
  await keypad.locator("[data-kp-cancel]").click();
  assert.equal((await sketchState()).dims.length, 1);
  await makeDimension(0.2, 0.62, 0.2, 0.82);
  await keypad.locator('[data-kp="1"]').click();
  await keypad.locator("[data-kp-accept]").click();
  await sketch.locator("[data-sketch-more]").click();
  await sketch.locator("[data-sketch-use-dims]").click();
  await page.locator("#vs-question [data-question-accept]").click();
  await canvasPoint(0.2, 0.72);
  await sketch.locator("[data-dim-delete]").click();
  await page.locator("#vs-question [data-question-accept]").click();
  await sketch.locator("[data-dim-delete]").waitFor({ state: "hidden" });
  assert.equal((await sketchState()).dims.length, 1);
  await sketch.locator("[data-sketch-more]").click();
  await sketch.locator("[data-sketch-clear]").click();
  await page.locator("#vs-question [data-question-cancel]").click();
  assert.ok((await sketchState()).strokes.length);
  await page.locator(".sketch-expanded[open] [data-sketch-notes]").click();
  await page
    .locator(".sketch-expanded[open] textarea")
    .fill("Croquis sin ancho ni alto escritos");

  await sketch.locator("[data-sketch-notes]").click();
  assert.equal(
    await sketch.locator("[data-sketch-notes]").getAttribute("aria-label"),
    "Notas (con texto)",
  );
  await sketch.locator("[data-sketch-return]").click();
  assert.equal(await widthInput.inputValue(), "0.850");
  assert.equal(
    await page.locator("#measure-form [name=alto]").inputValue(),
    "1.000",
  );
  // Este caso guarda un croquis sin ancho ni alto, aunque incluya cotas.
  await widthInput.fill("");
  await page.locator("#measure-form [name=alto]").fill("");
  await page.locator("#measure-form [type=submit]").click();
  await page.locator("#measure-editor").waitFor({ state: "hidden" });
  const sketchId = await page.evaluate(() => {
    const piece = VSStorage.measurements.get().at(-1);
    if (
      piece.ancho !== null ||
      piece.alto !== null ||
      !piece.croquis.strokes.length
    )
      throw Error("No se guardó el croquis sin medidas");
    const pdf = VSJobSheetPDF.build(vidresGetJobs()[0], {}, {}, [piece]);
    if (pdf.getNumberOfPages() !== 1)
      throw Error("El croquis debe caber en la primera hoja");
    return piece.id;
  });
  await page.evaluate((id) => vidresOpenMeasurement(id), sketchId);
  assert.equal(
    await page.locator("#measure-form [name=ancho]").inputValue(),
    "",
  );
  assert.equal(
    await page.locator("#measure-form [name=alto]").inputValue(),
    "",
  );

  const savedSketch = await sketchState();
  assert.equal(savedSketch.notes, "Croquis sin ancho ni alto escritos");
  assert.deepEqual(
    savedSketch.dims.map(({ valor, unit }) => [valor, unit]),
    [["85", "cm"]],
  );
  await page.evaluate(() => document.querySelector("#measure-editor").close());
  const testJob = await page.evaluate(
    (id) => vidresGetMeasurements().find((m) => m.id === id).trabajo,
    sketchId,
  );
  await page.locator('[data-page="trabajos"]').click();
  await page
    .locator(".job-card [data-id]")
    .filter({ visible: true })
    .first()
    .click();
  assert.equal(
    await page.locator("[data-exp-reference]").textContent(),
    testJob,
  );
  await page.locator('#expediente [data-exp-tab="medidas"]').click();
  await checkActionGeometry(page, ".exp-measure-actions > button", {
    icons: true,
  });
  await page.locator("[data-exp-cut-measures]").click();
  const cutPanel = page.locator(".cut-sheet-panel");
  assert.ok((await cutPanel.locator("figure svg").count()) > 0);
  await cutPanel.locator("[data-pdf]").click();
  await cutPanel
    .getByRole("button", { name: "Guardar en Documentos del expediente" })
    .click();
  await cutPanel.getByText("Guardado en Documentos", { exact: true }).waitFor();
  await cutPanel.locator("[data-back]").click();
  const originalMeasures = await page.evaluate(() =>
    VSStorage.measurements.get(),
  );
  await page.evaluate(async (job) => {
    await VSStorage.measurements.replace([]);
    vidresReloadData();
    window.__quote = {
      id: "P-2026-001",
      job,
      status: "Aceptado",
      date: "2026-12-20",
      client: "Cliente",
      lines: [{ w: 95, h: 100, qty: 2, glass: "Laminado 4+4" }],
    };
    window.__realRead = VSStorage.read;
    VSStorage.read = (key, fallback) =>
      key === "vs-quote-prototype-v1"
        ? [window.__quote]
        : window.__realRead(key, fallback);
  }, testJob);
  await page
    .locator('#expediente [data-exp-tab="resumen"]')
    .dispatchEvent("click");
  await page
    .locator('#expediente [data-exp-tab="medidas"]')
    .dispatchEvent("click");
  const budget = page.locator("#expediente .exp-budget-measures");
  await budget.waitFor();
  assert.match(
    await budget.locator("h3").textContent(),
    /P-2026-001 · Aceptado · Orientativas/,
  );
  await budget.locator("[data-exp-copy-quote-measures]").click();
  await page.locator("#expediente .exp-measure-grid article").waitFor();
  assert.equal(
    await page.evaluate(
      () => VSStorage.measurements.get().filter((m) => m.ancho === 95).length,
    ),
    1,
  );
  assert.match(
    await page
      .locator("#expediente .exp-measure-diff-banner.is-match")
      .textContent(),
    /coinciden/,
  );
  await page.evaluate(() => (window.__quote.lines[0].qty = 3));
  await page
    .locator('#expediente [data-exp-tab="resumen"]')
    .dispatchEvent("click");
  await page
    .locator('#expediente [data-exp-tab="medidas"]')
    .dispatchEvent("click");
  assert.match(
    await page.locator("#expediente .exp-measure-diff-banner").textContent(),
    /difieren/,
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(
      await page
        .locator("#expediente")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "Bloque de presupuesto a " + width,
    );
  }
  await page.locator("#expediente [data-exp-cut-measures]").click();
  const sourcePanel = page.locator(".cut-sheet-panel");
  assert.equal(await sourcePanel.locator(".cut-source-btn").count(), 2);
  assert.equal(
    await sourcePanel
      .locator('[data-source-btn="measurements"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  await sourcePanel.locator('[data-source-btn="quote"]').click();
  assert.match(
    await sourcePanel.locator(".cut-source-banner").textContent(),
    /Orientativas/,
  );
  await sourcePanel.locator("[data-back]").click();
  await page.evaluate(async (list) => {
    VSStorage.read = window.__realRead;
    await VSStorage.measurements.replace(list);
    vidresReloadData();
  }, originalMeasures);
  await page
    .locator('#expediente [data-exp-tab="resumen"]')
    .dispatchEvent("click");
  await page
    .locator('#expediente [data-exp-tab="medidas"]')
    .dispatchEvent("click");
  const shown = page.locator("#expediente .exp-measure-grid");
  const thumb = shown.locator(".exp-measure-thumbnail");
  assert.equal(await thumb.getAttribute("data-exp-open-sketch"), sketchId);
  assert.equal(await shown.locator("article").count(), 2);
  assert.deepEqual(
    (await page.locator(".exp-measure-stats dd").allTextContents()).slice(0, 3),
    ["2", "1.0242", "1"],
  );
  await thumb.click();
  await sketch.waitFor();
  assert.equal(
    await page.locator("#measure-form [name=id]").inputValue(),
    sketchId,
  );
  assert.deepEqual(await sketchState(), savedSketch);
  assert.equal(
    await sketch.locator("[data-sketch-grid]").getAttribute("aria-pressed"),
    "false",
  );
  await sketch.locator("[data-sketch-notes]").click();
  await sketch.locator("textarea").fill("Nota que debe descartarse");
  await sketch.locator("[data-sketch-cancel]").click();
  await page.locator("#vs-question [data-question-accept]").click();
  await sketch.waitFor({ state: "hidden" });
  assert.deepEqual(await sketchState(), savedSketch);
  await page.evaluate(() => document.querySelector("#measure-editor").close());
  await page.evaluate(async (id) => {
    await VSStorage.measurements.replace(
      VSStorage.measurements.get().filter((m) => m.id !== id),
    );
    vidresReloadData();
  }, sketchId);
  await page.evaluate(() => (window.probarPregunta = false));
  console.log(
    "PASS parte, medición y foto en servidor, sin copia local de negocio",
  );
  await page.locator('[data-page="trabajos"]').click();
  await page.locator(".job-card [data-id]").first().click();
  const expTabs = page.locator(".exp-tabs");
  const expPanel = page.locator("#exp-body");
  const expDialog = page.locator("#expediente");
  const expClose = expDialog.getByRole("button", { name: "Cerrar expediente" });
  assert.equal(
    await expClose.locator('svg[aria-hidden="true"] use').getAttribute("href"),
    "#icono-cerrar",
  );
  assert.equal(
    await expClose.evaluate((button) => button === document.activeElement),
    true,
  );
  const deleteJob = expDialog.getByRole("button", {
    name: "Eliminar trabajo",
    exact: true,
  });
  assert.equal(
    await deleteJob.locator("svg use").getAttribute("href"),
    "#icono-papelera",
  );
  for (const width of [320, 360, 375, 390, 700, 860, 861, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    const mobile = width <= 860;
    await page.waitForFunction((mobile) => {
      const panel = document.querySelector("#exp-body");
      return (
        mobile ? panel.nextElementSibling : panel.previousElementSibling
      )?.matches(".exp-tabs");
    }, mobile);
    assert.equal(
      await expDialog.locator("[data-exp-active]").isVisible(),
      mobile,
    );
    assert.equal(
      await expDialog.locator("[data-exp-active]").textContent(),
      "Resumen",
    );
    if (mobile) {
      await expTabs.locator('[aria-selected="true"]').press("End");
      const lastTab = expTabs.locator('[aria-selected="true"]');
      assert.equal(await lastTab.getAttribute("data-exp-tab"), "historial");
      assert.ok(
        await lastTab.evaluate((el) => {
          const r = el.getBoundingClientRect(),
            parent = el.parentElement.getBoundingClientRect();
          return (
            r.width >= 44 &&
            r.height >= 44 &&
            r.right <= parent.right + 1 &&
            r.left >= parent.left - 1
          );
        }),
      );
      await lastTab.press("Home");
    }
    const layout = await expDialog.evaluate((modal) => {
      const rect = (selector) =>
        modal.querySelector(selector).getBoundingClientRect();
      const columns = (selector) =>
        getComputedStyle(
          modal.querySelector(selector),
        ).gridTemplateColumns.split(" ").length;
      const frame = modal.getBoundingClientRect();
      return {
        tabsAbove: rect(".exp-tabs").bottom <= rect(".exp-body").top,
        tabsBelow: rect(".exp-tabs").top >= rect(".exp-body").bottom,
        headerFits: [...modal.querySelectorAll(".exp-header button")].every(
          (button) => {
            const bounds = button.getBoundingClientRect();
            const label = button.querySelector(":scope > span");
            const text = document.createRange();
            if (label) text.selectNodeContents(label);
            return (
              bounds.left >= frame.left &&
              bounds.right <= frame.right &&
              bounds.height >= 44 &&
              (!label || text.getClientRects().length <= 2)
            );
          },
        ),
        details: columns(".exp-details"),
        summary: columns(".exp-two"),
      };
    });
    assert.equal(
      mobile ? layout.tabsBelow : layout.tabsAbove,
      true,
      `Pestañas a ${width} px`,
    );
    assert.ok(
      await deleteJob.evaluate((b) => {
        const r = b.getBoundingClientRect();
        return (
          r.width === 44 &&
          r.height === 44 &&
          getComputedStyle(b).color === "rgb(198, 40, 40)"
        );
      }),
      "Papelera a " + width,
    );
    assert.equal(layout.headerFits, true, `Acciones a ${width} px`);
    const header = await expDialog.evaluate((modal) => {
      const box = (s) => modal.querySelector(s).getBoundingClientRect();
      const actions = [
        ...modal.querySelectorAll(".exp-header-actions > button"),
      ];
      return {
        removed: !modal.querySelector(
          "#exp-responsabilidad, [data-exp-cut-sheet], .exp-action-divider",
        ),
        labels: actions.map((b) => b.textContent.trim()),
        sameRow:
          new Set(actions.map((b) => Math.round(b.getBoundingClientRect().top)))
            .size === 1,
        closeTopRight:
          box("[data-exp-close]").top < box(".exp-header-actions").top &&
          box("[data-exp-close]").right > box(".exp-header").right - 30,
        overflow: modal.scrollWidth > modal.clientWidth + 1,
      };
    });
    assert.deepEqual(
      header.labels,
      ["Editar trabajo", "Imprimir parte", ""],
      "Cabecera a " + width,
    );
    assert.ok(
      header.removed &&
        header.sameRow &&
        header.closeTopRight &&
        !header.overflow,
      "Cabecera limpia a " + width + " " + JSON.stringify(header),
    );
    assert.equal(layout.details, mobile ? 2 : 4);
    assert.equal(layout.summary, mobile ? 1 : 2);
  }
  await page.setViewportSize({ width: 320, height: 600 });
  await page.evaluate(() => (window.probarPregunta = true));
  const jobId = await expDialog.locator("[data-exp-reference]").textContent();
  await deleteJob.click();
  const question = page.locator("#vs-question");
  await question.locator("[data-question-accept]").click();
  await question.getByText(/eliminación definitiva/).waitFor();
  await question.locator("[data-question-cancel]").click();
  await question.waitFor({ state: "hidden" });
  assert.ok(await expDialog.isVisible());
  assert.ok(
    await page.evaluate(
      (id) => vidresGetJobs().some((j) => j.id === id),
      jobId,
    ),
  );
  await page.evaluate(() => (window.probarPregunta = false));
  const summaryData = await page.evaluate(() => {
    const id = document.querySelector("[data-exp-reference]").textContent;
    const job = vidresGetJobs().find((item) => item.id === id);
    return {
      address: [job.direccion, job.poblacion].filter(Boolean).join(", "),
      notes: job.notas || "Sin notas",
      quotes: vidresQuotesForJob(id).length,
      measures: vidresGetMeasurements().filter(
        (measure) => measure.trabajo === id,
      ).length,
      activity: job.historial?.length || 0,
    };
  });
  const map = expPanel.getByRole("link", { name: "Abrir en mapas" });
  assert.equal(await map.count(), summaryData.address ? 1 : 0);
  if (summaryData.address) {
    assert.equal(
      new URL(await map.getAttribute("href")).searchParams.get("query"),
      summaryData.address,
    );
  }
  assert.equal(
    await expPanel.locator(".exp-col-stack").last().locator("p").textContent(),
    summaryData.notes,
  );
  assert.equal(
    await expPanel.locator(".exp-summary-quotes").count(),
    summaryData.quotes ? 1 : 0,
  );
  assert.deepEqual(
    await expPanel.locator(".exp-activity dd").allTextContents(),
    [String(summaryData.measures), String(summaryData.activity)],
  );
  console.log(
    "PASS diseño del expediente a 320/360/375/390/700/860/861/1440 px, acciones, mapas y resumen",
  );
  await page.setViewportSize({ width: 320, height: 600 });
  const bottomBar = await expTabs.boundingBox();
  assert.equal(Math.round(bottomBar.y + bottomBar.height), 600);
  assert.equal(await expTabs.getByRole("tab").count(), 7);
  assert.equal(await expTabs.locator("button svg").count(), 7);
  const tabBounds = await expTabs.getByRole("tab").evaluateAll((buttons) =>
    buttons.map((button) => {
      const { top, width, height } = button.getBoundingClientRect();
      return { top, width, height };
    }),
  );
  assert.equal(new Set(tabBounds.map(({ top }) => top)).size, 1);
  assert.ok(
    tabBounds.every(({ width, height }) => width >= 44 && height >= 44),
  );
  assert.equal(
    await expTabs.evaluate((nav) => nav.scrollWidth === nav.clientWidth),
    true,
    "Las siete secciones caben en la barra a 320 px",
  );
  await expPanel.evaluate((panel) => (panel.scrollTop = panel.scrollHeight));
  assert.ok(await expPanel.evaluate((panel) => panel.scrollTop > 0));
  assert.deepEqual(await expTabs.boundingBox(), bottomBar);
  const measurementsTab = expTabs.getByRole("tab", { name: "Mediciones" });
  await measurementsTab.click();
  assert.equal(await measurementsTab.getAttribute("aria-selected"), "true");
  assert.equal(await expPanel.evaluate((panel) => panel.scrollTop), 0);
  await page.keyboard.press("ArrowRight");
  const photosTab = expTabs.getByRole("tab", { name: "Fotos" });
  assert.equal(await photosTab.getAttribute("aria-selected"), "true");
  await page.keyboard.press("Home");
  assert.equal(
    await expTabs
      .getByRole("tab", { name: "Resumen" })
      .getAttribute("aria-selected"),
    "true",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const tabsBeforeSheet = await page.locator(".exp-tabs").boundingBox();
  await page.locator("[data-exp-sheet]").click();
  assert.deepEqual(
    await page.locator(".exp-tabs").boundingBox(),
    tabsBeforeSheet,
    "La hoja de visita no desplaza los menús del expediente",
  );
  const vectorMode = page.getByRole("radio", {
    name: /Dibujo vectorizado/,
  });
  await vectorMode.waitFor();
  assert.equal(await vectorMode.isChecked(), true);
  await page.getByRole("radio", { name: /Foto adjunta/ }).check();
  await page.locator("#exp-sheet-options img").waitFor();
  await page.getByRole("button", { name: "Generar PDF", exact: true }).click();
  const sheet = page.locator("#exp-sheet-result");
  await sheet
    .getByText(
      "Tu hoja de visita está lista para compartir como archivo adjunto.",
    )
    .waitFor();
  const shareSheet = sheet.getByRole("button", { name: "Compartir PDF" });
  assert.equal(await sheet.locator("a").count(), 0);
  await page.evaluate(() => {
    navigator.canShare = ({ files }) => files[0] instanceof File;
    navigator.share = async (payload) => {
      const [file] = payload.files;
      window.sharedSheet = {
        keys: Object.keys(payload),
        name: file.name,
        type: file.type,
        header: await file.slice(0, 5).text(),
      };
    };
  });
  await shareSheet.click();
  await page.waitForFunction(() => window.sharedSheet);
  const sharedSheet = await page.evaluate(() => window.sharedSheet);
  assert.deepEqual(sharedSheet.keys, ["files"]);
  assert.match(sharedSheet.name, /^visita-.*\.pdf$/);
  assert.equal(sharedSheet.type, "application/pdf");
  assert.equal(sharedSheet.header, "%PDF-");
  await page.evaluate(() => {
    navigator.canShare = () => false;
  });
  const downloadReady = page.waitForEvent("download");
  await shareSheet.click();
  const sheetDownload = await downloadReady;
  assert.equal(sheetDownload.suggestedFilename(), sharedSheet.name);
  await page.evaluate(() => {
    delete navigator.canShare;
    delete navigator.share;
  });
  const pdfBytes = await fs.readFile(await sheetDownload.path());
  assert.equal(pdfBytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdfBytes.length > 1000);
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(
      await page.locator("[data-exp-sheet]").evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      }),
      true,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: path.join(root, "test-results", "hoja-visita-mobile.png"),
  });
  await page.getByRole("button", { name: "Cerrar parte", exact: true }).click();
  await page.locator("#exp-sheet-dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#expediente").isVisible(), true);
  assert.equal(await sheet.isVisible(), false);
  await page.locator("[data-exp-sheet]").click();
  await page.keyboard.press("Escape");
  await page.locator("#exp-sheet-dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator("#expediente").isVisible(), true);
  console.log(
    "PASS hoja de visita PDF sin desplazar menús, cierre y Escape a 390/768/1440 px",
  );
  await require("./check-job-sheet-browser.cjs")(page);
  await expTabs.getByRole("tab", { name: "Documentos" }).click();
  await page.locator("[data-exp-new-letter]").click();
  const responsibility = page.getByRole("dialog", {
    name: "Carta de responsabilidad",
    exact: true,
  });
  await responsibility.waitFor();
  await responsibility.getByRole("button", { name: "Cancelar" }).click();
  await page.waitForFunction(() =>
    document.activeElement.matches("[data-exp-new-letter]"),
  );
  await page.locator("[data-exp-new-letter]").click();
  const letterDownload = page.waitForEvent("download");
  await page.locator("[data-save-letter]").click();
  const letter = await letterDownload;
  assert.match(letter.suggestedFilename(), /^Carta-responsabilidad-.*\.pdf$/);
  const letterBytes = await fs.readFile(await letter.path());
  assert.equal(letterBytes.subarray(0, 5).toString(), "%PDF-");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => false,
    });
  });
  const sharedLetter = page.waitForEvent("download");
  await page
    .locator("#exp-doc-list .exp-doc-item")
    .filter({ hasText: letter.suggestedFilename() })
    .getByRole("button", { name: "Compartir PDF" })
    .click();
  const fallbackLetter = await sharedLetter;
  assert.equal(fallbackLetter.suggestedFilename(), letter.suggestedFilename());
  assert.deepEqual(await fs.readFile(await fallbackLetter.path()), letterBytes);
  await page.evaluate(() => delete navigator.canShare);
  await expTabs.getByRole("tab", { name: "Resumen" }).click();
  console.log(
    "PASS carta de responsabilidad: PDF guardado y descargable para adjuntar",
  );
  assert.equal(await page.locator("#exp-status").isVisible(), false);
  await page.getByRole("button", { name: /Estado ▾/ }).click();
  await page.locator("#exp-status").selectOption("Finalizado");
  await page.locator("[data-exp-status-save]").click();
  await page.getByText("Estado guardado.", { exact: true }).waitFor();
  assert.equal(await sheet.isVisible(), false);
  const closedJob = await page.evaluate(() => vidresGetJobs()[0]);
  assert.equal(closedJob.estado, "Finalizado");
  assert.ok(closedJob.archivadoEn);
  assert.equal(
    await expPanel.locator(".exp-status-pill.archivado").textContent(),
    "Archivado",
  );
  assert.equal(
    await expPanel
      .getByRole("heading", { name: "Cierre administrativo" })
      .isVisible(),
    true,
  );
  assert.ok(closedJob.finalizadoEn);
  assert.equal(closedJob.historial.at(-1).a, "Finalizado");
  await page.locator("[data-exp-status-save]").click();
  assert.equal(
    await page.evaluate(() => vidresGetJobs()[0].historial.length),
    closedJob.historial.length,
  );
  await page.locator("#exp-status").selectOption("Pendiente");
  await page.locator("[data-exp-status-save]").click();
  await page.getByText("Estado guardado.", { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => vidresGetJobs()[0].finalizadoEn),
    null,
  );
  await checkMobileFields(page);
  await page.locator("[data-exp-close]").click();
  console.log("PASS cambio directo de estado, historial y reapertura");
  await page.locator('[data-page="trabajos"]').click();
  await page.locator("#search").fill(closedJob.id);
  const listStatus = page.getByRole("combobox", {
    name: "Cambiar estado de " + closedJob.id,
  });
  await listStatus.selectOption({ label: "Pendiente de facturar" });
  await page.getByText(/Estado actualizado a Pendiente de facturar/).waitFor();
  assert.equal(await listStatus.count(), 0);
  await page.locator(".advanced-work-filters summary").click();
  await page.locator("#job-scope").selectOption("cobros");
  assert.equal(await listStatus.inputValue(), "Instalado pendiente de cobro");
  assert.equal(await page.locator("#search").inputValue(), closedJob.id);
  assert.equal(await page.locator("#expediente").isVisible(), false);
  assert.equal(
    await page.evaluate(() => vidresGetJobs()[0].historial.at(-1).a),
    "Instalado pendiente de cobro",
  );
  await listStatus.selectOption("Finalizado");
  await page.getByText(/Estado actualizado a Finalizado/).waitFor();
  assert.equal(await listStatus.count(), 0);
  await page.locator("#job-scope").selectOption("archivo");
  assert.equal(await listStatus.inputValue(), "Finalizado");
  await listStatus.selectOption("Pendiente");
  await page.getByText(/Estado actualizado a Pendiente/).waitFor();
  await page.locator("#job-scope").selectOption("activos");
  assert.equal(await listStatus.inputValue(), "Pendiente");
  console.log("PASS selector de estado en el listado, historial y filtros");
  await require("./check-quote-measures-browser.cjs")(page, context, root);
  await require("./check-surcharges-browser.cjs")(page);
  for (const focus of ["undated", "today", "late", ""]) {
    await page.locator('[data-page="trabajos"]').click();
    await page.locator("#search").fill("búsqueda-que-no-coincide");
    await page.locator('[data-page="inicio"]').click();
    await page.locator('[data-job-focus="' + focus + '"]').click();
    assert.equal(await page.locator("#search").inputValue(), "");
    assert.equal(
      await page.locator(".job-card").count(),
      focus === "undated" || !focus ? 1 : 0,
    );
    if (focus)
      assert.equal(await page.locator("[data-clear-focus]").count(), 1);
  }
  await page.locator('[data-page="inicio"]').click();
  await page.locator('[data-go="criticos"]').click();
  await page.locator("#title").filter({ hasText: "Críticos" }).waitFor();
  console.log(
    "PASS accesos de Inicio sin búsquedas anteriores y filtros correctos",
  );
  await page.locator('[data-page="inicio"]').click();
  const priority = page.locator(".simple-stats > button").nth(0);
  assert.match(await priority.textContent(), /Trabajos activos/);
  await page.locator("[data-home-alerts]").click();
  await page
    .getByRole("heading", { name: "Avisos de material y montaje" })
    .waitFor();
  await page.locator('#operations-dialog [data-op="close"]').click();
  await page.locator("[data-home-unanswered]").click();
  const clearAwaitingReply = page.getByRole("button", {
    name: "Quitar filtro de presupuestos sin respuesta",
  });
  await clearAwaitingReply.waitFor();
  assert.equal(
    await page.locator('.quote-saved-panel input[type="checkbox"]').count(),
    0,
  );
  const savedQuotes = page.locator("[data-saved-quote]");
  assert.equal(
    await savedQuotes.filter({ visible: true }).count(),
    await page.evaluate(() => vidresQuotesAwaitingReply()),
  );
  await clearAwaitingReply.click();
  assert.equal(await clearAwaitingReply.count(), 0);
  assert.equal(
    await savedQuotes.filter({ visible: true }).count(),
    await savedQuotes.count(),
  );

  const invoiceStatus = "Instalado pendiente de cobro";
  await page.evaluate(async () => {
    const key = VSStorage.keys.trabajos;
    window.invoiceFixtureJobs = VSStorage.read(key, []);
    const job = {
      cliente: "Prueba de facturación",
      descripcion: "Expediente de prueba",
      estado: "Pendiente",
    };
    await VSStorage.write(key, [
      ...window.invoiceFixtureJobs,
      { ...job, id: "invoice-quick" },
      { ...job, id: "invoice-form" },
      {
        ...job,
        id: "invoice-archived",
        estado: "Instalado pendiente de cobro",
        archivadoEn: "2026-12-01",
      },
      {
        ...job,
        id: "invoice-paid",
        estado: "Instalado pendiente de cobro",
        facturado: true,
      },
    ]);
    vidresReloadData();
  });
  const goInvoiceHome = () => page.locator('#nav [data-page="inicio"]').click();
  await goInvoiceHome();
  const tile = page.locator("[data-payment-focus].payment-stat");
  await tile.waitFor();
  const initialInvoices = Number(await tile.locator("b").textContent());
  const waitInvoices = (increment) =>
    tile
      .getByText(String(initialInvoices + increment), { exact: true })
      .waitFor();
  assert.equal(
    await tile.locator("small").textContent(),
    "Pendiente de facturar",
  );
  await page.locator('[data-job-focus=""]').click();
  await page
    .locator('[data-job-status="invoice-quick"]')
    .selectOption(invoiceStatus);
  await page.getByText(/Estado actualizado a Pendiente de facturar/).waitFor();
  await goInvoiceHome();
  await waitInvoices(1);
  await page.evaluate(() => vidresOpenJobEditor("invoice-form"));
  await page.locator("#form [name=estado]").selectOption(invoiceStatus);
  await page.locator("#form button[type=submit]").click();
  await page.locator("#editor").waitFor({ state: "hidden" });
  await goInvoiceHome();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await waitInvoices(2);
    assert.equal(
      await tile.evaluate(
        (el) => el.offsetWidth > 0 && el.scrollWidth <= el.clientWidth,
      ),
      true,
    );
    await tile.click();
    await page
      .getByRole("heading", { name: "Pendiente de facturar", exact: true })
      .waitFor();
    assert.equal(await page.locator(".job-card").count(), initialInvoices + 2);
    assert.deepEqual(
      await page
        .locator('[data-job-status^="invoice-"]')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.dataset.jobStatus).sort(),
        ),
      ["invoice-form", "invoice-quick"],
    );
    await goInvoiceHome();
  }
  await tile.click();
  await page
    .locator('.job-card button[data-id="invoice-quick"]')
    .first()
    .click();
  await page.getByRole("checkbox", { name: "Facturado" }).check();
  await page
    .locator("[data-exp-invoice-status]")
    .getByText("Facturación actualizada.")
    .waitFor();
  await page.locator("[data-exp-close]").click();
  await goInvoiceHome();
  await waitInvoices(1);

  await page.evaluate(async () => {
    const state = await VSAuth.json("/api/state");
    state.values[VSStorage.keys.trabajos].find(
      (job) => job.id === "invoice-quick",
    ).facturado = false;
    await VSAuth.json("/api/state", "PUT", state);
    vidresOpenJobEditor("invoice-form");
  });
  const invoiceDraft = page.locator("#form [name=descripcion]");
  await invoiceDraft.fill("Borrador sin guardar");
  const stateChecks = requests.filter(
    (request) => request === "/api/state",
  ).length;
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "refresh-after-notification" },
      }),
    );
  });
  assert.equal(await invoiceDraft.inputValue(), "Borrador sin guardar");
  assert.equal(
    requests.filter((request) => request === "/api/state").length,
    stateChecks,
  );
  assert.equal(await page.locator("#editor").isVisible(), true);
  await page.evaluate(() => document.querySelector("#editor").close());
  await waitInvoices(2);
  await page.evaluate(async () => {
    await VSStorage.write(VSStorage.keys.trabajos, window.invoiceFixtureJobs);
    delete window.invoiceFixtureJobs;
    vidresReloadData();
  });
  console.log(
    "PASS pendiente de facturar, lista y formulario, actualización al volver y borrador conservado",
  );

  await fs.mkdir(path.join(root, "test-results"), { recursive: true });
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('[data-page="inicio"]').click();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    if (width === 390 || width === 1440)
      await page.screenshot({
        path: path.join(root, "test-results", `inicio-${width}.png`),
      });
  }
  await page.evaluate(() => document.fonts.ready);
  assert.equal(
    await page.evaluate(() =>
      [...document.fonts].some(
        (font) => font.family === "Inter" && font.status === "loaded",
      ),
    ),
    true,
  );
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [section, controls] of [
      ["inicio", ".home-switch button"],
      ["trabajos", "#search, [data-jobs-clear]"],
      ["presupuestos", ".quote-toolbar button, #quote-search"],
      ["clientes", "#client-add"],
      ["ajustes", ".settings-home button"],
      ["mediciones", "#measure-add"],
    ]) {
      await page.evaluate((section) => vidresNavigate(section), section);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        `Desbordamiento en ${section} a ${width} px`,
      );
      const heights = await page
        .locator(controls)
        .evaluateAll((controls) =>
          controls
            .filter((control) => control.getClientRects().length > 0)
            .map((control) => control.getBoundingClientRect().height),
        );
      assert.ok(
        heights.every((height) => height >= 44),
        `Controles de ${section} menores de 44 px a ${width} px: ${heights.join(", ")}`,
      );
    }
  }
  await page.emulateMedia({ colorScheme: "dark" });
  assert.equal(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).colorScheme,
    ),
    "light",
  );
  await page.emulateMedia({ colorScheme: null });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const section of [
      "trabajos",
      "presupuestos",
      "clientes",
      "ajustes",
      "mediciones",
      "inicio",
    ]) {
      await page.evaluate((section) => vidresNavigate(section), section);
      assert.equal(
        await page.locator("#quick-note-add").isVisible(),
        section === "inicio",
      );
      assert.equal(
        await page.getByRole("button", { name: "Crear", exact: true }).count(),
        0,
      );
    }
    await page.locator('[data-page="trabajos"]').click();
    const add = page.getByRole("button", { name: "Nuevo parte", exact: true });
    assert.equal(await add.locator("svg").isVisible(), true);
    assert.ok((await add.boundingBox()).height >= 44);
    await add.click();
    await page.locator("#editor[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#editor[open]").waitFor({ state: "hidden" });
  }
  console.log("PASS acceso directo a Nuevo parte y Nueva nota solo en Inicio");

  await page.locator("[data-page=ajustes]").click();
  await page.locator(".settings-home").waitFor();
  assert.equal(await page.locator(".user-list").count(), 0);
  assert.equal(await page.locator("#cfg-unit").count(), 0);
  assert.equal(requests.includes("/admin/users"), false);
  await checkManualNotice(page, context, true);
  await page.locator('[data-tool-go="usuarios"]').click();
  assert.equal(await page.locator("[data-section-customize]").count(), 0);
  await page
    .getByRole("heading", {
      name: "Gestión de usuarios",
      level: 2,
      exact: true,
    })
    .waitFor();
  await page.getByText("Tipos de usuario", { exact: true }).click();
  assert.equal(
    await page
      .getByText(
        "Empleado: gestiona el trabajo diario, sin acceso a la administración de usuarios.",
        { exact: true },
      )
      .isVisible(),
    true,
  );
  await page
    .locator(".users-panel form [name=nombre]")
    .fill("Operario <img src=x onerror=alert(1)>");
  await page.locator(".users-panel form [name=usuario]").fill("operario");
  await page
    .locator(".users-panel form [name=password]")
    .fill("employee-fixture");
  await page.locator(".users-panel form [type=submit]").click();
  await page
    .getByText("operario · empleado · Activo", { exact: true })
    .waitFor();
  assert.equal(await page.locator(".users-panel img").count(), 0);
  console.log("PASS gestión de usuarios y texto escapado");
  await page
    .getByRole("button", { name: "← Volver a Ajustes", exact: true })
    .click();
  await page.locator('[data-tool-go="ajustes-general"]').click();
  await page.locator("#cfg-unit").waitFor();
  assert.equal(await page.locator("#cfg-csv").count(), 0);
  await page.locator("#cfg-vat").fill("10");
  await page.locator("#cfg-save").click();
  await page
    .getByText("Configuración guardada en el servidor.", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "← Volver a Ajustes", exact: true })
    .click();
  await page.locator('[data-tool-go="ajustes-tarifas"]').click();
  await page.locator("#cfg-csv").setInputFiles({
    name: "tarifas.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("nombre,precio_m2,precio_ml\nFloat,100,10\n"),
  });
  await page
    .getByText("1 artículos importados o actualizados.", { exact: true })
    .waitFor();
  await page.locator("[data-tariff-delete]").click();
  await page.getByText("No hay tarifas.", { exact: true }).waitFor();
  await page
    .getByRole("button", { name: "← Volver a Ajustes", exact: true })
    .click();
  assert.equal(
    await page.locator('[data-tool-go="ajustes-plantillas"]').count(),
    0,
  );
  await page.evaluate(() => window.vidresNavigate("ajustes-plantillas"));
  assert.equal(await page.locator(".settings-home").isVisible(), true);
  assert.equal(await page.locator("#plantilla-new").count(), 0);
  await page.locator('[data-tool-go="calendario"]').click();
  assert.equal(await page.locator(".cal-panel").isVisible(), true);
  assert.equal(
    await page
      .locator('#nav [data-page="inicio"]')
      .getAttribute("aria-current"),
    "page",
  );
  await page.locator('[data-month="1"]').click();
  await page.locator('[data-month="0"]').click();
  await page.locator('[data-page="ajustes"]').click();
  await page.locator('[data-tool-go="ajustes-copias"]').click();
  assert.equal(await page.locator("#backup-export").isVisible(), true);
  assert.equal(await page.locator("#backup-import").count(), 1);
  assert.equal(await page.locator("#backup-export-full").isVisible(), true);
  const backupReady = page.waitForEvent("download");
  await page.locator("#backup-export").click();
  const backupDownload = await backupReady;
  assert.match(
    backupDownload.suggestedFilename(),
    /^vidres-sosa-datos-.*\.json$/,
  );
  const backup = JSON.parse(
    await fs.readFile(await backupDownload.path(), "utf8"),
  );
  assert.equal(backup.format, "vidres-sosa-backup");
  assert.ok(Array.isArray(backup.trabajos));
  await page
    .getByRole("button", { name: "← Volver a Ajustes", exact: true })
    .click();
  await page.locator('[data-tool-go="ajustes-ia"]').click();
  assert.equal(await page.locator(".ai-usage").isVisible(), true);
  await page
    .getByRole("button", { name: "← Volver a Ajustes", exact: true })
    .click();
  assert.equal(await page.locator(".ai-usage").isVisible(), false);
  await page.locator("[data-tool-go=herramientas]").click();
  await page.locator("[data-tool-go=usuarios]").click();
  await page.locator(".users-panel").waitFor();
  await page
    .getByRole("button", { name: "← Volver a Herramientas", exact: true })
    .click();
  assert.equal(
    await page
      .locator(".header-actions [data-page=ajustes]")
      .getAttribute("aria-current"),
    "page",
  );
  assert.equal(await page.locator("#title").textContent(), "Herramientas");
  await page.locator('[data-tool-go="consultor"]').click();
  await page
    .getByRole("button", { name: "Tarifa · Todas las tarifas" })
    .click();
  const tariffPicker = page.locator(".select-search-dialog");
  const tariffSearch = tariffPicker.getByRole("searchbox");
  assert.equal(await tariffPicker.locator("li").count(), 30);
  await tariffPicker.getByRole("button", { name: "Siguiente" }).click();
  assert.match(await tariffPicker.getByRole("status").textContent(), /^31–/);
  await tariffSearch.fill("sin coincidencia para esta prueba");
  assert.equal(await tariffPicker.locator("li").count(), 0);
  await tariffSearch.fill("laminado 5+5");
  assert.ok(
    await tariffPicker.getByRole("button", { name: /Laminado 55\.1/ }).count(),
  );
  await tariffSearch.press("Escape");
  assert.equal(await page.locator("#consult-filter").inputValue(), "all");
  await page.locator("#consult-search").fill("laminado 44");
  const regularPrices = await page.locator("#consult-results").textContent();
  assert.match(regularPrices, /Laminado 44\.1 · MF/);
  assert.doesNotMatch(regularPrices, /· Sustituciones/);
  await page
    .getByRole("button", { name: "← Volver a Herramientas", exact: true })
    .click();
  await page.locator('[data-tool-go="clientes"]').click();
  assert.equal(await page.locator("#title").textContent(), "Clientes");
  assert.equal(
    await page
      .locator('#nav [data-page="clientes"]')
      .getAttribute("aria-current"),
    "page",
  );
  await page.locator('.header-actions [data-page="ajustes"]').click();
  assert.equal(await page.locator(".settings-home").isVisible(), true);
  console.log(
    "PASS ajustes: herramientas integradas, calendario en Inicio y clientes en menú, plantillas ocultas, usuarios, configuración, tarifas, copias e IA",
  );
  await page.locator("[data-page=ajustes]").click();
  await page.locator('[data-tool-go="ajustes-cuenta"]').click();
  await page.locator("#session-panel").waitFor();
  // A new page shares only the browser's persisted token, not the in-memory app state.
  const p2 = await context.newPage();
  p2.on("pageerror", (e) => errors.push(e.message));
  const startupGate = () => {
    let release, arrive;
    return {
      pending: new Promise((resolve) => (release = resolve)),
      reached: new Promise((resolve) => (arrive = resolve)),
      release: () => release(),
      arrive: () => arrive(),
    };
  };
  const startupGates = new Map(
    ["/auth/me", "/api/state", "/api/files"].map((p) => [p, startupGate()]),
  );
  const lastModule = startupGate();
  await p2.route(
    "https://vidres-sosa-ia.pausosagomez.workers.dev/**",
    async (route) => {
      const hold = startupGates.get(new URL(route.request().url()).pathname);
      if (hold) {
        hold.arrive();
        await hold.pending;
      }
      await route.fallback();
    },
  );
  await p2.route("**/expediente.js*", async (route) => {
    lastModule.arrive();
    await lastModule.pending;
    await route.fallback();
  });
  await p2.goto("https://paanser.github.io/vidres-sosa-gestion/", {
    waitUntil: "domcontentloaded",
  });
  const checkLoading = async () => {
    assert.equal(await p2.locator("#startup-screen").isVisible(), true);
    assert.equal(await p2.locator("#auth-screen").isVisible(), false);
    assert.equal(await p2.locator(".layout").isVisible(), false);
  };
  await startupGates.get("/auth/me").reached;
  await lastModule.reached;
  await checkLoading();
  assert.equal(await p2.evaluate(() => typeof VSStorage), "undefined");
  startupGates.get("/auth/me").release();
  // Both requests must start before either response is released.
  await Promise.all(
    ["/api/state", "/api/files"].map((p) => startupGates.get(p).reached),
  );
  await checkLoading();
  startupGates.get("/api/state").release();
  await checkLoading();
  startupGates.get("/api/files").release();
  await p2
    .locator("#title")
    .filter({ hasText: "Inicio" })
    .waitFor({ state: "attached" });
  await checkLoading();
  lastModule.release();
  await p2.locator(".layout").waitFor({ state: "visible" });
  assert.equal(await p2.locator("#startup-screen").isVisible(), false);
  assert.equal(await p2.locator("#auth-screen").isVisible(), false);
  assert.equal(await p2.locator("#nav button[disabled]").count(), 0);
  assert.ok(await p2.locator("#content").innerHTML());
  for (const selector of ["#save-status", "[data-save-status]"]) {
    const status = p2.locator(selector);
    assert.equal(await status.getAttribute("data-state"), "idle");
    assert.equal(await status.textContent(), "");
    assert.equal(
      await status.evaluate((element) => getComputedStyle(element).display),
      "none",
    );
  }
  await p2.close();
  console.log(
    "PASS sesión persistente: sin flash de login ni pantalla vacía, descargas anticipadas y datos en paralelo con red lenta",
  );
  await page
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await page.locator("#login-form").waitFor({ state: "visible" });
  await page.locator("#login-form [name=usuario]").fill("operario");
  await page.locator("#login-password").fill("employee-fixture");
  await page.locator("#login-form [type=submit]").click();
  await page.locator("#title").filter({ hasText: "Inicio" }).waitFor();
  await page
    .locator("#nav button[disabled]")
    .first()
    .waitFor({ state: "detached" });
  await page.locator("[data-page=ajustes]").click();
  await page.locator(".settings-home").waitFor();
  await checkManualNotice(page, context, false);
  console.log(
    "PASS Avisos en ambos roles, Unicode, envío único, resultados y errores en móvil",
  );
  assert.equal(await page.locator('[data-tool-go="usuarios"]').count(), 0);
  await page.locator('[data-tool-go="ajustes-copias"]').click();
  assert.equal(await page.locator("#backup-import").count(), 0);
  assert.equal(
    await page
      .getByRole("heading", { name: "Importar datos existentes", exact: true })
      .count(),
    0,
  );
  await page
    .getByRole("button", { name: "← Volver a Ajustes", exact: true })
    .click();
  await page.locator("[data-tool-go=herramientas]").click();
  assert.equal(await page.locator('[data-tool-go="usuarios"]').count(), 0);
  const callsBefore = requests.filter((p) => p === "/admin/users").length;
  await page.evaluate(() => window.vidresNavigate("usuarios"));
  await page
    .getByText("Solo un administrador puede gestionar usuarios.", {
      exact: true,
    })
    .waitFor();
  assert.equal(
    requests.filter((p) => p === "/admin/users").length,
    callsBefore,
  );
  await page
    .getByRole("button", { name: "← Volver a Herramientas", exact: true })
    .click();
  await page.locator("[data-page=ajustes]").click();
  console.log("PASS empleado sin Usuarios ni importación administrativa");
  assert.deepEqual(errors, []);
  await fs.mkdir(path.join(root, "test-results"), { recursive: true });
  await page.screenshot({
    path: path.join(root, "test-results", "auth-mobile.png"),
    fullPage: true,
  });
  for (const width of [390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.locator('[data-page="inicio"]').click();
    const sizes = await page.evaluate(() => ({
      body: parseFloat(getComputedStyle(document.body).fontSize),
      menu: parseFloat(
        getComputedStyle(document.querySelector("#nav button")).fontSize,
      ),
      overflow: document.documentElement.scrollWidth > innerWidth,
    }));
    assert.equal(sizes.body, width >= 901 ? 18 : 15);
    if (width >= 901) assert.equal(sizes.menu, 18);
    assert.equal(sizes.overflow, false, `Desbordamiento a ${width}px`);
    if (width === 1440)
      await page.screenshot({
        path: path.join(root, "test-results", "desktop-reading.png"),
        fullPage: true,
      });
  }
  console.log(
    "PASS lectura y navegación sin desbordamiento a 390/768/1024/1440/1920 px",
  );
  await require("./check-operations-browser.cjs")(page, context, root);
  assert.deepEqual(errors, []);
  await require("./check-milestones-browser.cjs")(page);
  await require("./check-quote-share-browser.cjs")(page);
  await browser.close();
})().catch((e) => {
  console.error(e);
  if (process.env.GITHUB_ACTIONS)
    console.log(
      "::error::" +
        String(e.stack || e)
          .replaceAll("%", "%25")
          .replaceAll("\r", "%0D")
          .replaceAll("\n", "%0A"),
    );
  process.exit(1);
});
