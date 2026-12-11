"use strict";
(function (root) {
  const isSupplier = (name) => /^aramar\b/i.test((name || "").trim());
  const supplier = (records) =>
    records.find((record) => isSupplier(record.name)) || {
      name: "ARAMAR",
      phone: "+34 966928979",
      email: "pedidos@aramar.com",
    };
  let pending;
  const rows = new Map();
  function load() {
    return (pending ||= fetch(
      "data/aramar-catalog.json?v=" +
        encodeURIComponent(root.VIDRES_VERSION || ""),
      { cache: "no-cache" },
    )
      .then(async (response) => {
        if (!response.ok) throw Error("No se pudo cargar la tarifa ARAMAR.");
        const data = await response.json();
        for (const row of data) rows.set("aramar-" + row.r, row);
      })
      .catch((error) => {
        pending = null;
        throw error;
      }));
  }
  const CATEGORIES = {
    1: "Correderas aéreas",
    2: "Instalaciones",
    3: "Mamparas y complementos",
    4: "Perfiles aluminio e inox",
    5: "Herrajes, accesorios y vitrina",
    6: "Adhesivos, calzos y marquetería",
    7: "Herramientas y protección",
    8: "Abrasivos, brocas y muelas",
    9: "Decoración",
    10: "Maquinaria",
  };
  function productName(row) {
    if (!row.t) return ["Ref. " + row.r, row.f].filter(Boolean).join(" · ");
    const format =
      row.f && !row.t.toLowerCase().includes(row.f.toLowerCase()) ? row.f : "";
    return [row.t, format].filter(Boolean).join(" · ");
  }
  function merge(saved, record) {
    const products = new Map(saved.map((p) => [p.id, p]));
    for (const [id, row] of rows) {
      if (products.has(id)) continue;
      products.set(id, {
        id,
        name: productName(row),
        category: CATEGORIES[row.c] || "Grupo " + row.g,
        reference: row.r,
        unit: row.u,
        ...(row.b ? { barLength: row.b } : {}),
        offers: [
          {
            id,
            reference: row.r,
            supplier: record.name,
            ...(record.id ? { supplierId: record.id } : {}),
            ...root.VSMaterialCatalog.offerPricing(row.l, row.d, "list"),
          },
        ],
      });
    }
    return [...products.values()];
  }
  const prices = (...values) =>
    values
      .filter((v) => v != null && v !== "")
      .flatMap((v) => [
        Number(v).toFixed(2),
        Number(v).toFixed(2).replace(".", ","),
      ])
      .join(" ");
  const api = {
    isSupplier,
    supplier,
    load,
    merge,
    prices,
    row: (id) => rows.get(id),
    thumbnail: (id) => {
      const image = rows.get(id)?.i;
      return image ? "catalog-images/aramar/" + image + ".webp" : "";
    },
  };
  root.VSAramarCatalog = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);
