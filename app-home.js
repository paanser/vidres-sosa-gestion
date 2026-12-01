"use strict";
(() => {
  const { esc, money } = VSUtils;
  const homeBlocks = {
    summary: "Resumen de actividad",
    jobs: "Próximos trabajos",
    notes: "Notas pendientes",
    followups: "Presupuestos por reclamar",
  };
  function homeSettingsHtml(homeView, homePreferences, homeNotice) {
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
  function calendarHtml(shownMonth, jobs) {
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
  function dashboardHtml({
    jobs,
    notes,
    homePreferences,
    today,
    isClosed,
    isArchived,
    awaitingPayment,
    status,
  }) {
    const active = jobs.filter((j) => !isClosed(j) && !isArchived(j)),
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
  window.VSHomeView = {
    homeBlocks,
    homeSettingsHtml,
    calendarHtml,
    dashboardHtml,
  };
})();
