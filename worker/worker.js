import { agent, voice } from "./local-ai.js";
import { stockRoute } from "./stock.js";
import {
  authenticate,
  atomic,
  fail,
  readBytes,
  readJSON,
  digest,
} from "./security.js";
import { login, authRoute, usersRoute } from "./auth.js";
import {
  state,
  saveState,
  filesRoute,
  productPhotosRoute,
  importsRoute,
  reserveQuoteNumber,
} from "./data.js";
import { D1Files } from "./d1-files.js";
import { maintenance } from "./maintenance.js";
import {
  audioFormat,
  speechInput,
  vocabulary,
  transcribeAudio,
  speakReply,
  interpretAssistant,
  readMeasurePhoto,
  readStockPhoto,
} from "./ai.js";
import { facturadirectaRoute } from "./facturadirecta.js";
import { notificationsRoute, notifyJobs, sendNotice } from "./notifications.js";
export default {
  async scheduled(controller, env, ctx) {
    const db = env.DB?.withSession
      ? env.DB.withSession("first-primary")
      : env.DB;
    ctx.waitUntil(maintenance({ ...env, FILES: env.FILES || new D1Files(db) }));
  },
  async fetch(req, env, ctx) {
    const origin = req.headers.get("Origin"),
      allowed = env.ALLOWED_ORIGIN || "https://paanser.github.io";
    const headers = {
      ...(origin === allowed ? { "Access-Control-Allow-Origin": allowed } : {}),
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "Authorization, Content-Type, X-File-Metadata",
      "Access-Control-Expose-Headers": "Content-Disposition",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      Vary: "Origin",
    };
    const json = (data, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: {
          ...headers,
          "Content-Type": "application/json;charset=utf-8",
        },
      });
    if (origin && origin !== allowed)
      return json({ error: "Origen no permitido" }, 403);
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    try {
      if (!env.DB) fail(503, "Servidor sin configurar");
      // Primary reads make revocation visible immediately even with D1 read replication enabled.
      const db = env.DB.withSession
        ? env.DB.withSession("first-primary")
        : env.DB;
      const pathname = new URL(req.url).pathname;
      const path = pathname.replace(/\/$/, "") || "/";
      if (path === "/auth/login" && req.method === "POST")
        return json(await login(req, db, env));
      if (path.startsWith("/agent/ai-jobs/"))
        return json(await agent(req, db, path, env));
      const auth = await authenticate(req, db);
      const authResponse = await authRoute(req, db, auth, path, env);
      if (authResponse) return json(authResponse);
      if (auth.user.must_change)
        fail(403, "Debes cambiar tu contraseña antes de continuar");
      if (path.startsWith("/admin/users")) {
        const r = await usersRoute(req, db, auth, path, env);
        if (r) return json(r);
      }
      if (path.startsWith("/admin/imports")) {
        const r = await importsRoute(req, db, auth, path);
        if (r) return json(r);
      }
      if (
        path === "/api/preferences/home" ||
        path === "/api/preferences/home/floating"
      ) {
        const floating = path.endsWith("/floating");
        if (!floating && req.method === "GET") {
          const row = await db
            .prepare("SELECT data FROM user_home_preferences WHERE user_id=?")
            .bind(auth.user.id)
            .first();
          return json({ home: row ? JSON.parse(row.data) : null });
        }
        if (req.method === "PUT") {
          const body = await readJSON(req);
          const blocks = ["summary", "jobs", "notes", "followups"];
          const allowed = floating
            ? [
                "crear",
                "parte",
                "presupuesto",
                "nota",
                "medicion",
                "personalizar",
              ]
            : blocks;
          const selected = floating ? body?.floating : body?.blocks;
          if (
            !Array.isArray(selected) ||
            selected.length > allowed.length ||
            selected.some((key) => !allowed.includes(key)) ||
            new Set(selected).size !== selected.length ||
            (!floating && !["dashboard", "calendar"].includes(body.view))
          )
            fail(400, "Preferencias de inicio no válidas");
          const update = floating
            ? { floating: selected }
            : { view: body.view, blocks: selected };
          const initial = floating
            ? { view: "dashboard", blocks, ...update }
            : update;
          const [, saved] = await atomic(db, auth, [
            db
              .prepare(
                "INSERT INTO user_home_preferences(user_id,data) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET data=json_patch(user_home_preferences.data,?) RETURNING data",
              )
              .bind(
                auth.user.id,
                JSON.stringify(initial),
                JSON.stringify(update),
              ),
          ]);
          return json({ home: JSON.parse(saved.results[0].data) });
        }
        fail(405, "Método no permitido");
      }
      if (path === "/api/users" && req.method === "GET") {
        const { results } = await db
          .prepare(
            "SELECT id, name AS nombre FROM users WHERE active=1 ORDER BY name, id",
          )
          .all();
        return json({ users: results });
      }
      if (path === "/api/quote-number" && req.method === "POST")
        return json(await reserveQuoteNumber(req, db, auth));
      if (
        path === "/api/facturadirecta/connection" ||
        path.startsWith("/api/facturadirecta/quotes/")
      )
        return json(await facturadirectaRoute(req, db, auth, env, path));
      if (pathname === "/notifications/send")
        return json(await sendNotice(req, db, auth, env));
      if (path === "/notifications")
        return json(await notificationsRoute(req, db, auth, env));
      if (path === "/api/state") {
        if (req.method === "GET") return json(await state(db));
        if (req.method === "PUT") {
          return json(
            await saveState(
              req,
              db,
              auth,
              ctx &&
                ((type, count) => {
                  ctx.waitUntil(
                    notifyJobs(db, env, type, count).catch(() =>
                      console.warn({ event: "push_broadcast_failed" }),
                    ),
                  );
                }),
            ),
          );
        }
      }
      const photos =
        path === "/api/product-photos" ||
        path.startsWith("/api/product-photos/");
      const stock = path === "/api/stock" || path.startsWith("/api/stock/");
      if (stock || photos || path.startsWith("/api/files")) {
        const storageEnv = { ...env, FILES: env.FILES || new D1Files(db) };
        const r = stock
          ? await stockRoute(req, storageEnv.FILES, db, auth, path)
          : await (photos ? productPhotosRoute : filesRoute)(
              req,
              storageEnv,
              db,
              auth,
              path,
            );
        if (r instanceof Response) {
          const h = new Headers(r.headers);
          for (const [k, v] of Object.entries(headers)) h.set(k, v);
          return new Response(r.body, { status: r.status, headers: h });
        }
        if (r) return json(r, stock && req.method === "POST" ? 201 : 200);
      }
      const reserveAiQuota = async (minutePrefix, minuteLimit) => {
        const now = Date.now(),
          minute = Math.floor(now / 60000),
          month = new Date(now).toISOString().slice(0, 7);
        const keys = [
          [
            minutePrefix +
              minute +
              ":" +
              (await digest(req.headers.get("CF-Connecting-IP") || "sin-ip")),
            minuteLimit,
            now + 120000,
          ],
          ["ai-month:" + month, 2000, now + 3456000000],
        ];
        // A failed quota reservation rolls back the entire transaction, before calling OpenAI.
        await atomic(
          db,
          auth,
          keys.map(([key, max, expires]) =>
            db
              .prepare(
                `INSERT INTO quotas(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN count<? THEN count+1 ELSE -1 END`,
              )
              .bind(key, expires, max),
          ),
        );
      };
      if (
        path === "/ai/voz" ||
        path.startsWith("/ai/jobs/") ||
        path === "/ai/interpretar" ||
        path === "/"
      )
        return json(
          await voice(req, db, auth, path),
          req.method === "POST" ? 202 : 200,
        );
      const stockAI = path === "/ai/leer-retal";
      if ((stockAI || path === "/ai/leer-medidas") && req.method === "POST") {
        if (!env.OPENAI_API_KEY) fail(503, "La IA no está configurada");
        const b = await readJSON(req, stockAI ? 2_700_000 : 2_200_000);
        const image = typeof b?.image === "string" ? b.image : "";
        if (
          stockAI &&
          (!b ||
            (b.note != null &&
              (typeof b.note !== "string" || b.note.length > 300)))
        )
          fail(400, "Nota no válida");
        if (!stockAI || image) {
          const match =
            image.length <= (stockAI ? 2666668 : 2_050_000)
              ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
                  image,
                )
              : null;
          if (!match) fail(400, "Imagen no válida para lectura con IA");
          const mime = match[1];
          const b64 = match[2];
          if (
            stockAI &&
            (b64.length % 4 ||
              b64.length * 0.75 -
                (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0) >
                2000000)
          )
            fail(400, "Imagen no válida");
          let head = "";
          try {
            head = atob(b64.slice(0, 24));
          } catch {
            fail(400, "Imagen no válida para lectura con IA");
          }
          const bytes = Array.from(head, (c) => c.charCodeAt(0));
          const validSignature =
            (mime === "image/jpeg" &&
              bytes[0] === 0xff &&
              bytes[1] === 0xd8 &&
              bytes[2] === 0xff) ||
            (mime === "image/png" &&
              bytes[0] === 0x89 &&
              bytes[1] === 0x50 &&
              bytes[2] === 0x4e &&
              bytes[3] === 0x47 &&
              bytes[4] === 0x0d &&
              bytes[5] === 0x0a &&
              bytes[6] === 0x1a &&
              bytes[7] === 0x0a) ||
            (mime === "image/webp" &&
              head.slice(0, 4) === "RIFF" &&
              head.slice(8, 12) === "WEBP");
          if (!validSignature)
            fail(400, "El contenido de la imagen no coincide con su formato");
        }
        const note =
          typeof b.note === "string"
            ? b.note
                .replace(/\u0000/g, "")
                .trim()
                .slice(0, stockAI ? 300 : 200)
            : "";
        if (stockAI) {
          if (!image && !note) fail(400, "Añade foto o nota");
          await reserveAiQuota("ai-stock-minute:", 6);
          return json(await readStockPhoto(image, note, env));
        }
        await reserveAiQuota("ai-vision-minute:", 6);
        return json(await readMeasurePhoto(image, note, env));
      }
      if (path === "/ai/transcribe" || path === "/ai/speak") {
        if (req.method !== "POST") fail(405, "Método no permitido");
        if (!["administrador", "empleado"].includes(auth.user.role))
          fail(403, "Acceso denegado");
        if (!env.OPENAI_API_KEY) fail(503, "Voz no configurada");
        if (path === "/ai/transcribe") {
          const bytes = await readBytes(req, 2500000);
          const ext = audioFormat(bytes, req.headers.get("Content-Type"));
          await reserveAiQuota("ai-transcribe-minute:", 8);
          return json(
            await transcribeAudio(env, bytes, ext, await vocabulary(db)),
          );
        }
        const input = speechInput((await readJSON(req, 2048)).text);
        await reserveAiQuota("ai-speak-minute:", 12);
        return new Response(await speakReply(env, input), {
          headers: { ...headers, "Content-Type": "audio/mpeg" },
        });
      }
      if (path === "/ai/assistant") {
        if (req.method !== "POST") fail(405, "Método no permitido");
        const b = await readJSON(req, 32000);
        const text = typeof b?.text === "string" ? b.text.trim() : "";
        if (!text || text.length > 6000) fail(400, "Consulta no válida");
        const rawContext =
          b?.context &&
          typeof b.context === "object" &&
          !Array.isArray(b.context)
            ? b.context
            : {};
        const context = {
          page:
            typeof rawContext.page === "string"
              ? rawContext.page.trim().toLowerCase().slice(0, 40)
              : "",
          dialog:
            typeof rawContext.dialog === "string"
              ? rawContext.dialog.trim().toLowerCase().slice(0, 60)
              : "",
        };
        if (!["administrador", "empleado"].includes(auth.user.role))
          fail(403, "Acceso denegado");
        const draft = rawContext.draft;
        if (draft && typeof draft === "object" && !Array.isArray(draft)) {
          context.draft = Object.fromEntries(
            [
              "cliente",
              "direccion",
              "descripcion",
              "notas",
              "responsable",
              "fecha",
            ]
              .filter((k) => typeof draft[k] === "string")
              .map((k) => [k, draft[k].slice(0, 320)]),
          );
        }
        // Sin clave de Gemini no se gasta cuota: el navegador usa su motor local.
        if (env.GEMINI_API_KEY)
          await reserveAiQuota("ai-assistant-minute:", 12);
        if (env.GEMINI_API_KEY) context.vocabulary = await vocabulary(db);
        return json(await interpretAssistant(text, context, env));
      }
      return json({ error: "Ruta o método no permitido" }, 404);
    } catch (error) {
      let status = error.status || 500,
        message = error.status
          ? error.message
          : "No se pudo completar la operación";
      const codes = [
        [
          "STORAGE_FULL",
          507,
          "El espacio de archivos está lleno. Exporta una copia y elimina adjuntos que ya no necesites.",
        ],
        [
          "FILE_CONFLICT",
          409,
          "El archivo ha cambiado. Recarga antes de guardar",
        ],
        ["AUTH_REQUIRED", 401, "Inicia sesión para continuar"],
        [
          "PASSWORD_CHANGE_REQUIRED",
          403,
          "Debes cambiar tu contraseña antes de continuar",
        ],
        [
          "ADMIN_REQUIRED",
          403,
          "Solo un administrador puede gestionar usuarios",
        ],
        [
          "LAST_ADMIN",
          409,
          "No puedes eliminar ni desactivar al último administrador",
        ],
        [
          "REVISION_CONFLICT",
          409,
          "Otro dispositivo ha modificado los datos. Recarga antes de guardar; conserva tu formulario.",
        ],
        ["IMPORT_CLOSED", 409, "La importación ya está cerrada"],
        ["users.username", 409, "Ese usuario ya existe"],
        [
          "quotas.count",
          429,
          "Límite de solicitudes alcanzado. Espera antes de reintentar",
        ],
        [
          "count>=0",
          429,
          "Límite de solicitudes alcanzado. Espera antes de reintentar",
        ],
      ];
      for (const [code, s, m] of codes)
        if (String(error.message).includes(code)) {
          status = s;
          message = m;
          break;
        }
      if (String(error.message).includes("invalid-file-write")) {
        status = 409;
        message = "El archivo ha cambiado. Recarga antes de guardar";
      }
      return json({ error: message }, status);
    }
  },
};
