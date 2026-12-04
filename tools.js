"use strict";
(() => {
  const { esc, num, money, round6 } = VSUtils;

  const T = "vs-tariffs-prototype-v1",
    C = "vs-config-v1",
    P = "vs-pdf-catalog-v1",
    PL = "vidres-plantillas-v1";
  const read = (k, f) => {
    try {
      return JSON.parse(VSStorage.local.getItem(k)) ?? f;
    } catch {
      return f;
    }
  };
  function defaultPlantillas() {
    return [
      {
        id: "T-" + crypto.randomUUID(),
        nombre: "Mampara de ducha",
        descripcion: "Instalar mampara de ducha",
        tipoCliente: "Particular",
        notas: "",
        piezas: [
          { tipo: "Templado", espesor: "8", observaciones: "Cantos pulidos" },
        ],
      },
      {
        id: "T-" + crypto.randomUUID(),
        nombre: "Escaparate",
        descripcion: "Sustituir vidrio de escaparate",
        tipoCliente: "Particular",
        notas: "",
        piezas: [
          {
            tipo: "Laminado",
            espesor: "6",
            observaciones: "Vidrio de seguridad",
          },
        ],
      },
      {
        id: "T-" + crypto.randomUUID(),
        nombre: "Cambio de luna",
        descripcion: "Cambio de luna",
        tipoCliente: "Particular",
        notas: "",
        piezas: [{ tipo: "Monolítico", espesor: "4", observaciones: "" }],
      },
    ];
  }
  function plantillas() {
    return read(PL, []);
  }
  const euro = money;
  const config = () => ({
    ...{ unit: "m", energy: "", energyMode: "kg" },
    ...read(C, {}),
    energy: VSUtils.energyRate(read(C, {})),
    energyMode: "kg",
  });
  let query = "",
    selected = "all",
    pendingPdf = null;
  const consultTariffs = () =>
    window.vidresTariffs
      .catalog(read(T, []))
      .filter((t) => !window.vidresTariffs.isSubstitution(t));
  function tile(page, title, description) {
    return (
      '<button type="button" data-tool-go="' +
      esc(page) +
      '"><strong>' +
      esc(title) +
      "</strong><small>" +
      esc(description) +
      '</small><span class="settings-tile-arrow" aria-hidden="true">›</span></button>'
    );
  }
  function toolHome() {
    return (
      settingsBack() +
      '<section class="panel"><h2>Herramientas de consulta</h2><div class="tool-tiles">' +
      tile("consultor", "Consultar tarifas", "Buscar precios de vidrio") +
      tile("clientes", "Clientes", "Datos de contacto e historial") +
      tile(
        "proveedores",
        "Proveedores",
        "Gestionar materiales y precios de compra",
      ) +
      tile("calendario", "Calendario", "Consultar fechas de los trabajos") +
      (VSAuth.user.rol === "administrador"
        ? tile(
            "usuarios",
            "Gestión de usuarios",
            "Cuentas, roles, contraseñas y accesos",
          )
        : "") +
      "</div></section>"
    );
  }
  function settingsHome() {
    const entries = [
      [
        "ajustes-general",
        "Configuración general",
        "Medidas, IVA, recargo energético (€/kg), empresa y mensajes",
      ],
      [
        "ajustes-tarifas",
        "Tarifas de vidrio",
        "Tarifa Reuglass, importaciones y PDF de vidrio",
      ],
      ["calendario", "Calendario", "Consultar fechas de los trabajos"],
      [
        "herramientas",
        "Herramientas",
        "Consultar tarifas y gestionar clientes",
      ],
      ...(VSAuth.user.rol === "administrador"
        ? [
            [
              "usuarios",
              "Gestión de usuarios",
              "Crear usuarios, ver roles y gestionar sus accesos",
            ],
          ]
        : []),
      [
        "ajustes-copias",
        "Copias de seguridad",
        VSAuth.user.rol === "administrador"
          ? "Exportar copias e importar datos existentes"
          : "Descargar una copia de los datos",
      ],
      [
        "ajustes-flotantes",
        "Botones flotantes",
        "Elegir los accesos visibles en tu cuenta",
      ],
      [
        "ajustes-cuenta",
        "Mi cuenta y sesión",
        "Cambiar mi contraseña o cerrar sesión",
      ],
      [
        "ajustes-notificaciones",
        "Notificaciones",
        "Recibir avisos de nuevos partes en este dispositivo",
      ],
      [
        "ajustes-ia",
        "Dictado e inteligencia artificial",
        "Consultar el uso del dictado con IA",
      ],
    ];
    return (
      '<section class="panel settings-home"><h2>¿Qué quieres gestionar?</h2><p class="muted settings-intro">Sesión de ' +
      esc(VSAuth.user.nombre) +
      '</p><div class="tool-tiles settings-grid">' +
      [
        ["Presupuestos y precios", entries.slice(0, 2)],
        ["Consultas y herramientas", entries.slice(2, 4)],
        ["Cuenta y mantenimiento", entries.slice(4)],
      ]
        .map(
          ([title, items]) =>
            '<section class="settings-category"><h3>' +
            title +
            '</h3><div class="tool-tiles">' +
            items.map((e) => tile(...e)).join("") +
            "</div></section>",
        )
        .join("") +
      '</div></section><section class="panel text-settings-panel"><h2>Tamaño de letra</h2><p>Ajusta el tamaño del texto de toda la app.</p><div class="text-settings-actions"><button type="button" data-text-scale="-1" aria-label="Reducir letra">A−</button><button type="button" data-text-scale="0" aria-label="Restablecer tamaño de letra">' +
      Math.round(
        (Number(
          document.documentElement.style.getPropertyValue("--vs-text-scale"),
        ) || 1) * 100,
      ) +
      ' %</button><button type="button" data-text-scale="1" aria-label="Aumentar letra">A+</button></div></section>'
    );
  }
  function settingsBack(label = "Ajustes", page = "ajustes") {
    return (
      '<div class="settings-subpage-head"><button type="button" data-tool-go="' +
      esc(page) +
      '">← Volver a ' +
      esc(label) +
      "</button></div>"
    );
  }

  function consult() {
    const list = consultTariffs();
    const filtered = list.filter(
      (t) =>
        (selected === "all" || t.id === selected) &&
        window.vidresTariffs.matches(t, query),
    );
    return (
      '<section class="panel"><h2>Consultor de tarifas</h2><p class="muted">Consulta rápida de Tarifa Reuglass y de los artículos importados en CSV. No crea presupuestos.</p><div class="quote-fields"><label>Tarifa<select id="consult-filter" data-search-select="Vidrio, tarifa o precio"><option value="all">Todas las tarifas</option>' +
      list
        .map(
          (t) =>
            '<option value="' +
            esc(t.id) +
            '" ' +
            (selected === t.id ? "selected" : "") +
            ">" +
            esc(t.name) +
            " · " +
            euro(t.price) +
            "/m²</option>",
        )
        .join("") +
      '</select></label><label>Buscar vidrio<input id="consult-search" placeholder="Laminado, 5+5, templado…" value="' +
      esc(query) +
      '" autocomplete="off"></label></div><div id="consult-results">' +
      results(filtered) +
      "</div></section>" +
      window.vidresTariffs.documentPanel()
    );
  }
  function results(list) {
    return list.length
      ? '<div class="consult-table"><table><thead><tr><th>Descripción</th><th>€/m²</th><th>€/ml canto</th></tr></thead><tbody>' +
          list
            .map(
              (t) =>
                "<tr><td>" +
                esc(t.name) +
                "</td><td>" +
                euro(t.price) +
                "</td><td>" +
                euro(t.edge) +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table></div>"
      : '<p class="muted">No hay resultados. Importa una tarifa CSV desde Ajustes o cambia la búsqueda.</p>';
  }
  function tariffList() {
    const items = read(T, []);
    return (
      '<div class="tariff-list">' +
      items
        .map(
          (t) =>
            '<div class="quote-saved"><span>' +
            esc(t.name) +
            " · " +
            euro(t.price) +
            "/m² · " +
            euro(t.edge) +
            '/ml</span><button type="button" data-tariff-delete="' +
            esc(t.id) +
            '">Eliminar</button></div>',
        )
        .join("") +
      (items.length
        ? '<button type="button" id="tariffs-clear">Eliminar todas las tarifas importadas</button>'
        : "<p>No hay tarifas.</p>") +
      "</div>"
    );
  }
  function plantillasHtml() {
    const items = plantillas();
    return (
      '<section class="panel" data-settings-section="plantillas"><h2>Plantillas de trabajo</h2><p class="muted">Plantillas para empezar un nuevo parte: descripción, tipo de cliente, notas y piezas sin medidas.</p><button type="button" id="plantilla-new" class="primary">+ Nueva plantilla</button>' +
      (items.length
        ? '<div class="plantilla-list">' +
          items
            .map(
              (t) =>
                '<article class="plantilla-item"><div><strong>' +
                esc(t.nombre) +
                "</strong><p>" +
                esc(t.descripcion || "") +
                " · " +
                esc(t.tipoCliente || "Particular") +
                " · " +
                (Array.isArray(t.piezas) ? t.piezas.length : 0) +
                ' pieza(s)</p></div><div><button type="button" data-plantilla-edit="' +
                esc(t.id) +
                '">Editar</button><button type="button" data-plantilla-delete="' +
                esc(t.id) +
                '">Eliminar</button></div></article>',
            )
            .join("") +
          "</div>"
        : '<p class="muted">No hay plantillas.</p>') +
      "</section>"
    );
  }
  function settings() {
    const c = config(),
      company = c.company || {};
    return (
      '<section class="panel" data-settings-section="general"><h2>Configuración general</h2><fieldset class="settings-group"><legend>Medidas y seguimiento</legend><div class="quote-fields"><label>Unidad de entrada<select id="cfg-unit"><option value="cm" ' +
      (c.unit === "cm" ? "selected" : "") +
      '>Centímetros</option><option value="mm" ' +
      (c.unit === "mm" ? "selected" : "") +
      '>Milímetros</option><option value="m" ' +
      (c.unit === "m" ? "selected" : "") +
      '>Metros con milímetros (1.234)</option></select></label><label>Días hasta reclamar un presupuesto<input id="cfg-followup-days" type="number" min="1" max="365" step="1" value="' +
      esc(c.followupDays || 4) +
      '"></label></div></fieldset><fieldset class="settings-group"><legend>Impuestos y energía</legend><div class="quote-fields"><label>IVA (%)<input id="cfg-vat" type="number" min="0" max="100" step="0.01" value="' +
      esc(c.vat ?? 21) +
      '"></label><label>Recargo energético (€/kg)<input id="cfg-energy" type="number" min="0" step="0.001" value="' +
      esc(c.energy ?? "") +
      '"></label></div><p class="muted">Consulta y modifica aquí la tarifa fija del recargo energético en €/kg. Se aplica a los presupuestos nuevos y no se edita dentro de cada presupuesto. Las tarifas anteriores en porcentaje o €/m² deben configurarse de nuevo. Recargo = peso real del vidrio (kg) × tarifa (€/kg). El peso usa la superficie real, el espesor total y 2,5 kg/m² por mm; no el metraje mínimo.</p></fieldset><details open><summary>Datos de empresa, logo y condiciones del presupuesto</summary><p class="muted">Estos datos aparecen en la cabecera de los PDF. Sin imagen se utiliza la marca de texto Vidres Sosa.</p><label>Logo de Vidres Sosa<input id="cfg-logo-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label><input type="hidden" data-company="logo" value="' +
      esc(VSUtils.isCompanyLogo(company.logo) ? company.logo : "") +
      '"><div id="cfg-logo-preview">' +
      (VSUtils.isCompanyLogo(company.logo)
        ? '<img class="company-logo-preview" alt="Logo de empresa" src="' +
          esc(company.logo) +
          '">'
        : "<strong>Vidres Sosa</strong>") +
      '</div><button type="button" id="cfg-logo-remove">Usar marca de texto</button><p id="cfg-logo-notice" role="status"></p><div class="quote-fields">' +
      [
        ["name", "Nombre"],
        ["taxId", "CIF/NIF"],
        ["address", "Dirección"],
        ["phone", "Teléfono"],
        ["email", "Correo"],
      ]
        .map(
          ([k, t]) =>
            "<label>" +
            t +
            '<input data-company="' +
            k +
            '" value="' +
            esc(company[k] || (k === "name" ? "Vidres Sosa" : "")) +
            '"></label>',
        )
        .join("") +
      '<label>Validez (días)<input data-company="validity" type="number" min="1" value="' +
      esc(company.validity || 30) +
      '"></label></div><label>Condiciones<textarea data-company="conditions" rows="4">' +
      esc(company.conditions || "") +
      '</textarea></label></details><details><summary>Mensajes de WhatsApp</summary><label>Plantilla de WhatsApp<textarea id="cfg-whatsapp-template" rows="7" maxlength="3000">' +
      esc(
        c.whatsappTemplate ||
          "Hola{cliente}, te paso el precio:\n\n{detalle}\n\nBase: {base}\nIVA: {iva}\nTotal: {total}\n\n{empresa}. Presupuesto válido {validez} días.",
      ) +
      '</textarea></label><p class="muted">Campos disponibles: {cliente}, {detalle}, {base}, {iva}, {total}, {empresa}, {validez}.</p></details><p>Los impuestos y recargos se copian a los presupuestos nuevos. Los guardados conservan sus condiciones.</p><button id="cfg-save" class="primary">Guardar configuración</button><p id="cfg-notice" role="status"></p></section>' +
      plantillasHtml()
    );
  }
  function tariffSettings() {
    const pdfs = read(P, []);
    return `
      <div class="price-sections">
        <section class="panel">
          <h2>Vidrios</h2>
          <details class="price-group">
            <summary>Tarifa Reuglass</summary>
            <p><a href="documents/tarifa-reuglass.pdf" target="_blank" rel="noopener">Abrir PDF completo de Tarifa Reuglass</a> · Precios netos por m²</p>
            <label>Buscar vidrio<input id="tariff-glass-search" type="search" placeholder="Laminado, Float, 4+4…"></label>
            <div id="tariff-glass-results">${window.vidresTariffs.glassTable()}</div>
          </details>
          <details class="price-group">
            <summary>Añadir tarifa de vidrio</summary>
            <form id="glass-tariff-form">
              <label>Nombre del vidrio<input name="glass" maxlength="200" required></label>
              <div class="quote-fields">
                <label>Coste sin IVA (€/m²)<input name="price" inputmode="decimal" required></label>
                <label>Canto pulido (€/ml, opcional)<input name="edge" inputmode="decimal"></label>
              </div>
              <button type="submit" class="primary">Guardar tarifa</button>
              <p role="status" hidden></p>
            </form>
          </details>
          <details class="price-group">
            <summary>Tarifas propias (${read(T, []).length})</summary>
            <label>Importar tarifas de vidrio (CSV)<input id="cfg-csv" type="file" accept=".csv,text/csv"></label>
            <p id="csv-notice" role="status"></p>
            ${tariffList()}
          </details>
        </section>
        <section class="panel">
          <h2>Documentos</h2>
          <details class="price-group">
            <summary>Referencias a PDF (${pdfs.length})</summary>
            <p>Se registra el nombre del archivo. Los PDF de un trabajo se guardan en Documentos del expediente.</p>
            <label>Seleccionar PDF de tarifa de vidrio<input id="cfg-pdf" type="file" accept=".pdf,application/pdf"></label>
            <p id="pdf-notice" role="status"></p>
            ${pdfs.map((p, i) => `<div class="quote-saved">${esc(p.name)} <button type="button" data-pdf-remove="${i}">Quitar</button></div>`).join("")}
          </details>
        </section>
      </div>`;
  }

  const supplierKey = (name) => name.trim().toLocaleLowerCase("es");
  const catalogSort = (a, b) =>
    a.localeCompare(b, "es", { sensitivity: "base" });
  const catalogSearchText = (value) =>
    value
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase("es");
  const supplierRecords = () => VSStorage.read(VSStorage.keys.proveedores, []);
  const materials = () => VSStorage.read(VSStorage.keys.preciosMateriales, []);
  function catalogSuppliers(
    products = materials(),
    records = supplierRecords(),
  ) {
    const suppliers = new Map(
      records.map((record) => [
        supplierKey(record.name),
        { ...record, count: 0 },
      ]),
    );
    for (const { supplier } of products) {
      const key = supplierKey(supplier);
      if (!key) continue;
      if (!suppliers.has(key))
        suppliers.set(key, { name: supplier.trim(), count: 0 });
      suppliers.get(key).count++;
    }
    return suppliers;
  }
  window.VSCatalog = {
    suppliers: () =>
      [...catalogSuppliers().values()].sort((a, b) =>
        catalogSort(a.name, b.name),
      ),
  };
  const supplierEditor = document.createElement("dialog");
  supplierEditor.id = "supplier-editor";
  supplierEditor.setAttribute("aria-labelledby", "supplier-editor-title");
  document.body.append(supplierEditor);

  function openSupplierEditor(host, record) {
    const editing = Boolean(record);
    const key = VSStorage.keys.proveedores;
    const productKey = VSStorage.keys.preciosMateriales;
    const field = (name, label, attrs) =>
      `<label>${label}<input name="${name}" value="${esc(record?.[name])}" ${attrs}></label>`;
    supplierEditor.innerHTML = `<form>
      <h2 id="supplier-editor-title">${editing ? "Ficha de proveedor" : "Nuevo proveedor"}</h2>
      ${field("name", "Nombre de la empresa", 'maxlength="120" required autofocus')}
      <div class="supplier-editor-fields">
        ${field("contact", "Persona de contacto (opcional)", 'maxlength="150"')}
        ${field("taxId", "CIF/NIF (opcional)", 'maxlength="50"')}
        ${field("phone", "Teléfono (opcional)", 'type="tel" maxlength="50"')}
        ${field("email", "Correo electrónico (opcional)", 'type="email" maxlength="200"')}
      </div>
      <label>Notas (opcional)<textarea name="notes" rows="3" maxlength="1000">${esc(record?.notes)}</textarea></label>
      <p class="supplier-error" role="alert"></p>
      <div class="actions">
        ${record?.id ? '<button type="button" data-supplier-remove>Eliminar ficha</button>' : ""}
        <button type="button" data-supplier-cancel>Cancelar</button>
        <button type="submit" class="primary">Guardar proveedor</button>
      </div></form>`;
    const form = supplierEditor.querySelector("form");
    const error = form.querySelector(".supplier-error");
    const oldName = editing ? supplierKey(record.name) : "";
    const commit = async (change, message, nextName) => {
      form.inert = true;
      error.textContent = "";
      try {
        await VSStorage.updateValues(change);
        supplierEditor.close();
        if (catalogSupplier === oldName && editing) catalogSupplier = nextName;
        catalogQuery = "";
        if (host.isConnected) {
          renderSupplierCatalog(host);
          host.querySelector("h2").focus();
        }
        VSUI.notice(message);
      } catch (e) {
        error.textContent = e.message;
      } finally {
        form.inert = false;
      }
    };
    form.querySelector("[data-supplier-cancel]").onclick = () =>
      supplierEditor.close();
    form.onsubmit = (event) => {
      event.preventDefault();
      if (form.inert) return;
      const fields = Object.fromEntries(
        [...new FormData(form)].map(([name, value]) => [name, value.trim()]),
      );
      if (!fields.name) {
        error.textContent = "Escribe el nombre del proveedor.";
        form.elements.name.focus();
        return;
      }
      const updated = { id: record?.id || crypto.randomUUID(), ...fields };
      const nextName = supplierKey(updated.name);
      void commit(
        (state) => {
          const records = (state[key] ??= []);
          const products = state[productKey] || [];
          if (
            nextName !== oldName &&
            catalogSuppliers(products, records).has(nextName)
          )
            throw Error("Ya hay un proveedor con ese nombre.");
          const index = records.findIndex((entry) => entry.id === updated.id);
          if (record?.id && index < 0) throw Error("La ficha ya no existe.");
          if (index >= 0) records[index] = updated;
          else records.push(updated);
          if (editing)
            for (const product of products)
              if (supplierKey(product.supplier) === oldName)
                product.supplier = updated.name;
        },
        "Proveedor guardado.",
        nextName,
      );
    };
    const remove = form.querySelector("[data-supplier-remove]");
    if (remove)
      remove.onclick = async () => {
        if (form.inert) return;
        const hasProducts = (products) =>
          products.some((product) => supplierKey(product.supplier) === oldName);
        if (hasProducts(materials())) {
          error.textContent =
            "Reasigna sus productos antes de eliminar el proveedor.";
          return;
        }
        form.inert = true;
        const confirmed = await VSUI.confirm(
          `¿Eliminar la ficha de ${record.name}?`,
        );
        form.inert = false;
        if (!confirmed) return;
        await commit(
          (state) => {
            if (hasProducts(state[productKey] || []))
              throw Error(
                "Reasigna sus productos antes de eliminar el proveedor.",
              );
            state[key] = (state[key] || []).filter(
              (entry) => entry.id !== record.id,
            );
          },
          "Proveedor eliminado.",
          "",
        );
      };
    supplierEditor.showModal();
  }
  supplierEditor.addEventListener("cancel", (event) => {
    if (supplierEditor.querySelector("form")?.inert) event.preventDefault();
  });

  let catalogView = "suppliers",
    catalogSupplier = "",
    productSupplier = "",
    catalogQuery = "";

  function renderSupplierCatalog(host) {
    const products = materials();
    const suppliers = catalogSuppliers(products);
    const supplier = suppliers.get(catalogSupplier);
    if (!supplier) catalogSupplier = "";
    if (!suppliers.has(productSupplier)) productSupplier = "";
    const showSuppliers = catalogView === "suppliers" && !supplier;
    const visibleProducts = products
      .filter(
        (product) =>
          !supplier || supplierKey(product.supplier) === catalogSupplier,
      )
      .sort(
        (a, b) =>
          catalogSort(a.name, b.name) || catalogSort(a.supplier, b.supplier),
      );
    const title = supplier
      ? supplier.name
      : showSuppliers
        ? "Lista de proveedores"
        : "Lista de productos";
    const list = (items) =>
      `<ul class="supplier-catalog-list">${items.join("")}</ul>`;
    const productRow = ({
      id,
      name,
      supplier,
      price,
      unit,
      length,
      reference,
    }) =>
      `<li><button type="button" data-edit-material="${esc(id)}">
        <span><strong>${esc(name)}</strong><small>${reference ? `Ref. ${esc(reference)} · ` : ""}${esc(supplier)}${unit === "barra" ? ` · ${Number(length).toLocaleString("es-ES", { maximumFractionDigits: 3 })} m` : ""}</small></span>
        <span class="supplier-catalog-price">${euro(price)}<small>por ${esc(unit)}</small></span>
      </button></li>`;
    host.innerHTML = `
      <div class="supplier-catalog-nav" role="group" aria-label="Vistas del catálogo">
        <button type="button" data-catalog-view="suppliers" aria-pressed="${catalogView === "suppliers"}">Proveedores <small>${suppliers.size}</small></button>
        <button type="button" data-catalog-view="products" aria-pressed="${catalogView === "products"}">Productos <small>${products.length}</small></button>
      </div>
      <section class="panel" aria-labelledby="supplier-catalog-title">
        ${supplier ? '<button type="button" class="supplier-catalog-back" data-catalog-view="suppliers">← Volver a proveedores</button>' : ""}
        <div class="supplier-catalog-heading">
          <h2 id="supplier-catalog-title" tabindex="-1">${esc(title)}</h2>
          <div class="supplier-catalog-actions">
            ${supplier ? '<button type="button" data-supplier-edit>Editar ficha</button>' : ""}
            ${showSuppliers ? '<button type="button" class="primary" data-supplier-new>+ Nuevo proveedor</button>' : ""}
            ${!showSuppliers && !supplier ? '<button type="button" data-tool-go="ajustes-tarifas">Tarifas de vidrio</button>' : ""}
            <button type="button" ${showSuppliers ? "" : 'class="primary"'} id="settings-material-prices">${showSuppliers ? "Gestionar materiales" : "Añadir producto"}</button>
          </div>
        </div>
        ${supplier && (supplier.contact || supplier.phone || supplier.email) ? `<p class="supplier-contact">${[supplier.contact, supplier.phone, supplier.email].filter(Boolean).map(esc).join(" · ")}</p>` : ""}
        ${!showSuppliers && visibleProducts.length ? '<p class="muted">Precios de compra sin IVA</p>' : ""}
        <div class="supplier-catalog-filters">
          <label class="supplier-catalog-search">${showSuppliers ? "Buscar proveedor" : "Buscar producto"}
            <input type="search" value="${esc(catalogQuery)}" placeholder="${showSuppliers ? "Empresa, contacto o CIF/NIF" : "Nombre, referencia o familia"}">
          </label>
          ${
            !showSuppliers && !supplier && suppliers.size
              ? `<label class="supplier-catalog-search">Proveedor<select data-product-supplier><option value="">Todos los proveedores</option>${[
                  ...suppliers.entries(),
                ]
                  .sort(([, a], [, b]) => catalogSort(a.name, b.name))
                  .map(
                    ([key, { name }]) =>
                      `<option value="${esc(key)}" ${key === productSupplier ? "selected" : ""}>${esc(name)}</option>`,
                  )
                  .join("")}</select></label>`
              : ""
          }
        </div>
        <div class="supplier-catalog-results" aria-live="polite"></div>
      </section>`;
    const search = host.querySelector("input");
    const results = host.querySelector(".supplier-catalog-results");
    const renderResults = () => {
      const terms = catalogSearchText(catalogQuery)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const matches = (value) =>
        terms.every((term) => catalogSearchText(value).includes(term));
      if (showSuppliers) {
        const entries = [...suppliers.entries()]
          .filter(([, { name, contact, phone, email, taxId }]) =>
            matches(
              [name, contact, phone, email, taxId].filter(Boolean).join(" "),
            ),
          )
          .sort(([, a], [, b]) => catalogSort(a.name, b.name))
          .map(
            ([key, { name, count }]) =>
              `<li><button type="button" data-catalog-supplier="${esc(key)}">
              <span><strong>${esc(name)}</strong><small>${count} ${count === 1 ? "producto" : "productos"}</small></span>
              <span aria-hidden="true">›</span>
            </button></li>`,
          );
        results.innerHTML = entries.length
          ? list(entries)
          : `<p class="muted">${suppliers.size ? "No se encontraron proveedores." : "Añade un proveedor para guardar sus datos de contacto y asociarle productos."}</p>`;
        return;
      }
      const groups = new Map(
        [...VSUtils.materialCategories, "Sin clasificar"].map((category) => [
          category,
          [],
        ]),
      );
      for (const product of visibleProducts) {
        if (
          !supplier &&
          productSupplier &&
          supplierKey(product.supplier) !== productSupplier
        )
          continue;
        const category = groups.has(product.category)
          ? product.category
          : "Sin clasificar";
        if (
          matches(
            `${product.name} ${product.reference || ""} ${product.supplier} ${category}`,
          )
        )
          groups.get(category).push(productRow(product));
      }
      const sections = [...groups].filter(([, rows]) => rows.length);
      results.innerHTML = sections.length
        ? sections
            .map(([category, rows]) => `<h3>${esc(category)}</h3>${list(rows)}`)
            .join("")
        : `<p class="muted">${visibleProducts.length ? "No se encontraron productos." : "Todavía no hay productos registrados."}</p>`;
    };
    search.addEventListener("input", () => {
      catalogQuery = search.value;
      renderResults();
    });
    host
      .querySelector("[data-product-supplier]")
      ?.addEventListener("change", (event) => {
        productSupplier = event.target.value;
        renderResults();
      });
    renderResults();
  }

  async function saveGlassTariff(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.inert) return;
    const data = new FormData(form);
    const name = data.get("glass").trim();
    const price = num(data.get("price"));
    const edge = num(data.get("edge"));
    const status = form.querySelector('[role="status"]');
    status.hidden = false;
    form.inert = true;
    try {
      if (
        !name ||
        price < 0.001 ||
        price > 1e12 ||
        edge > 1e12 ||
        VSUtils.priceError(data.get("price")) ||
        VSUtils.priceError(data.get("edge"))
      )
        throw Error(
          "Indica un nombre y un coste válido para el vidrio y el canto.",
        );
      const tariff = { id: crypto.randomUUID(), name, price, edge };
      await VSStorage.updateValues((state) => {
        state[T] = vidresTariffs.merge(state[T] || [], [tariff]);
      });
      window.dispatchEvent(new Event("vidres-tariffs-change"));
      if (form.isConnected) {
        window.vidresToolsRender("ajustes-tarifas");
        const notice = document.querySelector("#csv-notice");
        notice.closest("details").open = true;
        notice.textContent = "Tarifa guardada.";
      }
    } catch (error) {
      status.textContent = error.message;
    } finally {
      form.inert = false;
    }
  }

  window.vidresToolsRender = (page) => {
    const root = document.querySelector("#content");
    if (!root) return;
    // Plantillas ocultas temporalmente; se conservan los datos y su editor.
    if (page === "ajustes-plantillas") page = "ajustes";
    if (page === "ajustes-tarifas") {
      root.innerHTML = settingsBack() + tariffSettings();
      root
        .querySelector("#glass-tariff-form")
        .addEventListener("submit", saveGlassTariff);
      return;
    }
    if (page === "proveedores") {
      root.innerHTML = '<div id="supplier-catalog"></div>';
      renderSupplierCatalog(root.firstElementChild);
      return;
    }
    if (page === "herramientas" || page === "consultor" || page === "ajustes") {
      root.innerHTML =
        page === "herramientas"
          ? toolHome()
          : page === "consultor"
            ? settingsBack("Herramientas", "herramientas") + consult()
            : settingsHome();
      VSSelectSearch.init(root);
      return;
    }
    const section = {
      "ajustes-general": "general",
      "ajustes-plantillas": "plantillas",
    }[page];
    root.innerHTML = settingsBack();
    if (section) {
      const template = document.createElement("template");
      template.innerHTML = settings();
      root.append(
        template.content.querySelector(
          '[data-settings-section="' + section + '"]',
        ),
      );
    }
  };
  window.vidresSettingsBack = settingsBack;

  window.vidresToolsClick = async (e, navigate) => {
    const t = e.target.closest("button");
    if (!t) return false;
    const host = t.closest("#supplier-catalog");
    if (host && t.hasAttribute("data-supplier-new")) {
      openSupplierEditor(host);
      return true;
    }
    if (host && t.hasAttribute("data-supplier-edit")) {
      const supplier = catalogSuppliers().get(catalogSupplier);
      if (supplier) openSupplierEditor(host, supplier);
      return true;
    }
    if (host && (t.dataset.catalogView || t.dataset.catalogSupplier)) {
      catalogView = t.dataset.catalogView || "suppliers";
      catalogSupplier = t.dataset.catalogSupplier || "";
      catalogQuery = "";
      renderSupplierCatalog(host);
      host.querySelector("h2").focus();
      return true;
    }
    if (
      host &&
      (t.id === "settings-material-prices" || t.dataset.editMaterial)
    ) {
      const id = t.dataset.editMaterial;
      const supplier = catalogSuppliers().get(
        catalogSupplier || productSupplier,
      )?.name;
      window.vidresOpenMaterialPrices(id, supplier);
      document.querySelector("#quote-material-catalog").addEventListener(
        "close",
        () => {
          if (!host.isConnected) return;
          renderSupplierCatalog(host);
          const product =
            id &&
            host.querySelector(`[data-edit-material="${CSS.escape(id)}"]`);
          (product || host.querySelector("#settings-material-prices")).focus();
        },
        { once: true },
      );
      return true;
    }
    if (t.id === "cfg-logo-remove") {
      document.querySelector('[data-company="logo"]').value = "";
      document.querySelector("#cfg-logo-file").value = "";
      document.querySelector("#cfg-logo-preview").textContent = "Vidres Sosa";
      document.querySelector("#cfg-logo-notice").textContent =
        "Pulsa Guardar configuración para aplicar el cambio.";
      return true;
    }
    if (t.dataset.toolGo) {
      navigate(t.dataset.toolGo);
      return true;
    }
    if (t.dataset.tariffDelete || t.id === "tariffs-clear") {
      if (
        !(await VSUI.confirm(
          t.id === "tariffs-clear"
            ? "¿Eliminar todas las tarifas importadas? Los presupuestos conservan sus precios guardados."
            : "¿Eliminar esta tarifa?",
        ))
      )
        return true;
      await VSStorage.local.setItem(
        T,
        JSON.stringify(
          t.id === "tariffs-clear"
            ? []
            : read(T, []).filter((x) => x.id !== t.dataset.tariffDelete),
        ),
      );
      window.dispatchEvent(new Event("vidres-tariffs-change"));
      window.vidresNavigate("ajustes-tarifas");
      document.querySelector("#csv-notice").closest("details").open = true;
      return true;
    }
    if (t.id === "cfg-save") {
      const unit = document.querySelector("#cfg-unit").value,
        energy = document.querySelector("#cfg-energy").value,
        vat = document.querySelector("#cfg-vat").value,
        energyMode = "kg",
        followupDays = Number(
          document.querySelector("#cfg-followup-days").value,
        );
      if (
        vat.trim() === "" ||
        !Number.isFinite(Number(vat)) ||
        Number(vat) < 0 ||
        Number(vat) > 100 ||
        !Number.isFinite(Number(energy)) ||
        Number(energy) < 0 ||
        !Number.isInteger(followupDays) ||
        followupDays < 1 ||
        followupDays > 365
      ) {
        VSUI.notice("Revisa el IVA, recargo y días de seguimiento");
        return true;
      }
      const company = Object.fromEntries(
        [...document.querySelectorAll("[data-company]")].map((el) => [
          el.dataset.company,
          el.value.trim(),
        ]),
      );
      if (
        !Number.isInteger(Number(company.validity)) ||
        Number(company.validity) < 1
      ) {
        VSUI.notice("La validez debe ser un número de días positivo");
        return true;
      }
      await VSStorage.write(C, {
        ...config(),
        legacyDimensionUnit:
          config().legacyDimensionUnit ||
          (config().unit === "mm" ? "mm" : "cm"),
        unit,
        energy,
        vat: Number(vat),
        energyMode,
        followupDays,
        company,
        whatsappTemplate: document
          .querySelector("#cfg-whatsapp-template")
          .value.trim(),
      });
      document.querySelector("#cfg-notice").textContent =
        "Configuración guardada en el servidor.";
      return true;
    }
    if (t.dataset.pdfRemove !== undefined) {
      const pdfs = read(P, []);
      pdfs.splice(Number(t.dataset.pdfRemove), 1);
      await VSStorage.local.setItem(P, JSON.stringify(pdfs));
      window.vidresToolsRender("ajustes-tarifas");
      document.querySelector("#pdf-notice").closest("details").open = true;
      return true;
    }
    if (t.id === "plantilla-new") {
      openPlantillaEditor();
      return true;
    }
    if (t.dataset.plantillaEdit) {
      openPlantillaEditor(t.dataset.plantillaEdit);
      return true;
    }
    if (t.dataset.plantillaDelete) {
      if (await VSUI.confirm("¿Eliminar esta plantilla?")) {
        await VSStorage.local.setItem(
          PL,
          JSON.stringify(
            plantillas().filter((x) => x.id !== t.dataset.plantillaDelete),
          ),
        );
        window.vidresToolsRender("ajustes-plantillas");
      }
      return true;
    }
    return false;
  };
  window.vidresToolsInput = (e) => {
    if (e.target.id === "tariff-glass-search")
      document.querySelector("#tariff-glass-results").innerHTML =
        window.vidresTariffs.glassTable(e.target.value);
    if (e.target.id === "consult-search") {
      query = e.target.value;
      const f = consultTariffs().filter(
        (t) =>
          (selected === "all" || t.id === selected) &&
          window.vidresTariffs.matches(t, query),
      );
      document.querySelector("#consult-results").innerHTML = results(f);
    }
  };
  window.vidresToolsChange = async (e) => {
    if (e.target.id === "cfg-logo-file") {
      const file = e.target.files?.[0],
        notice = document.querySelector("#cfg-logo-notice");
      if (!file) return;
      let bitmap;
      try {
        if (
          !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
            file.type,
          ) ||
          file.size > 2000000
        )
          throw Error("Selecciona un PNG, JPG, WebP o GIF de hasta 2 MB.");
        bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas"),
          scale = Math.min(1, 480 / bitmap.width, 180 / bitmap.height);
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas
          .getContext("2d")
          .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        let logo;
        for (const quality of [0.9, 0.75, 0.55, 0.35]) {
          logo = canvas.toDataURL("image/webp", quality);
          if (VSUtils.isCompanyLogo(logo)) break;
        }
        if (!VSUtils.isCompanyLogo(logo))
          throw Error(
            "El logo tiene demasiado detalle. Selecciona una imagen más sencilla.",
          );
        document.querySelector('[data-company="logo"]').value = logo;
        const image = document.createElement("img");
        image.src = logo;
        image.alt = "Logo de empresa";
        image.className = "company-logo-preview";
        document.querySelector("#cfg-logo-preview").replaceChildren(image);
        notice.textContent =
          "Logo preparado. Pulsa Guardar configuración para aplicarlo.";
      } catch (error) {
        notice.textContent = error.message;
      } finally {
        bitmap?.close();
      }
      return;
    }
    if (e.target.id === "consult-filter") {
      selected = e.target.value;
      window.vidresToolsRender("consultor");
      return;
    }
    if (e.target.id === "cfg-csv") {
      const file = e.target.files?.[0];
      if (!file) return;
      const notice = document.querySelector("#csv-notice");
      try {
        if (file.size > 250000)
          throw Error("CSV demasiado grande (máximo 250 KB).");
        const raw = (await file.text())
          .replace(/^\uFEFF/, "")
          .trim()
          .split(/\r?\n/);
        const sep = raw[0].includes(";") ? ";" : ",";
        const head = raw
          .shift()
          .split(sep)
          .map((x) => x.trim().toLowerCase());
        const indices = ["nombre", "precio_m2", "precio_ml"].map((x) =>
          head.indexOf(x),
        );
        if (indices.some((x) => x < 0))
          throw Error("Columnas necesarias: nombre,precio_m2,precio_ml.");
        const items = raw.filter(Boolean).map((line, i) => {
          const parts = line
            .split(sep)
            .map((x) => x.trim().replace(/^"|"$/g, ""));
          const price = Number((parts[indices[1]] || "").replace(",", ".")),
            edge = Number((parts[indices[2]] || "0").replace(",", ".")),
            name = parts[indices[0]];
          if (
            !name ||
            !Number.isFinite(price) ||
            price <= 0 ||
            !Number.isFinite(edge) ||
            edge < 0
          )
            throw Error("Error en fila " + (i + 2));
          return { id: "T-" + Date.now() + "-" + i, name, price, edge };
        });
        if (!items.length) throw Error("CSV sin artículos.");
        await VSStorage.local.setItem(
          T,
          JSON.stringify(window.vidresTariffs.merge(read(T, []), items)),
        );
        window.dispatchEvent(new Event("vidres-tariffs-change"));
        window.vidresNavigate("ajustes-tarifas");
        document.querySelector("#csv-notice").closest("details").open = true;
        document.querySelector("#csv-notice").textContent =
          items.length + " artículos importados o actualizados.";
      } catch (err) {
        notice.textContent = err.message;
      }
      return;
    }
    if (e.target.id === "cfg-pdf") {
      const file = e.target.files?.[0];
      if (!file) return;
      const notice = document.querySelector("#pdf-notice");
      if (
        file.type !== "application/pdf" &&
        !file.name.toLowerCase().endsWith(".pdf")
      ) {
        notice.textContent = "Selecciona un archivo PDF.";
        return;
      }
      if (file.size > 15000000) {
        notice.textContent = "El PDF supera 15 MB.";
        return;
      }
      try {
        const pdfs = read(P, []);
        pdfs.push({
          name: file.name,
          date: new Date().toLocaleDateString("es-ES"),
        });
        await VSStorage.local.setItem(P, JSON.stringify(pdfs));
        window.vidresToolsRender("ajustes-tarifas");
        document.querySelector("#pdf-notice").closest("details").open = true;
        document.querySelector("#pdf-notice").textContent =
          "PDF registrado por nombre. El archivo NO se ha guardado ni enviado al servidor; queda pendiente de procesamiento.";
      } catch (err) {
        notice.textContent = "No se pudo registrar el PDF: " + err.message;
      }
      return;
    }
  };
  const plantillaTypes = [
    "Laminado",
    "Templado",
    "Cámara",
    "Monolítico",
    "Otro",
  ];
  function plantillaPieceRow(p = {}) {
    const row = document.createElement("div");
    row.className = "plantilla-piece";
    row.innerHTML =
      '<label>Tipo de vidrio<select data-pp="tipo">' +
      plantillaTypes
        .map(
          (o) =>
            "<option" +
            (p.tipo === o ? " selected" : "") +
            ">" +
            esc(o) +
            "</option>",
        )
        .join("") +
      '</select></label><label>Espesor (mm)<input data-pp="espesor" type="number" inputmode="decimal" min="0" step="0.1" value="' +
      esc(p.espesor || "") +
      '"></label><label>Observaciones<input data-pp="observaciones" maxlength="500" value="' +
      esc(p.observaciones || "") +
      '"></label><button type="button" data-pp-remove>Quitar pieza</button>';
    return row;
  }
  function openPlantillaEditor(id = "") {
    const dialog = document.querySelector("#plantilla-editor");
    if (!dialog) return;
    const form = dialog.querySelector("#plantilla-form"),
      t = id ? plantillas().find((x) => x.id === id) : null;
    form.reset();
    form.elements.id.value = t?.id || "";
    form.elements.nombre.value = t?.nombre || "";
    form.elements.descripcion.value = t?.descripcion || "";
    form.elements.tipoCliente.value = t?.tipoCliente || "Particular";
    form.elements.notas.value = t?.notas || "";
    const list = dialog.querySelector("#plantilla-piezas");
    list.replaceChildren();
    for (const p of t?.piezas || []) list.appendChild(plantillaPieceRow(p));
    dialog.querySelector("#plantilla-title").textContent = t
      ? "Editar plantilla"
      : "Nueva plantilla";
    dialog.showModal();
  }
  const plantillaDialog = document.querySelector("#plantilla-editor");
  if (plantillaDialog) {
    const form = plantillaDialog.querySelector("#plantilla-form");
    plantillaDialog
      .querySelector("#plantilla-cancel")
      .addEventListener("click", () => plantillaDialog.close());
    plantillaDialog
      .querySelector("#plantilla-add-pieza")
      .addEventListener("click", () => {
        plantillaDialog
          .querySelector("#plantilla-piezas")
          .appendChild(plantillaPieceRow());
      });
    plantillaDialog
      .querySelector("#plantilla-piezas")
      .addEventListener("click", (e) => {
        const b = e.target.closest("[data-pp-remove]");
        if (b) b.closest(".plantilla-piece").remove();
      });
    form.addEventListener(
      "submit",
      VSForms.guard(async (e) => {
        e.preventDefault();
        const data = new FormData(form),
          nombre = String(data.get("nombre") || "").trim();
        if (!nombre) return;
        const piezas = [
          ...plantillaDialog.querySelectorAll(".plantilla-piece"),
        ].map((row) => ({
          tipo: row.querySelector('[data-pp="tipo"]').value,
          espesor: row.querySelector('[data-pp="espesor"]').value.trim(),
          observaciones: row
            .querySelector('[data-pp="observaciones"]')
            .value.trim(),
        }));
        const item = {
          id: String(data.get("id") || "") || "T-" + crypto.randomUUID(),
          nombre,
          descripcion: String(data.get("descripcion") || "").trim(),
          tipoCliente: String(data.get("tipoCliente") || "Particular"),
          notas: String(data.get("notas") || "").trim(),
          piezas,
        };
        const list = plantillas(),
          i = list.findIndex((x) => x.id === item.id);
        if (i < 0) list.push(item);
        else list[i] = item;
        await VSStorage.local.setItem(PL, JSON.stringify(list));
        plantillaDialog.close();
        window.vidresToolsRender("ajustes-plantillas");
      }),
    );
  }
  window.vidresPlantillasList = plantillas;
  window.vidresPlantillasSave = async (arr) =>
    await VSStorage.local.setItem(PL, JSON.stringify(arr));
  plantillas();
})();
