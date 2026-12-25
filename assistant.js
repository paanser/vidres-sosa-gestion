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
    keyboard = $("#vsa-keyboard"),
    textrow = $("#vsa-textrow"),
    heard = $("#vsa-heard"),
    stateEl = $("#vsa-state");
  const allowed = () =>
    ["empleado", "administrador"].includes(VSAuth.user?.rol) &&
    !VSAuth.user.cambioObligatorio &&
    !$(".layout").hidden &&
    !$(".layout").inert;
  const PAGES = {
    inicio: "Inicio",
    trabajos: "Trabajos",
    calendario: "Calendario",
    clientes: "Clientes",
    presupuestos: "Presupuestos",
    proveedores: "Proveedores",
    mediciones: "Mediciones",
    stock: "Stock",
  };
  const ROUTES = [
    "inicio",
    "trabajos",
    "calendario",
    "stock",
    "clientes",
    "presupuestos",
    "proveedores",
    "mediciones",
  ];
  const SEARCH_TYPES = [
    "trabajos",
    "clientes",
    "notas",
    "pedidosProveedores",
    "presupuestos",
    "stock",
  ];
  const JOB_KEYS = [
    "cliente",
    "direccion",
    "descripcion",
    "notas",
    "responsable",
    "fecha",
  ];
  const STATE_LABELS = {
    idle: "Listo",
    starting: "Iniciando",
    listening: "Escuchando",
    thinking: "Pensando",
    speaking: "Hablando",
  };
  const GREETING =
    "¿Qué necesitas? Prueba «trabajos de hoy», «stock espejo» o «abre un parte para Ana».";
  const DEFAULT_HELP =
    "Puedes pedirme «trabajos de mañana», «busca cliente García», «presupuestos», «pedidos», «notas» o «stock espejo». Para crear, di «abrir un parte de trabajo para Ana, cambiar vidrio», «nota llamar a Ana» o «nuevo retal de espejo».";
  const DEFAULT_HELP_SPOKEN =
    "Puedo consultar datos y preparar partes, notas y fichas de stock.";

  let state = "idle",
    tok = 0,
    seq = 0,
    context,
    sound = true,
    owner;
  // Dictado: "speech" (Web Speech API) o "whisper" (VSRecorder local).
  let recMode = "none",
    recognition = null,
    recFinal = "",
    recInterim = "",
    speechStopping = false,
    recTimer = 0;

  const loop = $("#vsa-loop"),
    cut = $("#vsa-cut"),
    repeat = $("#vsa-repeat"),
    mode = $("#vsa-mode"),
    pause = $("#vsa-pause");
  let conversation = false,
    pendingSize = null,
    lastDraft = null,
    lastSpeech = "",
    request,
    resumeTimer,
    voiceTimer,
    prefix = "",
    edited = false;

  const sessions = new Map(),
    editor = $("#editor"),
    historyBox = $("#vsa-history");
  let memory,
    identity,
    origin,
    turn,
    recorder,
    closing = false;
  const keyNow = () => (editor.open ? editor.dataset.voiceKey : "global");
  function forget() {
    for (const item of sessions.values()) item.capture?.cancel();
    sessions.clear();
    identity = null;
    memory = null;
    recorder = null;
    prefix = "";
    lastSpeech = "";
    enableLoop(false);
    turn = null;
    cleanupSpeech();
    stopRequest();
    cancel();
    seq++;
    recMode = "none";
    input.value = "";
    lastDraft = pendingSize = null;
    historyBox.lastElementChild.replaceChildren();
    out.textContent = "";
    actions.replaceChildren();
    renderHeard("", "");
    if (panel.open) panel.close();
  }
  function checkAccount() {
    if (identity != null && (!allowed() || identity !== VSAuth.user?.id))
      forget();
  }
  window.addEventListener("pagehide", forget);
  new MutationObserver(checkAccount).observe($(".layout"), {
    attributes: true,
    attributeFilter: ["hidden", "inert"],
  });
  function historyView() {
    historyBox.hidden = !memory?.turns.length;
    historyBox.lastElementChild.replaceChildren(
      ...(memory?.turns || []).map((t) => {
        const p = document.createElement("p");
        p.textContent =
          "Tú · " + t.text + (t.reply ? "\nAsistente · " + t.reply : "");
        return p;
      }),
    );
  }
  function remember() {
    if (!memory) return;
    Object.assign(memory, {
      text: input.value,
      draft: lastDraft,
      pending: pendingSize,
      edited,
    });
  }
  function activeCapture(item) {
    return item === memory && panel.open && valid(seq);
  }
  function finishWhisper(item, msg) {
    item.capture = null;
    if (!activeCapture(item)) return;
    recorder = null;
    recMode = "none";
    input.value = item.text;
    edited = !!input.value;
    input.readOnly = false;
    setState("idle");
    out.textContent = msg;
    mode.textContent = "";
  }
  function pauseCapture() {
    if (recMode === "speech") finishSpeech();
    else if (recorder?.recording) {
      recorder.stop();
      setState("thinking");
    } else if (recorder) {
      recorder.cancel();
      finishWhisper(memory, "En pausa. Se conserva el texto anterior.");
    }
  }
  function findJob(matches, id) {
    if (!matches.length)
      return reply(
        "No hay un parte accesible con esos datos. Revisa el número o el cliente.",
      );
    reply(
      matches.length === 1
        ? "Confirma el parte que quieres abrir."
        : "Hay varios partes. Elige uno o indica el número.",
    );
    for (const job of matches.slice(0, 8))
      option("Abrir " + job.id + " · " + job.cliente, async () => {
        if (
          !(await VSUI.confirm(
            "¿Abrir " +
              job.id +
              "?" +
              (editor.open
                ? " Se descartarán los cambios sin guardar del formulario actual."
                : ""),
          )) ||
          !valid(id) ||
          !vidresGetJobs().some((j) => j.id === job.id)
        )
          return;
        panel.close();
        if (editor.open) editor.close();
        vidresOpenJobEditor(job.id);
      });
  }
  function stopRequest() {
    request?.abort();
    request = null;
  }
  function enableLoop(active) {
    conversation = active;
    loop.setAttribute("aria-pressed", String(active));
    clearTimeout(resumeTimer);
  }
  function resume() {
    clearTimeout(resumeTimer);
    if (
      !conversation ||
      !panel.open ||
      edited ||
      state !== "idle" ||
      (actions.children.length && !pendingSize)
    )
      return;
    const id = seq;
    resumeTimer = setTimeout(() => {
      if (
        valid(id) &&
        conversation &&
        !edited &&
        state === "idle" &&
        !synth?.speaking &&
        recMode === "none"
      )
        onMic();
    }, 450);
  }
  loop.onclick = () => {
    enableLoop(!conversation);
    if (conversation && state === "idle") onMic();
    else if (!conversation && recMode !== "none") cut.click();
  };
  cut.onclick = () => {
    enableLoop(false);
    if (recMode !== "none") return pauseCapture();
    if (state === "speaking") {
      cancel();
      return;
    }
    seq++;
    stopRequest();
    cancel();
    cleanupSpeech();
    setState("idle");
    out.textContent = "En pausa. Puedes repetir o escribir.";
    mode.textContent = "";
  };
  repeat.onclick = () => {
    if (lastSpeech && state === "idle") reply(out.textContent, lastSpeech);
  };
  function setState(next) {
    state = next;
    send.disabled =
      next === "starting" || next === "thinking" || next === "listening";
    cut.hidden = next === "idle";
    cut.textContent =
      next === "listening"
        ? "Pausar"
        : next === "speaking"
          ? "Interrumpir"
          : "Cancelar";
    repeat.hidden = next !== "idle" || !lastSpeech || !sound || !voice();
    pause.hidden = recMode !== "whisper" || next !== "listening";
    panel.dataset.state = next;
    if (stateEl) stateEl.textContent = STATE_LABELS[next] || "Listo";
    mic.setAttribute("aria-pressed", next === "listening" ? "true" : "false");
    mic.disabled =
      recMode === "whisper" && (next === "thinking" || next === "starting");
    mic.title =
      next === "starting"
        ? "Cancelar"
        : next === "listening"
          ? "Pausar"
          : input.value
            ? "Continuar"
            : "Hablar";
    mic.setAttribute("aria-label", mic.title);
    $("#vsa-caption").textContent = mic.title;
    if (next === "idle" && input.value && edited)
      stateEl.textContent = "En pausa";
  }

  function renderHeard(finalText, interimText) {
    const finalPart = String(finalText || "").trim(),
      interimPart = String(interimText || "").trim();
    heard.replaceChildren();
    if (!finalPart && !interimPart) {
      heard.hidden = true;
      return;
    }
    heard.hidden = false;
    if (finalPart) {
      const span = document.createElement("span");
      span.className = "vsa-final";
      span.textContent = finalPart;
      heard.append(span);
    }
    if (interimPart) {
      if (finalPart) heard.append(" ");
      const span = document.createElement("span");
      span.className = "vsa-interim";
      span.textContent = interimPart;
      heard.append(span);
    }
  }

  function cancel() {
    tok++;
    clearTimeout(voiceTimer);
    clearTimeout(resumeTimer);
    synth?.cancel?.();
    if (state === "speaking") setState("idle");
  }

  function voice() {
    return (synth?.getVoices?.() || []).find(
      (v) => v.localService && /^es[-_]?/i.test(v.lang),
    );
  }
  function soundLabel() {
    const available = !!voice();
    toggle.disabled = !available;
    const muted = !sound || !available;
    toggle.classList.toggle("is-muted", muted);
    toggle.setAttribute("aria-pressed", sound && available ? "true" : "false");
    const label = !available
      ? "Sin voz local en este dispositivo"
      : sound
        ? "Silenciar voz"
        : "Activar voz";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  }
  synth?.addEventListener?.("voiceschanged", soundLabel);
  toggle.onclick = () => {
    sound = !sound;
    cancel();
    soundLabel();
  };

  function reply(message, safe) {
    if (turn && !message.endsWith("…")) {
      turn.reply = message.slice(0, 1000);
      historyView();
    }
    lastSpeech = safe || "";
    out.textContent = message;
    out.classList.toggle("vsa-list", message.includes("\n"));
    cancel();
    soundLabel();
    if (!safe) {
      setState(/…$/.test(message) ? "thinking" : "idle");
      return;
    }
    const v = voice();
    // La voz solo lee la frase de confirmación, nunca la transcripción ni
    // secuencias largas de dígitos (teléfonos, referencias...).
    const spokenText = sound ? String(safe).replace(/\b\d{6,}\b/g, "") : "";
    if (spokenText && v && panel.open && window.SpeechSynthesisUtterance) {
      const u = new SpeechSynthesisUtterance(spokenText);
      u.voice = v;
      u.lang = v.lang;
      const t = tok;
      u.onstart = () => t === tok && panel.open && setState("speaking");
      u.onend = u.onerror = () => {
        if (t !== tok || !panel.open || state !== "speaking") return;
        clearTimeout(voiceTimer);
        setState("idle");
        resume();
      };
      setState("speaking");
      voiceTimer = setTimeout(() => {
        if (t === tok) {
          cancel();
          enableLoop(false);
        }
      }, 18000);
      try {
        synth.speak(u);
      } catch {
        u.onerror();
      }
      return;
    }
    setState("idle");
    resume();
  }

  function option(label, fn) {
    const b = document.createElement("button"),
      id = seq;
    b.type = "button";
    b.textContent = label;
    b.onclick = async () => {
      if (!valid(id) || b.disabled) return;
      clearTimeout(resumeTimer);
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
    context.page === window.vidresQuotePage &&
    context.key === keyNow();

  function navigate(fn) {
    if (
      context.dialog ||
      $("#stock-form:not([hidden])") ||
      $("#quote-save") ||
      $("main form:focus-within")
    )
      return reply(
        "Termina o guarda el formulario abierto antes de cambiar de pantalla.",
        "Termina o guarda el formulario abierto antes de cambiar de pantalla.",
      );
    panel.close();
    fn();
  }

  function applyJobField(form, key, value) {
    const field = form.elements[key];
    if (!field || field.disabled || field.readOnly) return false;
    let next = value;
    if (field.options) {
      const wanted = String(value).trim().toLowerCase();
      const hit = [...field.options].find(
        (o) =>
          o.value.toLowerCase() === wanted ||
          o.textContent.trim().toLowerCase() === wanted,
      );
      if (!hit) return false;
      next = hit.value;
    }
    if (key === "fecha" && !/^\d{4}-\d{2}-\d{2}$/.test(next)) return false;
    if (field.maxLength > 0 && next.length > field.maxLength) return false;
    field.value = next;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }

  function jobPreview(text, prepared, replyText) {
    if (context.dialog && context.dialog !== "editor")
      return reply(
        "Cierra el formulario actual antes de abrir un parte.",
        "Cierra el formulario actual antes de abrir un parte.",
      );
    let fields = [],
      uncertain = [];
    if (prepared && typeof prepared === "object") {
      fields = JOB_KEYS.filter(
        (k) => typeof prepared[k] === "string" && prepared[k].trim(),
      ).map((k) => [k, prepared[k].trim()]);
      if (!fields.length)
        return reply(
          replyText ||
            "No he podido extraer datos del parte. Prueba a dictarlo con más detalle.",
          "Prueba a dictar el parte con más detalle.",
        );
    } else {
      const parsed = VSPartParser(text),
        values = parsed.values || {};
      fields = Object.entries(values).filter(
        ([k, v]) => v && JOB_KEYS.includes(k),
      );
      uncertain = parsed.uncertain || [];
    }
    if (!fields.length)
      return reply(
        "No he identificado campos. Indica el cliente o el trabajo.",
      );
    lastDraft = Object.fromEntries(fields);
    const original = VSAssistantEngine.measure(text),
      proposed = VSAssistantEngine.measure(lastDraft.descripcion || "");
    if (
      original &&
      proposed &&
      original.size[2] &&
      proposed.size[2] &&
      original.size.some((v, i) => i < 2 && v !== proposed.size[i])
    )
      return reply(
        "Medidas distintas: " +
          original.raw +
          " y " +
          proposed.raw +
          ". Corrige la descripción antes de aplicar.",
      );
    if (proposed && proposed.size.slice(0, 2).some((v) => v <= 0))
      return reply("Revisa las medidas del parte antes de aplicar.");
    if (proposed && !proposed.size[2]) uncertain.push("unidad de medida");
    if (prepared && /laminad[oa]\s+\d+[.,]\d+/i.test(text))
      uncertain.push("composición del vidrio");

    const intro =
      replyText ||
      (context.dialog
        ? "Parte abierto · Se sustituirán los campos indicados"
        : "Nuevo parte");
    reply(
      intro +
        (replyText && context.dialog
          ? " · Se sustituirán los campos indicados"
          : "") +
        "\n" +
        fields
          .map(([k, v]) => {
            const old =
              context.dialog && $("#form")?.elements.namedItem(k)?.value;
            return k + (old ? " · " + old : "") + " → " + v;
          })
          .join("\n") +
        (uncertain.length ? "\nRevisa: " + uncertain.join(", ") : "") +
        "\nRevisa el borrador antes de guardar.",
      "Revisa los campos del parte en pantalla.",
    );
    option("Aplicar al borrador", () => {
      if (!context.dialog) window.vidresOpenJobEditor(null);
      const form = $("#form");
      if (!$("#editor").open) return;
      for (const [k, v] of fields) applyJobField(form, k, v);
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

  function cleanQuery(raw) {
    if (!raw || typeof raw !== "object") return null;
    const type = SEARCH_TYPES.includes(raw.type) ? raw.type : "";
    if (!type) return null;
    const words = Array.isArray(raw.words)
      ? raw.words
          .filter((w) => typeof w === "string" && w.trim())
          .map((w) => w.trim().toLowerCase())
          .slice(0, 12)
      : [];
    const size =
      type === "stock" &&
      Array.isArray(raw.size) &&
      raw.size.length >= 2 &&
      Number(raw.size[0]) > 0 &&
      Number(raw.size[1]) > 0
        ? [Number(raw.size[0]), Number(raw.size[1]), raw.size[2] || undefined]
        : null;
    return {
      action: "search",
      type,
      words,
      day: raw.day === 0 || raw.day === 1 ? raw.day : null,
      follow: raw.follow === true,
      available: raw.available === true,
      size,
      status: ["reservado", "usado"].includes(raw.status) ? raw.status : "",
    };
  }

  async function run(rawText) {
    checkAccount();
    if (!allowed() || !panel.open) return;
    if (recMode !== "none" || request || state === "thinking" || !valid(seq))
      return;
    const text = String(rawText ?? input.value)
      .trim()
      .slice(0, 1000);
    if (!text) return;
    if (String(rawText ?? input.value).trim().length > 1000)
      return reply("Acorta la consulta a 1000 caracteres.");
    edited = false;
    memory.provisional = false;
    lastSpeech = "";
    mode.textContent = "";
    input.scrollTop = 0;
    const id = ++seq;
    actions.replaceChildren();
    cancel();
    if (!valid(id)) return;
    setState("thinking");
    out.textContent = "";
    out.classList.remove("vsa-list");
    turn = { text };
    memory.turns.push(turn);
    memory.turns = memory.turns.slice(-6);
    historyView();
    const matches =
      (!context.dialog || context.dialog === "editor") &&
      VSFindJob(text, vidresGetJobs());
    if (matches) return findJob(matches, id);
    // 1) Gemini en el Worker (si está configurado y responde a tiempo).
    let ai = null;
    const unit = text.match(
      /^(?:en\s+)?(cm|mm|m|cent[ií]metros?|mil[ií]metros?|metros?)[.!]?$/i,
    );
    if (pendingSize && unit) {
      const q = pendingSize;
      pendingSize = null;
      const size = VSAssistantEngine.measure(
        q.size[0] + " x " + q.size[1] + " " + unit[1],
      ).size;
      return handle(
        { ...q, size },
        id,
        q.size.slice(0, 2).join(" × ") + " " + unit[1],
        false,
      );
    }
    pendingSize = null;
    const correction = text.match(
      /^(?:corrige |cambia )?(cliente|direccion|dirección|notas|responsable|descripción|descripcion)\s*(?:a |: *)?(.+)$/i,
    );
    if (
      lastDraft &&
      correction &&
      (conversation ||
        context.dialog === "editor" ||
        /^corrige|^cambia/i.test(text))
    ) {
      const key = correction[1].toLowerCase().replace("ó", "o");
      return jobPreview(
        text,
        { ...lastDraft, [key]: correction[2].trim() },
        "Corrección propuesta",
      );
    }
    const previous =
      lastDraft && /^(?:corrige|cambia|mejor|añade|en realidad|no,)/i.test(text)
        ? lastDraft
        : null;
    if (
      lastDraft &&
      /^(?:de |medidas? |mide |y )/i.test(text) &&
      VSAssistantEngine.measure(text)
    )
      return jobPreview(
        text,
        {
          ...lastDraft,
          descripcion: [lastDraft.descripcion, text].filter(Boolean).join(" "),
        },
        "Medidas añadidas",
      );
    if (!previous) lastDraft = null;
    const ctrl = new AbortController();
    request = ctrl;
    const timeout = setTimeout(() => ctrl.abort(), 17000);
    let reason = "";

    try {
      const res = await VSAuth.json(
        "/ai/assistant",
        "POST",
        {
          text,
          context: {
            page: context.page,
            dialog: context.dialog,
            draft: previous,
          },
        },
        { signal: ctrl.signal },
      );
      reason = res?.reason;
      if (
        res &&
        res.available === true &&
        res.fallback !== true &&
        typeof res.action === "string"
      )
        ai = res;
    } catch (e) {
      reason = ctrl.signal.aborted
        ? "timeout"
        : e.status === 429
          ? "quota"
          : e.status >= 500
            ? "server"
            : "network";
    } finally {
      clearTimeout(timeout);
      if (request === ctrl) request = null;
    }
    if (!valid(id)) return;
    if (!ai) {
      mode.textContent =
        "Modo local · " +
        ({
          timeout: "Tiempo agotado",
          quota: "Cuota agotada",
          server: "Servicio no disponible",
          network: "Sin conexión",
        }[reason] || "Gemini no disponible");
      if (previous)
        return jobPreview(
          text,
          previous,
          "Corrección pendiente. Reintenta o indica el campo.",
        );
    }
    if (ai) {
      let handled = null;
      if (ai.action === "search")
        handled = cleanQuery(ai.query) || {
          action: "help",
        };
      else if (
        ai.action === "draft" &&
        ai.fields &&
        typeof ai.fields === "object"
      )
        handled = { action: "draft", fields: { ...previous, ...ai.fields } };
      else if (ROUTES.includes(ai.action === "go" ? ai.page : ""))
        handled = { action: "go", page: ai.page };
      else if (
        ai.action === "note" &&
        typeof ai.text === "string" &&
        ai.text.trim()
      )
        handled = { action: "note", text: ai.text.trim() };
      else if (
        ai.action === "newStock" &&
        typeof ai.text === "string" &&
        ai.text.trim()
      )
        handled = { action: "newStock", text: ai.text.trim() };
      else handled = { action: "help" };
      handled.reply = typeof ai.reply === "string" ? ai.reply.trim() : "";
      return handle(handled, id, text, true);
    }
    // 2) Motor local: intención + analizador de partes de Vidres Sosa.
    return handle(
      VSAssistantEngine.intent(text, context.page),
      id,
      text,
      false,
    );
  }

  function handle(q, id, text, viaAi) {
    let replyText = viaAi && q.reply ? q.reply : "";
    if (q.action === "go" && ROUTES.includes(q.page)) {
      reply(
        (replyText ? replyText + "\n" : "") +
          "¿Ir a " +
          q.page +
          "? Guarda primero los cambios pendientes.",
        "Confirma para cambiar de pantalla.",
      );
      return option("Ir a " + q.page, () =>
        navigate(() => vidresNavigate(q.page)),
      );
    }
    if (q.action === "note" && typeof q.text === "string" && q.text.trim()) {
      reply(
        (replyText ? replyText + "\n" : "") +
          "Nota rápida\n" +
          q.text +
          "\nPodrás modificarla antes de guardar.",
        "Revisa el borrador de la nota.",
      );
      return option("Preparar nota", () =>
        navigate(() => window.vidresAssistantNote(q.text)),
      );
    }
    if (q.action === "draft")
      return jobPreview(
        viaAi ? text : q.text || text,
        viaAi ? q.fields : null,
        replyText,
      );
    if (
      q.action === "newStock" &&
      typeof q.text === "string" &&
      q.text.trim()
    ) {
      reply(
        (replyText ? replyText + "\n" : "") +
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
    if (q.action !== "search" || !labels[q.type])
      return reply(replyText || DEFAULT_HELP, DEFAULT_HELP_SPOKEN);
    const parsed = q.type === "stock" && VSAssistantEngine.measure(text);
    if (
      parsed &&
      q.size?.[2] &&
      parsed.size[2] &&
      q.size.some(
        (v, i) =>
          i < 2 &&
          Math.abs(v * (q.size[2] === "cm" ? 10 : 1) - parsed.size[i]) >
            0.00001,
      )
    ) {
      return reply(
        "Las medidas no coinciden. Repite ancho y alto con sus unidades.",
      );
    }
    if (parsed) {
      q.size = parsed.size;
      q.available = true;
    }
    if (q.size && q.size.slice(0, 2).some((v) => !(v > 0) || v > 100000))
      return reply(
        "Revisa las medidas. Indica dos valores positivos y su unidad.",
      );
    if (q.size && !q.size[2]) {
      pendingSize = q;
      for (const u of ["cm", "mm", "m"]) option(u, () => run(u));

      return reply(
        "¿En centímetros o milímetros? Añade cm o mm a la consulta.",
        "Indica centímetros o milímetros.",
      );
    }
    if (q.size)
      replyText = [
        parsed?.raw || text,
        q.size.slice(0, 2).join(" × ") + " " + q.size[2],
      ].join(" → ");
    reply("Buscando…");
    return search(q, id, replyText);
  }

  async function search(q, id, replyText) {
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
          (replyText ? replyText + "\n" : "") +
            "No he encontrado resultados. Prueba, por ejemplo: «abrir un parte para García», «trabajos de hoy» o «stock espejo».",
          "No encuentro coincidencias.",
        );
      const summary =
        matches.length === 1
          ? "Una coincidencia"
          : matches.length + " coincidencias";
      const results = matches.slice(0, 6);
      reply(
        (replyText ? replyText + "\n" : "") +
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

  function startWhisper() {
    cleanupSpeech();
    const item = memory;
    item.text = input.value;
    recMode = "whisper";
    input.readOnly = true;
    setState("starting");
    out.textContent = "Comprobando el servidor de voz…";
    const capture = window.VSRecorder({
      pause: () => Number(pause.value),
      valid: () =>
        item.capture === capture && identity === VSAuth.user?.id && allowed(),
      setMessage(msg) {
        item.status = msg;
        if (!activeCapture(item)) return;
        const listening = msg.startsWith("Escuchando");
        setState(
          listening
            ? "listening"
            : msg.startsWith("Comprobando")
              ? "starting"
              : "thinking",
        );
        if (listening) stateEl.textContent = "Grabando";
        out.textContent = listening
          ? "Whisper · Habla ahora. El texto aparecerá tras cada pausa."
          : msg;
      },
      onIdle() {
        finishWhisper(item, item.status);
      },
      onDone(text) {
        item.text = [item.text, text].filter(Boolean).join(" ");
        item.edited = true;
        finishWhisper(item, "Revisa el texto. Pulsa Continuar o Enviar.");
      },
    });
    recorder = item.capture = capture;
    capture.start();
  }
  function cleanupSpeech() {
    if (closing) {
      closing = false;
      queueMicrotask(() => {
        if (panel.open) panel.close();
      });
    }

    clearTimeout(recTimer);

    const r = recognition;
    recognition = null;
    if (r) {
      r.onstart = r.onaudiostart = r.onresult = r.onerror = r.onend = null;
      try {
        r.abort();
      } catch {}
    }
    speechStopping = false;
    if (recMode === "speech") recMode = "none";
  }

  function finishSpeech() {
    if (!recognition) return;
    if (state === "starting") {
      cleanupSpeech();
      setState("idle");
      out.textContent = "Inicio cancelado. Se conserva el texto.";
      return;
    }
    speechStopping = true;
    clearTimeout(recTimer);
    const r = recognition;
    recTimer = setTimeout(() => {
      if (recognition === r) r.onend?.();
    }, 1600);
    try {
      r.stop();
    } catch {
      r.onend?.();
    }
  }
  async function noTranscript(message) {
    enableLoop(false);
    out.textContent = message;
    if (
      closing ||
      !navigator.mediaDevices?.getUserMedia ||
      !window.MediaRecorder ||
      !window.VSRecorder
    )
      return;
    const id = seq;
    const current = () => valid(id) && recMode === "none" && state === "idle";
    try {
      const permission = await navigator.permissions?.query({
        name: "microphone",
      });
      if (permission?.state === "denied") {
        if (current())
          out.textContent =
            "Permiso de micrófono denegado. Revisa los permisos o escribe.";
        return;
      }
    } catch {
      /* Algunos navegadores solo preguntan al grabar. */
    }
    if (!current()) return;
    const ctrl = new AbortController();
    const limit = setTimeout(() => ctrl.abort(), 4000);
    try {
      const status = await VSAuth.json("/ai/voz", "GET", undefined, {
        signal: ctrl.signal,
      });
      if (!current() || !status?.online) return;
      option("Repetir con Whisper", startWhisper);
    } catch {
      /* El micrófono y el teclado siguen disponibles. */
    } finally {
      clearTimeout(limit);
    }
  }

  function startSpeech() {
    const Impl = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Impl) return startWhisper();
    cleanupSpeech();
    let r;
    try {
      r = new Impl();
    } catch {
      return startWhisper();
    }
    recMode = "speech";
    recFinal = "";
    recInterim = "";
    speechStopping = false;
    recognition = r;
    r.lang = "es-ES";
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    // El reconocimiento gestiona su propio micrófono. No abrir otra pista para el orbe.
    let started = false;
    const ready = () => {
      if (started || recognition !== r || speechStopping || !valid(seq)) return;
      started = true;
      clearTimeout(recTimer);
      setState("listening");
      out.textContent = "Habla ahora. Pulsa Pausar para revisar.";
      recTimer = setTimeout(() => {
        if (recognition === r) finishSpeech();
      }, 15000);
    };
    r.onstart = r.onaudiostart = ready;
    r.onresult = (event) => {
      if (recognition !== r || !valid(seq)) return;
      // Reconstruimos todo el dictado en cada evento: así no se duplican los
      // fragmentos ya confirmados cuando el navegador reenvía la lista completa.
      let finalPart = "",
        interimPart = "";
      const results = event?.results || [];
      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const piece = result?.[0]?.transcript || "";
        if (result.isFinal) finalPart += " " + piece.trim();
        else interimPart += " " + piece.trim();
      }
      if (!finalPart.trim() && !interimPart.trim()) return;
      ready();
      recFinal = finalPart.trim();
      recInterim = interimPart.trim();
      input.value = [prefix, recFinal, recInterim].filter(Boolean).join(" ");
      memory.provisional = !!recInterim;
      edited = true;
      input.scrollTop = input.scrollHeight;
      renderHeard([prefix, recFinal].filter(Boolean).join(" "), recInterim);
      out.textContent = recInterim ? "Texto provisional" : "";
    };
    r.onerror = (event) => {
      if (recognition !== r) return;
      const error = event?.error || "";
      const wasClosing = closing;
      cleanupSpeech();
      setState("idle");
      if (recFinal || recInterim) {
        input.value = [prefix, recFinal, recInterim].filter(Boolean).join(" ");
        edited = true;
        enableLoop(false);
        if (textrow.hidden) keyboard.click();
        out.textContent =
          "Dictado interrumpido. Revisa lo recogido antes de enviar.";
        return;
      }
      if (wasClosing) return;
      if (error === "not-allowed" || error === "audio-capture") {
        enableLoop(false);
        out.textContent =
          error === "not-allowed"
            ? "Permiso de micrófono denegado. Revisa los permisos o escribe."
            : "Micrófono no disponible. Comprueba si otra aplicación lo usa.";
        return;
      }
      noTranscript(
        error === "no-speech"
          ? "No se detectó voz. Vuelve a dictar."
          : "Reconocimiento interrumpido. Vuelve a dictar.",
      );
    };
    r.onend = () => {
      if (recognition !== r) return;
      if (!valid(seq)) {
        cleanupSpeech();
        return;
      }
      const text = [prefix, recFinal, recInterim].filter(Boolean).join(" ");
      cleanupSpeech();
      setState("idle");
      if (!recFinal && !recInterim) {
        noTranscript(
          started
            ? "Sin transcripción. Vuelve a dictar."
            : "El reconocimiento no arrancó. Vuelve a intentarlo.",
        );
        return;
      }
      input.value = text;
      edited = true;
      renderHeard("", "");
      setState("idle");
      out.textContent = recInterim
        ? "Revisa el último fragmento provisional antes de enviar."
        : "Pulsa Continuar o Enviar.";
    };
    setState("starting");
    out.textContent = "Esperando al micrófono y al permiso del navegador…";
    recTimer = setTimeout(() => {
      if (recognition === r && !started) r.onend?.();
    }, 8000);
    try {
      r.start();
    } catch (e) {
      r.onerror?.({
        error: ["NotAllowedError", "SecurityError"].includes(e.name)
          ? "not-allowed"
          : "start",
      });
    }
  }

  function onMic() {
    checkAccount();
    if (!valid(seq)) return;
    if (recMode === "speech") {
      if (speechStopping) return;
      finishSpeech();
      return;
    }
    if (recMode === "whisper") {
      if (recorder?.recording) pauseCapture();
      return;
    }
    stopRequest();
    cancel();
    seq++;
    actions.replaceChildren();
    out.textContent = "";
    out.classList.remove("vsa-list");
    prefix = pendingSize && !edited ? "" : input.value.trim();
    turn = null;
    input.value = prefix;
    lastSpeech = "";
    mode.textContent = "";
    renderHeard("", "");
    const Impl = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Impl) startSpeech();
    else startWhisper();
  }
  mic.onclick = onMic;

  keyboard.onclick = () => {
    if (recMode !== "none") pauseCapture();
    input.focus();
  };
  function clear() {
    seq++;
    stopRequest();
    lastSpeech = "";
    cancel();
    actions.replaceChildren();
    out.textContent = "";
    out.classList.remove("vsa-list");
  }
  input.addEventListener("input", () => {
    if (recMode === "speech") cleanupSpeech();
    if (memory) memory.provisional = false;
    renderHeard("", "");
    mode.textContent = "";
    edited = true;
    clear();
    setState("idle");
  });
  send.onclick = () => run();
  function closePanel() {
    if (recognition) {
      closing = true;
      finishSpeech();
    } else panel.close();
  }
  $("#vsa-close").onclick = closePanel;
  panel.addEventListener("cancel", (e) => {
    if (recognition) {
      e.preventDefault();
      closePanel();
    }
  });

  $("#vsa-new").onclick = async () => {
    const id = seq;
    if (
      (input.value || memory.turns.length || recMode !== "none") &&
      !(await VSUI.confirm(
        "¿Borrar solo el dictado y la conversación actuales?",
      ))
    )
      return;
    if (!valid(id)) return;
    memory.capture?.cancel();
    recorder = null;
    recMode = "none";
    cleanupSpeech();
    clear();
    enableLoop(false);
    memory = { text: "", turns: [] };
    sessions.set(context.key, memory);
    turn = lastDraft = pendingSize = null;
    input.value = prefix = "";
    input.readOnly = false;
    edited = false;
    historyView();
    renderHeard("", "");
    mode.textContent = "";
    setState("idle");
    mic.focus();
  };
  function finishPanel() {
    if (panel.open || !memory) return;
    remember();
    enableLoop(false);
    cleanupSpeech();
    if (recorder?.recording) recorder.stop();
    else if (recorder && memory?.status?.startsWith("Comprobando")) {
      recorder.cancel();
      memory.capture = null;
    }
    recorder = null;
    recMode = "none";
    memory = turn = null;
    prefix = input.value = "";
    pendingSize = lastDraft = null;
    clear();
    renderHeard("", "");
    historyView();
    setState("idle");
    if (origin?.isConnected && origin.closest("dialog")?.open) origin.focus();
  }
  panel.addEventListener("close", finishPanel);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && panel.open) panel.close();
  });
  new MutationObserver(() => {
    if (panel.open && context.key !== keyNow()) panel.close();
  }).observe(editor, {
    attributes: true,
    attributeFilter: ["open", "data-voice-key"],
  });
  function show(e) {
    if (!allowed() || panel.open) return;
    finishPanel();
    checkAccount();
    origin = e.currentTarget;
    const parent = editor.open ? editor : origin.closest("dialog");
    identity = VSAuth.user.id;
    const key = keyNow();
    memory = sessions.get(key) || { text: "", turns: [] };
    sessions.set(key, memory);

    owner = VSAuth.user.id;
    context = {
      key,
      page: window.vidresQuotePage,
      dialog: parent ? parent.id || "modal" : "",
    };
    const title =
      parent?.querySelector("h2")?.textContent?.trim() ||
      PAGES[context.page] ||
      "Asistente";
    $("#vsa-context").textContent =
      (editor.open ? (key.startsWith("nuevo-") ? "Parte nuevo" : key) : title) +
      " · Asistente";
    clear();
    cleanupSpeech();
    turn = null;
    input.value = memory.text;
    input.scrollTop = 0;
    input.readOnly = !!memory.capture;
    edited = memory.edited || false;
    mode.textContent = "";
    lastDraft = memory.draft || null;
    pendingSize = memory.pending || null;
    recorder = memory.capture;
    recMode = recorder ? "whisper" : "none";
    historyBox.open = false;
    historyView();
    renderHeard("", "");
    enableLoop(false);
    panel.showModal();
    mic.focus();
    for (const node of [panel, $(".vsa-shell"), $(".vsa-stage")]) {
      if (node) node.scrollTop = node.scrollLeft = 0;
    }
    setState("idle");
    soundLabel();
    if (recorder) setState("thinking");
    if (memory.provisional)
      mode.textContent = "Revisa el último fragmento provisional.";
    out.textContent = recorder
      ? "Transcribiendo…"
      : input.value
        ? "Texto recuperado. Puedes continuar o editarlo."
        : GREETING;
    out.classList.remove("vsa-list");
  }
  $("#vsa-launch").onclick = show;
  $("#voice-job-open").onclick = show;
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
    (d.querySelector("form") || d).prepend(b);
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
