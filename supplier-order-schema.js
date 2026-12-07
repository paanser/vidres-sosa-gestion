"use strict";
(function (root) {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const iso =
    /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;
  function error(detail) {
    throw Error("Pedido de proveedor no válido: " + detail);
  }
  function string(value, limit, label, required = false) {
    if (value == null && !required) return;
    if (
      typeof value !== "string" ||
      value.includes("\u0000") ||
      value.length > limit ||
      (required && !value.trim())
    )
      error(label);
  }
  function date(value, label) {
    const match = typeof value === "string" && value.match(iso);
    if (
      !match ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(match[1]).toISOString().slice(0, 10) !== match[1]
    )
      error(label);
    return Date.parse(value);
  }
  function validate(orders) {
    if (!Array.isArray(orders) || orders.length > 5000)
      error("máximo 5.000 pedidos");
    const ids = new Set();
    for (const order of orders) {
      if (
        !order ||
        typeof order.id !== "string" ||
        !uuid.test(order.id) ||
        ids.has(order.id.toLowerCase())
      )
        error("identificador de pedido incorrecto o duplicado");
      ids.add(order.id.toLowerCase());
      string(order.supplierName, 200, "proveedor", true);
      for (const key of ["supplierId", "quoteId"]) string(order[key], 150, key);
      for (const key of ["quoteNumber", "customerName", "reference"])
        string(order[key], 200, key);
      string(order.notes, 1000, "notas");
      const { status } = order;
      if (!["draft", "ordered", "received", "cancelled"].includes(status))
        error("estado");
      let previous = date(order.createdAt, "fecha de creación");
      for (const [field, required, allowed] of [
        [
          "orderedAt",
          ["ordered", "received"].includes(status),
          status !== "draft",
        ],
        ["receivedAt", status === "received", status === "received"],
        ["cancelledAt", status === "cancelled", status === "cancelled"],
      ]) {
        const value = order[field];
        if (value == null || value === "") {
          if (required) error(field);
          continue;
        }
        const time = date(value, field);
        if (!allowed || time < previous) error(field);
        previous = time;
      }
      if (
        !Array.isArray(order.lines) ||
        order.lines.length === 0 ||
        order.lines.length > 200
      )
        error("se requieren entre 1 y 200 líneas");
      const lines = new Set();
      for (const line of order.lines) {
        if (!line || lines.has(line.id))
          error("identificador de línea duplicado o ausente");
        string(line.id, 150, "identificador de línea", true);
        lines.add(line.id);
        for (const key of ["quoteLineId", "productId", "offerId"])
          string(line[key], 150, key);
        string(line.description, 200, "descripción", true);
        string(line.reference, 200, "referencia");
        string(line.unit, 30, "unidad", true);
        if (
          !Number.isFinite(line.quantity) ||
          line.quantity <= 0 ||
          line.quantity > 1e12
        )
          error("cantidad");
        if (
          line.unitPrice != null &&
          (!Number.isFinite(line.unitPrice) ||
            line.unitPrice < 0 ||
            line.unitPrice > 1e12)
        )
          error("precio unitario");
      }
      const row = JSON.stringify({
        id: order.id,
        ordinal: ids.size - 1,
        data: order,
      });
      if (
        row.length * 3 > 500000 &&
        new TextEncoder().encode(row).length > 500000
      )
        error("el registro supera el límite de 500 KB");
    }
  }
  if (typeof module !== "undefined") module.exports = { validate };
  else root.VSSupplierOrderSchema = { validate };
})(globalThis);
