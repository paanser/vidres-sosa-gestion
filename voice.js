"use strict";
(() => {
  const dialog = document.querySelector("#editor"),
    form = document.querySelector("#form");
  const button = document.querySelector("#voice-start"),
    stop = document.querySelector("#voice-stop"),
    apply = document.querySelector("#voice-apply"),
    transcript = document.querySelector("#voice-transcript"),
    message = document.querySelector("#voice-message");
  const aiButton = document.querySelector("#voice-ai");
  const setMessage = (s) => (message.textContent = s);
  const clean = (s) =>
    String(s || "")
      .trim()
      .replace(/^[\s,.;:]+|[\s,.;:]+$/g, "")
      .replace(/\s+/g, " ");
  const specs = [
    {
      key: "cliente",
      re: /\b(?:el cliente(?: se llama| es)?|la clienta(?: se llama| es)?|(?:se llama|a nombre de|es para|para el señor|para la señora|para la clienta|para el cliente|cliente|clienta|nombre del cliente)\s*)/gi,
    },
    {
      key: "direccion",
      re: /\b(?:direcci[oó]n(?: es)?|domicilio(?: es)?|(?:est[aá]|queda|vive|viven|est[aá] ubicado|est[aá] situada)\s+en|en la direcci[oó]n|en (?:la )?(?:calle|avenida|av\.?|paseo|plaza|rambla|carretera|camino|pol[ií]gono)\b)/gi,
    },
    {
      key: "descripcion",
      re: /\b(?:hay que|tenemos que|se tiene que|necesita(?:mos)?|quiere(?:n)?|trabajo(?: a realizar)?(?: es)?|descripci[oó]n(?: es)?|(?:vamos a|toca)\s+(?:instalar|cambiar|colocar|sustituir|reparar|medir))/gi,
    },
    {
      key: "responsable",
      re: /\b(?:responsable(?: es)?|lo har[aá]|lo hace|lo lleva|se encarga|operario(?: es)?|t[eé]cnico(?: es)?)/gi,
    },
    {
      key: "notas",
      re: /\b(?:observaciones|notas|comentarios|importante|ten en cuenta|avisar que)/gi,
    },
    {
      key: "fecha",
      re: /\b(?:fecha prevista|fecha(?: es)?|para el d[ií]a|el d[ií]a)\s*/gi,
    },
    { key: "estado", re: /\b(?:estado(?: es)?|situaci[oó]n(?: es)?)\s*/gi },
  ];
  const street =
    /\b(?:calle|avenida|av\.?|paseo|plaza|rambla|carretera|camino|pol[ií]gono)\b/i;
  const action =
    /\b(?:cambiar|sustituir|instalar|colocar|reparar|medir|montar|fabricar|poner|quitar|retirar|hacer|presupuestar)\b/i;
  function parse(text) {
    const found = [];
    for (const spec of specs) {
      spec.re.lastIndex = 0;
      let m;
      while ((m = spec.re.exec(text)) !== null) {
        found.push({
          key: spec.key,
          start: m.index,
          end: m.index + m[0].length,
          raw: m[0],
        });
        if (m[0].length === 0) spec.re.lastIndex++;
      }
    }
    found.sort((a, b) => a.start - b.start || b.end - a.end);
    const filtered = [];
    for (const f of found) {
      const prev = filtered[filtered.length - 1];
      if (prev && f.start < prev.end) continue;
      if (
        prev &&
        f.start === prev.end &&
        f.key === "cliente" &&
        /(?:se llama|a nombre de)\s*$/i.test(prev.raw) &&
        /^cliente\s*$/i.test(f.raw)
      )
        continue;
      filtered.push(f);
    }
    const values = {},
      uncertain = [];
    let pendingDesc = "";
    for (let i = 0; i < filtered.length; i++) {
      const f = filtered[i],
        next = filtered[i + 1];
      let value = clean(text.slice(f.end, next ? next.start : text.length));
      value = value.replace(/^(?:es|ser[aá]|que|de|en|para|a)\s+/i, "").trim();
      if (
        f.key === "direccion" &&
        /\ben (?:la )?(?:calle|avenida|av\.?|paseo|plaza|rambla|carretera|camino|pol[ií]gono)\b/i.test(
          f.raw,
        )
      ) {
        const streetName = f.raw.match(
          /(?:calle|avenida|av\.?|paseo|plaza|rambla|carretera|camino|pol[ií]gono)/i,
        );
        if (streetName) value = streetName[0] + " " + value;
      }
      if (f.key === "cliente") {
        value = value.replace(/^(?:de|del|la|el)\s+/i, "");
        const cut = value.search(
          /[,;]|\s(?:y|con|de)?\s*(?:vidrio|cristal|espejo|laminad|templad|mampara|ventana|puerta|aluminio|climalit|doble|persiana|instalar|colocar|cambiar|sustituir|\d)/i,
        );
        if (cut > 0) {
          const rest = clean(
            value.slice(cut).replace(/^[\s,;]*(?:y|con)?\s+/i, ""),
          );
          value = clean(value.slice(0, cut));
          if (rest && !pendingDesc) pendingDesc = rest;
        }
      }
      if (value && !values[f.key]) values[f.key] = value;
    }
    // Detect a street even when it was spoken without "dirección".
    if (!values.direccion) {
      const m = text.match(
        /\b(?:calle|avenida|av\.?|paseo|plaza|rambla|carretera|camino|pol[ií]gono)\s+[^,.;\n]+/i,
      );
      if (m) values.direccion = clean(m[0]);
    }
    if (!values.descripcion && pendingDesc) values.descripcion = pendingDesc;
    // For unstructured speech, infer the task from a recognizable work verb.
    if (!values.descripcion) {
      const sentences = text
        .split(/\.(?!\d)|[;\n]/)
        .map(clean)
        .filter(Boolean);
      const candidate = sentences.find((s) => action.test(s));
      if (candidate)
        values.descripcion = candidate.replace(
          /^(?:pues|mira|hola|bueno|tengo un trabajo|nuevo parte|necesito un parte)\s*,?\s*/i,
          "",
        );
    }
    if (!values.cliente) {
      const m = text.match(
        /\b(?:para|de)\s+((?:don|doña|señor|señora)\s+)?([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,2})(?=\s*[,.;]|$)/,
      );
      if (m && !street.test(m[0])) values.cliente = clean(m[2]);
    }
    if (values.descripcion) {
      const fixed = values.descripcion.replace(
        /\b(laminad[oa]s?|vidrio|cristal)\s+(\d{1,2})\s*(\+,?|m[aá]s|menos|[.,-])\s*(\d{1,2})\b(?!\s*(?:mm|cm|m|mil[ií]metros?)\b)/gi,
        (all, kind, a, op, b) =>
          /^[.,-]$/.test(op) && !/^laminad/i.test(kind)
            ? all
            : kind + " " + a + "+" + b,
      );
      if (fixed !== values.descripcion) {
        if (
          !/\b(?:laminad[oa]s?|vidrio|cristal)\s+\d{1,2}\+\d{1,2}\b/i.test(
            values.descripcion,
          )
        )
          uncertain.push("composición del vidrio");
        values.descripcion = fixed;
      }
    }
    if (values.fecha) {
      const v = values.fecha.trim(),
        es = v.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(v)
        ? v
        : es
          ? es[3] + "-" + es[2].padStart(2, "0") + "-" + es[1].padStart(2, "0")
          : "";
      if (iso && !Number.isNaN(new Date(iso + "T12:00:00").getTime()))
        values.fecha = iso;
      else {
        uncertain.push("fecha");
        delete values.fecha;
      }
    }
    for (const k of ["cliente", "direccion", "descripcion"]) {
      if (values[k] && values[k].length > form.elements[k].maxLength) {
        uncertain.push(k);
        delete values[k];
      }
    }
    if (!values.descripcion && text.trim()) uncertain.push("descripción");
    return { values, uncertain };
  }
  window.VSPartParser = parse;
  window.VSRecorder = function (
    dialog,
    button,
    stop,
    apply,
    aiButton,
    transcript,
    setMessage,
    onDone,
    opts,
  ) {
    let suggestion = null;
    let silent = false;
    let generation = 0,
      recorder,
      timer,
      stream;
    let pending;
    async function requestVoice(path, method = "GET", body) {
      const ctrl = new AbortController();
      pending = ctrl;
      const limit = setTimeout(() => ctrl.abort(), 15000);
      try {
        return await VSAuth.json(path, method, body, { signal: ctrl.signal });
      } finally {
        clearTimeout(limit);
        if (pending === ctrl) pending = null;
      }
    }
    function busy(active) {
      button.disabled =
        apply.disabled =
        aiButton.disabled =
        transcript.readOnly =
          active;
      stop.disabled = !active || recorder?.state !== "recording";
    }
    function release() {
      clearTimeout(timer);
      if (recorder?.state === "recording") recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      recorder = null;
      stop.disabled = true;
    }
    const live = (id) =>
      id === generation && dialog.open && (opts?.valid?.() ?? true);
    async function send(id, blob) {
      try {
        if (!live(id)) return;
        if (!blob.size || blob.size > 786432)
          throw Error(
            "Grabación vacía o demasiado larga. Prueba con una frase corta.",
          );
        setMessage("Transcribiendo en el equipo de la empresa…");
        const audio = await new Promise((ok, fail) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result.split(",")[1]);
          reader.onerror = () => fail(Error("No se pudo leer el audio"));
          reader.readAsDataURL(blob);
        });
        if (!live(id)) return;
        const { jobId } = await requestVoice("/ai/voz", "POST", { audio });
        for (let i = 0; i < 55; i++) {
          await new Promise((ok) => setTimeout(ok, 1500));
          if (!live(id)) return;
          const { status, result } = await requestVoice(
            "/ai/jobs/" + jobId,
            "GET",
          );
          if (!live(id)) return;
          if (status === "failed")
            throw Error(
              "No se entendió el dictado. Repite o escribe el texto.",
            );
          if (status === "done") {
            suggestion = transcript.value.trim() ? null : result.fields;
            transcript.value = [transcript.value.trim(), result.transcript]
              .filter(Boolean)
              .join(". ");
            setMessage(
              "Revisa el texto y elige abrir un parte o rellenar el borrador.",
            );
            onDone?.();
            return;
          }
        }
        throw Error("El dictado ha caducado. Puedes escribir el texto.");
      } catch (e) {
        if (live(id)) {
          setMessage(e.message);
          opts?.onIdle?.("error");
        }
      } finally {
        if (live(id)) busy(false);
      }
    }
    function autoStop(input, id) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx(),
        an = ctx.createAnalyser(),
        buf = new Uint8Array(1024);
      an.fftSize = 1024;
      ctx.createMediaStreamSource(input).connect(an);
      let heard = false;
      const start = Date.now();
      let last = start;
      const tick = setInterval(() => {
        if (!live(id) || recorder?.state !== "recording") {
          clearInterval(tick);
          ctx.close();
          return;
        }
        if (ctx.state !== "running") return;
        an.getByteTimeDomainData(buf);
        let m = 0;
        for (const v of buf) m = Math.max(m, Math.abs(v - 128));
        const now = Date.now();
        if (m > 12) {
          heard = true;
          last = now;
        }
        if (opts?.pause) silent = !heard;
        if (
          (heard && now - last > (opts?.pause?.() || 2000)) ||
          (!heard && now - start > 7000)
        ) {
          silent = !heard;
          clearInterval(tick);
          ctx.close();
          release();
        }
      }, 100);
    }
    button.onclick = async () => {
      const id = ++generation;
      silent = false;
      busy(true);
      try {
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
          throw Error("Micrófono no disponible.");
        setMessage("Comprobando el servidor de voz…");
        if (!(await requestVoice("/ai/voz", "GET")).online)
          throw Error("Servidor de voz desconectado.");
        if (!live(id)) return;
        const input = await navigator.mediaDevices.getUserMedia({
          audio: {
            noiseSuppression: true,
            echoCancellation: true,
            autoGainControl: true,
          },
        });
        if (!live(id)) {
          input.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = input;
        const parts = [];
        recorder = new MediaRecorder(input, { audioBitsPerSecond: 48000 });
        recorder.ondataavailable = (e) => parts.push(e.data);
        recorder.onstop = () => {
          if (live(id)) {
            release();
            if (silent) {
              busy(false);
              setMessage("No te he oído.");
              opts?.onIdle?.("silence");
              return;
            }
            send(id, new Blob(parts));
          }
        };
        recorder.start();
        busy(true);
        if (opts?.auto?.()) {
          try {
            autoStop(input, id);
          } catch {
            /* parada manual */
          }
        }
        setMessage(
          "Escuchando… Pulsa Detener al terminar. Máximo 20 segundos.",
        );
        timer = setTimeout(release, 20000);
      } catch (e) {
        if (live(id)) {
          release();
          busy(false);
          opts?.onIdle?.("error");
          setMessage(
            (e.name === "Error"
              ? e.message
              : "No se pudo acceder al micrófono.") +
              " Puedes escribir o dictar con el teclado.",
          );
        }
      }
    };
    stop.onclick = release;
    transcript.oninput = () => {
      suggestion = null;
    };
    function reset() {
      generation++;
      pending?.abort();
      release();
      busy(false);
      transcript.value = "";
      suggestion = null;
      setMessage("Nada se guarda en el parte hasta pulsar Guardar.");
    }
    dialog.addEventListener("close", reset);
    window.addEventListener("pagehide", reset);
    return {
      cancel: reset,
      suggested: () => suggestion,
      live,
      current: () => generation,
    };
  };
  const { suggested, live, current } = window.VSRecorder(
    dialog,
    button,
    stop,
    apply,
    aiButton,
    transcript,
    setMessage,
  );
  const command =
    /^(?:abre|abrir|busca|buscar|mu[eé]strame)\s+(?:el\s+)?(?:parte|trabajo)\s+(?:(?:n[uú]mero|de|del cliente)\s+)?(.+)$/i;
  aiButton.onclick = async () => {
    const id = current();
    const raw = clean(transcript.value);
    const query = clean(raw.match(command)?.[1] || raw).toLowerCase();
    if (!query)
      return setMessage(
        "Indica el número del parte o el nombre completo del cliente.",
      );
    const num = query.match(/^(?:vs[\s-]*)?(\d+)$/i);
    const matches = window
      .vidresGetJobs()
      .filter((j) =>
        num
          ? j.id === "VS-" + num[1].padStart(4, "0")
          : j.cliente.trim().toLowerCase() === query,
      );
    if (matches.length !== 1)
      return setMessage(
        matches.length
          ? "Varios partes. Indica el número exacto."
          : "No hay un parte accesible con esos datos.",
      );
    const job = matches[0];
    if (
      !(await VSUI.confirm(
        "¿Abrir " +
          job.id +
          " · " +
          VSUtils.jobLabel(job) +
          "? Se descartarán los cambios sin guardar del formulario actual.",
      )) ||
      !live(id)
    )
      return;
    dialog.addEventListener("close", () => window.vidresOpenJobEditor(job.id), {
      once: true,
    });
    dialog.close();
  };
  apply.onclick = async () => {
    const id = current(),
      text = clean(transcript.value);
    if (!text) return setMessage("Primero dicta o escribe el parte.");
    if (command.test(text)) return aiButton.click();
    const { values, uncertain } = parse(text);
    const changes = [];
    for (const key of [
      "cliente",
      "descripcion",
      "direccion",
      "responsable",
      "fecha",
      "notas",
    ]) {
      const field = form.elements[key],
        value = clean(values[key] || suggested()?.[key]);
      if (
        !field ||
        field.disabled ||
        field.readOnly ||
        !value ||
        value === field.value
      )
        continue;
      if (
        (field.maxLength > 0 && value.length > field.maxLength) ||
        (key === "fecha" &&
          (!/^\d{4}-\d\d-\d\d$/.test(value) ||
            !Number.isFinite(Date.parse(value)) ||
            new Date(value).toISOString().slice(0, 10) !== value)) ||
        (field.options && ![...field.options].some((o) => o.value === value))
      ) {
        uncertain.push(key);
        continue;
      }
      changes.push({ field, key, value });
    }
    if (!changes.length)
      return setMessage(
        "Sin cambios. Prueba «cliente Ana, trabajo cambiar cristal».",
      );
    if (
      !(await VSUI.confirm(
        "¿Aplicar estos datos al borrador?\n" +
          changes
            .map(
              (c) =>
                c.key +
                " → " +
                c.value +
                (c.field.value ? " (sustituye el valor actual)" : ""),
            )
            .join("\n") +
          "\nRevisa antes de guardar.",
      )) ||
      !live(id)
    )
      return;
    for (const { field, value } of changes) {
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    setMessage(
      (uncertain.length ? "Revisa " + uncertain.join(", ") + ". " : "") +
        "Borrador pendiente de revisar y guardar.",
    );
  };
})();
