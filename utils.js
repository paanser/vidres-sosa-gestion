"use strict";
(function (root) {
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const num = (v) => {
    const s = String(v ?? "");
    const n = Number(
      (s.includes(",") ? s.replace(/\./g, "") : s).replace(",", "."),
    );
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const priceError = (value) => {
    const s = String(value ?? "").trim();
    if (!s) return "";
    const normalized = (s.includes(",") ? s.replace(/\./g, "") : s).replace(
      ",",
      ".",
    );
    if (
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized) ||
      !Number.isFinite(Number(normalized))
    )
      return "Escribe un número válido.";
    return Number(normalized) < 0 ? "El importe no puede ser negativo." : "";
  };
  const money = (n) =>
    Number(n || 0).toLocaleString("es-ES", {
      style: "currency",
      currency: "EUR",
    });
  const round6 = (cm) => Math.ceil((num(cm) - 1e-9) / 6) * 6;
  const isCompanyLogo = (value) =>
    typeof value === "string" &&
    value.length <= 9500 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value);

  // Los metros se convierten primero a milímetros enteros.
  const parseMeters = (text) => {
    const s = String(text ?? "").trim();
    const fail = (error) => ({ ok: false, mm: null, cm: null, error });
    if (!s) return fail("El valor no puede estar vacío.");
    if (s.startsWith("-")) return fail("El valor no puede ser negativo.");
    if ((s.match(/[.,]/g) || []).length > 1)
      return fail("Usa un único separador decimal.");
    if (!/^\d+(?:[.,]\d+)?$/.test(s))
      return fail("Escribe un número: el punto o la coma son decimales.");
    const [whole, fraction = ""] = s.split(/[.,]/);
    if (fraction.length > 3) return fail("Máximo 3 decimales: son milímetros");
    const mm = Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
    if (!Number.isSafeInteger(mm))
      return fail("La medida es demasiado grande.");
    if (!mm) return fail("El valor no puede ser cero.");
    return {
      ok: true,
      mm,
      cm: mm / 10,
      error: "",
      confirmation: mm > 6000 ? `¿Seguro? ${mm / 1000} m` : "",
    };
  };
  const formatMeters = (cm) => (Math.round(num(cm) * 10) / 1000).toFixed(3);
  const formatMeasure = (cm) => {
    const mm = Math.round(num(cm) * 10);
    return (
      [
        [Math.floor(mm / 1000), "m"],
        [Math.floor((mm % 1000) / 10), "cm"],
        [mm % 10, "mm"],
      ]
        .filter(([n]) => n)
        .map(([n, u]) => `${n} ${u}`)
        .join(" ") || "0 mm"
    );
  };
  // Valida el valor introducido en una cota: no vacío, no cero, no negativo,
  // un único separador decimal y hasta dos decimales.
  const parseDimension = (text) => {
    const s = String(text ?? "").trim();
    if (!s) return { ok: false, error: "El valor no puede estar vacío." };
    if (s.length > 12)
      return { ok: false, error: "El valor no puede superar 12 caracteres." };
    if (!/^\d+([.,]\d{1,2})?$/.test(s))
      return {
        ok: false,
        error:
          "Escribe un número con una única coma decimal y hasta dos decimales.",
      };
    const value = Number(s.replace(",", "."));
    if (!Number.isFinite(value))
      return { ok: false, error: "El valor no es válido." };
    if (value <= 0)
      return {
        ok: false,
        error:
          value === 0
            ? "El valor no puede ser cero."
            : "El valor no puede ser negativo.",
      };
    return { ok: true, value };
  };

  const measurementUnits = { m: 3, cm: 1, mm: 0 };
  const measureParser = (unit) => (unit === "m" ? parseMeters : parseDimension);
  function normalizeMeasureText(value, { finish = false, paste = false } = {}) {
    if (!/^[\d.,]*$/.test(value)) return value;
    if (paste && (value.match(/[.,]/g) || []).length > 1) return value;
    let separator = false;
    value = value.replace(/[.,]/g, () => {
      if (separator) return "";
      separator = true;
      return ",";
    });
    value = value.replace(/^0+(?=\d)/, "");
    if (finish && /\d/.test(value))
      return value.replace(/^,/, "0,").replace(/,$/, "");
    return value;
  }
  function convertMeasureValue(value, from, to) {
    if (
      !Object.hasOwn(measurementUnits, from) ||
      !Object.hasOwn(measurementUnits, to) ||
      !measureParser(from)(value).ok
    )
      return null;
    const [whole, fraction = ""] = value.trim().split(/[.,]/);
    const shift =
      measurementUnits[from] - measurementUnits[to] - fraction.length;
    const digits = BigInt(whole + fraction).toString();
    const [integer, decimals] =
      shift >= 0
        ? [digits + "0".repeat(shift), ""]
        : [
            digits.padStart(1 - shift, "0").slice(0, shift),
            digits
              .padStart(1 - shift, "0")
              .slice(shift)
              .replace(/0+$/, ""),
          ];
    const converted = decimals ? integer + "," + decimals : integer;
    return measureParser(to)(converted).ok ? converted : null;
  }
  function measureSuggestions(value, unit, { maxLength = Infinity } = {}) {
    if (
      !Object.hasOwn(measurementUnits, unit) ||
      !/^(?:\d+(?:,\d*)?|,\d+)$/.test(value)
    )
      return [];
    const candidates = new Set();
    if (value.startsWith(",") || value.endsWith(","))
      candidates.add(normalizeMeasureText(value, { finish: true }));
    if (/^\d+,$/.test(value)) candidates.add(value + "5");
    if (unit === "m" && /^\d{2,3}$/.test(value)) {
      const converted = convertMeasureValue(value, "cm", "m");
      if (converted) candidates.add(converted);
    }
    if (unit === "cm" && /^\d{4,5}$/.test(value)) {
      const converted = convertMeasureValue(value, "mm", "cm");
      if (converted) candidates.add(converted);
    }
    if (/^\d+,\d+$/.test(value)) {
      const [whole, fraction] = value.split(",");
      const places = unit === "m" ? 3 : 2;
      if (fraction.length > places) {
        const rounded =
          BigInt(whole + fraction.slice(0, places)) +
          BigInt(Number(fraction[places]) >= 5);
        const digits = rounded.toString().padStart(places + 1, "0");
        candidates.add(digits.slice(0, -places) + "," + digits.slice(-places));
      }
    }
    return [...candidates]
      .filter(
        (valor) =>
          valor !== value &&
          valor.length <= maxLength &&
          measureParser(unit)(valor).ok,
      )
      .map((valor) => ({ valor, unidad: unit, etiqueta: valor + " " + unit }));
  }

  // Convierte un valor de cota (en la unidad configurada) a centímetros,
  // que es la unidad interna de las mediciones.
  const dimensionToCm = (value, unit) => {
    if (unit === "m") return parseMeters(value).cm ?? 0;
    const n = unit === "mm" ? num(value) / 10 : num(value);
    return Math.round(n * 100) / 100;
  };
  // Creation is the initial status event, never the appointment or a later edit.
  const jobCreatedAt = (job) => {
    const event = (Array.isArray(job.historial) ? job.historial : []).find(
      (h) => h && h.de === "" && h.fecha,
    );
    const value = event?.fecha;
    return typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}T/.test(value) &&
      Number.isFinite(Date.parse(value))
      ? value
      : "";
  };
  const jobCreatedDate = (job) => {
    const value = jobCreatedAt(job);
    if (!value) return "";
    const d = new Date(value);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const jobMatchesCreation = (job, from, to) => {
    if (!from && !to) return true;
    const date = jobCreatedDate(job);
    return Boolean(date && (!from || date >= from) && (!to || date <= to));
  };
  const sortJobs = (items, order) => {
    const [field, direction] = order.split(":");
    const sign = direction === "desc" ? -1 : 1;
    const value = (job) =>
      field === "creation" ? jobCreatedAt(job) : String(job[field] || "");
    return [...items].sort((a, b) => {
      const av = value(a),
        bv = value(b);
      // Missing dates and unassigned fields remain last in either direction.
      if (!av || !bv) return av ? -1 : bv ? 1 : 0;
      return (
        sign *
        (field === "creation"
          ? Date.parse(av) - Date.parse(bv)
          : av.localeCompare(bv, "es", { numeric: true, sensitivity: "base" }))
      );
    });
  };
  const energyRate = (config = {}) =>
    config.energyMode === "kg" && String(config.energy ?? "").trim() !== ""
      ? config.energy
      : "0.314";
  const energyMoney = (value) =>
    Number(value || 0).toLocaleString("es-ES", {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    });
  const iconos = new Set(
    "lapiz marca cerrar destellos microfono persona calendario ubicacion camara galeria mapa aviso reloj cobro documento anadir presupuesto corte".split(
      " ",
    ),
  );
  const inlineIcons = {
    rayo: '<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
    volver: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    anterior: '<path d="m15 5-7 7 7 7"/>',
    siguiente: '<path d="m9 5 7 7-7 7"/>',
    deshacer: '<path d="M9 10H4V5m0 5 4-4a7 7 0 1 1 1 12"/>',
    rehacer: '<path d="M15 10h5V5m0 5-4-4a7 7 0 1 0-1 12"/>',
    goma: '<path d="M8 19 3 14a2 2 0 0 1 0-3l7-7a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-6 6H8Zm-1-8 7 7m-2 1h9"/>',
    cota: '<path d="M4 5v14m16-14v14M4 12h16M8 9l-3 3 3 3m8-6 3 3-3 3"/>',
    rejilla:
      '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16m6-16v16M4 9h16M4 15h16"/>',
    notas: '<path d="M14 20H5V4h14v11Zm0 0v-5h5M8 8h8m-8 4h6"/>',
    mas: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    papelera: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v7m4-7v7"/>',
  };
  const icon = (name) =>
    Object.hasOwn(inlineIcons, name)
      ? '<svg class="vs-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        inlineIcons[name] +
        "</svg>"
      : iconos.has(name)
        ? '<svg class="vs-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#icono-' +
          name +
          '"></use></svg>'
        : "";
  const jobReference = (job) => String(job?.referencia || "").trim();
  const jobLabel = (job) =>
    [String(job?.cliente || ""), jobReference(job)].filter(Boolean).join(" · ");
  function measurementError(m) {
    const valid = (value, min, max) =>
      ["string", "number"].includes(typeof value) &&
      Number(value) >= min &&
      Number(value) <= max;
    for (const field of ["ancho", "alto"])
      if (m[field] != null && m[field] !== "" && !valid(m[field], 0.001, 1e12))
        return field;
    return valid(m.cantidad, 1, 100000) && Number.isInteger(Number(m.cantidad))
      ? ""
      : "cantidad";
  }
  function photoRejection(file) {
    if (!file?.type?.startsWith("image/")) return "no es una imagen";
    if (file.size > 20_000_000) return "supera los 20 MB";
    return null;
  }
  // Solo la luminosidad corregida y la suma integral son comunes.
  // El escáner conserva el color y la vectorización usa su propio radio y umbrales.
  function inkSamples(rgba, width, height, chromas) {
    const total = width * height;
    const effs = new Float64Array(total);
    const stride = width + 1;
    const sat = new Float64Array(stride * (height + 1));

    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      const rowOffset = y * width;
      const satRow = (y + 1) * stride;
      const prevSatRow = y * stride;
      for (let x = 0; x < width; x++) {
        const p = rowOffset + x;
        const i = p * 4;
        const r = rgba[i];
        const g = rgba[i + 1];
        const b = rgba[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const eff = Math.max(0, lum - chroma * 0.35);
        if (chromas) chromas[p] = chroma;
        effs[p] = eff;
        rowSum += eff;
        sat[satRow + x + 1] = sat[prevSatRow + x + 1] + rowSum;
      }
    }

    return { stride, effs, sat };
  }
  const api = {
    photoRejection,
    inkSamples,
    measurementError,
    jobStatuses: Object.freeze([
      "Pendiente",
      "Medido",
      "Presupuesto entregado",
      "Para instalar",
      "Instalado pendiente de cobro",
      "Finalizado",
    ]),
    jobReference,
    jobLabel,
    icon,
    energyMoney,
    energyRate,
    jobStatusLabel: (status) =>
      [
        "Instalado pendiente de cobro",
        "Instalado",
        "Colocado",
        "Pendiente de cobro",
      ].includes(status)
        ? "Pendiente de facturar"
        : status,
    jobCreatedDate,
    jobMatchesCreation,
    sortJobs,
    esc,
    num,
    priceError,
    money,
    round6,
    parseMeters,
    formatMeters,
    formatMeasure,
    parseDimension,
    dimensionToCm,
    normalizeMeasureText,
    convertMeasureValue,
    measureSuggestions,
    isCompanyLogo,
    materialCategories: Object.freeze([
      "Aluminio",
      "Perfiles",
      "Guías y correderas",
      "Siliconas",
      "Herrajes",
      "Juntas",
      "Tornillos",
      "Marcos",
      "Otros",
    ]),
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.VSUtils = api;
})(globalThis);

