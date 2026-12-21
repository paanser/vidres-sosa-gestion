"use strict";
(() => {
  const { esc, num, money } = VSUtils;
  window.VSQuoteList = {
    create({
      quotes,
      profitInfo,
      isAwaitingReply,
      isNonGlass,
      glassName,
      measures,
    }) {
      let quoteSearch = "";
      let awaitingReply = false;
      const amount = (value) => (Number.isFinite(value) ? money(value) : "—");
      function quoteReference(q) {
        return VSUtils.jobReference(
          q.job && window.vidresGetJobs?.().find((job) => job.id === q.job),
        );
      }
      function savedActions(q) {
        return `<button type="button" data-edit-quote="${esc(q.id)}">Editar partidas</button><button type="button" data-cut-quote="${esc(q.id)}">Hoja de corte</button><button type="button" data-order-quote="${esc(q.id)}">Pedir material</button><button type="button" data-whatsapp="${esc(q.id)}">WhatsApp</button>${window.VSFacturaDirecta?.button(q.id) || ""}<button type="button" data-duplicate="${esc(q.id)}">Duplicar</button><button type="button" data-delete-quote="${esc(q.id)}">Eliminar</button>`;
      }
      function noCardBadge(q) {
        return q.clientSource === "quick" ||
          (!q.clientId && (!q.client || q.client === "Sin cliente"))
          ? '<span class="quote-no-card-tag">Sin ficha</span>'
          : "";
      }
      function sketchLink(q) {
        const count = q.lines?.filter((l) => l.vectorSpec).length;
        return count
          ? `<button type="button" class="qv-saved" data-saved-vectors="${esc(q.id)}">${count} croquis</button>`
          : "";
      }
      function savedQuoteRow(q) {
        const profit = profitInfo(q),
          status = q.status || "Borrador",
          state = {
            Borrador: [
              "draft",
              "Presupuesto no enviado",
              '<path d="M8 10h8M8 14h5"/>',
            ],
            Enviado: [
              "sent",
              "Presupuesto enviado",
              '<path d="m8 13 8-4-3 8-2-4-3-2Z"/>',
            ],
            Aceptado: [
              "accepted",
              "Presupuesto aceptado",
              '<path d="m8 13 3 3 5-6"/>',
            ],
            Rechazado: [
              "rejected",
              "Presupuesto rechazado",
              '<path d="m9 10 6 6m0-6-6 6"/>',
            ],
          }[status] || ["draft", status, ""],
          date = (q.date || "").slice(0, 10),
          dateText = /^\d{4}-\d{2}-\d{2}$/.test(date)
            ? date.split("-").reverse().join("-")
            : date || "—",
          description = (
            Array.isArray(q.lines)
              ? q.lines.filter((line) => line && typeof line === "object")
              : []
          )
            .map((line) =>
              isNonGlass(line)
                ? line.description
                : `${glassName(line) || "Vidrio"} ${measures(line.w, line.h)} · ${num(line.qty) || 1} ud.`,
            )
            .filter(Boolean)
            .join(" · "),
          reference = quoteReference(q),
          label = VSUtils.jobLabel({
            cliente: q.client || "Sin cliente",
            referencia: reference,
          }),
          detail = [label, description].filter(Boolean).join(" / ");
        return `<tr class="quote-saved" data-saved-quote="${esc(q.id)}">
      <td class="quote-saved-client"><div class="quote-saved-detail" data-load="${esc(q.id)}" title="${esc(detail)}"><button type="button" aria-label="Abrir presupuesto ${esc(q.id)} ? ${esc(label)}" class="quote-saved-location${reference ? "" : " quote-saved-location-inline"}">${esc(label)}</button>${description ? `<span class="quote-saved-summary">${reference ? "" : '<span class="quote-saved-sep"> / </span>'}${esc(description)}</span>` : ""}</div>${noCardBadge(q)}${sketchLink(q)}<details class="quote-saved-options"><summary aria-label="Opciones del presupuesto ${esc(q.id)}" title="Opciones del presupuesto">···</summary><div class="quote-saved-actions"><div>${savedActions(q)}</div></div></details></td>
      <td class="quote-saved-state"><span class="quote-state-icon quote-state-${state[0]}" role="img" aria-label="${esc(state[1])}" title="${esc(state[1])}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4"/>${state[2]}</svg></span></td>
      <td class="quote-saved-number-cell"><button type="button" class="quote-saved-number" data-load="${esc(q.id)}" aria-label="Abrir presupuesto ${esc(q.id)}">${esc(q.id)}</button></td>
      <td class="quote-saved-date">${esc(dateText)}</td>
      <td class="quote-saved-amount quote-saved-net">${amount(profit.totals?.base)}</td><td class="quote-saved-amount quote-saved-total">${amount(profit.totals?.total)}</td><td class="quote-saved-profit">${VSQuoteDocuments.profitBadge(profit, false)}</td>
    </tr>`;
      }
      function savedQuotesTable(list) {
        return `<div class="quote-list-scroll" role="region" aria-label="Listado de presupuestos guardados" tabindex="0"><table class="quote-saved-table" aria-label="Presupuestos guardados"><colgroup><col class="quote-col-client"><col class="quote-col-state"><col class="quote-col-number"><col class="quote-col-date"><col class="quote-col-amount"><col class="quote-col-amount"><col class="quote-col-profit"></colgroup><thead><tr><th scope="col">Cliente / Detalle</th><th scope="col">Estado</th><th scope="col">Número<br>presupuesto</th><th scope="col">Fecha</th><th scope="col" class="quote-saved-amount" title="Importe neto sin IVA">T. neto</th><th scope="col" class="quote-saved-amount" title="Total con IVA">Total</th><th scope="col" class="quote-saved-profit">Beneficio sin IVA</th></tr></thead><tbody>${list.map(savedQuoteRow).join("")}</tbody></table></div>`;
      }
      function savedQuotesView(list, view) {
        if (!list.length) return "<p>No hay presupuestos guardados.</p>";
        const sorted = [...list].sort(
          (a, b) =>
            (b.date || "").localeCompare(a.date || "") ||
            String(b.id).localeCompare(String(a.id), "es", { numeric: true }),
        );
        const content =
          view === "cards"
            ? `<div class="quote-saved-cards">${sorted
                .map((q) => {
                  const profit = profitInfo(q);
                  const label = VSUtils.jobLabel({
                    cliente: q.client,
                    referencia: quoteReference(q),
                  });
                  return `<article class="quote-saved-card" data-saved-quote="${esc(q.id)}"><div><span>${esc(q.id)} · ${esc(label)} · ${esc(q.status || "Borrador")} · Total: ${amount(profit.totals?.total)}</span>${noCardBadge(q)}<div>${VSQuoteDocuments.profitBadge(profit)}</div></div><div class="quote-card-actions"><button type="button" data-load="${esc(q.id)}">Abrir</button>${sketchLink(q)}${savedActions(q)}</div></article>`;
                })
                .join("")}</div>`
            : savedQuotesTable(sorted);
        return `${content}<p id="quote-search-empty" class="muted" role="status" hidden>No hay presupuestos que coincidan con la búsqueda.</p>`;
      }
      function setView(view, list = quotes()) {
        const host = document.querySelector("#quote-saved-results");
        if (!host || host.dataset.view === view) return;
        host.innerHTML = savedQuotesView(list, view);
        host.dataset.view = view;
        filterSavedQuotes(list);
      }
      function filterSavedQuotes(list = quotes()) {
        const byId = new Map();
        for (const q of list) {
          const id = String(q.id);
          if (!byId.has(id)) byId.set(id, q);
        }
        const query = quoteSearch.replace(
          /^(\d{2})-(\d{2})-(\d{4})$/,
          "$3-$2-$1",
        );
        let visible = 0;
        document.querySelectorAll("[data-saved-quote]").forEach((article) => {
          const q = byId.get(article.dataset.savedQuote);
          article.hidden =
            !q ||
            (awaitingReply && !isAwaitingReply(q)) ||
            !VSMilestones.matches(q, "quote", query);
          if (!article.hidden) visible++;
        });
        const empty = document.querySelector("#quote-search-empty");
        if (empty) empty.hidden = visible > 0;
      }
      function savedPanel() {
        return `<section class="panel quote-saved-panel"><h2>Presupuestos guardados</h2><label>Buscar presupuesto<input id="quote-search" type="search" placeholder="Cliente, referencia, matrícula o fecha" value="${esc(quoteSearch)}"></label>${awaitingReply ? '<button id="quote-clear-awaiting-reply" type="button">Quitar filtro de presupuestos sin respuesta</button>' : ""}<div id="quote-saved-results"></div></section>`;
      }
      function initSavedFilters(list) {
        const search = document.querySelector("#quote-search");
        search.oninput = () => {
          quoteSearch = search.value;
          filterSavedQuotes();
        };
        const clear = document.querySelector("#quote-clear-awaiting-reply");
        clear?.addEventListener("click", () => {
          awaitingReply = false;
          filterSavedQuotes();
          clear.remove();
          search.focus();
        });
        window.vidresCustomizeQuotes((view) => setView(view, list));
      }
      return {
        savedPanel,
        setView,
        initSavedFilters,
        showingAwaitingReply: () => awaitingReply,
        showAwaitingReply() {
          awaitingReply = true;
          quoteSearch = "";
        },
      };
    },
  };
})();
