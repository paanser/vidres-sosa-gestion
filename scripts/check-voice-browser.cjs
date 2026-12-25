const assert = require("node:assert/strict");
if (require.main === module) {
  process.env.VOICE_ONLY = "1";
  require("./check-browser.cjs");
}
module.exports = async (page) => {
  page.setDefaultTimeout(5000);
  const el = (s) => page.locator(s);
  await el('#nav [data-page="trabajos"]').click();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await el("[data-voice-job]").click();
    await el("#voice-transcript").fill(
      "Cliente Ana, trabajo cambiar cristal, dirección calle Mayor 15, estado Finalizado",
    );
    await page.evaluate(() => (window.probarPregunta = true));
    await el("#voice-apply").click();
    await el("#vs-question [data-question-accept]").waitFor();
    assert.equal(await el("#form [name=cliente]").inputValue(), "");
    await el("#vs-question [data-question-accept]").click();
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
    await el("#voice-transcript").fill("Abre el parte número 999999");
    await el("#voice-ai").click();
    assert.match(await el("#voice-message").innerText(), /accesible/);
    await el("#cancel").click();
  }
  await page.evaluate(() => {
    window.probarPregunta = false;
    vidresGetJobs().push({
      id: "VS-0123",
      cliente: "Voz prueba",
      descripcion: "vidrio",
      estado: "Pendiente",
    });
  });
  await el("[data-voice-job]").click();
  let online = false,
    uploaded = false;
  await page.route("**/ai/voz", (route) => {
    if (route.request().method() === "POST") {
      const audio = Buffer.from(route.request().postDataJSON().audio, "base64");
      uploaded = audio.length > 16;
      return route.fulfill({ status: 202, json: { jobId: "simulado" } });
    }
    return route.fulfill({ json: { online } });
  });
  await page.route("**/ai/jobs/simulado", (route) =>
    route.fulfill({
      json: {
        status: "done",
        result: { transcript: "Abre el parte número 123.", fields: {} },
      },
    }),
  );
  await el("#voice-start").click();
  await page.waitForFunction(() =>
    document.querySelector("#voice-message").innerText.includes("desconectado"),
  );
  online = true;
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
  await el("#voice-start").click();
  await page.waitForFunction(
    () => !document.querySelector("#voice-stop").disabled,
  );
  await page.waitForTimeout(600);
  await el("#voice-stop").click();
  await page.waitForFunction(() =>
    document.querySelector("#voice-transcript").value.includes("123"),
  );
  assert.ok(uploaded);
  await el("#voice-ai").click();
  await page.waitForFunction(
    () => document.querySelector("#form [name=cliente]").value === "Voz prueba",
  );
  console.log("PASS voz, confirmación, apertura y campos a 390 y 1280 px");
};
