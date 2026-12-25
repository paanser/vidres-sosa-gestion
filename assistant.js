"use strict";
(() => {
  const $ = (s) => document.querySelector(s),
    panel = $("#vs-assistant-dialog"),
    input = $("#vsa-text"),
    out = $("#vsa-out"),
    actions = $("#vsa-actions"),
    mic = $("#vsa-mic"),
    send = $("#vsa-send"),
    audio = $("#vsa-audio"),
    add = $("#vsa-add"),
    timerEl = $("#vsa-time"),
    toggle = $("#vsa-sound"),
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
  let recMode = "none",
    audioURL,
    playRequest;
  const cut = $("#vsa-cut"),
    repeat = $("#vsa-repeat"),
    mode = $("#vsa-mode");
  let pendingSize = null,
    lastDraft = null,
    lastSpeech = "",
    request,
    edited = false;

  const sessions = new Map(),
    editor = $("#editor"),
    historyBox = $("#vsa-history");
  let memory, identity, origin, turn, recorder;
  const keyNow = () => (editor.open ? editor.dataset.voiceKey : "global");
  function forget() {
    for (const item of sessions.values()) item.capture?.cancel();
    sessions.clear();
    identity = null;
    memory = null;
    recorder = null;

    lastSpeech = "";

    turn = null;

    stopRequest();
    cancel();
    seq++;
    recMode = "none";
    input.value = "";
    lastDraft = pendingSize = null;
    historyBox.lastElementChild.replaceChildren();
    out.textContent = "";
    actions.replaceChildren();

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
  function setState(next) {
    state = next;
    panel.dataset.state = next;
    stateEl.textContent = STATE_LABELS[next];
    const busy = next === "thinking" || next === "starting",
      recording = next === "listening";
    send.disabled = busy || recording || !input.value.trim();
    mic.disabled = busy;
    mic.textContent = recording ? "Parar" : "Hablar";
    mic.setAttribute("aria-pressed", String(recording));
    add.disabled = busy || recording || !input.value.trim();
    cut.hidden = !busy && next !== "speaking";
    cut.textContent = next === "speaking" ? "Interrumpir" : "Cancelar";
    repeat.hidden = next !== "idle" || !lastSpeech || !sound;
    if (!recording) timerEl.textContent = "0:00 / 2:00";
  }
  let browserSpeaking = false;
  function cancel() {
    tok++;
    if (browserSpeaking) {
      browserSpeaking = false;
      window.speechSynthesis?.cancel();
    }
    playRequest?.abort();
    playRequest = null;
    audio.onended = audio.onerror = null;
    audio.pause();
    audio.removeAttribute("src");
    if (audioURL) URL.revokeObjectURL(audioURL);
    audioURL = null;
  }
  function unlock() {
    if (!sound || audioURL) return;
    // Silencio PCM breve en el mismo elemento durante el gesto.
    audio.src =
      "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQQAAACAgICA";
    audio.play().catch(() => {});
  }
  function soundLabel() {
    toggle.setAttribute("aria-pressed", String(sound));
    toggle.setAttribute("aria-label", sound ? "Silenciar voz" : "Activar voz");
    toggle.textContent = sound ? "Voz activa" : "Sin voz";
  }
  function playReady(id) {
    const reset = () => {
      if (id === tok) setState("idle");
    };
    audio.onended = reset;
    audio.onerror = () => {
      if (id === tok) {
        cancel();
        setState("idle");
      }
    };
    return audio.play().catch(reset);
  }
  async function play() {
    const phrase = lastSpeech;
    if (!phrase || !sound || !valid(seq) || recMode !== "none") return;
    const id = ++tok,
      ctrl = (playRequest = new AbortController());
    const done = () => {
      if (id === tok) {
        cancel();
        setState("idle");
      }
    };
    setState("speaking");
    const timeout = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await VSAuth.request("/ai/speak", {
        method: "POST",
        body: JSON.stringify({ text: phrase }),
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
      });
      const result = await VSVoiceResult(r, ctrl.signal, true);
      const blob = new Blob(
        [Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0))],
        { type: "audio/mpeg" },
      );
      if (id !== tok || !valid(seq)) return;
      audio.src = audioURL = URL.createObjectURL(blob);
      await playReady(id);
    } catch {
      if (id !== tok || !sound || !valid(seq)) return;
      try {
        const synth = window.speechSynthesis,
          u = new SpeechSynthesisUtterance(phrase);
        const voices = synth
          .getVoices()
          .filter((v) => v.localService && /^es/i.test(v.lang));
        const voice = voices.find((v) => v.lang === "es-ES") || voices[0];
        if (voice) u.voice = voice;
        u.lang = "es-ES";
        u.onend = u.onerror = () => {
          if (id === tok) {
            browserSpeaking = false;
            done();
          }
        };
        browserSpeaking = true;
        synth.speak(u);
      } catch {
        done();
      }
    } finally {
      clearTimeout(timeout);
    }
  }
  toggle.onclick = () => {
    sound = !sound;
    try {
      localStorage.setItem("vsa-sound:" + identity, String(sound));
    } catch {}
    soundLabel();
    if (!sound && audioURL && state !== "speaking") cancel();
    if (state === "speaking") {
      cancel();
      setState("idle");
    } else setState(state);
  };
  repeat.onclick = () => {
    if (audioURL) {
      setState("speaking");
      audio.currentTime = 0;
      return playReady(tok);
    }
    unlock();
    play();
  };
  cut.onclick = () => {
    if (recorder) {
      recorder.cancel();
      finishRecording(memory, "Grabación cancelada. Se conserva el texto.");
      return;
    }
    if (state !== "speaking") seq++;
    stopRequest();
    cancel();
    setState("idle");
  };
  function reply(message, safe) {
    if (turn && !message.endsWith("…")) {
      turn.reply = message.slice(0, 1000);
      historyView();
    }
    lastSpeech = safe
      ? safe.replace(/\d+ coincidencias/, "Varias coincidencias")
      : "";
    out.textContent = message;
    out.classList.toggle("vsa-list", message.includes("\n"));
    cancel();
    soundLabel();
    if (!safe) {
      setState(/…$/.test(message) ? "thinking" : "idle");
      return;
    }
    setState("idle");
    if (sound) play();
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
    memory.correcting = false;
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
            return (
              ({
                cliente: "Cliente",
                descripcion: "Trabajo",
                direccion: "Dirección",
                responsable: "Responsable",
                notas: "Notas",
                fecha: "Fecha",
              }[k] || k) +
              (old ? " · " + old : "") +
              " → " +
              v
            );
          })
          .join("\n") +
        (uncertain.length ? "\nRevisa: " + uncertain.join(", ") : "") +
        "\nRevisa el borrador antes de guardar.",
      "Ya tienes el borrador. Revísalo y dime si quieres cambiar algo.",
    );
    option("Rellenar parte", () => {
      if (!context.dialog) window.vidresOpenJobEditor(null);
      const form = $("#form");
      if (!$("#editor").open) return;
      for (const [k, v] of fields) applyJobField(form, k, v);
      panel.close();
    });
    option("Corregir hablando", () => record("correct"));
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
      .slice(0, 6000);
    if (!text) return;
    if (String(rawText ?? input.value).trim().length > 6000)
      return reply("Acorta la consulta a 6000 caracteres.");
    edited = false;

    lastSpeech = "";
    mode.textContent = "";
    input.scrollTop = 0;
    const id = ++seq;
    actions.replaceChildren();
    if (!valid(id)) return;
    setState("thinking");
    out.textContent = "";
    out.classList.remove("vsa-list");
    historyBox.open = false;
    $(".vsa-stage").scrollTop = 0;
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
      (memory.correcting ||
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
      lastDraft &&
      (memory.correcting ||
        /^(?:corrige|cambia|mejor|añade|en realidad|no,)/i.test(text))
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
        {
          timeout: "Tiempo agotado",
          quota: "Cuota agotada",
          server: "Servicio no disponible",
          network: "Sin conexión",
        }[reason] || "";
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

  const sttBadge = $("#vsa-stt-model");
  let modelRequest;
  function showModel(info) {
    modelRequest?.abort();
    modelRequest = null;
    sttBadge.toggleAttribute("data-offline", !info?.online);
    const name = info?.model;
    sttBadge.textContent = !info
      ? "Sin conexión"
      : !info.online
        ? "Sin servidor · Usa el teclado"
        : !name
          ? "Whisper (local)"
          : "Whisper " +
            name[0].toUpperCase() +
            name.slice(1) +
            (info.fallback ? " (respaldo)" : "");
  }
  async function refreshModel() {
    modelRequest?.abort();
    const ctrl = (modelRequest = new AbortController());
    sttBadge.textContent = "Consultando modelo…";
    sttBadge.removeAttribute("data-offline");
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const data = await (
        await VSAuth.request("/ai/voz", { signal: ctrl.signal })
      ).json();
      if (modelRequest === ctrl && panel.open) showModel(data);
    } catch (e) {
      if (modelRequest === ctrl && panel.open)
        showModel(e.status === 503 ? { online: false } : null);
    } finally {
      clearTimeout(timer);
    }
  }
  window.addEventListener("offline", () => {
    if (panel.open) showModel(null);
  });
  window.addEventListener("online", () => {
    if (panel.open) refreshModel();
  });
  function finishRecording(item, msg) {
    item.capture = null;
    if (item !== memory || !panel.open) return;
    recorder = null;
    recMode = "none";
    input.readOnly = false;
    input.value = item.text;
    input.scrollTop = input.scrollHeight;
    edited = item.edited;
    setState("idle");
    out.textContent = msg;
  }
  function record(kind) {
    checkAccount();
    if (!valid(seq) || recorder || state === "thinking") return;
    cancel();
    seq++;
    lastSpeech = "";
    actions.replaceChildren();
    mode.textContent = "";
    historyBox.open = false;
    $(".vsa-stage").scrollTop = 0;
    const item = memory;
    item.text = input.value;
    item.edited = edited;
    item.status = "starting";
    out.classList.remove("vsa-list");
    const append =
      kind === "append" || (kind === "start" && edited && !pendingSize);
    recMode = "record";
    input.readOnly = true;
    setState("starting");
    out.textContent = "Esperando permiso del micrófono…";
    const capture = VSRecorder({
      valid: () =>
        item.capture === capture && identity === VSAuth.user?.id && allowed(),
      onTime(seconds) {
        timerEl.textContent =
          Math.floor(seconds / 60) +
          ":" +
          String(seconds % 60).padStart(2, "0") +
          " / 2:00";
        if (seconds >= 105)
          out.textContent = "Últimos 15 segundos. Después podrás añadir más.";
      },
      onState(next, msg) {
        item.status = next;
        if (item === memory && panel.open) {
          setState(next);
          out.textContent = msg;
        }
      },
      onDone(text, info) {
        if (item === memory && panel.open) showModel(info);
        item.text = [append ? item.text.trim() : "", text]
          .filter(Boolean)
          .join(" ");
        item.correcting = kind === "correct" || (append && item.correcting);
        item.edited = true;
        finishRecording(item, "Revisa el texto. Añade más o pulsa Enviar.");
      },
      onError(msg, status) {
        if (item === memory && panel.open && status === 503)
          showModel({ online: false });
        finishRecording(item, msg);
      },
    });
    recorder = item.capture = capture;
    capture.start();
  }
  mic.onclick = () => (recorder ? recorder.stop() : record("start"));
  add.onclick = () => record("append");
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
    mode.textContent = "";
    edited = true;
    clear();
    setState("idle");
  });
  send.onclick = () => {
    cancel();
    unlock();
    run();
  };
  $("#vsa-close").onclick = () => panel.close();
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

    clear();

    memory = { text: "", turns: [] };
    sessions.set(context.key, memory);
    turn = lastDraft = pendingSize = null;
    input.value = "";
    input.readOnly = false;
    edited = false;
    historyView();

    mode.textContent = "";
    setState("idle");
    mic.focus();
  };
  function finishPanel() {
    modelRequest?.abort();
    modelRequest = null;
    if (panel.open || !memory) return;
    remember();

    if (recorder && memory.status === "listening") recorder.stop();
    else if (recorder && memory.status !== "thinking") {
      recorder.cancel();
      memory.capture = null;
    }
    recorder = null;
    recMode = "none";
    memory = turn = null;
    input.value = "";
    pendingSize = lastDraft = null;
    clear();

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
    try {
      sound = localStorage.getItem("vsa-sound:" + identity) !== "false";
    } catch {
      sound = true;
    }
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

    turn = null;
    input.value = memory.text;
    input.scrollTop = 0;
    input.readOnly = !!memory.capture;
    edited = memory.edited || false;
    mode.textContent = "";
    lastDraft = memory.draft || null;
    pendingSize = memory.pending || null;
    recorder = memory.capture;
    recMode = recorder ? "record" : "none";
    historyBox.open = false;
    historyView();

    panel.showModal();
    refreshModel();
    mic.focus();
    for (const node of [panel, $(".vsa-shell"), $(".vsa-stage")]) {
      if (node) node.scrollTop = node.scrollLeft = 0;
    }
    setState("idle");
    soundLabel();
    if (recorder) setState("thinking");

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
