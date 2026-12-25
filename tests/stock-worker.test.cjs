const test = require("node:test"),
  assert = require("node:assert/strict"),
  { setup } = require("./helpers/backend.cjs");
test("Stock D1: sesión, versiones, foto privada, mantenimiento, estados e IA opcional", async (t) => {
  const worker = (await import("../worker/worker.js")).default,
    env = setup(),
    { maintenance } = await import("../worker/maintenance.js"),
    { D1Files } = await import("../worker/d1-files.js");
  delete env.FILES;
  let token;
  async function call(path, method = "GET", body, status = 200) {
    const image = Buffer.isBuffer(body);
    const r = await worker.fetch(
      new Request("https://worker.invalid" + path, {
        method,
        headers: {
          "Content-Type": image ? "image/png" : "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: image ? body : JSON.stringify(body),
      }),
      env,
    );
    const data = r.headers.get("content-type").includes("image")
      ? Buffer.from(await r.arrayBuffer())
      : await r.json();
    assert.equal(r.status, status, path + " " + JSON.stringify(data));
    return data;
  }
  const base = "/api/stock";
  await call(base, "GET", undefined, 401);
  token = (
    await call("/auth/login", "POST", {
      usuario: "pau",
      password: env.ADMIN_INITIAL_PASSWORD,
    })
  ).token;
  token = (
    await call("/auth/change-password", "POST", {
      actual: env.ADMIN_INITIAL_PASSWORD,
      password: "changed-fixture-123",
    })
  ).token;
  const input = {
    categoria: "vidrio",
    descripcion: "Float 4",
    ubicacion: "CAB-2",
  };
  await call(base, "POST", { ...input, cantidad: 0 }, 400);
  const { item } = await call(base, "POST", input, 201),
    path = base + "/" + item.id;
  assert.equal(
    (await call(base + "?q=cab-2&estado=disponible")).items.length,
    1,
  );
  await call(path, "PATCH", { revision: 1, valor_estimado: 15 });
  const photo = path + "/photo",
    bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB", "base64");
  await call(photo + "?revision=2", "PUT", Buffer.from("bad"), 415);
  await call(photo + "?revision=2", "PUT", bytes);
  env.DB.db.exec("UPDATE file_objects SET uploaded='2020-01-01'");
  await maintenance({ ...env, FILES: new D1Files(env.DB) });
  assert.deepEqual(await call(photo), bytes);
  await call(path + "/status", "PATCH", { revision: 3, estado: "reservado" });
  await call(path + "/status", "PATCH", { revision: 3, estado: "usado" }, 409);
  assert.ok(
    (await call(path + "/status", "PATCH", { revision: 4, estado: "usado" }))
      .item.used_at,
  );
  await call(photo + "?revision=5", "DELETE");
  assert.equal(
    env.DB.db.prepare("SELECT count(*) n FROM file_objects").get().n,
    0,
  );
  await call(path + "?revision=6", "DELETE");
  assert.deepEqual((await call(base)).items, []);
  const ai = "/ai/leer-retal";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const content = JSON.parse(options.body).messages[1].content;
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              fields: {
                descripcion: content.length === 1 ? "Nota" : "Foto",
                estado: "usado",
              },
            }),
          },
        },
      ],
    });
  });
  assert.deepEqual((await call(ai, "POST", { note: "Float" })).fields, {
    descripcion: "Nota",
  });
  assert.equal(
    (
      await call(ai, "POST", {
        image: "data:image/png;base64," + bytes.toString("base64"),
      })
    ).fields.descripcion,
    "Foto",
  );
  delete env.OPENAI_API_KEY;
  await call(ai, "POST", { note: "Float" }, 503);
});
