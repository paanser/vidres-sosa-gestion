"use strict";
(() => {
  const form = document.querySelector("#form");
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
  window.VSVoiceResult = async (response, signal, speech = false) => {
    const { jobId } = await response.json();
    if (!jobId) throw Error("Falta trabajo");
    const start = Date.now();
    while (!signal.aborted) {
      await new Promise((resolve, reject) => {
        function stop() {
          clearTimeout(timer);
          reject(signal.reason);
        }
        const timer = setTimeout(
          () => {
            signal.removeEventListener("abort", stop);
            resolve();
          },
          speech ? 350 : Date.now() - start < 10000 ? 500 : 1000,
        );
        signal.addEventListener("abort", stop, { once: true });
      });
      const r = await VSAuth.request("/ai/jobs/" + encodeURIComponent(jobId), {
        signal,
      });
      const { status, result } = await r.json();
      if (status === "done" && result) return result;
      if (status === "failed")
        throw Object.assign(Error("Sin resultado"), { status: 422 });
    }
    throw signal.reason;
  };
  window.VSRecorder = ({ valid, onState, onTime, onDone, onError }) => {
    let stream,
      rec,
      clock,
      timer,
      ctrl,
      closed = false,
      stopping = false;
    const live = () => !closed && valid();
    function release() {
      clearInterval(clock);
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    function cancel() {
      closed = true;
      ctrl?.abort();
      try {
        if (rec?.state === "recording") rec.stop();
      } catch {
      } finally {
        release();
      }
    }
    function error(msg, status) {
      const notify = live();
      cancel();
      if (notify) onError(msg, status);
    }
    async function upload(parts, mime) {
      release();
      if (!live()) return;
      const blob = new Blob(parts, { type: mime });
      if (!blob.size || blob.size > 2500000)
        return error(
          blob.size
            ? "Audio demasiado grande. Prueba con un tramo más corto."
            : "No hay audio. Vuelve a grabar.",
        );
      onState("thinking", "Pasando tu voz a texto…");
      ctrl = new AbortController();
      timer = setTimeout(() => ctrl.abort(), 60000);
      try {
        const r = await VSAuth.request("/ai/transcribe", {
          method: "POST",
          body: blob,
          signal: ctrl.signal,
        });
        const {
          transcript: text,
          model,
          fallback,
        } = await VSVoiceResult(r, ctrl.signal);
        if (!live()) return;
        if (!text?.trim()) return error("No se ha oído voz. Vuelve a grabar.");
        closed = true;
        onDone(text.trim(), { online: true, model, fallback });
      } catch (e) {
        error(
          ctrl.signal.aborted
            ? "Se agotó el tiempo. Repite el tramo o usa el teclado."
            : e.status === 503
              ? "El ordenador de voz está apagado. Usa el micrófono del teclado del móvil para dictar."
              : e.status === 429
                ? "Hay varios dictados pendientes. Prueba en unos segundos."
                : e.status === 422
                  ? "No se ha oído voz. Repite el tramo."
                  : "No se pudo transcribir. Comprueba la conexión o usa el teclado.",
          e.status,
        );
      } finally {
        clearTimeout(timer);
      }
    }
    function stop() {
      if (closed || stopping) return;
      if (!rec || rec.state !== "recording")
        return error("Grabación cancelada.");
      stopping = true;
      try {
        rec.stop();
      } catch {
        return error("No se pudo terminar la grabación.");
      }
      release();
      onState("thinking", "Preparando audio…");
      timer = setTimeout(
        () => error("No se recibió audio. Vuelve a grabar."),
        6000,
      );
    }
    async function start() {
      if (navigator.onLine === false)
        return error("Sin conexión. Puedes dictar con el teclado.");
      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.MediaRecorder?.isTypeSupported
      )
        return error("Usa el micrófono del teclado para dictar.");
      const apple =
        /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const formats = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      if (apple) formats.unshift("audio/mp4");
      const mime = formats.find((t) => MediaRecorder.isTypeSupported(t));
      if (!mime)
        return error("Formato no disponible. Usa el dictado del teclado.");
      try {
        const input = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        if (!live()) {
          input.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = input;
        const parts = [];
        let bytes = 0;
        rec = new MediaRecorder(stream, {
          mimeType: mime,
          audioBitsPerSecond: 32000,
        });
        rec.ondataavailable = ({ data }) => {
          if (!live()) return;
          if ((bytes += data.size) > 2500000)
            return error("Audio demasiado grande. Graba tramos más cortos.");
          parts.push(data);
        };
        rec.onstop = () => upload(parts, mime);
        rec.onerror = () =>
          error("Grabación interrumpida. Vuelve a intentarlo.");
        timer = setTimeout(
          () => error("El micrófono no arrancó. Vuelve a intentarlo."),
          8000,
        );
        rec.onstart = () => {
          if (!live() || stopping) return;
          clearTimeout(timer);
          const since = Date.now();
          onState(
            "listening",
            "Puedes hacer pausas. Pulsa Parar para ver el texto.",
          );
          clock = setInterval(() => {
            if (!live()) return cancel();
            const seconds = Math.floor((Date.now() - since) / 1000);
            onTime(seconds);
            if (seconds >= 120) stop();
          }, 500);
          timer = setTimeout(stop, 120000);
        };
        rec.start(1000);
      } catch (e) {
        error(
          e.name === "NotAllowedError"
            ? "Permiso de micrófono denegado. Revisa los permisos o usa el teclado."
            : "Micrófono no disponible. Usa el teclado.",
        );
      }
    }
    return { start, stop, cancel };
  };
  window.VSFindJob = function (text, jobs) {
    const match = clean(text).match(
      /^(?:abre|abrir|busca|buscar|mu[eé]strame)\s+(?:el\s+)?(?:parte|trabajo)\s+(?:(?:n[uú]mero|de|del cliente)\s+)?(.+)$/i,
    );
    if (!match || /^(?:nuevo|para)\b/i.test(match[1])) return null;
    const query = match[1].toLowerCase(),
      num = query.match(/^(?:vs[\s-]*)?(\d+)$/i);
    return jobs.filter((j) =>
      num
        ? j.id === "VS-" + num[1].padStart(4, "0")
        : j.cliente.trim().toLowerCase() === query,
    );
  };
})();
