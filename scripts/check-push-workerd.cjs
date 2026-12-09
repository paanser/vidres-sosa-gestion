const assert = require("node:assert/strict");
const { createECDH, randomBytes } = require("node:crypto");
const { build } = require("esbuild");
const { Miniflare, convertV4MiniflareOptions } = require("miniflare");
const ece = require("http_ece");
const webPush = require("web-push");

async function main() {
  const keys = webPush.generateVAPIDKeys();
  const client = createECDH("prime256v1");
  const p256dh = client.generateKeys().toString("base64url");
  const auth = randomBytes(16).toString("base64url");
  const endpoint = "https://fcm.googleapis.com/workerd-test";
  const redirectEndpoint = endpoint + "-redirect";
  const authId = "test-session";
  const outbound = [];
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { notifyJobs, sendNotice } from "./worker/notifications.js";
        export default {
          async fetch(req, env) {
            const type = new URL(req.url).pathname.slice(1);
            if (type === "manual") {
              return Response.json(await sendNotice(req, env.DB,
                { hash: env.TEST_SESSION, user: { id: "test-user" } }, env));
            }
            await notifyJobs(env.DB, env, type, 1);
            return new Response(null, { status: 204 });
          },
        };`,
    },
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire("/push-test.mjs");',
    },
  });
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: outputFiles[0].text,
      compatibilityDate: "2026-11-04",
      compatibilityFlags: ["nodejs_compat"],
      d1Databases: ["DB"],
      bindings: {
        PUSH_PUBLIC_KEY: keys.publicKey,
        PUSH_PRIVATE_KEY: keys.privateKey,
        PUSH_SUBJECT: "mailto:push@example.com",
        TEST_SESSION: authId,
      },
      outboundService: async (req) => {
        if (![endpoint, redirectEndpoint].includes(req.url))
          throw Error("El Worker intentó seguir una redirección");
        assert.equal(req.method, "POST");
        assert.equal(req.headers.get("content-encoding"), "aes128gcm");
        assert.match(req.headers.get("authorization"), /^vapid t=/);
        const payload = JSON.parse(
          ece
            .decrypt(Buffer.from(await req.arrayBuffer()), {
              version: "aes128gcm",
              privateKey: client,
              authSecret: auth,
            })
            .toString("utf8"),
        );
        outbound.push({
          path: new URL(req.url).pathname,
          type: payload.type,
          payload,
        });
        if (req.url === redirectEndpoint)
          return new Response(null, {
            status: 307,
            headers: { Location: "https://example.invalid/never-follow" },
          });
        return new Response("accepted", { status: 201 });
      },
    }),
  );
  try {
    const db = await miniflare.getD1Database("DB");
    await db.batch(
      [
        "CREATE TABLE users (id TEXT, active INTEGER, must_change INTEGER, credential_version INTEGER)",
        "CREATE TABLE sessions (token_hash TEXT, user_id TEXT, credential_version INTEGER, last_used TEXT)",
        "CREATE TABLE push_subscriptions (endpoint TEXT, token_hash TEXT, p256dh TEXT, auth_key TEXT)",
        "CREATE TABLE mutation_guards (id TEXT, token_hash TEXT, revision INTEGER, admin_only INTEGER, allow_change INTEGER, import_id TEXT)",
        "CREATE TABLE quotas (key TEXT PRIMARY KEY, count INTEGER, expires_at INTEGER)",
        "INSERT INTO users VALUES ('test-user',1,0,1)",
      ].map((sql) => db.prepare(sql)),
    );
    await db
      .prepare("INSERT INTO sessions VALUES (?,'test-user',1,?)")
      .bind(authId, new Date().toISOString())
      .run();
    for (const address of [endpoint, redirectEndpoint])
      await db
        .prepare("INSERT INTO push_subscriptions VALUES (?,?,?,?)")
        .bind(address, authId, p256dh, auth)
        .run();

    const app = "http://localhost/";
    const message = "Làmina de prova 📦";
    const response = await miniflare.dispatchFetch(app + "manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      total: 2,
      sent: 1,
      failed: 1,
      reasons: [{ code: "http_other", count: 1 }],
    });
    for (const type of ["new-jobs", "pending-invoice"]) {
      const response = await miniflare.dispatchFetch(app + type);
      assert.equal(response.status, 204);
    }
    const accepted = outbound.filter(({ path }) => path === "/workerd-test");
    assert.deepEqual(
      accepted.map(({ payload }) => payload),
      [
        { type: "manual-notice", message },
        { type: "new-jobs", count: 1 },
        { type: "pending-invoice", count: 1 },
      ],
    );
    assert.equal(outbound.length, 6);
    console.log(
      "workerd: cifrado, aceptación del proveedor simulado y redirecciones verificados",
    );
  } finally {
    await miniflare.dispose();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
