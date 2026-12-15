"use strict";
(() => {
  const { esc } = VSUtils;
  const labels = {
    draft: "Por pedir",
    ordered: "Pedido",
    received: "Recibido",
    cancelled: "Cancelado",
  };
  const read = (name) => VSStorage.read(VSStorage.keys[name], []);
  const orders = () => read("pedidosProveedores");
  const quotes = () => read("presupuestos");
  const active = (status) => status === "draft" || status === "ordered";
  const norm = (value) =>
    String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const button = (action, label) =>
    `<button type="button" data-action="${action}">${label}</button>`;
  const option = (value, label) =>
    `<option value="${esc(value)}">${esc(label)}</option>`;
  const opt = (key, value) =>
    value != null && value !== "" ? { [key]: value } : {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const uid = () => crypto.randomUUID();
  const numeric = (value) =>
    /^\d+(?:[.,]\d+)?$/.test(String(value).trim())
      ? Number(String(value).trim().replace(",", "."))
      : NaN;
  let pending;
  function open(request = {}) {
    pending = request;
    window.vidresNavigate("proveedores");
  }
  function summary(quoteId) {
    const linked = orders().filter((o) => o.quoteId === quoteId);
    return Object.entries(labels)
      .map(([status, label]) => {
        const n = linked.filter((o) => o.status === status).length;
        return n ? label + ": " + n : "";
      })
      .filter(Boolean)
      .join(" · ");
  }
  function rows() {
    const materials = orders().map((o) => ({
      date: o.createdAt,
      supplier: o.supplierName,
      customer: o.customerName,
      quote: o.quoteNumber,
      quoteId: o.quoteId,
      reference: o.reference,
      status: o.status,
      label: labels[o.status],
      type: "material",
      text: o.lines
        .map((l) => [l.description, l.reference].join(" "))
        .join(" "),
      id: o.id,
    }));
    const cuts = read("trabajos").flatMap((job) =>
      (job.operativa?.pedidos || []).map((p) => {
        const received = p.piezas.reduce((n, x) => n + (x.recibidas || 0), 0);
        const total = p.piezas.reduce((n, x) => n + x.cantidad, 0);
        return {
          date: p.fecha,
          supplier: p.proveedor,
          customer: VSUtils.jobLabel(job),
          reference: p.referencia,
          type: "cut",
          jobId: job.id,
          open: received < total,
          label: `${received} de ${total} piezas recibidas`,
          text: p.piezas
            .map((x) => [x.tipo, x.observaciones].join(" "))
            .join(" "),
        };
      }),
    );
    return [...materials, ...cuts].sort((a, b) =>
      String(b.date).localeCompare(String(a.date)),
    );
  }
  function mount(root) {
    const panel = root.querySelector("#orders-panel");
    const tabs = [...root.querySelectorAll(".supplier-tabs [role=tab]")];
    let filters = {
      status: "active",
      type: "",
      supplier: "",
      search: "",
      quoteId: "",
    };
    function select(index, focus) {
      tabs.forEach((tab, i) => {
        tab.setAttribute("aria-selected", String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        root.querySelector("#" + tab.getAttribute("aria-controls")).hidden =
          i !== index;
      });
      if (index === 1 && !panel.childElementCount) list();
      if (focus) tabs[index].focus();
    }
    tabs.forEach((tab, i) => {
      tab.onclick = () => select(i, true);
      tab.onkeydown = (e) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        select(e.key === "Home" ? 0 : e.key === "End" ? 1 : 1 - i, true);
      };
    });
    function list(focus = false) {
      const items = rows();
      const names = [
        ...new Set(
          [...items.map((r) => r.supplier), filters.supplier].filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b, "es"));
      panel.innerHTML = `<h2 tabindex="-1">Pedidos</h2>${button("new", "Nuevo pedido")}<div class="quote-fields order-filters"><label>Estado<select name="status">${option("active", "Activos")}${option("all", "Todos")}${Object.entries(
        labels,
      )
        .map(([k, v]) => option(k, v))
        .join(
          "",
        )}</select></label><label>Tipo<select name="type">${option("", "Todos")}${option("material", "Material")}${option("cut", "Corte de vidrio")}</select></label><label>Proveedor<select name="supplier">${option("", "Todos")}${names.map((n) => option(n, n)).join("")}</select></label><label>Buscar por cliente, presupuesto o línea<input name="search" type="search"></label></div>${filters.quoteId ? `<p>Presupuesto ${esc(filters.quoteId)} ${button("clearQuote", "Quitar filtro de presupuesto")}</p>` : ""}<p role="status"></p><div data-orders></div>`;
      function results() {
        const visible = items.filter((r) => {
          if (
            (filters.type && filters.type !== r.type) ||
            (filters.supplier && filters.supplier !== r.supplier) ||
            (filters.quoteId && filters.quoteId !== r.quoteId)
          )
            return false;
          if (
            filters.status === "active" &&
            !(r.type === "cut" ? r.open : active(r.status))
          )
            return false;
          if (
            !["active", "all"].includes(filters.status) &&
            r.status !== filters.status
          )
            return false;
          const text = norm(
            [r.supplier, r.customer, r.quote, r.reference, r.text].join(" "),
          );
          return norm(filters.search)
            .split(/\s+/)
            .every((word) => text.includes(word));
        });
        panel.querySelector("[role=status]").textContent =
          visible.length + (visible.length === 1 ? " pedido" : " pedidos");
        panel.querySelector("[data-orders]").innerHTML = visible
          .map(
            (r) =>
              `<article class="order-row"><div><strong>${r.type === "cut" ? "Corte de vidrio" : "Material"} · ${esc(r.supplier)}</strong><p>${esc([r.customer, r.quote, r.reference].filter(Boolean).join(" · "))}</p></div><span>${esc(r.label)}</span>${r.jobId ? `<button type="button" data-id="${esc(r.jobId)}">Abrir expediente</button>` : `<button type="button" data-order="${esc(r.id)}">Ver pedido</button>`}</article>`,
          )
          .join("");
      }
      for (const field of panel.querySelectorAll("[name]")) {
        field.value = filters[field.name];
        field.oninput = () => {
          filters[field.name] = field.value;
          results();
        };
      }
      panel.querySelector("[data-action=new]").onclick = () =>
        editor({ quoteId: filters.quoteId });
      const clear = panel.querySelector("[data-action=clearQuote]");
      if (clear)
        clear.onclick = () => {
          filters.quoteId = "";
          list(true);
        };
      panel.querySelector("[data-orders]").onclick = (e) => {
        const trigger = e.target.closest("[data-order]");
        if (trigger) detail(trigger.dataset.order);
      };
      results();
      if (focus) panel.querySelector("h2").focus();
    }
    function detail(id) {
      const order = orders().find((o) => o.id === id);
      if (!order) {
        list(true);
        return;
      }
      panel.innerHTML = `${button("back", "‹ Volver a pedidos")}<h2 tabindex="-1">${esc(order.supplierName)} · ${labels[order.status]}</h2><p>${esc([order.quoteNumber, order.customerName, order.reference].filter(Boolean).join(" · "))}</p>${order.quoteId && quotes().some((q) => q.id === order.quoteId) ? button("quote", "Abrir presupuesto") : ""}<p>${esc(order.notes)}</p><ul>${order.lines.map((l) => `<li>${esc(l.description)} ${esc(l.reference)} · ${esc(l.quantity)} ${esc(l.unit)}${l.unitPrice != null ? ` · ${esc(l.unitPrice)} €/${esc(l.unit)} sin IVA` : ""}</li>`).join("")}</ul><dl>${[
        ["Creado", order.createdAt],
        ["Pedido", order.orderedAt],
        ["Recibido", order.receivedAt],
        ["Cancelado", order.cancelledAt],
      ]
        .filter(([, v]) => v)
        .map(
          ([k, v]) =>
            `<dt>${k}</dt><dd>${esc(new Date(v).toLocaleDateString("es-ES"))}</dd>`,
        )
        .join(
          "",
        )}</dl><div class="actions">${order.status === "draft" ? `${button("edit", "Editar pedido")}<label>Referencia del pedido<input name="reference" maxlength="200" value="${esc(order.reference)}"></label>${button("ordered", "Marcar pedido")}` : ""}${order.status === "ordered" ? button("received", "Marcar recibido") : ""}${active(order.status) ? button("cancelled", "Cancelar pedido") : ""}</div><p role="alert"></p>`;
      panel.querySelector("h2").focus();
      const bind = (action, fn) => {
        const b = panel.querySelector(`[data-action="${action}"]`);
        if (b) b.onclick = fn;
      };
      bind("back", () => list(true));
      bind("edit", () => editor({ existing: order }));
      bind("quote", () =>
        window.vidresQuoteOpenSaved(order.quoteId, () =>
          open({ filterQuoteId: order.quoteId }),
        ),
      );
      let busy = false;
      for (const status of ["ordered", "received", "cancelled"])
        bind(status, async () => {
          if (busy) return;
          busy = true;
          try {
            if (
              status === "cancelled" &&
              !(await VSUI.confirm(
                "¿Cancelar este pedido? Se conservará en el historial.",
              ))
            )
              return;
            panel.inert = true;
            await VSStorage.updateValues((state) => {
              const current = state[VSStorage.keys.pedidosProveedores]?.find(
                (o) => o.id === order.id,
              );
              if (
                !same(current, order) ||
                !(status === "cancelled"
                  ? active(current.status)
                  : status === "ordered"
                    ? current.status === "draft"
                    : current.status === "ordered")
              )
                throw Error(
                  "El estado del pedido ha cambiado. Vuelve al listado.",
                );
              if (status === "ordered")
                current.reference = panel
                  .querySelector("[name=reference]")
                  .value.trim();
              current.status = status;
              current[status + "At"] = new Date().toISOString();
            });
            panel.inert = false;
            detail(id);
          } catch (e) {
            panel.querySelector("[role=alert]").textContent = e.message;
          } finally {
            panel.inert = false;
            busy = false;
          }
        });
    }

    function editor({ supplier, quoteId, existing } = {}) {
      const suppliers = VSCatalog.suppliers();
      const quoteList = quotes();
      const quoteById = (id) => quoteList.find((q) => q.id === id);
      const selectedQuote = quoteById(existing?.quoteId || quoteId);
      const start = existing
        ? structuredClone(existing)
        : {
            id: uid(),
            status: "draft",
            createdAt: new Date().toISOString(),
            supplierName: supplier?.name || "",
            ...opt("supplierId", supplier?.id),
            ...opt("quoteId", selectedQuote?.id),
            ...opt("quoteNumber", selectedQuote?.id),
            ...opt("customerName", selectedQuote?.client),
            lines: [],
          };
      const links = new Map();
      const namesMatch = (a, b) => a && b && norm(a) === norm(b);
      const supplierMatches = (s, id, name) =>
        id && s.supplierId
          ? id === s.supplierId
          : namesMatch(s.supplierName, name);
      const options = [...suppliers];
      let supplierIndex = options.findIndex((s) =>
        supplierMatches(start, s.id, s.name),
      );
      if (start.supplierName && supplierIndex < 0) {
        options.push({ name: start.supplierName, id: start.supplierId });
        supplierIndex = options.length - 1;
      }
      panel.innerHTML = `<h2 tabindex="-1">${existing ? "Editar pedido" : "Nuevo pedido"}</h2><form class="material-form order-editor"><div class="quote-fields"><label>Proveedor<select name="supplier"><option value="">Escribir nombre de proveedor</option>${options.map((s, i) => option(i, s.name)).join("")}</select></label><label data-other>Nombre del proveedor<input name="supplierName" maxlength="120"></label><label>Presupuesto guardado<select name="quote">${option("", "Sin presupuesto")}${quoteList.map((q) => option(q.id, q.id + " · " + q.client)).join("")}${start.quoteId && !selectedQuote ? option(start.quoteId, start.quoteNumber + " · " + (start.customerName || "")) : ""}</select></label><label>Referencia del pedido<input name="reference" maxlength="200" value="${esc(start.reference)}"></label></div><div class="order-sources"><label>Oferta del proveedor<select name="offer"></select></label>${button("addOffer", "Añadir oferta")}<label>Línea del presupuesto<select name="line"></select></label>${button("addQuote", "Añadir línea seleccionada")}</div><h3>Líneas del pedido</h3><div data-lines></div>${button("free", "Añadir línea libre")}<p data-duplicates role="status"></p><label>Notas<textarea name="notes" maxlength="1000">${esc(start.notes)}</textarea></label><p role="alert"></p><div class="actions">${button("back", "Volver a pedidos")}<button type="submit" class="primary">Guardar pedido</button></div></form>`;
      const form = panel.querySelector("form"),
        f = form.elements;
      const find = (s) => form.querySelector(s),
        act = (name, fn) => (find(`[data-action="${name}"]`).onclick = fn);
      f.supplier.value = supplierIndex < 0 ? "" : String(supplierIndex);
      f.supplierName.value = start.supplierName;
      f.quote.value = start.quoteId || "";
      const offerChoices = [],
        quoteChoices = [];
      let baseLoaded = false;
      function updateSources() {
        const aramar = VSAramarCatalog.isSupplier(start.supplierName);
        if (aramar && !baseLoaded) {
          VSAramarCatalog.load()
            .then(() => {
              baseLoaded = true;
              if (form.isConnected) updateSources();
            })
            .catch((error) => {
              find('[role="alert"]').textContent = error.message;
            });
        }
        const saved = VSCatalog.products();
        const available =
          aramar && baseLoaded
            ? VSAramarCatalog.merge(
                saved,
                VSAramarCatalog.supplier(
                  VSStorage.read(VSStorage.keys.proveedores, []),
                ),
              )
            : saved;
        const q = quoteById(start.quoteId);
        offerChoices.length = quoteChoices.length = 0;
        for (const p of available)
          for (const o of p.offers) {
            if (
              supplierMatches(start, o.supplierId, VSCatalog.supplierLabel(o))
            )
              offerChoices.push({ p, o });
          }
        f.offer.innerHTML =
          option("", "Seleccionar oferta") +
          offerChoices
            .map(({ p, o }, i) =>
              option(
                i,
                [p.name, o.reference, o.price + " €/" + p.unit]
                  .filter(Boolean)
                  .join(" · "),
              ),
            )
            .join("");
        for (const [index, line] of (q?.lines || []).entries()) {
          if (line.kind !== "material") continue;
          const s = line.materialSnapshot;
          if (
            s &&
            start.supplierName &&
            (s.supplier || s.supplierId) &&
            !supplierMatches(start, s.supplierId, s.supplier)
          )
            continue;
          const legacyKey = q.id + "#" + index;
          if (!line.id && !links.has(legacyKey))
            links.set(legacyKey, { quoteId: q.id, index, line, id: uid() });
          const id = line.id || links.get(legacyKey).id;
          quoteChoices.push({ line, id, index });
        }
        f.line.innerHTML =
          option("", "Seleccionar partida") +
          quoteChoices
            .map(({ line, index }, i) =>
              option(
                i,
                index +
                  1 +
                  ". " +
                  (line.description ||
                    line.materialSnapshot?.name ||
                    "Material"),
              ),
            )
            .join("");
        find("[data-other]").hidden = f.supplier.value !== "";
        f.supplierName.required = !find("[data-other]").hidden;
        f.quote.disabled = start.lines.some((l) => l.quoteLineId);
        f.supplier.disabled = start.lines.some(
          (l) => l.offerId || l.quoteLineId,
        );
        f.supplierName.readOnly = f.supplier.disabled;
        find("[data-action=addOffer]").disabled = !offerChoices.length;
        find("[data-action=addQuote]").disabled = !quoteChoices.length;
        duplicates();
      }
      function duplicates() {
        const currentIds = start.lines
          .map((l) => l.quoteLineId)
          .filter(Boolean);
        if (f.line.value !== "")
          currentIds.push(quoteChoices[Number(f.line.value)]?.id);
        const linked = orders().filter(
          (o) =>
            o.id !== start.id &&
            active(o.status) &&
            o.quoteId &&
            o.quoteId === start.quoteId &&
            o.lines.some(
              (l) => l.quoteLineId && currentIds.includes(l.quoteLineId),
            ),
        );
        find("[data-duplicates]").textContent = linked.length
          ? "Esta partida figura en otros pedidos activos: " +
            linked
              .map((o) => o.supplierName + " (" + labels[o.status] + ")")
              .join(", ") +
            ". Revisa las cantidades antes de guardar."
          : "";
      }
      function lineFields() {
        find("[data-lines]").innerHTML = start.lines
          .map(
            (l, i) =>
              `<fieldset class="order-line" data-index="${i}"><legend>Línea ${i + 1}</legend><div class="quote-fields">${[
                ["description", "Descripción", 200],
                ["reference", "Referencia de línea", 200],
                ["quantity", "Cantidad", 30],
                ["unit", "Unidad", 30],
                ["unitPrice", "Precio unitario sin IVA", 30],
              ]
                .map(
                  ([k, label, max]) =>
                    `<label>${label}<input data-field="${k}" value="${esc(l[k])}" maxlength="${max}" ${["quantity", "unitPrice"].includes(k) ? 'inputmode="decimal"' : ""} ${["description", "quantity", "unit"].includes(k) ? "required" : ""}></label>`,
                )
                .join("")}</div>${button("remove", "Quitar línea")}</fieldset>`,
          )
          .join("");
        updateSources();
      }
      find("[data-lines]").oninput = (e) => {
        const field = e.target.dataset.field;
        if (field)
          start.lines[Number(e.target.closest("fieldset").dataset.index)][
            field
          ] = e.target.value;
      };
      find("[data-lines]").onclick = (e) => {
        if (!e.target.closest("[data-action=remove]")) return;
        start.lines.splice(
          Number(e.target.closest("fieldset").dataset.index),
          1,
        );
        lineFields();
        find("[data-action=free]").focus();
      };
      function add(line) {
        if (start.lines.length >= 200) {
          find("[role=alert]").textContent = "Máximo 200 líneas por pedido.";
          return;
        }
        start.lines.push({ id: uid(), ...line });
        lineFields();
        find("[data-lines] fieldset:last-child input").focus();
      }
      act("free", () => add({ description: "", quantity: 1, unit: "ud" }));
      f.supplier.onchange = () => {
        const s = options[f.supplier.value];
        start.supplierName = s?.name || "";
        delete start.supplierId;
        if (s?.id) start.supplierId = s.id;
        f.supplierName.value = start.supplierName;
        updateSources();
      };
      f.supplierName.oninput = () => {
        start.supplierName = f.supplierName.value.trim();
        updateSources();
      };
      f.quote.onchange = () => {
        const q = quoteById(f.quote.value);
        delete start.quoteId;
        delete start.quoteNumber;
        delete start.customerName;
        Object.assign(
          start,
          opt("quoteId", q?.id),
          opt("quoteNumber", q?.id),
          opt("customerName", q?.client),
        );
        updateSources();
      };
      f.line.onchange = duplicates;
      act("addOffer", () => {
        const chosen = offerChoices[f.offer.value];
        if (!chosen) return;
        const { p, o } = chosen;
        add({
          productId: p.id,
          offerId: o.id,
          description: p.name,
          reference: o.reference || p.reference || "",
          quantity: 1,
          unit: p.unit,
          unitPrice: o.price,
        });
      });
      act("addQuote", () => {
        const chosen = quoteChoices[f.line.value];
        if (!chosen) return;
        const { line, id } = chosen;
        const s = line.materialSnapshot;
        if (!start.supplierName && s?.supplier) {
          const index = options.findIndex((v) =>
            supplierMatches(
              { supplierId: s.supplierId, supplierName: s.supplier },
              v.id,
              v.name,
            ),
          );
          if (index >= 0) {
            f.supplier.value = String(index);
            f.supplier.onchange();
          } else {
            f.supplierName.value = start.supplierName = s.supplier;
          }
        }
        if (!start.supplierName) {
          find("[role=alert]").textContent =
            "Selecciona o escribe el proveedor antes de añadir la partida.";
          return;
        }
        const measure = VSCalculations.materialMeasure(line);
        const metres = s?.unit === "barra" && measure?.unit === "m";
        const length = VSUtils.num(line.materialBarLength ?? s?.barLength);
        add({
          quoteLineId: id,
          ...opt("productId", s?.productId),
          ...opt("offerId", s?.offerId),
          description: (line.description || s?.name || "Material").slice(
            0,
            200,
          ),
          reference: s?.reference || "",
          quantity:
            metres && length
              ? measure.quantity / length
              : measure?.quantity || 1,
          unit: metres && !length ? "m" : s?.unit || "ud",
          ...opt(
            "unitPrice",
            metres && !length
              ? undefined
              : (line.materialUnitPrice ?? s?.price ?? line.amount),
          ),
        });
      });
      act("back", () => list(true));
      lineFields();
      panel.querySelector("h2").focus();
      let saving = false;
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (saving) return;
        saving = true;
        form.inert = true;
        const alert = find("[role=alert]");
        try {
          if (!start.supplierName.trim() || !start.lines.length)
            throw Error("Indica el proveedor y añade al menos una línea.");
          const order = {
            ...start,
            reference: f.reference.value.trim(),
            notes: f.notes.value.trim(),
            lines: start.lines.map((l) => {
              const quantity = numeric(l.quantity),
                unitPrice =
                  l.unitPrice == null || l.unitPrice === ""
                    ? undefined
                    : numeric(l.unitPrice);
              if (
                !l.description.trim() ||
                !l.unit.trim() ||
                !Number.isFinite(quantity) ||
                quantity <= 0 ||
                (unitPrice !== undefined &&
                  (!Number.isFinite(unitPrice) || unitPrice < 0))
              )
                throw Error(
                  "Comprueba descripción, unidad, cantidad positiva y precio de cada línea.",
                );
              const value = {
                ...l,
                description: l.description.trim(),
                unit: l.unit.trim(),
                quantity,
              };
              delete value.unitPrice;
              return { ...value, ...opt("unitPrice", unitPrice) };
            }),
          };
          await VSStorage.updateValues((state) => {
            const collection = (state[VSStorage.keys.pedidosProveedores] ??=
              []);
            const index = collection.findIndex((o) => o.id === order.id);
            if (
              existing
                ? index < 0 ||
                  !same(collection[index], existing) ||
                  existing.status !== "draft"
                : index >= 0
            )
              throw Error(
                "El pedido ha cambiado. Revisa los datos antes de guardar.",
              );
            for (const link of links.values()) {
              if (!order.lines.some((l) => l.quoteLineId === link.id)) continue;
              const line = state[VSStorage.keys.presupuestos]?.find(
                (q) => q.id === link.quoteId,
              )?.lines[link.index];
              if (!same(line, link.line))
                throw Error(
                  "La partida del presupuesto ha cambiado. Vuelve a seleccionarla.",
                );
              line.id = link.id;
            }
            if (index < 0) collection.push(order);
            else collection[index] = order;
          });
          detail(order.id);
        } catch (error) {
          alert.textContent = error.message;
        } finally {
          saving = false;
          form.inert = false;
        }
      };
    }
    const request = pending;
    pending = undefined;
    if (request) {
      if (request.filterQuoteId) {
        filters.quoteId = request.filterQuoteId;
        filters.status = "all";
      }
      select(1, false);
      if (!request.filterQuoteId) editor(request);
      else panel.querySelector("h2").focus();
    }
  }
  window.VSSupplierOrders = { mount, open, summary };
})();
