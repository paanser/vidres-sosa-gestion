const assert = require("node:assert/strict");
if (require.main === module) {
  process.env.VOICE_ONLY = "1";
  require("./check-browser.cjs");
}
module.exports = async (page) => {
  page.setDefaultTimeout(5000);
  const el = (s) => page.locator(s);
  let current = { online: true, model: "small" };
  await page.route("**/ai/voz", (route) => route.fulfill({ json: current }));
  await el('#nav [data-page="trabajos"]').click();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await el("[data-voice-job]").click();
    assert.equal(await el("#vsa-text").inputValue(), "");
    await el("#vsa-text").fill(
      "Cliente Ana, trabajo cambiar cristal, dirección calle Mayor 15, estado Finalizado",
    );
    assert.equal(await el("#voice-job-open").count(), 1);
    await el("#vsa-send").click();
    await el("#vsa-actions button").first().waitFor();
    assert.equal(await el("#form [name=cliente]").inputValue(), "");
    await el("#vsa-actions button").first().click();
    await page.waitForFunction(
      () => document.querySelector("#form [name=cliente]").value === "Ana",
    );
    assert.equal(
      await el("#form [name=descripcion]").inputValue(),
      "cambiar cristal",
    );
    assert.notEqual(await el("#form [name=estado]").inputValue(), "Finalizado");
    assert.ok(
      await el("#editor").evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
    );
    await el("#voice-job-open").click();
    await el("#vsa-text").fill("Abre el parte número 999999");
    await el("#vsa-send").click();
    assert.match(await el("#vsa-out").innerText(), /accesible/);
    await el("#vsa-close").click();
    await el("#cancel").click();
  }
  await page.evaluate(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
    window.probarPregunta = false;
    vidresGetJobs().push({
      id: "VS-0123",
      cliente: "Voz prueba",
      descripcion: "vidrio",
      estado: "Pendiente",
    });
  });
  await el("[data-voice-job]").click();
  await page.route("**/ai/jobs/*", (r) =>
    r.fulfill({
      json: {
        status: "done",
        result: {
          transcript: decodeURIComponent(r.request().url().split("/").pop()),
        },
      },
    }),
  );
  let uploaded = false;
  await page.route("**/ai/speak", (r) => r.fulfill({ status: 503, json: {} }));
  await page.route("**/ai/transcribe", (route) => {
    uploaded = route.request().postDataBuffer().length > 16;
    return route.fulfill({
      status: 202,
      json: { jobId: "Abre el parte número 123." },
    });
  });
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext(),
        dest = context.createMediaStreamDestination(),
        osc = context.createOscillator();
      osc.connect(dest);
      osc.start();
      return dest.stream;
    };
  });
  await el("#vsa-mic").click();
  await page.waitForFunction(
    () => document.querySelector("#vsa-state").textContent === "Escuchando",
  );
  await page.waitForTimeout(600);
  await el("#vsa-mic").click();
  await page.waitForFunction(() =>
    document.querySelector("#vsa-text").value.includes("123"),
  );
  assert.ok(uploaded);
  await el("#vsa-send").click();
  await el("#vsa-actions button").first().click();
  await page.waitForFunction(
    () => document.querySelector("#form [name=cliente]").value === "Voz prueba",
  );
  await el("#cancel").click();
  let sent = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/ai/assistant")) sent++;
  });
  await page.evaluate(() => {
    vidresGetJobs().push({
      ...vidresGetJobs().find((j) => j.id === "VS-0123"),
      id: "VS-0124",
    });
  });
  await page.unroute("**/ai/transcribe");
  let captures = 0;
  await page.route("**/ai/transcribe", (route) =>
    route.fulfill({
      status: 202,
      json: { jobId: captures++ % 2 ? "de 80 por 120" : "dos cristales" },
    }),
  );
  const stop = async () => {
    await page.waitForFunction(
      () => document.querySelector("#vsa-mic").textContent === "Parar",
    );
    await page.waitForTimeout(350);
    await el("#vsa-mic").click();
    await page.waitForFunction(
      () => !document.querySelector("#vsa-text").readOnly,
    );
  };
  const openJob = async (id, global = false) => {
    await page.evaluate((id) => vidresOpenJobEditor(id), id);
    if (global)
      await page.evaluate(() => document.querySelector("#vsa-launch").click());
    else await el("#voice-job-open").click();
    await el("#vsa-text").waitFor();
  };
  const closeJob = async () => {
    await el("#vsa-close").click();
    await el("#cancel").click();
  };
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const global of [false, true]) {
      for (const [data, label] of [
        [{ online: true, model: "small" }, "Whisper Small"],
        [
          { online: true, model: "base", fallback: true },
          "Whisper Base (respaldo)",
        ],
        [{ online: false }, "Sin servidor · Usa el teclado"],
        [{ online: true }, "Whisper (local)"],
      ]) {
        current = data;
        await openJob("VS-0123", global);
        await page.waitForFunction(
          (label) =>
            document.querySelector("#vsa-stt-model").textContent === label,
          label,
        );
        assert.ok(await el("#vsa-stt-model").isVisible());
        await closeJob();
      }
    }
    current = { online: true, model: "small" };
    await openJob("VS-0123");
    await el("#vsa-text").fill("");
    await el("#vsa-mic").click();
    await page.evaluate(() => document.querySelector("#vsa-launch").click());
    await stop();
    assert.equal(await el("#vsa-text").inputValue(), "dos cristales");
    await el("#vsa-close").click();
    await page.evaluate(() => document.querySelector("#vsa-launch").click());
    await el("#vsa-add").click();
    await stop();
    assert.equal(
      await el("#vsa-text").inputValue(),
      "dos cristales de 80 por 120",
    );
    await el("#vsa-text").fill("tres cristales de 80 por 120");
    await closeJob();
    await openJob("VS-0124", true);
    assert.ok(!(await el("#vsa-text").inputValue()).includes("cristales"));
    await el("#vsa-text").fill("Solo B");
    await closeJob();
    await openJob("VS-0123");
    assert.equal(
      await el("#vsa-text").inputValue(),
      "tres cristales de 80 por 120",
    );
    await closeJob();
  }
  assert.equal(captures, 4);
  assert.equal(sent, 0);
  await openJob("VS-0123");
  for (let i = 0; i < 7; i++) {
    await el("#vsa-text").fill("Abre el parte número " + (9100 + i));
    await el("#vsa-send").click();
  }
  assert.equal(await el("#vsa-history p").count(), 6);
  await el("#vsa-new").click();
  await page.waitForFunction(() => !document.querySelector("#vsa-text").value);
  assert.equal(await el("#vsa-history p").count(), 0);
  await closeJob();
  await openJob("VS-0124");
  assert.equal(await el("#vsa-text").inputValue(), "Solo B");
  await closeJob();

  await page.evaluate(() => {
    VSAuth.user.id = "otra-cuenta";
  });
  await openJob("VS-0124");
  assert.equal(await el("#vsa-text").inputValue(), "");
  console.log("PASS voz, confirmación, apertura y campos a 390 y 1280 px");
};
