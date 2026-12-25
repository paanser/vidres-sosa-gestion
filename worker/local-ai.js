import { atomic, equal, fail, digest, text, readJSON } from "./security.js";
// Solo la huella pública del secreto aleatorio. La clave permanece protegida por Windows.
const agentFingerprint =
  "c97b2242367d8b1c54adb6fbbc2dbc9c5d25e5c97855944623e4a77c7e1434df";
export async function agent(req, db, path, env) {
  const secret = req.headers
    .get("Authorization")
    ?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (
    req.method !== "POST" ||
    !secret ||
    !equal(await digest(secret), env.LOCAL_AI_AGENT_SHA256 || agentFingerprint)
  )
    fail(401, "Agente no autorizado");
  const now = Date.now();
  if (path === "/agent/ai-jobs/claim") {
    const [, , lease] = await db.batch([
      db
        .prepare(
          "INSERT INTO voice_heartbeat VALUES(1,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen WHERE seen<?",
        )
        .bind(now, now - 12000),
      db.prepare("DELETE FROM ai_jobs WHERE expires<=?").bind(now),
      db
        .prepare(
          "UPDATE ai_jobs SET status='running' WHERE id=(SELECT id FROM ai_jobs WHERE status='pending' AND expires>? ORDER BY expires LIMIT 1) RETURNING id,audio,note",
        )
        .bind(now),
    ]);
    return { job: lease.results[0] || null };
  }
  const id = path.match(/^\/agent\/ai-jobs\/([a-f0-9-]{36})\/result$/)?.[1];
  if (!id) fail(404, "Ruta de agente desconocida");
  const body = await readJSON(req, 16000);
  const result = body.failed
    ? null
    : {
        transcript: text(body.transcript, 2000, 1),
        fields: {},
        reviewRequired: true,
      };
  if (result)
    for (const k of [
      "cliente",
      "descripcion",
      "direccion",
      "fecha",
      "notas",
      "responsable",
    ]) {
      const v = body.fields?.[k];
      if (typeof v === "string" && v.trim() && v.length <= 500)
        result.fields[k] = v.trim();
    }
  const saved = await db
    .prepare(
      "UPDATE ai_jobs SET result=?,audio=NULL,note=NULL,status=? WHERE id=? AND status='running' AND expires>?",
    )
    .bind(
      result ? JSON.stringify(result) : null,
      result ? "done" : "failed",
      id,
      now,
    )
    .run();
  if (!saved.meta.changes) fail(404, "Dictado caducado");
  return { ok: true };
}
export async function voice(req, db, auth, path) {
  const now = Date.now(),
    user = auth.user.id;
  if (path.startsWith("/ai/jobs/") && req.method === "GET") {
    const job = await db
      .prepare(
        "SELECT status,result FROM ai_jobs WHERE id=? AND user_id=? AND expires>?",
      )
      .bind(path.slice(9), user, now)
      .first();
    if (!job) fail(404, "Dictado no disponible");
    return {
      status: job.status,
      result: job.result ? JSON.parse(job.result) : null,
    };
  }
  const online = !!(await db
    .prepare("SELECT 1 FROM voice_heartbeat WHERE seen>?")
    .bind(now - 30000)
    .first());
  if (path === "/ai/voz" && req.method === "GET") return { online };
  if (req.method !== "POST") fail(405, "Método no permitido");
  if (!online)
    fail(503, "Servidor local desconectado. Usa el dictado del teclado.");
  const audio = path === "/ai/voz",
    b = await readJSON(req, audio ? 1050000 : 12000);
  if (audio) {
    if (
      typeof b.audio !== "string" ||
      b.audio.length < 16 ||
      b.audio.length > 1048576 ||
      b.audio.length % 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(b.audio)
    )
      fail(400, "Audio no válido");
    const head = atob(b.audio.slice(0, 16));
    if (
      !head.startsWith("\x1a\x45\xdf\xa3") &&
      !head.startsWith("OggS") &&
      !head.startsWith("RIFF") &&
      head.slice(4, 8) !== "ftyp"
    )
      fail(415, "Formato no admitido");
  }
  const id = crypto.randomUUID();
  const [, saved] = await atomic(db, auth, [
    db
      .prepare(
        "INSERT INTO ai_jobs(id,user_id,expires,status,audio,note) SELECT ?,?,?,'pending',?,? WHERE (SELECT COUNT(*) FROM ai_jobs WHERE user_id=? AND expires>? AND status IN ('pending','running'))<2 AND (SELECT COUNT(*) FROM ai_jobs WHERE expires>? AND status IN ('pending','running'))<12",
      )
      .bind(
        id,
        user,
        now + 90000,
        audio ? b.audio : null,
        audio ? null : text(b.text, 2000, 5),
        user,
        now,
        now,
      ),
  ]);
  if (!saved.meta.changes)
    fail(429, "Hay dictados pendientes. Prueba en unos segundos.");
  return { jobId: id, status: "pending" };
}
