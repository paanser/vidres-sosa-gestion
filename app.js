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
  const homeBlocks = {
    summary: "Resumen de actividad",
    jobs: "Próximos trabajos",
    notes: "Notas pendientes",
    followups: "Presupuestos por reclamar",
  };
  const homeDefaults = { view: "dashboard", blocks: Object.keys(homeBlocks) };
  let homePreferences =
    (await VSAuth.json("/api/preferences/home")).home || homeDefaults;
  let homeView = homePreferences.view;
  let homeNotice = "";
  function homeSettingsHtml() {
    return (
      '<div class="home-customize-footer"><button type="button" class="home-customize-trigger" data-home-customize aria-label="Personalizar inicio" title="Personalizar inicio" aria-haspopup="dialog" aria-controls="home-customize">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg></button></div>' +
      '<p role="status">' +
      esc(homeNotice) +
      "</p>" +
      '<dialog id="home-customize" class="home-personalization" aria-labelledby="home-customize-title"><div class="simple-section-head"><h2 id="home-customize-title">Personalizar inicio</h2><button type="button" data-home-close aria-label="Cerrar personalización">×</button></div><form id="home-preferences-form">' +
      "<p>Elige qué quieres ver. Se guardará solo en tu cuenta, también para otros dispositivos.</p>" +
      '<label>Vista principal<select name="view"><option value="dashboard"' +
      (homeView === "dashboard" ? " selected" : "") +
      '>Panel de gestión</option><option value="calendar"' +
      (homeView === "calendar" ? " selected" : "") +
      ">Calendario</option></select></label>" +
      "<fieldset><legend>Bloques del panel de gestión</legend>" +
      Object.entries(homeBlocks)
        .map(
          ([key, label]) =>
            '<label class="home-block-option"><input type="checkbox" name="blocks" value="' +
            key +
            '"' +
            (homePreferences.blocks.includes(key) ? " checked" : "") +
            "><span>" +
            label +
            "</span></label>",
        )
        .join("") +
      '</fieldset><div class="home-preferences-actions"><button type="submit">Guardar preferencias</button><button type="button" data-home-reset>Restablecer</button></div>' +
      '<p role="status" id="home-save-status"></p></form></dialog>'
    );
  }
  let shownMonth = new Date();
  function calendarHtml() {
    const y = shownMonth.getFullYear(),
      m = shownMonth.getMonth(),
      offset = (new Date(y, m, 1).getDay() + 6) % 7,
      days = new Date(y, m + 1, 0).getDate();
    let cells = ["L", "M", "X", "J", "V", "S", "D"]
      .map((d) => '<div class="cal-weekday">' + d + "</div>")
      .join("");
    for (let i = 0; i < offset; i++)
      cells += '<div class="cal-day cal-empty"></div>';
    for (let d = 1; d <= days; d++) {
      const date =
        y +
        "-" +
        String(m + 1).padStart(2, "0") +
        "-" +
        String(d).padStart(2, "0");
      const items = jobs.filter((j) => j.fecha === date);
      cells +=
        '<div class="cal-day"><span class="cal-number">' +
        d +
        "</span>" +
        items
          .map(
            (j) =>
              '<button type="button" class="cal-job" data-id="' +
              esc(j.id) +
              '" title="' +
              esc(j.descripcion) +
              '">' +
              esc(
                (j.hora ? j.hora + " · " : "") +
                  j.cliente +
                  (j.duracion ? " (" + j.duracion + " min)" : ""),
              ) +
              " · " +
              esc(j.descripcion) +
              "</button>",
          )
          .join("") +
        "</div>";
    }
    return (
      '<section class="panel cal-panel"><div class="cal-toolbar"><h2>' +
      shownMonth.toLocaleDateString("es-ES", {
        month: "long",
        year: "numeric",
      }) +
      '</h2><div><button type="button" data-month="-1" aria-label="Mes anterior">‹</button><button type="button" data-month="0">Hoy</button><button type="button" data-month="1" aria-label="Mes siguiente">›</button></div></div><div class="cal-grid">' +
      cells +
      "</div></section>"
    );
  }
  const $ = (s) => document.querySelector(s);
  async function save() {
    await VSStorage.local.setItem(KEY, JSON.stringify(jobs));
  }
  function statusClass(state) {
    return (
      {
        Crítico: "critico",
        Pendiente: "pendiente",
        Finalizado: "finalizado",
        "Instalado pendiente de cobro": "cobro",
        Instalado: "cobro",
        Colocado: "cobro",
        "Pendiente de cobro": "cobro",
        Medido: "medido",
        "Presupuesto entregado": "presupuesto-entregado",
        "Para instalar": "para-instalar",
        Presupuestado: "presupuesto-entregado",
      }[state] || ""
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
  function status(state) {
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
            esc(j.cliente) +
            "</td><td>" +
            esc(j.descripcion) +
            "</td><td>" +
            status(j.estado) +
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
  const awaitingPayment = (j) =>
    !isArchived(j) &&
    [
      "Instalado pendiente de cobro",
      "Instalado",
      "Colocado",
      "Pendiente de cobro",
    ].includes(j.estado);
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
  let jobOrder = "id:asc";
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
        .map(
          (j) =>
            '<article class="job-card"><div class="job-card-top"><span class="job-ref">' +
            esc(j.id) +
            "</span>" +
            (editableStatus ? listStatusSelect(j) : status(j.estado)) +
            "</div><h3>" +
            esc(j.cliente) +
            "</h3>" +
            VSMilestones.badges(j) +
            "<p>" +
            esc(j.descripcion) +
            '</p><div class="job-meta"><span>' +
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
            "</article>",
        )
        .join("") +
      "</div>"
    );
  }
  function workFilters() {
    const states = [
      "Pendiente",
      "Medido",
      "Presupuesto entregado",
      "Para instalar",
      "Instalado pendiente de cobro",
      "Finalizado",
    ];
    return (
      '<div class="simple-work-search"><label>Buscar trabajo<input id="search" type="search" placeholder="Cliente, fecha, dirección o referencia" value="' +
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
      '</select></label></div><details class="advanced-work-filters"><summary>Más filtros</summary><div class="work-filters"><label>Mostrar<select id="job-scope">' +
      [
        ["activos", "Activos"],
        ["cobros", "Pendientes de cobro"],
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
  function dashboardHtml() {
    const today = localToday(),
      active = jobs.filter((j) => !isClosed(j) && !isArchived(j)),
      due = active.filter((j) => j.fecha === today),
      critical = active.filter((j) => j.estado === "Crítico"),
      pendingNotes = notes.filter((n) => !n.hecha),
      followups = window.vidresQuoteFollowUps?.() || [];
    const alertCount = jobs
      .filter((job) => !isArchived(job) && job.estado !== "Finalizado")
      .reduce(
        (count, job) => count + VSOperationsModel.alerts(job, today).length,
        0,
      );
    const counts = [
      ["Trabajos de hoy", due.length, 'data-job-focus="today"', "calendario"],
      ["Avisos", alertCount, "data-home-alerts", "aviso"],
      [
        "Cobros pendientes",
        jobs.filter(awaitingPayment).length,
        'data-payment-focus="true"',
        "cobro",
      ],
      [
        "Presupuestos sin respuesta",
        window.vidresQuotesAwaitingReply(),
        "data-home-unanswered",
        "documento",
      ],
      ["Trabajos activos", active.length, 'data-job-focus=""'],
      ["Críticos", critical.length, 'data-go="criticos"'],
      [
        "Atrasados",
        active.filter((j) => j.fecha && j.fecha < today).length,
        'data-job-focus="late"',
      ],
      [
        "Sin fecha",
        active.filter((j) => !j.fecha).length,
        'data-job-focus="undated"',
      ],
      ["Notas", pendingNotes.length],
      ["Por reclamar", followups.length],
    ];
    const preview = [...active]
      .sort(
        (a, b) =>
          (b.estado === "Crítico") - (a.estado === "Crítico") ||
          (a.fecha || "9999").localeCompare(b.fecha || "9999"),
      )
      .slice(0, 5);
    return (
      (homePreferences.blocks.includes("summary")
        ? '<div class="stats simple-stats">' +
          counts
            .map(
              ([label, n, action, icon]) =>
                "<" +
                (action ? 'button type="button" ' + action : "div") +
                ' class="stat ' +
                (label === "Críticos"
                  ? "critical-stat"
                  : label === "Cobros pendientes"
                    ? "payment-stat"
                    : "") +
                '"><small>' +
                (icon ? VSUtils.icon(icon) + " " : "") +
                label +
                "</small><b>" +
                n +
                "</b></" +
                (action ? "button" : "div") +
                ">",
            )
            .join("") +
          "</div>"
        : "") +
      (homePreferences.blocks.includes("jobs")
        ? '<section class="panel"><div class="simple-section-head"><h2>Próximos trabajos</h2><button type="button" data-go="trabajos">Ver trabajos activos</button></div>' +
          (preview.length
            ? '<div class="home-job-list">' +
              preview
                .map(
                  (j) =>
                    '<button type="button" class="home-job" data-id="' +
                    esc(j.id) +
                    '"><span><strong>' +
                    esc(j.cliente) +
                    "</strong><span>" +
                    esc(j.descripcion) +
                    "</span></span><span>" +
                    status(j.estado) +
                    "<small>" +
                    esc(j.fecha || "Sin fecha") +
                    "</small></span></button>",
                )
                .join("") +
              "</div>"
            : '<p class="muted">No hay trabajos activos. Puedes crear un parte con el botón + de arriba.</p>') +
          "</section>"
        : "") +
      (homePreferences.blocks.includes("notes")
        ? pendingNotesHtml(pendingNotes, today)
        : "") +
      (homePreferences.blocks.includes("followups")
        ? followupsHtml(followups)
        : "") +
      (!homePreferences.blocks.length
        ? '<section class="panel"><p class="muted">Has ocultado todos los bloques. Puedes añadirlos desde «Personalizar inicio».</p></section>'
        : "")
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
  async function saveNotes(next = notes) {
    await VSStorage.write(NOTE_KEY, next);
    notes = next;
  }
  function pendingNotesHtml(items, today) {
    const ordered = [...items].sort(
      (a, b) =>
        Boolean(b.aviso && b.aviso < today) -
          Boolean(a.aviso && a.aviso < today) ||
        (a.aviso || "9999").localeCompare(b.aviso || "9999") ||
        a.creada.localeCompare(b.creada),
    );
    return (
      '<section class="panel quick-notes"><div class="simple-section-head"><h2>Notas</h2><button type="button" data-note-new>+ Nota rápida</button></div>' +
      (ordered.length
        ? '<div class="quick-note-list">' +
          ordered
            .map(
              (n) =>
                '<article class="quick-note ' +
                (n.aviso && n.aviso < today ? "overdue" : "") +
                '"><div class="quick-note-check"><span><strong>' +
                esc(n.texto) +
                "</strong>" +
                (n.cliente
                  ? "<small>Cliente: " + esc(n.cliente) + "</small>"
                  : "") +
                (n.aviso || n.hora
                  ? "<small>Aviso: " +
                    esc([n.aviso, n.hora].filter(Boolean).join(" · ")) +
                    "</small>"
                  : "") +
                '</span></div><details class="quick-note-options"><summary>Más opciones</summary><div class="quick-note-actions"><button type="button" data-note-done="' +
                esc(n.id) +
                '">Marcar como hecha</button><button type="button" data-note-convert="' +
                esc(n.id) +
                '">Convertir en parte</button><button type="button" data-note-edit="' +
                esc(n.id) +
                '">Editar</button><button type="button" data-note-delete="' +
                esc(n.id) +
                '">Eliminar</button></div></details></article>',
            )
            .join("") +
          "</div>"
        : '<p class="muted">No hay notas pendientes.</p>') +
      "</section>"
    );
  }
  function followupsHtml(items) {
    return (
      '<section class="panel quote-followups"><h2>Presupuestos por reclamar</h2>' +
      (items.length
        ? '<div class="followup-list">' +
          items
            .map(
              (quote) =>
                '<article class="followup-item"><div><strong>' +
                esc(quote.client || "Sin cliente") +
                " · " +
                esc(quote.id) +
                "</strong><span>" +
                money(quote.total) +
                " · enviado hace " +
                quote.days +
                ' día(s)</span></div><div><button type="button" data-followup-whatsapp="' +
                esc(quote.id) +
                '">Escribir por WhatsApp</button><button type="button" data-followup-status="Aceptado" data-quote-id="' +
                esc(quote.id) +
                '">Marcar aceptado</button><button type="button" data-followup-status="Rechazado" data-quote-id="' +
                esc(quote.id) +
                '">Marcar rechazado</button><button type="button" data-followup-postpone="' +
                esc(quote.id) +
                '">Posponer 3 días</button></div></article>',
            )
            .join("") +
          "</div>"
        : '<p class="muted">No hay presupuestos pendientes de respuesta.</p>') +
      "</section>"
    );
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
  function clientsHtml() {
    clients = VSStorage.read(CLIENT_KEY, []);
    const list = [
      ...clients.map((c) => ({ ...c, key: c.id || c.nombre })),
      ...clientNames()
        .filter(
          (name) => !clients.some((c) => normName(c.nombre) === normName(name)),
        )
        .map((nombre) => ({ nombre, key: nombre })),
    ];
    $("#client-count").textContent = clientCountLabel(list.length);
    return (
      '<div class="client-search-row"><div class="client-search-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input id="client-search" type="search" aria-label="Buscar clientes" placeholder="Nombre, dirección o teléfono" aria-controls="client-results" autocomplete="off"></div></div><div id="client-results">' +
      (!list.length
        ? '<div class="empty-state">Todavía no hay clientes. Añade una ficha para empezar.</div>'
        : list
            .map((c) => {
              const name = c.nombre;
              const quotes = VSStorage.read("vs-quote-prototype-v1", []).filter(
                (q) =>
                  q.clientId
                    ? q.clientId === c.id
                    : normName(q.client) === normName(name) && !c.id,
              );
              const items = jobs.filter(
                (j) => normName(j.cliente) === normName(name),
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
                '</h3><span class="muted">' +
                items.length +
                (items.length === 1 ? " trabajo" : " trabajos") +
                '</span></div><button type="button" data-client-edit="' +
                esc(c.key) +
                '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/></svg>Editar ficha</button></div><p>' +
                esc(c.direccion || "Dirección no indicada") +
                '</p><p class="muted">' +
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
                '</p><div class="client-actions"><span>' +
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
                "</div><details><summary>Historial de trabajos (" +
                items.length +
                ")</summary>" +
                jobCards(items) +
                "</details><details><summary>Presupuestos (" +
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
                      '">Abrir presupuesto</button></p>',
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
  function measurementArea(m) {
    const w = Number(m.ancho),
      h = Number(m.alto),
      qty = Number(m.cantidad);
    return Number.isFinite(w) &&
      Number.isFinite(h) &&
      Number.isFinite(qty) &&
      w > 0 &&
      h > 0 &&
      qty > 0
      ? (w * h * qty) / 10000
      : 0;
  }
  function measurementsHtml() {
    const total = measurements.reduce((n, m) => n + measurementArea(m), 0);
    return (
      '<section class="panel"><div class="measure-heading"><div><h2>Mediciones por pieza</h2><p class="muted">Medidas reales en centímetros. No se aplica aquí el redondeo de facturación.</p></div><button type="button" class="primary" id="measure-add">+ Añadir pieza</button></div><p><strong>' +
      measurements.length +
      " piezas · " +
      total.toFixed(4) +
      " m² reales</strong></p>" +
      (!measurements.length
        ? '<div class="empty-state">No hay mediciones. Añade la primera pieza.</div>'
        : '<div class="measure-list">' +
          measurements
            .map((m) => {
              const job = jobs.find((j) => j.id === m.trabajo);
              return (
                '<article class="measure-card"><div><strong>' +
                esc(job?.cliente || m.trabajo) +
                "</strong><p>" +
                esc(m.tipo) +
                " · " +
                esc(m.espesor || "Espesor sin indicar") +
                " mm · " +
                esc(m.cantidad) +
                " ud.</p><p>" +
                VSUtils.formatMeters(m.ancho) +
                " × " +
                VSUtils.formatMeters(m.alto) +
                " m · <strong>" +
                measurementArea(m).toFixed(4) +
                ' m²</strong></p><p class="muted">' +
                esc(m.observaciones || "") +
                '</p></div><div><button type="button" data-measure-edit="' +
                esc(m.id) +
                '">Editar</button><button type="button" data-measure-delete="' +
                esc(m.id) +
                '">Eliminar</button></div></article>'
              );
            })
            .join("") +
          "</div>") +
      "</section>"
    );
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
                const next = measurements.map((item) =>
                  item.id === m.id ? { ...item, croquis } : item,
                );
                await VSStorage.measurements.replace(next);
                measurements = next;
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
          };
          await setMeasure("ancho", ancho);
          await setMeasure("alto", alto);
        },
      },
    );
    dialog.showModal();
    if (draw)
      window.vidresSketch.open(document.querySelector("#measure-sketch"));
  }
  function panel(title, body) {
    return (
      '<section class="panel"><h2>' + title + "</h2>" + body + "</section>"
    );
  }
  function customizeSection() {
    if (!VSAuth.user) return;
    const host = $("#content");
    if (
      page === "inicio" ||
      (page === "presupuestos" && !host.querySelector("#quote-saved-results"))
    ) {
      host.classList.remove("section-compact");
      return;
    }
    const key = "vidres-section-view-v1:" + VSAuth.user.id + ":" + page;
    const fields =
      page === "presupuestos"
        ? {}
        : page === "clientes"
          ? {
              count: ["Número de trabajos", ".client-heading .muted"],
              address: ["Dirección", ".client-card > p:first-of-type"],
              price: ["Tarifa o margen", ".client-card > p:nth-of-type(2)"],
              contact: ["Teléfono y accesos de contacto", ".client-actions"],
              history: [
                "Historial de trabajos",
                ".client-card > details:first-of-type",
              ],
              quotes: ["Presupuestos", ".client-card > details:last-of-type"],
            }
          : {
              description: ["Descripciones", ".job-card > p, .panel > p.muted"],
              metadata: [
                "Cita, creación, responsable y tipo de cliente",
                ".job-meta",
              ],
              milestones: ["Hitos de trabajos", ".job-card > .milestones"],
            };
    const defaults = {
      view: page === "presupuestos" ? "compact" : "cards",
      hidden:
        page === "clientes" ? ["address", "price", "contact", "history"] : [],
    };
    let prefs = defaults;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (
        saved &&
        ["compact", "cards"].includes(saved.view) &&
        Array.isArray(saved.hidden)
      )
        prefs = saved;
    } catch {}
    const toolbar = document.createElement("div");
    toolbar.className = "section-customize";
    toolbar.innerHTML =
      '<button type="button" class="home-customize-trigger" data-section-customize aria-label="Personalizar vista" title="Personalizar vista" aria-haspopup="dialog" aria-controls="section-customize-dialog"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg></button>' +
      '<dialog id="section-customize-dialog" class="home-personalization section-personalization" aria-labelledby="section-customize-title"><div class="simple-section-head"><h2 id="section-customize-title">Personalizar vista</h2><button type="button" data-section-close aria-label="Cerrar personalización">×</button></div><p>Preferencias de este apartado para tu usuario en este navegador.</p><label>Vista<select data-section-view><option value="compact">Lista compacta</option><option value="cards">Tarjetas</option></select></label><fieldset><legend>Información visible</legend>' +
      Object.entries(fields)
        .filter(([, [, selector]]) => host.querySelector(selector))
        .map(
          ([id, [label]]) =>
            '<label><input type="checkbox" data-section-field="' +
            id +
            '"> ' +
            label +
            "</label>",
        )
        .join("") +
      '</fieldset><button type="button" data-section-reset>Restablecer vista</button><p role="status" data-section-status></p></dialog>';
    const clientSearchRow = host.querySelector(".client-search-row");
    if (clientSearchRow) clientSearchRow.append(toolbar);
    else host.prepend(toolbar);
    const dialog = toolbar.querySelector("dialog");
    toolbar.querySelector("[data-section-customize]").onclick = () =>
      dialog.showModal();
    toolbar.querySelector("[data-section-close]").onclick = () =>
      dialog.close();
    if (!toolbar.querySelector("[data-section-field]"))
      toolbar.querySelector("fieldset").hidden = true;
    function apply() {
      host.classList.toggle(
        "section-compact",
        prefs.view === "compact" && page !== "presupuestos",
      );
      if (page === "presupuestos") window.vidresQuoteSetView?.(prefs.view);
      toolbar.querySelector("select").value = prefs.view;
      for (const [id, [, selector]] of Object.entries(fields)) {
        host
          .querySelectorAll(selector)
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
  new MutationObserver(() => {
    if (!$("#content .section-customize")) customizeSection();
  }).observe($("#content"), { childList: true });
  function render() {
    const advancedFiltersOpen = $(".advanced-work-filters")?.open ?? false;
    if (usagePanel) {
      document.querySelector("main").appendChild(usagePanel);
      usagePanel.hidden = true;
    }
    const mainPage =
      isSettingsPage(page) ||
      ["herramientas", "consultor", "mediciones"].includes(page)
        ? "ajustes"
        : page;
    document
      .querySelectorAll("#nav [data-page], .header-actions [data-page]")
      .forEach((b) => {
        b.classList.toggle("active", b.dataset.page === mainPage);
        if (b.dataset.page === mainPage) b.setAttribute("aria-current", "page");
        else b.removeAttribute("aria-current");
      });
    const names = {
      inicio: "Inicio",
      trabajos:
        jobScope === "todos"
          ? "Todos los trabajos"
          : jobScope === "archivo"
            ? "Archivo de trabajos"
            : jobScope === "finalizados"
              ? "Trabajos finalizados"
              : "Trabajos activos",
      criticos: "Trabajos críticos",
      clientes: "Clientes",
      mediciones: "Mediciones",
      presupuestos: "Presupuestos",
      herramientas: "Herramientas",
      consultor: "Consultor de tarifas",
      ajustes: "Ajustes",
      "ajustes-general": "Configuración general",
      "ajustes-tarifas": "Tarifas y documentos PDF",
      "ajustes-plantillas": "Plantillas de trabajo",
      "ajustes-copias": "Copias de seguridad",
      "ajustes-cuenta": "Mi cuenta y sesión",
      "ajustes-notificaciones": "Notificaciones",
      "ajustes-ia": "Dictado e inteligencia artificial",
      usuarios: "Gestión de usuarios",
      produccion: "Producción",
      avisos: "Avisos",
      calendario: "Calendario",
    };
    const clientsPage = page === "clientes";
    $(".layout").classList.toggle("home-page", page === "inicio");
    $(".layout").classList.toggle("clients-page", clientsPage);
    $("#client-count").hidden = !clientsPage;
    $("#client-add").hidden = !clientsPage;
    $("#title").textContent = names[page];
    $("#title").classList.toggle("critical-heading", page === "criticos");
    let html = "";
    if (page === "inicio") {
      html =
        (VSBackup.overdue()
          ? '<p role="status" class="backup-reminder">Hace más de 14 días que no exportas una copia. <button type="button" data-go="ajustes-copias">Hacer copia</button></p>'
          : "") +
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
        (homeView === "calendar" ? calendarHtml() : dashboardHtml()) +
        homeSettingsHtml();
    } else if (page === "trabajos") {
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
            (jobScope === "archivo"
              ? isArchived(j)
              : jobScope === "finalizados"
                ? j.estado === "Finalizado" && !isArchived(j)
                : jobScope === "cobros"
                  ? awaitingPayment(j)
                  : !isClosed(j) && !isArchived(j))) &&
          VSMilestones.matches(
            j,
            "job",
            "",
            milestoneFilter,
            milestoneCompletion,
          ) &&
          VSUtils.jobMatchesCreation(
            j,
            filters.createdFrom,
            filters.createdTo,
          ) &&
          (!filters.estado ||
            (legacyStatuses[j.estado] || j.estado) === filters.estado) &&
          (!filters.responsable || j.responsable === filters.responsable) &&
          (!filters.tipoCliente ||
            (j.tipoCliente || "Particular") === filters.tipoCliente) &&
          [
            j.id,
            j.fecha,
            (j.fecha || "").split("-").reverse().join("/"),
            j.cliente,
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
          ),
      );
      html =
        (jobFocus
          ? '<button type="button" data-clear-focus>Quitar filtro: ' +
            { late: "Atrasados", today: "Para hoy", undated: "Sin fecha" }[
              jobFocus
            ] +
            "</button>"
          : "") +
        workFilters() +
        '<p role="status" class="muted">' +
        filtered.length +
        " expedientes encontrados</p>" +
        jobCards(VSUtils.sortJobs(filtered, jobOrder), true);
    } else if (page === "criticos") {
      const criticalJobs = jobs.filter((j) => j.estado === "Crítico");
      html =
        '<section class="panel critical-panel"><h2>Críticos</h2><p class="muted">Trabajos marcados manualmente como críticos desde el selector de estado.</p></section>' +
        (criticalJobs.length
          ? jobCards(criticalJobs)
          : '<div class="empty-state"><strong>No hay trabajos críticos</strong><p>Para incluir un trabajo aquí, selecciona Crítico en su estado y guarda los cambios.</p></div>');
    } else if (page === "clientes") {
      html = clientsHtml();
    } else if (page === "calendario") {
      html = calendarHtml();
    } else if (page === "mediciones") {
      html = measurementsHtml();
    } else if (page === "usuarios") {
      const backLabel =
        usersBackPage === "herramientas" ? "Herramientas" : "Ajustes";
      $("#content").innerHTML = window.vidresSettingsBack(
        backLabel,
        usersBackPage,
      );
      window.VSUsers.renderUsers();
      customizeSection();
      return;
    } else if (page === "ajustes-notificaciones") {
      $("#content").innerHTML = window.vidresSettingsBack();
      window.vidresPushSettings($("#content"));
      return;
    } else if (page === "ajustes-cuenta") {
      $("#content").innerHTML = window.vidresSettingsBack();
      window.VSUsers.renderAccount();
      customizeSection();
      return;
    } else if (page === "ajustes-ia") {
      $("#content").innerHTML = window.vidresSettingsBack();
      if (usagePanel) {
        $("#content").appendChild(usagePanel);
        usagePanel.hidden = false;
      }
      return;
    } else if (page === "ajustes-copias") {
      window.vidresToolsRender?.(page);
      const host = $("#content");
      if (host)
        host.insertAdjacentHTML(
          "beforeend",
          panel(
            "Copia de seguridad de trabajos",
            '<p class="muted">Exporta una copia privada de los datos del servidor. Incluye trabajos, clientes, mediciones con croquis, presupuestos, tarifas y configuración. La copia con archivos incluye además fotos y documentos.</p><div class="backup-actions"><button type="button" id="backup-export">Descargar datos JSON</button><button type="button" id="backup-export-full">Copia completa con fotos y documentos</button><label>Importar copia JSON<input id="backup-import" type="file" accept=".json,application/json"></label></div>',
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
      return;
    } else if (
      page === "herramientas" ||
      page === "consultor" ||
      isSettingsPage(page)
    ) {
      window.vidresToolsRender?.(page);
      return;
    } else if (page === "presupuestos") {
      window.vidresQuotePage = page;
      window.vidresQuoteJobs = () =>
        jobs.map((j) => ({ id: j.id, cliente: j.cliente }));
      window.vidresQuoteRender?.();
      return;
    } else {
      const filtered =
        page === "mediciones"
          ? jobs.filter((j) => j.estado === "En medición")
          : page === "produccion"
            ? jobs.filter((j) =>
                ["En producción", "Para instalar"].includes(j.estado),
              )
            : page === "avisos"
              ? jobs.filter((j) => j.estado === "Pendiente")
              : jobs;
      html = panel(
        names[page],
        table(
          page === "calendario"
            ? [...filtered].sort((a, b) =>
                (a.fecha || "9999").localeCompare(b.fecha || "9999"),
              )
            : filtered,
        ),
      );
    }
    $("#content").innerHTML = html;
    window.VSOperations?.decorate(
      page === "inicio" && homeView === "calendar" ? "calendario" : page,
    );
    customizeSection();
    const advanced = $(".advanced-work-filters");
    if (advanced) advanced.open = advancedFiltersOpen;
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
  const navigationStack = [];
  window.vidresNavigate = (p) => {
    if (p === "calendario") {
      homeView = "calendar";
      p = "inicio";
    }
    if (p === "ajustes-plantillas") p = "ajustes";
    if (p === "usuarios")
      usersBackPage = page === "herramientas" ? "herramientas" : "ajustes";
    if (p !== page) navigationStack.push(page);
    page = p;
    search = "";
    render();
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
  function open(id, prefill = {}) {
    editing = id;
    convertingNote = id ? "" : prefill.noteId || "";
    form.reset();
    selectedClient = "";
    $("#client-address-question").hidden = true;
    $("#client-address-choice").required = false;

    form.querySelectorAll("details").forEach((el) => (el.open = false));
    window.vidresNewMeasures.reset(id);
    pendingMeasurePhotos = [];
    renderPendingMeasurePhotos();
    for (const [selector, field] of [["#known-clients", "cliente"]]) {
      const list = $(selector);
      if (list)
        list.innerHTML = (
          field === "cliente"
            ? clientNames()
            : [...new Set(jobs.map((j) => j[field]).filter(Boolean))]
        )
          .map((v) => '<option value="' + esc(v) + '"></option>')
          .join("");
    }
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
      form.elements.descripcion.value = prefill.descripcion || "";
      syncClientAddress();
    }
    if (id)
      selectedClient = clients.some(
        (c) => normName(c.nombre) === normName(form.elements.cliente.value),
      )
        ? normName(form.elements.cliente.value)
        : "";
    dlg.showModal();
  }
  let selectedClient = "";
  function syncClientAddress() {
    const client = clients.find(
      (c) => normName(c.nombre) === normName(form.elements.cliente.value),
    );
    const name = client ? normName(client.nombre) : "";
    if (name === selectedClient) return;
    const previous = selectedClient;
    selectedClient = name;
    const question = $("#client-address-question"),
      choice = $("#client-address-choice");
    question.hidden = !client;
    choice.required = Boolean(client);
    choice.value = "";
    if (client) {
      form.elements.direccion.value = client.direccion || "";
      form.elements.telefono.value = client.telefono || "";
    } else if (previous) {
      form.elements.direccion.value = "";
      form.elements.telefono.value = "";
    }
  }
  form.elements.cliente.addEventListener("input", syncClientAddress);
  form.elements.cliente.addEventListener("change", syncClientAddress);
  $("#client-address-choice").addEventListener("change", (e) => {
    const client = clients.find((c) => normName(c.nombre) === selectedClient);
    if (e.target.value === "same")
      form.elements.direccion.value = client?.direccion || "";
    else if (e.target.value === "other") {
      form.elements.direccion.value = "";
      form.elements.direccion.focus();
    }
  });
  window.vidresOpenJobEditor = open;
  window.vidresChangeJobStatus = async (id, status) => {
    if (![...form.elements.estado.options].some((o) => o.value === status))
      throw new Error("Estado no válido");
    const job = jobs.find((j) => j.id === id);
    if (!job) throw new Error("Expediente no encontrado");
    if (["Instalado", "Colocado", "Pendiente de cobro"].includes(status))
      status = "Instalado pendiente de cobro";
    if (job.estado === status) return;
    const next = jobs.map((j) =>
      j.id === id
        ? {
            ...j,
            estado: status,
            finalizadoEn:
              status === "Finalizado" ? new Date().toISOString() : null,
            archivadoEn:
              status === "Finalizado" ? new Date().toISOString() : null,
            historial: [
              ...(j.historial || []),
              {
                de: j.estado,
                a: status,
                fecha: new Date().toISOString(),
                responsable: j.responsable || "Sin indicar",
              },
            ],
          }
        : j,
    );
    await VSStorage.write(KEY, next);
    jobs = next;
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
      const after = await VSBackup.snapshot();
      const photosToRemove = after.photos.filter((x) => x.trabajo === id),
        documentsToRemove = after.documents.filter((x) => x.trabajo === id);
      after.trabajos = after.trabajos.filter((j) => j.id !== id);
      after.mediciones = after.mediciones.filter((m) => m.trabajo !== id);
      after.photos = after.photos.filter((x) => x.trabajo !== id);
      after.documents = after.documents.filter((x) => x.trabajo !== id);
      after.presupuestos = after.presupuestos.map((q) =>
        q.job === id ? { ...q, job: "" } : q,
      );
      await VSBackup.transaction(after);
      for (const photo of photosToRemove)
        await VSFiles.remove("photos", photo.id).catch((e) =>
          console.warn("Adjunto sin eliminar:", photo.id, e),
        );
      for (const doc of documentsToRemove)
        await VSFiles.remove("documents", doc.id).catch((e) =>
          console.warn("Adjunto sin eliminar:", doc.id, e),
        );
      jobs = after.trabajos;
      measurements = after.mediciones;
      render();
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
    if (!refreshing) refreshIndicator.hidden = true;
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
      refreshIndicator.querySelector(".pull-refresh-circle").style.transform =
        `rotate(${Math.min(dy, 180)}deg)`;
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
  $("#add").addEventListener("click", () => open(null));
  $("#client-add").addEventListener("click", () => clientEditor());
  $("#cancel").addEventListener("click", () => dlg.close());
  form.addEventListener("change", async (e) => {
    if (!e.target.classList.contains("job-measure-photo")) return;
    const files = [...e.target.files];
    if (files.length > 12) {
      VSUI.notice("Añade un máximo de 12 fotos por operación.");
      e.target.value = "";
      return;
    }
    for (const file of files) {
      if (!file.type.startsWith("image/") || file.size > 20_000_000) {
        VSUI.notice("Archivo no admitido: " + file.name);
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
    if (e.target.id !== "home-preferences-form") return;
    e.preventDefault();
    const form = e.target;
    const data = new FormData(form);
    const next = { view: data.get("view"), blocks: data.getAll("blocks") };
    form.querySelectorAll("button").forEach((button) => {
      button.disabled = true;
    });
    try {
      const result = await VSAuth.json("/api/preferences/home", "PUT", next);
      homePreferences = result.home;
      homeView = homePreferences.view;
      homeNotice = "Preferencias guardadas en tu cuenta.";
      render();
      $("[data-home-customize]")?.focus();
    } catch (error) {
      form.querySelector('[role="status"]').textContent =
        "No se pudo guardar: " + error.message;
      form.querySelectorAll("button").forEach((button) => {
        button.disabled = false;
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
    if (e.target.closest("[data-home-customize]")) {
      $("#home-customize").showModal();
      return;
    }
    if (e.target.closest("[data-home-close]")) {
      $("#home-customize").close();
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
      const next = jobs.map((j) =>
        j.id === id
          ? { ...j, archivadoEn: archive ? new Date().toISOString() : null }
          : j,
      );
      try {
        await VSStorage.local.setItem(KEY, JSON.stringify(next));
        jobs = next;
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
      await saveNotes(
        notes.map((n) =>
          n.id === noteDone.dataset.noteDone ? { ...n, hecha: true } : n,
        ),
      );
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
        await saveNotes(
          notes.filter((n) => n.id !== noteDelete.dataset.noteDelete),
        );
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
      search = "";
      filters = emptyJobFilters();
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
      page === "herramientas" ||
      page === "consultor" ||
      isSettingsPage(page)
    ) {
      if (e.target.closest("#backup-export")) {
        downloadBackup();
        return;
      }
      await window.vidresToolsClick?.(e, window.vidresNavigate);
      return;
    }
    if (page === "presupuestos" && e.type === "dblclick") {
      window.vidresQuoteDoubleClick?.(e);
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
        const nextMeasurements = measurements.filter(
          (x) => x.id !== md.dataset.measureDelete,
        );
        await VSStorage.measurements.replace(nextMeasurements);
        measurements = nextMeasurements;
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
    } else if (page === "consultor") window.vidresToolsInput?.(e);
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
        [m.ancho, m.alto].some(
          (value) =>
            value != null &&
            (!Number.isFinite(Number(value)) || Number(value) <= 0),
        ) ||
        !Number.isInteger(Number(m.cantidad)) ||
        Number(m.cantidad) <= 0
      ) {
        VSUI.notice("Revisa trabajo, ancho, alto y cantidad.");
        return;
      }
      m.croquis = window.vidresSketch.read(
        document.querySelector("#measure-sketch"),
      );
      if (!m.id) m.id = "M-" + crypto.randomUUID();
      const next = [...measurements],
        i = next.findIndex((x) => x.id === m.id);
      if (i < 0) next.push(m);
      else next[i] = { ...next[i], ...m };
      try {
        await VSStorage.measurements.replace(next);
      } catch {
        VSUI.notice(
          "No se pudo guardar la medición y su croquis. Conserva el formulario e inténtalo de nuevo.",
        );
        return;
      }
      measurements = next;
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
      let nextJobs = [...jobs],
        nextMeasurements = measurements;
      let createdJobId = "";
      if (editing) {
        const i = jobs.findIndex((j) => j.id === editing);
        if (i < 0) return;
        const old = jobs[i],
          history = Array.isArray(old.historial) ? [...old.historial] : [];
        if (old.estado !== values.estado)
          history.push({
            de: old.estado,
            a: values.estado,
            fecha: new Date().toISOString(),
            responsable: values.responsable || "Sin indicar",
          });
        nextJobs[i] = {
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
        const added = await window.vidresNewMeasures.read(id);
        nextJobs.push({
          id,
          ...values,
          finalizadoEn:
            values.estado === "Finalizado" ? new Date().toISOString() : null,
          facturado: false,
          cobrado: false,
          archivadoEn:
            values.estado === "Finalizado" ? new Date().toISOString() : null,
          historial: [
            {
              de: "",
              a: values.estado,
              fecha: new Date().toISOString(),
              responsable: values.responsable || "Sin indicar",
            },
          ],
        });
        if (added.length) nextMeasurements = [...measurements, ...added];
      }
      // One D1 transaction saves the job, pieces and converted note. Attachments are
      // acknowledged individually; on failure the same job can be retried without duplication.
      const nextNotes =
        createdJobId && convertingNote
          ? notes.map((n) =>
              n.id === convertingNote
                ? { ...n, hecha: true, parte: createdJobId }
                : n,
            )
          : notes;
      try {
        const state = {};
        state[KEY] = nextJobs;
        state[VSStorage.keys.mediciones] = nextMeasurements;
        state[NOTE_KEY] = nextNotes;
        await VSStorage.patchValues(state);
      } catch (error) {
        VSUI.notice(
          "No se pudo confirmar el guardado. Conserva el formulario. " +
            error.message,
        );
        return;
      }
      jobs = nextJobs;
      measurements = nextMeasurements;
      notes = nextNotes;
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
  $("#quick-note-add").addEventListener("click", () => openQuickNote());
  const quickActions = $("#quick-actions");
  $("#quick-actions-trigger").addEventListener("click", () =>
    quickActions.showModal(),
  );
  quickActions.addEventListener("click", async (event) => {
    const action = event.target.closest("[data-quick-action]")?.dataset
      .quickAction;
    if (!action) return;
    quickActions.close();
    if (action === "parte") open();
    if (action === "presupuesto") await window.vidresQuoteNew();
    if (action === "nota") openQuickNote();
    if (action === "medicion") openNewMeasurement();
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
      await saveNotes(
        old ? notes.map((n) => (n.id === id ? item : n)) : [...notes, item],
      );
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
