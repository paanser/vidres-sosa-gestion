const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
module.exports = async function checkQuoteVector(page, root) {
  const previous = page.viewportSize();
  // El escenario anterior puede dejar abierto un editor con cambios.
  await page.reload();
  await page.locator("#title").filter({ hasText: "Inicio" }).waitFor();
  const results = path.join(root, "test-results");
  await fs.mkdir(results, { recursive: true });
  const original = await page.evaluate(() =>
    VSStorage.read(VSStorage.keys.presupuestos, []),
  );
  const click = (selector) => page.locator(selector).click({ timeout: 5000 });
  const modal = page.locator("#quote-vector-dialog");
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".qv-main,.qv-controls")].every(
            (el) => el.scrollWidth <= el.clientWidth,
          ),
      ),
    );
  async function visibleBar() {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await fits();
    const buttons = page.locator(".qv-families button");
    const mode = await page
      .locator('.quote-mode-switch button[aria-pressed="true"]')
      .getAttribute("id");
    const expected = {
      "quote-mode-quick": ["mirror", "glass"],
      "quote-mode-aluminum": ["aluminum"],
      "quote-mode-full": ["mirror", "glass", "aluminum"],
    };
    assert.deepEqual(
      await buttons.evaluateAll((list) => list.map((b) => b.dataset.draw)),
      expected[mode],
    );
    assert.ok(
      await buttons.evaluateAll((list) => {
        const box = list[0].parentElement.getBoundingClientRect();
        return (
          Math.abs(list.at(-1).getBoundingClientRect().right - box.right) < 1 &&
          list.every((b) => Math.abs(b.offsetWidth - list[0].offsetWidth) <= 1)
        );
      }),
    );
    assert.ok(
      await buttons.evaluateAll(
        (list) =>
          !scrollY &&
          list.every((b) => {
            const r = b.getBoundingClientRect();
            return (
              r.height >= 48 &&
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              b.contains(
                document.elementFromPoint(
                  r.x + r.width / 2,
                  r.y + r.height / 2,
                ),
              )
            );
          }),
      ),
    );
  }
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => vidresNavigate("presupuestos"));
    await click("#quote-new-vector");
    await click('.qv-picker button[value="glass"]');
    await modal.waitFor({ timeout: 3000 });
    assert.equal(
      await modal.locator("[data-template=l_cut][aria-pressed=true]").count(),
      1,
    );
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });
    await click("#quote-new");
    await visibleBar();
    if (width === 390) {
      await page.setViewportSize({ width: 320, height: 844 });
      const before = await page.evaluate(() => {
        const style = document.documentElement.style;
        const old = style.getPropertyValue("--vs-text-scale");
        style.setProperty("--vs-text-scale", "1.5");
        return old;
      });
      await visibleBar();
      await page.evaluate(
        (value) =>
          document.documentElement.style.setProperty("--vs-text-scale", value),
        before,
      );
      await page.setViewportSize({ width, height: 844 });
    }
    await click("#quote-mode-quick");
    await visibleBar();
    await click('[data-draw="mirror"]');
    const radius = modal.locator('[data-qv="rTL"]');
    const value = await page.evaluate(() =>
      String(85 / { mm: 1, cm: 10, m: 1000 }[VSMeasureInput.unit()]),
    );
    await radius.fill(value);
    await selectTemplate("capsule");
    await selectTemplate("rounded");
    assert.equal(await radius.inputValue(), value);

    async function selectTemplate(id) {
      await click('[data-template="' + id + '"]');
      assert.equal(await modal.locator(".qv-preview svg").count(), 1, id);
      await fits();
    }
    for (const id of ["capsule", "arch", "trapezoid", "rounded", "circle"])
      await selectTemplate(id);
    const measure = await page.evaluate(() => VSMeasureInput.display(90));
    await modal.locator('[data-qv="w"]').fill(measure);
    await fits();
    await click("#quote-vector-dialog [type=submit]");
    await page.waitForSelector("#quote-vector-dialog", {
      state: "detached",
      timeout: 2000,
    });
    for (const k of ["w", "h"])
      assert.equal(
        await page
          .locator("#quick-" + k)
          .evaluate((el) => VSMeasureInput.read(el).cm),
        90,
      );
    await click("[data-vector-edit]");
    const scale = await page.evaluate(
      () => ({ mm: 1, cm: 10, m: 1000 })[VSMeasureInput.unit()],
    );
    await modal
      .locator('[data-qv="w"]')
      .fill(String(800.1 / scale).replace(".", ","));
    await click("#quote-vector-dialog [type=submit]");
    await modal.waitFor({ state: "detached" });
    assert.equal(
      Number(await page.locator("#quick-w").inputValue()),
      800.1 / scale,
    );
    assert.equal(
      await page
        .locator("#quick-w")
        .evaluate((el) => VSMeasureInput.read(el).cm),
      80.01,
    );
    await page.locator("#quick-w").fill(String(950 / scale));
    assert.match(
      await page.locator(".quick-quote-editor .qv-warning").innerText(),
      /no coinciden/,
    );
    await click("[data-vector-edit]");
    assert.ok(await modal.locator("[type=submit]").isDisabled());
    await click('[data-size="line"]');
    assert.equal(await modal.locator('[data-qv="w"]').inputValue(), "");
    await modal.locator('[data-qv="w"]').fill(String(950 / scale));
    await click("#quote-vector-dialog [type=submit]");
    await modal.waitFor({ state: "detached" });
    assert.equal(
      await page
        .locator("#quick-w")
        .evaluate((el) => VSMeasureInput.read(el).cm),
      95,
    );
    await click("[data-vector-edit]");
    await modal.locator('[data-qv="w"]').fill(measure);
    await click("#quote-vector-dialog [type=submit]");
    await modal.waitFor({ state: "detached" });
    await click("#quote-mode-full");
    await page.locator("#quote-client").fill("Cliente croquis " + width);
    await page.locator('[data-field="glass"]').fill("Espejo plata");
    await page.locator('[data-field="glass"]').dispatchEvent("change");
    await page.locator('[data-field="price"]').fill("85");
    await page.locator('[data-field="price"]').dispatchEvent("change");
    await click("[data-vector-edit]");
    await click('[data-family="glass"]');
    for (const id of ["l_cut", "chamfer", "notch"]) await selectTemplate(id);
    await modal.locator('[data-qv="depth"]').fill(measure);
    assert.ok(await modal.locator('[role="alert"]').textContent());
    await click("#quote-vector-dialog footer [data-cancel]");
    await page.waitForSelector("#quote-vector-dialog", {
      state: "detached",
      timeout: 2000,
    });
    await click("#quote-mode-aluminum");
    await visibleBar();
    const direct = page.locator("[data-draw=aluminum]");
    assert.ok(
      await direct.evaluate((b) => {
        const r = b.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44;
      }),
    );
    await page.screenshot({
      path: path.join(results, "acceso-" + width + ".png"),
    });
    await direct.click();
    await click("#quote-vector-dialog footer [data-cancel]");
    await modal.waitFor({ state: "detached" });
    assert.equal(await page.locator(".quote-aluminum").count(), 0);
    await direct.click();
    await selectTemplate("alu_door");
    assert.equal(await modal.locator('[data-option="shutter"]').count(), 0);
    assert.equal(await modal.locator('[data-qv="panel"]').isVisible(), false);
    await click('[data-option="sandwich"][value="on"]');
    await modal
      .locator('[data-qv="panel"]')
      .fill(await page.evaluate(() => VSMeasureInput.display(80)));
    await click('[data-color="ral_9005"]');
    assert.equal(
      await modal.locator('[data-option="color"] option').count(),
      19,
    );
    assert.match(
      await modal.locator(".qv-preview").textContent(),
      /Panel sándwich/,
    );
    await fits();
    await modal
      .locator(".qv-colors")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({
      path: path.join(results, "carta-" + width + ".png"),
    });
    await modal.locator(".qv-main").evaluate((el) => (el.scrollTop = 0));
    await page.screenshot({
      path: path.join(results, "puerta-" + width + ".png"),
    });
    await click("#quote-vector-dialog [type=submit]");
    const description = page.locator(
      '.quote-aluminum [data-field="description"]',
    );
    assert.match(await description.inputValue(), /RAL 9005/);
    await page
      .locator('.quote-aluminum [data-field="description"]')
      .fill("Ventana de aluminio\nColor marco: Negro Intenso (RAL 9005)");
    await page.locator('.quote-aluminum [data-field="amount"]').fill("680");
    const toggle = page.getByRole("switch", {
      name: "Añadir vidrio por tarifa",
    });
    const linked = page.locator(".quote-aluminum-glass");
    const controls = page.locator(".quote-aluminum-links");
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await controls.count(), 0);
    assert.ok(
      await toggle.evaluate(
        (el) => el.offsetWidth === 44 && el.closest("label").offsetHeight >= 44,
      ),
    );
    await toggle.click();
    assert.equal(await linked.count(), 1);
    assert.ok(await controls.isVisible());
    assert.ok(
      await linked
        .locator('[data-field="w"]')
        .evaluate((el) => document.activeElement === el),
    );
    await fits();
    await toggle.click();
    assert.equal(await linked.count(), 0);
    assert.equal(await controls.count(), 0);
    await toggle.click();
    await linked.locator('[data-field="glass"]').fill("Templado");
    await toggle.click();
    const question = page.locator(".quote-aluminum-removal");
    await question.locator('[value="cancel"]').click();
    assert.ok(await toggle.isChecked());
    assert.equal(
      await linked.locator('[data-field="glass"]').inputValue(),
      "Templado",
    );
    await toggle.click();
    await question.locator('[value="remove"]').click();
    await linked.waitFor({ state: "detached", timeout: 2000 });
    assert.equal(await toggle.isChecked(), false);
    const launch = page.locator(".quote-aluminum [data-vector-edit]");
    assert.equal(await launch.textContent(), "Editar croquis");
    async function prominent() {
      assert.ok(
        await launch.evaluate(
          (b) =>
            b.getBoundingClientRect().height >= 44 &&
            getComputedStyle(b).backgroundColor === "rgb(19, 78, 59)",
        ),
      );
    }
    await prominent();
    await launch.click();
    assert.equal(await modal.locator("[data-template]").count(), 4);
    await selectTemplate("alu_fixed");
    await click('[data-option="leaves"][value="3"]');
    assert.equal(await modal.locator('[data-option^="open"]').count(), 0);
    await selectTemplate("alu_sliding");
    assert.deepEqual(
      await modal
        .locator('[data-option^="open"]')
        .evaluateAll((els) => els.map((e) => e.value)),
      ["slide_right", "slide_left"],
    );
    await selectTemplate("alu_door");
    await click('[data-option="leaves"][value="3"]');
    await modal.locator('[data-option="split"]').selectOption("custom");
    assert.equal(await modal.locator('[data-qv^="leaf"]').count(), 3);
    await fits();
    await selectTemplate("alu_window");
    await click('[data-color="ral_7016"]');
    await modal.locator('[data-option="finish"]').selectOption("textured");
    assert.equal(
      await modal.locator('[data-option="open1"]').inputValue(),
      "tilt_turn_right",
    );
    const box = modal.locator('[data-qv="shutterBoxMm"]');
    assert.equal(await box.isVisible(), false);
    await click('[data-option="shutter"][value="on"]');
    await click('[data-preset="300"]');
    assert.match(
      await modal.locator(".qv-preview").textContent(),
      /1500 mm en total/,
    );
    await click('[data-preset="150"]');
    assert.match(
      await modal.locator(".qv-preview").textContent(),
      /1350 mm en total/,
    );
    await box.fill(await page.evaluate(() => VSMeasureInput.display(22)));
    assert.match(
      await modal.locator(".qv-preview").textContent(),
      /1420 mm en total/,
    );
    const mm = width === 390 ? 150 : 300;
    await box.fill(
      await page.evaluate((n) => VSMeasureInput.display(n / 10), mm),
    );
    await selectTemplate("alu_door");
    await selectTemplate("alu_window");
    assert.equal(Number(await box.inputValue()), mm / scale);
    await modal.locator('[data-option="open0"]').selectOption("tilt_turn_left");
    await modal
      .locator('[data-qv="transom"]')
      .fill(await page.evaluate(() => VSMeasureInput.display(25)));
    await fits();
    await modal.locator(".qv-main").evaluate((el) => (el.scrollTop = 0));
    await page.screenshot({
      path: path.join(results, "croquis-" + width + ".png"),
    });
    await click("#quote-vector-dialog [type=submit]");
    await page.waitForSelector("#quote-vector-dialog", {
      state: "detached",
      timeout: 2000,
    });
    await fits();
    assert.equal(
      await description.inputValue(),
      "Ventana de aluminio\nColor marco: Gris Antracita (RAL 7016) · Texturado",
    );
    await click("#quote-mode-full");
    await toggle.click();
    await linked.locator('[data-field="glass"]').fill("Vidrio independiente");
    await toggle.click();
    await question.locator('[value="keep"]').click();
    await linked.waitFor({ state: "detached", timeout: 2000 });
    assert.equal(await toggle.isChecked(), false);
    const last = page.locator("#quote-lines .quote-line").last();
    assert.equal(
      await last.locator('[data-field="glass"]').inputValue(),
      "Vidrio independiente",
    );
    await last.locator("[data-remove]").click();
    await toggle.click();
    await linked.locator("[data-unlink-aluminum-glass]").click();
    assert.equal(await toggle.isChecked(), false);
    await last.locator("[data-remove]").click();
    await toggle.click();
    await linked.locator("[data-remove]").click();
    assert.equal(await toggle.isChecked(), false);
    assert.equal(
      await page.locator("#quote-lines .quote-vector-drawing").count(),
      2,
    );
    await fits();
    await prominent();
    assert.equal(await launch.textContent(), "Editar croquis");
    await click(".qv-gallery summary");
    await click("[data-gallery-edit='1']");
    assert.equal(
      await modal
        .locator('[data-template="alu_window"][aria-pressed="true"]')
        .count(),
      1,
    );
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });
    for (const [button, hide] of [
      ["quote-pdf", false],
      ["quote-pdf", true],
      ["quote-pdf-internal", false],
    ]) {
      if (hide) {
        await click(".quote-document-options summary");
        await page.locator('[data-pdf-option="dimensions"]').uncheck();
      }
      await page.evaluate(() => {
        window.vectorPdf = new Promise((resolve) =>
          window.addEventListener(
            "vidres-pdf-ready",
            async (e) =>
              resolve(
                Array.from(new Uint8Array(await e.detail.blob.arrayBuffer())),
              ),
            { once: true },
          ),
        );
      });
      await click("#" + button);
      await page.locator("#quote-pdf-result").waitFor({ timeout: 5000 });
      const pdf = Buffer.from(await page.evaluate(() => window.vectorPdf));
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      assert.equal(
        await page
          .locator("#quote-print .quote-doc-items figure[data-vector-spec]")
          .count(),
        2,
      );
      const raw = pdf.toString("latin1");
      const commands = Array.from(
        raw.matchAll(
          /<<\s*\/Length (\d+)\s*\/Filter \/FlateDecode\s*>>\s*stream\r?\n/g,
        ),
        (m) => {
          const start = m.index + m[0].length;
          return require("node:zlib")
            .inflateSync(pdf.subarray(start, start + Number(m[1])))
            .toString("latin1");
        },
      ).join("\n");
      if (hide) {
        assert.doesNotMatch(commands, /900 mm|1200 mm|Cajón |1350 mm|1500 mm/);
        assert.equal(
          await page.locator("#quote-print figure svg text").count(),
          0,
        );
      } else {
        assert.ok(commands.includes(mm + " mm"));
        assert.ok(commands.includes(1200 + mm + " mm"));
        assert.equal(commands.split("Ø 900 mm").length - 1, 1);
      }
      assert.equal(commands.split("Vista interior").length - 1, 1);
      assert.ok(commands.includes("RAL 7016"));
      await fs.writeFile(
        path.join(
          results,
          button + (hide ? "-sin-cotas" : "") + "-vector-" + width + ".pdf",
        ),
        pdf,
      );
    }
    if (width === 390) {
      await page.evaluate(() => {
        window.probarPregunta = true;
      });
      const base64 = await page.evaluate(
        () =>
          document.createElement("canvas").toDataURL("image/png").split(",")[1],
      );
      await page.locator("[data-aluminum-upload]").setInputFiles({
        name: "foto.png",
        mimeType: "image/png",
        buffer: Buffer.from(base64, "base64"),
      });
      await click("[data-question-accept]");
      await click('.qv-picker button[value="remove"]');
      const row = page.locator("#quote-lines .quote-aluminum");
      await row
        .locator("img.quote-aluminum-drawing")
        .waitFor({ timeout: 4000 });
      assert.equal(await row.locator(".quote-vector-drawing").count(), 0);
      await click(".quote-aluminum [data-vector-edit]");
      await click("#quote-vector-dialog [type=submit]");
      await click("[data-question-accept]");
      await row.locator(".quote-vector-drawing").waitFor({ timeout: 4000 });
      assert.equal(await row.locator(".quote-aluminum-drawing").count(), 0);
      assert.equal(await page.locator("#quote-pdf-result").count(), 0);
      await page.evaluate(() => {
        window.probarPregunta = false;
      });
    }
    await click("#quote-save");
    await page.waitForFunction(
      () =>
        VSStorage.read(VSStorage.keys.presupuestos, []).some(
          (q) => q.lines.filter((l) => l.vectorSpec).length === 2,
        ),
      null,
      { timeout: 5000 },
    );
    await page.reload();
    await page.locator("#title").filter({ hasText: "Inicio" }).waitFor();
    await page.evaluate(() => vidresNavigate("presupuestos"));
    await page.locator("[data-saved-vectors]").first().click({ timeout: 4000 });
    await page.locator(".qv-gallery[open]").waitFor({ timeout: 4000 });
    await page.screenshot({
      path: path.join(results, "galeria-" + width + ".png"),
    });
    for (const mode of ["full", "quick", "aluminum"]) {
      await click("#quote-mode-" + mode);
      await visibleBar();
    }
    await page.evaluate(async (list) => {
      await VSStorage.write(VSStorage.keys.presupuestos, list);
    }, original);
    await page.reload();
    await page.locator("#title").filter({ hasText: "Inicio" }).waitFor();
  }
  await page.setViewportSize(previous);
  console.log(
    "PASS croquis: tres modos, medidas, validación, guardado y PDF cliente/interno sin cotas duplicadas a 390/1280 px",
  );
};
