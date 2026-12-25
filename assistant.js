"use strict";
(() => {
  const $ = (s) => document.querySelector(s),
    panel = $("#vs-assistant-dialog"),
    input = $("#vsa-text"),
    out = $("#vsa-out"),
    actions = $("#vsa-actions"),
    mic = $("#vsa-mic"),
    send = $("#vsa-send"),
    synth = window.speechSynthesis,
    toggle = $("#vsa-sound"),
    liveBtn = $("#vsa-live"),
    orb = $("#vsa-orb"),
    heard = $("#vsa-heard");
  const allowed = () =>
    ["empleado", "administrador"].includes(VSAuth.user?.rol) &&
    !VSAuth.user.cambioObligatorio &&
    !$(".layout").hidden;
  let liveOn = false,
    idles = 0,
    tok = 0,
    seq = 0,
    context,
    sound = true,
    owner;
  const setState = (s) => (panel.dataset.state = s);
  function cancel() {
    tok++;
    synth?.cancel();
    if (panel.dataset.state === "speaking") setState("idle");
  }
  function listen() {
    if (!liveOn || !panel.open || !allowed() || mic.disabled) return;
    mic.click();
  }
  function after() {
    if (!liveOn || !panel.open) return;
    if (actions.children.length) return setState("idle");
    setState("idle");
    setTimeout(listen, 700);
  }
  function exitLive() {
    liveOn = false;
    idles = 0;
    panel.classList.remove("vsa-live");
    liveBtn.textContent = "Modo conversación";
    setState("idle");
  }
  liveBtn.onclick = () => {
    if (liveOn) {
      cancel();
      $("#vsa-stop").click();
      return exitLive();
    }
    liveOn = true;
    idles = 0;
    panel.classList.add("vsa-live");
    liveBtn.textContent = "Salir de conversación";
    listen();
  };
  orb.onclick = () => {
    if (panel.dataset.state === "listening") return $("#vsa-stop").click();
    cancel();
    if (!liveOn) liveBtn.click();
    else listen();
  };
  function voice() {
    return synth
      ?.getVoices()
      .find((v) => v.localService && /^es[-_]?/i.test(v.lang));
  }
  function soundLabel() {
    toggle.textContent = !sound
      ? "Activar voz"
      : voice()
        ? "Silenciar"
        : "Sin voz local";
    toggle.disabled = !voice();
  }
  synth?.addEventListener?.("voiceschanged", soundLabel);
  toggle.onclick = () => {
    sound = !sound;
    cancel();
    soundLabel();
  };
  $("#vsa-stop-speech").onclick = cancel;
  function reply(message, safe) {
    out.textContent = message;
    cancel();
    soundLabel();
    if (!safe) setState(/…$/.test(message) ? "thinking" : "idle");
    let spoken = false;
    if (
      sound &&
      safe &&
      voice() &&
      panel.open &&
      window.SpeechSynthesisUtterance
    ) {
      const u = new SpeechSynthesisUtterance(safe);
      u.voice = voice();
      u.lang = u.voice.lang;
      const t = tok;
      u.onstart = () => t === tok && setState("speaking");
      u.onend = u.onerror = () => t === tok && after();
      setState("speaking");
      spoken = true;
      synth.speak(u);
    }
    if (safe && !spoken) after();
  }
  function option(label, fn) {
    const b = document.createElement("button"),
      id = seq;
    b.type = "button";
    b.textContent = label;
    b.onclick = async () => {
      if (!valid(id) || b.disabled) return;
      actions.replaceChildren();
      try {
        await fn();
      } catch {
        if (valid(id))
          reply("No se pudo completar. Comprueba los datos antes de repetir.");
      }
    };
    actions.append(b);
  }
  const valid = (id) =>
    id === seq &&
    panel.open &&
    allowed() &&
    owner === VSAuth.user.id &&
    context.page === window.vidresQuotePage;
  function navigate(fn) {
    if (
      context.dialog ||
      $("#stock-form:not([hidden])") ||
      $("#quote-save") ||
      $("main form:focus-within")
    )
      return reply(
        "Termina o guarda el formulario abierto antes de cambiar de pantalla.",
      );
    panel.close();
    fn();
  }
  function jobPreview(text) {
    if (context.dialog && context.dialog !== "editor")
      return reply("Cierra el formulario actual antes de abrir un parte.");
    const { values, uncertain } = VSPartParser(text);
    const fields = Object.entries(values).filter(
      ([k, v]) =>
        v &&
        [
          "cliente",
          "direccion",
          "descripcion",
          "notas",
          "responsable",
          "fecha",
        ].includes(k),
    );
    reply(
      (context.dialog
        ? "Parte abierto · Se sustituirán los campos indicados"
        : "Nuevo parte") +
        "\n" +
        fields.map(([k, v]) => k + " → " + v).join("\n") +
        (uncertain?.length ? "\nRevisa: " + uncertain.join(", ") : "") +
        "\nRevisa el borrador antes de guardar.",
      "Revisa los campos del parte en pantalla.",
    );
    option("Aplicar al borrador", () => {
      if (!context.dialog) window.vidresOpenJobEditor(null);
      const form = $("#form");
      if (!$("#editor").open) return;
      for (const [k, v] of fields) {
        const f = form.elements[k];
        if (
          !f ||
          f.disabled ||
          f.readOnly ||
          (f.options && ![...f.options].some((o) => o.value === v)) ||
          (f.maxLength > 0 && v.length > f.maxLength)
        )
          continue;
        f.value = v;
        f.dispatchEvent(new Event("input", { bubbles: true }));
      }
      panel.close();
    });
  }
  const labels = {
    trabajos: (i) => [
      i.id,
      i.cliente,
      i.referencia,
      i.fecha,
      i.estado,
      i.descripcion,
    ],
    clientes: (i) => [i.nombre, i.poblacion, i.telefono, i.direccion],
    notas: (i) => [i.cliente, i.texto],
    pedidosProveedores: (i) => [
      i.supplierName,
      i.reference,
      i.quoteNumber,
      i.customerName,
      {
        draft: "Borrador",
        ordered: "Pedido",
        received: "Recibido",
        cancelled: "Cancelado",
      }[i.status],
    ],
    presupuestos: (i) => [i.id, i.client, i.status, i.date],
    stock: (i) => [
      i.descripcion,
      i.ubicacion,
      i.grosor_o_serie,
      i.acabado_color,
      i.ancho_mm && i.alto_mm ? i.ancho_mm + " × " + i.alto_mm + " mm" : "",
      i.estado,
      i.cantidad + " ud.",
    ],
  };
  function stockPreview(i, status) {
    const label = labels.stock(i).filter(Boolean).join(" · ");
    if (
      (status === "reservado" && i.estado !== "disponible") ||
      i.estado === "usado"
    )
      return reply("La ficha ya no está disponible.");
    reply(
      label + "\nSe cambiará la ficha completa a " + status + ".",
      "Comprueba el material y la cantidad antes de confirmar.",
    );
    option("Confirmar · " + status, async () => {
      const id = seq;
      await VSAuth.json("/api/stock/" + i.id + "/status", "PATCH", {
        revision: i.revision,
        estado: status,
        usedQuoteId: null,
      });
      if (valid(id))
        reply("Ficha actualizada a " + status + ".", "Stock actualizado.");
      await VSStock.refresh().catch(() => {});
    });
  }
  async function run() {
    if (!allowed() || !panel.open || !input.value.trim() || send.disabled)
      return;
    const id = ++seq,
      text = input.value.trim(),
      q = VSAssistantEngine.intent(text, context.page);
    actions.replaceChildren();
    cancel();
    if (!valid(id)) return panel.close();
    if (q.action === "go") {
      reply(
        "¿Ir a " + q.page + "? Guarda primero los cambios pendientes.",
        "Confirma para cambiar de pantalla.",
      );
      return option("Ir a " + q.page, () =>
        navigate(() => vidresNavigate(q.page)),
      );
    }
    if (q.action === "note") {
      reply(
        "Nota rápida\n" + q.text + "\nPodrás modificarla antes de guardar.",
        "Revisa el borrador de la nota.",
      );
      return option("Preparar nota", () =>
        navigate(() => window.vidresAssistantNote(q.text)),
      );
    }
    if (q.action === "draft") return jobPreview(q.text);
    if (q.action === "newStock") {
      reply(
        "Alta en stock · " +
          q.text +
          "\nCompleta medidas, ubicación y valor en la ficha.",
        "Revisa la ficha antes de guardar.",
      );
      return option("Preparar ficha", () =>
        navigate(() => {
          vidresNavigate("stock");
          $("#stock-new").click();
          const f = $("#stock-form");
          f.elements.descripcion.value = q.text;
          f.elements.notas.value = q.text;
          f.elements.descripcion.focus();
        }),
      );
    }
    if (q.action !== "search")
      return reply(
        "Puedes pedirme «trabajos de mañana», «busca cliente García», «presupuestos», «pedidos», «notas» o «stock espejo». Para crear, di «abrir un parte de trabajo para Ana, cambiar vidrio», «nota llamar a Ana» o «nuevo retal de espejo».",
        "Puedo consultar datos y preparar partes, notas y fichas de stock.",
      );
    if (q.size && !q.size[2])
      return reply(
        "¿En centímetros o milímetros? Añade cm o mm a la consulta.",
        "Indica centímetros o milímetros.",
      );
    reply("Buscando…");
    try {
      const list =
        q.type === "stock"
          ? (await VSAuth.json("/api/stock")).items
          : q.type === "trabajos"
            ? vidresGetJobs()
            : VSStorage.read(VSStorage.keys[q.type], []);
      if (!valid(id)) return;
      const label = (i) => labels[q.type](i).filter(Boolean).join(" · ");
      const matches = list.filter((i) =>
        VSAssistantEngine.match(q, i, label(i)),
      );
      if (!matches.length)
        return reply(
          "No he encontrado resultados. Prueba, por ejemplo: «abrir un parte para García», «trabajos de hoy» o «stock espejo».",
          "No encuentro coincidencias.",
        );
      const summary =
        matches.length === 1
          ? "Una coincidencia"
          : matches.length + " coincidencias";
      const results = matches.slice(0, 6);
      reply(
        summary +
          (matches.length > 6
            ? " · Primeras seis. Concreta la búsqueda."
            : "") +
          (q.size ? " · Verifica el corte y el acabado." : "") +
          "\n" +
          results.map((i, n) => n + 1 + ". " + label(i)).join("\n"),
        summary +
          " en " +
          {
            trabajos: "trabajos",
            stock: "stock",
            clientes: "clientes",
            pedidosProveedores: "pedidos",
            notas: "notas",
            presupuestos: "presupuestos",
          }[q.type] +
          (q.day === 1 ? " para mañana" : q.day === 0 ? " para hoy" : "") +
          ". Consulta los detalles en pantalla.",
      );
      results.forEach((i, n) => {
        if (q.type === "clientes")
          option("Historial · " + (n + 1), () => {
            const name = i.nombre.trim().toLowerCase();
            const history = vidresGetJobs()
              .filter((j) => j.cliente?.trim().toLowerCase() === name)
              .map((j) => labels.trabajos(j).filter(Boolean).join(" · "));
            reply(
              history.join("\n") || "Sin partes asociados a este nombre.",
              "Consulta el historial en pantalla.",
            );
          });
        if (q.type === "trabajos")
          option("Abrir " + i.id, () =>
            navigate(() => vidresOpenJobEditor(i.id)),
          );
        if (q.type === "stock") {
          if (i.estado === "disponible" && q.status !== "usado")
            option("Reservar · " + (n + 1), () => stockPreview(i, "reservado"));
          if (i.estado !== "usado" && q.status !== "reservado")
            option("Marcar usado · " + (n + 1), () => stockPreview(i, "usado"));
        }
      });
    } catch {
      if (valid(id))
        reply("No se pudo consultar la información. Comprueba la conexión.");
    }
  }
  window.VSRecorder(
    panel,
    mic,
    $("#vsa-stop"),
    send,
    send,
    input,
    (msg) => {
      out.textContent = msg;
      setState(
        /^Escuchando/.test(msg)
          ? "listening"
          : /^(Transcribiendo|Comprobando)/.test(msg)
            ? "thinking"
            : "idle",
      );
    },
    () => {
      idles = 0;
      heard.textContent = input.value;
      queueMicrotask(run);
    },
    {
      auto: () => liveOn,
      onIdle: (kind) => {
        if (!liveOn) return;
        if (kind === "silence" && ++idles < 2) return setTimeout(listen, 400);
        exitLive();
      },
    },
  );
  function clear() {
    seq++;
    cancel();
    actions.replaceChildren();
    out.textContent = "";
  }
  mic.addEventListener(
    "click",
    () => {
      clear();
      input.value = "";
    },
    true,
  );
  input.addEventListener("input", clear);
  send.onclick = run;
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      run();
    }
  };
  $("#vsa-close").onclick = () => panel.close();
  panel.addEventListener("close", () => {
    clear();
    exitLive();
    heard.textContent = "";
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancel();
      if (panel.open) panel.close();
    }
  });
  function show(e) {
    if (!allowed() || panel.open) return;
    const parent = e.currentTarget.closest("dialog");
    owner = VSAuth.user.id;
    context = {
      page: window.vidresQuotePage,
      dialog: parent ? parent.id || "modal" : "",
    };
    $("#vsa-context").textContent =
      parent?.querySelector("h2")?.textContent || context.page;
    input.value = "";
    clear();
    panel.showModal();
    soundLabel();
    reply("¿Qué necesitas? Prueba «trabajos de hoy» o «stock espejo».");
  }
  $("#vsa-launch").onclick = show;
  function mount(d) {
    if (
      !d.open ||
      d === panel ||
      d.querySelector(".vsa-inline") ||
      d.id === "vs-question" ||
      d.matches(".sketch-expanded") ||
      !d.querySelector("input,textarea,select")
    )
      return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "vsa-inline";
    b.textContent = "Asistente";
    b.onclick = show;
    const target =
      d.id === "editor" ? $("#voice-panel") : d.querySelector("form") || d;
    if (d.id === "editor") target.before(b);
    else target.prepend(b);
  }
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.target.matches("dialog")) mount(r.target);
      for (const n of r.addedNodes) if (n.matches?.("dialog[open]")) mount(n);
    }
  }).observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["open"],
    childList: true,
  });
})();
