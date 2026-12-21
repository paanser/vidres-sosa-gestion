"use strict";
(() => {
  const { esc, num, money, priceError } = VSUtils;
  function formatMargin(percent) {
    return Number.isFinite(percent)
      ? percent.toLocaleString("es-ES", {
          maximumFractionDigits: 2,
          signDisplay: "exceptZero",
        }) + " %"
      : "";
  }
  function marginLabel(percent) {
    const formatted = formatMargin(percent);
    return formatted ? `Margen añadido (${formatted})` : "Margen añadido";
  }
  function internalMatricula(line) {
    const value =
      typeof line.matricula === "string" ? line.matricula.trim() : "";
    return value ? `<br>Matrícula: ${esc(value)}` : "";
  }
  const internalMoney = (amount) =>
    Number.isFinite(amount) ? money(amount) : "—";
  const profitTone = (info) =>
    info?.status !== "ready"
      ? "pending"
      : info.warning
        ? "warning"
        : info.amount < 0
          ? "loss"
          : "gain";
  function profitBadge(info, showLabel = true, showWarning = true) {
    const tone = profitTone(info);
    return `<span class="quote-profit-value" data-profit-tone="${tone}">${showLabel ? "<span>Beneficio sin IVA </span>" : ""}<strong>${tone === "pending" ? "Pendiente" : money(info.amount)}</strong>${showWarning && info?.warning ? `<small>${esc(info.warning)}</small>` : ""}</span>`;
  }
  const summaryRow = (label, value) =>
    `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  window.VSQuoteDocuments = {
    profitBadge,
    create({
      config,
      clientData,
      details,
      isNonGlass,
      glassName,
      measures,
      pricing,
      pdfOptions,
      addDays,
    }) {
      const drawingHtml = (l, profile = "thumbnail") => {
        if (l.vectorSpec) {
          try {
            const dimensions = profile !== false,
              thumbnail = profile === "thumbnail";
            const scene = VSQuoteVector.compile(l.vectorSpec, {
              dimensions,
              thumbnail,
            });
            const title = VSQuoteVector.TEMPLATES[l.vectorSpec.template][1];
            return `<figure class="quote-vector-drawing" data-vector-spec="${esc(JSON.stringify(l.vectorSpec))}" data-dimensions="${dimensions}">${VSQuoteVector.toSvg(scene, { title })}${scene.legend.length ? `<figcaption>${scene.legend.map(esc).join("<br>")}</figcaption>` : ""}</figure>`;
          } catch (error) {
            if (profile === "thumbnail")
              return "<span>Croquis no válido</span>";
            throw error;
          }
        }
        return typeof l.drawing === "string" &&
          l.drawing.length <= 60000 &&
          /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(l.drawing)
          ? `<img class="quote-aluminum-drawing" src="${esc(l.drawing)}" alt="Dibujo de aluminio">`
          : "";
      };
      const aluminumDescription = (l, glass = [], dimensions = true) =>
        `${drawingHtml(l, dimensions)}<div class="quote-aluminum-description">${esc(l.description)}</div>${glass.map((line) => `<div>${esc(line)}</div>`).join("")}`;
      function integratedGlass(quote, breakdown, group, options) {
        return group.glass.map((index) =>
          VSCalculations.integratedGlassDescription(
            quote.lines[index],
            breakdown.lines[index],
            glassName(quote.lines[index]),
            options,
          ),
        );
      }
      function internalAluminumRows(quote, breakdown, group, index) {
        const aluminum = quote.lines[index];
        const p = pricing(quote);
        const marginSetting = (rate, base) =>
          rate == null || String(rate).trim() === "" || priceError(rate)
            ? "Margen configurado no disponible"
            : `Margen configurado: ${formatMargin(num(rate))} sobre ${base}`;
        const row = (className, label, amount) =>
          `<tr class="${className}"><td>${label}</td><td>${internalMoney(amount.materialCost)}</td><td>${internalMoney(amount.materialMargin)}</td><td>${internalMoney(amount.sale)}</td></tr>`;
        const aluminumPricing =
          VSCalculations.materialFixedSale(aluminum) != null
            ? "Precio fijo"
            : marginSetting(aluminum.aluminumMargin, "coste");
        const glassPricing =
          p.priceMode === "fixed"
            ? "Tarifa fija de venta por m²"
            : marginSetting(
                p.margin,
                p.marginScope === "glass"
                  ? "coste del cristal, canto pulido y recargos"
                  : VSCalculations.glassMarginMode(p) === "sale"
                    ? "venta sin IVA"
                    : "coste",
              );
        const glassRows = integratedGlass(quote, breakdown, group).map(
          (description, position) => {
            const glassIndex = group.glass[position];
            const amount = breakdown.lines[glassIndex];
            return row(
              "quote-doc-linked-glass",
              `${drawingHtml(quote.lines[glassIndex], true)}${esc(description)}${internalMatricula(quote.lines[glassIndex])}<br>${esc(glassPricing)}${amount.additionalAmount ? `<br>Adicional incluido en la venta sin margen: ${money(amount.additionalAmount)}` : ""}`,
              amount,
            );
          },
        );
        return [
          row(
            "quote-doc-aluminum-parent",
            `${aluminumDescription(aluminum)}<small>${esc(aluminumPricing)}</small>`,
            breakdown.lines[index],
          ),
          ...glassRows,
          row(
            "quote-doc-aluminum-subtotal",
            group.glass.length === 1
              ? "Subtotal aluminio + vidrio"
              : "Subtotal aluminio + vidrios",
            group,
          ),
        ].join("");
      }
      const formatQuantity = new Intl.NumberFormat("es-ES", {
        maximumFractionDigits: 8,
      });
      function nonGlassDescription(line) {
        const measure = VSCalculations.materialMeasure(line);
        return measure
          ? `${line.description} · ${formatQuantity.format(measure.quantity)} ${measure.unit}`
          : line.description;
      }
      function materialInternal(line, result) {
        return (
          esc(nonGlassDescription(line)) +
          (line.materialSnapshot
            ? `<br>Proveedor: ${esc(line.materialSnapshot.supplier)}`
            : "") +
          (num(line.materialMargin)
            ? `<br>Margen ${formatQuantity.format(num(line.materialMargin))} % sobre ${line.materialMarginMode === "sale" ? "venta" : "coste"}`
            : "") +
          (result.includedInGlass ? "<br>Incluido en el precio del vidrio" : "")
        );
      }
      const formatArea = (area) =>
        area.toLocaleString("es-ES", {
          minimumFractionDigits: 4,
          maximumFractionDigits: 4,
        }) + " m²";
      function glassCostTable(line, a, p) {
        const configuredMargin = num(p.margin);
        let marginPercent =
          a.materialCost > 0
            ? (a.materialMargin / a.materialCost) * 100
            : undefined;
        if (
          p.priceMode !== "fixed" &&
          VSCalculations.glassMarginMode(p) === "cost" &&
          a.materialCost > 0
        ) {
          marginPercent = configuredMargin;
        }
        const round = VSCalculations.round2;
        const costs = [
          [`Cristal · ${money(num(line.price))}/m²`, a.glassUnitCost * a.qty],
          [
            `Pulido · ${money(num(line.edgePrice))}/ml`,
            a.polishingUnitCost * a.qty,
          ],
          ["Recargo energético", a.energy],
          ...[
            ["Suplemento por medidas", a.size],
            ["Suplemento por metraje", a.surface],
            ["Suplemento por forma", a.shape],
            ...(a.blunt?.applied
              ? [
                  [
                    `Punta roma · ${a.blunt.count} por pieza × ${a.blunt.qty} ud. × ${money(a.blunt.unitPrice)}/punta`,
                    a.blunt.amount,
                  ],
                ]
              : []),
            ...a.surcharges
              .filter((r) => r.applied)
              .map((r) => [
                r.count > 1 ? `${r.label} × ${r.count}` : r.label,
                r.amount,
              ]),
            ...(a.machining?.items || [])
              .filter((item) => !item.missing && item.amount)
              .map((item) => [
                `${item.label} · ${item.count} por pieza × ${item.qty} ud. × ${money(item.unitPrice)}/ud.`,
                item.amount,
              ]),
          ].filter(([, amount]) => amount),
        ];
        const adjustment = round(
          a.materialCost -
            costs.reduce((sum, [, amount]) => sum + round(amount), 0),
        );
        const row = (label, unit, total, className = "") =>
          `<tr class="${className}"><th scope="row">${esc(label)}</th><td>${unit}</td><td>${total}</td></tr>`;
        const amountRow = (label, amount, className) =>
          row(
            label,
            money(round(amount / a.qty)),
            money(round(amount)),
            className,
          );
        const formatMeasure = (value, unit) =>
          value.toLocaleString("es-ES", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }) +
          " " +
          unit;
        const title = `${esc(glassName(line) || "Vidrio")} · ${measures(a.w, a.h)} · ${a.qty} ud.`;
        const glassSaleAmount = a.area * a.glassSaleRate * a.qty;
        const glassSaleSubtotal = round(a.sale - a.additionalAmount);
        const glassSaleLabel =
          p.priceMode === "fixed"
            ? "Cristal a tarifa de venta"
            : a.glassSaleRate === num(line.price)
              ? "Cristal a precio de venta"
              : "Cristal con recargo";
        const [crystal, ...otherCosts] = costs;
        const costRows =
          amountRow(...crystal) +
          amountRow(
            `${glassSaleLabel} · ${money(a.glassSaleRate)}/m²`,
            glassSaleAmount,
          ) +
          otherCosts
            .map(([label, amount]) => amountRow(label, amount))
            .join("");
        const showRoundingNote =
          Math.abs(round(a.glassSaleRate) - a.glassSaleRate) > 1e-8 ||
          [
            ...costs.map(([, amount]) => amount),
            a.materialCost,
            a.materialMargin,
            glassSaleAmount,
            glassSaleSubtotal,
          ].some(
            (amount) => round(round(amount / a.qty) * a.qty) !== round(amount),
          );
        const extraLabel = line.extraDescription
          ? `Concepto adicional · ${line.extraDescription}`
          : "Concepto adicional";
        const html = `<table class="quote-glass-cost"><caption>${title}</caption><thead><tr><th scope="col">Desglose</th><th scope="col">Por unidad</th><th scope="col">Partida · ${a.qty} ud.</th></tr></thead><tbody>${row("Superficie facturable", formatArea(a.area), formatArea(a.area * a.qty))}${a.real !== a.area ? row("Superficie real", formatArea(a.real), formatArea(a.real * a.qty)) : ""}${a.ml ? row("Longitud de pulido", formatMeasure(a.ml * a.edgeParts, "ml"), formatMeasure(a.ml * a.edgeParts * a.qty, "ml")) : ""}${a.weight ? row("Peso del vidrio", formatMeasure(a.weight / a.qty, "kg"), formatMeasure(a.weight, "kg")) : ""}${costRows}${adjustment ? row("Ajuste de redondeo", "—", money(adjustment)) : ""}${amountRow("Coste de materiales de la partida", a.materialCost, "quote-cost-subtotal")}${amountRow(marginLabel(marginPercent), a.materialMargin)}${amountRow("Vidrios a precio de venta sin IVA", glassSaleSubtotal, "quote-cost-subtotal")}${a.additionalAmount ? row(extraLabel, "—", money(a.additionalAmount)) : ""}</tbody></table>`;
        return { html, showRoundingNote };
      }
      function glassCostTables(breakdown, quote) {
        const p = pricing(quote);
        const tables = quote.lines.flatMap((line, i) =>
          isNonGlass(line) || breakdown.lines[i].mapfre
            ? []
            : [glassCostTable(line, breakdown.lines[i], p)],
        );
        const note = tables.some((table) => table.showRoundingNote)
          ? '<div class="quote-cost-rounding">Las tarifas y los importes por unidad se muestran redondeados. Los totales se calculan antes de ese redondeo.</div>'
          : "";
        return tables.map((table) => table.html).join("") + note;
      }
      function costSummary(breakdown, quote, projection) {
        const { materialCost, materialMargin, additionalAmount, mapfre } =
          breakdown;
        const adjustment = VSCalculations.round2(
          materialCost +
            materialMargin -
            breakdown.lines.reduce(
              (sum, line) => sum + line.materialCost + line.materialMargin,
              0,
            ),
        );
        const percent =
          materialCost > 0
            ? formatMargin((materialMargin / materialCost) * 100)
            : "";
        const margin =
          percent || materialMargin ? internalMoney(materialMargin) : "—";
        const profit = VSCalculations.quoteProfit(breakdown, quote, projection);
        const basis =
          profit.status === "ready"
            ? `<p class="quote-profit-basis">Base sin IVA (${money(breakdown.totals.base)}) − Coste materiales y vidrio (${money(materialCost)})</p>`
            : "";
        return `<section class="quote-internal-breakdown"><h4>Desglose interno (sin IVA)</h4><dl class="quote-summary-rows">
          ${Number.isFinite(adjustment) && adjustment ? summaryRow("Ajuste de redondeo del presupuesto", money(adjustment)) : ""}
          ${summaryRow("Coste materiales y vidrio", internalMoney(materialCost))}
          ${summaryRow("Margen sobre materiales" + (percent ? ` (${percent})` : ""), margin)}
          ${Number.isFinite(additionalAmount) && additionalAmount > 0 ? summaryRow("Mano de obra y conceptos adicionales", money(additionalAmount)) : ""}
          ${mapfre ? summaryRow(mapfre.incomplete ? "Baremo MAPFRE parcial sin IVA" : "Baremo MAPFRE sin IVA", internalMoney(mapfre.subtotal)) : ""}
        </dl></section><section class="quote-profit-summary" data-profit-tone="${profitTone(profit)}">${profitBadge(profit, true, false)}${basis}${profit.warning ? `<p class="quote-profit-warning">${esc(profit.warning)}</p>` : ""}</section>`;
      }
      function saleSummary(totals, vat) {
        return `<section class="quote-sale-summary"><h4>Totales de venta</h4><dl class="quote-summary-rows">
          ${summaryRow("Base imponible", internalMoney(totals.base))}
          ${summaryRow(`IVA (${esc(vat ?? 21)} %)`, internalMoney(totals.iva))}
          ${summaryRow("Total con IVA", Number.isFinite(totals.total) ? `<strong class="quote-grand-total">${money(totals.total)}</strong>` : "—")}
        </dl></section>`;
      }
      function quotePdfName(quote, internal = false) {
        const reference = String(quote.id || "borrador").replace(
          /[^a-zA-Z0-9_-]/g,
          "_",
        );
        return `Presupuesto-${reference}-${internal ? "interno" : "cliente"}.pdf`;
      }
      function mapfreDescription(item) {
        const { entry, quantity, unitPrice } = item;
        return (
          VSMapfreTariff.description(entry) +
          " · " +
          VSMapfreTariff.formatQuantity(quantity, entry.unit) +
          " × " +
          money(unitPrice) +
          "/" +
          entry.unit +
          (item.blunt?.entry && !item.blunt.missing
            ? `\n${item.blunt.entry.code} · Punta roma: ${item.blunt.count} por pieza × ${item.blunt.pieces} ud. × ${money(item.blunt.entry.price)}/punta = ${money(item.blunt.amount)} sin IVA`
            : "")
        );
      }
      function interventionText() {
        return "MAPFRE YYT · Intervención base · 1 ud.";
      }
      function renderQuoteDocument(host, quote, internal = false) {
        const c = config(),
          company = c.company || {},
          job = window.vidresGetJobs?.().find((j) => j.id === quote.job),
          client = clientData(quote),
          relatedJob = [quote.job, VSUtils.jobReference(job)]
            .filter(Boolean)
            .join(" · ");
        const breakdown = details(quote),
          t = breakdown.totals;
        const projection = VSCalculations.customerQuoteLines(quote, breakdown);
        const { parents, children, allocations, additions, adjustment, sale } =
          projection;
        const intervention = breakdown.mapfre?.interventionAmount;
        const lines = (text) => esc(text || "").replace(/\n/g, "<br>");
        const rows = internal
          ? quote.lines
              .map((line, i) => {
                if (children.has(i)) return "";
                const group = parents.get(i);
                if (group)
                  return internalAluminumRows(quote, breakdown, group, i);
                const a = breakdown.lines[i];
                if (a.mapfre)
                  return `<tr><td>${lines(mapfreDescription(a.mapfre))}${VSMapfreTariff.isGlassAreaEntry(a.mapfre.entry) ? internalMatricula(line) : ""}</td><td>—</td><td>—</td><td>${money(a.sale)}</td></tr>`;
                let label =
                  line.kind === "aluminum"
                    ? aluminumDescription(line)
                    : line.kind === "material"
                      ? materialInternal(line, a)
                      : isNonGlass(line)
                        ? esc(line.description)
                        : `${esc(glassName(line) || "Vidrio")} · ${measures(a.w, a.h)} · ${a.qty} ud.`;
                if (!isNonGlass(line))
                  label =
                    drawingHtml(line, true) + label + internalMatricula(line);
                if (line.kind === "concept" && line.laborInputMode === "hours")
                  label += `<br>${esc(line.laborHours)} h × ${money(Number(String(line.laborHourlyRate).replace(",", ".")))}/h`;
                if (allocations.has(i)) {
                  const assignments = [...allocations.get(i)]
                    .sort(([a], [b]) => a - b)
                    .map(([index, cents]) => {
                      const target = quote.lines[index];
                      const name =
                        target.kind === "aluminum"
                          ? target.description
                          : glassName(target);
                      return `Partida ${index + 1} · ${esc(name || "Vidrio")}: ${money(cents / 100)}`;
                    });
                  label += `<br>Reparto de mano de obra<br>${assignments.join("<br>")}`;
                }
                const materialCells =
                  line.kind === "concept"
                    ? "<td>—</td><td>—</td>"
                    : `<td>${internalMoney(a.materialCost)}</td><td>${internalMoney(a.materialMargin)}</td>`;
                return `<tr><td>${label}</td>${materialCells}<td>${money(a.sale)}</td></tr>`;
              })
              .join("")
          : "";
        const options = pdfOptions(quote),
          hasGlass = quote.lines.some(
            (line, i) => !isNonGlass(line) && !breakdown.lines[i].mapfre,
          ),
          number = (n, digits = 2) =>
            Number(n).toLocaleString("es-ES", {
              maximumFractionDigits: digits,
              minimumFractionDigits: digits,
            }),
          dateLabel = (date) =>
            /^\d{4}-\d{2}-\d{2}$/.test(date || "")
              ? date.split("-").reverse().join("/")
              : date || "",
          columns = [
            ["dimensions", "Medidas mm · alto × ancho"],
            ["quantity", "Und."],
            ["area", "m² facturables"],
            ["unitPrice", "Precio €/m²"],
          ].filter(([key]) => hasGlass && options[key]),
          emptyCells = columns.map(() => "<td></td>").join(""),
          customerRows =
            quote.lines
              .map((line, i) => {
                if (children.has(i) || allocations.has(i)) return "";
                const group = parents.get(i);
                if (group) {
                  const label = aluminumDescription(
                    line,
                    integratedGlass(quote, breakdown, group, options),
                    options.dimensions,
                  );
                  return (
                    `<tr><td>${label}</td>${emptyCells}<td>${money(sale(i))}</td></tr>` +
                    group.glass
                      .filter((index) => quote.lines[index].vectorSpec)
                      .map(
                        (index) =>
                          `<tr class="quote-doc-linked-glass"><td>${drawingHtml(quote.lines[index], options.dimensions)}${esc(glassName(quote.lines[index]) || "Vidrio vinculado")}</td>${emptyCells}<td></td></tr>`,
                      )
                      .join("")
                  );
                }
                const a = breakdown.lines[i];
                if (a.includedInGlass) return "";
                if (a.mapfre)
                  return `<tr><td>${lines(mapfreDescription(a.mapfre))}</td>${emptyCells}<td>${money(a.sale)}</td></tr>`;
                if (isNonGlass(line))
                  return `<tr><td>${line.kind === "aluminum" ? aluminumDescription(line, [], options.dimensions) : esc(nonGlassDescription(line))}</td>${emptyCells}<td>${money(sale(i))}</td></tr>`;
                const values = {
                  dimensions: `${number(a.h * 10, 1)} × ${number(a.w * 10, 1)}`,
                  quantity: a.qty,
                  area: number(a.area * a.qty, 4),
                  unitPrice: additions.get(i)
                    ? "Incluido"
                    : money(a.glassSale / (a.area * a.qty)),
                };
                const extra = VSCalculations.customerExtra(line, a);
                const work = VSCalculations.glassWorkSummary(line, a);
                const workHtml = work.length
                  ? `<div class="quote-doc-work">Incluye: ${esc(work.join(", "))}</div>`
                  : "";
                return `<tr><td>${drawingHtml(line, options.dimensions)}${esc(glassName(line) || "Vidrio")}${workHtml}</td>${columns.map(([key]) => `<td>${esc(values[key])}</td>`).join("")}<td>${money(sale(i))}</td></tr>${extra ? `<tr class="quote-doc-extra"><td>${esc(extra.description)}</td>${emptyCells}<td>${extra.amount == null ? "" : money(extra.amount)}</td></tr>` : ""}${a.energySale ? `<tr class="quote-doc-energy"><td>Recargo energético</td>${emptyCells}<td>${money(a.energySale)}</td></tr>` : ""}`;
              })
              .join("") +
            (adjustment
              ? `<tr><td>Ajuste de redondeo del presupuesto</td>${emptyCells}<td>${money(adjustment / 100)}</td></tr>`
              : ""),
          companyName = company.name || "Vidres Sosa",
          logo = VSUtils.isCompanyLogo(company.logo)
            ? `<img class="quote-doc-logo" src="${esc(company.logo)}" alt="${esc(companyName)}">`
            : `<img class="quote-doc-logo" data-vector-logo="true" src="icons/vidres-sosa-horizontal.svg" alt="Vidres Sosa · Cristalleria i alumini">`,
          showValidity = internal || options.validity;
        host.innerHTML = `<header class="quote-doc-header"><div>${logo}<div class="quote-doc-company"><strong>${esc(companyName)}</strong>${company.taxId ? `<br>CIF/NIF: ${esc(company.taxId)}` : ""}${[
          company.address,
          company.phone,
          company.email,
        ]
          .filter(Boolean)
          .map((v) => `<br>${lines(v)}`)
          .join(
            "",
          )}</div></div><div><h1>PRESUPUESTO</h1><p class="quote-doc-reference">Nº ${esc(quote.id || "Borrador sin referencia")}</p>${internal ? '<p class="quote-doc-internal">Presupuesto interno · No entregar al cliente</p>' : ""}<section class="quote-doc-client"><h2>CLIENTE</h2><strong>${esc(quote.client || "Sin cliente")}</strong>${client.taxId ? `<br>CIF/NIF: ${esc(client.taxId)}` : ""}${[
          client.address || job?.direccion,
          client.phone,
          client.email,
        ]
          .filter(Boolean)
          .map((v) => `<br>${lines(v)}`)
          .join(
            "",
          )}</section></div></header><div class="quote-doc-dates"><p><strong>Fecha oferta:</strong> ${esc(dateLabel(quote.date))}</p>${showValidity ? `<p><strong>Fecha validez:</strong> ${esc(dateLabel(addDays(quote.date, Number(company.validity) || 30)))}</p>` : ""}${quote.job ? `<p><strong>Parte relacionado:</strong> ${esc(relatedJob)}</p>` : ""}</div>${internal ? glassCostTables(breakdown, quote) : ""}<table class="quote-doc-items"><thead><tr><th>Concepto</th>${internal ? "<th>Coste</th><th>Margen añadido</th>" : columns.map(([, label]) => `<th>${label}</th>`).join("")}<th>Importe sin IVA</th></tr></thead><tbody>${internal ? rows : customerRows}${intervention ? `<tr><td>${interventionText()}</td>${internal ? "<td>—</td><td>—</td>" : emptyCells}<td>${money(intervention)}</td></tr>` : ""}</tbody></table>${(internal || options.observations) && quote.observations ? `<section class="quote-doc-notes"><h2>OBSERVACIONES</h2><p>${lines(quote.observations)}</p></section>` : ""}${(internal || options.conditions) && company.conditions ? `<section class="quote-doc-notes"><h2>CONDICIONES</h2><p>${lines(company.conditions)}</p></section>` : ""}${internal && pricing(quote).priceMode === "fixed" ? `<p>Tarifa de venta del vidrio: ${money(num(pricing(quote).fixedPrice))}/m²</p>` : ""}${internal ? `${costSummary(breakdown, quote, projection)}${hasGlass && pricing(quote).priceMode !== "fixed" ? `<p>Margen del vidrio sobre ${pricing(quote).marginScope === "glass" ? "coste del cristal, del canto pulido y de los recargos" : pricing(quote).marginMode === "sale" ? "venta sin IVA" : "coste"} (${esc(pricing(quote).margin || 0)} %)</p>` : ""}` : ""}<footer class="quote-doc-footer"><div class="quote-doc-summary">${hasGlass && (internal || options.quantity) ? `<span>Total unidades: ${breakdown.lines.reduce((n, a, i) => n + (isNonGlass(quote.lines[i]) || a.mapfre ? 0 : a.qty), 0)}</span>` : ""}${
          hasGlass && (internal || options.area)
            ? `<span>Total m²: ${number(
                breakdown.lines.reduce(
                  (n, a, i) =>
                    n +
                    (isNonGlass(quote.lines[i]) || a.mapfre
                      ? 0
                      : a.area * a.qty),
                  0,
                ),
                4,
              )}</span>`
            : ""
        }</div><table class="quote-doc-totals"><thead><tr><th>Base imponible</th><th>IVA ${esc(pricing(quote).vat ?? 21)} %</th><th>TOTAL PRESUPUESTO</th></tr></thead><tbody><tr><td>${money(t.base)}</td><td>${money(t.iva)}</td><td><strong>${money(t.total)}</strong></td></tr></tbody></table>${showValidity ? `<p>Validez: ${esc(company.validity || 30)} días desde la fecha del presupuesto.</p>` : ""}</footer>`;
      }
      function messageQuote(q) {
        const breakdown = details(q);
        const { parents, children, allocations, adjustment, sale } =
          VSCalculations.customerQuoteLines(q, breakdown);
        const c = config(),
          company = c.company || {},
          totals = breakdown.totals,
          detail = [
            ...q.lines.map((line, i) => {
              if (children.has(i) || allocations.has(i)) return "";
              const group = parents.get(i);
              if (group) {
                const glass = integratedGlass(q, breakdown, group).join("\n  ");
                return `• ${line.description}: ${money(sale(i))}\n  ${glass}`;
              }
              const result = breakdown.lines[i];
              if (result.includedInGlass) return "";
              if (result.mapfre)
                return `• ${mapfreDescription(result.mapfre)}: ${money(result.sale)}`;
              if (isNonGlass(line))
                return `• ${nonGlassDescription(line)}: ${money(sale(i))}`;
              const extra = VSCalculations.customerExtra(line, result);
              const work = VSCalculations.glassWorkSummary(line, result);
              return `• ${glassName(line) || "Vidrio"} ${measures(result.w, result.h)} (${result.qty} ud.): ${money(sale(i))}${work.length ? `\n  Incluye: ${work.join(", ")}` : ""}${extra ? `\n• ${extra.description}${extra.amount == null ? "" : `: ${money(extra.amount)}`}` : ""}${result.energySale ? `\n• Recargo energético: ${money(result.energySale)}` : ""}`;
            }),
            adjustment
              ? `• Ajuste de redondeo del presupuesto: ${money(adjustment / 100)}`
              : "",
            breakdown.mapfre?.interventionAmount
              ? `• ${interventionText()}: ${money(breakdown.mapfre.interventionAmount)}`
              : "",
          ]
            .filter(Boolean)
            .join("\n"),
          template =
            c.whatsappTemplate ||
            "Hola{cliente}, te paso el precio:\n\n{detalle}\n\nBase: {base}\nIVA: {iva}\nTotal: {total}\n\n{empresa}. Presupuesto válido {validez} días.",
          values = {
            cliente:
              q.client && q.client !== "Sin cliente" ? " " + q.client : "",
            detalle: detail,
            base: money(totals.base),
            iva: money(totals.iva),
            total: money(totals.total),
            empresa: company.name || "Vidres Sosa",
            validez: company.validity || 30,
          };
        return template.replace(
          /\{(cliente|detalle|base|iva|total|empresa|validez)\}/g,
          (_, key) => values[key],
        );
      }
      return {
        drawingHtml,
        glassCostTables,
        costSummary,
        saleSummary,
        quotePdfName,
        renderQuoteDocument,
        messageQuote,
      };
    },
  };
})();