// Await server confirmation and prevent duplicate submits. Keep the form open on errors.
if (typeof window !== "undefined") {
  window.VSForms = {
    validateNumbers(root) {
      for (const input of root.querySelectorAll(
        'input[type="number"][min="0"], input[data-price-input]',
      )) {
        const error = input.validity?.badInput
          ? "Escribe un número válido."
          : window.VSUtils.priceError(input.value);
        input.setCustomValidity(error);
        input.setAttribute("aria-invalid", String(Boolean(error)));
        if (error) {
          input.reportValidity();
          return false;
        }
      }
      return true;
    },
    guard(handler) {
      return async function (event) {
        event.preventDefault();
        const form = event.currentTarget;
        if (form.dataset.saving || !window.VSForms.validateNumbers(form))
          return;
        form.dataset.saving = "true";
        const buttons = [...form.querySelectorAll('[type="submit"]')];
        buttons.forEach((b) => (b.disabled = true));
        try {
          await handler.call(this, event);
        } catch (error) {
          VSUI.notice(
            "No se pudo confirmar la operación. Conserva el formulario. " +
              error.message,
          );
        } finally {
          delete form.dataset.saving;
          buttons.forEach((b) => (b.disabled = false));
        }
      };
    },
  };
}

if (typeof window !== "undefined") {
  function normalizeInput(input, options) {
    const { value, selectionStart, selectionEnd, selectionDirection } = input;
    const normalize = window.VSUtils.normalizeMeasureText;
    const normalized = normalize(value, options);
    if (value === normalized) return false;
    input.value = normalized;
    const position = (index) => {
      // Count removed characters before each edge of the selection.
      const leading = /^0+(?=\d)/.exec(value)?.[0].length || 0;
      const removed =
        (value.slice(0, index).match(/[.,]/g) || []).length -
        Number(/[.,]/.test(value.slice(0, index)));
      const added =
        options?.finish && value.startsWith(",") && normalized.startsWith("0")
          ? 1
          : 0;
      return Math.max(
        0,
        Math.min(
          normalized.length,
          index - Math.min(index, leading) - removed + added,
        ),
      );
    };
    if (selectionStart !== null)
      input.setSelectionRange(
        position(selectionStart),
        position(selectionEnd),
        selectionDirection,
      );
    return true;
  }
  function renderSuggestions(host, choices, choose) {
    const signature = JSON.stringify(choices);
    if (host.dataset.choices === signature) return;
    host.dataset.choices = signature;
    host.hidden = !choices.length;
    host.replaceChildren(
      ...choices.map((choice) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = choice.etiqueta;
        button.addEventListener("pointerdown", (event) =>
          event.preventDefault(),
        );
        button.addEventListener("click", () => choose(choice));
        return button;
      }),
    );
  }
  window.VSMeasureEntry = { normalizeInput, renderSuggestions };
}

