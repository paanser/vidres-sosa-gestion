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
    openKeyboard = async () => {
      if (await el("#vsa-textrow").evaluate((node) => node.hidden))
        await click("#vsa-keyboard");
    },
    ask = async (text) => {
      await openKeyboard();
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
    speechSynthesis.getVoices = () => [{ lang: "es-ES", localService: true }];
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    speechSynthesis.speak = (u) => {
      spoken.push(u.text);
      u.onstart?.();
      setTimeout(() => u.onend?.(), 15000);
    };
    speechSynthesis.cancel = () => {};
  });

  // 1. Estética Gemini Live: oscuro, teclado plegado, sin pie técnico.
  await click("#vsa-launch");
  await el("#vs-assistant-dialog[open]").waitFor();
  await page.waitForTimeout(450);
  const design = await el("#vs-assistant-dialog").evaluate((d) => {
    const style = getComputedStyle(d),
      close = d.querySelector("#vsa-close"),
      closeStyle = getComputedStyle(close),
      mic = d.querySelector("#vsa-mic").getBoundingClientRect(),
      text = d.innerText;
    return {
      bg: style.backgroundImage,
      radius: style.borderRadius,
      closeW: close.getBoundingClientRect().width,
      closeH: close.getBoundingClientRect().height,
      closeRadius: closeStyle.borderRadius,
      closeLabel: close.getAttribute("aria-label"),
      micW: mic.width,
      micH: mic.height,
      state: d.dataset.state,
      stateText: d.querySelector("#vsa-state").textContent,
      text,
      keyboardHidden: d.querySelector("#vsa-textrow").hidden,
      context: d.querySelector("#vsa-context").textContent,
    };
  });
  assert.match(design.bg, /gradient/);
  assert.equal(design.state, "idle");
  assert.equal(design.stateText, "Listo");
  assert.equal(design.closeW, 44);
  assert.equal(design.closeH, 44);
  assert.equal(design.closeRadius, "50%");
  assert.equal(design.closeLabel, "Cerrar asistente");
  assert.ok(design.micW >= 64 && design.micH >= 64);
  assert.equal(design.keyboardHidden, false);
  assert.match(design.context, /· Asistente$/);
  assert.match(design.text, /¿Qué necesitas\?/);
  assert.ok(
    !/Hasta 20 s|Cloudflare|Transcripción en la empresa/.test(design.text),
  );
  await click("#vsa-keyboard");
  await el("#vsa-textrow").waitFor({ state: "visible" });
  assert.ok(
    await el("#vsa-text").evaluate((n) => n === document.activeElement),
  );
  await click("#vsa-close");

  // 2. Sin SpeechRecognition: respaldo automático al grabador Whisper local.
  await page.evaluate(() => {
    for (const name of ["SpeechRecognition", "webkitSpeechRecognition"]) {
      try {
        Object.defineProperty(window, name, {
          value: undefined,
          configurable: true,
          writable: true,
        });
      } catch {
        window[name] = undefined;
      }
    }
  });
  await click("#vsa-launch");
  await page.route("**/ai/voz", (route) =>
    route.fulfill({
      json:
        route.request().method() === "POST"
          ? { jobId: "simulado" }
          : { online: true },
    }),
  );
  await page.route("**/ai/jobs/simulado", (route) =>
    route.fulfill({
      json: {
        status: "done",
        result: { transcript: "Nota llamar al 600123456", fields: {} },
      },
    }),
  );
  await page.evaluate(() => {
    window.micCount = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.micCount++;
      const context = new AudioContext(),
        dest = context.createMediaStreamDestination(),
        osc = context.createOscillator();
      osc.connect(dest);
      osc.start();
      return dest.stream;
    };
  });
  await click("#vsa-mic");
  await page.waitForFunction(
    () => document.querySelector("#vsa-state").textContent === "Grabando",
  );
  assert.equal(
    await el("#vs-assistant-dialog").evaluate((d) => d.dataset.state),
    "listening",
  );
  await page.waitForTimeout(300);
  await click("#vsa-mic");
  await page.waitForFunction(() =>
    document.querySelector("#vsa-text").value.includes("600123456"),
  );
  assert.equal(await el("#vsa-actions button").count(), 0);
  await click("#vsa-send");
  await el("#vsa-actions button").waitFor();
  assert.match(await el("#vsa-out").innerText(), /600123456/);
  assert.match(await el("#vsa-text").inputValue(), /600123456/);
  assert.ok(await page.evaluate(() => !spoken.join("").includes("600123456")));
  await click("#vsa-close");

  // 3. Transcripción en vivo con Web Speech API (es-ES, resultados provisionales).
  await page.evaluate(() => {
    window.__srList = [];
    class FakeSpeechRecognition {
      constructor() {
        this.lang = "";
        this.interimResults = false;
        this.continuous = true;
        this.started = false;
        this.stopped = false;
        this.aborted = false;
        window.__srList.push(this);
      }
      start() {
        this.started = true;
      }
      stop() {
        this.stopped = true;
      }
      abort() {
        this.aborted = true;
      }
    }
    window.SpeechRecognition = FakeSpeechRecognition;
    window.webkitSpeechRecognition = FakeSpeechRecognition;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await click("#vsa-launch");
  await el("#vsa-text").fill("Texto previo");
  await page.evaluate(() => {
    window.savedTimer = window.setTimeout;
    window.setTimeout = (fn, ms, ...a) =>
      savedTimer(fn, ms === 8000 ? 500 : ms, ...a);
    window.permissionsQuery = navigator.permissions.query;
    navigator.permissions.query = async () => ({ state: "prompt" });
  });
  await click("#vsa-mic");
  assert.equal(await el("#vsa-state").textContent(), "Iniciando");
  assert.ok(await el("#vsa-send").isDisabled());
  await el("#vsa-actions button").waitFor();
  assert.equal(
    await el("#vsa-actions button").textContent(),
    "Repetir con Whisper",
  );
  assert.equal(await page.evaluate(() => __srList.at(-1).aborted), true);
  await page.evaluate(() => {
    window.setTimeout = savedTimer;
  });
  await click("#vsa-mic");
  await page.evaluate(() => {
    const r = __srList.at(-1);
    r.onstart();
    r.onerror({ error: "no-speech" });
  });
  await el("#vsa-actions button").waitFor();
  assert.equal(await el("#vsa-text").inputValue(), "Texto previo");
  assert.equal(await page.evaluate(() => micCount), 1);
  await el("#vsa-text").fill("");
  await click("#vsa-mic");
  await page.evaluate(() => __srList.at(-1).onaudiostart());
  assert.equal(
    await el("#vs-assistant-dialog").evaluate((d) => d.dataset.state),
    "listening",
  );
  assert.equal(await el("#vsa-mic").getAttribute("aria-pressed"), "true");
  const sr = await page.evaluate(() => {
    const r = window.__srList[window.__srList.length - 1];
    return {
      lang: r.lang,
      interim: r.interimResults,
      started: r.started,
      count: window.__srList.length,
      orb: getComputedStyle(document.querySelector("#vsa-orb")).animationName,
      mic: getComputedStyle(document.querySelector("#vsa-mic")).animationName,
    };
  });
  assert.equal(sr.lang, "es-ES");
  assert.equal(sr.interim, true);
  assert.equal(sr.started, true);
  assert.equal(sr.mic, "none");
  assert.match(sr.orb, /vsa-listen/);
  await page.evaluate(() => {
    const r = window.__srList[window.__srList.length - 1];
    const result = (text, isFinal) =>
      Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal });
    r.onresult({
      resultIndex: 0,
      results: [
        result("Nuevo parte, que se llama Marta López, ", true),
        result("vidrio laminado 5,5", false),
      ],
    });
  });
  assert.equal(
    await el("#vsa-heard .vsa-final").innerText(),
    "Nuevo parte, que se llama Marta López,",
  );
  assert.equal(
    await el("#vsa-heard .vsa-interim").innerText(),
    "vidrio laminado 5,5",
  );
  const contrast = await el("#vsa-heard").evaluate((node) => {
    const final = node.querySelector(".vsa-final"),
      interim = node.querySelector(".vsa-interim");
    return {
      finalColor: getComputedStyle(final).color,
      interimColor: getComputedStyle(interim).color,
      size: parseFloat(getComputedStyle(node).fontSize),
    };
  });
  assert.notEqual(contrast.finalColor, contrast.interimColor);
  assert.ok(contrast.size >= 20, "transcripción grande y legible");
  await page.evaluate(() => {
    const r = window.__srList[window.__srList.length - 1];
    const result = (text, isFinal) =>
      Object.assign([{ transcript: text, confidence: 0.95 }], { isFinal });
    r.onresult({
      resultIndex: 0,
      results: [
        result(
          "Nuevo parte, que se llama Marta López, vidrio laminado 5,5, canto pulido, 2 metros por 90 centímetros.",
          true,
        ),
      ],
    });
    r.onend();
  });
  assert.equal(await el("#vsa-actions button").count(), 0);
  await click("#vsa-send");
  await el("#vsa-actions button").waitFor();
  const liveResult = await el("#vs-assistant-dialog").evaluate((d) => ({
    state: d.dataset.state,
    stateText: d.querySelector("#vsa-state").textContent,
    heard: d.querySelector("#vsa-text").value,
    out: d.querySelector("#vsa-out").innerText,
    pill: d.querySelector("#vsa-actions button").textContent,
  }));
  assert.equal(liveResult.state, "speaking");
  assert.equal(liveResult.stateText, "Hablando");
  assert.match(liveResult.heard, /Marta López/);
  assert.equal((liveResult.heard.match(/Nuevo parte/g) || []).length, 1);
  assert.equal((liveResult.heard.match(/Marta López/g) || []).length, 1);
  assert.match(liveResult.out, /Marta López/);
  assert.match(
    liveResult.out,
    /laminado 5\+5, canto pulido, 2 metros por 90 centímetros/,
  );
  assert.match(liveResult.out, /Revisa: composición del vidrio/);
  assert.equal(liveResult.pill, "Aplicar al borrador");

  // Capturas reales para aprobación visual (390 móvil y 1280 escritorio).
  const checkBounds = () =>
    el("#vs-assistant-dialog").evaluate((d) => {
      const dr = d.getBoundingClientRect(),
        shell = d.querySelector(".vsa-shell");
      const items = [
        "#vsa-title",
        "#vsa-close",
        "#vsa-text",
        "#vsa-out",
        "#vsa-actions button",
        "#vsa-mic",
      ].map((sel) => {
        const r = d.querySelector(sel).getBoundingClientRect();
        return {
          sel,
          inside:
            r.left >= dr.left + 8 &&
            r.right <= dr.right - 8 &&
            r.top >= dr.top + 8 &&
            r.bottom <= dr.bottom - 8,
        };
      });
      return {
        scrollTop: shell.scrollTop,
        scrollLeft: shell.scrollLeft,
        outside: items.filter((i) => !i.inside),
      };
    });
  await page.waitForTimeout(350);
  assert.deepEqual(await checkBounds(), {
    scrollTop: 0,
    scrollLeft: 0,
    outside: [],
  });
  await page.screenshot({
    path: path.join(previewDir, "preview-movil-390.png"),
  });
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.waitForTimeout(350);
  assert.ok(
    await el("#vs-assistant-dialog").evaluate(
      (d) => d.dataset.state === "speaking",
    ),
  );
  assert.deepEqual(await checkBounds(), {
    scrollTop: 0,
    scrollLeft: 0,
    outside: [],
  });
  await page.screenshot({
    path: path.join(previewDir, "preview-escritorio-1280.png"),
  });
  await click("#vsa-actions button");
  assert.equal(await el("#editor").evaluate((d) => d.open), true);
  assert.equal(await el("#form [name=cliente]").inputValue(), "Marta López");
  assert.match(
    await el("#form [name=descripcion]").inputValue(),
    /laminado 5\+5, canto pulido, 2 metros por 90 centímetros/,
  );
  await click("#cancel");
  assert.equal(await el("#editor").evaluate((d) => d.open), false);

  // 4. Fallo del reconocimiento en vivo: ofrece Whisper sin activar otra captura.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    class FailingSpeechRecognition {
      start() {
        setTimeout(() => this.onerror?.({ error: "network" }), 20);
      }
      stop() {}
      abort() {}
    }
    window.SpeechRecognition = FailingSpeechRecognition;
    window.webkitSpeechRecognition = FailingSpeechRecognition;
  });
  await click("#vsa-launch");
  await el("#vsa-text").fill("");
  await click("#vsa-mic");
  await click("#vsa-actions button");
  await page.waitForFunction(
    () => document.querySelector("#vsa-state").textContent === "Grabando",
  );
  assert.equal(await page.evaluate(() => micCount), 2);
  await page.evaluate(() => {
    navigator.permissions.query = permissionsQuery;
  });
  await page.waitForTimeout(250);
  await click("#vsa-mic");
  await page.waitForFunction(() =>
    document.querySelector("#vsa-text").value.includes("600123456"),
  );
  assert.equal(await el("#vsa-actions button").count(), 0);
  await click("#vsa-send");
  await el("#vsa-actions button").waitFor();
  assert.match(await el("#vsa-out").innerText(), /600123456/);
  await click("#vsa-close");
  await page.evaluate(() => {
    class FakeSpeechRecognition {
      constructor() {
        window.__srList.push(this);
      }
      start() {
        this.started = true;
      }
      stop() {
        this.stopped = true;
      }
      abort() {
        this.aborted = true;
      }
    }
    window.SpeechRecognition = FakeSpeechRecognition;
    window.webkitSpeechRecognition = FakeSpeechRecognition;
  });

  await click("#vsa-launch");
  await el("#vsa-text").fill("");
  await click("#vsa-mic");
  await page.evaluate(() => {
    const r = window.__srList.at(-1),
      late = r.onresult;
    const part = (transcript, isFinal) =>
      Object.assign([{ transcript }], { isFinal });
    const results = [
      part("Nota", true),
      part("llamar", true),
      part("mañana", false),
    ];
    r.onresult({ results });
    r.onresult({ results });
    r.onend();
    late({ results: [part("tarde", true)] });
  });
  assert.equal(await el("#vsa-text").inputValue(), "Nota llamar mañana");
  assert.equal(await el("#vsa-actions button").count(), 0);
  await click("#vsa-close");
  await click("#vsa-launch");
  await click("#vsa-loop");
  await page.evaluate(() =>
    window.__srList.at(-1).onerror({ error: "not-allowed" }),
  );
  assert.equal(await el("#vsa-loop").getAttribute("aria-pressed"), "false");
  await click("#vsa-close");
  // Doble envío, cierre y plazo del cliente sin consumir cuota.
  await click("#vsa-launch");
  await openKeyboard();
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
  await el("#vsa-actions button").waitFor();
  assert.equal(aiRequests.length, 1);
  assert.equal(
    aiRequests[0].context.page,
    await page.evaluate(() => window.vidresQuotePage),
  );
  const aiOut = await el("#vsa-out").innerText();
  assert.match(aiOut, /^Borrador preparado para revisar\./);
  assert.match(aiOut, /cliente → Ana/);
  assert.match(aiOut, /direccion → Calle Mayor 1/);
  assert.match(aiOut, /laminado 5\+5, canto pulido/);
  assert.match(aiOut, /fecha → 2026-12-30/);
  await click("#vsa-actions button");
  assert.equal(await el("#form [name=cliente]").inputValue(), "Ana");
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
  await el("#vsa-actions button").waitFor();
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
    await ask("nuevo parte cliente Ana, trabajo cambiar cristal");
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
    await click("#vsa-actions button");
    assert.equal(await el("#form [name=cliente]").inputValue(), "Ana");
    await click("#editor .vsa-inline");
    await ask("abre clientes");
    await click("#vsa-actions button");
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
    await click("#vsa-actions button");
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
  await click("#vsa-actions button");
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
  await click("#vsa-actions button");
  await page.waitForFunction(() =>
    document.querySelector("#vsa-out").textContent.includes("actualizada"),
  );
  assert.equal(changes, 1);
  await ask("nuevo retal de espejo");
  await click("#vsa-actions button");
  await el("#stock-form").waitFor();
  assert.equal(
    await el("#stock-form [name=descripcion]").inputValue(),
    "espejo",
  );
  await page.evaluate(() => (speechSynthesis.getVoices = () => []));
  await click("#vsa-launch");
  await ask("trabajos de hoy");
  assert.ok(await el("#vsa-sound").isDisabled());
  assert.equal(
    await el("#vsa-sound").getAttribute("aria-label"),
    "Sin voz local en este dispositivo",
  );
  assert.ok(await el("#vsa-out").innerText());
  // Escape cierra el diálogo.
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => !document.querySelector("#vs-assistant-dialog").open,
  );
  console.log(
    "PASS asistente global: diseño Gemini Live, transcripción en vivo, Gemini primero, respaldo Whisper y voz local",
  );
};
