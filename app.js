"use strict";
window.vidresAppReady = (async () => {
  await VSStorage.ready;
  await VSBackup.recover();
  const { esc, num, money, round6 } = VSUtils;

  const KEY = "vidres-sosa-demo-v01";
  const legacyStatuses = {
    Instalado: "Instalado pendiente de cobro",
    Colocado: "Instalado pendiente de cobro",
    "Pendiente de cobro": "Instalado pendiente de cobro",
    "En curso": "Medido",
    "En medición": "Medido",
    "En producción": "Medido",
    Presupuestado: "Presupuesto entregado",
  };
  const normalizeJobs = (items) =>
    items.map((j) => ({
      ...j,
      estado: legacyStatuses[j.estado] || j.estado,
    }));
  let jobs = normalizeJobs(VSStorage.read(KEY, []));
  let page = "inicio",
    editing = null,
    search = "";
  let usersBackPage = "ajustes";
  const isSettingsPage = (value) =>
    value === "ajustes" || value.startsWith("ajustes-") || value === "usuarios";
  const {
    homeBlocks,
    homeSettingsHtml,
    calendarHtml,
    dashboardHtml,
    statusClass,
  } = VSHomeView;
  const homeDefaults = { view: "dashboard", blocks: Object.keys(homeBlocks) };
  let homePreferences =
    (await VSAuth.json("/api/preferences/home")).home || homeDefaults;
  let homeView = homePreferences.view;
  let homeNotice = "";
  let shownMonth = new Date();
  let calendarMode = window.matchMedia?.("(max-width: 600px)").matches
    ? "agenda"
    : "month";
  const $ = (s) => document.querySelector(s);
  const floatingDefaults = ["personalizar"];
  const floatingActions = $("#floating-actions");
  const floatingButtons = [...floatingActions.querySelectorAll("button")];
  const floatingLabel = (button) =>
    button.getAttribute("aria-label") || button.textContent.trim();
  function renderFloatingActions() {
    const selected = homePreferences.floating ?? floatingDefaults;
    for (const button of floatingButtons) {
      const action = button.dataset.floatingAction;
      button.hidden =
        !selected.includes(action) ||
        (["nota", "personalizar"].includes(action) && page !== "inicio");
    }
    const count = floatingButtons.filter((button) => !button.hidden).length;
    floatingActions.hidden = count === 0;
    floatingActions.classList.toggle("two-rows", count > 3);
  }
  function floatingSettingsHtml() {
    const selected = homePreferences.floating ?? floatingDefaults;
    return (
      window.vidresSettingsBack() +
      panel(
        "Botones flotantes",
        `<form id="floating-preferences-form" class="home-personalization">
          <p>Elige qué accesos aparecen en el móvil. La selección se guarda en tu cuenta.</p>
          <fieldset>
            <legend>Accesos visibles</legend>
            ${floatingButtons
              .map((button) => {
                const action = button.dataset.floatingAction;
                return `<label class="home-block-option">
                  <input type="checkbox" name="floating" value="${action}" ${selected.includes(action) ? "checked" : ""}>
                  <span>${esc(floatingLabel(button))}</span>
                </label>`;
              })
              .join("")}
          </fieldset>
          <div class="home-preferences-actions">
            <button type="submit" class="primary">Guardar botones</button>
            <button type="button" data-floating-reset>Restablecer</button>
          </div>
          <p role="status"></p>
        </form>`,
      )
    );
  }

  function statusIcon(state) {
    return VSUtils.icon(
      {
        critico: "aviso",
        pendiente: "reloj",
        finalizado: "marca",
        cobro: "cobro",
        medido: "lapiz",
        "presupuesto-entregado": "documento",
        "para-instalar": "calendario",
      }[statusClass(state)] || "documento",
    );
  }
  function status(state, archived = false) {
    if (archived)
      return `<span class="pill archivado">${VSUtils.icon("documento")}Archivado</span>`;
    return (
      '<span class="pill ' +
      statusClass(state) +
      '">' +
      statusIcon(state) +
      esc(VSUtils.jobStatusLabel(state)) +
      "</span>"
    );
  }
  let savingListStatus = false;
  let listStatusTimer;
  function listStatusSelect(job) {
    const states = [...form.elements.estado.options].map(
      (option) => option.value,
    );
    const displayedStatus = [
      "Instalado",
      "Colocado",
      "Pendiente de cobro",
    ].includes(job.estado)
      ? "Instalado pendiente de cobro"
      : job.estado;
    const fallback = states.includes(displayedStatus)
      ? ""
      : '<option value="" selected disabled>' +
        esc(job.estado || "Sin estado") +
        "</option>";
    return (
      '<span class="pill job-status-select ' +
      statusClass(job.estado) +
      '">' +
      statusIcon(job.estado) +
      '<select data-job-status="' +
      esc(job.id) +
      '" aria-label="Cambiar estado de ' +
      esc(job.id) +
      '"' +
      (savingListStatus ? " disabled" : "") +
      ">" +
      fallback +
      states
        .map(
          (state) =>
            '<option value="' +
            esc(state) +
            '"' +
            (state === displayedStatus ? " selected" : "") +
            ' class="' +
            statusClass(state) +
            '"' +
            ">" +
            esc(VSUtils.jobStatusLabel(state)) +
            "</option>",
        )
        .join("") +
      "</select></span>"
    );
  }
  function table(items) {
    if (!items.length)
      return '<p class="muted">No hay trabajos en esta sección.</p>';
    return (
      "<table><thead><tr><th>Referencia</th><th>Cliente</th><th>Trabajo</th><th>Estado</th><th>Fecha</th><th></th></tr></thead><tbody>" +
      items
        .map(
          (j) =>
            "<tr><td>" +
            esc(j.id) +
            "</td><td>" +
            esc(VSUtils.jobLabel(j)) +
            "</td><td>" +
            esc(j.descripcion) +
            "</td><td>" +
            status(j.estado, isArchived(j)) +
            "</td><td>" +
            esc(j.fecha || "—") +
            '</td><td><button class="edit" data-id="' +
            esc(j.id) +
            '">Editar</button></td></tr>',
        )
        .join("") +
      "</tbody></table>"
    );
  }
  const isClosed = (j) =>
    [
      "Instalado pendiente de cobro",
      "Instalado",
      "Colocado",
      "Pendiente de cobro",
      "Finalizado",
    ].includes(j.estado);
  const pendingInvoice = (j) =>
    !isArchived(j) &&
    !j.facturado &&
    j.estado === "Instalado pendiente de cobro";
  const isArchived = (j) => Boolean(j.archivadoEn);
  const localToday = () => {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  };
  let searchArchive = false;
  let jobScope = "activos",
    jobFocus = "";
  const usagePanel = document.querySelector(".ai-usage");
  const emptyJobFilters = () => ({
    estado: "",
    responsable: "",
    tipoCliente: "",
    createdFrom: "",
    createdTo: "",
  });
  let filters = emptyJobFilters();
  const jobOrders = {
    "id:asc": "Referencia: menor a mayor",
    "id:desc": "Referencia: mayor a menor",
    "creation:desc": "Creación: más recientes primero",
    "creation:asc": "Creación: más antiguos primero",
    "cliente:asc": "Cliente: A–Z",
    "cliente:desc": "Cliente: Z–A",
    "responsable:asc": "Responsable: A–Z",
    "responsable:desc": "Responsable: Z–A",
    "fecha:asc": "Cita: más próximas primero",
    "fecha:desc": "Cita: más lejanas primero",
  };
  const jobOrderKey = "vidres-job-order-v1:" + VSAuth.user.id;
  let jobOrder = "creation:desc";
  let jobOrderNotice = "";
  try {
    const saved = localStorage.getItem(jobOrderKey);
    if (Object.hasOwn(jobOrders, saved)) jobOrder = saved;
  } catch {}
  const options = (values, selected, label = (v) => v) =>
    '<option value="">Todos</option>' +
    values
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "es"))
      .map(
        (v) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (v === selected ? "selected" : "") +
          ">" +
          esc(label(v)) +
          "</option>",
      )
      .join("");
  let milestoneFilter = "",
    milestoneCompletion = "done";
  function jobCards(items, editableStatus = false) {
    if (!items.length)
      return '<div class="empty-state"><strong>No hay trabajos que coincidan</strong><p>Prueba otros filtros o crea un nuevo parte.</p></div>';
    const quotedJobs = new Set(
      page === "trabajos"
        ? VSStorage.read(VSStorage.keys.presupuestos, []).map(
            (quote) => quote.job,
          )
        : [],
    );
    return (
      '<div class="job-cards">' +
      items
        .map((j) => {
          const location = [j.direccion, j.poblacion]
            .map((value) => String(value || "").trim())
            .filter(Boolean)
            .join(" · ");
          return (
            '<article class="job-card"><div class="job-card-top"><span class="job-ref">' +
            esc(j.id) +
            "</span>" +
            (editableStatus
              ? listStatusSelect(j) +
                (isArchived(j) ? status(j.estado, true) : "")
              : status(j.estado, isArchived(j))) +
            "</div><h3>" +
            esc(j.cliente) +
            "</h3>" +
            (location
              ? `<div class="job-location">${VSUtils.icon("ubicacion")}<span>${esc(location)}</span></div>`
              : "") +
            (VSUtils.jobReference(j)
              ? `<div class="job-ref-label">${esc(VSUtils.jobReference(j))}</div>`
              : "") +
            VSMilestones.badges(j) +
            '<p data-result-field="description">' +
            esc(j.descripcion) +
            '</p><div class="job-meta" data-result-field="metadata"><span>' +
            VSUtils.icon("calendario") +
            " " +
            esc(j.fecha || "Sin fecha") +
            "</span><span>" +
            VSUtils.icon("persona") +
            " " +
            esc(j.responsable || "Sin asignar") +
            "</span><span>" +
            esc(j.tipoCliente || "Particular") +
            "</span>" +
            (quotedJobs.has(j.id)
              ? '<span><b class="job-quote-check">' +
                VSUtils.icon("marca") +
                "</b> Presupuesto</span>"
              : "") +
            '<span class="job-created">Creación: ' +
            esc(VSUtils.jobCreatedDate(j) || "Sin fecha registrada") +
            '</span></div><button type="button" class="job-open" data-id="' +
            esc(j.id) +
            '">Ver y editar trabajo</button>' +
            (editableStatus
              ? VSMilestones.matchingPieces(j, search)
                  .map(
                    (p) =>
                      '<button type="button" class="job-open" data-piece-job="' +
                      esc(j.id) +
                      '" data-piece-id="' +
                      esc(p.id) +
                      '">Ver vidrio · ' +
                      esc(p.matricula) +
                      "</button>",
                  )
                  .join("")
              : "") +
            (j.estado === "Finalizado" && !isArchived(j)
              ? '<button type="button" class="job-archive" data-job-archive="' +
                esc(j.id) +
                '">Archivar</button>'
              : "") +
            (isArchived(j)
              ? '<button type="button" class="job-unarchive" data-job-unarchive="' +
                esc(j.id) +
                '">Reabrir expediente</button>'
              : "") +
            "</article>"
          );
        })
        .join("") +
      "</div>"
    );
  }
  function workFilters() {
    const states = VSUtils.jobStatuses;
    return (
      '<div class="simple-work-search"><label>Buscar trabajo<input id="search" type="search" placeholder="Cliente, fecha, dirección, referencia o matrícula" value="' +
      esc(search) +
      '"></label><label>Ordenar por<select id="job-order">' +
      Object.entries(jobOrders)
        .map(
          ([value, label]) =>
            '<option value="' +
            value +
            '"' +
            (jobOrder === value ? " selected" : "") +
            ">" +
            label +
            "</option>",
        )
        .join("") +
      '</select></label></div><label><input id="job-search-archive" type="checkbox" ' +
      (searchArchive ? "checked" : "") +
      '> Buscar también en archivo</label><details class="advanced-work-filters"><summary>Más filtros</summary><div class="work-filters"><label>Mostrar<select id="job-scope">' +
      [
        ["activos", "Activos"],
        ["cobros", "Pendiente de facturar"],
        ["finalizados", "Finalizados sin archivar"],
        ["archivo", "Archivo"],
        ["todos", "Todos los trabajos"],
      ]
        .map(
          ([value, label]) =>
            '<option value="' +
            value +
            '" ' +
            (jobScope === value ? "selected" : "") +
            ">" +
            label +
            "</option>",
        )
        .join("") +
      '</select></label><label>Estado<select data-filter="estado">' +
      options(states, filters.estado, VSUtils.jobStatusLabel) +
      '</select></label><label>Responsable<select data-filter="responsable">' +
      options(
        [...new Set(jobs.map((j) => j.responsable))],
        filters.responsable,
      ) +
      '</select></label><label>Tipo de cliente<select data-filter="tipoCliente">' +
      options(
        ["Particular", "Vitralia", "Mapfre", "Otros"],
        filters.tipoCliente,
      ) +
      '</select></label><label>Creación desde<input type="date" data-filter="createdFrom" value="' +
      esc(filters.createdFrom) +
      '"' +
      (filters.createdTo ? ' max="' + esc(filters.createdTo) + '"' : "") +
      '></label><label>Creación hasta<input type="date" data-filter="createdTo" value="' +
      esc(filters.createdTo) +
      '"' +
      (filters.createdFrom ? ' min="' + esc(filters.createdFrom) + '"' : "") +
      "></label></div>" +
      VSMilestones.controls("jobs") +
      '<p class="muted">El rango incluye ambos días. Los expedientes sin fecha de creación registrada no aparecen al filtrar por creación.</p></details>' +
      '<button type="button" data-jobs-clear>Limpiar filtros</button><p role="status" class="muted">' +
      esc(jobOrderNotice) +
      "</p>"
    );
  }

  // Fichas locales de clientes y mediciones por pieza; se conserva la estructura de trabajos existente.
  const CLIENT_KEY = "vidres-clientes-v1",
    NOTE_KEY = "vidres-notas-v1",
    MEASURE_KEY = "vidres-mediciones-v1";
  const safeRead = (key, fallback) => {
    try {
      const v = JSON.parse(VSStorage.local.getItem(key));
      return Array.isArray(v) ? v : fallback;
    } catch {
      return fallback;
    }
  };
  let clients = safeRead(CLIENT_KEY, []),
    notes = safeRead(NOTE_KEY, []),
    measurements = VSStorage.measurements.get();
  async function saveNotes(change) {
    await VSStorage.updateValues((state) => change((state[NOTE_KEY] ??= [])));
    notes = VSStorage.read(NOTE_KEY, []);
  }
  async function changeMeasures(change) {
    await VSStorage.updateValues((state) =>
      change((state[VSStorage.keys.mediciones] ??= [])),
    );
    measurements = VSStorage.measurements.get();
  }
  const normName = (name) =>
    String(name || "")
      .trim()
      .toLocaleLowerCase("es");
  const clientNames = () =>
    [
      ...new Set(
        [...clients.map((c) => c.nombre), ...jobs.map((j) => j.cliente)]
          .map((name) => String(name || "").trim())
          .filter(Boolean)
          .map((name, _, names) =>
            names.find((n) => normName(n) === normName(name)),
          ),
      ),
    ].sort((a, b) => a.localeCompare(b, "es"));
  window.vidresClientNames = clientNames;
  const phoneClean = (p) => String(p || "").replace(/[^+0-9]/g, "");
  const clientSearchText = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es");
  const clientCountLabel = (count) =>
    count + (count === 1 ? " cliente" : " clientes");
  const normClientMatch = (value) =>
    clientSearchText(value).trim().replace(/\s+/g, " ");
  function clientJobsHtml(items, quoted) {
    if (!items.length) return '<p class="muted">Sin trabajos registrados.</p>';
    return (
      '<div class="client-jobs-list">' +
      items
        .map((j) => {
          const ref = VSUtils.jobReference(j);
          const archived = isArchived(j);
          return `<div class="client-job-item ${statusClass(j.estado, archived)}">
      <div class="client-job-top"><strong>${esc(j.id)}</strong>${status(j.estado, archived)}</div>
      ${ref ? '<span class="job-ref-label">' + esc(ref) + "</span>" : ""}
      <div>${esc(j.descripcion || "")}</div>
      <div class="client-job-meta"><span>${esc(j.fecha || VSUtils.jobCreatedDate(j) || "Sin fecha")}</span>${quoted.has(j.id) ? "" : "<span>Sin presupuesto en app</span>"}</div>
      <button type="button" class="client-job-open" data-id="${esc(j.id)}">Abrir ficha</button></div>`;
        })
        .join("") +
      "</div>"
    );
  }
  function clientsHtml() {
    clients = VSStorage.read(CLIENT_KEY, []);
    const allQuotes = VSStorage.read(VSStorage.keys.presupuestos, []);
    const quoted = new Set();
    const owners = new Map();
    const knownIds = new Set(clients.map((c) => c.id).filter(Boolean));
    for (const q of allQuotes) {
      if (!q.job) continue;
      quoted.add(q.job);
      if (!knownIds.has(q.clientId)) continue;
      if (!owners.has(q.job)) owners.set(q.job, new Set());
      owners.get(q.job).add(q.clientId);
    }
    const names = new Set(clients.map((c) => normClientMatch(c.nombre)));
    const list = clients.map((c) => ({ ...c, key: c.id || c.nombre }));
    const extra = new Map();
    for (const j of jobs) {
      const name = normClientMatch(j.cliente);
      if (name && !names.has(name) && !owners.has(j.id) && !extra.has(name))
        extra.set(name, j.cliente.trim());
    }
    for (const nombre of [...extra.values()].sort((a, b) =>
      a.localeCompare(b, "es"),
    ))
      list.push({ nombre, key: nombre });
    const closed = (j) => Number(isArchived(j) || j.estado === "Finalizado");
    const recent = (j) => VSUtils.jobCreatedDate(j) || j.fecha || "";
    const ordered = [...jobs].sort(
      (a, b) => closed(a) - closed(b) || recent(b).localeCompare(recent(a)),
    );
    $("#client-count").textContent = clientCountLabel(list.length);
    return (
      '<div class="client-search-row"><div class="client-search-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input id="client-search" type="search" aria-label="Buscar clientes" placeholder="Nombre, referencia, dirección o teléfono" aria-controls="client-results" autocomplete="off"></div></div><div id="client-results">' +
      (!list.length
        ? '<div class="empty-state">Todavía no hay clientes. Añade una ficha para empezar.</div>'
        : list
            .map((c) => {
              const name = c.nombre;
              const match = normClientMatch(name);
              const quotes = allQuotes.filter((q) =>
                q.clientId
                  ? q.clientId === c.id
                  : !c.id && normClientMatch(q.client) === match,
              );
              const linked = new Set(quotes.map((q) => q.job));
              const items = ordered.filter((j) =>
                owners.has(j.id)
                  ? owners.get(j.id).has(c.id)
                  : normClientMatch(j.cliente) === match || linked.has(j.id),
              );
              const tel = phoneClean(c.telefono);
              return (
                '<article class="client-card" data-client-search="' +
                esc(
                  clientSearchText(
                    [
                      name,
                      c.direccion,
                      c.telefono,
                      c.email,
                      ...items.flatMap((j) => [
                        isArchived(j)
                          ? "archivado"
                          : VSUtils.jobStatusLabel(j.estado),
                        j.referencia,
                        j.direccion,
                        j.telefono,
                        j.descripcion,
                        j.id,
                      ]),
                    ].join(" "),
                  ),
                ) +
                '" data-client-phone="' +
                esc(String(c.telefono || "").replace(/\D/g, "")) +
                '"><div class="client-heading"><div><h3>' +
                esc(name) +
                '</h3><span class="muted" data-result-field="count">' +
                items.length +
                (items.length === 1 ? " trabajo" : " trabajos") +
                '</span></div><button type="button" data-client-edit="' +
                esc(c.key) +
                '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/></svg>Editar ficha</button></div><p data-result-field="address">' +
                esc(c.direccion || "Dirección no indicada") +
                '</p><p class="muted" data-result-field="price">' +
                (c.priceProfile?.mode === "fixed"
                  ? "Tarifa de venta del vidrio: " +
                    esc(c.priceProfile.value) +
                    " €/m²"
                  : "Margen personalizado: " +
                    esc(
                      c.priceProfile?.mode === "markup"
                        ? c.priceProfile.value
                        : 0,
                    ) +
                    " %") +
                '</p><div class="client-actions" data-result-field="contact"><span>' +
                esc(c.telefono || "Sin teléfono") +
                "</span>" +
                (tel
                  ? '<a href="tel:' +
                    esc(tel) +
                    '">Llamar</a><a target="_blank" rel="noopener noreferrer" href="https://wa.me/' +
                    esc(tel.replace(/^\+/, "")) +
                    '">WhatsApp</a>'
                  : "") +
                (c.direccion
                  ? '<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=' +
                    encodeURIComponent(c.direccion) +
                    '">Mapa</a>'
                  : "") +
                '</div><details data-result-field="history"><summary>Historial de trabajos (' +
                items.length +
                ")</summary>" +
                clientJobsHtml(items, quoted) +
                '</details><details data-result-field="quotes"><summary>Presupuestos (' +
                quotes.length +
                ")</summary>" +
                (quotes
                  .map(
                    (q) =>
                      "<p>" +
                      esc(q.id) +
                      " · " +
                      esc(q.status || "Borrador") +
                      ' <button type="button" data-client-quote="' +
                      esc(q.id) +
                      '">Abrir presupuesto</button><br>' +
                      VSQuoteDocuments.profitBadge(
                        window.vidresQuoteProfitInfo(q),
                      ) +
                      "</p>",
                  )
                  .join("") || '<p class="muted">Sin presupuestos.</p>') +
                "</details></article>"
              );
            })
            .join("")) +
      '</div><p id="client-no-results" class="empty-state" hidden>No hay clientes que coincidan con la búsqueda.</p>'
    );
  }
  document.addEventListener("click", (e) => {
    const button = e.target.closest("[data-client-quote]");
    if (button) window.vidresQuoteOpenSaved?.(button.dataset.clientQuote);
  });
  function clientEditor(name = "") {
    const existing = clients.find((c) => (c.id || c.nombre) === name) || {};
    const dialog = document.querySelector("#client-editor");
    dialog.dataset.clientKey = name;
    dialog.querySelector('[name="nombre"]').value = existing.nombre || name;
    dialog.querySelector('[name="telefono"]').value = existing.telefono || "";
    dialog.querySelector('[name="direccion"]').value = existing.direccion || "";
    dialog.querySelector('[name="nif"]').value =
      existing.nif || existing.cif || "";
    dialog.querySelector('[name="email"]').value = existing.email || "";
    dialog.querySelector('[name="priceMode"]').value =
      existing.priceProfile?.mode || "markup";
    dialog.querySelector('[name="priceValue"]').value =
      existing.priceProfile?.value ?? 0;
    VSSelectSearch.init(dialog);
    dialog.showModal();
  }
  function measurementEditor(id, jobId, draw = false) {
    const m = measurements.find((x) => x.id === id),
      dialog = document.querySelector("#measure-editor"),
      form = dialog.querySelector("form");
    form.reset();
    form.elements.id.value = m?.id || "";
    form.elements.trabajo.innerHTML = jobs
      .map((j) => VSSelectSearch.jobOption(j))
      .join("");
    if (m)
      for (const k of [
        "trabajo",
        "ancho",
        "alto",
        "espesor",
        "tipo",
        "cantidad",
        "observaciones",
      ])
        form.elements[k].value = m[k] ?? "";
    else if (jobId) form.elements.trabajo.value = jobId;
    VSSelectSearch.init(form);
    VSMeasureInput.init(form);
    for (const key of ["ancho", "alto"]) {
      form.querySelector(`[data-measure-label="${key}"]`).textContent =
        `${key === "ancho" ? "Ancho" : "Alto"} (${VSMeasureInput.unit()})`;
      VSMeasureInput.set(form.elements[key], m?.[key] ?? "");
    }
    window.vidresSketch.mount(
      document.querySelector("#measure-sketch"),
      m?.croquis,
      {
        ...(m
          ? {
              onAccept: async (croquis) => {
                await changeMeasures((list) => {
                  const target = list.find((x) => x.id === m.id);
                  if (!target) throw Error("La medición ya no existe");
                  target.croquis = croquis;
                });
              },
            }
          : {}),
        onUseDims: async ({ ancho, alto }) => {
          const measureForm = document.querySelector("#measure-form");
          const setMeasure = async (name, value) => {
            if (value == null) return;
            const input = measureForm.elements[name];
            if (!input) return;
            if (
              input.value.trim() !== "" &&
              !(await VSUI.confirm(
                `El campo ${name} ya tiene ${input.value}. ¿Sustituirlo por ${value}?`,
              ))
            )
              return;
            VSMeasureInput.set(input, value);
            updateMeasurementArea(measureForm);
          };
          await setMeasure("ancho", ancho);
          await setMeasure("alto", alto);
        },
      },
    );
    updateMeasurementArea(form);
    dialog.showModal();
    if (draw)
      window.vidresSketch.open(document.querySelector("#measure-sketch"));
  }
  function updateMeasurementArea(form) {
    const { ancho, alto, cantidad } = form.elements;
    const area = VSMeasurementsView.measurementArea({
      ancho: VSMeasureInput.read(ancho).cm,
      alto: VSMeasureInput.read(alto).cm,
      cantidad: cantidad.value,
    });
    form.querySelector("#measure-area").textContent =
      area.toFixed(4) + " m² reales";
  }
  $("#measure-form").addEventListener("input", (event) => {
    if (["ancho", "alto", "cantidad"].includes(event.target.name))
      updateMeasurementArea(event.currentTarget);
  });
  function panel(title, body) {
    return (
      '<section class="panel"><h2>' + title + "</h2>" + body + "</section>"
    );
  }
  const listViews = { compact: "Lista compacta", cards: "Tarjetas" };
  const jobLayout = {
    results: ".job-cards",
    views: listViews,
    view: "cards",
    fields: {
      description: "Descripciones",
      metadata: "Cita, creación, responsable y tipo de cliente",
      milestones: "Hitos de trabajos",
    },
  };
  const layouts = {
    trabajos: jobLayout,
    criticos: jobLayout,
    mediciones: {
      results: ".measure-list",
      views: listViews,
      view: "cards",
      fields: {},
    },
    presupuestos: {
      results: "#quote-saved-results",
      views: listViews,
      view: "compact",
      fields: {},
    },
    clientes: {
      results: "#client-results",
      views: listViews,
      view: "cards",
      hidden: ["address", "price", "contact"],
      fields: {
        count: "Número de trabajos",
        address: "Dirección",
        price: "Tarifa o margen",
        contact: "Teléfono y accesos de contacto",
        history: "Historial de trabajos",
        quotes: "Presupuestos",
      },
    },
  };
  function customizeSection(mountView) {
    const layout = routes[page]?.layout;
    if (!layout || !VSAuth.user) return;
    const host = $("#content");
    const results = host.querySelector(layout.results);
    if (!results) return;
    const { fields, views } = layout;
    const key = "vidres-section-view-v1:" + VSAuth.user.id + ":" + page;
    const defaults = { view: layout.view, hidden: layout.hidden || [] };
    let prefs = defaults;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (page === "clientes") {
        const flag = "vidres-clientes-history-default-v1:" + VSAuth.user.id;
        if (!localStorage.getItem(flag)) {
          if (
            Array.isArray(saved?.hidden) &&
            saved.hidden.includes("history")
          ) {
            saved.hidden = saved.hidden.filter((id) => id !== "history");
            localStorage.setItem(key, JSON.stringify(saved));
          }
          localStorage.setItem(flag, "1");
        }
      }
      if (
        saved &&
        typeof saved.view === "string" &&
        Object.hasOwn(views, saved.view) &&
        Array.isArray(saved.hidden)
      )
        prefs = {
          view: saved.view,
          hidden: saved.hidden.filter(
            (id) => typeof id === "string" && Object.hasOwn(fields, id),
          ),
        };
    } catch {}
    mountView?.(prefs.view);
    if (
      !results.querySelector(
        ".client-card,.job-card,.measure-card,[data-saved-quote]",
      )
    )
      return;
    const fieldSelector = (id) => '[data-result-field="' + id + '"]';
    const toolbar = document.createElement("div");
    toolbar.className = "section-customize";
    toolbar.innerHTML =
      '<button type="button" class="section-customize-trigger" data-section-customize aria-label="Personalizar vista" aria-haspopup="dialog" aria-controls="section-customize-dialog">Personalizar</button>' +
      '<dialog id="section-customize-dialog" class="home-personalization section-personalization" aria-labelledby="section-customize-title"><div class="simple-section-head"><h2 id="section-customize-title">Personalizar vista</h2><button type="button" data-section-close aria-label="Cerrar personalización">Cerrar</button></div><p>Preferencias de este apartado para tu usuario en este navegador.</p><label>Vista<select data-section-view>' +
      Object.entries(views)
        .map(
          ([id, label]) => '<option value="' + id + '">' + label + "</option>",
        )
        .join("") +
      "</select></label><fieldset><legend>Información visible</legend>" +
      Object.entries(fields)
        .filter(([id]) => results.querySelector(fieldSelector(id)))
        .map(
          ([id, label]) =>
            '<label><input type="checkbox" data-section-field="' +
            id +
            '"> ' +
            label +
            "</label>",
        )
        .join("") +
      '</fieldset><button type="button" data-section-reset>Restablecer vista</button><p role="status" data-section-status></p></dialog>';
    const inlineToolbar = host.querySelector(
      ".client-search-row, .work-results",
    );
    if (inlineToolbar) inlineToolbar.append(toolbar);
    else host.prepend(toolbar);
    const dialog = toolbar.querySelector("dialog");
    toolbar.querySelector("[data-section-customize]").onclick = () =>
      dialog.showModal();
    toolbar.querySelector("[data-section-close]").onclick = () =>
      dialog.close();
    if (!toolbar.querySelector("[data-section-field]"))
      toolbar.querySelector("fieldset").hidden = true;
    function apply() {
      if (!mountView)
        results.classList.toggle("section-compact", prefs.view === "compact");
      else if (results.dataset.view !== prefs.view) mountView(prefs.view);
      toolbar.querySelector("select").value = prefs.view;
      for (const id of Object.keys(fields)) {
        results
          .querySelectorAll(fieldSelector(id))
          .forEach((el) =>
            el.classList.toggle(
              "section-field-hidden",
              prefs.hidden.includes(id),
            ),
          );
        const checkbox = toolbar.querySelector(
          '[data-section-field="' + id + '"]',
        );
        if (checkbox) checkbox.checked = !prefs.hidden.includes(id);
      }
    }
    function save() {
      apply();
      try {
        localStorage.setItem(key, JSON.stringify(prefs));
        toolbar.querySelector("[data-section-status]").textContent =
          "Vista guardada.";
      } catch {
        toolbar.querySelector("[data-section-status]").textContent =
          "La vista se ha aplicado, pero no se pudo guardar en este navegador.";
      }
    }
    toolbar.addEventListener("change", (e) => {
      if (e.target.matches("select"))
        prefs = { ...prefs, view: e.target.value };
      if (e.target.matches("[data-section-field]")) {
        const id = e.target.dataset.sectionField;
        prefs = {
          ...prefs,
          hidden: e.target.checked
            ? prefs.hidden.filter((x) => x !== id)
            : [...prefs.hidden, id],
        };
      }
      save();
    });
    toolbar.querySelector("[data-section-reset]").onclick = () => {
      prefs = structuredClone(defaults);
      save();
    };
    apply();
  }

  function homeHtml() {
    return (
      '<div class="home-switch" role="group" aria-label="Vista de Inicio">' +
      '<button type="button" data-home-view="dashboard" class="' +
      (homeView === "dashboard" ? "chosen" : "") +
      '" aria-pressed="' +
      (homeView === "dashboard") +
      '">Panel de gestión</button>' +
      '<button type="button" data-home-view="calendar" class="' +
      (homeView === "calendar" ? "chosen" : "") +
      '" aria-pressed="' +
      (homeView === "calendar") +
      '">Calendario</button></div>' +
      (homeView === "calendar"
        ? calendarHtml(shownMonth, jobs, calendarMode)
        : dashboardHtml({
            jobs,
            notes,
            homePreferences,
            today: localToday(),
            isClosed,
            isArchived,
            pendingInvoice,
            status,
          })) +
      homeSettingsHtml(homeView, homePreferences, homeNotice)
    );
  }
  function jobsHtml() {
    const q =
      !/\d{4}-\d{2}|\d{2}\/\d{2}/.test(search) && /^[+\d\s()-]+$/.test(search)
        ? search.replace(/\D/g, "")
        : search.toLocaleLowerCase("es");
    const filtered = jobs.filter(
      (j) =>
        (jobFocus !== "late" || (j.fecha && j.fecha < localToday())) &&
        (jobFocus !== "today" || j.fecha === localToday()) &&
        (jobFocus !== "undated" || !j.fecha) &&
        (jobScope === "todos" ||
          (searchArchive && search.trim() && isArchived(j)) ||
          (jobScope === "archivo"
            ? isArchived(j)
            : jobScope === "finalizados"
              ? j.estado === "Finalizado" && !isArchived(j)
              : jobScope === "cobros"
                ? pendingInvoice(j)
                : !isClosed(j) && !isArchived(j))) &&
        VSMilestones.matches(
          j,
          "job",
          "",
          milestoneFilter,
          milestoneCompletion,
        ) &&
        VSUtils.jobMatchesCreation(j, filters.createdFrom, filters.createdTo) &&
        (!filters.estado ||
          (legacyStatuses[j.estado] || j.estado) === filters.estado) &&
        (!filters.responsable || j.responsable === filters.responsable) &&
        (!filters.tipoCliente ||
          (j.tipoCliente || "Particular") === filters.tipoCliente) &&
        (VSMilestones.matchingPieces(j, search).length > 0 ||
          [
            j.id,
            j.fecha,
            (j.fecha || "").split("-").reverse().join("/"),
            j.cliente,
            j.referencia,
            j.descripcion,
            j.direccion,
            j.poblacion,
            j.telefono,
            String(j.telefono || "").replace(/\D/g, ""),
            j.responsable,
            j.notas,
            clients.find((c) => normName(c.nombre) === normName(j.cliente))
              ?.telefono,
            String(
              clients.find((c) => normName(c.nombre) === normName(j.cliente))
                ?.telefono || "",
            ).replace(/\D/g, ""),
          ].some((v) =>
            String(v || "")
              .toLocaleLowerCase("es")
              .includes(q),
          )),
    );
    return (
      (jobFocus
        ? '<button type="button" data-clear-focus>Quitar filtro: ' +
          { late: "Atrasados", today: "Para hoy", undated: "Sin fecha" }[
            jobFocus
          ] +
          "</button>"
        : "") +
      '<button type="button" data-voice-job>' +
      VSUtils.icon("microfono") +
      " Abrir o dictar parte</button>" +
      workFilters() +
      '<div class="work-results"><p role="status" class="muted">' +
      filtered.length +
      " expedientes encontrados</p></div>" +
      jobCards(VSUtils.sortJobs(filtered, jobOrder), true)
    );
  }
  function criticalHtml() {
    const criticalJobs = jobs.filter((j) => j.estado === "Crítico");
    return (
      '<section class="panel critical-panel"><h2>Críticos</h2><p class="muted">Trabajos marcados manualmente como críticos desde el selector de estado.</p></section>' +
      (criticalJobs.length
        ? jobCards(criticalJobs)
        : '<div class="empty-state"><strong>No hay trabajos críticos</strong><p>Para incluir un trabajo aquí, selecciona Crítico en su estado y guarda los cambios.</p></div>')
    );
  }
  function mountBackup() {
    window.vidresToolsRender?.(page);
    const host = $("#content");
    if (host)
      host.insertAdjacentHTML(
        "beforeend",
        panel(
          "Copia de seguridad de trabajos",
          '<p class="muted">Exporta una copia privada de los datos del servidor. Incluye trabajos, clientes, mediciones con croquis, presupuestos, tarifas, proveedores, materiales y configuración. La copia con archivos incluye además fotos y documentos.</p><div class="backup-actions"><button type="button" id="backup-export">Descargar datos JSON</button><button type="button" id="backup-export-full">Copia completa con fotos y documentos</button><label>Importar copia JSON<input id="backup-import" type="file" accept=".json,application/json"></label></div>',
        ),
      );
    host.insertAdjacentHTML(
      "beforeend",
      "<p>Última copia exportada: " +
        esc(
          VSBackup.last()
            ? new Date(VSBackup.last()).toLocaleString("es-ES")
            : "Ninguna",
        ) +
        "</p>",
    );
    if (VSAuth.user.rol !== "administrador")
      host.querySelector("#backup-import")?.closest("label")?.remove();
    window.VSUsers.renderMigration();
  }
  function mountQuotes() {
    window.vidresQuoteJobs = () =>
      jobs.map((j) => ({
        id: j.id,
        cliente: j.cliente,
        referencia: VSUtils.jobReference(j),
      }));
    window.vidresQuoteRender?.();
  }
  function bindWorkFilters(advancedFiltersOpen) {
    const advanced = $(".advanced-work-filters");
    if (advanced) advanced.open = advancedFiltersOpen;
    const includeArchive = $("#job-search-archive");
    if (includeArchive)
      includeArchive.onchange = () => {
        searchArchive = includeArchive.checked;
        render();
        $("#job-search-archive").focus();
      };
    const order = $("#job-order");
    if (order)
      order.onchange = () => {
        jobOrder = order.value;
        jobOrderNotice = "";
        try {
          localStorage.setItem(jobOrderKey, jobOrder);
        } catch {
          jobOrderNotice =
            "El orden se ha aplicado, pero no se pudo guardar en este navegador.";
        }
        render();
        $("#job-order").focus();
      };
    const clear = $("[data-jobs-clear]");
    if (clear)
      clear.onclick = () => {
        search = "";
        jobFocus = "";
        searchArchive = false;
        filters = emptyJobFilters();
        milestoneFilter = "";
        milestoneCompletion = "done";
        render();
        $("#search").focus();
      };
    const scope = $("#job-scope");
    if (scope)
      scope.addEventListener("change", () => {
        jobScope = scope.value;
        jobFocus = "";
        render();
        $("#job-scope").focus();
      });
    document.querySelectorAll("[data-filter]").forEach((el) =>
      el.addEventListener("change", () => {
        if (!el.reportValidity()) return;
        const field = el.dataset.filter;
        filters[field] = el.value;
        render();
        document.querySelector('[data-filter="' + field + '"]')?.focus();
      }),
    );
    const mf = $("#jobs-milestone"),
      mc = $("#jobs-completion");
    if (mf) {
      mf.value = milestoneFilter;
      mc.value = milestoneCompletion;
      mf.onchange = () => {
        milestoneFilter = mf.value;
        render();
        $("#jobs-milestone").focus();
      };
      mc.onchange = () => {
        milestoneCompletion = mc.value;
        render();
        $("#jobs-completion").focus();
      };
    }
    const input = $("#search");
    if (input)
      input.addEventListener("input", (e) => {
        search = e.target.value;
        render();
        $("#search").focus();
        $("#search").setSelectionRange(search.length, search.length);
      });
  }
  function mountTools() {
    window.vidresToolsRender?.(page);
  }
  function settings(title, setup, back = () => "ajustes") {
    return {
      title,
      active: "ajustes",
      back,
      mount(host) {
        const target = back();
        host.innerHTML = window.vidresSettingsBack(
          routes[target].title,
          target,
        );
        setup(host);
      },
    };
  }
  const routes = {
    inicio: { title: "Inicio", html: homeHtml },
    trabajos: {
      title: () =>
        jobScope === "todos"
          ? "Todos los trabajos"
          : jobScope === "archivo"
            ? "Archivo de trabajos"
            : jobScope === "finalizados"
              ? "Trabajos finalizados"
              : jobScope === "cobros"
                ? "Pendiente de facturar"
                : "Trabajos activos",
      html: jobsHtml,
      layout: layouts.trabajos,
      bind: bindWorkFilters,
    },
    criticos: {
      title: "Trabajos críticos",
      html: criticalHtml,
      layout: layouts.criticos,
    },
    clientes: {
      title: "Clientes",
      html: clientsHtml,
      layout: layouts.clientes,
    },
    proveedores: { title: "Proveedores", mount: mountTools },
    mediciones: {
      title: "Mediciones",
      active: "ajustes",
      html: () => VSMeasurementsView.measurementsHtml(measurements, jobs),
      layout: layouts.mediciones,
    },
    presupuestos: {
      title: "Presupuestos",
      mount: mountQuotes,
      layout: layouts.presupuestos,
    },
    stock: { title: "Stock y retales", mount: (host) => VSStock.mount(host) },
    herramientas: {
      title: "Herramientas",
      active: "ajustes",
      mount: mountTools,
    },
    "hoja-corte": {
      title: "Hoja de corte para taller",
      active: "ajustes",
      mount: mountTools,
    },
    consultor: {
      title: "Consultor de tarifas",
      active: "ajustes",
      mount: mountTools,
    },
    ajustes: { title: "Ajustes", mount: mountTools },
    "ajustes-general": {
      title: "Configuración general",
      active: "ajustes",
      mount: mountTools,
    },
    "ajustes-tarifas": {
      title: "Tarifas de vidrio",
      active: "ajustes",
      mount: mountTools,
    },
    "ajustes-copias": {
      title: "Copias de seguridad",
      active: "ajustes",
      mount: mountBackup,
    },
    "ajustes-cuenta": settings("Mi cuenta y sesión", () =>
      window.VSUsers.renderAccount(),
    ),
    "ajustes-flotantes": {
      title: "Botones flotantes",
      active: "ajustes",
      html: floatingSettingsHtml,
    },
    "ajustes-notificaciones": settings("Notificaciones", (host) =>
      window.vidresPushSettings(host),
    ),
    "ajustes-avisos": settings("Avisos", (host) =>
      window.vidresManualNoticeSettings(host),
    ),
    "ajustes-ia": settings("Dictado e inteligencia artificial", (host) => {
      if (usagePanel) {
        host.appendChild(usagePanel);
        usagePanel.hidden = false;
      }
    }),
    usuarios: settings(
      "Gestión de usuarios",
      () => window.VSUsers.renderUsers(),
      () => usersBackPage,
    ),
    produccion: {
      title: "Producción",
      html: () =>
        panel(
          routes.produccion.title,
          table(
            jobs.filter((j) =>
              ["En producción", "Para instalar"].includes(j.estado),
            ),
          ),
        ),
    },
    avisos: {
      title: "Avisos",
      html: () =>
        panel(
          routes.avisos.title,
          table(jobs.filter((j) => j.estado === "Pendiente")),
        ),
    },
  };

  window.vidresCustomizeQuotes = customizeSection;
  function render() {
    window.vidresQuotePage = page;
    const advancedFiltersOpen = $(".advanced-work-filters")?.open ?? false;
    if (usagePanel) {
      document.querySelector("main").appendChild(usagePanel);
      usagePanel.hidden = true;
    }
    const route = routes[page];
    const mainPage = route.active || page;
    document
      .querySelectorAll("#nav [data-page], .header-actions [data-page]")
      .forEach((b) => {
        b.classList.toggle("active", b.dataset.page === mainPage);
        if (b.dataset.page === mainPage) b.setAttribute("aria-current", "page");
        else b.removeAttribute("aria-current");
      });
    renderFloatingActions();
    const clientsPage = page === "clientes";
    $(".layout").classList.toggle("home-page", page === "inicio");
    $(".layout").classList.toggle("clients-page", clientsPage);
    $(".layout").classList.toggle("jobs-page", page === "trabajos");
    $("#client-count").hidden = !clientsPage;
    $("#client-add").hidden = !clientsPage;
    $("#quick-note-add").hidden = page !== "inicio";
    $("#title").textContent =
      typeof route.title === "function" ? route.title() : route.title;
    $("#title").classList.toggle("critical-heading", page === "criticos");

    const host = $("#content");
    if (route.mount) return route.mount(host);
    host.innerHTML = route.html();
    window.VSOperations?.decorate(
      page === "inicio" && homeView === "calendar" ? "calendario" : page,
    );
    if (route.layout) customizeSection();
    route.bind?.(advancedFiltersOpen);
  }
  const navigationStack = [];
  window.vidresNavigate = (p, { back = false } = {}) => {
    if (p === "calendario") {
      homeView = "calendar";
      p = "inicio";
    }
    if (p === "ajustes-plantillas") p = "ajustes";
    if (!Object.hasOwn(routes, p)) return;
    if (p === "usuarios" && page !== p)
      usersBackPage = page === "herramientas" ? "herramientas" : "ajustes";
    if (p !== page) {
      if (back && navigationStack.at(-1) === p) navigationStack.pop();
      else navigationStack.push(page);
    }
    page = p;
    search = "";
    render();
    if (foregroundRefreshRequested) void refreshForeground();
  };
  // Internal navigation never sends the standalone PWA to an external history entry.
  const backHint = document.createElement("div");
  backHint.className = "edge-back-hint";
  backHint.textContent = "‹";
  backHint.setAttribute("aria-hidden", "true");
  document.body.append(backHint);
  let edgeGesture = null;
  const resetEdge = () => {
    edgeGesture = null;
    backHint.style.opacity = "0";
    backHint.style.transform = "";
  };
  document.addEventListener(
    "touchstart",
    (e) => {
      resetEdge();
      if (
        e.touches.length !== 1 ||
        !navigationStack.length ||
        document.querySelector("dialog[open]") ||
        e.target.closest(
          "input,textarea,select,button,a,canvas,[contenteditable]",
        )
      )
        return;
      const t = e.touches[0];
      if (t.clientX <= 24)
        edgeGesture = { x: t.clientX, y: t.clientY, distance: 0 };
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!edgeGesture) return;
      if (e.touches.length !== 1) return resetEdge();
      const dx = e.touches[0].clientX - edgeGesture.x,
        dy = Math.abs(e.touches[0].clientY - edgeGesture.y);
      if (dx < 0 || (dy > 12 && dy > dx / 1.5)) return resetEdge();
      if (dx < 12) return;
      if (e.cancelable) e.preventDefault();
      edgeGesture.distance = dx;
      backHint.style.opacity = String(Math.min(dx / 80, 1));
      backHint.style.transform = `translateX(${Math.min(dx / 2, 55)}px)`;
    },
    { passive: false },
  );
  document.addEventListener("touchcancel", resetEdge, { passive: true });
  document.addEventListener(
    "touchend",
    () => {
      const goBack = edgeGesture?.distance >= 80;
      resetEdge();
      if (goBack && !document.querySelector("dialog[open]")) {
        const catalogBack =
          page === "proveedores" &&
          $("#content .supplier-panel:not([hidden]) > [data-material-back]");
        if (catalogBack) {
          catalogBack.click();
          return;
        }
        page = navigationStack.pop() || "inicio";
        search = "";
        render();
      }
    },
    { passive: true },
  );
  document.querySelectorAll("[data-page]").forEach((b) =>
    b.addEventListener("click", () => {
      jobFocus = "";
      window.vidresNavigate(b.dataset.page);
    }),
  );
  async function downloadBackup() {
    try {
      await VSBackup.exportData(false);
    } catch (e) {
      VSUI.notice(e.message);
    }
  }
  function importBackup(file) {
    VSBackup.importFile(file).catch((e) =>
      VSUI.notice("No se pudo importar: " + e.message),
    );
  }
  const dlg = $("#editor"),
    form = $("#form");
  form.elements.estado.replaceChildren(
    ...VSUtils.jobStatuses.map(
      (status) => new Option(VSUtils.jobStatusLabel(status), status),
    ),
  );
  let pendingMeasurePhotos = [],
    pendingPhotoUrls = [];
  function clearPendingPhotoUrls() {
    pendingPhotoUrls.forEach((url) => URL.revokeObjectURL(url));
    pendingPhotoUrls = [];
  }
  function renderPendingMeasurePhotos() {
    clearPendingPhotoUrls();
    const host = $("#job-measure-photo-list");
    host.innerHTML = pendingMeasurePhotos
      .map((photo, index) => {
        const url = URL.createObjectURL(photo.blob);
        pendingPhotoUrls.push(url);
        return (
          '<figure><img src="' +
          url +
          '" alt="' +
          esc(photo.nombre) +
          '"><figcaption>' +
          esc(photo.nombre) +
          '</figcaption><button type="button" data-pending-photo-delete="' +
          index +
          '">Quitar</button></figure>'
        );
      })
      .join("");
  }
  let convertingNote = "";
  let workerOptionsRequest = 0;
  let jobClientOptions = [];
  let visibleJobClients = [];
  let selectedClient = null;
  const jobClientInput = form.elements.cliente;
  const jobClientMatches = $("#job-client-matches");
  const jobClientStatus = $("#job-client-match-status");
  const copiedContacts = new Map();

  function loadJobClients() {
    clients = VSStorage.read(CLIENT_KEY, []);
    const options = [];
    const cardKeys = new Set();
    const names = new Map();
    for (const card of clients) {
      const key = card.id ? "id:" + card.id : "name:" + normName(card.nombre);
      const name = String(card.nombre || "").trim();
      if (!name || cardKeys.has(key)) continue;
      cardKeys.add(key);
      names.set(normName(name), name);
      options.push({ name, card });
    }
    const historicalNames = [
      ...jobs.map((job) => job.cliente),
      ...VSStorage.read(VSStorage.keys.presupuestos, [])
        .map((quote) => quote?.client)
        .filter((name) => normName(name) !== "sin cliente"),
    ];
    for (const historical of historicalNames) {
      const name = String(historical || "").trim();
      if (!name || names.has(normName(name))) continue;
      names.set(normName(name), name);
      options.push({ name });
    }
    $("#known-clients").innerHTML = [...names.values()]
      .sort((a, b) => a.localeCompare(b, "es"))
      .map((name) => `<option value="${esc(name)}"></option>`)
      .join("");
    return options.sort((a, b) => a.name.localeCompare(b.name, "es"));
  }

  function hideJobClientMatches() {
    visibleJobClients = [];
    jobClientMatches.replaceChildren();
    jobClientStatus.textContent = "";
  }

  function showJobClientMatches() {
    const query = clientSearchText(jobClientInput.value).trim();
    if (!query) {
      hideJobClientMatches();
      return;
    }
    const terms = query.split(/\s+/);
    const matches = jobClientOptions.filter(({ name, card }) => {
      const search = clientSearchText(
        [name, card?.telefono, card?.direccion].join(" "),
      );
      return terms.every((term) => search.includes(term));
    });
    visibleJobClients = matches.slice(0, 12);
    jobClientMatches.innerHTML = visibleJobClients
      .map(({ name, card }, i) => {
        const contact = [card?.telefono, card?.direccion]
          .filter(Boolean)
          .join(" · ");
        return `<button type="button" data-job-client-option="${i}"><span>Usar ${esc(name)}</span>${contact ? `<small>${esc(contact)}</small>` : ""}</button>`;
      })
      .join("");
    jobClientStatus.textContent =
      matches.length > 12
        ? `12 de ${matches.length} coincidencias. Escribe más para acotar la búsqueda.`
        : matches.length === 1
          ? "1 coincidencia."
          : matches.length
            ? `${matches.length} coincidencias.`
            : "Sin coincidencias. Puedes escribir un cliente nuevo.";
  }

  function exactJobClient() {
    const name = normName(jobClientInput.value);
    const cards = jobClientOptions.filter(
      (option) => option.card && normName(option.name) === name,
    );
    return cards.length === 1 ? cards[0].card : null;
  }

  function clearCopiedContact(key) {
    const field = form.elements[key];
    if (field.value === copiedContacts.get(key)) field.value = "";
    copiedContacts.delete(key);
  }

  function fillJobContact(key, value) {
    const field = form.elements[key];
    if (!field.value.trim() && value) {
      field.value = value;
      copiedContacts.set(key, field.value);
    }
  }
  function open(id, prefill = {}) {
    editing = id;
    convertingNote = id ? "" : prefill.noteId || "";
    form.reset();
    selectedClient = null;
    copiedContacts.clear();
    hideJobClientMatches();
    $("#client-address-question").hidden = true;
    $("#client-address-choice").required = false;
    jobClientOptions = loadJobClients();

    form.querySelectorAll("details").forEach((el) => (el.open = false));
    window.vidresNewMeasures.reset(id);
    pendingMeasurePhotos = [];
    renderPendingMeasurePhotos();
    const responsible = form.elements.responsable,
      currentName = window.VSAuth.user.nombre,
      requestId = ++workerOptionsRequest;
    responsible.innerHTML =
      '<option value="' +
      esc(currentName) +
      '">' +
      esc(currentName) +
      "</option>";
    window.VSAuth.json("/api/users")
      .then(({ users }) => {
        if (requestId !== workerOptionsRequest || !dlg.open) return;
        const selected = responsible.value;
        responsible.innerHTML = [
          ...new Set([selected, ...users.map((u) => u.nombre)]),
        ]
          .filter(Boolean)
          .map(
            (name) =>
              '<option value="' + esc(name) + '">' + esc(name) + "</option>",
          )
          .join("");
        responsible.value = selected;
      })
      .catch(() => {
        if (requestId === workerOptionsRequest && dlg.open)
          VSUI.notice(
            "No se pudo cargar la lista de usuarios. Cierra y vuelve a abrir el parte para reintentarlo.",
          );
      });
    let templateSelect = form.querySelector("#job-template");
    if (!templateSelect) {
      const label = document.createElement("label");
      label.textContent = "Empezar con una plantilla";
      templateSelect = document.createElement("select");
      templateSelect.id = "job-template";
      label.append(templateSelect);
      $("#formtitle").after(label);
      templateSelect.addEventListener("change", async () => {
        const t = (window.vidresPlantillasList?.() || []).find(
          (x) => x.id === templateSelect.value,
        );
        if (!t) return;
        if (
          !(await VSUI.confirm(
            "¿Aplicar la descripción, notas y piezas de la plantilla? Sustituirá esos campos y las piezas que hayas añadido.",
          ))
        ) {
          templateSelect.value = "";
          return;
        }
        form.elements.descripcion.value = t.descripcion || "";
        form.elements.notas.value = t.notas || "";
        form.elements.tipoCliente.value = t.tipoCliente || "Particular";
        window.vidresNewMeasures.applyTemplatePieces(t.piezas);
      });
    }
    templateSelect.parentElement.hidden = Boolean(id);
    templateSelect.innerHTML =
      '<option value="">Sin plantilla</option>' +
      (window.vidresPlantillasList?.() || [])
        .map(
          (t) =>
            '<option value="' + esc(t.id) + '">' + esc(t.nombre) + "</option>",
        )
        .join("");
    $("#formtitle").textContent = id ? "Editar trabajo" : "Nuevo parte";
    if (id) {
      const job = jobs.find((j) => j.id === id);
      if (!job) return;
      for (const key of [
        "cliente",
        "referencia",
        "descripcion",
        "direccion",
        "poblacion",
        "telefono",
        "fecha",
        "hora",
        "duracion",
        "estado",
        "notas",
      ])
        form.elements[key].value = job[key] || "";
      form.elements["tipoCliente"].value = job.tipoCliente || "Particular";
    } else {
      form.elements.cliente.value = prefill.cliente || "";
      form.elements.referencia.value = prefill.referencia || "";
      form.elements.descripcion.value = prefill.descripcion || "";
      syncClientAddress(exactJobClient());
    }
    dlg.showModal();
  }
  function syncClientAddress(client) {
    if (client === selectedClient) return;
    for (const key of ["direccion", "telefono"]) clearCopiedContact(key);
    selectedClient = client;
    const question = $("#client-address-question"),
      choice = $("#client-address-choice");
    question.hidden = !client;
    choice.required = Boolean(client);
    choice.value = "";
    if (client) {
      fillJobContact("direccion", client.direccion);
      fillJobContact("telefono", client.telefono);
    }
  }
  jobClientInput.addEventListener("input", () => {
    if (normName(jobClientInput.value) !== normName(selectedClient?.nombre))
      syncClientAddress(exactJobClient());
    showJobClientMatches();
  });
  jobClientMatches.addEventListener("click", (event) => {
    const button = event.target.closest("[data-job-client-option]");
    if (!button) return;
    const { name, card } =
      visibleJobClients[Number(button.dataset.jobClientOption)];
    jobClientInput.value = name;
    syncClientAddress(card || null);
    hideJobClientMatches();
    jobClientInput.focus();
  });
  jobClientInput.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      jobClientMatches.firstElementChild?.focus();
    } else if (event.key === "ArrowDown" && visibleJobClients.length) {
      event.preventDefault();
      jobClientMatches.firstElementChild.focus();
    }
  });
  dlg.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !visibleJobClients.length) return;
    event.preventDefault();
    if (jobClientMatches.contains(document.activeElement))
      jobClientInput.focus();
    hideJobClientMatches();
  });
  dlg.addEventListener("close", () => {
    if (!dlg.open) hideJobClientMatches();
  });
  for (const key of ["direccion", "telefono"])
    form.elements[key].addEventListener("input", () =>
      copiedContacts.delete(key),
    );
  $("#client-address-choice").addEventListener("change", (e) => {
    if (e.target.value === "same")
      fillJobContact("direccion", selectedClient?.direccion);
    else if (e.target.value === "other") {
      clearCopiedContact("direccion");
      form.elements.direccion.focus();
    }
  });
  window.vidresOpenJobEditor = open;
  window.vidresChangeJobStatus = async (id, status) => {
    if (!VSUtils.jobStatuses.includes(status)) throw Error("Estado no válido");
    await VSStorage.updateValues((state) => {
      const j = state[KEY].find((j) => j.id === id);
      if (!j) throw Error("Expediente no encontrado");
      if (j.estado === status) return;
      const fecha = new Date().toISOString();
      (j.historial ??= []).push({
        de: j.estado,
        a: status,
        fecha,
        responsable: j.responsable || "Sin indicar",
      });
      j.estado = status;
      j.finalizadoEn = j.archivadoEn = status === "Finalizado" ? fecha : null;
    });
    jobs = normalizeJobs(VSStorage.read(KEY, []));
  };
  window.vidresDeleteJob = async (id) => {
    if (!(await VSUI.confirm("¿Quieres eliminar el expediente " + id + "?")))
      return false;
    if (
      !(await VSUI.confirm(
        "¿Confirmas la eliminación definitiva del expediente " +
          id +
          " y de sus medidas, fotos y documentos? Esta acción no se puede deshacer.",
      ))
    )
      return false;
    try {
      await VSStorage.updateValues((state) => {
        const { mediciones, presupuestos } = VSStorage.keys;
        state[KEY] = state[KEY].filter((j) => j.id !== id);
        state[mediciones] = (state[mediciones] || []).filter(
          (m) => m.trabajo !== id,
        );
        for (const quote of state[presupuestos] || [])
          if (quote.job === id) quote.job = "";
        for (const note of state[NOTE_KEY] || [])
          if (note.parte === id) note.parte = "";
      });
      window.vidresReloadData();
      return true;
    } catch (e) {
      VSUI.notice("No se pudo eliminar el trabajo: " + e.message);
      return false;
    }
  };
  window.vidresSyncMilestones = () => {
    jobs = normalizeJobs(VSStorage.read(KEY, []));
  };
  window.addEventListener("vidres-milestones-saved", () => {
    if (page === "trabajos") render();
  });
  window.vidresRefresh = render;
  window.vidresReloadData = () => {
    jobs = normalizeJobs(VSStorage.read(KEY, []));
    clients = VSStorage.read(CLIENT_KEY, []);
    notes = VSStorage.read(NOTE_KEY, []);
    measurements = VSStorage.measurements.get();
    window.dispatchEvent(new Event("vidres-data-restored"));
    render();
  };
  const conflictBanner = $("#sync-conflict-banner");
  const conflictHome = conflictBanner.parentElement;
  const conflictRefresh = conflictBanner.querySelector("[data-sync-refresh]");
  const conflictError = conflictBanner.querySelector("[data-sync-error]");
  const conflictEditorWarning =
    conflictBanner.querySelector("[data-sync-editor]");
  function showSyncConflict() {
    conflictBanner.hidden = !VSStorage.hasConflict();
    conflictError.textContent = "";
    if (conflictBanner.hidden) return;
    const dialog = [...document.querySelectorAll("dialog:modal")].at(-1);
    if (!dialog || dialog.contains(conflictBanner)) return;
    const editorHeader = dialog.querySelector(".job-editor-header");
    (editorHeader || dialog).append(conflictBanner);
    conflictEditorWarning.hidden = false;
    dialog.addEventListener(
      "close",
      () => {
        if (!dialog.contains(conflictBanner)) return;
        conflictHome.insertBefore(conflictBanner, $("#content"));
        conflictEditorWarning.hidden = true;
      },
      { once: true },
    );
  }
  window.addEventListener("vidres-sync-conflict", showSyncConflict);
  window.addEventListener("vidres-sync-resolved", showSyncConflict);
  showSyncConflict();
  conflictRefresh.addEventListener("click", async () => {
    const editor = conflictBanner.closest("dialog");
    conflictRefresh.disabled = true;
    conflictError.textContent = "";
    try {
      await VSStorage.refresh();
      if (editor?.open) editor.close();
      window.vidresReloadData();
      VSUI.notice("Datos actualizados desde el servidor.");
    } catch (error) {
      conflictBanner.hidden = false;
      conflictError.textContent =
        "No se pudieron actualizar los datos. " + error.message;
    } finally {
      conflictRefresh.disabled = false;
    }
  });
  let foregroundRefreshRequested = false;
  let foregroundRefreshInProgress = false;
  const canRefreshForeground = () =>
    page === "inicio" &&
    !document.hidden &&
    !document.querySelector("dialog[open]") &&
    !VSStorage.hasConflict();
  async function refreshForeground() {
    if (!canRefreshForeground() || foregroundRefreshInProgress) return;
    foregroundRefreshInProgress = true;
    foregroundRefreshRequested = false;
    try {
      const updated = await VSStorage.refresh(canRefreshForeground);
      if (updated) window.vidresReloadData();
      else if (!canRefreshForeground()) foregroundRefreshRequested = true;
    } catch {
      foregroundRefreshRequested = true;
    } finally {
      foregroundRefreshInProgress = false;
    }
  }
  function requestForegroundRefresh() {
    foregroundRefreshRequested = true;
    void refreshForeground();
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) requestForegroundRefresh();
  });
  document.addEventListener(
    "close",
    () => {
      if (foregroundRefreshRequested) void refreshForeground();
    },
    true,
  );
  navigator.serviceWorker?.addEventListener("message", (event) => {
    if (event.data?.type === "refresh-after-notification")
      requestForegroundRefresh();
  });
  // Refresh list views without closing the session or replacing open editors.
  const refreshIndicator = document.createElement("div");
  refreshIndicator.className = "pull-refresh";
  refreshIndicator.hidden = true;
  refreshIndicator.setAttribute("role", "status");
  refreshIndicator.setAttribute("aria-live", "polite");
  refreshIndicator.innerHTML =
    '<span class="pull-refresh-circle" aria-hidden="true">↻</span><span class="pull-refresh-label"></span>';
  document.body.appendChild(refreshIndicator);
  const refreshLabel = refreshIndicator.querySelector(".pull-refresh-label");
  const refreshIcon = refreshIndicator.querySelector(".pull-refresh-circle");
  let pullStart = null,
    pullDistance = 0,
    refreshing = false,
    refreshTimer;
  const canPullRefresh = () =>
    [
      "inicio",
      "trabajos",
      "criticos",
      "calendario",
      "clientes",
      "mediciones",
      "avisos",
      "produccion",
    ].includes(page) && !document.querySelector("dialog[open]");
  function resetPull() {
    pullStart = null;
    pullDistance = 0;
    if (!refreshing) {
      refreshIndicator.hidden = true;
      refreshIcon.hidden = false;
    }
  }
  document.addEventListener(
    "touchstart",
    (e) => {
      if (
        refreshing ||
        e.touches.length !== 1 ||
        window.scrollY > 0 ||
        !canPullRefresh() ||
        e.target.closest(
          "input, textarea, select, button, a, [contenteditable], aside",
        )
      )
        return;
      // A nested scrolling panel must keep its own scrolling gesture.
      for (
        let node = e.target;
        node && node !== document.body;
        node = node.parentElement
      ) {
        if (
          node.scrollHeight > node.clientHeight &&
          /auto|scroll/.test(getComputedStyle(node).overflowY)
        )
          return;
      }
      clearTimeout(refreshTimer);
      resetPull();
      pullStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    { passive: true },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!pullStart || refreshing) return;
      if (e.touches.length !== 1 || !canPullRefresh()) return resetPull();
      const dx = e.touches[0].clientX - pullStart.x;
      const dy = e.touches[0].clientY - pullStart.y;
      if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0)
        return resetPull();
      if (dy < 10) return;
      if (e.cancelable) e.preventDefault();
      pullDistance = dy;
      refreshIndicator.hidden = false;
      refreshLabel.textContent =
        dy >= 80 ? "Suelta para actualizar" : "Desliza para actualizar";
      refreshIcon.style.transform = `rotate(${Math.min(dy, 180)}deg)`;
    },
    { passive: false },
  );
  document.addEventListener("touchcancel", resetPull, { passive: true });
  document.addEventListener(
    "touchend",
    async () => {
      const shouldRefresh = pullStart && pullDistance >= 80 && canPullRefresh();
      pullStart = null;
      pullDistance = 0;
      if (!shouldRefresh || refreshing) return resetPull();
      refreshing = true;
      document.querySelector(".layout").inert = true;
      refreshIndicator.hidden = false;
      refreshIndicator.classList.add("is-refreshing");
      refreshLabel.textContent = "Actualizando…";
      try {
        await VSStorage.refresh();
        window.vidresReloadData();
        refreshIcon.hidden = true;
        refreshLabel.textContent = "Actualizado";
      } catch (error) {
        refreshLabel.textContent =
          "No se pudo actualizar. Comprueba la conexión y vuelve a intentarlo.";
      } finally {
        refreshing = false;
        document.querySelector(".layout").inert = false;
        refreshIndicator.classList.remove("is-refreshing");
        refreshTimer = setTimeout(resetPull, 3000);
      }
    },
    { passive: true },
  );
  window.vidresGetJobs = () => jobs;
  window.vidresGetMeasurements = () => measurements;
  function openNewMeasurement() {
    if (jobs.length) measurementEditor(null);
    else VSUI.notice("Crea primero un trabajo.");
  }
  window.vidresOpenMeasurement = measurementEditor;
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-voice-job]") && !$("#add").disabled) {
      open(null);
      $("#voice-panel").open = true;
      $("#voice-start").focus();
      $("#voice-panel").scrollIntoView({ block: "center" });
    }
  });
  $("#add").addEventListener("click", () => open(null));
  $("#client-add").addEventListener("click", () => clientEditor());
  $("#cancel").addEventListener("click", () => dlg.close());
  form.addEventListener("change", async (e) => {
    if (!e.target.classList.contains("job-measure-photo")) return;
    const files = [...e.target.files];
    if (!files.length) return;
    if (files.length > 12) {
      VSUI.notice("Añade un máximo de 12 fotos por operación.");
      e.target.value = "";
      return;
    }
    for (const file of files) {
      const reason = VSUtils.photoRejection(file);
      if (reason) {
        VSUI.notice("Archivo no admitido: " + file.name + " (" + reason + ")");
        continue;
      }
      try {
        const record = {
          id: crypto.randomUUID(),
          trabajo: editing || "",
          tipo: "medidas",
          nota: "",
          nombre: file.name.slice(0, 100),
          blob: await VSFiles.compressImage(file),
          fecha: new Date().toISOString(),
        };
        if (editing) await VSFiles.put("photos", record);
        else pendingMeasurePhotos.push(record);
      } catch (error) {
        VSUI.notice("No se pudo preparar " + file.name + ": " + error.message);
      }
    }
    e.target.value = "";
    renderPendingMeasurePhotos();
  });
  form.addEventListener("click", (e) => {
    const button = e.target.closest("[data-pending-photo-delete]");
    if (!button) return;
    pendingMeasurePhotos.splice(Number(button.dataset.pendingPhotoDelete), 1);
    renderPendingMeasurePhotos();
  });
  $("#content").addEventListener("submit", async (e) => {
    const form = e.target;
    const floating = form.id === "floating-preferences-form";
    if (!floating && form.id !== "home-preferences-form") return;
    e.preventDefault();
    const data = new FormData(form);
    const next = floating
      ? { floating: data.getAll("floating") }
      : { view: data.get("view"), blocks: data.getAll("blocks") };
    const endpoint = "/api/preferences/home" + (floating ? "/floating" : "");
    const status = form.querySelector('[role="status"]');
    const controls = form.querySelectorAll("button, fieldset");
    status.textContent = "";
    controls.forEach((control) => {
      control.disabled = true;
    });
    try {
      const result = await VSAuth.json(endpoint, "PUT", next);
      homePreferences = result.home;
      if (floating) {
        renderFloatingActions();
        status.textContent = "Botones guardados en tu cuenta.";
      } else {
        homeView = homePreferences.view;
        homeNotice = "Preferencias guardadas en tu cuenta.";
        render();
        $("[data-home-customize]")?.focus();
      }
    } catch (error) {
      status.textContent = "No se pudo guardar: " + error.message;
    } finally {
      controls.forEach((control) => {
        control.disabled = false;
      });
    }
  });
  $("#content").addEventListener("click", async (e) => {
    const homeViewButton = e.target.closest("[data-home-view]");
    if (homeViewButton) {
      homeView = homeViewButton.dataset.homeView;
      render();
      $("[data-home-view='" + homeView + "']")?.focus();
      return;
    }
    if (e.target.closest("[data-home-close]")) {
      $("#home-customize").close();
      return;
    }
    if (e.target.closest("[data-floating-reset]")) {
      const settings = $("#floating-preferences-form");
      settings.querySelectorAll('[name="floating"]').forEach((input) => {
        input.checked = floatingDefaults.includes(input.value);
      });
      settings.requestSubmit();
      return;
    }
    const piece = e.target.closest("[data-piece-job]");
    if (piece) {
      VSOperations.openPiece(piece.dataset.pieceJob, piece.dataset.pieceId);
      return;
    }
    const archiveButton = e.target.closest(
      "[data-job-archive], [data-job-unarchive]",
    );
    if (archiveButton) {
      const id =
        archiveButton.dataset.jobArchive || archiveButton.dataset.jobUnarchive;
      const job = jobs.find((j) => j.id === id);
      if (!job) return;
      const archive = archiveButton.hasAttribute("data-job-archive");
      if (archive && job.estado !== "Finalizado") {
        VSUI.notice("Solo se pueden archivar trabajos finalizados.");
        return;
      }
      if (
        !(await VSUI.confirm(
          archive
            ? "¿Archivar este trabajo? Seguirá disponible en Archivo."
            : "¿Sacar este expediente del archivo?",
        ))
      )
        return;
      try {
        await VSStorage.updateValues((state) => {
          const target = state[KEY].find((j) => j.id === id);
          if (!target || (archive && target.estado !== "Finalizado"))
            throw Error("Estado no válido");
          target.archivadoEn = archive ? new Date().toISOString() : null;
        });
        jobs = normalizeJobs(VSStorage.read(KEY, []));
        render();
      } catch {
        VSUI.notice(
          "No se pudo guardar el cambio. No se ha archivado el trabajo.",
        );
      }
      return;
    }
    const followupWhatsApp = e.target.closest("[data-followup-whatsapp]");
    if (followupWhatsApp) {
      window.vidresQuoteFollowupWhatsApp?.(
        followupWhatsApp.dataset.followupWhatsapp,
      );
      return;
    }
    const followupStatus = e.target.closest("[data-followup-status]");
    if (followupStatus) {
      await window.vidresQuoteUpdateStatus?.(
        followupStatus.dataset.quoteId,
        followupStatus.dataset.followupStatus,
      );
      render();
      return;
    }
    const postpone = e.target.closest("[data-followup-postpone]");
    if (postpone) {
      await window.vidresQuotePostpone?.(postpone.dataset.followupPostpone, 3);
      render();
      return;
    }
    if (e.target.closest("[data-note-new]")) {
      openQuickNote();
      return;
    }
    const noteDone = e.target.closest("[data-note-done]");
    if (noteDone) {
      await saveNotes((list) => {
        const note = list.find((n) => n.id === noteDone.dataset.noteDone);
        if (note) note.hecha = true;
      });
      render();
      return;
    }
    const noteEdit = e.target.closest("[data-note-edit]");
    if (noteEdit) {
      openQuickNote(noteEdit.dataset.noteEdit);
      return;
    }
    const noteDelete = e.target.closest("[data-note-delete]");
    if (noteDelete) {
      if (await VSUI.confirm("¿Eliminar esta nota rápida?")) {
        await saveNotes((list) => {
          const i = list.findIndex(
            (n) => n.id === noteDelete.dataset.noteDelete,
          );
          if (i >= 0) list.splice(i, 1);
        });
        render();
      }
      return;
    }
    const noteConvert = e.target.closest("[data-note-convert]");
    if (noteConvert) {
      const note = notes.find((n) => n.id === noteConvert.dataset.noteConvert);
      if (note)
        open(null, {
          cliente: note.cliente,
          descripcion: note.texto,
          noteId: note.id,
        });
      return;
    }
    if (e.target.closest("#backup-export-full")) {
      try {
        await VSBackup.exportData(true);
      } catch (error) {
        VSUI.notice(error.message);
      }
      return;
    }
    if (e.target.closest("[data-payment-focus]")) {
      jobScope = "cobros";
      jobFocus = "";
      filters = emptyJobFilters();
      milestoneFilter = "";
      milestoneCompletion = "done";
      window.vidresNavigate("trabajos");
      return;
    }
    if (e.target.closest("[data-home-alerts]")) {
      VSOperations.open();
      return;
    }
    if (e.target.closest("[data-home-unanswered]")) {
      window.vidresQuoteShowAwaitingReply();
      return;
    }
    const focus = e.target.closest("[data-job-focus]");
    if (focus) {
      jobScope = "activos";
      jobFocus = focus.dataset.jobFocus;
      search = "";
      filters = emptyJobFilters();
      window.vidresNavigate("trabajos");
      return;
    }
    if (e.target.closest("[data-clear-focus]")) {
      jobFocus = "";
      render();
      return;
    }
    const go = e.target.closest("[data-go]");
    if (go) {
      if (go.dataset.go === "trabajos") {
        search = "";
        jobScope = "activos";
        jobFocus = "";
        filters = emptyJobFilters();
      }
      window.vidresNavigate(go.dataset.go);
      return;
    }
    if (
      page === "proveedores" ||
      page === "herramientas" ||
      page === "hoja-corte" ||
      page === "consultor" ||
      isSettingsPage(page)
    ) {
      if (e.target.closest("#backup-export")) {
        downloadBackup();
        return;
      }
      const returning = Boolean(
        e.target.closest(".settings-subpage-head [data-tool-go]"),
      );
      await window.vidresToolsClick?.(e, (target) =>
        window.vidresNavigate(target, { back: returning }),
      );
      return;
    }
    if (page === "presupuestos") {
      await window.vidresQuoteClick?.(e);
      return;
    }
    const ce = e.target.closest("[data-client-edit]");
    if (ce) {
      clientEditor(ce.dataset.clientEdit);
      return;
    }
    if (e.target.closest("#measure-add")) {
      openNewMeasurement();
      return;
    }
    const me = e.target.closest("[data-measure-edit]");
    if (me) {
      measurementEditor(me.dataset.measureEdit);
      return;
    }
    const md = e.target.closest("[data-measure-delete]");
    if (md) {
      if (await VSUI.confirm("¿Eliminar esta medición?")) {
        await changeMeasures((list) => {
          const i = list.findIndex((x) => x.id === md.dataset.measureDelete);
          if (i >= 0) list.splice(i, 1);
        });
        render();
      }
      return;
    }
    if (e.target.closest("[data-home-reset]")) {
      const settings = $("#home-preferences-form");
      settings.elements.view.value = homeDefaults.view;
      settings.querySelectorAll('[name="blocks"]').forEach((input) => {
        input.checked = true;
      });
      settings.requestSubmit();
      return;
    }
    const mode = e.target.closest("[data-cal-mode]");
    if (mode) {
      if (mode.dataset.calMode === calendarMode) return;
      calendarMode = mode.dataset.calMode;
      render();
      $('#content [data-cal-mode][aria-pressed="true"]')?.focus();
      return;
    }
    const month = e.target.closest("[data-month]");
    if (month) {
      const delta = Number(month.dataset.month);
      shownMonth =
        delta === 0
          ? new Date()
          : new Date(
              shownMonth.getFullYear(),
              shownMonth.getMonth() + delta,
              1,
            );
      render();
      return;
    }
    const b = e.target.closest("[data-id]");
    if (b) open(b.dataset.id);
  });
  const listStatusMessage = $("#job-status-message");
  $("#content").addEventListener("change", async (e) => {
    const select = e.target;
    if (select.matches("[data-job-status]")) {
      const id = select.dataset.jobStatus;
      const state = select.value;
      const currentState = jobs.find((job) => job.id === id)?.estado;
      if (savingListStatus || state === currentState) return;
      const restoreFocus = document.activeElement === select;
      savingListStatus = true;
      const statusControls = () =>
        document.querySelectorAll("[data-job-status]");
      statusControls().forEach((control) => (control.disabled = true));
      clearTimeout(listStatusTimer);
      listStatusMessage.textContent = "Guardando estado de " + id + "…";
      try {
        await window.vidresChangeJobStatus(id, state);
        render();
        listStatusMessage.textContent =
          id + " · Estado actualizado a " + VSUtils.jobStatusLabel(state) + ".";
      } catch (error) {
        select.value = currentState || "";
        listStatusMessage.textContent =
          id + " · No se pudo guardar el estado. " + error.message;
      } finally {
        listStatusTimer = setTimeout(() => {
          listStatusMessage.textContent = "";
        }, 6000);
        savingListStatus = false;
        const controls = [...statusControls()];
        controls.forEach((control) => (control.disabled = false));
        if (
          restoreFocus &&
          page === "trabajos" &&
          document.activeElement === document.body
        )
          (
            controls.find((control) => control.dataset.jobStatus === id) ||
            $("#search")
          )?.focus({ preventScroll: true });
      }
      return;
    }
    if (page === "ajustes-copias" && e.target.id === "backup-import") {
      importBackup(e.target.files?.[0]);
      return;
    }
    if (page === "herramientas" || page === "consultor" || isSettingsPage(page))
      window.vidresToolsChange?.(e);
    else if (page === "presupuestos") window.vidresQuoteChange?.(e);
  });
  $("#content").addEventListener("input", (e) => {
    if (page === "clientes" && e.target.id === "client-search") {
      const terms = clientSearchText(e.target.value)
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const phone = e.target.value.replace(/\D/g, "");
      const phoneQuery = phone && /^[+\d\s().-]+$/.test(e.target.value.trim());
      let count = 0;
      document.querySelectorAll("[data-client-search]").forEach((card) => {
        const match =
          terms.every((term) => card.dataset.clientSearch.includes(term)) ||
          (phoneQuery && card.dataset.clientPhone.includes(phone));
        card.hidden = !match;
        if (match) count++;
      });
      $("#client-count").textContent =
        clientCountLabel(count) +
        (terms.length ? (count === 1 ? " encontrado" : " encontrados") : "");
      $("#client-no-results").hidden = count > 0 || !terms.length;
    } else if (["consultor", "ajustes-tarifas"].includes(page))
      window.vidresToolsInput?.(e);
    else if (page === "presupuestos") window.vidresQuoteInput?.(e);
  });
  document.querySelector("#client-form").addEventListener(
    "submit",
    VSForms.guard(async (e) => {
      e.preventDefault();
      const data = new FormData(e.target),
        nombre = String(data.get("nombre") || "").trim();
      if (!nombre) return;
      const item = {
        nombre,
        telefono: String(data.get("telefono") || "").trim(),
        direccion: String(data.get("direccion") || "").trim(),
        nif: String(data.get("nif") || "").trim(),
        email: String(data.get("email") || "").trim(),
      };
      const i = clients.findIndex(
        (c) =>
          (c.id || c.nombre) ===
          document.querySelector("#client-editor").dataset.clientKey,
      );
      if (clients[i]?.id) item.id = clients[i].id;
      item.priceProfile = {
        mode: String(data.get("priceMode")),
        value: Number(data.get("priceValue")),
      };
      const nextClients = [...clients];
      if (i < 0) nextClients.push(item);
      else nextClients[i] = item;
      const previousName =
        clients[i]?.nombre ||
        document.querySelector("#client-editor").dataset.clientKey;
      try {
        await VSStorage.updateValues((state) => {
          state[CLIENT_KEY] = nextClients;
          if (!previousName || previousName === nombre) return;
          // Los partes antiguos enlazan por nombre; los presupuestos con ID
          // conservan su identidad, incluso entre clientes homónimos.
          state[KEY] = (state[KEY] || []).map((job) =>
            normName(job.cliente) === normName(previousName)
              ? { ...job, cliente: nombre }
              : job,
          );
          const quoteKey = VSStorage.keys.presupuestos;
          state[quoteKey] = (state[quoteKey] || []).map((quote) =>
            (
              quote.clientId
                ? quote.clientId === item.id
                : !item.id && normName(quote.client) === normName(previousName)
            )
              ? { ...quote, client: nombre }
              : quote,
          );
        });
      } catch {
        VSUI.notice(
          "No se pudo guardar la ficha. Revisa el espacio disponible.",
        );
        return;
      }
      clients = nextClients;
      jobs = normalizeJobs(VSStorage.read(KEY, []));
      document.querySelector("#client-editor").close();
      render();
    }),
  );
  document
    .querySelector("#measure-draw")
    .addEventListener("click", () =>
      window.vidresSketch.open(document.querySelector("#measure-sketch")),
    );
  document.querySelector("#measure-form").addEventListener(
    "submit",
    VSForms.guard(async (e) => {
      e.preventDefault();
      if (
        !(await VSMeasureInput.validate(e.target)) ||
        !e.target.reportValidity()
      )
        return;
      const data = new FormData(e.target),
        m = Object.fromEntries(
          [
            "id",
            "trabajo",
            "ancho",
            "alto",
            "espesor",
            "tipo",
            "cantidad",
            "observaciones",
          ].map((k) => [k, String(data.get(k) || "").trim()]),
        );
      for (const key of ["ancho", "alto"])
        m[key] = VSMeasureInput.read(e.target.elements[key]).cm;
      if (
        !jobs.some((j) => j.id === m.trabajo) ||
        VSUtils.measurementError(m)
      ) {
        VSUI.notice("Revisa trabajo, ancho, alto y cantidad.");
        return;
      }
      m.croquis = window.vidresSketch.read(
        document.querySelector("#measure-sketch"),
      );
      const creating = !m.id;
      if (creating) m.id = "M-" + crypto.randomUUID();
      try {
        await changeMeasures((list) => {
          if (creating) list.push(m);
          else {
            const previous = list.find((x) => x.id === m.id);
            if (!previous) throw Error("La medición ya no existe");
            Object.assign(previous, m);
          }
        });
      } catch {
        VSUI.notice(
          "No se pudo guardar la medición y su croquis. Conserva el formulario e inténtalo de nuevo.",
        );
        return;
      }
      document.querySelector("#measure-editor").close();
      render();
    }),
  );
  form.addEventListener(
    "submit",
    VSForms.guard(async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const data = new FormData(form),
        values = Object.fromEntries(
          [
            "cliente",
            "referencia",
            "descripcion",
            "direccion",
            "poblacion",
            "telefono",
            "responsable",
            "fecha",
            "hora",
            "duracion",
            "estado",
            "notas",
            "tipoCliente",
          ].map((k) => [k, String(data.get(k) || "").trim()]),
        );
      if (!values.cliente) return;
      if (
        values.duracion &&
        (!Number.isInteger(Number(values.duracion)) ||
          Number(values.duracion) < 1 ||
          Number(values.duracion) > 1440)
      ) {
        VSUI.notice("Revisa la duración: de 1 a 1440 minutos");
        return;
      }
      if (
        ["Instalado", "Colocado", "Pendiente de cobro"].includes(values.estado)
      )
        values.estado = "Instalado pendiente de cobro";
      const targetId = editing,
        sourceNote = convertingNote;
      let createdJobId = "";
      try {
        const added = targetId ? [] : await window.vidresNewMeasures.read("");
        await VSStorage.updateValues((state) => {
          const jobs = (state[KEY] ??= []);
          if (targetId) {
            const i = jobs.findIndex((j) => j.id === targetId);
            if (i < 0) throw Error("El expediente ya no existe");
            const old = jobs[i],
              history = Array.isArray(old.historial) ? [...old.historial] : [];
            if (old.estado !== values.estado)
              history.push({
                de: old.estado,
                a: values.estado,
                fecha: new Date().toISOString(),
                responsable: values.responsable || "Sin indicar",
              });
            jobs[i] = {
              ...old,
              ...values,
              ...(old.operativa &&
              (old.fecha !== values.fecha ||
                old.hora !== values.hora ||
                old.responsable !== values.responsable)
                ? { operativa: { ...old.operativa, montajeConfirmado: false } }
                : {}),
              historial: history,
              finalizadoEn:
                values.estado === "Finalizado"
                  ? old.estado === "Finalizado"
                    ? old.finalizadoEn || new Date().toISOString()
                    : new Date().toISOString()
                  : null,
              facturado: Boolean(old.facturado),
              cobrado: Boolean(old.cobrado),
              archivadoEn:
                values.estado === "Finalizado"
                  ? old.archivadoEn || new Date().toISOString()
                  : null,
            };
          } else {
            const max = jobs.reduce(
              (n, j) => Math.max(n, Number(j.id.replace("VS-", "")) || 0),
              0,
            );
            const id = "VS-" + String(max + 1).padStart(4, "0");
            createdJobId = id;

            jobs.push({
              id,
              ...values,
              finalizadoEn:
                values.estado === "Finalizado"
                  ? new Date().toISOString()
                  : null,
              facturado: false,
              cobrado: false,
              archivadoEn:
                values.estado === "Finalizado"
                  ? new Date().toISOString()
                  : null,
              historial: [
                {
                  de: "",
                  a: values.estado,
                  fecha: new Date().toISOString(),
                  responsable: values.responsable || "Sin indicar",
                },
              ],
            });

            if (added.length)
              (state[VSStorage.keys.mediciones] ??= []).push(
                ...added.map((m) => ({ ...m, trabajo: id })),
              );
            if (sourceNote) {
              const note = state[NOTE_KEY]?.find((n) => n.id === sourceNote);
              if (!note || note.parte)
                throw Error("La nota ya no está disponible");
              Object.assign(note, { hecha: true, parte: id });
            }
          }
        });
      } catch (error) {
        VSUI.notice(
          "No se pudo confirmar el guardado. Conserva el formulario. " +
            error.message,
        );
        return;
      }
      jobs = normalizeJobs(VSStorage.read(KEY, []));
      measurements = VSStorage.measurements.get();
      notes = VSStorage.read(NOTE_KEY, []);
      if (createdJobId) editing = createdJobId;
      try {
        while (pendingMeasurePhotos.length) {
          const photo = pendingMeasurePhotos[0];
          await VSFiles.put("photos", { ...photo, trabajo: editing });
          pendingMeasurePhotos.shift();
        }
      } catch (error) {
        renderPendingMeasurePhotos();
        VSUI.notice(
          "El parte y las medidas están guardados. Quedan fotos pendientes; vuelve a pulsar Guardar para reintentar. " +
            error.message,
        );
        return;
      }
      dlg.close();
      pendingMeasurePhotos = [];
      clearPendingPhotoUrls();
      render();
    }),
  );
  const quickNoteDialog = $("#quick-note-dialog"),
    quickNoteForm = $("#quick-note-form");
  function openQuickNote(id = "") {
    if (page !== "inicio") return;
    const note = notes.find((n) => n.id === id);
    quickNoteForm.reset();
    quickNoteForm.elements.id.value = note?.id || "";
    quickNoteForm.elements.texto.value = note?.texto || "";
    quickNoteForm.elements.cliente.value = note?.cliente || "";
    quickNoteForm.elements.aviso.value = note?.aviso || "";
    quickNoteForm.elements.hora.value = note?.hora || "";
    $("#quick-note-title").textContent = note
      ? "Editar nota rápida"
      : "Nueva nota";
    $("#quick-note-clients").innerHTML = clientNames()
      .map((name) => '<option value="' + esc(name) + '"></option>')
      .join("");
    quickNoteDialog.showModal();
    requestAnimationFrame(() => quickNoteForm.elements.texto.focus());
  }
  window.vidresAssistantNote = (texto) => {
    openQuickNote();
    quickNoteForm.elements.texto.value = texto;
  };
  $("#quick-note-add").addEventListener("click", () => openQuickNote());
  async function runQuickAction(action) {
    if (action === "parte") open();
    if (action === "presupuesto") await window.vidresQuoteNew();
    if (action === "nota") openQuickNote();
    if (action === "medicion") openNewMeasurement();
  }
  floatingActions.addEventListener("click", async (event) => {
    const action = event.target.closest("[data-floating-action]")?.dataset
      .floatingAction;
    if (action === "personalizar") $("#home-customize").showModal();
    else await runQuickAction(action);
  });
  $("#quick-note-cancel").addEventListener("click", () =>
    quickNoteDialog.close(),
  );
  quickNoteForm.addEventListener(
    "submit",
    VSForms.guard(async (e) => {
      e.preventDefault();
      if (!quickNoteForm.reportValidity()) return;
      const data = new FormData(quickNoteForm),
        id = String(data.get("id") || ""),
        old = notes.find((n) => n.id === id),
        item = {
          id: old?.id || "N-" + crypto.randomUUID(),
          texto: String(data.get("texto") || "").trim(),
          cliente: String(data.get("cliente") || "").trim(),
          aviso: String(data.get("aviso") || ""),
          hora: String(data.get("hora") || ""),
          hecha: old?.hecha || false,
          creada: old?.creada || new Date().toISOString(),
          parte: old?.parte || "",
        };
      if (!item.texto) return;
      await saveNotes((list) => {
        if (!id) list.push(item);
        else {
          const note = list.find((n) => n.id === id);
          if (!note) throw Error("La nota ya no existe. Conserva el texto.");
          const { texto, cliente, aviso, hora } = item;
          Object.assign(note, { texto, cliente, aviso, hora });
        }
      });
      quickNoteDialog.close();
      if (page !== "inicio") window.vidresNavigate("inicio");
      else render();
    }),
  );
  document
    .querySelectorAll("[data-dialog-close]")
    .forEach((b) =>
      b.addEventListener("click", () => b.closest("dialog").close()),
    );
  render();
})().catch((error) => {
  window.VSAppError = true;
  document.querySelector("#content").textContent =
    "No se pudo iniciar la aplicación: " + error.message;
  document.querySelector("#add").disabled = true;
});