// Entrada compartida de medidas. Las sugerencias se limitan a las piezas.
if (typeof window !== "undefined") {
  const U = window.VSUtils,
    confirmed = new WeakMap();
  const unit = () => {
    const value = VSStorage.read("vs-config-v1", {}).unit;
    return ["cm", "mm", "m"].includes(value) ? value : "m";
  };
  const display = (cm, selected = unit()) =>
    cm === "" || cm == null
      ? ""
      : selected === "m"
        ? U.formatMeters(cm)
        : selected === "mm"
          ? String(Math.round(U.num(cm) * 100) / 10)
          : String(cm);
  function read(input) {
    if (input.hasAttribute("data-measure-optional") && !input.value.trim())
      return { ok: true, cm: null, confirmation: "" };
    const selected = input.dataset.measureUnit || unit();
    const value = input.hasAttribute("data-measure-suggestions")
      ? U.normalizeMeasureText(input.value, {
          finish: true,
          paste: input.dataset.measureAmbiguous === "true",
        })
      : input.value;
    // Solo los croquis vectoriales admiten décimas de milímetro en metros.
    if (
      selected === "m" &&
      input.hasAttribute("data-vector-precision") &&
      /^\d+[.,]\d{4}$/.test(value.trim())
    ) {
      const tenths = Number(value.trim().replace(/[.,]/, ""));
      if (Number.isSafeInteger(tenths) && tenths > 0) {
        const cm = tenths / 100;
        return {
          ok: true,
          cm,
          mm: tenths / 10,
          error: "",
          confirmation: cm > 600 ? "¿Seguro? " + cm / 100 + " m" : "",
        };
      }
    }
    const parsed =
      selected === "m" ? U.parseMeters(value) : U.parseDimension(value);
    const cm =
      parsed.ok &&
      input.dataset.measureOriginal != null &&
      input.value === input.dataset.measureDisplay
        ? Number(input.dataset.measureOriginal)
        : parsed.ok
          ? U.dimensionToCm(selected === "m" ? value : parsed.value, selected)
          : null;
    return {
      ...parsed,
      cm,
      confirmation: parsed.ok && cm > 600 ? `¿Seguro? ${cm / 100} m` : "",
    };
  }
  function update(input) {
    const result = read(input);
    suggestions.get(input)?.();
    input.setCustomValidity(result.ok ? "" : result.error);
    input.setAttribute("aria-invalid", String(!result.ok));
    const hint = input.parentElement.querySelector(".measure-feedback");
    if (hint) {
      hint.textContent = result.ok
        ? result.cm == null
          ? "Opcional: puedes guardar solo el croquis."
          : "= " + U.formatMeasure(result.cm)
        : result.error;
      hint.classList.toggle("measure-error", !result.ok);
    }
    return result;
  }
  const acceptingMeasures = new WeakMap();
  async function accept(input) {
    const r = update(input);
    if (!r.ok) return false;
    if (r.confirmation && confirmed.get(input) !== input.value) {
      const value = input.value;
      let pending = acceptingMeasures.get(input);
      if (pending?.value !== value) {
        const answer = VSUI.confirm(r.confirmation).then((accepted) => {
          if (acceptingMeasures.get(input)?.answer === answer)
            acceptingMeasures.delete(input);
          if (input.value !== value) return false;
          if (!accepted) {
            input.setCustomValidity("Confirma la medida o corrígela.");
            return false;
          }
          confirmed.set(input, value);
          return true;
        });
        pending = { value, answer };
        acceptingMeasures.set(input, pending);
      }
      return pending.answer;
    }
    return true;
  }

  const suggestions = new WeakMap();
  function installSuggestions(input) {
    const host = document.createElement("span");
    host.className = "measure-suggestions";
    host.setAttribute("role", "group");
    host.setAttribute(
      "aria-label",
      "Sugerencias de " + (input.name || input.dataset.newMeasure),
    );
    const label = input.parentElement;
    const field = document.createElement("div");
    field.className = "measure-entry";
    label.before(field);
    field.append(label, host);
    const entry = window.VSMeasureEntry;
    suggestions.set(input, () => {
      const selected = input.dataset.measureUnit;
      const choices = U.measureSuggestions(input.value, selected).filter(
        ({ valor }) =>
          selected !== "mm" ||
          U.convertMeasureValue(valor, "mm", "cm") !== null,
      );
      entry.renderSuggestions(host, choices, ({ valor, unidad }) => {
        const converted = U.convertMeasureValue(valor, unidad, selected);
        if (converted === null) return;
        const cm = U.dimensionToCm(converted, selected);
        input.focus();
        set(input, cm, selected, converted);
        input.dispatchEvent(
          new CustomEvent("input", {
            bubbles: true,
            detail: "measure-suggestion",
          }),
        );
      });
    });
    input.addEventListener("compositionstart", () => {
      input.dataset.measureComposing = "true";
    });
    input.addEventListener("compositionend", () => {
      delete input.dataset.measureComposing;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    field.addEventListener("focusout", (event) => {
      if (
        !input.dataset.measureComposing &&
        !field.contains(event.relatedTarget)
      ) {
        finishEntry(input);
        update(input);
      }
    });
  }
  function finishEntry(input) {
    if (
      input.dataset.measureOriginal != null &&
      input.value === input.dataset.measureDisplay
    )
      return;
    if (
      suggestions.has(input) &&
      window.VSMeasureEntry.normalizeInput(input, {
        finish: true,
        paste: input.dataset.measureAmbiguous === "true",
      })
    )
      delete input.dataset.measureOriginal;
  }
  function init(root) {
    root.querySelectorAll("[data-measure]").forEach((input) => {
      if (input.dataset.measureReady) return;
      input.dataset.measureReady = "true";
      input.dataset.measureUnit = unit();
      input.type = "text";
      input.inputMode = "decimal";
      input.removeAttribute("min");
      input.removeAttribute("step");
      const hint = document.createElement("small");
      hint.className = "measure-feedback";
      hint.setAttribute("aria-live", "polite");
      hint.id = "measure-hint-" + crypto.randomUUID();
      input.setAttribute("aria-describedby", hint.id);
      input.after(hint);
      if (input.hasAttribute("data-measure-suggestions"))
        installSuggestions(input);
      input.addEventListener("input", (event) => {
        if (event.isComposing || input.dataset.measureComposing) return;
        if (event.detail !== "measure-suggestion") {
          delete input.dataset.measureOriginal;
          if (suggestions.has(input)) {
            const separators = (input.value.match(/[.,]/g) || []).length;
            if (separators <= 1) delete input.dataset.measureAmbiguous;
            if (
              /^(insertFromPaste|insertFromDrop)$/.test(
                event.inputType || "",
              ) &&
              separators > 1
            )
              input.dataset.measureAmbiguous = "true";
            window.VSMeasureEntry.normalizeInput(input, {
              paste: input.dataset.measureAmbiguous === "true",
            });
          }
        }
        update(input);
      });
      input.addEventListener("change", () => {
        if (suggestions.has(input)) update(input);
        else accept(input);
      });
      update(input);
    });
  }
  async function validate(root) {
    for (const input of root.querySelectorAll("[data-measure]")) {
      finishEntry(input);
      if (!(await accept(input))) {
        input.reportValidity();
        input.focus();
        return false;
      }
    }
    return true;
  }
  function set(input, cm, selected = unit(), value = display(cm, selected)) {
    input.dataset.measureUnit = selected;
    delete input.dataset.measureAmbiguous;
    input.value = value;
    input.dataset.measureDisplay = input.value;
    if (cm !== "" && cm != null) input.dataset.measureOriginal = String(cm);
    else delete input.dataset.measureOriginal;
    update(input);
  }
  window.VSMeasureInput = { unit, display, read, update, init, validate, set };
}

// Los importes admiten separadores españoles y conservan los errores en el campo.
if (typeof document !== "undefined") {
  for (const name of ["input", "change"]) {
    document.addEventListener(
      name,
      (event) => {
        const input = event.target;
        if (
          !input.matches?.(
            'input[data-price-input], input[type="number"][min="0"]',
          )
        )
          return;
        const error = input.validity?.badInput
          ? "Escribe un número válido."
          : VSUtils.priceError(input.value);
        input.setCustomValidity(error);
        input.setAttribute("aria-invalid", String(Boolean(error)));
        if (error) {
          if (name === "change") input.reportValidity();
          event.stopImmediatePropagation();
        } else if (name === "change" && input.value.trim()) {
          input.value = String(VSUtils.num(input.value));
        }
      },
      true,
    );
  }
}

// Conserva el select como valor del formulario y comparte un buscador entre pantallas.
if (typeof document !== "undefined") {
  const enhancedSelects = new WeakMap();
  const normalizeOption = (value) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es")
      .replace(/(\d)\s*\+\s*(?=\d)/g, "$1");
  const optionPageSize = 30;
  let picker;

  function openSelectSearch(select, title) {
    if (!picker) {
      picker = document.createElement("dialog");
      picker.className = "select-search-dialog";
      picker.setAttribute("aria-labelledby", "select-search-title");
      picker.innerHTML = `
        <div class="select-search-header">
          <h2 id="select-search-title"></h2>
          <button type="button" data-select-close>Cerrar</button>
        </div>
        <input type="search" aria-label="Buscar opciones" autocomplete="off" autofocus>
        <p class="muted" role="status"></p>
        <ul class="select-search-results"></ul>
        <div class="select-search-pages">
          <button type="button" data-select-page="-1">Anterior</button>
          <button type="button" data-select-page="1">Siguiente</button>
        </div>`;
      document.body.append(picker);
      picker.querySelector("[data-select-close]").onclick = () =>
        picker.close();
    }
    const search = picker.querySelector("input");
    const results = picker.querySelector("ul");
    const status = picker.querySelector("[role=status]");
    const pages = picker.querySelector(".select-search-pages");
    const previous = pages.querySelector('[data-select-page="-1"]');
    const next = pages.querySelector('[data-select-page="1"]');
    const options = Array.from(select.options)
      .filter((option) => !option.disabled && !option.hidden)
      .map((option) => ({
        option,
        group: option.closest("optgroup"),
        searchText: normalizeOption(
          [
            option.label,
            option.closest("optgroup")?.label,
            option.dataset.searchDetail,
            option.dataset.searchText,
          ]
            .filter(Boolean)
            .join(" "),
        ),
      }));
    let matches = options;
    let page = 0;
    function renderResults() {
      const start = page * optionPageSize;
      const end = Math.min(start + optionPageSize, matches.length);
      const fragment = document.createDocumentFragment();
      let previousGroup;
      for (const { option, group } of matches.slice(start, end)) {
        if (group && group !== previousGroup) {
          const heading = document.createElement("li");
          heading.className = "select-search-group";
          heading.textContent = group.label;
          fragment.append(heading);
        }
        previousGroup = group;
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.value = option.value;
        button.textContent = option.label;
        if (option.selected) button.setAttribute("aria-current", "true");
        if (option.dataset.searchDetail) {
          const detail = document.createElement("small");
          detail.textContent = option.dataset.searchDetail;
          button.append(detail);
        }
        button.onclick = () => {
          picker.close();
          if (!select.isConnected || option.selected) return;
          select.selectedIndex = option.index;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        };
        item.append(button);
        fragment.append(item);
      }
      results.replaceChildren(fragment);
      results.scrollTop = 0;
      status.textContent = matches.length
        ? `${start + 1}–${end} de ${matches.length} opciones`
        : "No hay opciones que coincidan.";
      pages.hidden = matches.length <= optionPageSize;
      previous.disabled = page === 0;
      next.disabled = end >= matches.length;
    }
    search.oninput = () => {
      const terms = normalizeOption(search.value.trim()).split(/\s+/);
      matches = options.filter(({ searchText }) =>
        terms.every((term) => searchText.includes(term)),
      );
      page = 0;
      renderResults();
    };
    search.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        picker.close();
        return;
      }
      const first = results.querySelector("button");
      if (event.key === "ArrowDown" && first) {
        event.preventDefault();
        first.focus();
      }
      if (event.key === "Enter" && matches.length === 1) {
        event.preventDefault();
        first.click();
      }
    };
    for (const button of [previous, next]) {
      button.onclick = () => {
        page += Number(button.dataset.selectPage);
        renderResults();
        results.querySelector("button")?.focus();
      };
    }
    picker.querySelector("h2").textContent = title;
    search.placeholder = select.dataset.searchSelect || "Escribe para buscar";
    search.value = "";
    renderResults();
    picker.showModal();
    search.focus();
  }

  window.VSSelectSearch = {
    init(root) {
      for (const select of root.querySelectorAll(
        "select[data-search-select]",
      )) {
        if (enhancedSelects.has(select)) {
          this.refresh(select);
          continue;
        }
        const label = select.parentElement;
        const title = label.textContent.replace(select.textContent, "").trim();
        const button = document.createElement("button");
        button.type = "button";
        button.id = `search-select-${crypto.randomUUID()}`;
        button.className = "select-search-trigger";
        button.setAttribute("aria-haspopup", "dialog");
        button.onclick = () => openSelectSearch(select, title);
        label.htmlFor = button.id;
        label.append(button);
        label.after(select);
        select.hidden = true;
        enhancedSelects.set(select, { button, title });
        select.addEventListener("change", () => this.refresh(select));
        select.addEventListener("invalid", (event) => {
          event.preventDefault();
          if (!picker?.open) button.click();
        });
        this.refresh(select);
      }
    },
    refresh(select) {
      const control = enhancedSelects.get(select);
      if (!control) return;
      const { button, title } = control;
      const value = select.selectedOptions[0]?.label || "Selecciona";
      button.textContent = value;
      button.setAttribute("aria-label", `${title} · ${value}`);
      button.disabled = select.disabled;
    },
    jobOption(job, selected = "", extraSearch = []) {
      const { esc, jobLabel, jobReference } = VSUtils;
      const detail = [job.direccion, job.poblacion].filter(Boolean).join(" · ");
      const search = [jobReference(job), job.descripcion, ...extraSearch]
        .filter(Boolean)
        .join(" ");
      return `<option value="${esc(job.id)}" data-search-detail="${esc(detail)}" data-search-text="${esc(search)}" ${job.id === selected ? "selected" : ""}>${esc(job.id)} · ${esc(jobLabel(job))}</option>`;
    },
  };
}

