const assert = require("node:assert/strict");
if (require.main === module) {
  process.env.ASSISTANT_ONLY = "1";
  require("./check-browser.cjs");
}
module.exports = async (page) => {
  page.setDefaultTimeout(5000);
  const el = (s) => page.locator(s),
    click = (s) => el(s).click(),
    ask = async (text) => {
      await el("#vsa-text").fill(text);
      await click("#vsa-send");
    };
  await page.evaluate(() => {
    window.spoken = [];
    speechSynthesis.getVoices = () => [{ lang: "es-ES", localService: true }];
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    speechSynthesis.speak = (u) => spoken.push(u.text);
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
    navigator.mediaDevices.getUserMedia = async () => {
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
    () => !document.querySelector("#vsa-stop").disabled,
  );
  await page.waitForTimeout(600);
  await click("#vsa-stop");
  await el("#vsa-actions button").waitFor();
  assert.match(await el("#vsa-out").innerText(), /600123456/);
  assert.ok(await page.evaluate(() => !spoken.join("").includes("600123456")));
  await click("#vsa-stop-speech");
  await click("#vsa-close");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await click("#vsa-launch");
    await ask("nuevo parte cliente Ana, trabajo cambiar cristal");
    assert.match(await el("#vsa-out").innerText(), /Ana/);
    assert.ok(
      await el("#vs-assistant-dialog").evaluate(
        (d) => d.scrollWidth <= d.clientWidth + 1,
      ),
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
  assert.ok(await el("#vsa-out").innerText());
  console.log("PASS asistente global y voz local");
};
