const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
if (require.main === module) {
  process.env.ASSISTANT_ONLY = "1";
  require("./check-browser.cjs");
}
module.exports = async (page, root) => {
  page.setDefaultTimeout(5000);
  const base = root || path.resolve(__dirname, "..");
  const previewDir = process.env.ASSISTANT_PREVIEW_DIR
    ? path.resolve(process.env.ASSISTANT_PREVIEW_DIR)
    : path.join(base, "test-results", "asistente");
  fs.mkdirSync(previewDir, { recursive: true });
  const el = (s) => page.locator(s),
    click = (s) => el(s).click(),
    ask = async (text) => {
      await el("#vsa-text").fill(text);
      await click("#vsa-send");
      // Gemini puede tardar unos ms; esperamos a que el asistente responda.
      await page.waitForFunction(() => {
        const d = document.querySelector("#vs-assistant-dialog"),
          o = document.querySelector("#vsa-out");
        return (
          d.open &&
          o.textContent.trim().length > 0 &&
          d.dataset.state !== "thinking"
        );
      });
    };
  await page.evaluate(() => {
    window.spoken = [];
    const request = VSAuth.request;
    VSAuth.request = (path, opts) => {
      if (path === "/ai/speak") spoken.push(JSON.parse(opts.body).text);
      return request(path, opts);
    };
    const audio = document.querySelector("#vsa-audio");
    audio.play = async () => {
      if (audio.src.startsWith("blob:")) {
        window.attempted = true;
        if (!window.allowPlayback) throw Error("bloqueado");
        window.played = true;
      }
    };
    window.streams = [];
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.deny) throw new DOMException("permiso", "NotAllowedError");
      const ctx = new AudioContext(),
        dest = ctx.createMediaStreamDestination(),
        osc = ctx.createOscillator();
      osc.connect(dest);
      osc.start();
      streams.push(dest.stream);
      return dest.stream;
    };
  });
  await page.route("**/ai/speak", (route) =>
    route.fulfill({ status: 202, json: { jobId: "tts" } }),
  );
  await page.route("**/ai/voz", (r) =>
    r.fulfill({ json: { online: true, model: "small" } }),
  );
  let count = 0;
  await page.route("**/ai/transcribe", (route) => {
    assert.ok(route.request().postDataBuffer().length > 16);
    return route.fulfill({ status: 202, json: { jobId: "stt" } });
  });
  await page.route("**/ai/jobs/*", (route) =>
    route.fulfill({
      json: {
        status: "done",
        result: route.request().url().endsWith("tts")
          ? {
              audio:
                "UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAACAgICA",
            }
          : {
              model: "base",
              fallback: true,
              transcript: ["Pau Sosa", "vidrio", "templado"][count++ % 3],
            },
      },
    }),
  );
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await click("#vsa-launch");
    await el("#vsa-text").fill("");
    for (const sel of ["#vsa-mic", "#vsa-add", "#vsa-send"])
      assert.ok((await el(sel).boundingBox()).height >= 56);
    for (let i = 0; i < 3; i++) {
      await click(i ? "#vsa-add" : "#vsa-mic");
      await page.waitForFunction(
        () => document.querySelector("#vsa-mic").textContent === "Parar",
      );
      if (!i) {
        await page.evaluate(() => {
          window.realNow = Date.now;
          Date.now = () => realNow() + 106000;
        });
        await page.waitForFunction(() =>
          document.querySelector("#vsa-time").textContent.startsWith("1:4"),
        );
        await page.evaluate(() => {
          Date.now = realNow;
        });
      } else await page.waitForTimeout(330);
      await click("#vsa-mic");
      await page.waitForFunction(
        () => !document.querySelector("#vsa-text").readOnly,
      );
      assert.ok(await page.evaluate(() => streams.every((s) => !s.active)));
      assert.equal(
        await el("#vsa-stt-model").textContent(),
        "Whisper Base (respaldo)",
      );
    }
    assert.equal(
      await el("#vsa-text").inputValue(),
      "Pau Sosa vidrio templado",
    );
    for (const mode of ["offline", "pending"]) {
      await page.route(
        "**/ai/transcribe",
        (r) =>
          r.fulfill(
            mode === "offline"
              ? { status: 503, json: { offline: true } }
              : { status: 202, json: { jobId: "wait" } },
          ),
        { times: 1 },
      );
      await click("#vsa-add");
      await page.waitForFunction(
        () => document.querySelector("#vsa-mic").textContent === "Parar",
      );
      await page.waitForTimeout(380);
      if (mode === "pending")
        await page.route("**/ai/jobs/wait", (r) =>
          r.fulfill({ json: { status: "running" } }),
        );
      const pending =
        mode === "pending" && page.waitForRequest("**/ai/jobs/wait");
      await click("#vsa-mic");
      if (pending) {
        await pending;
        await click("#vsa-cut");
      } else
        await page.waitForFunction(() =>
          document.querySelector("#vsa-out").textContent.includes("teclado"),
        );
      assert.equal(
        await el("#vsa-text").inputValue(),
        "Pau Sosa vidrio templado",
      );
    }
    assert.match(await el("#vsa-stt-model").textContent(), /Sin servidor/);
    await page.evaluate(() => (window.deny = true));
    await click("#vsa-add");
    await page.waitForFunction(() =>
      document.querySelector("#vsa-out").textContent.includes("denegado"),
    );
    assert.equal(
      await el("#vsa-text").inputValue(),
      "Pau Sosa vidrio templado",
    );
    await page.evaluate(() => (window.deny = false));
    await click("#vsa-close");
  }
  // Doble envío, cierre y plazo del cliente sin consumir cuota.
  await click("#vsa-launch");

  await page.evaluate(() => {
    window.savedJson = VSAuth.json;
    window.inflight = [];
    window.originalTimer = window.setTimeout;
    window.setTimeout = (fn, ms, ...args) =>
      window.originalTimer(fn, ms === 17000 ? 350 : ms, ...args);
    VSAuth.json = (path, method, body, options) =>
      new Promise((resolve, reject) => {
        window.inflight.push(options.signal);
        options.signal.addEventListener("abort", () => reject(Error("abort")));
      });
  });
  await el("#vsa-text").fill("abre clientes");
  await page.evaluate(() => {
    const b = document.querySelector("#vsa-send");
    b.click();
    b.click();
  });
  await page.waitForFunction(() =>
    document.querySelector("#vsa-mode").textContent.includes("Tiempo agotado"),
  );
  assert.equal(await page.evaluate(() => window.inflight.length), 1);
  await page.evaluate(() => {
    document.querySelector("#vsa-send").click();
    document.querySelector("#vsa-close").click();
  });
  await page.waitForFunction(
    () =>
      window.inflight.length === 2 && window.inflight.every((s) => s.aborted),
  );
  await page.evaluate(() => {
    VSAuth.json = window.savedJson;
    window.setTimeout = window.originalTimer;
  });
  // 5. Gemini primero: /ai/assistant responde y se aplica tras confirmación humana.
  const aiRequests = [];
  await page.route("**/ai/assistant", async (route) => {
    const body = route.request().postDataJSON();
    aiRequests.push(body);
    if (aiRequests.length > 1) {
      // Después simulamos que Gemini no está disponible: motor local.
      return route.fulfill({
        json: { available: false, fallback: true },
      });
    }
    return route.fulfill({
      json: {
        available: true,
        fallback: false,
        action: "draft",
        fields: {
          cliente: "Ana",
          direccion: "Calle Mayor 1",
          descripcion:
            "Vidrio laminado 5+5, canto pulido, 2 metros por 90 centímetros",
          fecha: "2026-12-30",
        },
        reply: "Borrador preparado para revisar.",
      },
    });
  });
  await click("#vsa-launch");
  await ask("prepara un parte para Ana con laminado 5,5 y canto pulido");
  await el("#vsa-actions button").first().waitFor();
  assert.equal(aiRequests.length, 1);
  assert.equal(
    aiRequests[0].context.page,
    await page.evaluate(() => window.vidresQuotePage),
  );
  const aiOut = await el("#vsa-out").innerText();
  await el("#vsa-repeat").waitFor();
  assert.equal(await page.evaluate(() => window.attempted), true);
  assert.equal(
    await el("#vsa-actions button").nth(1).textContent(),
    "Corregir hablando",
  );
  const requestsBefore = await page.evaluate(() => {
    window.allowPlayback = true;
    return spoken.length;
  });
  await click("#vsa-repeat");
  assert.ok(await page.evaluate(() => window.played));
  assert.equal(await page.evaluate(() => spoken.length), requestsBefore);
  await click("#vsa-cut");
  await page.evaluate(() => (window.allowPlayback = false));
  assert.match(aiOut, /^Borrador preparado para revisar\./);
  assert.match(aiOut, /Cliente → Ana/);
  assert.match(aiOut, /Dirección → Calle Mayor 1/);
  assert.match(aiOut, /laminado 5\+5, canto pulido/);
  assert.match(aiOut, /Fecha → 2026-12-30/);
  await el("#vsa-actions button").nth(1).click();
  await page.waitForFunction(
    () => document.querySelector("#vsa-mic").textContent === "Parar",
  );
  await page.waitForTimeout(380);
  await click("#vsa-mic");
  await page.waitForFunction(
    () => !document.querySelector("#vsa-text").readOnly,
  );
  assert.equal(await el("#vsa-text").inputValue(), "Pau Sosa");
  await ask("cliente Pau Sosa");
  assert.match(await el("#vsa-out").innerText(), /Cliente → Pau Sosa/);
  assert.equal(await el("#editor").evaluate((d) => d.open), false);
  await click("#vsa-actions button:first-child");
  assert.equal(await el("#form [name=cliente]").inputValue(), "Pau Sosa");
  assert.equal(
    await el("#form [name=direccion]").inputValue(),
    "Calle Mayor 1",
  );
  assert.match(
    await el("#form [name=descripcion]").inputValue(),
    /laminado 5\+5, canto pulido/,
  );
  assert.equal(await el("#form [name=fecha]").inputValue(), "2026-12-30");
  await click("#cancel");
  // Un fallback explícito de Gemini usa el motor local aunque la ruta responda.
  await click("#vsa-launch");
  await ask("abre clientes");
  await el("#vsa-actions button").first().waitFor();
  assert.equal(aiRequests.length, 2);
  assert.match(await el("#vsa-out").innerText(), /Ir a clientes/);
  await click("#vsa-close");
  await page.unroute("**/ai/assistant");

  // 6. Flujos locales con el nuevo diseño en 390 px y 1280 px.
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await click("#vsa-launch");
    await page.waitForTimeout(400);
    const box = await el("#vs-assistant-dialog").evaluate((d) => {
      const r = d.getBoundingClientRect();
      return {
        w: r.width,
        h: r.height,
        left: r.left,
        top: r.top,
        radius: getComputedStyle(d).borderRadius,
      };
    });
    if (width === 390) {
      assert.ok(Math.abs(box.w - 390) <= 1, JSON.stringify(box));
      assert.ok(Math.abs(box.h - 844) <= 1, JSON.stringify(box));
      assert.equal(box.radius, "0px");
    } else {
      assert.ok(box.w >= 400 && box.w <= 500, JSON.stringify(box));
      assert.ok(box.h <= 790, JSON.stringify(box));
      assert.ok(Math.abs(box.left - (1280 - box.w) / 2) <= 1);
      assert.notEqual(box.radius, "0px");
    }
    await page.evaluate(() => {
      window.fallback = false;
      speechSynthesis.speak = (u) => {
        window.fallback = true;
        u.onend();
      };
    });
    await page.route(
      "**/ai/speak",
      (r) => r.fulfill({ status: 503, json: { offline: true } }),
      { times: 1 },
    );
    await ask("nuevo parte cliente Ana, trabajo cambiar cristal");
    await page.waitForFunction(() => window.fallback);
    await el("#vsa-repeat").waitFor();
    await el("#vs-assistant-dialog").screenshot({
      path: path.join(previewDir, "dictado-" + width + ".png"),
    });

    assert.match(await el("#vsa-out").innerText(), /Ana/);
    assert.ok(
      await el("#vs-assistant-dialog").evaluate(
        (d) => d.scrollWidth <= d.clientWidth + 1,
      ),
    );
    assert.ok(
      await page.evaluate(() => {
        const stage = document.querySelector(".vsa-stage");
        return stage.scrollWidth <= stage.clientWidth + 1;
      }),
    );
    await click("#vsa-actions button:first-child");
    assert.equal(await el("#form [name=cliente]").inputValue(), "Ana");
    await click("#editor .vsa-inline");
    await ask("abre clientes");
    await click("#vsa-actions button:first-child");
    assert.match(await el("#vsa-out").innerText(), /formulario/);
    await click("#vsa-close");
    assert.equal(await el("#form [name=cliente]").inputValue(), "Ana");
    await click("#cancel");
    await click("#vsa-launch");
    await ask(
      "Vidres Sosa, quiero abrir un parte de trabajo que se llama Marta López, vidrio laminado 5,5 canto pulido 2 por 90 para instalar",
    );
    assert.match(await el("#vsa-out").innerText(), /Marta López/);
    assert.match(
      await el("#vsa-out").innerText(),
      /Revisa: composición del vidrio/,
    );
    await click("#vsa-actions button:first-child");
    assert.equal(await el("#form [name=cliente]").inputValue(), "Marta López");
    assert.match(
      await el("#form [name=descripcion]").inputValue(),
      /laminado 5\+5 canto pulido 2 por 90/,
    );
    await click("#cancel");
  }
  assert.ok(
    await page.evaluate(
      () => spoken.length && !spoken.join("").includes("Ana"),
    ),
  );
  await click("#vsa-launch");
  await click("#vsa-sound");
  const before = await page.evaluate(() => spoken.length);
  await ask("nota llamar a Marta");
  await click("#vsa-actions button:first-child");
  assert.equal(
    await el("#quick-note-form [name=texto]").inputValue(),
    "llamar a Marta",
  );
  await click("#quick-note-cancel");
  assert.equal(before, await page.evaluate(() => spoken.length));
  assert.equal(
    await el("#vsa-sound").getAttribute("aria-label"),
    "Activar voz",
  );
  let changes = 0;
  await page.route("**/api/stock**", (route) => {
    if (route.request().method() === "PATCH") changes++;
    return route.fulfill({
      json: {
        items: [1, 2].map((id) => ({
          id,
          revision: 1,
          descripcion: "Espejo",
          ubicacion: "CAB-" + id,
          ancho_mm: 900,
          alto_mm: 1300,
          estado: "disponible",
          cantidad: 1,
        })),
      },
    });
  });
  await click("#vsa-launch");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await ask("stock espejo 120 por 80");
    await ask("En centímetros");
    assert.match(await el("#vsa-out").innerText(), /1200 × 800 mm/);
    assert.equal(changes, 0);
  }
  await page.route("**/ai/assistant", (route) =>
    route.fulfill({ status: 429, json: {} }),
  );
  await ask("abre clientes");
  assert.match(await el("#vsa-mode").innerText(), /Cuota/);
  await page.unroute("**/ai/assistant");
  await page.route("**/ai/assistant", (route) =>
    route.fulfill({ json: { fallback: true, reason: "timeout" } }),
  );
  await ask("abre clientes");
  assert.match(await el("#vsa-mode").innerText(), /Tiempo agotado/);
  await page.unroute("**/ai/assistant");
  await ask("tenemos un espejo de 80 por 120 cm");
  await el("#vsa-actions button").first().click();
  assert.equal(changes, 0);
  await click("#vsa-actions button:first-child");
  await page.waitForFunction(() =>
    document.querySelector("#vsa-out").textContent.includes("actualizada"),
  );
  assert.equal(changes, 1);
  await ask("nuevo retal de espejo");
  await click("#vsa-actions button:first-child");
  await el("#stock-form").waitFor();
  assert.equal(
    await el("#stock-form [name=descripcion]").inputValue(),
    "espejo",
  );
  await click("#vsa-launch");
  await ask("trabajos de hoy");
  assert.equal(
    await el("#vsa-sound").getAttribute("aria-label"),
    "Activar voz",
  );
  assert.ok(await el("#vsa-out").innerText());
  // Escape cierra el diálogo.
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => !document.querySelector("#vs-assistant-dialog").open,
  );
  console.log(
    "PASS asistente, tres tramos, permiso, voz, silencio y borradores",
  );
};
