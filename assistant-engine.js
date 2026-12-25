"use strict";
(() => {
  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[¿?¡!,.:;]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const routes = {
    trabajos: "trabajos",
    partes: "trabajos",
    calendario: "calendario",
    inicio: "inicio",
    stock: "stock",
    retales: "stock",
    clientes: "clientes",
    presupuestos: "presupuestos",
    proveedores: "proveedores",
    mediciones: "mediciones",
  };
  function measure(raw) {
    const m = raw
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(
        /(-?\d+(?:[.,]\d+)?)\s*(mm|cm|m|milimetros?|centimetros?|metros?)?\s*(?:por|x|×)\s*(-?\d+(?:[.,]\d+)?)\s*(mm|cm|milimetros?|centimetros?|metros?|m)?\b/,
      );
    if (!m) return null;
    const factor = (u) =>
      !u
        ? 0
        : u.startsWith("c")
          ? 10
          : u === "m" || u.startsWith("metro")
            ? 1000
            : 1;
    const x = Number(m[1].replace(",", ".")),
      y = Number(m[3].replace(",", "."));
    const a = factor(m[2] || m[4]),
      b = factor(m[4] || m[2]);
    const mm = (v, k) => Number((v * k).toPrecision(14));
    return { raw: m[0], size: a ? [mm(x, a), mm(y, b), "mm"] : [x, y, ""] };
  }
  function intent(raw, page) {
    const text = raw.trim().replace(/[.?!]+$/, ""),
      s = norm(text);
    const greeting =
      /^(?:(?:hola|buenas|buenas tardes|buenos dias|oye|vale|bueno|pues|por favor|vidres sosa|asistente|escucha)\s+)*/;
    const rest = s.replace(greeting, "");
    const wish =
      /^(?:(?:quiero|necesito|me gustaria|puedes|podrias|podemos|vamos a|tenemos que|hay que)\s+)+/;
    const core = rest.replace(wish, "");
    const direct = core.match(
      /^(?:abrir|abre|crear|crea|hacer|haz|anadir|anade|preparar|prepara)(?:me|nos|le)?\s+(un |el |este )?(nuevo )?parte\b(.*)$/,
    );
    const wanted =
      !direct && core !== rest
        ? core.match(/^(un |el |este )?(nuevo )?parte\b(.*)$/)
        : null;
    const make = direct || wanted;
    const long = s.split(" ").length >= 9;
    if (
      make &&
      !/^\s*(?:numero|\d|vs-?)/.test(make[3]) &&
      (make[1] === "un " ||
        make[2] ||
        /^\s+de (?:trabajo|obra)\b/.test(make[3]) ||
        long ||
        (wanted && !/^\s+(?:de|del)\b/.test(make[3])))
    )
      return {
        action: "draft",
        text: text
          .replace(
            /^.*?\bparte(?:\s+de\s+(?:trabajo|obra))?(?:\s+nuevo)?\s*[,:.]?\s*/i,
            "",
          )
          .replace(/^para\s+/i, "cliente "),
      };
    if (
      long &&
      /\b(?:parte|trabajo)\b/.test(s) &&
      /\b(?:quiero|necesito|abrir|crear|hacer|nuevo|preparar)\b/.test(s)
    )
      return {
        action: "draft",
        text: text
          .replace(
            /^.*?\b(?:parte|trabajo)(?:\s+de\s+(?:trabajo|obra))?\s*[,:.]?\s*/i,
            "",
          )
          .replace(/^de\s+(?:trabajo|obra)\b\s*/i, ""),
      };
    const go = s.match(
      /^(?:abre|abrir|ir a|ve a|lleva[rm]e a) (?:el |la |los |las )?(\w+)$/,
    );
    if (go && Object.hasOwn(routes, go[1]))
      return { action: "go", page: routes[go[1]] };
    const note = text.match(
      /^(?:crea(?:r)? (?:una )?|nueva |añade (?:una )?)?nota\b[\s:,]*(.*)$/i,
    );
    if (note) return { action: "note", text: note[1] };
    if (
      /^(?:nuevo parte|(?:abre|crea|crear|anade|rellena|completa)(?: un| el| este)? (?:nuevo )?parte(?: nuevo)?(?: para| cliente| trabajo|$)|cliente |direccion |trabajo )/.test(
        s,
      ) &&
      !/^abre (?:el )?parte (?:de |numero |\d|vs)/.test(s)
    )
      return {
        action: "draft",
        text: text.replace(/^.*?\bparte(?: nuevo)?\s+para\s+/i, "cliente "),
      };
    if (
      /^(?:nuevo retal|alta de? ?(?:stock|retal)|(?:anade|registra|crea) (?:un )?(?:retal|stock))\b/.test(
        s,
      )
    )
      return {
        action: "newStock",
        text: text.replace(/^.*?\b(?:retal|stock)\b\s*(?:de )?/i, ""),
      };
    const status = /^reserva(?:r)? /.test(s)
      ? "reservado"
      : /^marca(?:r)? .*(?:usado|usada)$/.test(s)
        ? "usado"
        : "";
    let type = status
      ? "stock"
      : Object.entries({
          stock: /\b(stock|retales?|retal|cab-)/,
          presupuestos: /\bpresupuestos?\b/,
          pedidosProveedores: /\bpedidos?\b/,
          notas: /\bnotas\b/,
          trabajos: /\b(partes?|trabajos?|instalaciones|agenda)\b/,
          clientes: /\bclientes?\b/,
        }).find(([, re]) => re.test(s))?.[0];
    if (!type && /\b(espejos?|vidrios?|aluminio|tenemos)\b/.test(s))
      type = "stock";
    if (
      !type &&
      /^(busca|buscar|muestra|lista|cuantos|cuantas)\b/.test(s) &&
      ["stock", "trabajos", "clientes", "presupuestos"].includes(page)
    )
      type = page;
    if (
      !type ||
      /\b(borra|elimina|envia|factura|cobra|cambia|edita|anula)\b/.test(s)
    )
      return { action: "help" };
    const dimensions = type === "stock" && measure(text);
    const follow =
      type === "presupuestos" && /pendientes? (?:de |por )?reclamar/.test(s);
    const words = (
      follow ? s.replace(/pendientes? (?:de |por )?reclamar/, "") : s
    )
      .replace(norm(dimensions?.raw), "")
      .split(" ")
      .filter(
        (w) =>
          w &&
          !/^(telefono|direccion|historial|busca|buscar|lista|listar|ver|dime|hay|que|cuantos|cuantas|tengo|tenemos|muestra|muestrame|abre|abrir|el|la|los|las|un|una|algun|algunos|del|de|en|para|por|con|numero|parte|partes|trabajo|trabajos|instalaciones|agenda|hoy|manana|cliente|clientes|presupuestos?|pedidos?|proveedor|notas|stock|retal|retales|reserva|reservar|marca|marcar|como|usado|usada|disponibles?)$/.test(
            w,
          ),
      );
    return {
      action: "search",
      type,
      status,
      words,
      follow,
      available:
        !!dimensions ||
        s.includes("disponible") ||
        s.includes("tenemos") ||
        status === "reservado",
      size: dimensions?.size || null,
      day: /\bmanana\b/.test(s) ? 1 : /\bhoy\b/.test(s) ? 0 : null,
      open: /^abr/.test(s) && type === "trabajos",
    };
  }
  function match(q, i, label) {
    if (q.type === "stock") {
      if (q.available && i.estado !== "disponible") return false;
      if (q.size) {
        const [x, y, u] = q.size,
          k = u?.startsWith("c") ? 10 : 1,
          w = i.ancho_mm,
          h = i.alto_mm;
        if (
          !(
            x > 0 &&
            y > 0 &&
            ((w >= x * k && h >= y * k) || (w >= y * k && h >= x * k))
          )
        )
          return false;
      }
    }
    if (q.follow && i.status !== "Enviado") return false;
    if (q.day !== null) {
      const d = new Date();
      d.setDate(d.getDate() + q.day);
      if (
        i.fecha !==
        [
          d.getFullYear(),
          String(d.getMonth() + 1).padStart(2, "0"),
          String(d.getDate()).padStart(2, "0"),
        ].join("-")
      )
        return false;
    }
    const hay = norm(label);
    return q.words.every((w) =>
      q.type === "trabajos" && /^\d+$/.test(w)
        ? i.id === "VS-" + w.padStart(4, "0")
        : hay.includes(w === "pendientes" ? "pendiente" : w),
    );
  }
  const engine = { intent, match, measure };
  if (typeof module !== "undefined") module.exports = engine;
  else window.VSAssistantEngine = engine;
})();
