import { Buffer } from "node:buffer";
import { D1Files } from "./d1-files.js";
import { vocabulary, audioFormat, speechInput } from "./ai.js";
import { readBytes } from "./security.js";
export function expireAudio(db, now) {
  return db
    .prepare(
      "DELETE FROM file_objects WHERE key IN (SELECT 'ai-job/'||id FROM ai_jobs WHERE expires<=? AND audio='external')",
    )
    .bind(now);
}
import { atomic, equal, fail, digest, text, readJSON } from "./security.js";
// Solo la huella pública del secreto aleatorio. La clave permanece protegida por Windows.
const agentFingerprint =
  "c97b2242367d8b1c54adb6fbbc2dbc9c5d25e5c97855944623e4a77c7e1434df";
function modelInfo(body) {
  const name = body.model === "turbo" ? "large-v3-turbo" : body.model;
  const model =
    typeof name === "string" &&
    /^(tiny|base|small|medium|large(?:-v[123])?|large-v3-turbo|distil-large-v[23])$/.test(
      name,
    )
      ? name
      : "";
  return { model, fallback: !!model && body.fallback === true };
}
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
    const { model, fallback } = modelInfo(
      req.body ? await readJSON(req, 512) : {},
    );
    const [, , , lease] = await db.batch([
      db
        .prepare(
          "INSERT INTO voice_heartbeat(id,seen,model,fallback) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen,model=excluded.model,fallback=excluded.fallback WHERE seen<? OR model IS NOT excluded.model OR fallback<>excluded.fallback",
        )
        .bind(now, model, Number(fallback), now - 20000),
      expireAudio(db, now),
      db.prepare("DELETE FROM ai_jobs WHERE expires<=?").bind(now),
      db
        .prepare(
          "UPDATE ai_jobs SET status='running' WHERE id=(SELECT id FROM ai_jobs WHERE status='pending' AND expires>? ORDER BY expires LIMIT 1) RETURNING id,audio,note",
        )
        .bind(now),
    ]);
    const job = lease.results[0] || null;
    if (job?.audio === "external") {
      const store = new D1Files(db),
        key = "ai-job/" + job.id;
      try {
        const file = await store.get(key);
        if (!file) fail(404, "Audio caducado");
        job.audio = Buffer.from(
          await new Response(file.body).arrayBuffer(),
        ).toString("base64");
      } finally {
        await store.delete(key);
      }
    }
    if (job?.audio)
      await db
        .prepare("UPDATE ai_jobs SET audio=NULL WHERE id=?")
        .bind(job.id)
        .run();
    return { job };
  }
  const id = path.match(/^\/agent\/ai-jobs\/([a-f0-9-]{36})\/result$/)?.[1];
  if (!id) fail(404, "Ruta de agente desconocida");
  const row = await db
    .prepare(
      "SELECT note FROM ai_jobs WHERE id=? AND status='running' AND expires>?",
    )
    .bind(id, now)
    .first();
  if (!row) fail(404, "Dictado caducado");
  const tts = row.note?.startsWith('{"kind":"tts",');
  const body = await readJSON(req, tts ? 270000 : 32000);
  if (tts && !body.failed) {
    if (typeof body.audio !== "string" || body.mime !== "audio/mpeg")
      fail(400, "MP3 no válido");
    const bytes = Buffer.from(body.audio, "base64");
    if (
      bytes.length < 32 ||
      bytes.length > 200000 ||
      bytes.toString("base64") !== body.audio ||
      !(
        bytes.toString("ascii", 0, 3) === "ID3" ||
        (bytes[0] === 255 && (bytes[1] & 224) === 224)
      )
    )
      fail(400, "MP3 no válido");
  }
  const result = body.failed
    ? null
    : tts
      ? { audio: body.audio, mime: body.mime }
      : {
          ...modelInfo(body),
          transcript: text(body.transcript, 6000, 1),
          fields: {},
          reviewRequired: true,
        };
  if (result && !tts)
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
  const heartbeat = await db
    .prepare("SELECT model,fallback FROM voice_heartbeat WHERE seen>?")
    .bind(now - 45000)
    .first();
  const online = !!heartbeat;
  if (path === "/ai/voz" && req.method === "GET")
    return {
      online,
      model: heartbeat?.model || "",
      fallback: !!heartbeat?.fallback,
    };
  if (req.method !== "POST") fail(405, "Método no permitido");
  if (!online)
    return {
      offline: true,
      error:
        "Servidor de voz del taller apagado. Usa el micrófono del teclado del móvil.",
    };
  const id = crypto.randomUUID(),
    tts = path === "/ai/speak",
    audio = path === "/ai/voz";
  let note = null,
    encoded = null,
    external;
  if (path === "/ai/transcribe") {
    const bytes = await readBytes(req, 2500000);
    const ext = audioFormat(bytes, req.headers.get("Content-Type"));
    note = JSON.stringify({
      kind: "stt",
      ext,
      vocabulary: await vocabulary(db),
    });
    if (bytes.length > 1125000) {
      external = bytes;
      encoded = "external";
    } else encoded = Buffer.from(bytes).toString("base64");
  } else if (tts)
    note = JSON.stringify({
      kind: "tts",
      text: speechInput((await readJSON(req, 2048)).text),
    });
  else {
    const b = await readJSON(req, audio ? 1050000 : 12000);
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
    encoded = audio ? b.audio : null;
    note = audio
      ? null
      : JSON.stringify({ kind: "legacy", text: text(b.text, 2000, 5) });
  }
  const store = new D1Files(db),
    key = "ai-job/" + id;
  if (external) await store.put(key, external);
  try {
    const [, saved] = await atomic(db, auth, [
      db
        .prepare(
          "INSERT INTO ai_jobs(id,user_id,expires,status,audio,note) SELECT ?,?,?,'pending',?,? WHERE (SELECT COUNT(*) FROM ai_jobs WHERE user_id=? AND expires>? AND status IN ('pending','running'))<3 AND (SELECT COUNT(*) FROM ai_jobs WHERE expires>? AND status IN ('pending','running'))<12",
        )
        .bind(
          id,
          user,
          now + (tts ? 45000 : 90000),
          encoded,
          note,
          user,
          now,
          now,
        ),
    ]);
    if (!saved.meta.changes)
      fail(429, "Hay dictados pendientes. Prueba en unos segundos.");
  } catch (e) {
    if (external) await store.delete(key);
    throw e;
  }
  return { jobId: id, status: "pending" };
}
