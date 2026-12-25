CREATE TABLE IF NOT EXISTS stock_retales (
 id TEXT PRIMARY KEY,
 categoria TEXT NOT NULL CHECK(categoria IN ('vidrio','aluminio','herraje','otro')),
 descripcion TEXT NOT NULL, grosor_o_serie TEXT NOT NULL DEFAULT '',
 ancho_mm REAL CHECK(ancho_mm > 0 AND ancho_mm <= 20000),
 alto_mm REAL CHECK(alto_mm > 0 AND alto_mm <= 20000),
 acabado_color TEXT NOT NULL DEFAULT '', cantidad INTEGER NOT NULL DEFAULT 1 CHECK(cantidad > 0),
 valor_estimado REAL CHECK(valor_estimado >= 0), ubicacion TEXT NOT NULL DEFAULT '',
 foto_url TEXT, photo_object_key TEXT, photo_mime TEXT,
 estado TEXT NOT NULL DEFAULT 'disponible' CHECK(estado IN ('disponible','reservado','usado')),
 notas TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by TEXT NOT NULL,
 used_at TEXT, used_quote_id TEXT, revision INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS stock_estado ON stock_retales(estado,categoria,ubicacion);
