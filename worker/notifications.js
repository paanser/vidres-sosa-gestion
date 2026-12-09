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

function validSubscriptionKeys(p256dh, authKey) {
  return (
    typeof p256dh === "string" &&
    /^B[A-Za-z0-9_-]{86}$/.test(p256dh) &&
    typeof authKey === "string" &&
    /^[A-Za-z0-9_-]{22}$/.test(authKey)
  );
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
  if (!validSubscriptionKeys(p256dh, authKey))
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

  return broadcast(
    db,
    config,
    { type: "manual-notice", message },
    AbortSignal.timeout(25000),
  );
}

export async function notifyJobs(db, env, type, count) {
  if (!["new-jobs", "pending-invoice"].includes(type)) return;
  const config = vapid(env);
  if (!config) return;
  const result = await broadcast(db, config, { type, count });
  if (result.failed) console.warn({ event: "push_delivery_failed", ...result });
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
  let sent = 0;
  let offset = 0;
  const counts = new Map();
  const payload = JSON.stringify(message);
  for (; offset < results.length && !deadline?.aborted; offset += 6) {
    const batch = await Promise.allSettled(
      results
        .slice(offset, offset + 6)
        .map((row) => deliver(db, config, payload, row, deadline)),
    );
    for (const result of batch) {
      const code = result.status === "fulfilled" ? result.value : "unknown";
      if (code === null) sent++;
      else counts.set(code, (counts.get(code) || 0) + 1);
    }
  }
  if (offset < results.length)
    counts.set("not_attempted_deadline", results.length - offset);
  const reasons = [...counts].sort().map(([code, count]) => ({ code, count }));
  return {
    total: results.length,
    sent,
    failed: results.length - sent,
    reasons,
  };
}

async function deliver(db, config, payload, row, deadline) {
  let endpoint;
  try {
    endpoint = checkedEndpoint(row.endpoint);
    if (!validSubscriptionKeys(row.p256dh, row.auth_key))
      return "invalid_subscription";
  } catch {
    return "invalid_subscription";
  }

  let headers, body;
  try {
    const request = webPush.generateRequestDetails(
      { endpoint, keys: { p256dh: row.p256dh, auth: row.auth_key } },
      payload,
      { vapidDetails: config, TTL: 3600, urgency: "high" },
    );
    headers = new Headers(request.headers);
    headers.delete("Content-Length");
    body = request.body;
  } catch {
    return "request_build";
  }

  let signal;
  try {
    const timeout = AbortSignal.timeout(5000);
    signal = deadline ? AbortSignal.any([deadline, timeout]) : timeout;
  } catch {
    return "signal_unsupported";
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body,
      // Workers requires fetch_redirect_error for "error". Never forward push
      // credentials or encrypted content to a redirected destination.
      redirect: "manual",
      signal,
    });
  } catch (error) {
    return signal.aborted || error?.name === "TimeoutError"
      ? "timeout"
      : "network";
  }
  const status = response.status;
  try {
    // Cleanup of the response stream must not hide a provider status.
    await response.body?.cancel();
  } catch {}
  if (status >= 200 && status < 300) return null;
  if (status === 404 || status === 410) {
    try {
      await db
        .prepare(
          "DELETE FROM push_subscriptions WHERE endpoint=? AND token_hash=? AND p256dh=? AND auth_key=?",
        )
        .bind(endpoint, row.token_hash, row.p256dh, row.auth_key)
        .run();
    } catch {
      return "cleanup_failed";
    }
  }
  if ([400, 401, 403, 404, 410, 429].includes(status)) return "http_" + status;
  return status >= 500 && status < 600 ? "http_5xx" : "http_other";
}
