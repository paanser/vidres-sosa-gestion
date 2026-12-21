"use strict";
(() => {
  const { esc, num } = VSUtils;
  const mm = (v) => Math.round(num(v) * 10);
  const fmt = (n) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });
  const QUOTES_KEY = "vs-quote-prototype-v1";
  function resolveGlassName(l) {
    let name = l.glass || "";
    if (!name && l.tariff) {
      try {
        name =
          window.vidresTariffs
            ?.catalog(VSStorage.read("vs-tariffs-prototype-v1", []))
            .find((t) => t.id === l.tariff)?.name || "";
      } catch {
        name = "";
      }
    }
    return name
      .replace(/^tarifa\s+[^·]+\s*·\s*/i, "")
      .replace(
        /\s*·\s*(MF|Sustituciones|Templado|Precio neto|HE Cortada)\s*$/i,
        "",
      )
      .trim();
  }
  function fromQuote(q, name = resolveGlassName) {
    return (q.lines || []).flatMap((l) => {
      const mapfre = VSMapfreTariff.isLine(l),
        entry = mapfre ? VSMapfreTariff.lineDetails(l).entry : null;
      if (VSCalculations.isNonGlass(l) || (mapfre && entry?.unit !== "m²"))
        return [];
      return [
        {
          widthMm: mm(l.w) || "",
          heightMm: mm(l.h) || "",
          qty: l.qty || 1,
          glass: mapfre ? entry.name : name(l),
          note: [
            Array.isArray(l.sides) && l.sides.length ? "Canto pulido" : "",
            ...(mapfre
              ? Number(l.bluntCount) > 0
                ? [l.bluntCount + " puntas romas"]
                : []
              : VSCalculations.glassWorkSummary(l)),
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ];
    });
  }
  function measurementRowsForJob(id) {
    return VSStorage.measurements
      .get()
      .filter((m) => m.trabajo === id && mm(m.ancho) > 0 && mm(m.alto) > 0)
      .map((m) => ({
        widthMm: mm(m.ancho),
        heightMm: mm(m.alto),
        qty: m.cantidad || 1,
        glass: [m.tipo, m.espesor ? m.espesor + " mm" : ""]
          .filter(Boolean)
          .join(" "),
        note: m.observaciones,
      }));
  }
  function quoteGlassForJob(id) {
    const rank = (q) => ({ Aceptado: 2, Enviado: 1 })[q.status] || 0;
    const q = VSStorage.read(QUOTES_KEY, [])
      .filter((q) => q.job === id)
      .sort(
        (a, b) =>
          rank(b) - rank(a) ||
          String(b.date || b.id).localeCompare(String(a.date || a.id)),
      )
      .find((q) => fromQuote(q).length);
    return q
      ? {
          id: q.id,
          status: q.status || "Borrador",
          date: q.date || "",
          rows: fromQuote(q),
        }
      : null;
  }
  function openFromQuote(q, name) {
    const job = window.vidresGetJobs().find((j) => j.id === q.job);
    const rows = fromQuote(q, name);
    open(
      {
        client: q.client === "Sin cliente" ? "" : q.client,
        reference: [job?.referencia, q.id].filter(Boolean).join(" · "),
        delivery: job?.fecha,
        job: job?.id,
        activeSource: "quote",
        sources: {
          quote: { id: q.id, status: q.status || "Borrador", rows },
          measurements: q.job ? measurementRowsForJob(q.job) : [],
        },
      },
      rows,
    );
  }
  function openFromJob(id) {
    const job = window.vidresGetJobs().find((j) => j.id === id);
    if (!job) return;
    const measurements = measurementRowsForJob(id);
    const quote = quoteGlassForJob(id);
    const activeSource = measurements.length
      ? "measurements"
      : quote
        ? "quote"
        : "";
    open(
      {
        client: job.cliente,
        reference: job.referencia || job.descripcion || job.id,
        delivery: job.fecha,
        job: id,
        activeSource,
        sources: { measurements, quote },
      },
      activeSource === "quote" ? quote.rows : measurements,
    );
  }
  function diagram(s, r) {
    const rect = (p, color, label) =>
      '<rect x="' +
      p.x +
      '" y="' +
      p.y +
      '" width="' +
      p.w +
      '" height="' +
      p.h +
      '" fill="' +
      color +
      '" stroke="#597567"/>' +
      (label
        ? '<text x="' +
          (p.x + p.w / 2) +
          '" y="' +
          (p.y + p.h / 2) +
          '" font-size="' +
          Math.min(r.sheetWidthMm / 32, p.h / 2, p.w / (label.length || 1)) +
          '" text-anchor="middle">' +
          esc(label) +
          "</text>"
        : "");
    return (
      "<figure><figcaption>Hoja " +
      s.globalSheetNumber +
      " · " +
      esc(s.glass) +
      '</figcaption><svg role="img" aria-label="Plano de corte en milímetros" viewBox="0 0 ' +
      r.sheetWidthMm +
      " " +
      r.sheetHeightMm +
      '">' +
      s.offcuts
        .map((p) =>
          rect(
            p,
            p.usable ? "#fff0c9" : "#f5f6f5",
            p.usable ? "Retal " + p.w + " × " + p.h : "",
          ),
        )
        .join("") +
      s.placements
        .map((p) => rect(p, "#d4ecdf", p.pieceId + (p.rotated ? " 90°" : "")))
        .join("") +
      s.cuts
        .map((c) => {
          const v = c.axis === "V";
          return (
            '<line x1="' +
            (v ? c.pos : c.from) +
            '" y1="' +
            (v ? c.from : c.pos) +
            '" x2="' +
            (v ? c.pos : c.to) +
            '" y2="' +
            (v ? c.to : c.pos) +
            '" stroke="' +
            (c.stage === 1 ? "#c72c31" : "#637b70") +
            '" stroke-dasharray="14 8" stroke-width="4"/>'
          );
        })
        .join("") +
      "</svg></figure>"
    );
  }
  function open(meta = {}, rows = [], host = null) {
    const panel = document.createElement(host ? "section" : "dialog");
    panel.className = "cut-sheet-panel";
    panel.setAttribute("aria-labelledby", "cut-title");
    const field = (label, id, value = "", type = "text") =>
      "<label>" +
      label +
      '<input id="' +
      id +
      '" type="' +
      type +
      '" value="' +
      esc(value ?? "") +
      '"></label>';
    panel.innerHTML =
      '<header><h2 id="cut-title">Hoja de corte para taller</h2><button type="button" data-back>Volver</button></header><p>' +
      esc(meta.notice || "") +
      '</p><div data-source></div><div class="cut-fields">' +
      field("Cliente", "cut-client", meta.client) +
      '<div id="cut-client-matches"></div>' +
      field("Referencia / obra", "cut-reference", meta.reference) +
      field("Fecha de entrega", "cut-delivery", meta.delivery, "date") +
      field("Vidrio principal", "cut-default-glass") +
      '<label>Formato de hoja<select id="cut-sheet-preset"><option>3210 × 2550</option><option>3210 × 2400</option><option>3210 × 2250</option><option>2550 × 1605</option><option>Personalizado</option></select></label>' +
      field("Ancho hoja (mm)", "cut-sheet-w", 3210, "number") +
      field("Alto hoja (mm)", "cut-sheet-h", 2550, "number") +
      field("Refile por borde (mm)", "cut-trim", 0, "number") +
      '</div><label><input id="cut-allow-rotation" type="checkbox" checked> Permitir giro 90°</label><h3>Despiece</h3><div class="cut-pieces-list"></div><button data-add>Añadir pieza</button><p role="status"></p><div data-preview></div><button class="primary" data-pdf>Generar PDF</button><div data-result></div>';
    (host || document.body).append(panel);
    const glassList = document.createElement("datalist");
    glassList.id = "cut-glass-list";
    const names = new Set(
      window.vidresTariffs
        .catalog(VSStorage.read("vs-tariffs-prototype-v1", []))
        .map((t) => t.name.replace(/^tarifa\s+[^·]+\s*·\s*/i, "")),
    );
    glassList.innerHTML = [...names]
      .map((n) => '<option value="' + esc(n) + '"></option>')
      .join("");
    panel.append(glassList);
    panel
      .querySelector("#cut-default-glass")
      .setAttribute("list", glassList.id);
    const $ = (s) => panel.querySelector(s),
      list = $(".cut-pieces-list"),
      status = $("[role=status]"),
      pdf = $("[data-pdf]"),
      output = $("[data-result]");
    let result;
    const sources = meta.sources || {};
    let source = meta.activeSource || "",
      dirty = false;
    function renderSource() {
      const q = sources.quote;
      let html = "";
      if (sources.measurements?.length && q?.rows?.length)
        html +=
          '<div class="cut-source-selector" role="group" aria-label="Origen de las medidas">' +
          '<button type="button" class="cut-source-btn is-definitive" data-source-btn="measurements" aria-pressed="' +
          (source === "measurements") +
          '">Medición en obra (Definitivas)</button>' +
          '<button type="button" class="cut-source-btn is-orientative" data-source-btn="quote" aria-pressed="' +
          (source === "quote") +
          '">Presupuesto ' +
          esc(q.id) +
          " (Orientativas)</button></div>";
      if (source === "measurements")
        html +=
          '<p class="cut-source-banner is-definitive" role="status">Origen: Medición en obra (Definitivas)</p>';
      else if (source === "quote")
        html +=
          '<p class="cut-source-banner is-orientative" role="status">Origen: Presupuesto ' +
          esc(q?.id || "") +
          " (Orientativas — revisar antes de cortar)</p>";
      $("[data-source]").replaceChildren();
      $("[data-source]").innerHTML = html;
    }
    async function switchSource(next) {
      if (next === source || !sources[next]) return;
      if (
        dirty &&
        !(await VSUI.confirm(
          "Has editado el despiece a mano. ¿Sustituirlo por las medidas de este origen?",
        ))
      )
        return;
      const nextRows =
        next === "quote" ? sources.quote.rows : sources.measurements;
      list.replaceChildren();
      (nextRows.length ? nextRows : [{}]).forEach(add);
      source = next;
      dirty = false;
      renderSource();
      refresh();
    }
    function add(p = {}) {
      const row = document.createElement("fieldset");
      row.innerHTML =
        '<legend></legend><div class="cut-dims">' +
        [
          ["Uds.", "qty", p.qty ?? 1],
          ["Ancho mm", "widthMm", p.widthMm],
          ["Alto mm", "heightMm", p.heightMm],
        ]
          .map(
            ([l, k, v]) =>
              "<label>" +
              l +
              '<input type="number" min="1" step="1" data-key="' +
              k +
              '" value="' +
              esc(v ?? "") +
              '"></label>',
          )
          .join("") +
        "</div><output></output><details><summary>Detalle / otro vidrio</summary>" +
        ["glass", "note"]
          .map(
            (k, i) =>
              "<label>" +
              (i ? "Nota de manufactura" : "Otro vidrio") +
              '<input data-key="' +
              k +
              '" value="' +
              esc(p[k] || "") +
              '"></label>',
          )
          .join("") +
        "</details><button data-remove>Quitar</button>";
      list.append(row);
      return row;
    }
    function refresh() {
      output.replaceChildren();
      result = null;
      pdf.disabled = true;
      const values = [...list.children].map((row, i) => {
        row.querySelector("legend").textContent =
          VSCutOptimizer.assignPieceId(i);
        const p = Object.fromEntries(
          [...row.querySelectorAll("[data-key]")].map((el) => [
            el.dataset.key,
            el.value,
          ]),
        );
        p.glass = p.glass || $("#cut-default-glass").value;
        row.querySelector("output").textContent =
          fmt((p.widthMm * p.heightMm * p.qty) / 1e6) + " m²";
        return p;
      });
      try {
        result = VSCutOptimizer.optimize(values, {
          sheetWidthMm: $("#cut-sheet-w").value,
          sheetHeightMm: $("#cut-sheet-h").value,
          trimMm: $("#cut-trim").value,
          allowRotation: $("#cut-allow-rotation").checked,
        });
        const r = result;
        status.textContent = r.unplaced.length
          ? r.unplaced.map((p) => p.id + " · " + p.reason).join(" ")
          : r.total +
            " piezas · " +
            fmt(r.net / 1e6) +
            " m² · " +
            r.sheets.length +
            " hojas · " +
            fmt(
              r.sheets.length
                ? (100 * r.net) /
                    (r.sheets.length * r.sheetWidthMm * r.sheetHeightMm)
                : 0,
            ) +
            " % aprovechado · " +
            r.sheets.reduce(
              (n, s) => n + s.offcuts.filter((p) => p.usable).length,
              0,
            ) +
            " retales aprovechables";
        $("[data-preview]").innerHTML = r.sheets
          .map((s) => diagram(s, r))
          .join("");
        pdf.disabled = !r.total || !!r.unplaced.length;
      } catch (e) {
        status.textContent = e.message;
        $("[data-preview]").replaceChildren();
      }
    }
    (rows.length ? rows : [{}]).forEach(add);
    renderSource();
    refresh();
    panel.oninput = (e) => {
      if (e.target.closest(".cut-pieces-list")) dirty = true;
      if (e.target.id === "cut-client") {
        const q = e.target.value.trim().toLowerCase();
        $("#cut-client-matches").innerHTML = q
          ? window
              .vidresClientNames()
              .filter((n) => n.toLowerCase().includes(q))
              .slice(0, 12)
              .map(
                (n) =>
                  '<button data-client="' +
                  esc(n) +
                  '">' +
                  esc(n) +
                  "</button>",
              )
              .join("")
          : "";
      }
      if (["cut-sheet-w", "cut-sheet-h"].includes(e.target.id))
        $("#cut-sheet-preset").value = "Personalizado";
      if (
        e.target.id === "cut-sheet-preset" &&
        e.target.value !== "Personalizado"
      ) {
        const [w, h] = e.target.value.split(" × ");
        $("#cut-sheet-w").value = w;
        $("#cut-sheet-h").value = h;
      }
      refresh();
    };
    panel.onkeydown = (e) => {
      if (
        e.key === "Enter" &&
        e.target.dataset.key === "heightMm" &&
        e.target.closest("fieldset") === list.lastElementChild
      ) {
        e.preventDefault();
        add().querySelector("input").focus();
        refresh();
      }
    };
    panel.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-back")) {
        if (host) window.vidresNavigate("herramientas", { back: true });
        else panel.close();
      } else if (b.hasAttribute("data-client")) {
        $("#cut-client").value = b.dataset.client;
        $("#cut-client-matches").replaceChildren();
        refresh();
      } else if (b.hasAttribute("data-source-btn")) {
        switchSource(b.dataset.sourceBtn);
      } else if (b.hasAttribute("data-add")) {
        dirty = true;
        add().querySelector("input").focus();
        refresh();
      } else if (b.hasAttribute("data-remove")) {
        dirty = true;
        b.closest("fieldset").remove();
        refresh();
      } else if (b === pdf) {
        try {
          const file = new File(
            [
              VSCutSheetPDF.create(result, {
                client: $("#cut-client").value,
                reference: $("#cut-reference").value,
                delivery: $("#cut-delivery").value,
                sourceType: source,
                quoteId: sources.quote?.id || "",
              }).output("blob"),
            ],
            "hoja-corte.pdf",
            { type: "application/pdf" },
          );
          VSShowPDFActions(output, file, "Hoja de corte lista.");
          if (meta.job) {
            const archive = document.createElement("button");
            archive.textContent = "Guardar en Documentos del expediente";
            output.append(archive);
            archive.onclick = async () => {
              archive.disabled = true;
              try {
                await VSFiles.put("documents", {
                  id: crypto.randomUUID(),
                  trabajo: meta.job,
                  nombre: file.name,
                  blob: file,
                  fecha: new Date().toISOString(),
                  tipo: "hoja-corte",
                });
                archive.textContent = "Guardado en Documentos";
              } catch (err) {
                archive.disabled = false;
                status.textContent = err.message;
              }
            };
          }
        } catch (err) {
          status.textContent = err.message;
        }
      }
    };
    if (host) return;
    const close = () => panel.close();
    window.addEventListener("vidres-data-restored", close);
    panel.onclose = () => {
      window.removeEventListener("vidres-data-restored", close);
      panel.remove();
    };
    panel.showModal();
  }
  window.addEventListener("vidres-data-restored", () => {
    const panel = document.querySelector("section.cut-sheet-panel");
    if (panel) {
      const host = panel.parentNode;
      panel.remove();
      open({}, [], host);
    }
  });
  window.VSCutSheet = {
    open,
    openFromQuote,
    openFromJob,
    quoteGlassForJob,
    measurementRowsForJob,
    fromQuote,
  };
})();
