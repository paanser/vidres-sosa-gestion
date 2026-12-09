import webPush from "web-push";
import { atomic, fail, readJSON } from "./security.js";

function vapid(env) {
  if (env.PUSH_PUBLIC_KEY && env.PUSH_PRIVATE_KEY && env.PUSH_SUBJECT)
    return {
      publicKey: env.PUSH_PUBLIC_KEY,
      privateKey: env.PUSH_PRIVATE_KEY,
      subject: env.PUSH_SUBJECT,
    };
}

function checkedEndpoint(value) {
  let url;
  if (typeof value === "string" && value.length <= 2048)
    try {
      url = new URL(value);
    } catch {}
  if (
    !url ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    !(
      url.hostname === "fcm.googleapis.com" ||
      url.hostname === "updates.push.services.mozilla.com" ||
      url.hostname === "web.push.apple.com" ||
      url.hostname.endsWith(".web.push.apple.com")
    )
  )
    fail(400, "Suscripción push no válida");
  return url.href;
}

export async function notificationsRoute(req, db, auth, env) {
  if (!["POST", "PUT", "DELETE"].includes(req.method))
    fail(405, "Método no permitido");
  const config = vapid(env),
    body = await readJSON(req, 4096);
  const endpoint = body?.endpoint ? checkedEndpoint(body.endpoint) : null;
  if (req.method === "POST") {
    const active =
      endpoint &&
      (await db
        .prepare(
          "SELECT 1 FROM push_subscriptions WHERE endpoint=? AND token_hash=?",
        )
        .bind(endpoint, auth.hash)
        .first());
    return { publicKey: config?.publicKey || null, active: Boolean(active) };
  }
  if (!endpoint) fail(400, "Falta la suscripción push");
  if (req.method === "DELETE") {
    await atomic(db, auth, [
      db
        .prepare(
          "DELETE FROM push_subscriptions WHERE endpoint=? AND token_hash=?",
        )
        .bind(endpoint, auth.hash),
    ]);
    return { ok: true };
  }
  if (!config) fail(503, "Las notificaciones aún no están disponibles");
  const { p256dh, auth: authKey } = body.keys || {};
  if (
    typeof p256dh !== "string" ||
    !/^B[A-Za-z0-9_-]{86}$/.test(p256dh) ||
    typeof authKey !== "string" ||
    !/^[A-Za-z0-9_-]{22}$/.test(authKey)
  )
    fail(400, "Claves de suscripción push no válidas");
  await atomic(db, auth, [
    db
      .prepare(
        "INSERT INTO push_subscriptions(endpoint,token_hash,p256dh,auth_key) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET token_hash=excluded.token_hash,p256dh=excluded.p256dh,auth_key=excluded.auth_key",
      )
      .bind(endpoint, auth.hash, p256dh, authKey),
  ]);
  return { ok: true };
}

export async function sendNotice(req, db, auth, env) {
  if (req.method !== "POST") fail(405, "Método no permitido");
  const { message: raw } = await readJSON(req, 4096);
  if (typeof raw !== "string") fail(400, "Escribe un aviso");
  const normalized = raw.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
  if (
    /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]|\p{Surrogate}/u.test(normalized)
  )
    fail(400, "El aviso contiene caracteres no válidos");
  const message = normalized.trim();
  if (!message || [...message].length > 200)
    fail(400, "El aviso debe tener entre 1 y 200 caracteres");

  const config = vapid(env);
  if (!config) fail(503, "Las notificaciones aún no están disponibles");
  const minute = Math.floor(Date.now() / 60000);
  const scope = "push-manual:" + minute + ":";
  await atomic(
    db,
    auth,
    [
      ["global", 30],
      ["user:" + auth.user.id, 5],
    ].map(([key, limit]) =>
      db
        .prepare(
          "INSERT INTO quotas(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN count<? THEN count+1 ELSE -1 END",
        )
        .bind(scope + key, (minute + 2) * 60000, limit),
    ),
  );

  const { total, sent } = await broadcast(
    db,
    config,
    { type: "manual-notice", message },
    AbortSignal.timeout(25000),
  );
  return { total, sent, failed: total - sent };
}

export async function notifyJobs(db, env, type, count) {
  if (!["new-jobs", "pending-invoice"].includes(type)) return;
  const config = vapid(env);
  if (!config) return;
  const { errors } = await broadcast(db, config, { type, count });
  if (errors) console.warn({ event: "push_delivery_failed", failures: errors });
}

async function broadcast(db, config, message, deadline) {
  const { results } = await db
    .prepare(
      `SELECT p.endpoint,p.token_hash,p.p256dh,p.auth_key FROM push_subscriptions p
     JOIN sessions s ON s.token_hash=p.token_hash
     JOIN users u ON u.id=s.user_id
     WHERE u.active=1 AND u.must_change=0 AND s.credential_version=u.credential_version
       AND s.last_used>?`,
    )
    .bind(new Date(Date.now() - 30 * 86400000).toISOString())
    .all();
  let sent = 0,
    errors = 0;
  const payload = JSON.stringify(message);
  for (
    let offset = 0;
    offset < results.length && !deadline?.aborted;
    offset += 6
  ) {
    const batch = await Promise.allSettled(
      results.slice(offset, offset + 6).map(async (row) => {
        const endpoint = checkedEndpoint(row.endpoint);
        const request = webPush.generateRequestDetails(
          { endpoint, keys: { p256dh: row.p256dh, auth: row.auth_key } },
          payload,
          { vapidDetails: config, TTL: 3600, urgency: "high" },
        );
        const headers = new Headers(request.headers);
        headers.delete("Content-Length");
        const response = await fetch(endpoint, {
          method: "POST",
          headers,
          body: request.body,
          redirect: "error",
          signal: deadline
            ? AbortSignal.any([deadline, AbortSignal.timeout(5000)])
            : AbortSignal.timeout(5000),
        });
        await response.body?.cancel().catch(() => {});
        if (response.ok) return true;
        if (response.status === 404 || response.status === 410) {
          await db
            .prepare(
              "DELETE FROM push_subscriptions WHERE endpoint=? AND token_hash=? AND p256dh=? AND auth_key=?",
            )
            .bind(endpoint, row.token_hash, row.p256dh, row.auth_key)
            .run();
          return false;
        }
        throw Error("El servicio push rechazó el envío");
      }),
    );
    for (const result of batch) {
      if (result.status === "rejected") errors++;
      else if (result.value) sent++;
    }
  }
  return { total: results.length, sent, errors };
}
