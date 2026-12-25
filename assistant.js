"use strict";
(() => {
  const $ = (s) => document.querySelector(s),
    panel = $("#vs-assistant-dialog"),
    input = $("#vsa-text"),
    out = $("#vsa-out"),
    actions = $("#vsa-actions"),
    mic = $("#vsa-mic"),
    whisperBtn = $("#vsa-whisper"),
    stopBtn = $("#vsa-stop"),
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
    if (conversation && state === "idle" && !edited) onMic();
    else if (!conversation && recMode !== "none") cut.click();
  };
  cut.onclick = () => {
    enableLoop(false);
    if (state === "speaking") {
      cancel();
      return;
    }
    seq++;
    stopRequest();
    cancel();
    cleanupSpeech();
    if (recMode === "whisper") {
      recorder.cancel();
      recMode = "none";
      input.value = prefix;
    }
    setState("idle");
    out.textContent = "En pausa. Puedes repetir o escribir.";
    mode.textContent = "";
  };
  repeat.onclick = () => {
    if (lastSpeech && state === "idle") reply(out.textContent, lastSpeech);
  };
  const STATE_ICONS = (s) =>
    s === "listening"
      ? "Detener escucha"
      : s === "thinking"
        ? "Pensando"
        : "Hablar con el asistente";
  function setState(next) {
    state = next;
    cut.hidden = next === "idle";
    cut.textContent = next === "speaking" ? "Interrumpir" : "Cancelar";
    repeat.hidden = next !== "idle" || !lastSpeech || !sound || !voice();
    pause.hidden = recMode !== "whisper" || next !== "listening";
    panel.dataset.state = next;
    if (stateEl) stateEl.textContent = STATE_LABELS[next] || "Listo";
    mic.setAttribute("aria-pressed", next === "listening" ? "true" : "false");
    mic.setAttribute("aria-label", STATE_ICONS(next));
    mic.title = next === "listening" ? "Detener escucha" : "Hablar";
    if (next !== "listening") setLevel(0);
  }
  function setLevel(value) {
    panel.style.setProperty(
      "--vsa-level",
      Math.max(0, Math.min(1, value)).toFixed(3),
    );
  }

  // Medidor opcional: hace que el orbe respire con la voz mientras escucha.
  let meterStream = null,
    meterCtx = null,
    meterRaf = 0;
  function stopMeter() {
    if (meterRaf) cancelAnimationFrame(meterRaf);
    meterRaf = 0;
    if (meterStream) meterStream.getTracks().forEach((t) => t.stop());
    meterStream = null;
    if (meterCtx) meterCtx.close?.().catch(() => {});
    meterCtx = null;
  }
  async function startMeter(session) {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (recMode !== "speech" || recognition !== session) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      meterStream = stream;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      meterCtx = new Ctx();
      const analyser = meterCtx.createAnalyser();
      analyser.fftSize = 256;
      meterCtx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let smooth = 0;
      const tick = () => {
        if (!meterStream || recMode !== "speech") return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (const v of data) sum += v;
        const target = Math.min(1, sum / data.length / 70);
        smooth = smooth * 0.72 + target * 0.28;
        setLevel(smooth);
        meterRaf = requestAnimationFrame(tick);
      };
      meterRaf = requestAnimationFrame(tick);
    } catch {
      // Sin medidor seguimos: el orbe mantiene su animación de escucha.
    }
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
    if (!allowed() || !panel.open) return;
    if (recMode !== "none" || request || state === "thinking") return;
    const text = String(rawText ?? input.value)
      .trim()
      .slice(0, 1000);
    if (!text) return;
    if (String(rawText ?? input.value).trim().length > 1000)
      return reply("Acorta la consulta a 1000 caracteres.");
    edited = false;
    lastSpeech = "";
    mode.textContent = "";
    const id = ++seq;
    actions.replaceChildren();
    cancel();
    if (!valid(id)) return;
    setState("thinking");
    out.textContent = "";
    out.classList.remove("vsa-list");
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
    if (conversation && lastDraft && correction) {
      const key = correction[1].toLowerCase().replace("ó", "o");
      return jobPreview(
        text,
        { ...lastDraft, [key]: correction[2].trim() },
        "Corrección propuesta",
      );
    }
    const previous =
      conversation &&
      lastDraft &&
      /^(?:corrige|cambia|mejor|añade|en realidad|no,)/i.test(text)
        ? lastDraft
        : null;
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

  // Grabador Whisper local (VSRecorder): se usa como respaldo automático cuando
  // el navegador no soporta SpeechRecognition o el dictado en vivo falla.
  const recorder = window.VSRecorder(
    panel,
    whisperBtn,
    stopBtn,
    send,
    send,
    input,
    (msg) => {
      if (!panel.open) return;
      if (/^Escuchando/.test(msg)) {
        setState("listening");
        out.textContent = "Whisper · Habla ahora. Se detiene tras una pausa.";
        out.classList.remove("vsa-list");
      } else if (/^(Transcribiendo|Comprobando)/.test(msg)) {
        setState("thinking");
        out.textContent = "Un momento…";
        out.classList.remove("vsa-list");
      } else {
        if (recMode === "whisper") recMode = "none";
        setState("idle");
        out.textContent = msg;
        out.classList.remove("vsa-list");
      }
    },
    () => {
      if (!panel.open) return;
      recMode = "none";
      renderHeard(input.value, "");
      if (prefix) {
        edited = true;
        enableLoop(false);
        if (textrow.hidden) keyboard.click();
        out.textContent = "Revisa el texto antes de enviarlo.";
        return;
      }
      out.textContent = "";
      run();
    },
    {
      auto: () => true,
      pause: () => Number(pause.value),
      valid: () => valid(seq),
      onIdle: () => {
        if (recMode === "whisper") recMode = "none";
        if (panel.open) setState("idle");
      },
    },
  );

  function cleanupSpeech() {
    clearTimeout(recTimer);
    stopMeter();
    const r = recognition;
    recognition = null;
    if (r) {
      r.onresult = r.onerror = r.onend = null;
      try {
        r.abort();
      } catch {}
    }
    speechStopping = false;
    if (recMode === "speech") recMode = "none";
  }

  function finishSpeech() {
    if (!recognition) return;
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
    r.continuous = false;
    r.maxAlternatives = 1;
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
      recFinal = finalPart.trim();
      recInterim = interimPart.trim();
      renderHeard(recFinal, speechStopping ? "" : recInterim);
    };
    r.onerror = (event) => {
      if (recognition !== r) return;
      const error = event?.error || "";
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
      if (error === "aborted") return;
      if (
        ["not-allowed", "service-not-allowed", "audio-capture"].includes(error)
      ) {
        enableLoop(false);
        out.textContent =
          "Micrófono no disponible. Revisa los permisos o escribe la consulta.";
        return;
      }
      if (error === "no-speech") {
        setState("idle");
        out.textContent = "No te he oído. Toca el micrófono para repetir.";
        return;
      }
      // Red, permisos o servicio del navegador: pasamos a Whisper sin fricción.
      startWhisper();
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
        out.textContent = "No te he oído. Toca el micrófono para repetir.";
        return;
      }
      input.value = text;
      renderHeard(text, "");
      if (recInterim || prefix || text.length > 1000) {
        edited = true;
        enableLoop(false);
        if (textrow.hidden) keyboard.click();
        out.textContent = "Revisa el texto antes de enviarlo.";
        return;
      }
      run();
    };
    setState("listening");
    try {
      r.start();
    } catch {
      cleanupSpeech();
      return startWhisper();
    }
    startMeter(r);
    recTimer = setTimeout(() => {
      if (recognition !== r) return;
      finishSpeech();
    }, 15000);
  }

  function startWhisper() {
    cleanupSpeech();
    recMode = "whisper";
    renderHeard("", "");
    actions.replaceChildren();
    out.textContent = "";
    out.classList.remove("vsa-list");
    setState("listening");
    whisperBtn.click();
  }

  function onMic() {
    if (!panel.open || !allowed()) return;
    if (recMode === "speech") {
      if (speechStopping) return;
      finishSpeech();
      return;
    }
    if (recMode === "whisper") {
      if (!stopBtn.disabled) stopBtn.click();
      return;
    }
    stopRequest();
    cancel();
    seq++;
    actions.replaceChildren();
    out.textContent = "";
    out.classList.remove("vsa-list");
    prefix = edited ? input.value.trim() : "";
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
    const open = textrow.hidden;
    textrow.hidden = !open;
    keyboard.classList.toggle("is-active", open);
    keyboard.setAttribute("aria-expanded", open ? "true" : "false");
    keyboard.setAttribute(
      "aria-label",
      open ? "Ocultar teclado" : "Escribir consulta",
    );
    clearTimeout(resumeTimer);
    if (open && recMode !== "none") cut.click();
    if (open) setTimeout(() => input.focus(), 0);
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
    renderHeard("", "");
    mode.textContent = "";
    edited = true;
    clear();
    setState("idle");
  });
  send.onclick = () => run();
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      run();
    }
  };
  $("#vsa-close").onclick = () => panel.close();
  panel.addEventListener("close", () => {
    enableLoop(false);
    prefix = "";
    pendingSize = lastDraft = null;
    clear();
    cleanupSpeech();
    if (recMode === "whisper") {
      if (!stopBtn.disabled) stopBtn.click();
      recMode = "none";
    }
    renderHeard("", "");
    setState("idle");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancel();
      cleanupSpeech();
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
    const title =
      parent?.querySelector("h2")?.textContent?.trim() ||
      PAGES[context.page] ||
      "Asistente";
    $("#vsa-context").textContent = title + " · Asistente";
    input.value = "";
    textrow.hidden = true;
    keyboard.classList.remove("is-active");
    keyboard.setAttribute("aria-expanded", "false");
    keyboard.setAttribute("aria-label", "Escribir consulta");
    clear();
    cleanupSpeech();
    recMode = "none";
    renderHeard("", "");
    edited = false;
    mode.textContent = "";
    pendingSize = lastDraft = null;
    enableLoop(false);
    panel.showModal();
    mic.focus();
    for (const node of [panel, $(".vsa-shell"), $(".vsa-stage")]) {
      if (node) node.scrollTop = node.scrollLeft = 0;
    }
    setState("idle");
    soundLabel();
    out.textContent = GREETING;
    out.classList.remove("vsa-list");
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
