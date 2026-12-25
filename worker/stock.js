import { atomic, audit, fail, readJSON } from "./security.js";
import { readPhoto } from "./data.js";
const fields = [
  "categoria",
  "descripcion",
  "grosor_o_serie",
  "ancho_mm",
  "alto_mm",
  "acabado_color",
  "cantidad",
  "valor_estimado",
  "ubicacion",
  "notas",
];
const projection =
  "id," +
  fields.join(",") +
  ",estado,foto_url,created_at,revision,used_at,used_quote_id";
function clean(value, max, min = 0) {
  if (
    typeof value !== "string" ||
    value.trim().length < min ||
    value.length > max
  )
    fail(400, "Texto de stock no válido");
  return value.trim();
}
function numeric(v, max, min = 0) {
  if (v == null) return null;
  if (!Number.isFinite(v) || v < min || v > max)
    fail(400, "Medida o importe no válido");
  return v;
}
function values(b) {
  const qty = b.cantidad === undefined ? 1 : b.cantidad;
  if (
    !["vidrio", "aluminio", "herraje", "otro"].includes(b.categoria) ||
    !Number.isInteger(qty) ||
    qty < 1 ||
    qty > 100000
  )
    fail(400, "Categoría o cantidad no válida");
  return [
    b.categoria,
    clean(b.descripcion, 180, 2),
    clean(b.grosor_o_serie ?? "", 60),
    numeric(b.ancho_mm, 20000, 0.01),
    numeric(b.alto_mm, 20000, 0.01),
    clean(b.acabado_color ?? "", 80),
    qty,
    numeric(b.valor_estimado, 1e7),
    clean(b.ubicacion ?? "", 40),
    clean(b.notas ?? "", 500),
  ];
}
export async function stockRoute(req, files, db, auth, path) {
  const method = req.method,
    params = new URL(req.url).searchParams;
  const match =
    /^\/api\/stock(?:\/([a-f0-9-]{36})(?:\/(status|photo))?)?$/.exec(path);
  if (!match) fail(404, "Ruta de stock desconocida");
  const [, key, action] = match,
    id = key || crypto.randomUUID(),
    now = new Date().toISOString();
  if (!key && method === "GET") {
    const filters = [],
      args = [];
    for (const field of ["categoria", "estado", "ubicacion"])
      if (params.get(field)) {
        filters.push(field + "=?");
        args.push(params.get(field));
      }
    if (params.get("q")) {
      filters.push(
        "instr(lower(descripcion||' '||grosor_o_serie||' '||acabado_color||' '||ubicacion||' '||notas),lower(?))>0",
      );
      args.push(params.get("q"));
    }
    const stmt = db.prepare(
      "SELECT " +
        projection +
        " FROM stock_retales" +
        (filters.length ? " WHERE " + filters.join(" AND ") : "") +
        " ORDER BY created_at DESC",
    );
    return {
      items: (await (args.length ? stmt.bind(...args) : stmt).all()).results,
    };
  }
  const old =
    key &&
    (await db
      .prepare("SELECT * FROM stock_retales WHERE id=?")
      .bind(id)
      .first());
  if (key && !old) fail(404, "Ficha no disponible");
  const photo = action === "photo";
  if (photo && method === "GET") {
    const object =
      old.photo_object_key && (await files.get(old.photo_object_key));
    if (!object) fail(404, "Foto no disponible");
    return new Response(object.body, {
      headers: { "Content-Type": old.photo_mime },
    });
  }
  const body = ["POST", "PATCH"].includes(method) ? await readJSON(req) : {};
  if (!body || typeof body !== "object" || Array.isArray(body))
    fail(400, "Ficha no válida");
  let stmt, newKey;
  const where = " WHERE id=? AND revision=?";
  const update = (sql, ...args) =>
    db
      .prepare(
        "UPDATE stock_retales SET " +
          sql +
          ",revision=revision+1" +
          where +
          " RETURNING " +
          projection,
      )
      .bind(...args, id, old.revision);
  if (old && Number(body.revision ?? params.get("revision")) !== old.revision)
    fail(409, "La ficha ha cambiado. Actualiza el stock.");
  if (!key && method === "POST") {
    stmt = db
      .prepare(
        "INSERT INTO stock_retales(id,created_at,created_by," +
          fields.join(",") +
          ") VALUES(?,?,?," +
          fields.map(() => "?").join(",") +
          ") RETURNING " +
          projection,
      )
      .bind(id, now, auth.user.id, ...values(body));
  } else if (key && photo && ["PUT", "DELETE"].includes(method)) {
    let mime = null;
    if (method === "PUT") {
      const image = await readPhoto(req, 2000000);
      newKey = "stock/" + id + "/" + crypto.randomUUID();
      mime = image.mime;
      await files.put(newKey, image.bytes);
    }
    stmt = update(
      "foto_url=?,photo_object_key=?,photo_mime=?",
      newKey ? path : null,
      newKey || null,
      mime,
    );
  } else if (key && method === "PATCH" && action === "status") {
    const state = body.estado;
    if (!["disponible", "reservado", "usado"].includes(state))
      fail(400, "Estado no válido");
    stmt = update(
      "estado=?,used_at=?,used_quote_id=?",
      state,
      state === "usado" ? now : null,
      state === "disponible"
        ? null
        : clean(body.usedQuoteId ?? "", 160) || null,
    );
  } else if (key && !action && method === "PATCH") {
    stmt = update(
      fields.map((f) => f + "=?").join(","),
      ...values({ ...old, ...body }),
    );
  } else if (key && !action && method === "DELETE") {
    stmt = db
      .prepare("DELETE FROM stock_retales" + where)
      .bind(id, old.revision);
  } else fail(405, "Método no permitido");
  let result;
  try {
    const [, change] = await atomic(db, auth, [
      stmt,
      audit(db, auth, "stock." + method + "." + (action || "item"), id),
    ]);
    if (!change.meta.changes) fail(409, "Actualiza la ficha de stock.");
    result = change.results[0];
  } catch (error) {
    if (newKey) await files.delete(newKey);
    throw error;
  }
  if (old?.photo_object_key && (photo || method === "DELETE"))
    await files.delete(old.photo_object_key).catch(() => {});
  return method === "DELETE" && !photo ? { ok: true } : { item: result };
}