// Share the actual PDF from the app, without passing a viewer or blob URL.
if (typeof window !== "undefined") {
  const isAppleMobile = () =>
    typeof navigator !== "undefined" &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent || "") ||
      (/Macintosh/i.test(navigator.userAgent || "") &&
        navigator.maxTouchPoints > 1));
  const canShareFiles = (file) => {
    try {
      return (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (typeof navigator.canShare !== "function" ||
          navigator.canShare({ files: [file] }))
      );
    } catch {
      return false;
    }
  };
  window.VSDownloadFile = function (file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  window.VSSharePDF = function (file, save, status) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "primary";
    button.textContent = "Compartir PDF";
    const download = () => {
      if (typeof save === "function") save();
      else if (save && typeof save.click === "function") save.click();
      else window.VSDownloadFile(file);
      status.textContent =
        "PDF descargado. Adjunta este archivo desde Descargas o Archivos en la aplicación que elijas.";
    };
    button.onclick = async () => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        if (!canShareFiles(file)) {
          download();
          return;
        }
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error && error.name === "AbortError") return;
        if (
          error &&
          ["NotSupportedError", "TypeError", "NotAllowedError"].includes(
            error.name,
          )
        ) {
          download();
        } else {
          status.textContent =
            "No se pudo compartir el archivo PDF. Pulsa Compartir PDF para reintentarlo o descarga el PDF para adjuntarlo manualmente.";
        }
      } finally {
        button.disabled = false;
      }
    };
    return button;
  };
  window.VSShowPDFActions = function (host, file, message) {
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.textContent = message;
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Guardar PDF";
    const fallbackDownload = () => {
      window.VSDownloadFile(file);
      status.textContent = isAppleMobile()
        ? "Descarga iniciada. Búscala en Archivos o Descargas y comparte siempre el archivo, no la dirección del navegador."
        : "Descarga de PDF iniciada.";
    };
    save.onclick = async () => {
      if (!isAppleMobile() || !canShareFiles(file)) {
        fallbackDownload();
        return;
      }
      if (save.disabled) return;
      save.disabled = true;
      status.textContent =
        "En el menú, elige «Guardar en Archivos» para guardar el PDF en tu dispositivo.";
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error && error.name === "AbortError") {
          status.textContent = message;
          return;
        }
        if (
          error &&
          ["NotSupportedError", "NotAllowedError", "TypeError"].includes(
            error.name,
          )
        ) {
          fallbackDownload();
        } else {
          status.textContent =
            "No se pudo abrir el menú para guardar el PDF. Pulsa Guardar PDF para reintentarlo.";
        }
      } finally {
        save.disabled = false;
      }
    };
    host.replaceChildren(
      status,
      window.VSSharePDF(file, fallbackDownload, status),
      save,
    );
  };
}
