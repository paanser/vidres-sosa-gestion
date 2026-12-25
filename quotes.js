"use strict";
(() => {
  const { esc, num, money } = VSUtils,
    Q = "vs-quote-prototype-v1",
    T = "vs-tariffs-prototype-v1",
    C = "vs-config-v1";
  let draft = null,
    editorOpen = false,
    editorMode = "full",
    returnToJob = null,
    uploadingDrawing = false;
  const glassMode = () => editorMode === "glass",
    aluminumEditorActive = () => editorMode === "aluminum";
  let compactLine,
    compactPanels = {},
    compactOptions = new WeakSet(),
    editorSnapshot;
  const quotes = () => VSStorage.read(Q, []),
    tariffs = (provider) =>
      window.vidresTariffs.catalog(
        VSStorage.read(T, []),
        provider ? { provider } : {},
      ),
    config = () => VSStorage.read(C, {});
  const mapfre = window.VSMapfreTariff;
  const mapfrePlaceholder = "mapfre-2026-";
  const lineProviders = new WeakMap(),
    lineAgcModes = new WeakMap(),
    editedDoubleBases = new WeakSet(),
    updatingBluntControls = new WeakSet();
  let quickEmptyProvider = "reuglass",
    quickEmptyAgcMode = "mf";
  function providerMeta(id) {
    return (
      window.vidresTariffs.providers.find((p) => p.id === id) ||
      window.vidresTariffs.providers[0]
    );
  }
  function lineProvider(line) {
    if (!line) return "reuglass";
    if (mapfre.isLine(line)) return "mapfre";
    if (lineProviders.has(line)) return lineProviders.get(line);
    if (line.bluntBaseProvider) return line.bluntBaseProvider;
    const ref = line.tariff || line.faceOne || line.faceTwo;
    if (ref) {
      const p = window.vidresTariffs.providerOf(ref);
      if (p === "controlglass" || p === "agc" || p === "reuglass") return p;
      if (VSStorage.read(T, []).some((item) => item.id === ref))
        return "custom";
    }
    if (line.glass) {
      const p = window.vidresTariffs.providerOf(line.glass);
      if (p !== "custom") return p;
    }
    return "reuglass";
  }
  function providerOptionsHtml(current, linked = false) {
    const hasCustom = VSStorage.read(T, []).length > 0 || current === "custom";
    return window.vidresTariffs.providers
      .filter((p) => p.id !== "custom" || hasCustom)
      .map(
        (p) =>
          `<option value="${esc(p.id)}" ${current === p.id ? "selected" : ""} ${linked && p.id === "mapfre" ? "disabled" : ""}>${esc(p.label)}</option>`,
      )
      .join("");
  }
  const pricing = (q) =>
    q?.pricing || { vat: 21, energyMode: "kg", energy: "" };
  const { isNonGlass, aluminumGroups, aluminumMapfreWarning } = VSCalculations;
  const nonGlassTitles = {
    aluminum: "Aluminio",
    concept: "Concepto libre / Mano de obra",
    material: "Materiales, piezas o accesorios",
  };
  const details = (q) => VSCalculations.quoteDetails(q);
  const sum = (q) => details(q).totals;
  function savedDetails(q) {
    if (
      !Array.isArray(q.lines) ||
      q.lines.some(
        (line) =>
          !line ||
          typeof line !== "object" ||
          Array.isArray(line) ||
          (line.sides != null && !Array.isArray(line.sides)),
      )
    )
      return null;
    return details(q);
  }
  function profitInfo(q, breakdown = savedDetails(q)) {
    return {
      ...VSCalculations.quoteProfit(breakdown, q),
      totals: breakdown?.totals,
    };
  }
  window.vidresQuoteProfitInfo = profitInfo;
  const statuses = ["Borrador", "Enviado", "Aceptado", "Rechazado"];
  const pdfFields = [
    ["dimensions", "Medidas y cotas de los croquis"],
    ["quantity", "Unidades"],
    ["area", "m² y superficie total"],
    ["unitPrice", "Precio por m²"],
    ["observations", "Observaciones"],
    ["conditions", "Condiciones"],
    ["validity", "Fecha de validez"],
  ];
  const pdfOptions = (q) => ({
    dimensions: true,
    quantity: true,
    area: true,
    unitPrice: false,
    observations: true,
    conditions: true,
    validity: true,
    ...q.pdfOptions,
  });
  const normalizeClient = (value) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLocaleLowerCase("es");
  const clientNameKey = (value) =>
    String(value || "")
      .trim()
      .toLocaleLowerCase("es");
  function clientOptions() {
    const cards = VSStorage.read("vidres-clientes-v1", []);
    const options = [...cards];
    for (const job of window.vidresGetJobs?.() || []) {
      if (
        !options.some(
          (c) => clientNameKey(c.nombre) === clientNameKey(job.cliente),
        )
      )
        options.push({
          nombre: job.cliente,
          telefono: job.telefono || "",
          direccion: job.direccion || "",
        });
    }
    for (const quote of quotes()) {
      if (
        !quote.client ||
        quote.client === "Sin cliente" ||
        options.some((c) =>
          quote.clientId
            ? c.id === quote.clientId
            : clientNameKey(c.nombre) === clientNameKey(quote.client),
        )
      )
        continue;
      const data = quote.clientData || {};
      options.push({
        ...(quote.clientId ? { id: quote.clientId } : {}),
        nombre: quote.client,
        telefono: data.phone || "",
        direccion: data.address || "",
        nif: data.taxId || "",
        email: data.email || "",
      });
    }
    return options;
  }
  const clientCard = (q) =>
    q.clientSource === "quote" || q.clientSource === "quick"
      ? undefined
      : clientOptions().find((c) =>
          q.clientId
            ? c.id === q.clientId
            : String(c.nombre).trim().toLocaleLowerCase("es") ===
              q.client.trim().toLocaleLowerCase("es"),
        );
  function clientPicker() {
    return `<label>Relacionar con un cliente existente (opcional)<select id="quote-existing-client" data-search-select="Nombre, teléfono o dirección"><option value="">Crear cliente nuevo</option>${clientOptions()
      .map(
        (c, i) =>
          `<option value="${i}" data-search-text="${esc([c.telefono, c.direccion].join(" "))}" ${(draft.clientId ? draft.clientId === c.id : draft.clientSource !== "quote" && draft.clientSource !== "quick" && !c.id && draft.client === c.nombre) ? "selected" : ""}>${esc(c.nombre)} · ${esc(c.telefono || c.direccion || "Sin datos de contacto")}</option>`,
      )
      .join(
        "",
      )}</select></label><p class="muted">Puedes crear un cliente nuevo aunque coincida el nombre. Añade otro apellido o mote para distinguirlo.</p>`;
  }
  function chooseClient(c) {
    if (c) {
      draft.client = c.nombre;
      draft.clientId = c.id || "";
      delete draft.clientSource;
    } else {
      delete draft.clientId;
      draft.clientSource = "quote";
      draft.clientData = {};
    }
    applyClientProfile();
    sync();
  }
  function showClientMatches() {
    const host = document.querySelector("#quote-client-matches");
    if (!host) return;
    const query = normalizeClient(draft.client);
    host.innerHTML = query
      ? clientOptions()
          .map((c, i) => ({ c, i }))
          .filter(({ c }) =>
            query
              .split(/\s+/)
              .every((word) =>
                normalizeClient(
                  [c.nombre, c.telefono, c.direccion].join(" "),
                ).includes(word),
              ),
          )
          .slice(0, 12)
          .map(
            ({ c, i }) =>
              `<button type="button" data-quote-client-option="${i}">Usar ${esc(c.nombre)}${c.telefono || c.direccion ? ` · ${esc(c.telefono || c.direccion)}` : ""}</button>`,
          )
          .join("") +
        `<button type="button" data-quote-client-new>Crear cliente nuevo: ${esc(draft.client)}</button>`
      : "";
  }
  function clientData(q) {
    const c = clientCard(q);
    return q.clientSource === "quote" || q.clientSource === "quick" || !c
      ? q.clientData || {}
      : {
          taxId: c.nif || c.cif || "",
          phone: c.telefono || "",
          address: c.direccion || "",
          email: c.email || "",
        };
  }
  function applyClientProfile() {
    const profile = clientCard(draft)?.priceProfile;
    if (profile?.mode === "fixed") {
      draft.pricing.priceMode = "fixed";
      draft.pricing.fixedPrice = profile.value;
      draft.pricing.margin = "";
    } else if (profile?.mode === "markup") {
      draft.pricing.priceMode = "markup";
      draft.pricing.fixedPrice = "";
      draft.pricing.margin = profile.value;
    } else {
      draft.pricing.priceMode = "markup";
      draft.pricing.fixedPrice = "";
      if (!glassMode()) draft.pricing.margin = "";
    }
    draft.pricing.marginMode = "cost";
    draft.pricing.marginScope = "glass";
  }
  function customerFields() {
    const data = clientData(draft),
      fromCard =
        draft.clientSource !== "quote" &&
        draft.clientSource !== "quick" &&
        clientCard(draft),
      noCard = draft.clientSource === "quick";
    return `<details class="quote-customer"><summary>Datos del cliente${fromCard ? " · de su ficha" : " · de este presupuesto"}</summary><p class="muted">${fromCard ? "Estos datos se obtienen de la ficha del cliente. Puedes modificarlos en Clientes." : noCard ? "Solo para este presupuesto · no crea ficha en Clientes." : "Al guardar el presupuesto se creará una ficha de cliente con estos datos."}</p><div class="quote-fields">${[
      ["taxId", "CIF/NIF", 100],
      ["phone", "Teléfono", 100],
      ["address", "Dirección", 500],
      ["email", "Correo", 200],
    ]
      .map(
        ([key, label, max]) =>
          `<label>${label}<input data-quote-client="${key}" maxlength="${max}" value="${esc(data[key] || "")}" ${fromCard ? "readonly" : ""}></label>`,
      )
      .join("")}</div></details>`;
  }
  function quickClientOptionsHtml() {
    const fromCard =
      draft.clientSource !== "quote" &&
      draft.clientSource !== "quick" &&
      clientCard(draft);
    if (fromCard) return "";
    const saveCard = draft.clientSource === "quote";
    return `<div class="quote-quick-client-options"><p class="quote-quick-client-note">Solo para este presupuesto · no crea ficha en Clientes</p><label class="quote-save-client-check"><input type="checkbox" id="quick-save-client" ${saveCard ? "checked" : ""}><span>Añadir también a mi lista de Clientes</span></label>${draft.id && draft.clientSource === "quick" ? '<button type="button" id="quote-promote-client">Crear ficha de cliente</button>' : ""}</div>`;
  }
  function promoteClientBanner() {
    if (
      clientCard(draft) ||
      (draft.clientSource !== "quick" &&
        !(draft.id && draft.client === "Sin cliente"))
    )
      return "";
    return `<div class="quote-promote-client-bar"><p>Solo para este presupuesto · sin ficha en Clientes.</p><button type="button" id="quote-promote-client">Crear ficha de cliente</button></div>`;
  }
  function documentFields() {
    const options = pdfOptions(draft);
    return `<details class="quote-document-options"><summary>Datos visibles en el PDF para cliente</summary><div class="quote-document-body"><p>Las fotos, los textos manuales y la superficie se muestran por separado. Ocultarlos no cambia el cálculo ni el total. El precio por m² incluye los conceptos integrados en el vidrio.</p><div class="quote-document-checks">${pdfFields.map(([key, label]) => `<label><input type="checkbox" data-pdf-option="${key}" ${options[key] ? "checked" : ""}>${label}</label>`).join("")}</div><label>Observaciones del presupuesto<textarea id="quote-observations" maxlength="3000" rows="3">${esc(draft.observations || "")}</textarea></label></div></details>`;
  }
  function readDocumentFields() {
    draft.pdfOptions = pdfOptions(draft);
    document.querySelectorAll("[data-pdf-option]").forEach((el) => {
      draft.pdfOptions[el.dataset.pdfOption] = el.checked;
    });
    if (
      draft.clientSource === "quote" ||
      draft.clientSource === "quick" ||
      !clientCard(draft)
    ) {
      draft.clientData = {};
      document
        .querySelectorAll("[data-quote-client]:not([readonly])")
        .forEach((el) => {
          draft.clientData[el.dataset.quoteClient] = el.value.trim();
        });
    }
    const observations = document.querySelector("#quote-observations");
    if (observations) draft.observations = observations.value.trim();
  }
  const localToday = () => new Date().toLocaleDateString("en-CA");
  function addDays(date, days) {
    const value = new Date(date + "T12:00:00");
    value.setDate(value.getDate() + days);
    return value.toLocaleDateString("en-CA");
  }
  const unit = () => VSMeasureInput.unit(),
    display = (v) => VSMeasureInput.display(v);
  const measures = (w, h) =>
    `${VSUtils.formatMeters(w)} × ${VSUtils.formatMeters(h)} m`;
  // Los nombres del catálogo incluyen la tarifa para distinguir precios internos.
  // Los documentos y mensajes al cliente muestran únicamente el vidrio.
  const glassName = (l) => {
    const name =
      l.glass || tariffs().find((t) => t.id === l.tariff)?.name || "";
    return name
      .replace(/^tarifa\s+[^·]+\s*·\s*/i, "")
      .replace(
        /\s*·\s*(MF|Sustituciones|Templado|Precio neto|HE Cortada)\s*$/i,
        "",
      )
      .trim();
  };
  function tariffSelect(provider, quick = false, linked = false) {
    return `<label class="quote-key-field">Tarifa / aseguradora<select ${quick ? 'id="quick-provider"' : 'data-field="tariffProvider"'}>${providerOptionsHtml(provider, linked)}</select></label>`;
  }
  function mapfreBluntFields(line, entry) {
    if (!mapfre.supportsBlunt(entry)) return "";
    const enabled = line.bluntPricingVersion === 1;
    const finish = line.mapfreBluntFinish;
    const choices = mapfre.bluntOptions(
      finish,
      Number(String(line.mapfreBluntThickness ?? "").replace(",", ".")),
    );
    return `<div class="quote-blunt"><label><input type="checkbox" data-mapfre-blunt="enabled" ${enabled ? "checked" : ""}>Punta roma · MAPFRE</label>
      ${
        enabled
          ? `<div class="quote-fields">${bluntCountInput(line)}
        <label>Acabado<select data-mapfre-blunt="finish"><option value="">Elige el acabado</option><option value="polished" ${finish === "polished" ? "selected" : ""}>Pulida</option><option value="beveled" ${finish === "beveled" ? "selected" : ""}>Biselada</option></select></label>
        <label>Espesor del vidrio (mm)<input type="number" min="0.001" max="1000" step="any" inputmode="decimal" data-mapfre-blunt="thickness" value="${esc(line.mapfreBluntThickness ?? "")}"></label>
        ${choices.length > 1 ? `<label>Código MAPFRE aplicable<select data-mapfre-blunt="code"><option value="">Confirma el tramo de espesor</option>${choices.map((item) => `<option value="${item.code}" ${line.mapfreBluntCode === item.code ? "selected" : ""}>${esc(item.code + " · " + item.name)} · ${money(item.price)}/ud.</option>`).join("")}</select></label>` : ""}
      </div>`
          : ""
      }
    </div>`;
  }
  function mapfreFields(line, quick = false) {
    const { entry } = mapfre.lineDetails(line);
    const unitLabel = entry?.unit;
    const groups = Object.entries(mapfre.families).filter(
      ([family]) => family !== "YY",
    );
    const options = groups
      .map(
        ([family, name]) =>
          `<optgroup label="${esc(family + " · " + name)}">${mapfre.catalog
            .filter((item) => item.family === family)
            .map(
              (item) =>
                `<option value="${item.id}" data-search-text="${esc(family + " · " + name)}" ${item === entry ? "selected" : ""}>${esc(item.code + " · " + item.name)} · ${item.price === null ? "Según TSR / consultar" : money(item.price) + "/" + item.unit}</option>`,
            )
            .join("")}</optgroup>`,
      )
      .join("");
    const measurement = (key, label) =>
      `<label>${label} (${unit()})<input data-mapfre-field="${key}" data-measure type="text" inputmode="decimal" value="${esc(display(line[key]))}"></label>`;
    return `<div class="quote-fields mapfre-fields">${tariffSelect("mapfre", quick)}
      <label>Familia y código MAPFRE<select data-mapfre-field="code" data-search-select="Código, familia o trabajo"><option value="">Selecciona un código</option>${options}</select></label>
      ${unitLabel === "m²" ? measurement("w", "Ancho real") + measurement("h", "Alto real") : unitLabel === "m" ? measurement("w", "Longitud real") : ""}
      ${entry ? `<label>${unitLabel === "h" ? "Horas" : "Cantidad de piezas"}<input data-mapfre-field="qty" type="number" min="${unitLabel === "h" ? 0.001 : 1}" step="${unitLabel === "h" ? "any" : 1}" max="100000" value="${esc(line.qty ?? 1)}"></label>` : ""}
      ${entry?.price === null ? `<label>Importe autorizado (€/${unitLabel})<input data-mapfre-field="price" data-price-input type="text" inputmode="decimal" value="${esc(line.mapfrePrice ?? "")}"></label><label><input type="checkbox" data-mapfre-field="tsr" ${line.mapfreTsr === true ? "checked" : ""}> Autorizado por el TSR</label>` : ""}
      ${mapfreBluntFields(line, entry)}
    </div>`;
  }
  function readMapfreFields(root, line) {
    const field = (key) => root.querySelector(`[data-mapfre-field="${key}"]`);
    const tariff = field("code").value || mapfrePlaceholder;
    for (const key of ["w", "h"]) {
      const input = field(key);
      if (input) line[key] = VSMeasureInput.read(input).cm ?? "";
    }
    if (field("qty")) line.qty = field("qty").value;
    if (line.tariff !== tariff) {
      delete line.mapfrePrice;
      delete line.mapfreTsr;
      line.tariff = tariff;
    } else if (field("price")) {
      line.mapfrePrice = field("price").value.trim().replace(",", ".");
      line.mapfreTsr = field("tsr").checked;
    }
    const bluntField = (key) =>
      root.querySelector(`[data-mapfre-blunt="${key}"]`);
    if (
      !bluntField("enabled")?.checked ||
      !mapfre.supportsBlunt(mapfre.lineDetails(line).entry)
    ) {
      if (line.bluntPricingVersion === 1) clearBlunt(line);
      return;
    }
    line.bluntPricingVersion = 1;
    const count = root.querySelector("[data-blunt-count]");
    if (count) line.bluntCount = count.value;
    const finish = bluntField("finish")?.value;
    const thickness = bluntField("thickness")?.value;
    if (finish !== undefined && thickness !== undefined) {
      if (
        line.mapfreBluntFinish !== finish ||
        line.mapfreBluntThickness !== thickness
      )
        delete line.mapfreBluntCode;
      else if (bluntField("code"))
        line.mapfreBluntCode = bluntField("code").value;
      line.mapfreBluntFinish = finish;
      line.mapfreBluntThickness = thickness;
    }
  }
  function switchMapfre(line, provider) {
    if (provider === "mapfre" || mapfre.isLine(line)) {
      if (line.bluntPricingVersion === 1) {
        clearBlunt(line);
        if (Number(line.shape) === 2) delete line.shape;
        delete line.surcharge_blunt;
      }
      line.tariff = provider === "mapfre" ? mapfrePlaceholder : "";
      line.glass = "";
      line.price = "";
      line.doubleGlazing = false;
      delete line.mapfrePrice;
      delete line.mapfreTsr;
      if (provider !== "mapfre" && !Number.isInteger(Number(line.qty)))
        line.qty = 1;
    }
  }
  function readMapfreIntervention() {
    const field = document.querySelector("#quote-mapfre-intervention");
    if (field) draft.mapfreIntervention = field.checked;
  }
  function mapfreLineResult(result) {
    const { entry, amount, unitPrice, quantity, missing, blunt, baseAmount } =
      result;
    if (!entry || missing)
      return `<p>${entry?.price === null ? "Según TSR / consultar. " : ""}${esc(missing)}</p>`;
    return `<p>${esc(mapfre.formatQuantity(quantity, entry.unit))} × ${money(unitPrice)}/${entry.unit} · <strong>${money(baseAmount ?? amount)} sin IVA</strong></p>${blunt ? `<p>${esc(blunt.entry.code)} · Punta roma: ${blunt.count} por pieza × ${blunt.pieces} ud. × ${money(blunt.entry.price)}/punta = <strong>${money(blunt.amount)} sin IVA</strong></p><p>Total partida: ${money(amount)} sin IVA</p>` : ""}`;
  }
  function glassOptionsHtml(line, provider) {
    if (provider === "agc") {
      const agcInfo = window.vidresTariffs.agcModeOf(line.tariff);
      return window.vidresTariffs
        .agcGroups()
        .map(
          (g) =>
            `<option value="${esc(g.groupId)}" ${agcInfo?.groupId === g.groupId ? "selected" : ""}>${esc(g.name)} · MF ${money(g.prices.mf)}/m²</option>`,
        )
        .join("");
    }
    return regularTariffs(provider)
      .map(
        (tariff) =>
          `<option value="${esc(tariff.id)}" ${line.tariff === tariff.id ? "selected" : ""}>${esc(tariff.name)} · ${money(tariff.price)}/m²</option>`,
      )
      .join("");
  }
  function agcModeSelectHtml(line, provider, isQuick = false) {
    if (provider !== "agc") return "";
    const agcInfo = window.vidresTariffs.agcModeOf(line.tariff);
    const group = agcInfo
      ? window.vidresTariffs
          .agcGroups()
          .find((g) => g.groupId === agcInfo.groupId)
      : null;
    let currentMode =
      agcInfo?.mode ||
      lineAgcModes.get(line) ||
      (isQuick ? quickEmptyAgcMode : "mf");
    if (group && group.prices[currentMode] === null) currentMode = "mf";
    const modes = [
      ["mf", "MF"],
      ["he", "HE Cortada"],
      ["neto", "Precio neto"],
    ];
    return `<label class="quote-key-field">Tipo de precio AGC<select ${isQuick ? 'id="quick-agc-mode"' : 'data-field="agcMode"'} ${line.doubleGlazing ? "disabled" : ""}>${modes
      .map(([mode, label]) => {
        const price = group ? group.prices[mode] : undefined;
        const unavailable = group && price === null;
        const text = unavailable
          ? `${label} · No disponible`
          : group
            ? `${label} · ${money(price)}/m²`
            : label;
        return `<option value="${mode}" ${currentMode === mode ? "selected" : ""} ${unavailable ? "disabled" : ""}>${esc(text)}</option>`;
      })
      .join("")}</select></label>`;
  }
  const regularTariffs = (provider = "reuglass") =>
    (provider === "reuglass"
      ? [...tariffs("reuglass"), ...tariffs("custom")]
      : tariffs(provider)
    ).filter((t) => !window.vidresTariffs.isSubstitution(t));
  const substitutions = (provider = "reuglass") =>
    tariffs(provider).filter(window.vidresTariffs.isSubstitution);
  function faceOptions(line, field, provider) {
    const providers = line.mixedFaceTariffs
      ? [
          provider,
          ...vidresTariffs.bluntProviders.filter((id) => id !== provider),
        ]
      : [provider];
    const currentProvider = vidresTariffs.providerOf(line[field]);
    if (line[field] && !providers.includes(currentProvider))
      providers.push(currentProvider);
    return providers.flatMap((id) =>
      substitutions(id).filter(
        (item) =>
          line.mixedFaceTariffs || id === provider || item.id === line[field],
      ),
    );
  }
  function bluntSources(line, provider = lineProvider(line)) {
    const catalog = vidresTariffs;
    const source = (ref) => {
      if (!ref) return catalog.bluntTariffId(provider);
      const kind = VSStorage.read(T, []).some((item) => item.id === ref)
        ? "custom"
        : catalog.providerOf(ref);
      return catalog.bluntTariffId(kind, ref);
    };
    return line.doubleGlazing
      ? [...new Set([source(line.faceOne), source(line.faceTwo)])]
      : [source(line.tariff)];
  }
  function clearBlunt(line) {
    for (const key of [
      "bluntPricingVersion",
      "bluntCount",
      "bluntUnitPrice",
      "bluntTariffId",
      "bluntBaseProvider",
      "mapfreBluntFinish",
      "mapfreBluntThickness",
      "mapfreBluntCode",
    ])
      delete line[key];
  }
  function setBluntSource(line, id) {
    line.bluntTariffId = id;
    line.bluntUnitPrice = id
      ? vidresTariffs.bluntPrice(id, config(), VSStorage.read(T, []))
      : null;
  }
  function refreshBluntSource(line, provider, previousSources) {
    if (line.bluntPricingVersion !== 1 || !VSCalculations.bluntSelected(line))
      return;
    const sources = bluntSources(line, provider);
    line.bluntBaseProvider = provider || lineProvider(line);
    const changed =
      previousSources && sources.join("|") !== previousSources.join("|");
    if (changed || !sources.includes(line.bluntTariffId))
      setBluntSource(line, sources.length === 1 ? sources[0] : "");
  }
  function readBluntFields(root, line, provider, wasSelected, previousSources) {
    if (!VSCalculations.bluntSelected(line)) {
      if (line.bluntPricingVersion === 1) clearBlunt(line);
      return;
    }
    if (!wasSelected) line.bluntPricingVersion = 1;
    if (line.bluntPricingVersion !== 1) return;
    const count = root.querySelector("[data-blunt-count]");
    const price = root.querySelector("[data-blunt-price]");
    if (count) line.bluntCount = count.value;
    if (price) line.bluntUnitPrice = VSCalculations.bluntUnitPrice(price.value);
    refreshBluntSource(line, provider, previousSources);
  }
  function bluntCountInput(line) {
    return `<label>N.º de puntas romas (por pieza)<input type="number" inputmode="numeric" min="1" max="100" step="1" data-blunt-count value="${esc(line.bluntCount ?? "")}"></label>`;
  }
  function bluntFields(line, provider) {
    if (!VSCalculations.bluntSelected(line)) return "";
    if (line.bluntPricingVersion !== 1)
      return '<div class="quote-blunt"><button type="button" data-blunt-convert>Usar precio por punta roma</button></div>';
    const sources = bluntSources(line, provider);
    const label = (id) =>
      id === "manual"
        ? "Precio manual"
        : id.startsWith("custom:")
          ? VSStorage.read(T, []).find((item) => item.id === id.slice(7))
              ?.name || "Tarifa propia"
          : providerMeta(id).label;
    const id = line.bluntTariffId;
    return `<div class="quote-blunt quote-fields">${bluntCountInput(line)}
      ${sources.length > 1 ? `<label>Tarifa de la punta roma<select data-blunt-source><option value="">Elige la tarifa aplicable</option>${sources.map((source) => `<option value="${esc(source)}" ${id === source ? "selected" : ""}>${esc(label(source))}</option>`).join("")}</select></label>` : ""}
      ${id ? `<label>Precio por punta roma (€/ud.) · ${esc(label(id))}<input type="text" inputmode="decimal" data-blunt-price value="${esc(line.bluntUnitPrice ?? "")}"></label>` : ""}
    </div>`;
  }
  function doubleComposition(line) {
    const base = (line.doubleComposition || "4/16/4").split("/");
    const face = (selected, name, original) => {
      if (!selected) return original;
      // El último número independiente es el espesor, no el código de
      // una capa (SN 70/35, SNX60) ni su clase de seguridad (P2A).
      const thickness = (name || "")
        .replace(/(\d+\s*\+\s*\d+(?:\s*\+\s*\d+)*)[.,][1-9](?=\s|$)/g, "$1")
        .split(/\s+/)
        .filter(
          (part) =>
            /^\d+(?:[.,]\d+)?(?:mm)?$/i.test(part) ||
            /^\d+\+\d+(?:\+\d+)?$/.test(part),
        )
        .pop();
      return thickness ? thickness.replace(/mm$/i, "") : name || original;
    };
    if (base.length !== 3)
      return `${line.faceOneName || "Float 4"} / ${line.faceTwoName || "Float 4"}`;
    base[0] = face(line.faceOne, line.faceOneName, base[0]);
    base[2] = face(line.faceTwo, line.faceTwoName, base[2]);
    return base.join("/");
  }
  const thicknessSources = new WeakMap();
  function fillThickness(line) {
    if (mapfre.isLine(line)) return;
    const source = JSON.stringify([
      Boolean(line.doubleGlazing),
      line.doubleComposition,
      line.faceOne,
      line.faceOneName,
      line.faceTwo,
      line.faceTwoName,
      glassName(line),
    ]);
    const previous = thicknessSources.get(line);
    if (!num(line.thickness) || (previous !== undefined && previous !== source))
      line.thickness = VSCalculations.inferThickness(line) || "";
    thicknessSources.set(line, source);
  }
  function doublePrice(line) {
    if (!line.doubleGlazing) return;
    line.price =
      Math.round(
        (num(line.doubleBase) +
          num(line.faceOnePrice) +
          num(line.faceTwoPrice)) *
          100,
      ) / 100;
    line.tariff = "";
    line.glass = `Doble acristalamiento ${doubleComposition(line)} · ${line.faceOneName || "Float 4"} / ${line.faceTwoName || "Float 4"}`;
  }
  function readDouble(line, provider = lineProvider(line)) {
    line.doubleBase ??= providerMeta(provider).defaultDoubleBase ?? 27;
    line.doubleComposition ||= "4/16/4";
    for (const [field, price, name] of [
      ["faceOne", "faceOnePrice", "faceOneName"],
      ["faceTwo", "faceTwoPrice", "faceTwoName"],
    ]) {
      const selected = faceOptions(line, field, provider).find(
        (t) => t.id === line[field],
      );
      line[price] = selected?.price ?? 0;
      line[name] = selected ? glassName({ glass: selected.name }) : "Float 4";
    }
    doublePrice(line);
    fillThickness(line);
  }
  function weightFields(l) {
    return `<div class="quote-thickness"><label class="quote-key-field">Espesor total de vidrio (mm)<input data-field="thickness" type="number" min="0.01" step="any" inputmode="decimal" value="${esc(l.thickness ?? "")}" placeholder="Ej.: 8; doble 4/16/4 = 8"></label><p class="muted">Suma los espesores de vidrio, sin cámara de aire. Se obtiene de la composición o tarifa cuando es posible; revisa el espesor para aplicar el recargo por kg.</p></div>`;
  }
  function doubleFields(l, provider = lineProvider(l)) {
    const defaultBase = providerMeta(provider).defaultDoubleBase ?? 27;
    const face = (field, label) =>
      `<label>${label}<select data-field="${field}" data-search-select="Vidrio, tarifa o precio"><option value="">Float 4 · sin cambio (+0 €/m²)</option>${faceOptions(
        l,
        field,
        provider,
      )
        .map(
          (t) =>
            `<option value="${esc(t.id)}" data-search-text="${esc(t.name)}" ${l[field] === t.id ? "selected" : ""}>${l.mixedFaceTariffs ? esc(providerMeta(vidresTariffs.providerOf(t)).label) + " · " : ""}${esc(glassName({ glass: t.name }))} · +${money(t.price)}/m²</option>`,
        )
        .join("")}</select></label>`;
    return `<label class="quote-edges"><input type="checkbox" data-field="doubleGlazing" ${l.doubleGlazing ? "checked" : ""}>Calcular doble acristalamiento</label>${l.doubleGlazing ? `${provider === "agc" ? '<p class="muted">La tarifa AGC no incluye tabla de sustituciones de doble acristalamiento. Introduce el precio base manualmente o cambia a Reuglass/Control Glass para usar sustituciones.</p>' : ""}<label><input type="checkbox" data-field="mixedFaceTariffs" ${l.mixedFaceTariffs ? "checked" : ""}>Mostrar sustituciones de otras tarifas</label><div class="quote-fields"><label>Composición base<input data-field="doubleComposition" maxlength="40" value="${esc(l.doubleComposition || "4/16/4")}"></label><label>Precio base del doble (€/m²)<input data-field="doubleBase" type="text" inputmode="decimal" data-price-input value="${esc(l.doubleBase ?? defaultBase)}"></label>${face("faceOne", "Sustitución cara 1")}${face("faceTwo", "Sustitución cara 2")}</div><p>Base ${money(num(l.doubleBase))}/m² + cara 1 ${money(num(l.faceOnePrice))}/m² + cara 2 ${money(num(l.faceTwoPrice))}/m² = <strong>${money(num(l.price))}/m²</strong>. Selecciona solo las caras que cambian respecto al vidrio base de 4 mm.</p>` : ""}`;
  }
  const emptyLine = () => ({
    w: "",
    h: "",
    qty: 1,
    price: "",
    edgePrice: "",
    sides: [],
    sizeSupplement: true,
    areaSupplement: true,
    extraMode: "description",
    glass: "",
    tariff: "",
  });
  function minimumAreaFields() {
    const value = String(pricing(draft).minimumArea ?? "legacy");
    return `<div class="quote-fields"><label>Metraje mínimo por pieza<select id="quote-minimum-area">${[
      ["auto", "Automático · simple 0,50 m² / doble 0,70 m²"],
      ["0.35", "0,35 m²"],
      ["0.5", "0,50 m²"],
      ["0.7", "0,70 m²"],
      ["1", "1 m²"],
      ...(value === "legacy"
        ? [["legacy", "Sin mínimo · presupuesto anterior"]]
        : []),
    ]
      .map(
        ([key, label]) =>
          `<option value="${key}" ${value === key ? "selected" : ""}>${label}</option>`,
      )
      .join("")}</select></label></div>`;
  }
  function surchargeFields() {
    const rules = pricing(draft).surchargeRules || {};
    return `<details id="quote-surcharges" class="quote-measures"><summary>Recargos · doble acristalamiento</summary><div class="quote-measures-body"><p>Activa o quita los recargos de este presupuesto. Los de medidas se detectan automáticamente por pieza; indica las formas y mecanizados en cada vidrio.</p><div class="quote-surcharge-rules">${VSCalculations.surchargeRules.map((r) => `<label><input type="checkbox" data-surcharge-rule="${r.id}" ${rules[r.id] !== false ? "checked" : ""}>${esc(r.label)} · ${r.id === "blunt" ? "precio por unidad (anteriores: " : ""}${r.percent} %${r.minimum ? ` · mínimo ${money(r.minimum)}` : ""}${r.id === "blunt" ? ")" : ""}</label>`).join("")}</div><p class="muted">Por pieza, sobre el importe del vidrio, sin cantos ni energía. Mínimos de recargo por pieza y por ángulo/lado cuando corresponda. Solo se aplica un tramo de superficie; se suma al de lado superior a 2.400 mm. Mínimo de facturación del doble: 0,70 m² en modo automático.</p></div></details>`;
  }
  function readSurchargeRules() {
    const inputs = document.querySelectorAll("[data-surcharge-rule]");
    if (!inputs.length) return;
    draft.pricing ||= { ...pricing(draft) };
    draft.pricing.surchargeRules = Object.fromEntries(
      [...inputs].map((input) => [input.dataset.surchargeRule, input.checked]),
    );
  }
  function machiningRowHtml(item, idx) {
    const type = item.type || "escuadra";
    return `<div class="quote-machining-row" data-machining-row="${idx}">
      <label class="quote-machining-type">Tipo<select data-machining-field="type">${VSCalculations.machiningTypes
        .map(
          (t) =>
            `<option value="${esc(t.id)}" ${type === t.id ? "selected" : ""}>${esc(t.label)}</option>`,
        )
        .join("")}</select></label>
      ${type === "otro" ? `<label class="quote-machining-label">Descripción<input type="text" maxlength="120" data-machining-field="label" placeholder="Ej.: cajeado especial" value="${esc(item.label || "")}"></label>` : ""}
      <label class="quote-machining-count">Uds./pieza<input type="number" inputmode="numeric" min="1" max="100" step="1" data-machining-field="count" value="${esc(item.count ?? 1)}"></label>
      <label class="quote-machining-price">Precio (€/ud.)<input type="text" inputmode="decimal" data-price-input data-machining-field="unitPrice" placeholder="0,00" value="${esc(item.unitPrice ?? "")}"></label>
      <button type="button" class="quote-machining-remove" data-machining-remove="${idx}" aria-label="Quitar mecanizado">Quitar</button>
    </div>`;
  }
  function machiningFields(line) {
    const items = Array.isArray(line.machining) ? line.machining : [];
    return `<div class="quote-machining-block">
      <div class="quote-machining-header"><strong>Mecanizados por unidad</strong><span class="muted">Escuadras, taladros, muescas o biselado (€/ud. sin IVA)</span></div>
      ${items.length ? `<div class="quote-machining-list">${items.map((item, idx) => machiningRowHtml(item, idx)).join("")}</div>` : ""}
      <button type="button" class="quote-machining-add" data-machining-add ${items.length >= 20 ? "disabled" : ""}>+ Añadir mecanizado</button>
    </div>`;
  }
  function readMachiningFields(root, line) {
    const rows = [...root.querySelectorAll("[data-machining-row]")];
    if (!rows.length) {
      if (Array.isArray(line.machining) && !line.machining.length)
        delete line.machining;
      return;
    }
    line.machining = rows.map((row) => {
      const type =
        row.querySelector('[data-machining-field="type"]')?.value || "escuadra";
      const labelInput = row.querySelector('[data-machining-field="label"]');
      const count =
        row.querySelector('[data-machining-field="count"]')?.value ?? "";
      const rawPrice =
        row.querySelector('[data-machining-field="unitPrice"]')?.value ?? "";
      const parsedPrice = VSCalculations.bluntUnitPrice(rawPrice);
      const item = {
        type,
        count,
        unitPrice: parsedPrice !== null ? parsedPrice : rawPrice,
      };
      if (labelInput) item.label = labelInput.value;
      return item;
    });
  }
  function shapeAndMachiningFields(line, provider) {
    const legacyShapeNames = [
      "",
      "Ángulo distinto de 90°",
      "Punta roma",
      "Lado curvo",
      "Círculo, escuadra o forma regular",
      "Forma según plantilla",
      "Forma irregular",
    ];
    const hasExplicit = VSCalculations.hasExplicitShapeSurcharges(line);
    const hasLegacyShape =
      !line.doubleGlazing && !hasExplicit && Number(line.shape) > 0;
    const isOpen =
      line.bluntPricingVersion === 1 ||
      hasExplicit ||
      (Array.isArray(line.machining) && line.machining.length > 0);
    const shapeRules = VSCalculations.shapeRulesForLine(line).filter(
      (r) =>
        r.id !== "blunt" &&
        (r.id !== "drills" || line.surcharge_drills === true),
    );
    return `<details class="quote-measures quote-supplements" ${isOpen ? "open" : ""}><summary>Formas y mecanizados de este vidrio</summary><div class="quote-measures-body">
      ${
        !line.doubleGlazing
          ? `<label class="quote-family-select">Familia para los recargos<select data-field="supplementFamily">${[
              ["", "Automática según vidrio"],
              ["mono", "Monolítico / Trinit"],
              ["laminated", "Laminado"],
              ["double", "Doble acristalamiento"],
            ]
              .map(
                ([v, text]) =>
                  `<option value="${v}" ${line.supplementFamily === v ? "selected" : ""}>${text}</option>`,
              )
              .join("")}</select></label>`
          : ""
      }
      ${hasLegacyShape ? `<p class="muted">Forma anterior conservada: <strong>${esc(legacyShapeNames[Number(line.shape)] || "")}</strong>. Si marcas nuevas opciones abajo, se sustituirá automáticamente.</p>` : ""}
      <div class="quote-surcharge-rules">${shapeRules
        .map((r) => {
          const hint = `${r.percent} %${r.minimum ? ` · mín. ${money(r.minimum)}` : ""}`;
          return r.count
            ? `<label><span>${esc(r.label)} <small class="muted">(${hint})</small></span><input type="number" min="0" max="100" step="1" data-field="surcharge_${r.id}" value="${esc(line["surcharge_" + r.id] || 0)}"></label>`
            : `<label><input type="checkbox" data-field="surcharge_${r.id}" ${line["surcharge_" + r.id] === true ? "checked" : ""}><span>${esc(r.label)} <small class="muted">(${hint})</small></span></label>`;
        })
        .join("")}</div>
      <div class="quote-blunt-section">
        <label class="quote-blunt-toggle"><input type="checkbox" data-field="surcharge_blunt" ${VSCalculations.bluntSelected(line) ? "checked" : ""}>Punta roma (por unidad)</label>
        ${bluntFields(line, provider)}
      </div>
      ${machiningFields(line)}
    </div></details>`;
  }
  function pieceSurchargeFields(line, provider) {
    if (!line.doubleGlazing) return "";
    return shapeAndMachiningFields(line, provider);
  }
  function bluntResult(blunt) {
    if (!blunt) return "";
    if (blunt.missing) {
      const priceNotice =
        blunt.count === null && blunt.missingPrice
          ? " Precio de punta roma pendiente en tarifa."
          : "";
      return `<p class="quote-blunt-notice" role="status">${esc(blunt.missing + priceNotice)}</p>`;
    }
    if (!blunt.applied)
      return "<div>Punta roma: desactivada en este presupuesto</div>";
    return `<div>Punta roma: ${blunt.count} por pieza × ${blunt.qty} ud. × ${money(blunt.unitPrice)}/punta = <strong>${money(blunt.amount)} sin IVA</strong></div>`;
  }
  function machiningResult(machining) {
    if (!machining?.items?.length) return "";
    return machining.items
      .map((item) =>
        item.missing
          ? `<p class="quote-blunt-notice" role="status">${esc(item.label)}: ${esc(item.missing)}</p>`
          : `<div>${esc(item.label)}: ${item.count} por pieza × ${item.qty} ud. × ${money(item.unitPrice)}/ud. = <strong>${money(item.amount)} sin IVA</strong></div>`,
      )
      .join("");
  }
  function surchargeResult(result) {
    const hasMachining = Boolean(result.machining?.items?.length);
    if (result.edgeParts === 1) {
      if (
        !result.supplementTotal &&
        !result.blunt &&
        !result.surcharges?.length &&
        !hasMachining
      )
        return "";
      return `<div class="quote-surcharge-notice" role="status" aria-live="polite"><strong>Recargos aplicados sin IVA</strong>${result.size ? `<div>Por medidas (${result.sizeRate} %): ${money(result.size)}</div>` : ""}${result.surface ? `<div>Por metraje (${result.areaRate} %): ${money(result.surface)}</div>` : ""}${result.shape ? `<div>Por forma: ${money(result.shape)}</div>` : ""}${(result.surcharges || []).map((r) => `<div>${esc(r.label)} · ${r.percent} %${r.count > 1 ? ` × ${r.count}` : ""}: ${money(r.amount)}</div>`).join("")}${bluntResult(result.blunt)}${machiningResult(result.machining)}</div>`;
    }
    if (!result.surcharges?.length && !result.blunt && !hasMachining) return "";
    return `<div class="quote-surcharge-notice" role="status" aria-live="polite"><strong>Recargos detectados · doble acristalamiento</strong>${result.surcharges.map((r) => `<div>${esc(r.label)} · ${r.percent} %${r.count > 1 ? ` × ${r.count}` : ""}: ${r.applied ? money(r.amount) : "desactivado en este presupuesto"}</div>`).join("")}${bluntResult(result.blunt)}${machiningResult(result.machining)}<strong>Suplemento: ${money(result.surcharge + (result.machiningTotal || 0))} sin IVA</strong></div>`;
  }
  function energyFields() {
    const p = pricing(draft);
    const disabled = p.energyDisabled === true;
    return `<fieldset class="quote-energy"><legend>Recargo energético</legend>
      <label class="quote-energy-presentation"><input id="quote-energy-disabled" type="checkbox" ${disabled ? "checked" : ""}>Desactivar el recargo energético en este presupuesto</label>
      <p class="muted">Marca esta opción si el precio por m² ya incluye el recargo energético.</p>
      <div id="quote-energy-settings" ${disabled ? "hidden" : ""}><p><strong>Tarifa aplicada: ${VSUtils.energyMoney(num(p.energy))}/${p.energyMode === "percent" ? "100 €" : p.energyMode === "m2" ? "m²" : "kg"}</strong></p>${p.energyMode !== "kg" || num(p.energy) !== num(VSUtils.energyRate(config())) ? `<button type="button" id="quote-energy-refresh">Aplicar tarifa actual de Ajustes (${VSUtils.energyMoney(num(VSUtils.energyRate(config())))}/kg)</button>` : ""}${!num(p.energy) ? `<p role="status">${num(VSUtils.energyRate(config())) ? "Este presupuesto tiene el recargo a cero. Pulsa «Aplicar tarifa actual de Ajustes» para recalcularlo." : "La tarifa de Ajustes está a cero. Cambia el recargo en Ajustes → Configuración general y aplica la nueva tarifa aquí."}</p>` : ""}<label class="quote-energy-presentation"><input id="quote-energy-separate" type="checkbox" ${p.energySeparate === true ? "checked" : ""}>Mostrar el recargo energético por separado al cliente</label><p class="muted">Sin marcar, se incluye en el precio del vidrio. El total no cambia.</p><p class="muted">Tarifa tomada de Ajustes → Configuración general. Los presupuestos guardados conservan su tarifa. Peso real × tarifa. El canto pulido no modifica el recargo energético. En doble acristalamiento suma el espesor de las dos piezas de vidrio, sin la cámara. En monolítico usa el espesor de una pieza. No se aplica el metraje mínimo al peso.</p>${p.energyMode && p.energyMode !== "kg" && num(p.energy) ? "<p>Este presupuesto conserva un recargo anterior. Los nuevos usan la tarifa en €/kg de Ajustes.</p>" : ""}</div></fieldset>`;
  }
  function readEnergyFields() {
    const disabled = document.querySelector("#quote-energy-disabled");
    const separate = document.querySelector("#quote-energy-separate");
    if (!disabled || !separate) return;
    draft.pricing ||= { ...pricing(draft) };
    if (disabled.checked) draft.pricing.energyDisabled = true;
    else delete draft.pricing.energyDisabled;
    draft.pricing.energySeparate = separate.checked;
    document.querySelector("#quote-energy-settings").hidden = disabled.checked;
  }
  function readMinimumArea() {
    const input = document.querySelector("#quote-minimum-area");
    if (input && input.value !== "legacy") {
      draft.pricing ||= { ...pricing(draft) };
      draft.pricing.minimumArea = input.value;
    }
  }
  function fresh() {
    const c = config();
    return {
      id: null,
      client: "",
      clientSource: "quote",
      job: "",
      status: "Borrador",
      date: localToday(),
      pricing: {
        vat: c.vat ?? 21,
        energy: VSUtils.energyRate(c),
        energyMode: "kg",
        margin: "",
        marginMode: "cost",
        marginScope: "glass",
        minimumArea: "auto",
        surchargeRules: Object.fromEntries(
          VSCalculations.surchargeRules.map((r) => [r.id, true]),
        ),
      },
      lines: [emptyLine()],
    };
  }
  async function nextId() {
    return VSStorage.reserveQuoteNumber();
  }
  function measurePanel(job) {
    if (!draft.job)
      return '<p class="muted">Selecciona un parte relacionado para consultar su descripción, medidas, croquis y fotos de medidas en papel.</p>';
    const description = job?.descripcion?.trim();
    const measures = (window.vidresGetMeasurements?.() || []).filter(
      (m) => m.trabajo === draft.job,
    );
    return `<details id="quote-measures" class="quote-measures" data-job="${esc(draft.job)}"><summary>Ver medidas del parte · ${esc(draft.job)}${measures.length ? ` · ${measures.length} piezas` : ""}</summary><div class="quote-measures-body"><p class="muted">Medidas originales para consultar mientras preparas el presupuesto.</p>${description ? `<h3>Descripción del trabajo</h3><p class="quote-measure-notes">${esc(description)}</p>` : ""}<div class="quote-measure-grid">${measures.map((m, i) => `<article><h3>Pieza ${i + 1} · ${esc(m.tipo || "Vidrio")}</h3><p>${esc(display(m.ancho))} × ${esc(display(m.alto))} ${unit()} · ${esc(m.cantidad)} ud.${m.espesor ? ` · Espesor: ${esc(m.espesor)} mm` : ""}</p>${m.observaciones ? `<p class="quote-measure-notes">${esc(m.observaciones)}</p>` : ""}${m.croquis?.notes ? `<p class="quote-measure-notes">${esc(m.croquis.notes)}</p>` : ""}${m.croquis?.strokes?.length || m.croquis?.dims?.length ? `<button type="button" data-quote-reference aria-label="Ampliar croquis de la pieza ${i + 1}"><img src="${window.vidresSketch.preview(m.croquis)}" alt="Croquis de la pieza ${i + 1}"></button>` : ""}</article>`).join("")}</div>${measures.length ? "" : '<p class="muted">Todavía no hay piezas medidas en este parte.</p>'}<h3>Fotos de medidas en papel</h3><div class="measure-paper-grid" data-quote-paper aria-live="polite"></div></div></details>`;
  }
  async function loadMeasurePhotos(panel) {
    const host = panel.querySelector("[data-quote-paper]");
    if (host.dataset.loaded) return;
    host.dataset.loaded = "true";
    host.innerHTML =
      '<p class="vs-loading" role="status">Cargando fotos de medidas…</p>';
    try {
      const photos = await VSFiles.all("photos", {
        trabajo: panel.dataset.job,
        tipo: "medidas",
      });
      const images = await Promise.all(
        photos.map(
          (photo) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve({ ...photo, src: reader.result });
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(photo.blob);
            }),
        ),
      );
      if (!panel.isConnected) return;
      host.innerHTML = images.length
        ? images
            .map(
              (photo) =>
                `<figure><button type="button" data-quote-reference aria-label="Ampliar foto de medidas: ${esc(photo.nombre || "Medidas en papel")}"><img src="${esc(photo.src)}" alt="${esc(photo.nombre || "Medidas en papel")}"></button><figcaption class="quote-measure-notes">${esc(photo.nota || photo.nombre || "Medidas en papel")}</figcaption></figure>`,
            )
            .join("")
        : '<p class="muted">No hay fotos de medidas en papel en este parte.</p>';
    } catch {
      if (!panel.isConnected) return;
      delete host.dataset.loaded;
      host.innerHTML =
        '<p>No se pudieron cargar las fotos de medidas.</p><button type="button" id="quote-measures-retry">Reintentar</button>';
    }
  }
  const isAwaitingReply = (quote) => quote.status === "Enviado";
  window.vidresQuotesAwaitingReply = () =>
    quotes().filter(isAwaitingReply).length;
  function toolbar(list = false) {
    return `<div class="quote-toolbar quote-navigation">
      <button type="button" class="quick-quote-button" id="quote-quick">${VSUtils.icon("rayo")}<span>Presupuesto rápido</span></button>
      <button type="button" class="primary" id="quote-new">${VSUtils.icon("anadir")}<span>Nuevo presupuesto</span></button>
${list ? `<button type="button" id="quote-new-vector">${VSUtils.icon("anadir")}<span>Nuevo con croquis</span></button>` : ""}${list ? '<button type="button" data-go="stock"><span>Stock y retales</span></button>' : ""}<button type="button" id="quote-settings">${VSUtils.icon("documento")}<span>Tarifas de vidrio</span></button>
      ${editorOpen ? `<button type="button" id="quote-close">${VSUtils.icon("volver")}<span>${returnToJob ? "Volver al expediente" : "Volver a presupuestos"}</span></button>` : ""}
    </div>`;
  }
  function supplierOrderActions(quote) {
    const saved = quotes().some((item) => item.id === quote.id);
    const summary = saved && window.VSSupplierOrders?.summary(quote.id);
    return `<section class="quote-form-section" aria-label="Pedidos de material">
      <div class="quote-add-actions"><button type="button" id="quote-order-material">Pedir material</button>${
        summary
          ? `<button type="button" data-orders-for-quote="${esc(quote.id)}">Ver pedidos vinculados</button>`
          : ""
      }</div>${summary ? `<p class="muted">${esc(summary)}</p>` : ""}
    </section>`;
  }
  async function orderFromEditor() {
    fromForm();
    if (!quotes().some((item) => item.id === draft.id)) {
      if (
        !(await VSUI.confirm(
          "Guarda el presupuesto antes de preparar el pedido. ¿Guardar ahora?",
        ))
      )
        return;
      if (!(await saveDraft())) return;
    }
    window.VSSupplierOrders.open({ quoteId: draft.id });
  }
  function pricingSummaryText(quote, concise = false) {
    const p = pricing(quote);
    const price =
      p.priceMode === "fixed"
        ? num(p.fixedPrice)
          ? `Tarifa ${money(num(p.fixedPrice))}/m²`
          : "Tarifa fija"
        : num(p.margin)
          ? `Margen ${p.margin} %`
          : "Sin margen";
    if (concise) return price;
    const min =
      p.minimumArea === "auto" || !p.minimumArea
        ? "Mín. auto"
        : p.minimumArea === "legacy"
          ? "Sin mínimo"
          : `Mín. ${String(p.minimumArea).replace(".", ",")} m²`;
    const energy = p.energyDisabled
      ? "Sin energía"
      : `Energía ${VSUtils.energyMoney(num(p.energy))}/${p.energyMode === "percent" ? "100 €" : p.energyMode === "m2" ? "m²" : "kg"}`;
    return [price, min, energy].join(" · ");
  }
  function editorClientFields(jobs) {
    return `<div class="quote-fields">${clientPicker()}<label>Cliente · escribe para buscar<input id="quote-client" type="search" autocomplete="off" aria-controls="quote-client-matches" maxlength="100" value="${esc(draft.client)}"></label><div id="quote-client-matches" class="quote-client-matches" role="group" aria-label="Coincidencias de clientes"></div><datalist id="quote-clients">${(window.vidresClientNames?.() || []).map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist><label>Parte relacionado<select id="quote-job" data-search-select="Cliente, referencia o dirección"><option value="">Sin vincular</option>${jobs.map((j) => VSSelectSearch.jobOption(j, draft.job)).join("")}</select></label><label>Estado<select id="quote-status">${statuses.map((s) => `<option ${s === (draft.status || "Borrador") ? "selected" : ""}>${s}</option>`).join("")}</select></label></div>
      ${promoteClientBanner()}${customerFields()}`;
  }
  function editorPricingFields(compact = false) {
    return `<div class="quote-margin"><label>Modo de precio del vidrio<select id="quote-price-mode" data-search-select="Margen, recargo o tarifa"><option value="markup" ${pricing(draft).priceMode !== "fixed" ? "selected" : ""}>Margen sobre coste del vidrio</option><option value="fixed" ${pricing(draft).priceMode === "fixed" ? "selected" : ""}>Tarifa de venta por m²</option></select></label><label>Tarifa de venta del vidrio (€/m²)<input id="quote-fixed-price" type="text" inputmode="decimal" data-price-input value="${esc(pricing(draft).fixedPrice ?? "")}"></label>${compact ? "" : "<p>Perfil copiado del cliente al seleccionarlo; editable solo para esta oferta. La tarifa fija sustituye el precio de venta del vidrio, con cantos, extras y, si está activado, recargo energético aparte.</p>"}<label>Margen sobre coste del vidrio (%)<input id="quote-margin" type="text" inputmode="decimal" data-price-input value="${esc(pricing(draft).margin ?? "")}"></label>${compact ? "" : "<p>Este porcentaje se aplica sobre el coste del cristal, del canto pulido y de los recargos del vidrio. También se usa en los materiales configurados con el margen general. El aluminio tiene su propio margen por partida. La mano de obra y los conceptos libres se cobran por el importe indicado. Los márgenes se muestran en la copia interna.</p>"}${pricing(draft).marginScope !== "glass" && num(pricing(draft).margin) ? "<p>Al editar este presupuesto anterior, el porcentaje se calculará sobre el coste del cristal, del canto pulido y de los recargos.</p>" : ""}</div>${minimumAreaFields()}${energyFields()}`;
  }
  const families = {
    mirror: ["Espejo", "rounded", "M4 10a8 8 0 0 1 16 0v12H4Z"],
    glass: ["Cristal", "l_cut", "M2 22V10H11V2H22V22Z"],
    aluminum: [
      "Aluminio",
      "alu_window",
      "M2 3H22V21H2ZM12 3V21M2 3L12 12L2 21",
    ],
  };
  function familyButtons() {
    return (
      '<div class="qv-families">' +
      Object.entries(families)
        .filter(
          ([id]) =>
            editorMode === "full" ||
            (id === "aluminum") === aluminumEditorActive(),
        )
        .map(
          ([id, [label, , path]]) =>
            `<button type="button" data-draw="${id}"><svg class="vs-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg><span>+ ${label}</span></button>`,
        )
        .join("") +
      "</div>"
    );
  }
  let selectedVectorLine;
  function preferredLine() {
    return draft.lines.includes(selectedVectorLine)
      ? selectedVectorLine
      : glassMode()
        ? draft.lines[quickGlassIndex()]
        : aluminumEditorActive()
          ? compactLine
          : null;
  }
  function vectorBar() {
    const count = draft.lines.filter((l) => l.vectorSpec).length;
    return `<section class="qv-hub"><div><strong>Croquis vectorial rápido</strong><small data-vector-target></small></div>${familyButtons()}${count ? `<details class="qv-gallery"><summary>Ver mis croquis (${count})</summary><div></div></details>` : ""}</section>`;
  }
  function compatible(l, alu) {
    return alu ? l.kind === "aluminum" : !isNonGlass(l) && !mapfre.isLine(l);
  }
  function targetSummary() {
    const allowed = (l) =>
      (!aluminumEditorActive() && compatible(l, false)) ||
      (!glassMode() && compatible(l, true));
    const preferred = preferredLine();
    const line =
      preferred && allowed(preferred)
        ? preferred
        : !aluminumEditorActive() && draft.lines.find(isEmptyGlass);
    document.querySelector("[data-vector-target]").textContent = line
      ? "Partida " +
        (draft.lines.indexOf(line) + 1) +
        " · " +
        (line.kind ? "Aluminio" : "Vidrio")
      : draft.lines.some(allowed)
        ? "Elegir partida"
        : "Nueva partida";
  }
  function vectorTitle(l, i) {
    const title = (
      l.description ||
      l.glass ||
      (l.kind ? "Aluminio" : "Vidrio")
    ).split("\n")[0];
    return (
      "Partida " +
      (i + 1) +
      " · " +
      (title.length > 65 ? title.slice(0, 64).trimEnd() + "…" : title) +
      " · " +
      (l.vectorSpec
        ? "Ancho × alto: " +
          l.vectorSpec.widthMm +
          " × " +
          l.vectorSpec.heightMm +
          " mm"
        : l.w && l.h
          ? measures(l.w, l.h)
          : "Sin medidas")
    );
  }
  function showGallery() {
    const gallery = document.querySelector(".qv-gallery");
    if (!gallery) return;
    gallery.open = true;
    gallery.querySelector("div").innerHTML = draft.lines
      .map((l, i) =>
        l.vectorSpec
          ? `<button type="button" data-gallery-edit="${i}" aria-label="Editar croquis de la partida ${i + 1}">${drawingHtml(l, "thumbnail")}<span>${esc(vectorTitle(l, i))}</span><strong>Editar croquis</strong></button>`
          : "",
      )
      .join("");
  }
  function chooseVector(title, options) {
    return new Promise((resolve) => {
      const dlg = document.createElement("dialog");
      dlg.className = "qv-picker";
      dlg.setAttribute("aria-label", title);
      dlg.innerHTML = `<h2>${esc(title)}</h2><form method="dialog">${options.map(([id, text]) => `<button value="${esc(String(id))}">${esc(text)}</button>`).join("")}<button value="">Cancelar</button></form>`;
      dlg.onclose = () => {
        dlg.remove();
        resolve(dlg.returnValue);
      };
      document.body.append(dlg);
      dlg.showModal();
    });
  }
  function brokenVector(l) {
    if (!l.vectorSpec) return false;
    try {
      VSQuoteVector.validate(l.vectorSpec);
      return false;
    } catch {
      return true;
    }
  }
  function conflict(l) {
    const s = l?.vectorSpec;
    return (
      !!s &&
      !l.kind &&
      ["w", "h"].some(
        (k) =>
          Math.abs(Number(l[k]) * 10 - s[k === "w" ? "widthMm" : "heightMm"]) >
          1e-6,
      )
    );
  }
  function warnVector(l) {
    if (!l?.vectorSpec) return;
    const i = draft.lines.indexOf(l);
    const area = glassMode()
      ? document.querySelector(".quick-quote-editor")
      : document.querySelector('.quote-line[data-line="' + i + '"]');
    const output = area?.querySelector(".qv-warning");
    if (output)
      output.textContent = brokenVector(l)
        ? "Croquis no válido. Corrígelo o retíralo."
        : conflict(l)
          ? "Las medidas de la partida y del croquis no coinciden. Elige cuáles usar en Editar croquis."
          : "";
  }
  function revealVector(line) {
    const i = draft.lines.indexOf(line);
    if (glassMode() && i !== quickGlassIndex())
      editorMode = line.kind === "aluminum" ? "aluminum" : "full";
    if (aluminumEditorActive())
      compactLine =
        draft.lines.find(
          (l) =>
            l.kind === "aluminum" && l.id && l.id === line.parentAluminumId,
        ) || line;
    selectedVectorLine = line;
    sync();
    const area = glassMode()
      ? document.querySelector(".quick-quote-editor")
      : document.querySelector('.quote-line[data-line="' + i + '"]');
    const button = area?.querySelector("[data-vector-edit]");
    button?.focus({ preventScroll: true });
    button?.scrollIntoView({ block: "center" });
  }
  function modeSwitchHtml() {
    return `<div class="quote-mode-switch" role="group" aria-label="Modo de edición del presupuesto">
      <button type="button" id="quote-mode-quick" aria-pressed="${glassMode()}">Vidrio</button>
      <button type="button" id="quote-mode-aluminum" aria-pressed="${aluminumEditorActive()}">Aluminio + Vidrio</button>
      <button type="button" id="quote-mode-full" aria-pressed="${editorMode === "full"}">Completo</button>
    </div>${vectorBar()}`;
  }
  function editorValues() {
    return JSON.stringify(
      [
        ...document.querySelectorAll(
          ".quote-editor :is(input:not([type=file]), textarea, select), .quick-quote-editor :is(input:not([type=file]), textarea, select)",
        ),
      ].map((control) =>
        control.type === "checkbox" ? control.checked : control.value,
      ),
    );
  }
  function switchEditorMode(mode, button) {
    if (editorMode === mode) return;
    if (editorValues() !== editorSnapshot) {
      if (glassMode()) readQuickForm();
      else fromForm(true);
    }
    rememberCompactPanels();
    editorMode = mode;
    selectedVectorLine = null;
    sync();
    if (aluminumEditorActive())
      document.querySelector(".qv-hub")?.scrollIntoView({ block: "nearest" });
    (
      document.getElementById(button?.id) ||
      document.querySelector('.quote-mode-switch [aria-pressed="true"]')
    )?.focus({ preventScroll: true });
  }
  function compactSummary(line, index, projection, breakdown) {
    const glass = projection.parents.get(index)?.glass;
    const title =
      line.kind === "aluminum"
        ? line.description || "Aluminio"
        : glassName(line) || "Vidrio suelto";
    const label = glass?.length
      ? glass.map((id) => glassName(draft.lines[id]) || "Vidrio").join(" · ")
      : line.kind === "aluminum"
        ? "Solo aluminio"
        : `${measures(num(line.w), num(line.h))} · ${num(line.qty) || 1} ud.`;
    const price = isNonGlass(line)
      ? projection.sale(index)
      : VSCalculations.round2(
          breakdown.lines[index].sale +
            (breakdown.lines[index].includedMaterialSale || 0) +
            (projection.additions.get(index) || 0) / 100,
        );
    return `<span><strong>${esc(title)}</strong><small>${esc(label)}</small></span><span class="quote-compact-card-price"><strong>${money(price)}</strong><small>sin IVA${projection.additions.has(index) ? " · montaje incluido" : ""}</small></span>`;
  }
  function compactCards(breakdown, projection) {
    const { parents, children } = projection;
    const cards = draft.lines.filter(
      (line, index) =>
        !children.has(index) &&
        (line.kind === "aluminum" ||
          (!isNonGlass(line) && !mapfre.isLine(line))),
    );
    if (compactLine !== null && !cards.includes(compactLine))
      compactLine = cards.find((line) => line.kind === "aluminum") || cards[0];
    return cards
      .sort(
        (a, b) => Number(b.kind === "aluminum") - Number(a.kind === "aluminum"),
      )
      .map((line) => {
        const index = draft.lines.indexOf(line);
        const group = parents.get(index);
        const open = compactLine === line;
        const render = (i) =>
          row(
            draft.lines[i],
            i,
            breakdown.lines[i],
            "",
            parents.get(i),
            projection,
          );
        return `<section class="quote-compact-card" data-compact-card="${index}">
        <div class="quote-compact-card-head">${drawingHtml(line, "thumbnail")}<div class="quote-compact-card-summary">${compactSummary(line, index, projection, breakdown)}</div><button type="button" data-compact-edit="${index}" aria-expanded="${open}" aria-controls="quote-compact-part-${index}" aria-label="Editar partida ${index + 1}">Editar</button></div>
        <div id="quote-compact-part-${index}" class="quote-compact-card-body" ${open ? "" : "hidden"}>${render(index)}${group?.glass.map(render).join("") || ""}</div>
      </section>`;
      })
      .join("");
  }
  function compactEditor(jobs, breakdown, measures) {
    const projection = VSCalculations.customerQuoteLines(draft, breakdown);
    const concepts = [],
      advanced = [];
    draft.lines.forEach((line, index) => {
      if (line.kind === "concept") concepts.push(index);
      else if (line.kind === "material" || mapfre.isLine(line))
        advanced.push(index);
    });
    const render = (index) =>
      row(
        draft.lines[index],
        index,
        breakdown.lines[index],
        "",
        undefined,
        projection,
      );
    return `<section class="panel quote-editor quote-compact-editor"><h2>Presupuesto · ${esc(draft.id || "Sin guardar")}</h2>${modeSwitchHtml()}
      <details class="quote-compact-panel" id="quote-compact-client" ${compactPanels.client ? "open" : ""}>
        <summary><strong>Cliente + Márgenes/IVA</strong><span data-compact-client-summary>${compactClientSummary()}</span></summary>
        <div class="quote-compact-panel-body">${editorClientFields(jobs)}<div class="quote-pricing-body">${editorPricingFields(true)}<label>IVA (%)<input id="quote-compact-vat" type="text" inputmode="decimal" data-price-input value="${esc(pricing(draft).vat ?? 21)}"></label></div>${measures}</div>
      </details>
      ${advanced.length ? `<div class="quote-compact-notice"><p>El total incluye ${advanced.length === 1 ? "una partida avanzada" : advanced.length + " partidas avanzadas"} de materiales o MAPFRE. Puedes editarlas en Completo.</p><button type="button" data-switch-full>Ir a Completo</button></div><div hidden data-compact-advanced>${advanced.map(render).join("")}</div>` : ""}
      <section aria-labelledby="quote-lines-title"><h3 id="quote-lines-title" tabindex="-1">Partidas del presupuesto</h3><div id="quote-lines" class="quote-compact-cards">${compactCards(breakdown, projection)}</div>
        <div class="quote-add-actions"><button type="button" id="quote-add-aluminum">+ Partida aluminio</button><button type="button" id="quote-add">+ Vidrio suelto</button></div>
      </section>
      <details class="quote-compact-panel" id="quote-compact-labor" ${compactPanels.labor ? "open" : ""}>
        <summary><strong>Montaje / Mano de obra</strong><span data-compact-labor-summary>${compactLaborSummary(breakdown)}</span></summary>
        <div class="quote-compact-panel-body">${concepts.map(render).join("")}<button type="button" id="quote-add-concept">+ Añadir concepto</button></div>
      </details>
      ${documentFields()}<div class="quote-compact-footer"><div class="quote-total-breakdown">${compactTotals(breakdown)}</div>
        <div class="quote-toolbar"><button type="button" id="quote-cut-sheet">Hoja de corte</button><button type="button" id="quote-whatsapp">Enviar por WhatsApp</button><button type="button" id="quote-pdf">PDF para cliente</button><button type="button" id="quote-pdf-internal">PDF interno · Vidres Sosa</button><button type="button" class="primary" id="quote-save">Guardar presupuesto</button></div>
      </div>
    </section>`;
  }
  function compactClientSummary() {
    return esc(
      `${draft.client || "Sin cliente"} · ${pricingSummaryText(draft, true)} · IVA ${pricing(draft).vat ?? 21} %`,
    );
  }
  function compactLaborSummary(breakdown) {
    const concepts = breakdown.lines.filter(
      (_, index) => draft.lines[index].kind === "concept",
    );
    return concepts.length
      ? `${concepts.length} · ${money(concepts.reduce((total, line) => total + line.sale, 0))} sin IVA`
      : "Sin conceptos";
  }
  function compactTotals(breakdown) {
    const pending =
      breakdown.mapfre?.incomplete ||
      breakdown.lines.some((line) => line.blunt?.missing);
    return (
      saleSummary(pending ? {} : breakdown.totals, pricing(draft).vat) +
      (pending
        ? '<p role="status">Total pendiente de completar las partidas.</p>'
        : "")
    );
  }
  function rememberCompactPanels() {
    for (const key of ["client", "labor"]) {
      const panel = document.querySelector("#quote-compact-" + key);
      if (panel) compactPanels[key] = panel.open;
    }
  }
  function showCompactLine(line) {
    compactLine = line;
    selectedVectorLine = line;
    targetSummary();
    document.querySelectorAll("[data-compact-edit]").forEach((button) => {
      const open = draft.lines[Number(button.dataset.compactEdit)] === line;
      button.setAttribute("aria-expanded", String(open));
      document.getElementById(button.getAttribute("aria-controls")).hidden =
        !open;
    });
  }
  function rememberCompactFocus() {
    const field = document.activeElement;
    if (!field?.closest(".quote-compact-editor")) return null;
    const line = field.closest(".quote-line");
    const select = field.matches(".select-search-trigger")
      ? field.parentElement.nextElementSibling
      : null;
    const control = select?.matches("select[data-search-select]")
      ? select
      : field;
    const selector = control.id
      ? "#" + CSS.escape(control.id)
      : control.dataset.field
        ? `[data-field="${CSS.escape(control.dataset.field)}"]`
        : null;
    if (!selector) return null;
    return {
      line: line ? draft.lines[Number(line.dataset.line)] : null,
      selector,
      start: field.selectionStart,
      end: field.selectionEnd,
    };
  }
  function restoreCompactFocus(focus) {
    if (!focus) return;
    const root = focus.line
      ? document.querySelector(
          `.quote-line[data-line="${draft.lines.indexOf(focus.line)}"]`,
        )
      : document.querySelector(".quote-compact-editor");
    const field = root?.querySelector(focus.selector);
    if (!field) return;
    const control = quoteErrorControl(field);
    if (!control.getClientRects().length) return;
    control.focus({ preventScroll: true });
    if (
      focus.start != null &&
      typeof field.setSelectionRange === "function" &&
      field.selectionStart != null
    )
      field.setSelectionRange(focus.start, focus.end);
  }
  let pricingOpen = true;
  function mountSavedList() {
    document.querySelector("#content").innerHTML = toolbar(true) + savedPanel();
    initSavedFilters(quotes());
  }
  function sync() {
    if (window.vidresQuotePage !== "presupuestos") return;
    if (glassMode()) {
      quickSync();
      return;
    }
    if (!editorOpen) return mountSavedList();
    if (!draft) draft = fresh();
    draft.lines.forEach(fillThickness);
    const list = quotes(),
      jobs = window.vidresGetJobs?.() || [],
      breakdown = details(draft),
      firstGlass = draft.lines.findIndex((line) => !isNonGlass(line)),
      measures = measurePanel(jobs.find((job) => job.id === draft.job));
    const compactFocus = aluminumEditorActive() ? rememberCompactFocus() : null;
    rememberCompactPanels();
    const previousMeasures = document.querySelector("#quote-measures");
    const previousPricing = document.querySelector("#quote-pricing-panel");
    if (previousPricing) pricingOpen = previousPricing.open;
    if (aluminumEditorActive())
      document.querySelector("#content").innerHTML =
        toolbar() + compactEditor(jobs, breakdown, measures);
    else
      document.querySelector("#content").innerHTML = `${toolbar()}
 <section class="panel quote-editor"><h2>Presupuesto · ${esc(draft.id || "Sin guardar")}</h2>${modeSwitchHtml()}<p class="quote-intro">Completa el cliente y las piezas; después revisa los precios y el total.</p><section class="quote-form-section"><h3><span class="quote-step">1</span> Cliente y presupuesto</h3>${editorClientFields(jobs)}</section><section class="quote-form-section" aria-labelledby="quote-lines-title"><h3 id="quote-lines-title" tabindex="-1"><span class="quote-step">2</span> Partidas del presupuesto</h3>${firstGlass === -1 ? measures : ""}<div id="quote-lines">${quoteLineRows(breakdown, firstGlass, measures)}</div><div class="quote-add-actions"><button type="button" class="quote-add-action" id="quote-add-aluminum">+ Añadir aluminio con dibujo</button><button type="button" class="quote-add-action" id="quote-add-concept">+ Añadir concepto libre / Mano de obra</button><button type="button" class="quote-add-action" id="quote-add-material">+ Añadir material</button></div></section><button type="button" class="quote-add-action" id="quote-add">+ Añadir vidrio</button><section class="quote-form-section"><h3><span class="quote-step">3</span> Precios y condiciones de cálculo</h3><details id="quote-pricing-panel" class="quote-measures quote-pricing-panel" ${pricingOpen ? "open" : ""}><summary>Precios y condiciones · ${esc(pricingSummaryText(draft))}</summary><div class="quote-pricing-body">${editorPricingFields()}</div></details></section><div class="quote-total"><h3 class="quote-total-title">Resumen del presupuesto</h3><div class="quote-total-breakdown">${totalResult(breakdown)}</div></div>${documentFields()}${supplierOrderActions(draft)}<div class="quote-toolbar"><button type="button" class="primary" id="quote-save">Guardar presupuesto</button><button type="button" id="quote-whatsapp">Enviar por WhatsApp</button><button type="button" id="quote-cut-sheet">Hoja de corte</button><button type="button" id="quote-pdf">PDF para cliente</button><button type="button" id="quote-pdf-internal">PDF interno · Vidres Sosa</button>${window.VSFacturaDirecta?.button(list.find((q) => q.id === draft.id)?.id) || ""}</div></section>
 ${savedPanel()}`;
    const panel = document.querySelector("#quote-measures");
    if (panel && previousMeasures?.dataset.job === draft.job) {
      panel.replaceWith(previousMeasures);
    } else if (panel) {
      panel.addEventListener("toggle", () => {
        if (panel.open) loadMeasurePhotos(panel);
      });
    }
    const pricingPanel = document.querySelector("#quote-pricing-panel");
    if (pricingPanel) {
      pricingPanel.addEventListener("toggle", () => {
        pricingOpen = pricingPanel.open;
      });
    }
    if (!aluminumEditorActive()) initSavedFilters(list);
    initMeasures();
    if (aluminumEditorActive()) {
      for (const panel of document.querySelectorAll("[data-compact-options]")) {
        const line = draft.lines[Number(panel.dataset.compactOptions)];
        panel.open = compactOptions.has(line);
        panel.addEventListener("toggle", () => {
          if (panel.open) compactOptions.add(line);
          else compactOptions.delete(line);
        });
      }
      restoreCompactFocus(compactFocus);
    }
  }
  function initMeasures() {
    const content = document.querySelector("#content");
    VSSelectSearch.init(content);
    const editor = content.querySelector(".quote-editor, .quick-quote-editor");
    for (const name of ["input", "change"])
      editor.addEventListener(name, (event) => clearQuoteError(event.target));
    VSMeasureInput.init(content);
    const setDimension = (el, cm, vector) => {
      el.toggleAttribute("data-vector-precision", Boolean(vector));
      const exact =
        vector &&
        unit() === "m" &&
        cm !== "" &&
        Number.isFinite(Number(cm)) &&
        Math.abs(cm * 10 - Math.round(cm * 10)) > 1e-6;
      VSMeasureInput.set(
        el,
        cm,
        unit(),
        exact ? (cm / 100).toFixed(4) : undefined,
      );
    };
    document.querySelectorAll(".quote-line [data-measure]").forEach((input) => {
      setDimension(
        input,
        draft.lines[Number(input.closest(".quote-line").dataset.line)][
          input.dataset.mapfreField || input.dataset.field
        ],
        draft.lines[Number(input.closest(".quote-line").dataset.line)]
          .vectorSpec,
      );
    });
    if (glassMode()) {
      const quickLine = quickGlassLine();
      for (const key of ["w", "h"]) {
        const input = editor.querySelector(
          `#quick-${key}, [data-mapfre-field="${key}"]`,
        );
        if (input) setDimension(input, quickLine[key], quickLine.vectorSpec);
      }
    }
    targetSummary();
    editor.querySelector(".qv-gallery")?.addEventListener("toggle", (e) => {
      if (e.target.open && !e.target.querySelector("button")) showGallery();
    });
    editor.addEventListener("focusin", (e) => {
      const row = e.target.closest(".quote-line");
      if (row) {
        selectedVectorLine = draft.lines[Number(row.dataset.line)];
        targetSummary();
      }
    });
    if (glassMode()) warnVector(quickGlassLine());
    else draft.lines.forEach(warnVector);
    window.VSStock?.watch(
      editor,
      () => {
        const rows = glassMode()
          ? [[editor.querySelector("#quick-result"), quickGlassLine()]]
          : Array.from(
              editor.querySelectorAll(".quote-line[data-line]"),
              (row) => [row, draft.lines[Number(row.dataset.line)]],
            );
        return rows.map(([row, l]) => [
          row,
          l && !isNonGlass(l) ? { ...l, glass: glassName(l) } : l,
        ]);
      },
      draft.id,
    );
    editorSnapshot = editorValues();
  }
  function quickGlassIndex() {
    return (
      draft?.lines?.findIndex((l) => !isNonGlass(l) && !l.parentAluminumId) ??
      -1
    );
  }
  function quickGlassLine() {
    const idx = quickGlassIndex();
    return idx >= 0 ? draft.lines[idx] : emptyLine();
  }
  function quickHasInput(line) {
    return Boolean(
      line.vectorSpec ||
      line.w !== "" ||
      line.h !== "" ||
      line.matricula ||
      line.tariff ||
      line.doubleGlazing ||
      VSCalculations.bluntSelected(line) ||
      VSCalculations.hasExplicitShapeSurcharges(line) ||
      (line.machining || []).length > 0 ||
      line.edgePrice ||
      (line.sides || []).length > 0 ||
      Number(line.qty) > 1,
    );
  }
  function quickHiddenNotice() {
    const idx = quickGlassIndex();
    const line = idx >= 0 ? draft.lines[idx] : null;
    const linkedGlassCount = draft.lines.filter(
      (l) => l.parentAluminumId,
    ).length;
    const extraGlassCount =
      draft.lines.filter((l) => !isNonGlass(l)).length -
      linkedGlassCount -
      (idx >= 0 ? 1 : 0);
    const nonGlassCount = draft.lines.filter(isNonGlass).length;
    const items = [];
    if (extraGlassCount > 0)
      items.push(
        `${extraGlassCount} ${extraGlassCount === 1 ? "vidrio adicional" : "vidrios adicionales"}`,
      );
    if (nonGlassCount > 0)
      items.push(
        `${nonGlassCount} ${nonGlassCount === 1 ? "partida sin vidrio" : "partidas sin vidrio"}`,
      );
    if (linkedGlassCount)
      items.push(
        `${linkedGlassCount} ${linkedGlassCount === 1 ? "vidrio vinculado" : "vidrios vinculados"} a aluminio (edición en Completo)`,
      );
    if (
      draft.lines.some(
        (item) =>
          item.distributionMode === "allocate" ||
          item.laborInputMode === "hours",
      )
    )
      items.push("mano de obra (edición en Completo)");
    if (idx === -1 && draft.lines.length > 0)
      items.push("sin línea de vidrio activa");
    if (draft.job) items.push(`parte vinculado (${draft.job})`);
    if (draft.status && draft.status !== "Borrador")
      items.push(`estado ${draft.status}`);
    if (line && (line.extraDescription?.trim() || num(line.extraAmount)))
      items.push("concepto adicional en el vidrio");
    if (
      line &&
      !line.tariff &&
      !line.doubleGlazing &&
      (line.glass || num(line.price))
    )
      items.push(
        `vidrio manual (${line.glass || `${money(num(line.price))}/m²`})`,
      );
    if (!items.length) return "";
    return `<div class="quick-hidden-notice" role="status"><p><strong>Conservado e incluido en el total:</strong> ${esc(items.join(", "))}.</p><button type="button" data-switch-full>Ir a Completo</button></div>`;
  }
  function quickPricingFields() {
    const p = pricing(draft);
    if (p.priceMode === "fixed") {
      return `<div class="quote-margin">
        <label>Tarifa de venta (€/m²)<input id="quote-fixed-price" type="text" inputmode="decimal" data-price-input value="${esc(p.fixedPrice ?? "")}"></label>
        <button type="button" id="quick-switch-margin" class="quote-inline-link">Cambiar a margen (%)</button>
      </div>`;
    }
    return `<div class="quote-margin">
      <label>Margen sobre coste del vidrio (%)<input id="quote-margin" type="text" inputmode="decimal" data-price-input value="${esc(p.margin ?? "")}"></label>
    </div>`;
  }
  function quickSync() {
    const idx = quickGlassIndex(),
      line = quickGlassLine(),
      provider = idx >= 0 ? lineProvider(line) : quickEmptyProvider,
      names = window.vidresClientNames?.() || [];
    document.querySelector("#content").innerHTML = `
      <div class="quote-toolbar"><button type="button" id="quick-close">${VSUtils.icon("volver")}<span>Volver a presupuestos</span></button></div>
      <section class="panel quick-quote-editor">
        <h2>⚡ Presupuesto rápido</h2>
        ${modeSwitchHtml()}
        <p class="quote-intro">Calcula un precio sin crear antes un parte. Empieza por las medidas y el tipo de vidrio.</p>
        ${quickHiddenNotice()}
        <section class="quote-form-section"><h3><span class="quote-step">1</span> Cliente</h3><div class="quote-fields">
          <label>Cliente (opcional)<input id="quick-client" list="quick-quote-clients" maxlength="100" value="${esc(draft.client)}"></label>
          <datalist id="quick-quote-clients">${names.map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist>
        </div>${quickClientOptionsHtml()}${customerFields()}</section>
        <section class="quote-form-section"><h3><span class="quote-step">2</span> Medidas y vidrio</h3>
        ${
          provider === "mapfre"
            ? mapfreFields(line, true)
            : `<fieldset class="quote-measure-inputs"><legend>Medidas y cantidad · datos para calcular</legend><p class="quote-field-hint">Introduce las medidas reales en ${unit()} y revisa la cantidad de piezas.</p><div class="quote-fields quote-dimensions">
          <label class="quote-key-field">Ancho (${unit()})<input id="quick-w" data-measure type="text" inputmode="decimal" value="${esc(display(line.w))}"></label>
          <label class="quote-key-field">Alto (${unit()})<input id="quick-h" data-measure type="text" inputmode="decimal" value="${esc(display(line.h))}"></label>
          <label class="quote-key-field">Cantidad<input id="quick-qty" type="number" min="1" step="1" value="${esc(line.qty || 1)}"></label>
        </div></fieldset>${vectorControls(line)}<div class="quote-fields">${tariffSelect(provider, true)}<label class="quote-key-field">Tipo de vidrio<select id="quick-glass" data-search-select="Vidrio, tarifa o precio" ${line.doubleGlazing ? "disabled" : ""}><option value="">Selecciona una tarifa</option>${glassOptionsHtml(line, provider)}</select></label>${agcModeSelectHtml(line, provider, true)}
        </div>
        <section class="quick-double">${doubleFields(line, provider)}${weightFields(line)}${line.doubleGlazing ? pieceSurchargeFields(line, provider) + surchargeFields() : supplementFields(line, provider)}</section>
        ${edgeFields(line, true)}`
        }</section>
        <section class="quote-form-section"><h3><span class="quote-step">3</span> Condiciones de cálculo</h3>${quickPricingFields()}${minimumAreaFields()}${energyFields()}</section>
        <h3 class="quote-summary-heading">Resumen del presupuesto</h3><div id="quick-result" class="quote-result quick-result">${quickResultHtml()}</div>
        ${documentFields()}<button type="button" id="quick-to-full" class="quick-upgrade-button">Añadir más partidas · Ir a Completo</button><div class="quote-toolbar"><button type="button" id="quote-cut-sheet">Hoja de corte</button><button type="button" id="quote-pdf">PDF para cliente</button><button type="button" id="quick-copy">Copiar mensaje</button><button type="button" id="quick-whatsapp">Enviar por WhatsApp</button><button type="button" class="primary" id="quick-save">Guardar como presupuesto</button></div>
      </section>${quoteList.showingAwaitingReply() ? savedPanel() : ""}`;
    initMeasures();
    if (quoteList.showingAwaitingReply()) initSavedFilters(quotes());
  }
  function quickResultHtml() {
    const idx = quickGlassIndex();
    const breakdown = details(draft);
    const result = idx >= 0 ? breakdown.lines[idx] : null;
    if (!result) return totalResult(breakdown);
    if (result.mapfre)
      return mapfreLineResult(result.mapfre) + totalResult(breakdown);
    return `${surchargeResult(result)}Medida real: ${measures(result.w, result.h)}<br>Medida aplicada: ${measures(result.aw, result.ah)}<br>Peso vidrio: ${result.weight.toFixed(2)} kg${totalResult(breakdown)}`;
  }
  function readQuickForm() {
    const idx = quickGlassIndex(),
      line = idx >= 0 ? draft.lines[idx] : emptyLine(),
      client = document.querySelector("#quick-client"),
      width = document.querySelector("#quick-w"),
      mapfreRoot = document.querySelector(".quick-quote-editor .mapfre-fields");
    if (!client || (!width && !mapfreRoot)) return;
    readMapfreIntervention();
    readMinimumArea();
    readSurchargeRules();
    readEnergyFields();
    const marginInput = document.querySelector("#quote-margin");
    if (marginInput) {
      draft.pricing ||= { ...pricing(draft) };
      if (String(draft.pricing.margin ?? "") !== marginInput.value) {
        draft.pricing.marginMode = "cost";
        draft.pricing.marginScope = "glass";
      }
      draft.pricing.margin = marginInput.value;
    }
    const fixedInput = document.querySelector("#quote-fixed-price");
    if (fixedInput) {
      draft.pricing ||= { ...pricing(draft) };
      draft.pricing.fixedPrice = fixedInput.value;
    }
    const previousClient = draft.client;
    draft.client = client.value.trim();
    if (previousClient !== draft.client) {
      const prevMode = pricing(draft).priceMode;
      const matched = clientOptions().find(
        (c) => clientNameKey(c.nombre) === clientNameKey(draft.client),
      );
      if (matched) {
        draft.clientId = matched.id || "";
        delete draft.clientSource;
      } else {
        delete draft.clientId;
        const saveCard = document.querySelector("#quick-save-client")?.checked;
        draft.clientSource = saveCard ? "quote" : "quick";
      }
      applyClientProfile();
      const quickMargin = document.querySelector(
        ".quick-quote-editor .quote-margin",
      );
      if (quickMargin && prevMode !== pricing(draft).priceMode) {
        quickMargin.outerHTML = quickPricingFields();
      } else {
        const nextMargin = document.querySelector("#quote-margin");
        if (nextMargin) nextMargin.value = pricing(draft).margin ?? "";
        const nextFixed = document.querySelector("#quote-fixed-price");
        if (nextFixed) nextFixed.value = pricing(draft).fixedPrice ?? "";
      }
      const customerBox = document.querySelector(
        ".quick-quote-editor .quote-customer",
      );
      if (customerBox) customerBox.outerHTML = customerFields();
    }
    if (mapfreRoot) {
      readMapfreFields(mapfreRoot, line);
      if (idx === -1) draft.lines.unshift(line);
      readDocumentFields();
      return;
    }
    const wasBlunt = VSCalculations.bluntSelected(line);
    const previousSources = bluntSources(
      line,
      idx >= 0 ? lineProvider(line) : quickEmptyProvider,
    );
    line.w = VSMeasureInput.read(width).cm ?? "";
    line.h = VSMeasureInput.read(document.querySelector("#quick-h")).cm ?? "";
    line.qty = document.querySelector("#quick-qty").value;
    const provider =
      document.querySelector("#quick-provider")?.value || lineProvider(line);
    if (idx >= 0) lineProviders.set(line, provider);
    else quickEmptyProvider = provider;
    const agcMode =
      document.querySelector("#quick-agc-mode")?.value ||
      lineAgcModes.get(line) ||
      quickEmptyAgcMode ||
      "mf";
    if (idx >= 0) lineAgcModes.set(line, agcMode);
    else quickEmptyAgcMode = agcMode;
    const selectedGlass = document.querySelector("#quick-glass").value;
    const tariff =
      provider === "agc"
        ? selectedGlass
          ? window.vidresTariffs.agcTariffFor(selectedGlass, agcMode)
          : null
        : regularTariffs(provider).find((item) => item.id === selectedGlass);
    if (tariff) {
      line.tariff = tariff.id;
      line.glass = tariff.name;
      line.price = tariff.price;
      if (provider === "agc") lineAgcModes.set(line, tariff.mode);
    } else if (line.tariff) {
      line.tariff = "";
      line.glass = "";
      line.price = "";
    }
    document
      .querySelectorAll(".quote-edge-panel [data-field]")
      .forEach((input) => {
        line[input.dataset.field] = input.value;
      });
    if (line.edgeMode === "tariff")
      line.edgePrice = edgeTariff(line)?.edge ?? "";
    const glassFields = document.querySelector(".quick-double");
    glassFields.querySelectorAll("[data-field]").forEach((input) => {
      const key = input.dataset.field;
      if (key === "shape" && String(line.shape) === input.value) return;
      if (
        key === "surcharge_blunt" &&
        !input.checked &&
        Number(line.shape) === 2
      ) {
        delete line.shape;
        delete line.surcharge_blunt;
        return;
      }
      if (
        (key === "mixedFaceTariffs" || key.startsWith("surcharge_")) &&
        ((input.type === "checkbox" && !input.checked && line[key] == null) ||
          (input.type === "number" &&
            (input.value === "" || input.value === "0") &&
            line[key] == null))
      )
        return;
      if (
        key === "surcharge_blunt" &&
        input.checked &&
        !line.doubleGlazing &&
        Number(line.shape) === 2 &&
        line.surcharge_blunt == null
      )
        return;
      line[key] = input.type === "checkbox" ? input.checked : input.value;
    });
    if (VSCalculations.hasExplicitShapeSurcharges(line)) delete line.shape;
    readMachiningFields(glassFields, line);
    readBluntFields(glassFields, line, provider, wasBlunt, previousSources);
    if (line.doubleGlazing) readDouble(line, provider);
    fillThickness(line);
    const thicknessInput = document.querySelector(
      '.quick-double [data-field="thickness"]',
    );
    if (thicknessInput) thicknessInput.value = line.thickness ?? "";
    line.sides = [
      ...document.querySelectorAll("[data-quick-edge]:checked"),
    ].map((input) => input.dataset.quickEdge);
    if (idx === -1 && quickHasInput(line)) {
      lineProviders.set(line, provider);
      draft.lines.unshift(line);
    }
    readDocumentFields();
  }
  function updateQuickResult() {
    readQuickForm();
    warnVector(quickGlassLine());
    const host = document.querySelector("#quick-result");
    if (host) host.innerHTML = quickResultHtml();
    window.VSStock?.update();
  }
  function normalizePhone(value) {
    let phone = String(value || "").replace(/[^+0-9]/g, "");
    phone = phone.replace(/^\+|^00/, "");
    if (/^\d{9}$/.test(phone)) phone = "34" + phone;
    return phone;
  }
  const phoneForQuote = (q) => normalizePhone(clientData(q).phone);
  let messageTarget = null,
    messageKind = "quote",
    messageFormat = "pdf",
    messagePdf = null;
  function prepareQuotePdf(q) {
    const dialog = document.querySelector("#quote-message-dialog");
    const attachment = dialog.querySelector("#quote-message-attachment");
    const share = dialog.querySelector("#quote-message-share");
    const submit = dialog.querySelector('[type="submit"]');
    const status = attachment.querySelector("[role=status]");
    share.replaceChildren();
    try {
      if (!messagePdf) {
        const host = document.createElement("section");
        renderQuoteDocument(host, q);
        messagePdf = VSQuotePDF.create(host, quotePdfName(q));
      }
      status.textContent = `Archivo: ${messagePdf.name}. Pulsa Compartir PDF y elige WhatsApp. Si abres el chat con el número indicado, adjunta el PDF descargado como documento.`;
      share.append(VSSharePDF(messagePdf, null, status));
      submit.disabled = false;
    } catch (error) {
      status.textContent = "No se pudo preparar el PDF. " + error.message;
      submit.disabled = true;
    }
  }
  function applyMessageFormat(format) {
    const dialog = document.querySelector("#quote-message-dialog");
    const formatGroup = dialog.querySelector("#quote-message-format");
    const attachment = dialog.querySelector("#quote-message-attachment");
    const share = dialog.querySelector("#quote-message-share");
    const submit = dialog.querySelector('[type="submit"]');
    messageFormat = messageKind === "quote" ? format : "text";
    const withPdf = messageKind === "quote" && messageFormat === "pdf";
    formatGroup.hidden = messageKind !== "quote";
    formatGroup.querySelectorAll("[data-message-format]").forEach((btn) => {
      btn.setAttribute(
        "aria-pressed",
        String(btn.dataset.messageFormat === messageFormat),
      );
    });
    attachment.hidden = !withPdf;
    submit.textContent = withPdf
      ? "Descargar PDF y abrir WhatsApp"
      : "Abrir WhatsApp";
    submit.classList.toggle("primary", !withPdf);
    if (withPdf && messageTarget) {
      prepareQuotePdf(messageTarget);
    } else {
      share.replaceChildren();
      submit.disabled = false;
    }
  }
  function openQuoteMessage(q, kind = "quote", options = {}) {
    if (kind === "quote") {
      const { errors } = VSCalculations.customerQuoteLines(q, details(q));
      if (errors.size) return VSUI.notice(errors.values().next().value);
    }
    messageTarget = q;
    messageKind = kind;
    messagePdf = null;
    const dialog = document.querySelector("#quote-message-dialog");
    const initialFormat =
      kind === "quote" ? (options.format === "text" ? "text" : "pdf") : "text";
    applyMessageFormat(initialFormat);
    dialog.querySelector('[name="mensaje"]').value =
      kind === "followup"
        ? `Hola${q.client && q.client !== "Sin cliente" ? " " + q.client : ""}, ¿has podido revisar el presupuesto ${q.id}? Si tienes cualquier duda, estamos a tu disposición.\n\n${config().company?.name || "Vidres Sosa"}`
        : messageQuote(q);
    const savedPhone = clientData(q).phone || "";
    const recipient = dialog.querySelector('[name="destinatario"]');
    recipient.options[0].textContent = savedPhone
      ? `Número de la ficha: ${savedPhone}`
      : "Número de la ficha · sin teléfono";
    recipient.options[0].disabled = !/^\d{7,15}$/.test(phoneForQuote(q));
    recipient.value = recipient.options[0].disabled ? "other" : "card";
    const phoneInput = dialog.querySelector('[name="telefono"]');
    phoneInput.value = "";
    phoneInput.setCustomValidity("");
    updateMessageRecipient();
    dialog.showModal();
    requestAnimationFrame(() =>
      dialog.querySelector('[name="mensaje"]').focus(),
    );
  }
  function quickMessage() {
    readQuickForm();
    return messageQuote(draft);
  }
  async function copyText(text) {
    if (navigator.clipboard?.writeText)
      await navigator.clipboard.writeText(text);
    else {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
  }
  const edgeTariff = (line) =>
    tariffs().find((t) => t.id === (line.edgeTariff || line.tariff));
  function edgeFields(line, quick = false) {
    return `<fieldset class="quote-edge-panel"><legend>Canto pulido · ${line.doubleGlazing ? "dos vidrios" : "un vidrio"}</legend><div class="quote-edge-controls"><label class="quote-edge-price">Precio del pulido<select data-field="edgeMode"><option value="manual" ${line.edgeMode !== "tariff" ? "selected" : ""}>Manual</option><option value="tariff" ${line.edgeMode === "tariff" ? "selected" : ""}>Por tarifa de vidrio</option></select></label>${
      line.edgeMode === "tariff"
        ? `<label class="quote-edge-tariff">Tarifa del canto<select data-field="edgeTariff" data-search-select="Tarifa o precio del canto"><option value="">Usar tarifa del vidrio · ${money(num(tariffs().find((t) => t.id === line.tariff)?.edge))}/ml</option>${regularTariffs()
            .filter((t) => t.edge !== "" && t.edge != null)
            .map(
              (t) =>
                `<option value="${esc(t.id)}" ${line.edgeTariff === t.id ? "selected" : ""}>${esc(t.name)} · ${money(num(t.edge))}/ml</option>`,
            )
            .join("")}</select></label>`
        : ""
    }<label class="quote-edge-price">Precio (€/ml)<input type="text" inputmode="decimal" data-price-input data-field="edgePrice" ${line.edgeMode === "tariff" ? "readonly" : ""} value="${esc(line.edgePrice ?? "")}"></label>${line.edgeMode === "tariff" && !num(line.edgePrice) ? '<p class="muted">La tarifa de vidrio seleccionada no tiene precio de pulido. Elige Manual e introduce el precio en €/ml.</p>' : ""}<div class="quote-edge-options">${[
      ["top", "Superior"],
      ["bottom", "Inferior"],
      ["left", "Izquierdo"],
      ["right", "Derecho"],
    ]
      .map(
        ([value, label]) =>
          `<label><input type="checkbox" ${quick ? "data-quick-edge" : "data-edge"}="${value}" ${(line.sides || []).includes(value) ? "checked" : ""}>${label}</label>`,
      )
      .join("")}</div></div></fieldset>`;
  }
  function supplementFields(l, provider) {
    return `${shapeAndMachiningFields(l, provider)}
    <details class="quote-supplements"><summary>Recargos por medidas</summary><label><input type="checkbox" data-field="sizeSupplement" ${l.sizeSupplement !== false ? "checked" : ""}>Aplicar automáticamente</label><p>Todos los tipos de vidrio: 20 % si algún lado supera 2,40 m. En laminado, si algún lado supera 3,21 m, se aplica el 30 %. Se suma al recargo por metraje cuando corresponda.</p></details>
    <details class="quote-supplements"><summary>Recargos por metraje</summary><label><input type="checkbox" data-field="areaSupplement" ${l.areaSupplement !== false ? "checked" : ""}>Aplicar automáticamente</label><p>Superficie real por pieza: más de 4 m², 10 %; más de 6 m², 20 %. Doble: más de 4 m², 25 %; más de 5 m², 50 %; más de 8 m², 100 %. Se aplica el tramo mayor.</p></details>`;
  }
  const materialDialog = document.querySelector("#quote-material-catalog");
  function materialNumber(field, label, value = "", required = false) {
    return `<label>${label}<input type="text" inputmode="decimal" data-price-input data-field="${field}" value="${esc(value)}" ${required ? "required" : ""}></label>`;
  }
  const materialModes = [
    ["tariff", "Tarifa de venta"],
    ["quoteMargin", "Margen general del presupuesto"],
    ["customMargin", "Margen propio"],
    ["fixed", "Precio fijo"],
  ];
  const materialModeKeys = [
    "materialSaleUnitPrice",
    "materialMargin",
    "materialMarginMode",
    "materialMarginBase",
  ];
  const materialOption = (value, label, selected, disabled = false) =>
    `<option value="${value}" ${value === selected ? "selected" : ""} ${disabled ? "disabled" : ""}>${label}</option>`;
  function materialPricingFields(line) {
    const snapshot = line.materialSnapshot;
    const mode = line.materialPricingMode;
    const distribution = `<label>¿Incluir en el precio del vidrio o mostrar por separado?
        <select data-field="extraMode">
          <option value="separate">Mostrar por separado</option>
          <option value="included" ${line.extraMode === "included" ? "selected" : ""}>Incluir en el precio del vidrio</option>
        </select>
      </label>`;
    if (!mode) {
      const overSale = line.materialMarginMode === "sale";
      return `${
        snapshot
          ? materialNumber(
              "materialSaleUnitPrice",
              `Precio de venta fijo (€/${esc(snapshot.unit)}, sin IVA) · vacío para usar el margen`,
              line.materialSaleUnitPrice,
            ) +
            '<button type="button" data-material-upgrade>Usar nuevos modos de precio</button>'
          : ""
      }${materialNumber("materialMargin", `Margen sobre ${overSale ? "venta" : "coste"} (%) · vacío sin margen`, line.materialMargin)}${distribution}`;
    }
    const group = (name, fields) =>
      `<fieldset class="quote-fields material-price-group" data-material-price-group="${name}" ${mode === name ? "" : "hidden disabled"}><legend>${name === "fixed" ? "Precio fijo" : "Margen propio"}</legend>${fields}</fieldset>`;
    return `<label>Modo de precio del material<select data-field="materialPricingMode">${materialModes
      .map(([value, label]) =>
        materialOption(
          value,
          label,
          mode,
          value === "tariff" &&
            (snapshot.salePrice ?? snapshot.listPrice) == null,
        ),
      )
      .join("")}</select></label>${
      group(
        "customMargin",
        `<label>Base del margen propio<select data-field="materialMarginBase">
        ${materialOption("cost", "Coste de compra", line.materialMarginBase || "cost")}
        ${materialOption("list", "Tarifa previa", line.materialMarginBase, snapshot.listPrice == null)}
        </select></label><label>Cómo aplicar el porcentaje<select data-field="materialMarginMode">
        ${materialOption("cost", "Incremento sobre la base", line.materialMarginMode || "cost")}
        ${materialOption("sale", "Margen sobre la venta", line.materialMarginMode)}
        </select></label>${materialNumber("materialMargin", "Margen propio (%)", line.materialMargin ?? 0, true)}`,
      ) +
      group(
        "fixed",
        materialNumber(
          "materialSaleUnitPrice",
          `Precio de venta fijo (€/${esc(snapshot.unit)}, sin IVA)`,
          line.materialSaleUnitPrice ??
            snapshot.salePrice ??
            snapshot.listPrice ??
            line.materialUnitPrice ??
            snapshot.price,
          true,
        ),
      )
    }${distribution}`;
  }
  function showMaterialMode(root) {
    const mode = root.querySelector('[data-field="materialPricingMode"]').value;
    for (const group of root.querySelectorAll("[data-material-price-group]")) {
      group.hidden = group.disabled = group.dataset.materialPriceGroup !== mode;
      if (group.disabled)
        group.querySelectorAll("[data-quote-error]").forEach(clearQuoteError);
    }
  }
  const unitSaleFormat = new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
  function materialUnitSale(result, line) {
    const { unit, barLength } = line.materialSnapshot;
    const perUnit = `${unitSaleFormat.format(result.unitSale)}/${unit}`;
    return unit === "barra" && line.materialQuantityUnit === "m"
      ? `${perUnit} · ${unitSaleFormat.format(result.unitSale / num(line.materialBarLength ?? barLength))}/m`
      : perUnit;
  }
  function materialReference(line) {
    const { materialSnapshot: snapshot } = line;
    const unitMoney = (value) => `${money(value)}/${snapshot.unit}`;
    return [
      `Coste de compra: ${unitMoney(num(line.materialUnitPrice ?? snapshot.price))}`,
      snapshot.listPrice != null
        ? `Tarifa previa: ${unitMoney(snapshot.listPrice)}`
        : "",
      snapshot.discountPercent != null
        ? `Descuento proveedor: ${snapshot.discountPercent.toLocaleString("es-ES")} % · Ahorro: ${unitMoney(snapshot.listPrice - snapshot.price)}`
        : "",
      snapshot.salePrice != null
        ? `Tarifa de venta: ${unitMoney(snapshot.salePrice)}`
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function materialResult(result, line, quote = draft) {
    const computed = line.materialPricingMode
      ? VSCalculations.materialPricing(line, pricing(quote))
      : null;
    const percent = (value) =>
      value == null
        ? "—"
        : `${value.toLocaleString("es-ES", { maximumFractionDigits: 2 })} %`;
    const summary = !line.materialPricingMode
      ? `Coste: ${money(result.cost)} · Margen añadido: ${money(result.margin)} · Venta sin IVA: ${money(result.sale)}`
      : computed
        ? [
            `PVP: ${materialUnitSale(computed, line)} sin IVA`,
            `Venta sin IVA: ${money(computed.sale)}`,
            `Con IVA (estimación de línea): ${money(computed.sale + computed.vat)}`,
            `Beneficio: ${money(computed.profit)} · ${percent(computed.percentOnSale)} sobre venta · ${percent(computed.percentOnCost)} sobre coste`,
            computed.profit < 0
              ? "Aviso: venta con pérdida"
              : computed.profit === 0
                ? "Aviso: venta a coste"
                : "",
            line.materialPricingMode === "quoteMargin"
              ? "Se actualiza con el margen general"
              : "",
            line.materialPricingMode === "customMargin"
              ? line.materialMarginBase === "list" &&
                line.materialMarginMode === "cost"
                ? "Incremento sobre tarifa"
                : "Aplica un margen propio"
              : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : "Revisa la cantidad, el precio y el margen aplicable.";
    return (
      summary +
      (line.extraMode !== "included"
        ? ""
        : result?.includedInGlass
          ? " · Incluido en el precio del vidrio"
          : result
            ? " · Sin superficie de vidrio, se muestra por separado"
            : "")
    );
  }
  function materialQuantityFields(line) {
    const { unit, barLength } = line.materialSnapshot;
    const bar = unit === "barra";
    return `${materialNumber("materialQuantity", bar ? "Cantidad" : `Cantidad (${esc(unit)})`, line.materialQuantity, true)}
      ${
        bar
          ? `<label>Unidad de cantidad<select data-field="materialQuantityUnit">
        <option value="barra">Barras</option>
        <option value="m" ${line.materialQuantityUnit === "m" ? "selected" : ""}>Metros</option>
      </select></label>${materialNumber("materialBarLength", "Largo de barra (m)", line.materialBarLength ?? barLength)}`
          : ""
      }`;
  }
  function materialMarginIssues(line, field, issue) {
    if (!field || field.matches(":disabled")) return;
    if (line.materialPricingMode === "customMargin" && !field.value.trim())
      issue(field, "Introduce el margen propio (0 % si no aplicas margen).");
    const margin = num(field.value);
    if (line.materialMarginMode === "sale" && margin >= 100)
      issue(field, "El margen sobre venta debe ser inferior al 100 %.");
    else if (margin > 10000)
      issue(field, "Introduce un margen de hasta 10.000 %.");
  }
  function materialInputIssues(line, field, issue) {
    const qty = num(line.materialQuantity);
    if (qty < 0.000001 || qty > 1000000)
      issue(
        field("materialQuantity"),
        "Introduce una cantidad entre 0,000001 y 1.000.000.",
      );
    if (line.materialSnapshot.unit === "barra") {
      const length = num(
        line.materialBarLength ?? line.materialSnapshot.barLength,
      );
      if (
        (line.materialQuantityUnit === "m" ||
          String(line.materialBarLength ?? "").trim()) &&
        (length < 0.000001 || length > 1000000)
      )
        issue(
          field("materialBarLength"),
          "Introduce un largo de barra válido en metros.",
        );
    }
    const price = field("materialUnitPrice");
    if (price && (!price.value.trim() || num(price.value) > 1e12))
      issue(price, "Introduce un precio unitario válido.");
    if (VSCalculations.materialCost(line) > 1e12)
      issue(
        field("materialQuantity"),
        "El coste de la partida supera el máximo permitido.",
      );
    const sale = field("materialSaleUnitPrice");
    if (line.materialPricingMode === "fixed" && !sale.value.trim())
      issue(sale, "Introduce un precio de venta fijo, incluido 0 si procede.");
    if (
      sale &&
      !sale.matches(":disabled") &&
      (num(sale.value) > 1e12 || VSCalculations.materialFixedSale(line) > 1e12)
    )
      issue(
        sale,
        "El precio de venta o el total de la partida supera el máximo permitido.",
      );
  }
  function openMaterialCatalog() {
    const dialog = materialDialog;
    const quote = draft;
    const form = dialog.querySelector("#quote-material-form");
    const picker = form.querySelector("[data-material-picker]");
    const supplierFilter = form.querySelector("#quote-material-supplier");
    const categoryFilter = form.querySelector("#quote-material-category");
    const option = (value) =>
      `<option value="${esc(value)}">${esc(value)}</option>`;
    const filterOptions = (values) =>
      [...new Set(values.filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "es"))
        .map(option)
        .join("");
    const offerHost = form.querySelector("[data-material-offer]");
    const fields = form.querySelector("[data-material-quantity]");
    const submit = form.querySelector("[data-material-submit]");
    const notice = dialog.querySelector("[data-material-notice]");
    const create = dialog.querySelector("[data-material-create]");
    let items;
    let product;
    let snapshot;
    let modeEdited = false;
    const field = (name) => fields.querySelector(`[data-field="${name}"]`);
    const selectedOffer = () =>
      product.offers.find(
        (offer) => offer.id === offerHost.querySelector("select").value,
      );
    function readLine() {
      const line = {
        kind: "material",
        description: product.name,
        materialSnapshot: snapshot,
      };
      fields
        .querySelectorAll("[data-field]:not(:disabled)")
        .forEach((input) => {
          line[input.dataset.field] = input.value.trim();
        });
      return line;
    }
    function preview() {
      const host = fields.querySelector("[data-material-quote-preview]");
      if (!host) return;
      const line = readLine();
      if (!line.materialQuantity) {
        const unit = VSCalculations.materialPricing(
          { ...line, materialQuantity: 1 },
          pricing(quote),
        );
        host.textContent = unit
          ? `PVP: ${materialUnitSale(unit, line)} sin IVA. Introduce la cantidad para calcular el total.`
          : "Revisa el precio y el margen aplicable.";
        return;
      }
      host.textContent = materialResult(null, line, quote);
    }
    function renderSelectedOffer(previous = {}) {
      const offer = selectedOffer();
      snapshot = {
        productId: product.id,
        offerId: offer.id,
        name: product.name,
        supplier: VSCatalog.supplierLabel(offer),
        ...(offer.supplierId ? { supplierId: offer.supplierId } : {}),
        ...(offer.reference || product.reference
          ? { reference: offer.reference || product.reference }
          : {}),
        price: num(offer.price),
        ...(offer.listPrice != null ? { listPrice: num(offer.listPrice) } : {}),
        ...(offer.discountPercent != null
          ? { discountPercent: num(offer.discountPercent) }
          : {}),
        ...(offer.priceInputMode === "net" ? { priceInputMode: "net" } : {}),
        ...(product.salePrice != null
          ? { salePrice: num(product.salePrice) }
          : {}),
        unit: product.unit,
        ...(num(product.barLength)
          ? { barLength: num(product.barLength) }
          : {}),
      };
      const next = {
        materialSnapshot: snapshot,
        materialQuantity: previous.materialQuantity,
        materialQuantityUnit: previous.materialQuantityUnit,
        materialBarLength: previous.materialBarLength,
        extraMode: previous.extraMode ?? quote.materialExtraMode,
        ...VSCalculations.defaultMaterialPricing(
          snapshot,
          pricing(quote),
          config(),
        ),
      };
      if (
        modeEdited &&
        (previous.materialPricingMode !== "tariff" ||
          (snapshot.salePrice ?? snapshot.listPrice) != null)
      ) {
        for (const key of ["materialPricingMode", ...materialModeKeys]) {
          delete next[key];
          if (previous[key] != null) next[key] = previous[key];
        }
        if (next.materialMarginBase === "list" && snapshot.listPrice == null)
          next.materialMarginBase = "cost";
      }
      fields.innerHTML =
        materialQuantityFields(next) +
        materialPricingFields(next) +
        `<p class="muted">${esc(materialReference(next))}</p><p data-material-quote-preview aria-live="polite"></p>`;
      preview();
    }
    function renderOffer() {
      if (!product) {
        offerHost.replaceChildren();
        fields.replaceChildren();
        submit.hidden = true;
        return;
      }
      const preferred = VSCatalog.defaultOffer(product);
      offerHost.innerHTML = `<label>Oferta del proveedor<select id="quote-material-offer">${product.offers
        .map(
          (offer) =>
            `<option value="${esc(offer.id)}" ${offer.id === preferred.id ? "selected" : ""}>${esc(VSCatalog.supplierLabel(offer))} · ${esc(VSCatalog.priceLabel(product, offer))}${offer.date ? " · " + esc(offer.date) : ""}</option>`,
        )
        .join("")}</select></label>`;
      modeEdited = false;
      renderSelectedOffer();
      submit.hidden = false;
    }
    function renderMaterialCatalog(selectedId = "") {
      const aramar = VSAramarCatalog.supplier(
        VSStorage.read(VSStorage.keys.proveedores, []),
      );
      const saved = VSCatalog.products();
      const catalog =
        supplierFilter.value === aramar.name
          ? VSAramarCatalog.merge(saved, aramar)
          : saved;
      for (const [select, empty, values] of [
        [
          supplierFilter,
          "Todos los proveedores",
          [
            aramar.name,
            ...catalog.flatMap((item) =>
              item.offers.map(VSCatalog.supplierLabel),
            ),
          ],
        ],
        [
          categoryFilter,
          "Todas las categorías",
          catalog.map((item) => item.category),
        ],
      ]) {
        const previous = select.value;
        select.innerHTML =
          `<option value="">${empty}</option>` + filterOptions(values);
        select.value = values.includes(previous) ? previous : "";
      }
      items = catalog
        .filter(
          (item) =>
            !categoryFilter.value || item.category === categoryFilter.value,
        )
        .map((item) =>
          supplierFilter.value
            ? {
                ...item,
                offers: item.offers.filter(
                  (offer) =>
                    VSCatalog.supplierLabel(offer) === supplierFilter.value,
                ),
              }
            : item,
        )
        .filter((item) => item.offers.length)
        .sort((a, b) => a.name.localeCompare(b.name, "es"));
      product = items.find((item) => item.id === selectedId);
      picker.innerHTML = items.length
        ? `<label>Producto<select data-search-select="Buscar producto, categoría o proveedor" id="quote-material-product">
        <option value="" hidden>Selecciona un producto</option>
        ${items.map((item) => `<option value="${esc(item.id)}" data-search-detail="${esc([item.category, ...new Set(item.offers.map(VSCatalog.supplierLabel))].join(" · "))}" data-search-text="${esc([item.reference, VSAramarCatalog.row(item.id)?.f, VSAramarCatalog.prices(VSAramarCatalog.row(item.id)?.n, ...item.offers.flatMap((o) => [o.price, o.listPrice]))].join(" "))}" ${item.id === selectedId ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
      </select></label>`
        : `<p class="muted">${catalog.length ? "No hay materiales para estos filtros." : "El catálogo está vacío. Crea un producto para añadirlo al presupuesto."}</p>`;
      VSSelectSearch.init(picker);
      renderOffer();
    }
    supplierFilter.value = categoryFilter.value = "";
    supplierFilter.onchange = categoryFilter.onchange = async () => {
      if (VSAramarCatalog.isSupplier(supplierFilter.value)) {
        try {
          await VSAramarCatalog.load();
        } catch (error) {
          notice.textContent = error.message;
          return;
        }
      }
      notice.textContent = "";
      renderMaterialCatalog();
    };
    picker.onchange = (event) => {
      product = items.find((item) => item.id === event.target.value);
      renderOffer();
      notice.textContent = "";
      field("materialQuantity")?.focus();
    };
    offerHost.onchange = () => renderSelectedOffer(readLine());
    fields.oninput = (event) => {
      if (event.target.dataset.field === "materialPricingMode")
        showMaterialMode(fields);
      if (
        ["materialPricingMode", ...materialModeKeys].includes(
          event.target.dataset.field,
        )
      )
        modeEdited = true;
      preview();
    };
    form.onsubmit = VSForms.guard((event) => {
      if (!product || draft !== quote) return;
      const line = readLine();
      let error;
      const issue = (input, message) => {
        error ||= { input, message };
      };
      for (const input of fields.querySelectorAll(
        "input[data-price-input]:not(:disabled)",
      )) {
        const message = priceError(input);
        if (message) issue(input, message);
      }
      materialInputIssues(line, field, issue);
      materialMarginIssues(line, field("materialMargin"), issue);
      if (!VSCalculations.materialPricing(line, pricing(quote)))
        issue(
          field("materialPricingMode"),
          "Revisa los valores del modo de precio.",
        );
      if (error) {
        notice.textContent = error.message;
        error.input.focus();
        return;
      }
      quote.materialExtraMode = line.extraMode;
      quote.lines.push({ ...line, id: crypto.randomUUID() });
      dropEmptyGlass();
      sync();
      if (event.submitter?.value === "keep") {
        notice.textContent = `${line.description} añadido al presupuesto.`;
        renderMaterialCatalog();
        picker.querySelector("button")?.focus();
      } else dialog.close();
    });
    notice.textContent = "";
    create.closest("details").open = false;
    VSCatalog.bindQuickProduct(create, {
      prefix: "quote-new-material",
      onSave(item) {
        if (draft !== quote || !dialog.open) return;
        create.closest("details").open = false;
        supplierFilter.value = categoryFilter.value = "";
        renderMaterialCatalog(item.id);
        field("materialQuantity").focus();
      },
    });
    renderMaterialCatalog();
    dialog.showModal();
    (
      picker.querySelector("button") ||
      create.closest("details").querySelector("summary")
    ).focus();
  }
  materialDialog?.addEventListener("close", () => {
    document
      .querySelector("#quote-add-material")
      ?.focus({ preventScroll: true });
  });
  materialDialog?.addEventListener("cancel", (event) => {
    if (materialDialog.querySelector("[data-saving]")) event.preventDefault();
  });
  materialDialog
    ?.querySelector("[data-material-close]")
    .addEventListener("click", () => {
      if (!materialDialog.querySelector("[data-saving]"))
        materialDialog.close();
    });
  function quoteLineRows(breakdown, firstGlass, measures) {
    const projection = VSCalculations.customerQuoteLines(draft, breakdown);
    const { parents, children } = projection;
    const render = (i) =>
      row(
        draft.lines[i],
        i,
        breakdown.lines[i],
        i === firstGlass ? measures : "",
        parents.get(i),
        projection,
      );
    return draft.lines
      .map((_, i) =>
        children.has(i)
          ? ""
          : render(i) + (parents.get(i)?.glass.map(render).join("") || ""),
      )
      .join("");
  }
  function aluminumLinkControls(index, group) {
    const enabled = Boolean(group?.glass.length);
    const toggle = `<label class="quote-aluminum-glass-toggle"><input type="checkbox" role="switch" data-aluminum-glass-toggle="${index}" ${enabled ? "checked" : ""}><span>Añadir vidrio por tarifa</span></label>`;
    if (!enabled) return toggle;
    const candidates = draft.lines.flatMap((line, i) =>
      line.kind == null && !line.parentAluminumId && !mapfre.isLine(line)
        ? [
            `<option value="${i}">${esc(`Partida ${i + 1} · ${glassName(line) || "Vidrio"} · ${measures(num(line.w), num(line.h))}`)}</option>`,
          ]
        : [],
    );
    return (
      toggle +
      `<div class="quote-aluminum-links">
      <button type="button" data-add-aluminum-glass="${index}">${aluminumEditorActive() ? "+ Otro vidrio" : "Añadir vidrio a esta partida"}</button>
      ${candidates.length ? `<div class="quote-aluminum-link-picker"><label>Vidrio existente<select data-aluminum-glass-picker><option value="">Selecciona un vidrio</option>${candidates.join("")}</select></label><button type="button" data-link-aluminum-glass="${index}">Vincular vidrio</button></div>` : ""}
      ${aluminumEditorActive() ? "" : `<small>${esc(aluminumMapfreWarning)}</small>${group ? `<strong data-aluminum-total>Total integrado sin IVA: ${money(group.customerSale)}</strong><small>El precio del grupo incluye los conceptos adicionales y el recargo energético de sus vidrios.</small>` : ""}`}
    </div>`
    );
  }
  function linkGlass(parent, glass) {
    parent.id ??= crypto.randomUUID();
    glass.parentAluminumId = parent.id;
    if (!draft.lines.includes(glass)) draft.lines.push(glass);
    editLinkedGlass(glass);
  }
  function emptyLinkedGlass(line) {
    return (
      isEmptyGlass(
        { ...line, parentAluminumId: null },
        draft.lines.indexOf(line),
      ) &&
      !num(line.shape) &&
      !num(line.thickness) &&
      !line.drawing &&
      !Object.keys(line).some((k) => k.startsWith("surcharge_") && line[k])
    );
  }
  async function toggleLinkedGlass(input) {
    fromForm();
    const active = draft;
    const parent = draft.lines[Number(input.dataset.aluminumGlassToggle)];
    if (parent?.kind !== "aluminum") return;
    const children = parent.id
      ? draft.lines.filter((l) => l.parentAluminumId === parent.id)
      : [];
    if (input.checked) {
      if (!children.length) linkGlass(parent, emptyLine());
      return;
    }
    let action = "remove";
    if (!children.every(emptyLinkedGlass)) {
      input.checked = true;
      action = await chooseAluminumRemoval(children.length, true);
      if (
        draft !== active ||
        !input.isConnected ||
        !["keep", "remove"].includes(action)
      )
        return;
    }
    if (action === "keep")
      for (const child of children) delete child.parentAluminumId;
    else draft.lines = draft.lines.filter((l) => !children.includes(l));
    sync();
    document
      .querySelector(
        `[data-aluminum-glass-toggle="${draft.lines.indexOf(parent)}"]`,
      )
      ?.focus();
  }
  function chooseAluminumRemoval(count, onlyGlass = false) {
    const dialog = document.createElement("dialog");
    dialog.className = "quote-aluminum-removal";
    dialog.setAttribute("aria-labelledby", "quote-remove-aluminum-title");
    dialog.innerHTML = `<form method="dialog">
      <h2 id="quote-remove-aluminum-title">${onlyGlass ? "Desactivar vidrio por tarifa" : "Eliminar partida de aluminio"}</h2>
      <p>La partida tiene ${count} ${count === 1 ? "vidrio vinculado" : "vidrios vinculados"}. Elige qué hacer con ellos.</p>
      <div class="vs-question-actions">
        <button value="cancel" autofocus>Cancelar</button>
        <button value="keep">Dejar los vidrios independientes</button>
        <button value="remove">Eliminar también los vidrios</button>
      </div>
    </form>`;
    document.body.append(dialog);
    return new Promise((resolve) => {
      dialog.addEventListener(
        "close",
        () => {
          dialog.remove();
          resolve(dialog.returnValue);
        },
        { once: true },
      );
      dialog.showModal();
    });
  }
  function editLinkedGlass(line) {
    if (aluminumEditorActive())
      compactLine =
        draft.lines.find(
          (item) =>
            item.kind === "aluminum" &&
            item.id &&
            item.id === line.parentAluminumId,
        ) || line;
    sync();
    const index = draft.lines.indexOf(line);
    document
      .querySelector(`.quote-line[data-line="${index}"] [data-field="w"]`)
      ?.focus();
  }
  function laborTargetLabel(line, index, projection) {
    const name =
      line.kind === "aluminum"
        ? (line.description || "Aluminio") +
          (projection.parents.has(index) ? " · con vidrios vinculados" : "")
        : glassName(line) || "Vidrio";
    return `Partida ${index + 1} · ${name}`;
  }
  function laborResult(line, index, projection) {
    const total =
      line.laborInputMode === "hours" && line.amount !== ""
        ? `<strong>Importe sin IVA: ${money(line.amount)}</strong>`
        : "";
    const error = projection.errors.get(index);
    return (
      total +
      (error ? `<p class="quote-validation-error">${esc(error)}</p>` : "")
    );
  }
  function laborControls(line, index, projection) {
    const hours = line.laborInputMode === "hours";
    const distributing = line.distributionMode === "allocate";
    const selected = line.distributionTargetIds || [];
    const targets = draft.lines.flatMap((item, target) =>
      VSCalculations.isLaborTarget(item) ? [{ item, target }] : [],
    );
    const available = new Set(targets.map(({ item }) => item.id));
    const unavailable = selected.filter((id) => !available.has(id));
    return `<div class="quote-fields">
      <label>Cálculo del importe<select data-labor-mode><option value="amount">Importe directo</option><option value="hours" ${hours ? "selected" : ""}>Horas × tarifa</option></select></label>
      ${
        hours
          ? `<label>Horas<input type="text" inputmode="decimal" data-labor-hours value="${esc(line.laborHours ?? "")}"></label>
          <label>Tarifa por hora (€ sin IVA)<input type="text" inputmode="decimal" data-labor-rate value="${esc(line.laborHourlyRate ?? "")}"></label>`
          : `<label>Importe de la partida (€ sin IVA)<input type="text" inputmode="decimal" data-price-input data-field="amount" value="${esc(line.amount ?? "")}"></label>`
      }
      <label>Presentación al cliente<select data-labor-distribution><option value="separate">Partida aparte</option>
        <option value="allocate" ${distributing ? "selected" : ""} ${!targets.length && !distributing ? "disabled" : ""}>Repartir por partidas (aluminio / vidrio)</option></select></label>
      </div>${!targets.length && !distributing ? '<p class="muted">Añade una partida de aluminio o un vidrio independiente para repartir.</p>' : ""}
      ${
        distributing
          ? `<fieldset class="quote-labor-targets"><legend>Partidas que incluyen la mano de obra</legend>
      ${targets
        .map(
          ({ item, target }) =>
            `<label><input type="checkbox" data-labor-target="${target}" ${selected.includes(item.id) ? "checked" : ""}><span data-labor-label="${target}">${esc(laborTargetLabel(item, target, projection))}</span><strong data-labor-share="${target}">${laborShare(projection, index, target)}</strong></label>`,
        )
        .join("")}
      ${unavailable
        .map(
          (id) =>
            `<label><input type="checkbox" data-labor-unavailable="${esc(id)}" checked> Partida ya no disponible. Desmarca esta selección.</label>`,
        )
        .join("")}</fieldset>`
          : ""
      }
      <div class="quote-labor-result" role="status">${laborResult(line, index, projection)}</div>`;
  }
  function laborShare(projection, index, target) {
    const cents = projection.allocations.get(index)?.get(target);
    return cents === undefined ? "" : money(cents / 100);
  }
  function readLaborFields(el, line) {
    line.description = el.querySelector('[data-field="description"]').value;
    const hours = el.querySelector("[data-labor-hours]");
    if (hours) {
      line.laborHours = hours.value;
      line.laborHourlyRate = el.querySelector("[data-labor-rate]").value;
      line.amount =
        VSCalculations.laborAmount(line.laborHours, line.laborHourlyRate) ?? "";
    } else {
      const amount = el.querySelector('[data-field="amount"]').value;
      line.amount =
        VSCalculations.hasLaborFields(line) &&
        amount.trim() &&
        !VSUtils.priceError(amount)
          ? num(amount)
          : amount;
    }
    if (line.distributionMode !== "allocate") return;
    line.distributionTargetIds = [
      ...[...el.querySelectorAll("[data-labor-target]:checked")].map(
        (input) => {
          const target = draft.lines[Number(input.dataset.laborTarget)];
          return (target.id ??= crypto.randomUUID());
        },
      ),
      ...[...el.querySelectorAll("[data-labor-unavailable]:checked")].map(
        (input) => input.dataset.laborUnavailable,
      ),
    ];
  }
  function vectorControls(line) {
    return `<div class="qv-actions"><small class="qv-warning" role="status"></small>${line.vectorSpec ? drawingHtml(line) : ""}<button type="button" data-vector-edit>${line.vectorSpec ? "Editar croquis" : line.kind === "aluminum" ? "Dibujar ventana / puerta aluminio" : "Dibujar croquis vidrio / espejo"}</button>${line.vectorSpec ? '<button type="button" data-vector-remove>Quitar croquis</button>' : ""}</div>`;
  }
  function frameNote(params) {
    const color = VSQuoteVector.frameColor(params);
    return (
      "Color marco: " +
      color.name +
      " (" +
      color.code +
      ")" +
      (params.frameFinish
        ? " · " + VSQuoteVector.FINISHES[params.frameFinish]
        : "")
    );
  }
  function previousNote(line) {
    return line.vectorSpec && !brokenVector(line)
      ? frameNote(line.vectorSpec.params)
      : "";
  }
  function aluminumDescription(line, params) {
    const note = frameNote(params),
      previous = previousNote(line);
    const lines = (line.description || "").split("\n");
    const i = lines.lastIndexOf(previous);
    if (previous && i >= 0) lines.splice(i, 1);
    if (!lines.includes(note)) lines.push(note);
    return lines.filter((s, i) => s || i !== 0).join("\n");
  }
  async function removeColor(line) {
    if (line.kind !== "aluminum") return true;
    const note = previousNote(line),
      lines = (line.description || "").split("\n");
    const i = lines.lastIndexOf(note);
    if (!note || i < 0) return true;
    const action = await chooseVector(note, [
      ["keep", "Conservar en la descripción"],
      ["remove", "Retirar esta nota"],
    ]);
    if (action === "remove") {
      lines.splice(i, 1);
      line.description = lines.join("\n");
    }
    return !!action;
  }
  function emptyAluminum() {
    return {
      kind: "aluminum",
      id: crypto.randomUUID(),
      description: "",
      amount: "",
      aluminumMargin: 0,
    };
  }
  async function editVector(button) {
    if (uploadingDrawing)
      return VSUI.notice("Espera a que termine de cargar la imagen.");
    const original = draft,
      listing = !editorOpen;
    let family = button.dataset.draw;
    if (listing) {
      family = await chooseVector(
        "Nuevo con croquis",
        Object.entries(families).map(([id, [label]]) => [id, label]),
      );
      if (!family || draft !== original) return;
    } else if (editorValues() !== editorSnapshot) {
      if (glassMode()) readQuickForm();
      else fromForm(true);
    }
    const alu = family === "aluminum";
    const lines = listing ? [] : draft.lines;
    let line;
    if (family) {
      const choices = lines.filter((l) => compatible(l, alu));
      const preferred = listing ? null : preferredLine();
      line = choices.includes(preferred)
        ? preferred
        : choices.find((l) => isEmptyGlass(l, lines.indexOf(l)));
      if (!line && choices.length === 1 && !choices[0].vectorSpec)
        line = choices[0];
      if (!line && choices.length) {
        const target = await chooseVector("Destino del croquis", [
          ...choices.map((l) => [
            lines.indexOf(l),
            vectorTitle(l, lines.indexOf(l)),
          ]),
          ["new", "Nueva partida"],
        ]);
        if (!target) return;
        if (target !== "new") line = lines[Number(target)];
      }
    } else
      line =
        lines[
          button.dataset.galleryEdit ??
            (glassMode()
              ? quickGlassIndex()
              : button.closest(".quote-line")?.dataset.line)
        ];
    const freshLine = !line;
    if (!line) line = alu ? emptyAluminum() : emptyLine();
    if (mapfre.isLine(line) || (isNonGlass(line) && line.kind !== "aluminum"))
      return;
    let replace = false;
    if (family && line.vectorSpec && line.vectorSpec.family !== family) {
      const decision = await chooseVector(
        "Esta partida ya tiene otro croquis",
        [
          ["new", "Crear otra partida"],
          ["replace", "Sustituir el croquis de esta partida"],
        ],
      );
      if (!decision) return;
      if (decision === "new") line = emptyLine();
      else replace = true;
    }
    const adding = freshLine || !lines.includes(line);
    const stillActive = () =>
      draft === original &&
      listing === !editorOpen &&
      window.vidresQuotePage === "presupuestos" &&
      (adding || draft.lines.includes(line));
    if (!stillActive()) return;
    const copy = structuredClone(line);
    if (replace || brokenVector(line)) delete copy.vectorSpec;
    const checkSize = (spec) => {
      const bytes = (s) => new TextEncoder().encode(JSON.stringify(s)).length;
      if (
        bytes(spec) > 8000 ||
        lines.reduce(
          (n, l) =>
            n +
            (l === line
              ? 0
              : l.vectorSpec
                ? bytes(l.vectorSpec)
                : l.drawing?.length || 0),
          bytes(spec),
        ) > 350000
      )
        throw Error(
          "Demasiados dibujos. Divide el presupuesto o reduce las imágenes.",
        );
      if (adding && lines.filter((l) => l.kind !== "material").length >= 200)
        throw Error("Se ha alcanzado el límite de partidas.");
      if (
        line.kind === "aluminum" &&
        aluminumDescription(line, spec.params).length > 3000
      )
        throw Error(
          "La descripción con el color supera 3000 caracteres. Acorta el texto o cambia el acabado.",
        );
    };
    const result = button.hasAttribute("data-vector-remove")
      ? { vectorSpec: null }
      : await VSQuoteVectorUI.open(copy, {
          template: families[family]?.[1],
          conflict: copy.vectorSpec && conflict(line),
          checkSize,
          modeHint:
            !listing && glassMode()
              ? line.kind
                ? "Al aplicar pasarás a Aluminio + Vidrio."
                : (!adding && line !== quickGlassLine()) ||
                    (adding && quickGlassIndex() >= 0)
                  ? "Al aplicar pasarás a Completo."
                  : ""
              : "",
        });
    if (!result || !stillActive()) return;
    if (result.vectorSpec) {
      if (
        line.drawing &&
        !(await VSUI.confirm("¿Sustituir la imagen por el croquis?"))
      )
        return;
      if (!stillActive()) return;
      if (line.kind === "aluminum") {
        const note = frameNote(result.vectorSpec.params);
        const custom = (line.description || "")
          .split("\n")
          .find(
            (t) =>
              /^\s*Color marco:/i.test(t) &&
              t !== previousNote(line) &&
              t !== note,
          );
        if (custom) {
          const action = await chooseVector(custom, [
            ["both", "Conservar y añadir " + note],
            ["keep", "Conservar solo el texto manual"],
          ]);
          if (!action || !stillActive()) return;
          if (action === "both")
            line.description = aluminumDescription(
              line,
              result.vectorSpec.params,
            );
        } else
          line.description = aluminumDescription(
            line,
            result.vectorSpec.params,
          );
      } else {
        line.w = result.wCm;
        line.h = result.hCm;
      }
      delete line.drawing;
      line.vectorSpec = result.vectorSpec;
      if (listing) {
        setEditor({ ...fresh(), lines: [line] });
        if (alu) editorMode = "aluminum";
      } else if (adding) {
        if (glassMode() && !line.kind)
          lineProviders.set(line, quickEmptyProvider);
        draft.lines.push(line);
        if (
          line.kind === "aluminum" &&
          lines.length === 2 &&
          isEmptyGlass(lines[0], 0)
        )
          dropEmptyGlass();
      }
    } else {
      if (!(await removeColor(line)) || !stillActive()) return;
      delete line.vectorSpec;
    }
    VSQuotePDF.invalidate();
    revealVector(line);
  }
  function glassMeasureFields(l) {
    return `<fieldset class="quote-measure-inputs"><legend>Medidas y cantidad · datos para calcular</legend><p class="quote-field-hint">Introduce las medidas reales en ${unit()} y revisa la cantidad de piezas.</p><div class="quote-fields quote-dimensions">${[
      ["w", "Ancho real (" + unit() + ")", display(l.w)],
      ["h", "Alto real (" + unit() + ")", display(l.h)],
      ["qty", "Cantidad", l.qty ?? 1],
    ]
      .map(
        ([k, label, v]) =>
          `<label class="quote-key-field">${label}<input ${k === "qty" ? 'type="number" min="1" step="1"' : 'data-measure type="text" inputmode="decimal"'} data-field="${k}" value="${esc(v)}"></label>`,
      )
      .join("")}</div></fieldset>`;
  }
  function glassTariffFields(l, provider) {
    return `<div class="quote-fields quote-glass-fields">${tariffSelect(provider, false, Boolean(l.parentAluminumId))}<label class="quote-key-field">Tarifa de vidrio<select data-field="tariff" data-search-select="Vidrio, tarifa o precio" ${l.doubleGlazing ? "disabled" : ""}><option value="">Sin tarifa · precio manual</option>${glassOptionsHtml(l, provider)}</select></label>${agcModeSelectHtml(l, provider, false)}<label class="quote-key-field">Tipo de vidrio<input data-field="glass" ${l.doubleGlazing ? "readonly" : ""} value="${esc(glassName(l))}"></label><label class="quote-key-field">Precio vidrio (€/m², editable sin tarifa)<input type="text" inputmode="decimal" data-price-input data-field="price" ${l.doubleGlazing ? "readonly" : ""} value="${esc(l.price)}"></label></div>`;
  }
  function glassOptions(l, i, provider, includeDouble = true) {
    return `${includeDouble ? doubleFields(l, provider) : ""}${weightFields(l)}${l.doubleGlazing ? pieceSurchargeFields(l, provider) + (i === draft.lines.findIndex((line) => line.doubleGlazing) ? surchargeFields() : "") : supplementFields(l, provider)}${edgeFields(l)}<div class="quote-fields quote-extras"><h4>Concepto adicional (opcional)</h4><label>Descripción del concepto adicional<input data-field="extraDescription" maxlength="160" placeholder="Ej.: montaje, transporte, herrajes" value="${esc(l.extraDescription || "")}"></label><label>Coste adicional (€ por toda esta línea)<input type="text" inputmode="decimal" data-price-input data-field="extraAmount" value="${esc(l.extraAmount ?? "")}"></label><label>Presentación al cliente<select data-field="extraMode"><option value="description" ${l.extraMode === "description" ? "selected" : ""}>Mostrar descripción debajo del vidrio, con el precio incluido</option><option value="included" ${!["description", "separate"].includes(l.extraMode) ? "selected" : ""}>Solo uso interno, con el precio incluido</option><option value="separate" ${l.extraMode === "separate" ? "selected" : ""}>Como concepto separado</option></select></label></div>`;
  }
  function row(l, i, a, measuresPanel, group, projection) {
    if (l.kind === "aluminum") {
      const compact = aluminumEditorActive();
      const sale = `<div class="quote-aluminum-result">${aluminumSaleText(a.sale)}</div>`;
      return `<div class="quote-line quote-aluminum" data-line="${i}"><div class="quote-line-head"><strong>Partida ${i + 1} · Aluminio con dibujo</strong><button type="button" data-remove="${i}">Eliminar</button></div>
      ${vectorControls(l)}${compact ? "" : "<p>El dibujo recortado se muestra en el PDF del cliente. Sube el dibujo sin precios ni datos de fábrica.</p>"}
      ${l.vectorSpec ? "" : drawingHtml(l)}<label>${compact ? "Dibujo (hasta 8 MB)" : "Dibujo recortado (JPG, PNG o WebP, máximo 8 MB)"}<input type="file" accept="image/jpeg,image/png,image/webp" data-aluminum-upload></label>${l.drawing ? `<button type="button" data-remove-drawing="${i}">Quitar dibujo</button>` : ""}
      <div class="quote-fields${compact ? " quote-compact-aluminum-fields" : ""}"><label${compact ? ' class="quote-compact-aluminum-description"' : ""}>Descripción para el cliente<textarea data-field="description" maxlength="3000" rows="${compact ? 2 : 4}" placeholder="Puerta de aluminio, dos hojas, acabado blanco…">${esc(l.description || "")}</textarea></label><label>${compact ? "Coste sin IVA (€)" : "Coste de fábrica (€ sin IVA, por toda la línea)"}<input type="text" inputmode="decimal" data-price-input data-field="amount" value="${esc(l.amount ?? "")}"></label><label>${compact ? "Margen (%)" : "Incremento sobre coste de aluminio (%)"}<input type="number" min="0" max="10000" step="0.01" data-field="aluminumMargin" value="${esc(l.aluminumMargin ?? 0)}"></label>${compact ? sale : ""}</div>${compact ? "" : sale}${aluminumLinkControls(i, group)}</div>`;
    }
    if (l.kind === "material") {
      const costFields = l.materialSnapshot
        ? materialQuantityFields(l) +
          materialNumber(
            "materialUnitPrice",
            `Precio de compra (€/${esc(l.materialSnapshot.unit)}, sin IVA)`,
            l.materialUnitPrice ?? l.materialSnapshot.price,
            true,
          )
        : materialNumber("amount", "Coste de la partida (€ sin IVA)", l.amount);
      return `<div class="quote-line" data-line="${i}"><div class="quote-line-head"><strong>Partida ${i + 1} · ${nonGlassTitles.material}${l.materialSnapshot ? " · " + esc(l.materialSnapshot.supplier) : ""}</strong><button type="button" data-remove="${i}">Eliminar</button></div><div class="quote-fields"><label>Descripción para el cliente<textarea data-field="description" maxlength="300" rows="2">${esc(l.description || "")}</textarea></label>${costFields}${materialPricingFields(l)}</div>${l.materialSnapshot ? '<p class="quote-material-reference muted">' + esc(materialReference(l)) + "</p>" : ""}<div class="quote-material-result">${esc(materialResult(a, l))}</div></div>`;
    }
    if (l.kind === "concept")
      return `<div class="quote-line quote-concept" data-line="${i}"><div class="quote-line-head"><strong>Partida ${i + 1} · ${nonGlassTitles.concept}</strong><button type="button" data-remove="${i}">Eliminar</button></div><label>Descripción libre<textarea data-field="description" maxlength="300" rows="2" placeholder="Ej.: montaje, reparación, transporte…">${esc(l.description || "")}</textarea></label>${laborControls(l, i, projection)}</div>`;
    const provider = lineProvider(l);
    if (provider === "mapfre") {
      return `<div class="quote-line" data-line="${i}"><div class="quote-line-head"><strong>Partida ${i + 1} · MAPFRE</strong><button type="button" data-remove="${i}">Eliminar</button></div>${measuresPanel}${mapfreFields(l)}<div class="quote-result">${mapfreLineResult(a.mapfre)}</div></div>`;
    }
    const result = `<div class="quote-result">${lineResult(a, l)}</div>`;
    const options = aluminumEditorActive()
      ? glassTariffFields(l, provider) +
        `<details data-compact-options="${i}" class="quote-measures"><summary>Más opciones</summary><div class="quote-measures-body">${glassOptions(l, i, provider)}${result}</div></details>`
      : doubleFields(l, provider) +
        glassTariffFields(l, provider) +
        glassOptions(l, i, provider, false) +
        result;
    return `<div class="quote-line${l.parentAluminumId ? " quote-aluminum-glass" : ""}" data-line="${i}"><div class="quote-line-head"><strong>Partida ${i + 1} · ${l.parentAluminumId ? "Vidrio vinculado a aluminio" : "Vidrio"}</strong>${l.parentAluminumId ? `<button type="button" data-unlink-aluminum-glass="${i}">Desvincular vidrio</button>` : ""}<button type="button" data-remove="${i}">Eliminar</button></div>${measuresPanel}${glassMeasureFields(l)}${vectorControls(l)}${options}</div>`;
  }
  function aluminumSaleText(sale) {
    return (
      (aluminumEditorActive()
        ? "Venta sin IVA: "
        : "Venta del aluminio sin IVA: ") + money(sale)
    );
  }
  function lineResult(c, line) {
    if (c.mapfre) return mapfreLineResult(c.mapfre);
    const sale = `<p class="quote-line-sale"><strong>Precio de esta partida sin IVA: ${money(c.glassSale)}</strong>${c.energySale ? `<br>Recargo energético separado sin IVA: ${money(c.energySale)}` : ""}${c.separate && c.extraSale ? `<br>Concepto separado sin IVA: ${money(c.extraSale)}` : ""}${c.includedMaterialSale ? `<br>Materiales incluidos: ${money(c.includedMaterialSale)}` : ""}${c.energySale || c.extraSale ? `<br>Total de la partida sin IVA: ${money(c.sale + (c.includedMaterialSale || 0))}` : ""}</p>`;
    return `${sale}${surchargeResult(c)}<div class="quote-line-metrics"><span>Peso vidrio: ${c.thickness ? c.weight.toFixed(2) + " kg" : "pendiente de espesor"}</span><span>Real: ${measures(c.w, c.h)} · ${c.real.toFixed(4)} m²</span><span>Aplicada: ${measures(c.aw, c.ah)} · ${c.area.toFixed(4)} m²</span><span>Canto: ${c.ml.toFixed(2)} ml × ${c.edgeParts} pieza(s) de vidrio · Unidades: ${c.qty} · Canto total: ${(c.ml * c.edgeParts * c.qty).toFixed(2)} ml</span><span>Coste de vidrio y cantos: ${money(c.total - c.energy - c.surcharge - c.supplementTotal)}</span><span>Importe del pulido: ${money(c.ml * c.edgeParts * c.qty * num(line?.edgePrice))} sin IVA</span>${pricing(draft).energyDisabled === true ? "" : c.thickness ? `<span>Recargo energético: ${money(c.energy)} sin IVA${pricing(draft).energyMode === "kg" ? ` (${c.weight.toFixed(2)} kg × ${VSUtils.energyMoney(num(pricing(draft).energy))}/kg)` : ""}</span>` : "<span>Recargo energético pendiente: indica el espesor del vidrio.</span>"}</div>`;
  }
  function totalResult(breakdown) {
    const total = breakdown.totals;
    const projection = VSCalculations.customerQuoteLines(draft, breakdown);
    const otherCosts = draft.lines
      .map((line, i) => {
        if (!isNonGlass(line)) return "";
        const group = glassMode() ? projection.parents.get(i) : null;
        const value = breakdown.lines[i];
        const label = group
          ? " · Total integrado sin IVA"
          : line.kind === "material"
            ? " · Venta sin IVA"
            : "";
        const amount =
          group?.customerSale ??
          (line.kind === "aluminum" ? value.materialCost : value.sale);
        return `<div class="quote-other-cost"><span>${esc(line.description || nonGlassTitles[line.kind])}${label}</span><strong>${money(amount)}</strong></div>`;
      })
      .join("");
    const baremo = breakdown.mapfre;
    const bluntPending = breakdown.lines.some((line) => line.blunt?.missing);
    const mapfreSummary =
      baremo &&
      (baremo.eligible || baremo.notifyTsr || baremo.incomplete || bluntPending)
        ? `<div class="quote-price-summary">
      ${baremo.eligible ? `<label><input type="checkbox" id="quote-mapfre-intervention" ${draft.mapfreIntervention !== false ? "checked" : ""}> Aplicar YYT · Intervención base MAPFRE (${money(mapfre.intervention.price)})</label><p>Desmárcala si ya se facturó en la misma intervención.</p>` : ""}
      ${baremo.notifyTsr ? '<p class="quote-surcharge-notice" role="status"><strong>Informar al TSR</strong></p>' : ""}
    </div>`
        : "";
    const pending = baremo?.incomplete
      ? "Total pendiente de completar las partidas MAPFRE."
      : bluntPending
        ? "Total pendiente de completar las puntas romas."
        : "";
    const review =
      glassMode() && projection.errors.size
        ? '<p class="quote-validation-error" role="status">Revisa la mano de obra en modo Completo antes de guardar o emitir.</p>'
        : "";
    return `${glassCostTables(breakdown, draft)}${otherCosts}${mapfreSummary}${review}<div class="quote-price-summary">${costSummary(breakdown, draft, projection)}${saleSummary(pending ? {} : total, pricing(draft).vat)}${pending ? `<p role="status">${pending}</p>` : ""}</div>`;
  }
  function fromForm(
    keepMargin = draft?.lines.some(VSCalculations.hasLaborFields),
  ) {
    if (!draft || !document.querySelector("#quote-client")) return;
    const previous = keepMargin ? "" : JSON.stringify(draft);
    readMapfreIntervention();
    readMinimumArea();
    readSurchargeRules();
    readEnergyFields();
    const previousClient = draft.client;
    draft.client = document.querySelector("#quote-client").value.trim();
    if (previousClient !== draft.client) {
      delete draft.clientId;
      draft.clientSource = "quote";
      document.querySelector("#quote-existing-client").value = "";
      VSSelectSearch.refresh(document.querySelector("#quote-existing-client"));
    }
    draft.job = document.querySelector("#quote-job").value;
    draft.status = document.querySelector("#quote-status").value;
    draft.pricing = {
      ...pricing(draft),
      margin: document.querySelector("#quote-margin").value,
      priceMode: document.querySelector("#quote-price-mode").value,
      fixedPrice: document.querySelector("#quote-fixed-price").value,
    };
    const vat = document.querySelector("#quote-compact-vat");
    if (vat?.value.trim() && !priceError(vat) && num(vat.value) <= 100)
      draft.pricing.vat = num(vat.value);
    document.querySelectorAll(".quote-line").forEach((el) => {
      if (
        aluminumEditorActive() &&
        el.closest("[data-compact-advanced], .quote-compact-card-body[hidden]")
      )
        return;
      const l = draft.lines[Number(el.dataset.line)];
      if (l.kind === "concept") {
        readLaborFields(el, l);
        return;
      }
      if (el.querySelector(".mapfre-fields")) {
        readMapfreFields(el, l);
        return;
      }
      if (l.materialPricingMode)
        for (const key of materialModeKeys)
          if (el.querySelector(`[data-field="${key}"]:disabled`)) delete l[key];
      const wasBlunt = VSCalculations.bluntSelected(l);
      const previousSources = bluntSources(l);
      let selectedAgcGroup = null;
      el.querySelectorAll("[data-field]:not(:disabled)").forEach((input) => {
        const key = input.dataset.field;
        if (key === "tariffProvider") {
          lineProviders.set(l, input.value);
          return;
        }
        if (key === "agcMode") {
          lineAgcModes.set(l, input.value);
          return;
        }
        if (key === "tariff" && lineProvider(l) === "agc") {
          selectedAgcGroup = input.value;
          return;
        }
        if (key === "materialSaleUnitPrice" && !input.value.trim()) {
          delete l[key];
          return;
        }
        if (key === "shape" && String(l.shape) === input.value) return;
        if (
          key === "surcharge_blunt" &&
          !input.checked &&
          Number(l.shape) === 2
        ) {
          delete l.shape;
          delete l.surcharge_blunt;
          return;
        }
        if (
          (key === "mixedFaceTariffs" || key.startsWith("surcharge_")) &&
          ((input.type === "checkbox" && !input.checked && l[key] == null) ||
            (input.type === "number" &&
              (input.value === "" || input.value === "0") &&
              l[key] == null))
        )
          return;
        if (
          key === "surcharge_blunt" &&
          input.checked &&
          !l.doubleGlazing &&
          Number(l.shape) === 2 &&
          l.surcharge_blunt == null
        )
          return;
        l[key] =
          input.type === "checkbox"
            ? input.checked
            : ["w", "h"].includes(key)
              ? (VSMeasureInput.read(input).cm ?? "")
              : input.value;
      });
      if (VSCalculations.hasExplicitShapeSurcharges(l)) delete l.shape;
      if (lineProvider(l) === "agc" && selectedAgcGroup !== null) {
        const resolved = selectedAgcGroup
          ? window.vidresTariffs.agcTariffFor(
              selectedAgcGroup,
              lineAgcModes.get(l) || "mf",
            )
          : null;
        l.tariff = resolved?.id || "";
        if (resolved) lineAgcModes.set(l, resolved.mode);
      }
      readMachiningFields(el, l);
      readBluntFields(el, l, lineProvider(l), wasBlunt, previousSources);
      if (l.doubleGlazing) readDouble(l);
      fillThickness(l);
      const thicknessInput = el.querySelector('[data-field="thickness"]');
      if (thicknessInput) thicknessInput.value = l.thickness ?? "";
      l.sides = [...el.querySelectorAll("[data-edge]:checked")].map(
        (x) => x.dataset.edge,
      );
    });
    if (
      !aluminumEditorActive() &&
      !keepMargin &&
      JSON.stringify(draft) !== previous
    ) {
      draft.pricing.marginMode = "cost";
      draft.pricing.marginScope = "glass";
    }
    if (previousClient !== draft.client) {
      applyClientProfile();
      document.querySelector("#quote-margin").value = draft.pricing.margin;
      document.querySelector("#quote-fixed-price").value =
        draft.pricing.fixedPrice;
      const priceMode = document.querySelector("#quote-price-mode");
      priceMode.value = draft.pricing.priceMode;
      VSSelectSearch.refresh(priceMode);
    }
    readDocumentFields();
  }
  function isEmptyGlass(line, index) {
    const blank = (v) => v == null || String(v).trim() === "";
    return (
      !line.kind &&
      !line.vectorSpec &&
      !line.parentAluminumId &&
      !isLaborDestination(line) &&
      ![
        ...document.querySelectorAll(
          `.quote-line[data-line="${index}"] [data-measure]`,
        ),
      ].some((input) => !blank(input.value)) &&
      [
        "w",
        "h",
        "matricula",
        "glass",
        "tariff",
        "price",
        "edgePrice",
        "extraDescription",
        "extraAmount",
      ].every((key) => blank(line[key])) &&
      !line.doubleGlazing &&
      !VSCalculations.bluntSelected(line) &&
      !(line.sides || []).length &&
      (blank(line.qty) || Number(line.qty) === 1)
    );
  }
  function isLaborDestination(line) {
    return Boolean(
      line.id &&
      draft.lines.some(
        (item) =>
          item.distributionMode === "allocate" &&
          item.distributionTargetIds?.includes(line.id),
      ),
    );
  }
  const allowsZeroSale = (line) =>
    (line.kind === "concept" && VSCalculations.hasLaborFields(line)) ||
    (isLaborDestination(line) &&
      String(
        (line.kind === "aluminum" ? line.amount : line.price) ?? "",
      ).trim() !== "");
  function dropEmptyGlass() {
    const lines = draft.lines.filter(
      (line, index) => !isEmptyGlass(line, index),
    );
    if (!lines.length || lines.length === draft.lines.length) return false;
    draft.lines = lines;
    return true;
  }
  const priceInputs = 'input[data-price-input], input[type="number"][min="0"]';
  const priceError = (input) =>
    input.validity.badInput
      ? "Escribe un número válido."
      : VSUtils.priceError(input.value);

  function quoteErrorControl(field) {
    return field.matches("select[data-search-select]")
      ? field.previousElementSibling?.querySelector(".select-search-trigger") ||
          field
      : field;
  }

  function clearQuoteError(field) {
    const id = field.dataset.quoteError;
    if (!id) return;
    document.getElementById(id)?.remove();
    const control = quoteErrorControl(field);
    const hints = (control.getAttribute("aria-describedby") || "")
      .split(" ")
      .filter((hint) => hint && hint !== id);
    if (hints.length) control.setAttribute("aria-describedby", hints.join(" "));
    else control.removeAttribute("aria-describedby");
    if (!field.matches("[data-measure]"))
      control.removeAttribute("aria-invalid");
    delete field.dataset.quoteError;
  }

  function showQuoteError(field, message) {
    const hint = document.createElement("small");
    hint.className = "quote-validation-error";
    hint.id = "quote-error-" + crypto.randomUUID();
    hint.textContent = message;
    const control = quoteErrorControl(field);
    control.after(hint);
    field.dataset.quoteError = hint.id;
    control.setAttribute("aria-invalid", "true");
    control.setAttribute(
      "aria-describedby",
      [control.getAttribute("aria-describedby"), hint.id]
        .filter(Boolean)
        .join(" "),
    );
  }

  function valid(print = false) {
    if (uploadingDrawing) {
      VSUI.notice("Espera a que termine de cargar el dibujo.");
      return false;
    }
    const invalid = draft.lines.find((l) => brokenVector(l) || conflict(l));
    if (invalid) {
      revealVector(invalid);
      VSUI.notice(
        "Partida " +
          (draft.lines.indexOf(invalid) + 1) +
          ": corrige o retira el croquis antes de continuar.",
      );
      return false;
    }
    const linkError = VSCalculations.aluminumLinkError(draft.lines);
    if (linkError) {
      VSUI.notice(linkError);
      return false;
    }
    const root = document.querySelector(
      glassMode() ? ".quick-quote-editor" : ".quote-editor",
    );
    root.querySelectorAll("[data-quote-error]").forEach(clearQuoteError);
    const errors = new Map();
    const issue = (field, message) => {
      if (field && !errors.has(field)) errors.set(field, message);
    };
    const limits = (field, max) => {
      if (num(field?.value) > max)
        issue(field, `Introduce un valor de hasta ${max}.`);
    };
    const p = pricing(draft);
    const labor = VSCalculations.customerQuoteLines(draft, details(draft));
    if (labor.errors.size && glassMode()) {
      VSUI.notice(
        "Revisa la mano de obra en modo Completo. " +
          labor.errors.values().next().value,
      );
      return false;
    }
    for (const [index, error] of labor.errors)
      issue(
        root.querySelector(
          index < 0
            ? "#quote-lines-title"
            : `.quote-line[data-line="${index}"] ${draft.lines[index].laborInputMode === "hours" && draft.lines[index].amount === "" ? "[data-labor-hours]" : "[data-labor-distribution]"}`,
        ) || root.querySelector("#quote-lines-title"),
        error,
      );
    const needsSalePrice = print || (draft.status || "Borrador") !== "Borrador";
    const blankGlass = (line, index) =>
      !glassMode() && isEmptyGlass(line, index);
    const hasFilledLine = draft.lines.some(
      (line, index) => !blankGlass(line, index),
    );
    if (!glassMode() && !aluminumEditorActive() && !draft.client.trim())
      issue(
        root.querySelector("#quote-client"),
        "Escribe el nombre del cliente.",
      );
    if (!draft.lines.length)
      issue(
        root.querySelector("#quote-lines-title"),
        "Añade al menos una partida al presupuesto.",
      );
    for (const field of root.querySelectorAll(priceInputs)) {
      if (field.matches(":disabled")) continue;
      const error = priceError(field);
      if (error) issue(field, error);
    }
    const fixedPrice = root.querySelector("#quote-fixed-price");
    if (p.priceMode === "fixed" && fixedPrice && !fixedPrice.value.trim())
      issue(fixedPrice, "Introduce la tarifa de venta del vidrio.");
    if (p.priceMode === "fixed") limits(fixedPrice, 1000000);
    const margin = root.querySelector("#quote-margin");
    if (p.marginMode === "sale" && num(p.margin) >= 100)
      issue(margin, "El margen sobre venta debe ser inferior al 100 %.");
    limits(margin, 1e12);
    const vat = root.querySelector("#quote-compact-vat");
    if (vat && !vat.value.trim())
      issue(vat, "Introduce el IVA (0 % si no se aplica).");
    limits(vat, 100);

    const quickIdx = glassMode() ? quickGlassIndex() : -1;
    let hiddenLineInvalid = false;
    draft.lines.forEach((line, index) => {
      if (hasFilledLine && blankGlass(line, index)) return;
      if (mapfre.isLine(line)) {
        const { missing } = mapfre.lineDetails(line);
        if (!missing) return;
        const editor = glassMode()
          ? root
          : root.querySelector(`.quote-line[data-line="${index}"]`);
        const control =
          editor?.querySelector(
            '[data-mapfre-blunt="code"], [data-blunt-count]',
          ) || editor?.querySelector('[data-mapfre-field="code"]');
        if (glassMode() && index !== quickIdx) hiddenLineInvalid = true;
        else issue(control, missing);
        return;
      }
      const blunt = VSCalculations.bluntDetails(line, Number(line.qty));
      if (blunt?.missing) {
        if (glassMode() && index !== quickIdx) hiddenLineInvalid = true;
        else {
          const editor = glassMode()
            ? root
            : root.querySelector(`.quote-line[data-line="${index}"]`);
          const key =
            blunt.count === null
              ? "count"
              : line.bluntTariffId
                ? "price"
                : "source";
          issue(editor?.querySelector(`[data-blunt-${key}]`), blunt.missing);
        }
      }
      const machining = VSCalculations.machiningDetails(line, Number(line.qty));
      if (machining.missing) {
        if (glassMode() && index !== quickIdx) hiddenLineInvalid = true;
        else {
          const editor = glassMode()
            ? root
            : root.querySelector(`.quote-line[data-line="${index}"]`);
          machining.items.forEach((item, mIdx) => {
            if (!item.missing) return;
            const mRow = editor?.querySelector(
              `[data-machining-row="${mIdx}"]`,
            );
            const targetKey = !VSCalculations.machiningTypes.some(
              (t) => t.id === item.type,
            )
              ? "type"
              : item.type === "otro" && !item.customLabel
                ? "label"
                : item.count === null
                  ? "count"
                  : "unitPrice";
            issue(
              mRow?.querySelector(`[data-machining-field="${targetKey}"]`),
              item.missing,
            );
          });
        }
      }
      if (glassMode() && index !== quickIdx) {
        if (isNonGlass(line)) {
          if (!line.description?.trim()) hiddenLineInvalid = true;
          if (line.materialSnapshot) {
            if (
              !String(line.materialQuantity ?? "").trim() ||
              !(num(line.materialQuantity) > 0) ||
              (needsSalePrice && !VSCalculations.materialPricing(line, p))
            )
              hiddenLineInvalid = true;
          } else if (
            !String(line.amount ?? "").trim() ||
            (needsSalePrice && !num(line.amount) && !allowsZeroSale(line))
          )
            hiddenLineInvalid = true;
        } else {
          if (
            !(num(line.w) >= 0.001) ||
            !(num(line.h) >= 0.001) ||
            !Number.isInteger(Number(line.qty)) ||
            Number(line.qty) < 1 ||
            Number(line.qty) > 100000 ||
            (needsSalePrice && !num(line.price) && !allowsZeroSale(line))
          )
            hiddenLineInvalid = true;
        }
        return;
      }
      const row = glassMode()
        ? root
        : root.querySelector(`.quote-line[data-line="${index}"]`);
      const field = (key) => row.querySelector(`[data-field="${key}"]`);
      if (isNonGlass(line)) {
        if (!line.description?.trim())
          issue(
            field("description"),
            "Escribe la descripción para el cliente.",
          );
        const amountField = field("amount") || field("description");
        if (line.materialSnapshot) materialInputIssues(line, field, issue);
        else if (!String(line.amount ?? "").trim())
          issue(amountField, "Introduce el importe de la partida.");
        else if (needsSalePrice && !num(line.amount) && !allowsZeroSale(line))
          issue(
            amountField,
            line.kind === "material"
              ? "Sustituye esta partida por un material con coste mayor que cero."
              : "Introduce un importe mayor que cero.",
          );
        limits(field("amount"), 1e12);
        const lineMargin = field(
          line.kind === "material" ? "materialMargin" : "aluminumMargin",
        );
        if (line.kind === "material") {
          materialMarginIssues(line, lineMargin, issue);
          if (
            line.materialPricingMode &&
            !VSCalculations.materialPricing(line, p)
          )
            issue(
              field("materialPricingMode"),
              "Revisa los valores del modo de precio.",
            );
        } else if (lineMargin && !lineMargin.value.trim())
          issue(
            lineMargin,
            "Introduce el margen de la partida (0 % si no aplicas margen).",
          );
        if (line.kind === "aluminum") limits(lineMargin, 10000);
        return;
      }
      for (const key of ["w", "h"]) {
        const input = glassMode()
          ? root.querySelector("#quick-" + key)
          : field(key);
        const measure = VSMeasureInput.read(input);
        if (!measure.ok)
          issue(
            input,
            input.value.trim() ? measure.error : "Introduce la medida.",
          );
        else if (measure.cm < 0.001)
          issue(input, "Introduce una medida mayor que cero.");
      }
      const qty = glassMode() ? root.querySelector("#quick-qty") : field("qty");
      if (
        !Number.isInteger(Number(line.qty)) ||
        Number(line.qty) < 1 ||
        Number(line.qty) > 100000
      )
        issue(qty, "Introduce una cantidad entera entre 1 y 100 000.");
      if (needsSalePrice && !num(line.price) && !allowsZeroSale(line))
        issue(
          line.doubleGlazing
            ? field("doubleBase")
            : glassMode()
              ? root.querySelector("#quick-glass")
              : field("price"),
          glassMode() && !line.doubleGlazing
            ? "Selecciona una tarifa de vidrio."
            : "Introduce un precio de vidrio mayor que cero.",
        );
      for (const key of ["price", "edgePrice", "extraAmount"])
        limits(field(key), 1e12);
      if (
        p.energyDisabled !== true &&
        p.energyMode === "kg" &&
        num(p.energy) &&
        !num(line.thickness)
      )
        issue(
          field("thickness"),
          "Introduce el espesor total para calcular el recargo por kg.",
        );
      if (
        num(line.extraAmount) &&
        line.extraMode === "separate" &&
        !line.extraDescription?.trim()
      )
        issue(
          field("extraDescription"),
          "Escribe una descripción para el concepto separado.",
        );
      for (const key of ["angles", "curves"]) {
        const value = line["surcharge_" + key];
        if (
          value != null &&
          value !== "" &&
          (!Number.isInteger(Number(value)) ||
            Number(value) < 0 ||
            Number(value) > 100)
        )
          issue(
            field("surcharge_" + key),
            "Introduce una cantidad entera entre 0 y 100.",
          );
      }
    });
    if (errors.size) {
      const fields = [
        ...root.querySelectorAll("input, textarea, select, h3"),
      ].filter((field) => errors.has(field));
      if (aluminumEditorActive()) {
        const first = fields[0];
        if (first.closest("[data-compact-advanced]")) {
          switchEditorMode("full");
          return valid(print);
        }
        const card = first.closest("[data-compact-card]");
        if (card)
          showCompactLine(draft.lines[Number(card.dataset.compactCard)]);
      }
      for (const field of fields) {
        showQuoteError(field, errors.get(field));
        for (
          let panel = field.closest("details");
          panel && root.contains(panel);
          panel = panel.parentElement.closest("details")
        )
          panel.open = true;
      }
      const focus = quoteErrorControl(fields[0]);
      focus.focus({ preventScroll: true });
      focus.scrollIntoView({ block: "center" });
      return false;
    }
    if (hiddenLineInvalid) {
      VSUI.notice(
        "Hay partidas ocultas incompletas. Pasa a modo Completo para revisarlas.",
      );
      return false;
    }
    if (!Number.isFinite(sum(draft).total)) {
      VSUI.notice("Revisa los importes del presupuesto.");
      return false;
    }
    if (!glassMode() && dropEmptyGlass()) {
      sync();
      return VSMeasureInput.validate(document.querySelector(".quote-editor"));
    }
    return VSMeasureInput.validate(root);
  }
  async function discard() {
    if (glassMode()) readQuickForm();
    else fromForm();
    if (!draft) return true;
    const old = quotes().find((q) => q.id === draft.id);
    if (
      !old &&
      !draft.client &&
      !draft.job &&
      draft.lines.length === 1 &&
      !draft.lines[0].kind &&
      !draft.lines[0].vectorSpec &&
      !draft.lines[0].w &&
      !draft.lines[0].h &&
      !draft.lines[0].glass &&
      !draft.lines[0].price &&
      !draft.lines[0].extraDescription &&
      !draft.lines[0].extraAmount &&
      !pricing(draft).margin
    )
      return true;
    return (
      JSON.stringify(old || fresh()) === JSON.stringify(draft) ||
      (await VSUI.confirm(
        "¿Descartar los cambios del presupuesto sin guardar?",
      ))
    );
  }
  async function offerJobStatus(quote, previous) {
    if (quote.status !== "Aceptado" || previous === "Aceptado" || !quote.job)
      return;
    try {
      const job = VSStorage.read(VSStorage.keys.trabajos, []).find(
        (j) => j.id === quote.job,
      );
      if (!job) throw Error("Expediente no encontrado");
      const dialog = document.querySelector("#accepted-job");
      dialog.querySelector("[data-current-job]").textContent =
        job.id + " · " + VSUtils.jobStatusLabel(job.estado);
      const select = dialog.querySelector("select");
      select.replaceChildren(
        new Option("Conservar estado actual", ""),
        ...VSUtils.jobStatuses
          .filter((s) => s !== job.estado)
          .map((s) => new Option(VSUtils.jobStatusLabel(s), s)),
      );
      dialog.returnValue = "";
      dialog.showModal();
      await new Promise((resolve) =>
        dialog.addEventListener("close", resolve, { once: true }),
      );
      if (dialog.returnValue === "change" && select.value)
        await window.vidresChangeJobStatus(job.id, select.value);
    } catch (error) {
      VSUI.notice(
        "Presupuesto aceptado y guardado. No se pudo actualizar el parte " +
          quote.job +
          ": " +
          error.message,
      );
    }
  }
  async function promoteQuickClient(quote) {
    if (!quote) return false;
    const name = String(quote.client || "").trim();
    if (!name || name === "Sin cliente") {
      VSUI.notice("Escribe un nombre de cliente antes de crear su ficha.");
      document.querySelector("#quote-client, #quick-client")?.focus();
      return false;
    }
    const clients = VSStorage.read("vidres-clientes-v1", []);
    const existing = clients.find(
      (c) => clientNameKey(c.nombre) === clientNameKey(name),
    );
    let id = existing?.id || quote.clientId || crypto.randomUUID();
    if (!existing) {
      const data = clientData(quote);
      await VSStorage.write("vidres-clientes-v1", [
        ...clients,
        {
          id,
          nombre: name,
          telefono: data.phone || "",
          direccion: data.address || "",
          nif: data.taxId || "",
          email: data.email || "",
        },
      ]);
    }
    quote.clientId = id;
    delete quote.clientSource;
    if (quote.id) {
      await VSStorage.updateValues((state) => {
        const list = (state[Q] ??= []);
        const saved = list.find((item) => item.id === quote.id);
        if (saved) {
          saved.clientId = id;
          delete saved.clientSource;
        }
      });
    }
    if (draft && (!quote.id || draft.id === quote.id)) {
      draft.clientId = id;
      delete draft.clientSource;
    }
    sync();
    VSUI.notice(
      existing
        ? `Presupuesto vinculado a la ficha de ${existing.nombre}.`
        : `Ficha de cliente creada para ${name}.`,
    );
    return true;
  }
  async function offerClientPromotion(quote, previous) {
    if (
      !quote ||
      quote.status !== "Aceptado" ||
      previous === "Aceptado" ||
      quote.clientSource !== "quick" ||
      !quote.client?.trim() ||
      quote.client === "Sin cliente"
    )
      return;
    if (await VSUI.confirm(`¿Añadir a ${quote.client} a tu lista de Clientes?`))
      await promoteQuickClient(quote);
  }
  async function saveDraft() {
    fromForm();
    if (glassMode()) readQuickForm();
    if ((glassMode() || aluminumEditorActive()) && !draft.client.trim()) {
      draft.client = "Sin cliente";
      draft.clientSource = "quick";
    }
    if (!(await valid())) return;
    const task = async () => {
      const list = quotes(),
        old = list.find((q) => q.id === draft.id);
      if (!draft.id) draft.id = await nextId();
      if (
        draft.clientSource !== "quick" &&
        draft.client.trim() &&
        draft.client !== "Sin cliente" &&
        !VSStorage.read("vidres-clientes-v1", []).some(
          (c) =>
            draft.clientSource !== "quote" &&
            (draft.clientId
              ? c.id === draft.clientId
              : clientNameKey(c.nombre) === clientNameKey(draft.client)),
        )
      ) {
        const clients = VSStorage.read("vidres-clientes-v1", []);
        const id = draft.clientId || crypto.randomUUID();
        const data = clientData(draft);
        if (!clients.some((c) => c.id === id)) {
          await VSStorage.write("vidres-clientes-v1", [
            ...clients,
            {
              id,
              nombre: draft.client,
              telefono: data.phone || "",
              direccion: data.address || "",
              nif: data.taxId || "",
              email: data.email || "",
            },
          ]);
        }
        draft.clientId = id;
        delete draft.clientSource;
      }
      if (draft.status === "Enviado") {
        draft.enviado = draft.enviado || localToday();
        draft.seguimiento =
          draft.seguimiento ||
          addDays(draft.enviado, Number(config().followupDays) || 4);
      }
      const copy = structuredClone(draft);
      for (const line of copy.lines) {
        if (line.kind !== "material" || !line.materialSnapshot) continue;
        for (const key of [
          "materialQuantity",
          "materialUnitPrice",
          "materialSaleUnitPrice",
          "materialBarLength",
          "materialMargin",
        ])
          if (line[key] != null && line[key] !== "") line[key] = num(line[key]);
      }
      let previous;
      await VSStorage.updateValues((state) => {
        const current = (state[Q] ??= []);
        const index = current.findIndex((q) => q.id === copy.id);
        if (index < 0 && old) throw Error("El presupuesto ya no existe");
        const saved = current[index];
        previous = saved?.status;
        if (saved?.hitos) copy.hitos = structuredClone(saved.hitos);
        if (index < 0) current.push(copy);
        else current[index] = copy;
      });
      await offerJobStatus(copy, previous);
      await offerClientPromotion(copy, previous);
      if (glassMode()) editorMode = "full";
      editorOpen = true;
      sync();
      return true;
    };
    try {
      return navigator.locks
        ? await navigator.locks.request("vidres-quotes", task)
        : await task();
    } catch (e) {
      VSUI.notice("No se pudo guardar el presupuesto: " + e.message);
      return false;
    }
  }
  async function printQuote(internal = false) {
    if (glassMode()) readQuickForm();
    else fromForm();
    if (!(await valid(true))) return;
    let host = document.querySelector("#quote-print");
    if (!host) {
      host = document.createElement("section");
      host.id = "quote-print";
      document.body.appendChild(host);
    }
    try {
      renderQuoteDocument(host, draft, internal);
      VSQuotePDF.show(host, quotePdfName(draft, internal));
    } catch (error) {
      VSUI.notice("No se pudo preparar el PDF. " + error.message);
    }
  }
  function setEditor(quote, onBack = null) {
    draft = quote;
    selectedVectorLine = null;
    editorOpen = Boolean(quote);
    editorMode = "full";
    compactLine = undefined;
    compactPanels = {};
    compactOptions = new WeakSet();
    pricingOpen = true;
    returnToJob = onBack;
  }
  window.addEventListener("vidres-data-restored", () => setEditor(null));
  async function newQuote() {
    if (!(await discard())) return false;
    setEditor(fresh());
    return true;
  }
  window.vidresQuoteNew = async () => {
    if (await newQuote()) window.vidresNavigate("presupuestos");
  };
  window.vidresQuoteShowAwaitingReply = () => {
    quoteList.showAwaitingReply();
    window.vidresNavigate("presupuestos");
    document.querySelector("#quote-clear-awaiting-reply")?.focus();
  };
  const quoteList = VSQuoteList.create({
    quotes,
    profitInfo,
    isAwaitingReply,
    isNonGlass,
    glassName,
    measures,
  });
  const { savedPanel, initSavedFilters } = quoteList;
  window.vidresQuoteSetView = quoteList.setView;
  const {
    drawingHtml,
    glassCostTables,
    costSummary,
    saleSummary,
    quotePdfName,
    renderQuoteDocument,
    messageQuote,
  } = VSQuoteDocuments.create({
    config,
    clientData,
    details,
    isNonGlass,
    glassName,
    measures,
    pricing,
    pdfOptions,
    addDays,
  });
  window.vidresQuoteRender = sync;
  window.vidresQuoteClick = async (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.savedVectors) {
      if (await openSavedQuote(b.dataset.savedVectors)) {
        showGallery();
        document
          .querySelector(".qv-gallery summary")
          ?.focus({ preventScroll: true });
        document
          .querySelector(".qv-gallery")
          ?.scrollIntoView({ block: "center" });
      }
      return;
    }
    const detail = e.target.closest(".quote-saved-detail[data-load]");
    if (detail && !e.target.closest("details, summary")) {
      if (e.detail && window.getSelection()?.toString()) return;
      return openSavedQuote(detail.dataset.load);
    }
    if (!b) return;
    if (
      b.matches(
        "#quote-new-vector,[data-draw],[data-gallery-edit],[data-vector-edit],[data-vector-remove]",
      )
    )
      return editVector(b);
    if (b.id === "quote-cut-sheet") {
      if (glassMode()) readQuickForm();
      else fromForm();
      return VSCutSheet.openFromQuote(draft, glassName);
    }
    if (b.dataset.cutQuote) {
      const q = quotes().find((q) => String(q.id) === b.dataset.cutQuote);
      if (q) VSCutSheet.openFromQuote(q, glassName);
      return;
    }
    if (b.dataset.facturadirecta)
      return window.VSFacturaDirecta.open(b.dataset.facturadirecta);
    try {
      if (
        b.hasAttribute("data-quote-client-option") ||
        b.hasAttribute("data-quote-client-new")
      ) {
        fromForm();
        chooseClient(
          b.hasAttribute("data-quote-client-option")
            ? clientOptions()[b.dataset.quoteClientOption]
            : undefined,
        );
      } else if (b.hasAttribute("data-quote-reference")) {
        VSPhotoViewer.openReference(b.querySelector("img"), b);
      } else if (b.hasAttribute("data-blunt-convert")) {
        const index = Number(b.closest(".quote-line")?.dataset.line);
        if (glassMode()) readQuickForm();
        else fromForm();
        const line = glassMode() ? quickGlassLine() : draft.lines[index];
        line.bluntPricingVersion = 1;
        refreshBluntSource(line, lineProvider(line));
        sync();
      } else if (b.hasAttribute("data-machining-add")) {
        const index = Number(b.closest(".quote-line")?.dataset.line);
        if (glassMode()) readQuickForm();
        else fromForm();
        const line = glassMode() ? quickGlassLine() : draft.lines[index];
        if (glassMode() && quickGlassIndex() === -1) draft.lines.unshift(line);
        line.machining = Array.isArray(line.machining)
          ? [...line.machining]
          : [];
        if (line.machining.length < 20)
          line.machining.push({
            type: "escuadra",
            count: "1",
            unitPrice: "",
          });
        sync();
      } else if (b.hasAttribute("data-machining-remove")) {
        const index = Number(b.closest(".quote-line")?.dataset.line);
        const mIdx = Number(b.dataset.machiningRemove);
        if (glassMode()) readQuickForm();
        else fromForm();
        const line = glassMode() ? quickGlassLine() : draft.lines[index];
        if (Array.isArray(line.machining)) {
          line.machining.splice(mIdx, 1);
          if (!line.machining.length) delete line.machining;
        }
        sync();
      } else if (b.id === "quote-measures-retry") {
        await loadMeasurePhotos(b.closest("#quote-measures"));
      } else if (b.id === "quote-new") {
        if (await newQuote()) sync();
      } else if (b.id === "quote-quick") {
        if (await discard()) {
          setEditor(fresh());
          draft.clientSource = "quick";
          editorMode = "glass";
          sync();
        }
      } else if (b.id === "quick-switch-margin") {
        readQuickForm();
        draft.pricing ||= { ...pricing(draft) };
        draft.pricing.priceMode = "markup";
        draft.pricing.fixedPrice = "";
        draft.pricing.marginMode = "cost";
        draft.pricing.marginScope = "glass";
        sync();
        document.querySelector("#quote-margin")?.focus();
      } else if (b.id === "quote-promote-client") {
        if (glassMode()) readQuickForm();
        else fromForm();
        await promoteQuickClient(draft);
      } else if (
        b.id === "quote-mode-full" ||
        b.id === "quick-to-full" ||
        b.hasAttribute("data-switch-full")
      ) {
        switchEditorMode("full", b);
      } else if (b.id === "quote-mode-quick") {
        switchEditorMode("glass", b);
      } else if (b.id === "quote-mode-aluminum") {
        switchEditorMode("aluminum", b);
      } else if (b.hasAttribute("data-compact-edit")) {
        const line = draft.lines[Number(b.dataset.compactEdit)];
        showCompactLine(compactLine === line ? null : line);
      } else if (b.id === "quick-close" || b.id === "quote-close") {
        if (await discard()) {
          const onBack = returnToJob;
          setEditor(null);
          if (!onBack?.()) sync();
        }
      } else if (b.id === "quick-copy") {
        updateQuickResult();
        if (!(await valid(true))) return;
        await copyText(quickMessage());
        VSUI.notice("Mensaje copiado.");
      } else if (b.id === "quick-whatsapp") {
        updateQuickResult();
        if (!(await valid(true))) return;
        openQuoteMessage(draft, "quote", { format: "text" });
      } else if (b.id === "quick-save") {
        await saveDraft();
      } else if (b.id === "quote-energy-refresh") {
        if (glassMode()) readQuickForm();
        else fromForm();
        draft.pricing.energyMode = "kg";
        draft.pricing.energy = VSUtils.energyRate(config());
        sync();
      } else if (b.id === "quote-order-material") {
        await orderFromEditor();
      } else if (b.dataset.orderQuote) {
        window.VSSupplierOrders.open({ quoteId: b.dataset.orderQuote });
      } else if (b.dataset.ordersForQuote) {
        fromForm();
        window.VSSupplierOrders.open({
          filterQuoteId: b.dataset.ordersForQuote,
        });
      } else if (b.id === "quote-add-material") {
        fromForm();
        openMaterialCatalog();
      } else if (b.hasAttribute("data-material-upgrade")) {
        fromForm();
        const index = Number(b.closest(".quote-line").dataset.line);
        const line = draft.lines[index];
        if (
          !(await VSUI.confirm(
            "¿Cambiar al nuevo cálculo de materiales? El precio de venta puede variar. Revisa el resultado antes de guardar.",
          ))
        )
          return;
        for (const key of materialModeKeys) delete line[key];
        Object.assign(
          line,
          VSCalculations.defaultMaterialPricing(
            line.materialSnapshot,
            pricing(draft),
            config(),
          ),
        );
        sync();
        document
          .querySelector(
            `.quote-line[data-line="${index}"] [data-field="materialPricingMode"]`,
          )
          ?.focus();
      } else if (b.id === "quote-settings") {
        fromForm();
        window.vidresNavigate("ajustes-tarifas");
      } else if (b.id === "quote-save") await saveDraft();
      else if (b.id === "quote-whatsapp") {
        fromForm();
        if (await valid(true))
          openQuoteMessage(
            draft,
            "quote",
            aluminumEditorActive() ? { format: "text" } : undefined,
          );
      } else if (b.dataset.whatsapp) {
        const quote = quotes().find(
          (item) => String(item.id) === b.dataset.whatsapp,
        );
        if (quote) openQuoteMessage(quote);
      } else if (b.id === "quote-add") {
        fromForm();
        const line = emptyLine();
        draft.lines.push(line);
        if (aluminumEditorActive()) editLinkedGlass(line);
        else sync();
      } else if (b.id === "quote-add-aluminum") {
        fromForm();
        const line = emptyAluminum();
        draft.lines.push(line);
        dropEmptyGlass();
        if (aluminumEditorActive()) compactLine = line;
        sync();
        if (aluminumEditorActive())
          document
            .querySelector(
              `.quote-line[data-line="${draft.lines.indexOf(line)}"] [data-field="description"]`,
            )
            ?.focus();
      } else if (
        b.hasAttribute("data-add-aluminum-glass") ||
        b.hasAttribute("data-link-aluminum-glass")
      ) {
        fromForm();
        const adding = b.hasAttribute("data-add-aluminum-glass");
        const parent =
          draft.lines[
            Number(b.dataset.addAluminumGlass ?? b.dataset.linkAluminumGlass)
          ];
        const picker = b
          .closest(".quote-line")
          .querySelector("[data-aluminum-glass-picker]");
        const glass = adding
          ? emptyLine()
          : picker?.value
            ? draft.lines[Number(picker.value)]
            : null;
        if (!glass)
          return VSUI.notice("Selecciona el vidrio que quieres vincular.");
        if (mapfre.isLine(glass)) return VSUI.notice(aluminumMapfreWarning);
        if (
          glass.kind != null ||
          glass.parentAluminumId ||
          parent?.kind !== "aluminum"
        )
          return VSUI.notice(
            "Selecciona un vidrio independiente y una partida de aluminio.",
          );
        // Sustituir el hueco inicial solo si sigue vacío.
        if (!adding && parent.id) {
          const linked = draft.lines.filter(
            (l) => l.parentAluminumId === parent.id,
          );
          if (linked.length === 1 && emptyLinkedGlass(linked[0]))
            draft.lines = draft.lines.filter((l) => l !== linked[0]);
        }
        linkGlass(parent, glass);
      } else if (b.hasAttribute("data-unlink-aluminum-glass")) {
        fromForm();
        const glass = draft.lines[Number(b.dataset.unlinkAluminumGlass)];
        delete glass.parentAluminumId;
        editLinkedGlass(glass);
      } else if (b.hasAttribute("data-remove-drawing")) {
        fromForm();
        delete draft.lines[Number(b.dataset.removeDrawing)].drawing;
        sync();
      } else if (b.id === "quote-add-concept") {
        fromForm(true);
        draft.lines.push({
          kind: "concept",
          description: "",
          amount: "",
          laborInputMode: "amount",
        });
        dropEmptyGlass();
        if (aluminumEditorActive())
          document.querySelector("#quote-compact-labor").open = true;
        sync();
        if (aluminumEditorActive())
          document
            .querySelector(
              "#quote-compact-labor .quote-concept:last-of-type [data-field=description]",
            )
            ?.focus();
      } else if (b.dataset.remove !== undefined) {
        fromForm();
        const activeQuote = draft;
        const line = draft.lines[Number(b.dataset.remove)];
        const children =
          line.kind === "aluminum" && line.id
            ? draft.lines.filter((item) => item.parentAluminumId === line.id)
            : [];
        if (children.length) {
          const choice = await chooseAluminumRemoval(children.length);
          if (draft !== activeQuote || !["keep", "remove"].includes(choice))
            return;
          if (choice === "remove")
            draft.lines = draft.lines.filter(
              (item) => !children.includes(item),
            );
          else for (const child of children) delete child.parentAluminumId;
        }
        draft.lines = draft.lines.filter((item) => item !== line);
        sync();
      } else if (b.id === "quote-pdf") await printQuote();
      else if (b.id === "quote-pdf-internal") await printQuote(true);
      else if (b.dataset.load || b.dataset.editQuote) {
        await openSavedQuote(
          b.dataset.editQuote || b.dataset.load,
          Boolean(b.dataset.editQuote),
        );
      } else if (b.dataset.deleteQuote) {
        if (await VSUI.confirm("¿Eliminar definitivamente este presupuesto?")) {
          await VSStorage.write(
            Q,
            quotes().filter((q) => String(q.id) !== b.dataset.deleteQuote),
          );
          if (String(draft?.id) === b.dataset.deleteQuote) setEditor(null);
          sync();
        }
      } else if (b.dataset.duplicate) {
        if (await discard()) {
          setEditor(
            structuredClone(
              quotes().find((q) => String(q.id) === b.dataset.duplicate),
            ),
          );
          const c = config();
          draft.pricing = {
            ...pricing(draft),
            energyMode: "kg",
            energy: VSUtils.energyRate(c),
          };
          draft.id = null;
          VSCalculations.remapQuoteLineIds(draft.lines, () =>
            crypto.randomUUID(),
          );
          draft.status = "Borrador";
          draft.date = localToday();
          sync();
        }
      }
    } catch (error) {
      VSUI.notice(error.message);
    }
  };
  async function openSavedQuote(id, focusLines = false) {
    const quote = quotes().find((item) => String(item.id) === id);
    if (!quote || !(await discard())) return;
    setEditor(structuredClone(quote));
    sync();
    if (focusLines) document.querySelector("#quote-lines-title")?.focus();
    else
      document.querySelector(".qv-hub")?.scrollIntoView({ block: "nearest" });
    return true;
  }
  window.vidresQuoteChange = async (e) => {
    if (e.target.matches("[data-aluminum-glass-toggle]"))
      return toggleLinkedGlass(e.target);
    if (e.target.matches("[data-aluminum-upload]")) {
      const input = e.target,
        file = input.files?.[0];
      if (!file) return;
      fromForm();
      const line =
        draft.lines[Number(input.closest(".quote-line").dataset.line)];
      input.disabled = true;
      uploadingDrawing = true;
      try {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 8000000
        )
          throw Error("Sube una imagen JPG, PNG o WebP de hasta 8 MB.");
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        let drawing;
        try {
          for (const size of [1200, 1000, 800, 600]) {
            const scale = Math.min(
              1,
              size / Math.max(bitmap.width, bitmap.height),
            );
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            drawing = canvas.toDataURL("image/jpeg", 0.85);
            if (drawing.length <= 60000) break;
          }
        } finally {
          bitmap.close();
        }
        if (drawing.length > 60000)
          throw Error("Recorta más la imagen para guardar un dibujo legible.");
        if (
          draft.lines.reduce(
            (n, l) =>
              n +
              (l === line
                ? drawing.length
                : l.vectorSpec
                  ? JSON.stringify(l.vectorSpec).length
                  : l.drawing?.length || 0),
            0,
          ) > 350000
        )
          throw Error(
            "Demasiados dibujos. Divide el presupuesto o reduce las imágenes.",
          );
        if (
          line.vectorSpec &&
          !(await VSUI.confirm("¿Sustituir el croquis por la imagen?"))
        )
          return;
        if (!(await removeColor(line)) || !draft?.lines.includes(line)) return;
        delete line.vectorSpec;
        VSQuotePDF.invalidate();
        line.drawing = drawing;
        if (draft?.lines.includes(line)) sync();
      } catch (error) {
        VSUI.notice(error.message);
      } finally {
        uploadingDrawing = false;
        input.disabled = false;
        input.value = "";
      }
      return;
    }
    if (e.target.id === "quick-save-client") {
      draft.clientSource = e.target.checked ? "quote" : "quick";
      const note = document.querySelector(
        ".quick-quote-editor .quote-customer > p.muted",
      );
      if (note)
        note.textContent = e.target.checked
          ? "Al guardar el presupuesto se creará una ficha de cliente con estos datos."
          : "Solo para este presupuesto · no crea ficha en Clientes.";
      return;
    }
    if (
      e.target.matches(
        "[data-pdf-option], [data-quote-client], #quote-observations",
      )
    ) {
      readDocumentFields();
      return;
    }
    if (e.target.matches('[data-machining-field="type"]')) {
      if (glassMode()) readQuickForm();
      else fromForm();
      sync();
      return;
    }
    if (e.target.matches("[data-blunt-source], [data-mapfre-blunt]")) {
      const controls = e.target.closest(".quote-blunt");
      if (!controls?.isConnected || updatingBluntControls.has(controls)) return;
      const row = e.target.closest(".quote-line");
      const source = e.target.matches("[data-blunt-source]")
        ? e.target.value
        : null;
      if (glassMode()) readQuickForm();
      else fromForm();
      const line = glassMode()
        ? quickGlassLine()
        : draft.lines[Number(row.dataset.line)];
      if (source !== null) setBluntSource(line, source);
      const replacement = document.createElement("template");
      replacement.innerHTML =
        source !== null
          ? bluntFields(line, lineProvider(line))
          : mapfreBluntFields(line, mapfre.lineDetails(line).entry);
      // Al sustituir el espesor enfocado, el navegador puede disparar change otra vez.
      updatingBluntControls.add(controls);
      try {
        controls.replaceWith(replacement.content);
      } finally {
        updatingBluntControls.delete(controls);
      }
      window.vidresQuoteInput();
      return;
    }
    if (glassMode()) {
      if (e.target.id === "quick-provider") {
        const idx = quickGlassIndex();
        const ql = quickGlassLine();
        const prevProvider = idx >= 0 ? lineProvider(ql) : quickEmptyProvider;
        const nextProvider = e.target.value;
        if (nextProvider === "mapfre" && ql.vectorSpec) {
          e.target.value = prevProvider;
          VSUI.notice("Quita el croquis antes de cambiar a MAPFRE.");
          return;
        }
        if (prevProvider !== nextProvider) {
          if (idx >= 0) {
            const previousSources = bluntSources(ql, prevProvider);
            switchMapfre(ql, nextProvider);
            lineProviders.set(ql, nextProvider);
            if (nextProvider === "mapfre") {
              sync();
              return;
            }
            if (!ql.doubleGlazing && ql.tariff) {
              ql.tariff = "";
              ql.glass = "";
              ql.price = "";
            } else {
              ql.tariff = "";
            }
            lineAgcModes.set(ql, "mf");
            ql.faceOne = "";
            ql.faceTwo = "";
            ql.faceOnePrice = 0;
            ql.faceTwoPrice = 0;
            ql.faceOneName = "Float 4";
            ql.faceTwoName = "Float 4";
            if (!editedDoubleBases.has(ql)) {
              ql.doubleBase =
                providerMeta(nextProvider).defaultDoubleBase ?? "";
            }
            refreshBluntSource(ql, nextProvider, previousSources);
            if (ql.doubleGlazing) doublePrice(ql);
          } else {
            quickEmptyProvider = nextProvider;
            quickEmptyAgcMode = "mf";
          }
        }
        sync();
        return;
      }
      if (e.target.dataset.field === "doubleBase") {
        const idx = quickGlassIndex();
        if (idx >= 0) editedDoubleBases.add(draft.lines[idx]);
      }
      if (e.target.dataset.field === "doubleGlazing" && !e.target.checked) {
        const ql = quickGlassLine();
        ql.price = "";
        ql.glass = "";
        ql.tariff = "";
      }
      updateQuickResult();
      if (
        (e.target.closest(".quick-double") &&
          e.target.dataset.field &&
          (!e.target.dataset.field.startsWith("surcharge_") ||
            e.target.dataset.field === "surcharge_blunt") &&
          !["sizeSupplement", "areaSupplement"].includes(
            e.target.dataset.field,
          )) ||
        e.target.dataset.mapfreField === "code" ||
        ["quick-client", "quick-glass", "quick-agc-mode"].includes(
          e.target.id,
        ) ||
        ["edgeMode", "edgeTariff"].includes(e.target.dataset.field)
      )
        sync();
      return;
    }
    if (e.target.id === "quote-existing-client") {
      fromForm();
      chooseClient(clientOptions()[e.target.value]);
      return;
    }
    const el = e.target.closest(".quote-line");
    if (
      el &&
      e.target.matches("[data-labor-mode], [data-labor-distribution]")
    ) {
      const line = draft.lines[Number(el.dataset.line)];
      const selector = e.target.matches("[data-labor-mode]")
        ? "[data-labor-mode]"
        : "[data-labor-distribution]";
      fromForm(true);
      if (selector === "[data-labor-mode]") {
        line.laborInputMode = e.target.value;
        if (line.laborInputMode === "hours") line.amount = "";
        else {
          delete line.laborHours;
          delete line.laborHourlyRate;
        }
      } else {
        line.distributionMode = e.target.value;
        if (line.distributionMode === "separate")
          delete line.distributionTargetIds;
      }
      sync();
      document
        .querySelector(
          `.quote-line[data-line="${draft.lines.indexOf(line)}"] ${selector}`,
        )
        ?.focus({ preventScroll: true });
      return;
    }
    if (el && e.target.dataset.field === "tariffProvider") {
      const l = draft.lines[Number(el.dataset.line)];
      const prevProvider = lineProvider(l);
      const nextProvider = e.target.value;
      if (nextProvider === "mapfre" && l.vectorSpec) {
        e.target.value = prevProvider;
        VSUI.notice("Quita el croquis antes de cambiar a MAPFRE.");
        return;
      }
      if (l.parentAluminumId && nextProvider === "mapfre") {
        e.target.value = prevProvider;
        VSUI.notice(aluminumMapfreWarning);
        return;
      }
      fromForm();
      if (prevProvider !== nextProvider) {
        const previousSources = bluntSources(l, prevProvider);
        switchMapfre(l, nextProvider);
        lineProviders.set(l, nextProvider);
        if (nextProvider === "mapfre") {
          sync();
          return;
        }
        if (!l.doubleGlazing && l.tariff) {
          l.tariff = "";
          l.glass = "";
          l.price = "";
        } else {
          l.tariff = "";
        }
        lineAgcModes.set(l, "mf");
        l.faceOne = "";
        l.faceTwo = "";
        l.faceOnePrice = 0;
        l.faceTwoPrice = 0;
        l.faceOneName = "Float 4";
        l.faceTwoName = "Float 4";
        if (!editedDoubleBases.has(l)) {
          l.doubleBase = providerMeta(nextProvider).defaultDoubleBase ?? "";
        }
        refreshBluntSource(l, nextProvider, previousSources);
        if (l.doubleGlazing) doublePrice(l);
      }
      sync();
      return;
    }
    if (el && e.target.dataset.mapfreField === "code") {
      fromForm();
      sync();
      return;
    }
    if (el && e.target.dataset.field === "doubleBase") {
      editedDoubleBases.add(draft.lines[Number(el.dataset.line)]);
    }
    if (el && e.target.dataset.field === "materialPricingMode")
      showMaterialMode(el);
    const editingLabor =
      el?.matches(".quote-concept") &&
      VSCalculations.hasLaborFields(draft.lines[Number(el.dataset.line)]);
    fromForm(editingLabor);
    if (
      el &&
      e.target.dataset.field === "extraMode" &&
      draft.lines[Number(el.dataset.line)].kind === "material"
    )
      draft.materialExtraMode = e.target.value;
    if (el && ["edgeMode", "edgeTariff"].includes(e.target.dataset.field)) {
      const l = draft.lines[Number(el.dataset.line)];
      if (l.edgeMode === "tariff") l.edgePrice = edgeTariff(l)?.edge ?? "";
    }
    if (el && e.target.dataset.field === "doubleGlazing" && !e.target.checked) {
      const l = draft.lines[Number(el.dataset.line)];
      l.price = "";
      l.glass = "";
      l.tariff = "";
    }
    if (el && ["glass", "tariff", "agcMode"].includes(e.target.dataset.field)) {
      const l = draft.lines[Number(el.dataset.line)],
        t = regularTariffs(lineProvider(l)).find((t) =>
          ["tariff", "agcMode"].includes(e.target.dataset.field)
            ? t.id === l.tariff
            : t.name.trim().toLocaleLowerCase("es") ===
              l.glass.trim().toLocaleLowerCase("es"),
        );
      const wasTariff = Boolean(l.tariff);
      l.tariff = t?.id || "";
      if (t) {
        l.glass = t.name;
        l.price = t.price;
        if (l.edgeMode === "tariff") l.edgePrice = edgeTariff(l)?.edge ?? "";
        l.tariff = t.id;
      } else if (
        wasTariff ||
        ["tariff", "agcMode"].includes(e.target.dataset.field)
      ) {
        l.price = "";
        if (l.edgeMode === "tariff") l.edgePrice = edgeTariff(l)?.edge ?? "";
      }
      if (
        (aluminumEditorActive() || l.parentAluminumId) &&
        e.target.dataset.field === "glass" &&
        !wasTariff &&
        !t
      ) {
        window.vidresQuoteInput();
        return;
      }
    }
    if (
      e.target.id === "quote-job" ||
      [
        "glass",
        "tariff",
        "agcMode",
        "doubleGlazing",
        "doubleBase",
        "doubleComposition",
        "mixedFaceTariffs",
        "supplementFamily",
        "shape",
        "surcharge_blunt",
        "faceOne",
        "faceTwo",
        "edgeMode",
        "edgeTariff",
      ].includes(e.target.dataset.field)
    )
      sync();
    else {
      if (e.target.id === "quote-client")
        document.querySelector(".quote-customer").outerHTML = customerFields();
      window.vidresQuoteInput();
    }
  };
  window.vidresQuoteInput = (event) => {
    if (event?.target?.matches("[data-aluminum-glass-toggle]")) return;
    if (
      event?.target?.matches(
        '#quick-provider, [data-labor-mode], [data-labor-distribution], [data-field="tariffProvider"], [data-field="tariff"], [data-field="shape"], [data-field="surcharge_blunt"], [data-field="doubleGlazing"], [data-field="faceOne"], [data-field="faceTwo"], [data-blunt-source], [data-mapfre-blunt], [data-mapfre-field="code"], #quote-mapfre-intervention',
      )
    )
      return;
    if (event?.target?.dataset.field === "materialPricingMode")
      showMaterialMode(event.target.closest(".quote-line"));
    if (
      !draft ||
      [
        ...document.querySelectorAll(
          ".quote-editor input, .quick-quote-editor input",
        ),
      ].some(
        (input) =>
          !input.matches(":disabled") &&
          !input.closest("[data-compact-advanced]") &&
          input.matches(priceInputs) &&
          priceError(input),
      )
    )
      return;
    if (glassMode()) {
      updateQuickResult();
      return;
    }
    const lineEditor = event?.target?.closest(".quote-concept");
    fromForm(
      event
        ? Boolean(
            lineEditor &&
            VSCalculations.hasLaborFields(
              draft.lines[Number(lineEditor.dataset.line)],
            ),
          )
        : undefined,
    );
    window.VSStock?.update();
    const editedRow = event?.target?.closest(".quote-line");
    if (editedRow) warnVector(draft.lines[Number(editedRow.dataset.line)]);
    if (event?.target?.id === "quote-client") {
      showClientMatches();
      document.querySelector(".quote-customer").outerHTML = customerFields();
    }
    const breakdown = details(draft);
    const projection = VSCalculations.customerQuoteLines(draft, breakdown);
    const grouped = projection.parents;
    document.querySelectorAll(".quote-line").forEach((el) => {
      const i = Number(el.dataset.line);
      const line = draft.lines[i];
      if (line.kind === "aluminum") {
        el.querySelector(".quote-aluminum-result").textContent =
          aluminumSaleText(breakdown.lines[i].sale);
        const total = el.querySelector("[data-aluminum-total]");
        if (total && grouped.has(i))
          total.textContent =
            "Total integrado sin IVA: " + money(grouped.get(i).customerSale);
      } else if (line.kind === "material") {
        el.querySelector(".quote-material-result").textContent = materialResult(
          breakdown.lines[i],
          line,
        );
        if (line.materialSnapshot)
          el.querySelector(".quote-material-reference").textContent =
            materialReference(line);
      } else if (line.kind === "concept") {
        el.querySelector(".quote-labor-result").innerHTML = laborResult(
          line,
          i,
          projection,
        );
        for (const span of el.querySelectorAll("[data-labor-label]")) {
          const target = Number(span.dataset.laborLabel);
          span.textContent = laborTargetLabel(
            draft.lines[target],
            target,
            projection,
          );
        }
        for (const share of el.querySelectorAll("[data-labor-share]"))
          share.textContent = laborShare(
            projection,
            i,
            Number(share.dataset.laborShare),
          );
      } else if (!isNonGlass(line))
        el.querySelector(".quote-result").innerHTML = lineResult(
          breakdown.lines[i],
          line,
        );
    });
    const host = document.querySelector(".quote-total-breakdown");
    if (aluminumEditorActive()) {
      document.querySelector("[data-compact-client-summary]").innerHTML =
        compactClientSummary();
      document.querySelector("[data-compact-labor-summary]").textContent =
        compactLaborSummary(breakdown);
      for (const card of document.querySelectorAll("[data-compact-card]")) {
        const index = Number(card.dataset.compactCard);
        card.querySelector(".quote-compact-card-summary").innerHTML =
          compactSummary(draft.lines[index], index, projection, breakdown);
      }
    }
    if (host)
      host.innerHTML = aluminumEditorActive()
        ? compactTotals(breakdown)
        : totalResult(breakdown);
  };
  window.vidresQuotesForJob = (id) =>
    quotes()
      .filter((q) => q.job === id)
      .map((q) => {
        const breakdown = savedDetails(q);
        const profit = profitInfo(q, breakdown);
        const selectedUnit = unit();
        return {
          id: q.id,
          client: q.client,
          date: q.date,
          status: q.status || "Borrador",
          ...breakdown?.totals,
          profit,
          lines: breakdown?.lines.length ?? 0,
          bluntDescriptions: (breakdown?.lines ?? []).flatMap((line, index) => {
            const item = line.mapfre?.blunt ?? line.blunt;
            if (!item || item.missing || item.applied === false) return [];
            const code = item.entry ? ` · MAPFRE ${item.entry.code}` : "";
            return [
              `Partida ${index + 1} · Punta roma: ${item.count} por pieza${code}`,
            ];
          }),
          workDescriptions: (breakdown?.lines ?? []).flatMap((line, index) => {
            const raw = q.lines[index];
            if (line.mapfre?.blunt) {
              const item = line.mapfre.blunt;
              if (item.missing || item.applied === false) return [];
              const code = item.entry ? ` · MAPFRE ${item.entry.code}` : "";
              return [
                `Partida ${index + 1} · Punta roma: ${item.count} por pieza${code}`,
              ];
            }
            const summary = VSCalculations.glassWorkSummary(raw, line);
            return summary.length
              ? [`Partida ${index + 1} · ${summary.join(", ")}`]
              : [];
          }),
          descriptions: !breakdown
            ? []
            : q.lines.map((line, index) => {
                const item = breakdown.lines[index].mapfre;
                if (item?.entry) return mapfre.description(item.entry);
                if (isNonGlass(line))
                  return line.description || nonGlassTitles[line.kind];

                const { w, h, qty, ml } = breakdown.lines[index];
                const dimensions = `${VSMeasureInput.display(w, selectedUnit)} × ${VSMeasureInput.display(h, selectedUnit)} ${selectedUnit}`;
                const edge = ml > 0 ? " · canto pulido" : "";
                return `${glassName(line) || "Vidrio"} · ${dimensions} · ${qty} ud.${edge}`;
              }),
        };
      });
  window.vidresQuoteStartForJob = async (id, client, measures, onBack) => {
    if (!(await discard())) return false;
    setEditor(fresh(), onBack);
    draft.job = id;
    draft.client = client || "";
    delete draft.clientSource;
    applyClientProfile();
    if (measures?.length)
      draft.lines = measures.map((m) => ({
        ...emptyLine(),
        w: m.ancho,
        h: m.alto,
        qty: m.cantidad,
        thickness: m.espesor || "",
        glass: m.tipo,
      }));
    window.vidresNavigate("presupuestos");
    return true;
  };
  window.vidresQuoteOpenSaved = async (id, onBack) => {
    const quote = quotes().find((q) => q.id === id);
    if (!quote || !(await discard())) return false;
    setEditor(structuredClone(quote), onBack);
    window.vidresNavigate("presupuestos");
    return true;
  };
  window.vidresQuoteWhatsApp = (id) => {
    const quote = quotes().find((item) => item.id === id);
    if (quote) openQuoteMessage(quote);
  };
  const messageDialog = document.querySelector("#quote-message-dialog"),
    messageForm = document.querySelector("#quote-message-form");
  document
    .querySelector("#quote-message-cancel")
    .addEventListener("click", () => messageDialog.close());
  messageDialog
    .querySelector("#quote-message-format")
    .addEventListener("click", (event) => {
      const btn = event.target.closest("[data-message-format]");
      if (!btn || messageKind !== "quote") return;
      applyMessageFormat(btn.dataset.messageFormat);
    });
  messageDialog.addEventListener("close", () => {
    if (messageDialog.open) return;
    messagePdf = null;
    messageDialog.querySelector("#quote-message-share").replaceChildren();
  });
  function updateMessageRecipient() {
    const other = messageForm.elements.destinatario.value === "other";
    const input = messageForm.elements.telefono;
    input.closest("label").hidden = !other;
    input.disabled = !other;
    input.required = other;
    input.setCustomValidity("");
  }
  messageForm.elements.destinatario.addEventListener(
    "change",
    updateMessageRecipient,
  );
  messageForm.elements.telefono.addEventListener("input", () =>
    messageForm.elements.telefono.setCustomValidity(""),
  );
  messageForm.addEventListener(
    "submit",
    VSForms.guard(async (event) => {
      event.preventDefault();
      if (!messageTarget || !messageForm.reportValidity()) return;
      const text = messageForm.elements.mensaje.value.trim(),
        phone =
          messageForm.elements.destinatario.value === "card"
            ? phoneForQuote(messageTarget)
            : normalizePhone(messageForm.elements.telefono.value),
        targetId = messageTarget.id;
      const phoneInput = messageForm.elements.telefono;
      phoneInput.setCustomValidity(
        /^\d{7,15}$/.test(phone)
          ? ""
          : "Introduce un teléfono válido con prefijo internacional.",
      );
      if (!messageForm.reportValidity()) return;
      if (messageKind === "quote" && messageFormat === "pdf") {
        if (!messagePdf) return;
        VSDownloadFile(messagePdf);
      }
      window.open(
        "https://wa.me/" + phone + "?text=" + encodeURIComponent(text),
        "_blank",
        "noopener,noreferrer",
      );
      messageDialog.close();
      if (
        messageKind === "quote" &&
        targetId &&
        (await VSUI.confirm("¿Marcar este presupuesto como Enviado?"))
      ) {
        const today = localToday(),
          followup = addDays(today, Number(config().followupDays) || 4);
        await VSStorage.write(
          Q,
          quotes().map((quote) =>
            quote.id === targetId
              ? {
                  ...quote,
                  status: "Enviado",
                  enviado: today,
                  seguimiento: followup,
                }
              : quote,
          ),
        );
        if (draft?.id === targetId) {
          draft.status = "Enviado";
          draft.enviado = today;
          draft.seguimiento = followup;
        }
        sync();
      }
    }),
  );
  window.vidresQuoteFollowUps = () => {
    const today = localToday();
    return quotes()
      .filter(
        (quote) =>
          isAwaitingReply(quote) &&
          quote.seguimiento &&
          quote.seguimiento <= today,
      )
      .map((quote) => ({
        id: quote.id,
        client: quote.client,
        sent: quote.enviado || "",
        followup: quote.seguimiento,
        total: sum(quote).total,
        days: quote.enviado
          ? Math.max(
              0,
              Math.floor(
                (new Date(today + "T12:00:00") -
                  new Date(quote.enviado + "T12:00:00")) /
                  86400000,
              ),
            )
          : 0,
      }));
  };
  window.vidresQuoteFollowupWhatsApp = (id) => {
    const quote = quotes().find((item) => item.id === id);
    if (quote) openQuoteMessage(quote, "followup");
  };
  window.vidresQuotePostpone = async (id, days = 3) => {
    const date = addDays(localToday(), days);
    await VSStorage.write(
      Q,
      quotes().map((quote) =>
        quote.id === id ? { ...quote, seguimiento: date } : quote,
      ),
    );
    if (draft?.id === id) draft.seguimiento = date;
  };
  window.vidresQuoteUpdateStatus = async (id, status) => {
    if (!statuses.includes(status)) return;
    let quote, previous;
    await VSStorage.updateValues((state) => {
      quote = state[Q]?.find((item) => item.id === id);
      if (!quote) throw Error("Presupuesto no encontrado");
      previous = quote.status;
      quote.status = status;
    });
    if (draft?.id === id) draft.status = status;
    await offerJobStatus(quote, previous);
    await offerClientPromotion(quote, previous);
  };
})();
