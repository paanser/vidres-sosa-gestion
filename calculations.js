"use strict";
(function (root) {
  const U =
    typeof module !== "undefined" ? require("./utils.js") : root.VSUtils;
  const mapfre =
    typeof module !== "undefined"
      ? require("./mapfre-tariff.js")
      : root.VSMapfreTariff;
  const { num, round6 } = U;
  const isNonGlass = (line) =>
    ["concept", "aluminum", "material"].includes(line.kind);
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const isQuoteUuid = (id) =>
    typeof id === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      id,
    );
  const aluminumMapfreWarning =
    "Un vidrio de tarifa MAPFRE no puede vincularse a una partida de aluminio.";
  function aluminumLinkError(lines) {
    if (
      !lines.some(
        (line) =>
          line?.parentAluminumId !== undefined ||
          (line?.kind === "aluminum" && line.id !== undefined),
      )
    )
      return "";
    const ids = new Set();
    const aluminum = new Set();
    for (const line of lines) {
      if (line?.id === undefined) continue;
      if (ids.has(line.id)) return "Hay identificadores de partida duplicados.";
      ids.add(line.id);
      if (line.kind !== "aluminum") continue;
      if (!isQuoteUuid(line.id)) return "Identificador de aluminio no válido.";
      aluminum.add(line.id);
    }
    for (const line of lines) {
      if (line?.parentAluminumId === undefined) continue;
      if (mapfre?.isLine(line)) return aluminumMapfreWarning;
      if (line.kind != null)
        return "Solo se pueden vincular vidrios a una partida de aluminio.";
      if (
        !isQuoteUuid(line.parentAluminumId) ||
        !aluminum.has(line.parentAluminumId)
      )
        return "El vidrio vinculado no tiene una partida de aluminio válida.";
    }
    return "";
  }
  function remapQuoteLineIds(lines, newId) {
    const ids = new Map();
    for (const line of lines) {
      if (!line.id) continue;
      const id = newId();
      ids.set(line.id, id);
      line.id = id;
    }
    for (const line of lines) {
      if (ids.has(line.parentAluminumId))
        line.parentAluminumId = ids.get(line.parentAluminumId);
      if (Array.isArray(line.distributionTargetIds))
        line.distributionTargetIds = line.distributionTargetIds.map(
          (id) => ids.get(id) ?? id,
        );
    }
  }
  function aluminumGroups(lines, amounts) {
    const aluminum = new Map();
    const parents = new Map();
    const children = new Set();
    lines.forEach((line, index) => {
      if (line.kind === "aluminum" && line.id) aluminum.set(line.id, index);
    });
    lines.forEach((line, index) => {
      const parent = aluminum.get(line.parentAluminumId);
      if (parent === undefined || line.kind != null || amounts[index].mapfre)
        return;
      children.add(index);
      if (!parents.has(parent)) parents.set(parent, { glass: [] });
      parents.get(parent).glass.push(index);
    });
    for (const [parent, group] of parents) {
      const indexes = [parent, ...group.glass];
      for (const field of [
        "sale",
        "materialCost",
        "materialMargin",
        "additionalAmount",
      ])
        group[field] = round2(
          indexes.reduce((sum, index) => sum + amounts[index][field], 0),
        );
      // Los materiales incluidos en el vidrio se cobran en la salida de cliente.
      group.customerSale = round2(
        group.sale +
          group.glass.reduce(
            (sum, index) => sum + (amounts[index].includedMaterialSale ?? 0),
            0,
          ),
      );
    }
    return { parents, children };
  }
  const laborFields = [
    "laborInputMode",
    "laborHours",
    "laborHourlyRate",
    "distributionMode",
    "distributionTargetIds",
  ];
  const hasLaborFields = (line) =>
    laborFields.some((key) => Object.hasOwn(line, key));
  function laborAmount(hours, rate) {
    const units = (value) => {
      if (!["number", "string"].includes(typeof value)) return null;
      const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(String(value).trim());
      if (!match) return null;
      const hundredths =
        Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
      return hundredths <= 1e8 ? BigInt(hundredths) : null;
    };
    const h = units(hours),
      r = units(rate);
    return h === null || r === null ? null : Number((h * r + 50n) / 100n) / 100;
  }
  const isLaborTarget = (line) =>
    (line.kind === "aluminum" || line.kind == null) &&
    line.parentAluminumId === undefined &&
    !mapfre?.isLine(line);
  const saleCents = (value) => Math.round(value * 100);

  function allocateLabor(total, selected) {
    // Los restos son enteros sobre el mismo denominador; el UUID desempata sin depender del orden.
    const weight = selected.reduce(
      (sum, item) => sum + BigInt(item.weight),
      0n,
    );
    const shares = selected.map((item) => {
      const weighted = BigInt(total) * BigInt(item.weight);
      return {
        ...item,
        cents: Number(weighted / weight),
        remainder: weighted % weight,
      };
    });
    const residual = total - shares.reduce((sum, item) => sum + item.cents, 0);
    shares.sort((a, b) =>
      a.remainder === b.remainder
        ? a.id < b.id
          ? -1
          : 1
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
    for (let i = 0; i < residual; i++) shares[i].cents++;
    return new Map(shares.map(({ index, cents }) => [index, cents]));
  }
  function customerQuoteLines(quote, breakdown) {
    const lines = quote.lines;
    const { parents, children } = aluminumGroups(lines, breakdown.lines);
    // El vidrio independiente ya lleva los materiales incluidos y deja fuera sus filas separadas.
    const originalSale = (index) => {
      const line = breakdown.lines[index];
      return (
        parents.get(index)?.customerSale ??
        (isNonGlass(lines[index]) || line.mapfre ? line.sale : line.glassSale)
      );
    };
    const allocations = new Map(),
      errors = new Map(),
      additions = new Map();
    const targets = new Map(),
      ids = new Set();
    let invalidIds = false;
    lines.forEach((line, index) => {
      if (line.id === undefined) return;
      if (isLaborTarget(line) && !isQuoteUuid(line.id)) invalidIds = true;
      if (ids.has(line.id)) invalidIds = true;
      ids.add(line.id);
      if (isLaborTarget(line)) {
        const weight = saleCents(originalSale(index));
        targets.set(line.id, { id: line.id, index, weight });
      }
    });
    const usesLaborFields = lines.some(hasLaborFields);
    if (usesLaborFields && invalidIds)
      errors.set(-1, "Identificadores de partida no válidos o duplicados.");
    lines.forEach((line, index) => {
      if (!hasLaborFields(line)) return;
      const {
        laborInputMode = "amount",
        distributionMode = "separate",
        distributionTargetIds = [],
      } = line;
      const error = (message) => errors.set(index, message);
      if (
        line.kind !== "concept" ||
        mapfre?.isLine(line) ||
        !["amount", "hours"].includes(laborInputMode) ||
        !["separate", "allocate"].includes(distributionMode)
      )
        return error("Modo de mano de obra no válido.");
      if (laborInputMode === "hours") {
        const amount = laborAmount(line.laborHours, line.laborHourlyRate);
        if (amount === null)
          return error(
            "Introduce horas y tarifa entre 0 y 1.000.000, con hasta dos decimales.",
          );
        if (
          !["string", "number"].includes(typeof line.amount) ||
          !String(line.amount).trim() ||
          Number(line.amount) !== amount
        )
          return error(
            "El importe de mano de obra debe coincidir con las horas por la tarifa.",
          );
      } else if (
        Object.hasOwn(line, "laborHours") ||
        Object.hasOwn(line, "laborHourlyRate")
      ) {
        return error("Las horas y la tarifa requieren el modo Horas × tarifa.");
      }
      if (
        !Array.isArray(distributionTargetIds) ||
        distributionTargetIds.length > 200 ||
        new Set(distributionTargetIds).size !== distributionTargetIds.length ||
        (distributionMode === "separate" && distributionTargetIds.length)
      )
        return error("Selección de partidas para el reparto no válida.");
      if (distributionMode === "separate") return;
      if (!distributionTargetIds.length)
        return error(
          "Selecciona al menos una partida para repartir la mano de obra.",
        );
      const selected = distributionTargetIds.map((id) => targets.get(id));
      if (selected.some((target) => !target || !isQuoteUuid(target.id)))
        return error(
          "Una partida seleccionada ya no está disponible. Quita esa selección y revisa el reparto.",
        );
      if (
        selected.some(
          ({ weight }) => !Number.isSafeInteger(weight) || weight < 0,
        ) ||
        !selected.some(({ weight }) => weight > 0)
      )
        return error(
          "Selecciona partidas con un importe de venta positivo para calcular el reparto.",
        );
      if (
        !["number", "string"].includes(typeof line.amount) ||
        !String(line.amount).trim() ||
        U.priceError(line.amount) ||
        num(line.amount) > 1e12
      )
        return error("Introduce un importe de mano de obra válido.");
      const shares = allocateLabor(
        saleCents(breakdown.lines[index].sale),
        selected,
      );
      allocations.set(index, shares);
      for (const [target, cents] of shares)
        additions.set(target, (additions.get(target) || 0) + cents);
    });
    const adjustment = allocations.size
      ? saleCents(breakdown.totals.base) -
        lines.reduce(
          (sum, line, index) => {
            if (children.has(index) || breakdown.lines[index].includedInGlass)
              return sum;
            const value = breakdown.lines[index];
            return (
              sum +
              saleCents(originalSale(index)) +
              (!isNonGlass(line) && !value.mapfre
                ? saleCents(value.extraSale) + saleCents(value.energySale)
                : 0)
            );
          },
          saleCents(breakdown.mapfre?.interventionAmount ?? 0),
        )
      : 0;
    return {
      parents,
      children,
      allocations,
      errors,
      additions,
      adjustment,
      sale: (index) =>
        additions.has(index)
          ? round2(originalSale(index) + additions.get(index) / 100)
          : originalSale(index),
    };
  }
  // Solo espesores explícitos; los códigos de capas y las cámaras no son vidrio.
  function glassThickness(name) {
    const text = String(name || "")
      .replace(/^tarifa\s+[^·]+·\s*/i, "")
      .split("·")[0]
      .replace(/(\d{1,2})\s*\/\s*(\d{1,2})[.,][1-9](?=\s|\(|$)/g, "$1+$2")
      .replace(/(\d+\s*\+\s*\d+(?:\s*\+\s*\d+)*)[.,][1-9](?=\s|\(|$)/g, "$1");
    const plus = text.match(
      /(?:^|\s)(\d+(?:[.,]\d+)?(?:\s*\+\s*\d+(?:[.,]\d+)?)+)(?:\s|$)/,
    );
    if (plus) return plus[1].split("+").reduce((sum, n) => sum + num(n), 0);
    const laminate = text.match(
      /(?:^|\s)(\d{2}|\d{3}|\d{4})[.,][1-9](?!\s*mm\b)(?=\s|\(|$)/i,
    );
    if (laminate) {
      const digits = laminate[1],
        half = digits.length / 2;
      if (digits.length === 3)
        return [...digits].reduce((sum, n) => sum + Number(n), 0);
      return Number(digits.slice(0, half)) + Number(digits.slice(half));
    }
    const parts = text
      .split(/\s+/)
      .filter((p) => /^\d+(?:[.,]\d+)?(?:mm)?$/i.test(p));
    const last = parts.pop() || "";
    const hasMm = /mm$/i.test(last);
    const value = num(last.replace(/mm$/i, ""));
    return value > 0 && value <= (hasMm ? 60 : 40) ? value : 0;
  }
  function inferThickness(line) {
    if (isNonGlass(line)) return 0;
    if (!line.doubleGlazing) return glassThickness(line.glass);
    const base = (line.doubleComposition || "4/16/4").split("/");
    if (base.length !== 3) return 0;
    const first = glassThickness(line.faceOne ? line.faceOneName : base[0]);
    const second = glassThickness(line.faceTwo ? line.faceTwoName : base[2]);
    return first && second ? first + second : 0;
  }
  // Tabla de recargos de doble acristalamiento. Medidas internas en cm.
  const surchargeRules = [
    {
      id: "angles",
      label: "Cada ángulo distinto de 90°",
      percent: 15,
      minimum: 12,
      count: true,
    },
    { id: "blunt", label: "Punta roma", percent: 20, minimum: 10 },
    {
      id: "curves",
      label: "Cada lado con forma curva",
      percent: 50,
      minimum: 30,
      count: true,
    },
    { id: "circles", label: "Círculos", percent: 100, minimum: 50 },
    {
      id: "drills",
      label: "Taquillas / Escuadras / Taladros",
      percent: 100,
      minimum: 50,
    },
    { id: "regular", label: "Formas regulares", percent: 100, minimum: 50 },
    { id: "template", label: "Formas s/plantilla", percent: 150, minimum: 50 },
    { id: "irregular", label: "Formas irregulares", percent: 200, minimum: 75 },
    {
      id: "longSide",
      label: "Un lado superior a 2.400 mm",
      percent: 20,
      automatic: true,
    },
    {
      id: "area4",
      label: "Superficie superior a 4 m²",
      percent: 25,
      automatic: true,
    },
    {
      id: "area5",
      label: "Superficie superior a 5 m²",
      percent: 50,
      automatic: true,
    },
    {
      id: "area8",
      label: "Superficie superior a 8 m²",
      percent: 100,
      automatic: true,
    },
  ];
  const machiningTypes = [
    {
      id: "escuadra",
      label: "Escuadra / cajeado",
      singular: "escuadra",
      plural: "escuadras",
    },
    {
      id: "taladro",
      label: "Taladro",
      singular: "taladro",
      plural: "taladros",
    },
    {
      id: "muesca",
      label: "Muesca bisagra / pomo",
      singular: "muesca",
      plural: "muescas",
    },
    {
      id: "bisel",
      label: "Biselado",
      singular: "biselado",
      plural: "biselados",
    },
    {
      id: "otro",
      label: "Otro mecanizado",
      singular: "mecanizado",
      plural: "mecanizados",
    },
  ];
  const shapeSurchargeIds = [
    "angles",
    "blunt",
    "curves",
    "circles",
    "drills",
    "regular",
    "template",
    "irregular",
  ];
  const familyShapeTables = {
    mono: {
      angles: { percent: 12, minimum: 7 },
      blunt: { percent: 15, minimum: 7 },
      curves: { percent: 30, minimum: 15 },
      circles: { percent: 100, minimum: 25 },
      drills: { percent: 100, minimum: 25 },
      regular: { percent: 100, minimum: 25 },
      template: { percent: 150, minimum: 50 },
      irregular: { percent: 200, minimum: 75 },
    },
    laminated: {
      angles: { percent: 15, minimum: 10 },
      blunt: { percent: 20, minimum: 10 },
      curves: { percent: 40, minimum: 20 },
      circles: { percent: 100, minimum: 30 },
      drills: { percent: 100, minimum: 30 },
      regular: { percent: 100, minimum: 30 },
      template: { percent: 150, minimum: 50 },
      irregular: { percent: 200, minimum: 75 },
    },
  };
  function effectiveFamily(line) {
    return (
      line.supplementFamily ||
      (line.doubleGlazing
        ? "double"
        : /laminad|\+|\b\d{2}[.,][1-9]/i.test(line.glass || "")
          ? "laminated"
          : "mono")
    );
  }
  function hasExplicitShapeSurcharges(line) {
    return shapeSurchargeIds.some((id) =>
      id === "angles" || id === "curves"
        ? Math.floor(num(line["surcharge_" + id])) > 0
        : line["surcharge_" + id] === true,
    );
  }
  function shapeRulesForLine(line) {
    const family = effectiveFamily(line);
    const overrides = familyShapeTables[family];
    return surchargeRules
      .filter((r) => !r.automatic)
      .map((r) => (overrides?.[r.id] ? { ...r, ...overrides[r.id] } : r));
  }
  function bluntCount(value) {
    if (!["number", "string"].includes(typeof value)) return null;
    const raw = String(value ?? "").trim();
    if (!/^\d+$/.test(raw)) return null;
    const count = Number(raw);
    return Number.isInteger(count) && count >= 1 && count <= 100 ? count : null;
  }
  function bluntUnitPrice(value) {
    if (!["number", "string"].includes(typeof value)) return null;
    const raw = String(value ?? "")
      .trim()
      .replace(",", ".");
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
    const price = Number(raw);
    return price <= 1000000 ? price : null;
  }
  function bluntSelected(line) {
    return (
      !isNonGlass(line) &&
      (line.surcharge_blunt === true ||
        (!line.doubleGlazing && Number(line.shape) === 2))
    );
  }
  function bluntDetails(line, qty, applied = true) {
    if (line.bluntPricingVersion !== 1 || !bluntSelected(line)) return null;
    const count = bluntCount(line.bluntCount);
    const unitPrice = bluntUnitPrice(line.bluntUnitPrice);
    const missingPrice = unitPrice === null || !line.bluntTariffId;
    const missing =
      count === null
        ? "Introduce entre 1 y 100 puntas romas por pieza."
        : missingPrice
          ? "Precio de punta roma pendiente en tarifa."
          : "";
    return {
      count,
      qty,
      unitPrice,
      applied,
      missing,
      missingPrice,
      amount: applied && !missing ? round2(count * qty * unitPrice) : 0,
    };
  }
  function machiningDetails(line, qty) {
    if (
      isNonGlass(line) ||
      !Array.isArray(line.machining) ||
      !line.machining.length
    )
      return { items: [], total: 0, missing: "" };
    const hasMeasures = num(line.w) > 0 && num(line.h) > 0;
    const items = line.machining.map((entry) => {
      const type = String(entry?.type || "");
      const meta = machiningTypes.find((t) => t.id === type);
      const customLabel = String(entry?.label || "").trim();
      const count = bluntCount(entry?.count);
      const unitPrice = bluntUnitPrice(entry?.unitPrice);
      const missing = !meta
        ? "Selecciona el tipo de mecanizado."
        : type === "otro" && !customLabel
          ? "Escribe la descripción del mecanizado."
          : count === null
            ? "Introduce entre 1 y 100 unidades por pieza."
            : unitPrice === null
              ? "Introduce el precio por unidad del mecanizado."
              : "";
      const displayLabel = customLabel || meta?.label || "Mecanizado";
      const amount =
        !missing && hasMeasures ? round2(count * qty * unitPrice) : 0;
      return {
        type,
        label: displayLabel,
        customLabel,
        count,
        qty,
        unitPrice,
        missing,
        amount,
      };
    });
    return {
      items,
      total: round2(items.reduce((sum, item) => sum + item.amount, 0)),
      missing: items.find((item) => item.missing)?.missing || "",
    };
  }
  function glassWorkSummary(line, result) {
    if (!line || isNonGlass(line)) return [];
    const parts = [];
    const explicit = hasExplicitShapeSurcharges(line);
    if (!line.doubleGlazing && !explicit && Number(line.shape) > 0) {
      const legacyLabels = {
        1: "ángulo ≠ 90°",
        2: "punta roma",
        3: "lado curvo",
        4: "círculo, escuadra o forma regular",
        5: "forma s/plantilla",
        6: "forma irregular",
      };
      const code = Number(line.shape);
      if (legacyLabels[code] && !(code === 2 && line.bluntPricingVersion === 1))
        parts.push(legacyLabels[code]);
    } else if (explicit || line.doubleGlazing) {
      const shapeLabels = {
        angles: (n) => (n === 1 ? "1 ángulo ≠ 90°" : `${n} ángulos ≠ 90°`),
        curves: (n) => (n === 1 ? "1 lado curvo" : `${n} lados curvos`),
        circles: () => "círculo",
        drills: () => "taquilla / escuadra / taladro",
        regular: () => "forma regular",
        template: () => "forma s/plantilla",
        irregular: () => "forma irregular",
        blunt: () => "punta roma",
      };
      for (const id of shapeSurchargeIds) {
        if (id === "blunt" && line.bluntPricingVersion === 1) continue;
        const count =
          id === "angles" || id === "curves"
            ? Math.max(0, Math.floor(num(line["surcharge_" + id])))
            : line["surcharge_" + id] === true
              ? 1
              : 0;
        if (!count) continue;
        const appliedRule = result?.surcharges?.find((r) => r.id === id);
        if (appliedRule && appliedRule.applied === false) continue;
        parts.push(shapeLabels[id](count));
      }
    }
    const blunt =
      result?.blunt ??
      (line.bluntPricingVersion === 1 && bluntSelected(line)
        ? bluntDetails(line, Math.max(1, Math.floor(num(line.qty) || 1)))
        : null);
    if (blunt && !blunt.missing && blunt.applied !== false) {
      parts.push(
        blunt.count === 1 ? "1 punta roma" : `${blunt.count} puntas romas`,
      );
    }
    const items =
      result?.machining?.items ??
      machiningDetails(line, Math.max(1, Math.floor(num(line.qty) || 1))).items;
    for (const item of items) {
      if (item.missing || !item.count) continue;
      const meta = machiningTypes.find((t) => t.id === item.type);
      if (item.customLabel) {
        parts.push(
          item.count === 1
            ? item.customLabel
            : `${item.count} × ${item.customLabel}`,
        );
      } else if (meta) {
        parts.push(
          item.count === 1
            ? `1 ${meta.singular}`
            : `${item.count} ${meta.plural}`,
        );
      }
    }
    return parts;
  }
  function glassSurcharges(line, config, area, qty) {
    if (isNonGlass(line) || num(line.w) <= 0 || num(line.h) <= 0) return [];
    if (!line.doubleGlazing) {
      if (!hasExplicitShapeSurcharges(line)) return [];
      return shapeRulesForLine(line).flatMap((rule) => {
        if (rule.id === "blunt" && line.bluntPricingVersion === 1) return [];
        const count = rule.count
          ? Math.max(0, Math.floor(num(line["surcharge_" + rule.id])))
          : line["surcharge_" + rule.id] === true
            ? 1
            : 0;
        if (!count) return [];
        const amount =
          Math.max(
            (area * num(line.price) * rule.percent) / 100,
            rule.minimum || 0,
          ) *
          count *
          qty;
        return [{ ...rule, count, applied: true, amount }];
      });
    }
    const real = Math.round(num(line.w) * num(line.h) * 10000) / 100000000;
    const tier =
      real > 8 ? "area8" : real > 5 ? "area5" : real > 4 ? "area4" : "";
    return surchargeRules.flatMap((rule) => {
      if (rule.id === "blunt" && line.bluntPricingVersion === 1) return [];
      const count = rule.automatic
        ? (
            rule.id === "longSide"
              ? Math.max(num(line.w), num(line.h)) > 240
              : rule.id === tier
          )
          ? 1
          : 0
        : rule.count
          ? Math.max(0, Math.floor(num(line["surcharge_" + rule.id])))
          : line["surcharge_" + rule.id] === true
            ? 1
            : 0;
      if (!count) return [];
      // Presupuestos anteriores a esta opción no guardaban reglas. Aplícalas
      // por defecto; una desactivación explícita sigue prevaleciendo.
      const applied = config.surchargeRules?.[rule.id] !== false;
      const amount =
        Math.max(
          (area * num(line.price) * rule.percent) / 100,
          rule.minimum || 0,
        ) *
        count *
        qty;
      return [{ ...rule, count, applied, amount: applied ? amount : 0 }];
    });
  }
  function supplements(line, area, qty) {
    if (
      line.doubleGlazing ||
      isNonGlass(line) ||
      num(line.w) <= 0 ||
      num(line.h) <= 0
    )
      return { size: 0, surface: 0, shape: 0, supplementTotal: 0 };
    const family = effectiveFamily(line);
    const side = Math.max(num(line.w), num(line.h));
    const real = (num(line.w) * num(line.h)) / 10000;
    const sizeRate =
      side > 321 && family === "laminated" ? 30 : side > 240 ? 20 : 0;
    const areaRate =
      family === "double"
        ? real > 8
          ? 100
          : real > 5
            ? 50
            : real > 4
              ? 25
              : 0
        : real > 6
          ? 20
          : real > 4
            ? 10
            : 0;
    const base = area * num(line.price) * qty;
    const size = line.sizeSupplement !== false ? (base * sizeRate) / 100 : 0;
    const surface = line.areaSupplement !== false ? (base * areaRate) / 100 : 0;
    const rules =
      family === "double"
        ? [
            [15, 12],
            [20, 10],
            [50, 30],
            [100, 50],
            [150, 50],
            [200, 75],
          ]
        : family === "laminated"
          ? [
              [15, 10],
              [20, 10],
              [40, 20],
              [100, 30],
              [150, 50],
              [200, 75],
            ]
          : [
              [12, 7],
              [15, 7],
              [30, 15],
              [100, 25],
              [150, 50],
              [200, 75],
            ];
    const rule = rules[Number(line.shape) - 1];
    const shape =
      !hasExplicitShapeSurcharges(line) &&
      rule &&
      real > 0 &&
      !(Number(line.shape) === 2 && line.bluntPricingVersion === 1)
        ? Math.max((base * rule[0]) / 100, rule[1] * qty)
        : 0;
    return {
      size,
      surface,
      shape,
      sizeRate,
      areaRate,
      supplementTotal: size + surface + shape,
    };
  }
  function calc(line, config = {}) {
    const w = num(line.w),
      h = num(line.h),
      aw = round6(w),
      ah = round6(h),
      qty = Math.max(1, Math.floor(num(line.qty) || 1));
    const sides = [...new Set(line.sides || [])].filter((s) =>
      ["top", "bottom", "left", "right"].includes(s),
    );
    const ml = sides.reduce(
        (n, s) => n + (s === "top" || s === "bottom" ? w : h) / 100,
        0,
      ),
      area = Math.max(
        (aw * ah) / 10000,
        w > 0 && h > 0 && !isNonGlass(line)
          ? config.minimumArea === "auto"
            ? line.doubleGlazing
              ? 0.7
              : 0.5
            : num(config.minimumArea)
          : 0,
      ),
      real = (w * h) / 10000;
    const edgeParts = line.doubleGlazing ? 2 : 1;
    const glassUnitCost = area * num(line.price);
    const polishingUnitCost = ml * edgeParts * num(line.edgePrice);
    const subtotal = (glassUnitCost + polishingUnitCost) * qty;
    const thickness = num(line.thickness);
    const weight = isNonGlass(line) ? 0 : real * qty * thickness * 2.5;
    const energyRate = config.energyDisabled === true ? 0 : num(config.energy);
    let energy = 0;
    if (config.energyMode === "kg") energy = weight * energyRate;
    if (config.energyMode === "percent") energy = (subtotal * energyRate) / 100;
    if (config.energyMode === "m2") energy = area * qty * energyRate;
    const extras = supplements(line, area, qty);
    const surcharges = glassSurcharges(line, config, area, qty);
    const blunt = bluntDetails(
      line,
      qty,
      !line.doubleGlazing || config.surchargeRules?.blunt !== false,
    );
    if (blunt && !(w > 0 && h > 0)) blunt.amount = 0;
    const bluntAmount = blunt?.amount ?? 0;
    const machining = machiningDetails(line, qty);
    const machiningTotal = machining.total;
    const surcharge =
      surcharges.reduce((sum, item) => sum + item.amount, 0) +
      (line.doubleGlazing ? bluntAmount : 0);
    return {
      ...extras,
      blunt,
      machining,
      machiningTotal,
      supplementTotal:
        extras.supplementTotal +
        (line.doubleGlazing ? 0 : bluntAmount + surcharge) +
        machiningTotal,
      surcharges,
      surcharge,
      w,
      h,
      aw,
      ah,
      real,
      area,
      ml,
      edgeParts,
      qty,
      weight,
      thickness,
      energy,
      glassUnitCost,
      polishingUnitCost,
      total:
        subtotal +
        energy +
        surcharge +
        extras.supplementTotal +
        (line.doubleGlazing ? 0 : bluntAmount) +
        machiningTotal,
    };
  }
  function totals(lines, config = {}) {
    const base = round2(lines.reduce((n, l) => n + calc(l, config).total, 0)),
      rate = config.vat === "" || config.vat == null ? 21 : num(config.vat),
      iva = round2((base * rate) / 100);
    return { base, iva, total: round2(base + iva) };
  }
  function materialMeasure(line) {
    if (line.kind !== "material" || !line.materialSnapshot) return null;
    return {
      quantity: num(line.materialQuantity),
      unit:
        line.materialSnapshot.unit === "barra" &&
        line.materialQuantityUnit === "m"
          ? "m"
          : line.materialSnapshot.unit,
    };
  }
  function materialPurchaseUnits(line) {
    const measure = materialMeasure(line);
    if (!measure) return null;
    const length = num(
      line.materialBarLength ?? line.materialSnapshot.barLength,
    );
    const meters =
      line.materialSnapshot.unit === "barra" && measure.unit === "m";
    return meters ? (length ? measure.quantity / length : 0) : measure.quantity;
  }
  function materialCost(line) {
    const quantity = materialPurchaseUnits(line);
    return quantity == null
      ? num(line.amount)
      : quantity * num(line.materialUnitPrice ?? line.materialSnapshot.price);
  }
  function materialFixedSale(line) {
    if (line.materialSaleUnitPrice == null || line.materialSaleUnitPrice === "")
      return null;
    const quantity = materialPurchaseUnits(line);
    return quantity == null ? null : quantity * num(line.materialSaleUnitPrice);
  }
  const marginFactor = (rate, mode) =>
    mode === "sale"
      ? rate < 100
        ? 1 / (1 - rate / 100)
        : NaN
      : 1 + rate / 100;
  const glassMarginMode = (config) =>
    config.marginScope !== "glass" && config.marginMode === "sale"
      ? "sale"
      : "cost";

  function defaultMaterialPricing(snapshot, pricing = {}, config = {}) {
    if ((snapshot.salePrice ?? snapshot.listPrice) != null)
      return { materialPricingMode: "tariff" };
    if (pricing.margin != null && pricing.margin !== "")
      return { materialPricingMode: "quoteMargin" };
    return {
      materialPricingMode: "customMargin",
      materialMarginBase: "cost",
      materialMarginMode: "cost",
      materialMargin: num(config.materialMargin),
    };
  }
  function materialPricing(line, pricing = {}) {
    const snapshot = line.materialSnapshot;
    if (!snapshot) return null;
    const value = (input) => {
      if (typeof input === "number")
        return Number.isFinite(input) && input >= 0 ? input : NaN;
      if (typeof input !== "string" || !input.trim() || U.priceError(input))
        return NaN;
      return num(input);
    };
    const costUnit = value(line.materialUnitPrice ?? snapshot.price);
    const quantity = materialPurchaseUnits(line);
    if (!(quantity > 0) || !Number.isFinite(costUnit)) return null;
    let unitSale;
    switch (line.materialPricingMode) {
      case "tariff":
        unitSale = value(snapshot.salePrice ?? snapshot.listPrice);
        break;
      case "quoteMargin":
        unitSale =
          costUnit *
          marginFactor(
            value(pricing.margin === "" ? 0 : (pricing.margin ?? 0)),
            glassMarginMode(pricing),
          );
        break;
      case "customMargin": {
        if (
          !["list", "cost"].includes(line.materialMarginBase) ||
          !["cost", "sale"].includes(line.materialMarginMode)
        )
          return null;
        const base =
          line.materialMarginBase === "list"
            ? value(snapshot.listPrice)
            : costUnit;
        unitSale =
          base *
          marginFactor(value(line.materialMargin), line.materialMarginMode);
        break;
      }
      case "fixed":
        unitSale = value(line.materialSaleUnitPrice);
        break;
      default:
        return null;
    }
    const round = (amount) => round2(amount + amount * Number.EPSILON);
    const cost = round(costUnit * quantity);
    const sale = round(unitSale * quantity);
    const profit = round2(sale - cost);
    const vat = round2(
      (sale * value(pricing.vat === "" ? 21 : (pricing.vat ?? 21))) / 100,
    );
    if (![unitSale, cost, sale, profit, vat].every(Number.isFinite))
      return null;
    return {
      unitSale,
      cost,
      sale,
      profit,
      vat,
      percentOnSale: sale > 0 ? (profit / sale) * 100 : null,
      percentOnCost: cost > 0 ? (profit / cost) * 100 : null,
    };
  }
  function includeMaterials(quote, results) {
    const glass = [];
    const materials = [];
    quote.lines.forEach((line, index) => {
      const result = results[index];
      const area = result.area * result.qty;
      if (!isNonGlass(line) && !result.mapfre && area > 0)
        glass.push({ result, area });
      if (line.kind === "material" && line.extraMode === "included")
        materials.push(result);
    });
    if (!glass.length || !materials.length) return;
    const totalArea = glass.reduce((sum, line) => sum + line.area, 0);
    const totalCents = materials.reduce(
      (sum, material) => sum + Math.round(material.sale * 100),
      0,
    );
    for (const material of materials) material.includedInGlass = true;
    let areaSoFar = 0;
    let allocated = 0;
    glass.forEach(({ result, area }, index) => {
      areaSoFar += area;
      const cents =
        index === glass.length - 1
          ? totalCents
          : Math.round(totalCents * (areaSoFar / totalArea));
      result.includedMaterialSale = (cents - allocated) / 100;
      result.glassSale = round2(result.glassSale + result.includedMaterialSale);
      allocated = cents;
    });
  }
  // Los importes adicionales son por línea completa, no por pieza.
  // El margen del vidrio incluye el pulido y los recargos calculados.
  function quoteDetails(quote) {
    const config = quote.pricing || {},
      marginRate = num(config.margin),
      factor = marginFactor(marginRate, glassMarginMode(config)),
      lines = quote.lines.map((line) => {
        if (mapfre?.isLine(line)) {
          const result = mapfre.lineDetails(line);
          return {
            mapfre: result,
            sale: result.amount ?? 0,
            cost: 0,
            margin: 0,
            materialCost: 0,
            materialMargin: 0,
            additionalAmount: 0,
            area: 0,
          };
        }
        if (line.kind === "aluminum" || line.kind === "material") {
          if (line.kind === "material" && line.materialPricingMode != null) {
            const result = materialPricing(line, config);
            const cost = result?.cost ?? NaN,
              sale = result?.sale ?? NaN,
              margin = result?.profit ?? NaN;
            return {
              ...calc({}, {}),
              cost,
              sale,
              margin,
              materialCost: cost,
              materialMargin: margin,
              additionalAmount: 0,
              glassCost: 0,
              extraCost: 0,
              glassSale: sale,
              extraSale: 0,
              separate: false,
              energySale: 0,
            };
          }
          const rate =
            line.kind === "aluminum"
              ? line.aluminumMargin
              : line.materialMargin;
          // Corrige el error de coma flotante al multiplicar cantidades por precios.
          const round =
            line.kind === "material" && line.materialSnapshot
              ? (value) => round2(value + value * Number.EPSILON)
              : round2;
          const cost = round(materialCost(line));
          const mode =
            line.kind === "material" && line.materialMarginMode === "sale"
              ? "sale"
              : "cost";
          const sale = round(
            materialFixedSale(line) ?? cost * marginFactor(num(rate), mode),
          );
          const margin = round2(sale - cost);
          return {
            ...calc({}, {}),
            cost,
            sale,
            margin,
            materialCost: cost,
            materialMargin: margin,
            additionalAmount: 0,
            glassCost: 0,
            extraCost: 0,
            glassSale: sale,
            extraSale: 0,
            separate: false,
            energySale: 0,
          };
        }
        const dimensions = calc(line, config),
          isConcept = line.kind === "concept",
          fixedPrice = config.priceMode === "fixed",
          glassSaleRate = fixedPrice
            ? num(config.fixedPrice)
            : num(line.price) * factor,
          glassCost = round2(isConcept ? num(line.amount) : dimensions.total),
          extraCost = isConcept ? 0 : round2(num(line.extraAmount)),
          cost = round2(glassCost + extraCost),
          sale = round2(
            isConcept
              ? cost
              : fixedPrice
                ? cost +
                  dimensions.area *
                    dimensions.qty *
                    (num(config.fixedPrice) - num(line.price))
                : glassCost * factor + extraCost,
          ),
          separate = line.extraMode === "separate",
          extraSale = separate ? extraCost : 0,
          energySale =
            config.energySeparate === true && !isConcept
              ? round2(dimensions.energy * (fixedPrice ? 1 : factor))
              : 0;
        const lineMaterialCost = isConcept ? 0 : glassCost;
        const additionalAmount = isConcept ? sale : extraCost;
        return {
          ...dimensions,
          glassCost,
          extraCost,
          cost,
          margin: round2(sale - cost),
          materialCost: lineMaterialCost,
          additionalAmount,
          materialMargin: round2(sale - additionalAmount - lineMaterialCost),
          sale,
          glassSaleRate,
          glassSale: round2(sale - extraSale - energySale),
          energySale,
          extraSale,
          separate,
        };
      });
    includeMaterials(quote, lines);
    const mapfreLines = lines.flatMap((line) =>
      line.mapfre ? [line.mapfre] : [],
    );
    const baremo = mapfreLines.length
      ? mapfre.summarize(mapfreLines, quote.mapfreIntervention !== false)
      : null;
    const commercialLines = baremo
      ? quote.lines.filter((line) => !mapfre.isLine(line))
      : quote.lines;
    // Sin opciones nuevas se conserva el redondeo de presupuestos anteriores.
    const legacy =
        config.priceMode !== "fixed" &&
        !marginRate &&
        !commercialLines.some((l) => num(l.extraAmount) || isNonGlass(l)),
      commercialBase = legacy
        ? totals(commercialLines, config).base
        : round2(lines.reduce((n, l) => n + (l.mapfre ? 0 : l.sale), 0)),
      base = round2(commercialBase + (baremo?.subtotal ?? 0)),
      cost = legacy
        ? commercialBase
        : round2(lines.reduce((n, l) => n + l.cost, 0)),
      rate = config.vat === "" || config.vat == null ? 21 : num(config.vat),
      iva = round2((base * rate) / 100);
    const totalMaterialCost = legacy
      ? commercialBase
      : round2(lines.reduce((sum, line) => sum + line.materialCost, 0));
    const additionalAmount = round2(
      lines.reduce((sum, line) => sum + line.additionalAmount, 0),
    );
    return {
      lines,
      cost,
      margin: round2(commercialBase - cost),
      materialCost: totalMaterialCost,
      additionalAmount,
      materialMargin: round2(
        commercialBase - totalMaterialCost - additionalAmount,
      ),
      ...(baremo ? { mapfre: baremo } : {}),
      totals: { base, iva, total: round2(base + iva) },
    };
  }
  function quoteProfit(breakdown, quote, projection) {
    const pending = { status: "pending", amount: null, warning: "" };
    const base = breakdown?.totals?.base;
    const cost = breakdown?.materialCost;
    if (
      !Number.isFinite(base) ||
      !Number.isFinite(cost) ||
      breakdown.mapfre?.incomplete ||
      !Array.isArray(breakdown.lines) ||
      !breakdown.lines.length ||
      breakdown.lines.some(
        (line) =>
          !line ||
          line.blunt?.missing ||
          line.machining?.missing ||
          line.mapfre?.blunt?.missing ||
          !Number.isFinite(line.sale) ||
          !Number.isFinite(line.materialCost),
      )
    )
      return pending;

    // El cálculo de venta conserva sus valores por defecto históricos. En el
    // indicador interno un campo vacío o corrupto no equivale a un coste cero.
    const present = (value) =>
      ["number", "string"].includes(typeof value) &&
      String(value).trim() !== "" &&
      !U.priceError(value);
    const optional = (value) => value == null || value === "" || present(value);
    if (quote) {
      const config = quote.pricing || {};
      if (
        !Array.isArray(quote.lines) ||
        quote.lines.length !== breakdown.lines.length ||
        quote.lines.some(
          (line) => !line || typeof line !== "object" || Array.isArray(line),
        ) ||
        !optional(config.margin) ||
        (config.priceMode === "fixed" && !present(config.fixedPrice)) ||
        (config.energyDisabled !== true && !optional(config.energy)) ||
        aluminumLinkError(quote.lines) ||
        quote.lines.some((line) => {
          if (mapfre?.isLine(line)) return false;
          if (line.kind === "material" && line.materialSnapshot) {
            const { unit, price, barLength } = line.materialSnapshot;
            return (
              !present(line.materialUnitPrice ?? price) ||
              !present(line.materialQuantity) ||
              !(materialPurchaseUnits(line) > 0) ||
              (unit === "barra" &&
                line.materialQuantityUnit === "m" &&
                !present(line.materialBarLength ?? barLength)) ||
              !optional(line.materialSaleUnitPrice) ||
              !optional(line.materialMargin)
            );
          }
          if (isNonGlass(line))
            return (
              !present(line.amount) ||
              !optional(line.aluminumMargin) ||
              !optional(line.materialMargin)
            );
          return (
            !present(line.w) ||
            num(line.w) <= 0 ||
            !present(line.h) ||
            num(line.h) <= 0 ||
            !present(line.price) ||
            !optional(line.edgePrice) ||
            !optional(line.extraAmount) ||
            (line.doubleGlazing &&
              ((line.doubleBase != null && !present(line.doubleBase)) ||
                !optional(line.faceOnePrice) ||
                !optional(line.faceTwoPrice))) ||
            (line.qty != null &&
              (!present(line.qty) ||
                !Number.isInteger(num(line.qty)) ||
                num(line.qty) <= 0)) ||
            (config.energyDisabled !== true &&
              config.energyMode === "kg" &&
              num(config.energy) > 0 &&
              (!present(line.thickness) || num(line.thickness) <= 0))
          );
        }) ||
        (quote.lines.some(hasLaborFields) &&
          (projection ?? customerQuoteLines(quote, breakdown)).errors.size)
      )
        return pending;
    }
    const amount = round2(base - cost);
    return Number.isFinite(amount)
      ? {
          status: "ready",
          amount: amount || 0,
          warning: breakdown.mapfre
            ? "MAPFRE: sin coste de materiales registrado"
            : "",
        }
      : pending;
  }
  function jobGlassDetails(measures, config = {}) {
    let weight = 0,
      pending = 0;
    for (const m of measures) {
      if (num(m.ancho) <= 0 || num(m.alto) <= 0 || num(m.espesor) <= 0) {
        pending++;
        continue;
      }
      weight += calc({
        w: m.ancho,
        h: m.alto,
        qty: m.cantidad,
        thickness: m.espesor,
      }).weight;
    }
    const rate =
      config.energyMode === "kg" &&
      config.energy !== "" &&
      config.energy != null
        ? num(config.energy)
        : null;
    return {
      weight,
      energy: rate == null ? null : round2(weight * rate),
      rate,
      pending,
    };
  }
  function customerExtra(line, result) {
    const description = line.extraDescription?.trim();
    if (result.separate && result.extraCost)
      return {
        description: description || "Otros conceptos",
        amount: result.extraSale,
      };
    if (description && (line.extraMode === "description" || result.separate))
      return { description, amount: null };
    return null;
  }
  function integratedGlassDescription(
    line,
    result,
    name,
    { dimensions = true, quantity = true } = {},
  ) {
    const extra = customerExtra(line, result);
    const work = glassWorkSummary(line, result);
    return [
      name || "Vidrio",
      dimensions &&
        `${U.formatMeters(result.w)} × ${U.formatMeters(result.h)} m`,
      quantity && `${result.qty} ud.`,
      work.length && `Incluye: ${work.join(", ")}`,
      extra?.description,
      result.energySale && "Recargo energético",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const api = {
    aluminumGroups,
    aluminumLinkError,
    aluminumMapfreWarning,
    isLaborTarget,
    hasLaborFields,
    laborAmount,
    customerQuoteLines,
    customerExtra,
    integratedGlassDescription,
    remapQuoteLineIds,
    materialPricing,
    defaultMaterialPricing,
    materialPurchaseUnits,
    materialMeasure,
    materialCost,
    materialFixedSale,
    glassMarginMode,
    isNonGlass,
    calc,
    surchargeRules,
    machiningTypes,
    shapeRulesForLine,
    hasExplicitShapeSurcharges,
    machiningDetails,
    glassWorkSummary,
    bluntCount,
    bluntUnitPrice,
    bluntSelected,
    bluntDetails,
    totals,
    quoteDetails,
    quoteProfit,
    round2,
    jobGlassDetails,
    inferThickness,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.VSCalculations = api;
})(globalThis);
