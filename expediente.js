"use strict";
(() => {
  const { esc, num, money, round6 } = VSUtils;

  const dialog = document.querySelector("#expediente");
  if (!dialog) return;
  const body = dialog.querySelector("#exp-body"),
    clientName = dialog.querySelector("[data-exp-client]"),
    jobReference = dialog.querySelector("[data-exp-reference]"),
    workReference = dialog.querySelector("[data-exp-work-ref]"),
    tabList = dialog.querySelector(".exp-tabs"),
    tabs = [...tabList.querySelectorAll("[data-exp-tab]")];
  const mobileLayout = window.matchMedia("(max-width: 860px)");
  function revealTab() {
    const active = tabList.querySelector('[aria-selected="true"]');
    if (!active || !dialog.open) return;
    const rect = active.getBoundingClientRect();
    const frame = tabList.getBoundingClientRect();
    if (rect.left < frame.left) tabList.scrollLeft += rect.left - frame.left;
    else if (rect.right > frame.right)
      tabList.scrollLeft += rect.right - frame.right;
  }
  function positionTabs() {
    const focusedTab = tabList.contains(document.activeElement)
      ? document.activeElement
      : null;
    if (mobileLayout.matches) body.after(tabList);
    else body.before(tabList);
    focusedTab?.focus({ preventScroll: true });
    revealTab();
  }
  if (mobileLayout.matches) positionTabs();
  mobileLayout.addEventListener("change", positionTabs);
  new ResizeObserver(revealTab).observe(tabList);
  const tabOffsets = new Map();
  let current = null,
    tab = "resumen",
    revision = 0;

  const sheetDialog = dialog.querySelector("#exp-sheet-dialog"),
    sheetResult = sheetDialog.querySelector("#exp-sheet-result"),
    sheetStatus = sheetDialog.querySelector("#exp-sheet-status"),
    sheetRecovery = sheetDialog.querySelector("#exp-sheet-recovery"),
    sheetOptions = sheetDialog.querySelector("#exp-sheet-options"),
    sheetModeInputs = Array.from(
      sheetOptions.querySelectorAll("[data-sheet-mode]"),
    ),
    sheetModeCards = {
      vector: sheetOptions.querySelector('[data-sheet-mode-card="vector"]'),
      photo: sheetOptions.querySelector('[data-sheet-mode-card="photo"]'),
      saved: sheetOptions.querySelector('[data-sheet-mode-card="saved"]'),
      empty: sheetOptions.querySelector('[data-sheet-mode-card="empty"]'),
    },
    sheetSavedTitle = sheetOptions.querySelector("[data-sheet-saved-title]"),
    sheetPhotosGroup = sheetOptions.querySelector("[data-sheet-photos-group]"),
    sheetPhotoList = sheetOptions.querySelector(".exp-sheet-photo-list"),
    sheetVectorPanel = sheetOptions.querySelector("[data-sheet-vector-panel]"),
    sheetVectorNav = sheetOptions.querySelector("[data-vector-nav]"),
    sheetVectorPrev = sheetOptions.querySelector("[data-vector-prev]"),
    sheetVectorNext = sheetOptions.querySelector("[data-vector-next]"),
    sheetVectorIndex = sheetOptions.querySelector("[data-vector-index]"),
    sheetVectorPreview = sheetOptions.querySelector("[data-vector-preview]"),
    sheetVectorStatus = sheetOptions.querySelector("[data-vector-status]"),
    sheetVectorSensitivity = sheetOptions.querySelector(
      "[data-vector-sensitivity]",
    ),
    sheetVectorSensitivityLabel = sheetOptions.querySelector(
      "[data-vector-sensitivity-label]",
    ),
    sheetVectorPresets = Array.from(
      sheetOptions.querySelectorAll("[data-vector-preset]"),
    ),
    sheetPrintSettings = sheetOptions.querySelector(
      "[data-sheet-print-settings]",
    ),
    sheetSizeWrap = sheetOptions.querySelector("[data-sheet-size-wrap]"),
    sheetPhotoSize = sheetOptions.querySelector("[data-sheet-photo-size]"),
    sheetScannerWrap = sheetOptions.querySelector("[data-sheet-scanner-wrap]"),
    sheetScanner = sheetOptions.querySelector("[data-sheet-scanner]"),
    sheetMeasuresWrap = sheetOptions.querySelector(
      "[data-sheet-measures-wrap]",
    ),
    sheetIncludeMeasures = sheetOptions.querySelector(
      "[data-sheet-include-measures]",
    ),
    sheetMeasuresLabel = sheetOptions.querySelector(
      "[data-sheet-measures-label]",
    ),
    sheetReadAi = sheetOptions.querySelector("[data-sheet-read-ai]"),
    sheetAiReady = sheetOptions.querySelector("[data-sheet-ai-ready]"),
    sheetAiEdit = sheetOptions.querySelector("[data-sheet-ai-edit]"),
    sheetAiClear = sheetOptions.querySelector("[data-sheet-ai-clear]"),
    sheetSelectionMessage = sheetOptions.querySelector(
      "[data-sheet-selection-message]",
    ),
    sheetGenerate = sheetOptions.querySelector("[data-sheet-generate]"),
    sheetAiReview = sheetDialog.querySelector("#exp-sheet-ai-review"),
    sheetAiWarnings = sheetAiReview.querySelector("[data-ai-warnings]"),
    sheetAiTranscript = sheetAiReview.querySelector("[data-ai-transcript]"),
    sheetAiPieces = sheetAiReview.querySelector("[data-ai-pieces]"),
    sheetAiAddPiece = sheetAiReview.querySelector("[data-ai-add-piece]"),
    sheetAiOmitRaw = sheetAiReview.querySelector("[data-ai-omit-raw]"),
    sheetAiStatus = sheetAiReview.querySelector("[data-ai-status]"),
    sheetAiApply = sheetAiReview.querySelector("[data-ai-apply-sheet]"),
    sheetAiSavePieces = sheetAiReview.querySelector("[data-ai-save-pieces]"),
    sheetAiCancel = sheetAiReview.querySelector("[data-ai-cancel]"),
    sheetRetry = sheetRecovery.querySelector("[data-sheet-retry]"),
    sheetOmit = sheetRecovery.querySelector("[data-sheet-omit]");
  let sheetSession = null;

  function activeSheet(session) {
    return (
      sheetSession === session &&
      dialog.open &&
      sheetDialog.open &&
      current === session.job.id
    );
  }

  function sheetMessage(message, focus = false) {
    sheetStatus.textContent = message;
    sheetStatus.hidden = !message;
    if (focus && message) sheetStatus.focus();
  }

  function stopThumbnails(session) {
    session.thumbnails?.controller.abort();
    session.thumbnails?.observer.disconnect();
    session.thumbnails = null;
  }

  function getSheetMode() {
    const checked = sheetModeInputs.find((input) => input.checked);
    return checked ? checked.value : "vector";
  }

  function setSheetMode(mode) {
    for (const input of sheetModeInputs) input.checked = input.value === mode;
  }

  function updateSensitivityUi(rawValue) {
    const val = Math.max(0, Math.min(100, Math.round(Number(rawValue) || 50)));
    sheetVectorSensitivity.value = String(val);
    sheetVectorSensitivityLabel.textContent =
      val === 25
        ? "Limpiar papel (25 %)"
        : val === 50
          ? "Normal (50 %)"
          : val === 80
            ? "Lápiz flojo (80 %)"
            : `${val} %`;
    for (const btn of sheetVectorPresets) {
      btn.setAttribute(
        "aria-pressed",
        String(Number(btn.dataset.vectorPreset) === val),
      );
    }
  }

  function clearSheet() {
    if (sheetSession) {
      stopThumbnails(sheetSession);
      clearTimeout(sheetSession.vectorTimer);
      sheetSession.vectorController?.abort();
      sheetSession.inkFields?.clear();
      sheetSession.vectors?.clear();
      sheetSession.controller.abort();
      sheetSession = null;
    }
    if (sheetDialog.open) sheetDialog.close();
    sheetPhotoList.replaceChildren();
    sheetResult.replaceChildren();
    sheetAiWarnings.replaceChildren();
    sheetAiPieces.replaceChildren();
    sheetAiTranscript.value = "";
    sheetAiStatus.textContent = "";
    sheetAiStatus.hidden = true;
    sheetAiWarnings.hidden = true;
    sheetAiOmitRaw.checked = false;
    sheetPhotoSize.value = "medium";
    sheetScanner.checked = false;
    sheetIncludeMeasures.checked = true;
    setSheetMode("vector");
    updateSensitivityUi(50);
    sheetVectorStatus.textContent = "";
    sheetVectorNav.hidden = true;
    sheetVectorPanel.hidden = true;
    VSMeasureVector.renderPreview(sheetVectorPreview, null);
    sheetAiReady.hidden = true;
    sheetOptions.hidden =
      sheetRecovery.hidden =
      sheetResult.hidden =
      sheetAiReview.hidden =
        true;
    sheetMessage("");
  }

  sheetDialog.addEventListener("click", (event) => event.stopPropagation());
  sheetDialog.addEventListener("close", (event) => {
    event.stopPropagation();
    if (sheetDialog.open) return;
    const session = sheetSession;
    clearSheet();
    if (
      session?.opener.isConnected &&
      dialog.open &&
      current === session.job.id
    )
      session.opener.focus({ preventScroll: true });
  });

  function selectPhotos(session) {
    const mode = getSheetMode();
    if (mode === "empty" || mode === "saved") return [];
    const choices = session.photos || [];
    if (choices.length <= 1) return choices;
    return Array.from(
      sheetPhotoList.querySelectorAll("input:checked"),
      (choice) => choices[Number(choice.value)],
    );
  }

  function syncSheetSelection(session) {
    const mode = getSheetMode();
    const hasPhotos = Boolean(session.photos?.length);
    const selectedCount = selectPhotos(session).length;
    const needsPhoto = mode === "vector" || mode === "photo";
    const empty = needsPhoto && hasPhotos && !selectedCount;
    sheetPhotosGroup.hidden = !hasPhotos || !needsPhoto;
    sheetPhotosGroup.disabled = !needsPhoto;
    sheetVectorPanel.hidden = !hasPhotos || mode !== "vector";
    sheetPrintSettings.hidden = mode === "empty" || mode === "saved";
    sheetSizeWrap.hidden = !needsPhoto;
    sheetScannerWrap.hidden = mode !== "photo";
    sheetMeasuresWrap.hidden = !(
      hasPhotos &&
      session.savedCount > 0 &&
      needsPhoto
    );
    sheetSelectionMessage.textContent = empty
      ? "Selecciona al menos una foto o cambia a Cuadrícula vacía."
      : "";
    sheetSelectionMessage.hidden = !empty;
    sheetGenerate.disabled =
      empty ||
      session.busy ||
      (mode === "vector" && session.vectorEmpty === true);
    sheetReadAi.hidden = !hasPhotos;
    sheetReadAi.disabled = !selectedCount || session.busy;
    sheetAiReady.hidden =
      mode === "empty" || !String(session.cleanNotes || "").trim();
  }

  async function ensurePhotoInkField(session, photo, signal) {
    if (session.inkFields.has(photo.id)) return session.inkFields.get(photo.id);
    const blob = await VSFiles.measurePhotoBlob(photo, signal);
    const { rgba, width, height } = await VSFiles.decodeMeasurePhotoPixels(
      blob,
      { maxSide: 1100, signal },
    );
    const field = VSMeasureVector.buildInkField(rgba, width, height);
    session.inkFields.set(photo.id, field);
    return field;
  }

  async function computePhotoVector(session, photo, sensitivity, signal) {
    const s = Math.max(0, Math.min(100, Math.round(Number(sensitivity) || 50)));
    const key = photo.id + ":" + s;
    if (session.vectors.has(key)) return session.vectors.get(key);
    const field = await ensurePhotoInkField(session, photo, signal);
    const drawing = VSMeasureVector.vectorizeField(field, {
      sensitivity: s,
      signal,
    });
    session.vectors.set(key, drawing);
    return drawing;
  }

  function scheduleVectorPreview(session, immediate = false) {
    clearTimeout(session.vectorTimer);
    session.vectorController?.abort();
    session.vectorController = null;
    if (!activeSheet(session) || getSheetMode() !== "vector") return;
    const selected = selectPhotos(session);
    if (!selected.length) {
      session.vectorEmpty = false;
      sheetVectorNav.hidden = true;
      sheetVectorStatus.textContent = "";
      VSMeasureVector.renderPreview(sheetVectorPreview, null);
      syncSheetSelection(session);
      return;
    }
    session.vectorIndex = Math.max(
      0,
      Math.min(session.vectorIndex || 0, selected.length - 1),
    );
    sheetVectorNav.hidden = selected.length <= 1;
    sheetVectorIndex.textContent = `${session.vectorIndex + 1} / ${selected.length}`;
    const photo = selected[session.vectorIndex];
    session.vectorEmpty = false;
    sheetVectorStatus.textContent = "Vectorizando trazo…";
    const controller = new AbortController();
    session.vectorController = controller;
    session.vectorTimer = setTimeout(
      async () => {
        try {
          const drawing = await computePhotoVector(
            session,
            photo,
            sheetVectorSensitivity.value,
            controller.signal,
          );
          if (
            controller.signal.aborted ||
            !activeSheet(session) ||
            getSheetMode() !== "vector"
          )
            return;
          VSMeasureVector.renderPreview(sheetVectorPreview, drawing);
          if (!drawing.paths.length) {
            session.vectorEmpty = true;
            sheetVectorStatus.textContent =
              "No se detectaron trazos con esta sensibilidad. Sube la sensibilidad (p. ej. Lápiz flojo) o cambia a Foto adjunta.";
          } else {
            session.vectorEmpty = false;
            sheetVectorStatus.textContent = `${drawing.paths.length} contornos detectados (${drawing.vertexCount} vértices).`;
          }
          syncSheetSelection(session);
        } catch {
          if (controller.signal.aborted || !activeSheet(session)) return;
          session.vectorEmpty = false;
          VSMeasureVector.renderPreview(sheetVectorPreview, null);
          sheetVectorStatus.textContent = "No se pudo previsualizar esta foto.";
          syncSheetSelection(session);
        }
      },
      immediate ? 0 : 50,
    );
  }

  function showThumbnails(session) {
    stopThumbnails(session);
    const previews = Array.from(
      sheetPhotoList.querySelectorAll("[data-sheet-thumb]:not([src])"),
    );
    if (!previews.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    const waiting = new Set();
    let loading = false;
    async function next() {
      if (loading) return;
      loading = true;
      try {
        for (const tile of waiting) {
          waiting.delete(tile);
          const element = tile.querySelector("img");
          if (!activeSheet(session) || signal.aborted) return;
          observer.unobserve(tile);
          const placeholder = element.nextElementSibling;
          try {
            const photo = session.photos[Number(element.dataset.sheetThumb)];
            const blob = await VSFiles.measurePhotoBlob(photo, signal);
            const { dataUrl } = await VSFiles.prepareMeasurePhoto(blob, {
              thumbnail: true,
              signal,
            });
            if (!activeSheet(session) || signal.aborted) return;
            element.src = dataUrl;
            element.hidden = false;
            placeholder.hidden = true;
          } catch {
            if (!activeSheet(session) || signal.aborted) return;
            placeholder.textContent = "Sin miniatura";
          }
        }
      } finally {
        loading = false;
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) waiting.add(entry.target);
          else waiting.delete(entry.target);
        }
        void next();
      },
      { root: sheetPhotoList },
    );
    session.thumbnails = { controller, observer };
    // Observe the placeholder tile, whose size is known before the image is loaded.
    for (const image of previews) observer.observe(image.parentElement);
  }

  function renderSheetOptions(session, focus = false) {
    sheetRecovery.hidden = sheetResult.hidden = sheetAiReview.hidden = true;
    sheetResult.replaceChildren();
    sheetMessage("");
    sheetOptions.hidden = false;
    syncSheetSelection(session);
    showThumbnails(session);
    if (getSheetMode() === "vector") scheduleVectorPreview(session, true);
    if (focus) {
      const target = sheetModeInputs.find((i) => !i.closest("[hidden]"));
      target?.focus();
    }
  }

  function aiStatusMessage(message = "") {
    sheetAiStatus.textContent = message;
    sheetAiStatus.hidden = !message;
  }

  const AI_GLASS_TYPES = [
    "Laminado",
    "Templado",
    "Cámara",
    "Monolítico",
    "Otro",
  ];

  function createAiPieceRow(piece = {}) {
    const row = document.createElement("div");
    row.className = "exp-ai-piece-row";
    const typeOptions = AI_GLASS_TYPES.map(
      (t) =>
        `<option value="${esc(t)}" ${(piece.tipo || "Otro") === t ? "selected" : ""}>${esc(t)}</option>`,
    ).join("");
    row.innerHTML = `<label class="exp-ai-piece-check"><input type="checkbox" data-ai-piece-include checked aria-label="Incluir pieza" /></label>
      <label>Ancho (cm)<input type="text" inputmode="decimal" data-ai-w value="${esc(piece.anchoCm ?? "")}" /></label>
      <label>Alto (cm)<input type="text" inputmode="decimal" data-ai-h value="${esc(piece.altoCm ?? "")}" /></label>
      <label>Ud.<input type="number" min="1" max="10000" step="1" data-ai-qty value="${esc(piece.cantidad ?? 1)}" /></label>
      <label>Tipo<select data-ai-type>${typeOptions}</select></label>
      <label>Espesor (mm)<input type="number" min="0" step="0.1" data-ai-thick value="${esc(piece.espesor ?? "")}" /></label>
      <label class="exp-ai-obs-label">Observaciones<input type="text" maxlength="500" data-ai-obs value="${esc(piece.observaciones ?? "")}" /></label>`;
    return row;
  }

  function renderAiReview(session, draft, focus = true) {
    session.aiDraft = draft;
    sheetOptions.hidden = sheetRecovery.hidden = sheetResult.hidden = true;
    sheetMessage("");
    aiStatusMessage("");
    sheetAiWarnings.replaceChildren();
    const warnings = (draft.warnings || []).filter(Boolean);
    for (const warning of warnings) {
      const li = document.createElement("li");
      li.textContent = warning;
      sheetAiWarnings.append(li);
    }
    sheetAiWarnings.hidden = !warnings.length;
    sheetAiTranscript.value = String(draft.transcript || "").slice(0, 2000);
    sheetAiPieces.replaceChildren();
    for (const piece of draft.pieces || []) {
      sheetAiPieces.append(createAiPieceRow(piece));
    }
    sheetAiReview.hidden = false;
    if (focus) sheetAiTranscript.focus();
  }

  async function postMeasureAi(body, signal) {
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 30000);
    try {
      return await VSAuth.json("/ai/leer-medidas", "POST", body, {
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        const err = Error(
          "La lectura con IA ha superado el tiempo de espera. Reinténtalo o usa el Modo escáner.",
        );
        err.status = 504;
        throw err;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async function readSheetWithAi(session, focus = true) {
    if (!activeSheet(session) || session.busy) return;
    const selected = selectPhotos(session);
    if (!selected.length) return;
    session.busy = true;
    stopThumbnails(session);
    sheetOptions.hidden =
      sheetRecovery.hidden =
      sheetResult.hidden =
      sheetAiReview.hidden =
        true;
    sheetMessage(`Leyendo notas con IA (1 de ${selected.length})…`, focus);
    try {
      const { signal } = session.controller;
      const transcripts = [];
      const warnings = [];
      const pieces = [];
      for (const [index, photo] of selected.entries()) {
        sheetMessage(
          `Leyendo notas con IA (${index + 1} de ${selected.length})…`,
        );
        const blob = await VSFiles.measurePhotoBlob(photo, signal);
        const prepared = await VSFiles.prepareMeasurePhoto(blob, {
          maxSide: 1280,
          signal,
        });
        const result = await postMeasureAi(
          { image: prepared.dataUrl, note: photo.nota || "" },
          signal,
        );
        if (!activeSheet(session)) return;
        try {
          const key =
            "vidres-ai-success-" + new Date().toISOString().slice(0, 7);
          localStorage.setItem(
            key,
            String(Number(localStorage.getItem(key) || 0) + 1),
          );
          window.dispatchEvent(new Event("vidres-ai-usage"));
        } catch {}
        if (result?.transcripcion) transcripts.push(result.transcripcion);
        if (Array.isArray(result?.avisos)) warnings.push(...result.avisos);
        if (Array.isArray(result?.piezas)) pieces.push(...result.piezas);
      }
      renderAiReview(
        session,
        {
          transcript: transcripts.join("\n\n").slice(0, 2000),
          warnings,
          pieces,
        },
        focus,
      );
    } catch (error) {
      if (!activeSheet(session)) return;
      sheetOptions.hidden = false;
      showThumbnails(session);
      const status = error?.status;
      const message =
        status === 404
          ? "La lectura con IA todavía no está activa en el servidor. Espera un minuto tras la actualización o usa el Modo escáner."
          : status === 503
            ? "La lectura con IA no está configurada en el servidor. Puedes usar el Modo escáner o anotar las piezas manualmente."
            : status === 429
              ? "Se ha alcanzado el límite temporal de consultas de IA. Espera un momento o usa el Modo escáner."
              : error?.message ||
                "No se pudo leer la nota con IA. Puedes usar el Modo escáner.";
      sheetMessage(message, focus);
    } finally {
      session.busy = false;
      if (activeSheet(session) && !sheetOptions.hidden)
        syncSheetSelection(session);
    }
  }

  async function loadSheetPhotos(session, focus = false, config = {}) {
    session.busy = true;
    sheetRecovery.hidden = sheetResult.hidden = sheetAiReview.hidden = true;
    sheetResult.replaceChildren();
    sheetMessage("Buscando fotos de medidas…", focus);
    try {
      const photos = await VSFiles.measurePhotoMetadata(
        session.job.id,
        session.controller.signal,
      );
      if (!activeSheet(session)) return;
      session.photos = photos.sort(
        (a, b) =>
          String(a.fecha || "").localeCompare(String(b.fecha || "")) ||
          a.id.localeCompare(b.id),
      );
      session.savedCount = VSStorage.measurements
        .get()
        .filter((m) => m.trabajo === session.job.id).length;
      session.busy = false;
      if (!photos.length && !session.savedCount) {
        void generateSheet(session, false, focus);
        return;
      }
      if (!photos.length) {
        sheetModeCards.vector.hidden = true;
        sheetModeCards.photo.hidden = true;
        sheetModeCards.saved.hidden = false;
        sheetModeCards.empty.hidden = false;
        sheetSavedTitle.textContent = `Medidas y croquis guardados (${session.savedCount})`;
        setSheetMode("saved");
        renderSheetOptions(session, focus);
        return;
      }
      sheetModeCards.vector.hidden = false;
      sheetModeCards.photo.hidden = false;
      sheetModeCards.saved.hidden = true;
      sheetModeCards.empty.hidden = false;
      sheetIncludeMeasures.checked = true;
      if (session.savedCount > 0) {
        sheetMeasuresLabel.textContent = `Incluir también piezas y croquis guardados (${session.savedCount})`;
      }
      const multiple = photos.length > 1;
      const hasTarget =
        config.preselectPhotoId &&
        photos.some((p) => p.id === config.preselectPhotoId);
      sheetPhotoList.innerHTML = photos
        .map((photo, index) => {
          const name = esc(photo.nombre || `Foto de medidas ${index + 1}`);
          const checked = !hasTarget || photo.id === config.preselectPhotoId;
          const info = `<span class="exp-sheet-photo-description">
          <strong>${name}</strong>
          ${photo.nota ? `<span class="muted">${esc(photo.nota)}</span>` : ""}
        </span>`;
          const thumb = `<span class="exp-sheet-thumb">
          <img data-sheet-thumb="${index}" alt="" hidden />
          <span aria-hidden="true">${VSUtils.icon("camara")}</span>
        </span>`;
          return multiple
            ? `<label class="exp-sheet-photo"><input type="checkbox" value="${index}" aria-label="Incluir ${name}" ${checked ? "checked" : ""} />${thumb}${info}</label>`
            : `<div class="exp-sheet-photo">${thumb}${info}</div>`;
        })
        .join("");
      if (config.autoReadAi) {
        setSheetMode("photo");
        syncSheetSelection(session);
        void readSheetWithAi(session, focus);
        return;
      }
      setSheetMode("vector");
      renderSheetOptions(session, focus);
    } catch {
      if (!activeSheet(session)) return;
      session.busy = false;
      sheetRecovery.hidden = sheetOmit.hidden = false;
      sheetMessage("No se pudo consultar la lista de fotos de medidas.", focus);
    }
  }

  async function generateSheet(session, include = true, focus = true) {
    if (!activeSheet(session) || session.busy) return;
    const mode = include ? getSheetMode() : "saved";
    const selected = include ? selectPhotos(session) : [];
    const needsPhoto = mode === "vector" || mode === "photo";
    if (session.photos?.length && needsPhoto && !selected.length) return;
    session.busy = true;
    stopThumbnails(session);
    clearTimeout(session.vectorTimer);
    session.vectorController?.abort();
    sheetOptions.hidden = sheetRecovery.hidden = sheetAiReview.hidden = true;
    sheetResult.replaceChildren();
    sheetResult.hidden = true;
    sheetMessage("Preparando la hoja de visita…", focus);
    let readingPhoto = null;
    try {
      const { signal } = session.controller;
      const scanner = mode === "photo" && sheetScanner.checked;
      const photoSize = sheetPhotoSize.value || "medium";
      const measurePhotos = [];
      const vectorDrawings = [];
      if (mode === "vector") {
        for (const [index, photo] of selected.entries()) {
          readingPhoto = photo.nombre || `Foto de medidas ${index + 1}`;
          sheetMessage(
            `Vectorizando dibujo ${index + 1} de ${selected.length}…`,
          );
          const drawing = await computePhotoVector(
            session,
            photo,
            sheetVectorSensitivity.value,
            signal,
          );
          if (!activeSheet(session)) return;
          if (!drawing.paths.length) {
            throw Error(
              `No se detectaron trazos en «${readingPhoto}». Sube la sensibilidad o cambia a Foto adjunta.`,
            );
          }
          vectorDrawings.push(drawing);
        }
      } else if (mode === "photo") {
        for (const [index, photo] of selected.entries()) {
          readingPhoto = photo.nombre || `Foto de medidas ${index + 1}`;
          sheetMessage(
            scanner
              ? `Limpiando fondo (modo escáner) ${index + 1} de ${selected.length}…`
              : `Preparando foto ${index + 1} de ${selected.length}…`,
          );
          const blob = await VSFiles.measurePhotoBlob(photo, signal);
          measurePhotos.push(
            await VSFiles.prepareMeasurePhoto(blob, { signal, scanner }),
          );
          if (!activeSheet(session)) return;
        }
      }
      readingPhoto = null;
      const { job } = session;
      const client = VSStorage.read("vidres-clientes-v1", []).find(
        (c) =>
          String(c.nombre || "")
            .trim()
            .toLocaleLowerCase("es") ===
          String(job.cliente || "")
            .trim()
            .toLocaleLowerCase("es"),
      );
      const company =
        VSStorage.read(VSStorage.keys.configuracion, {}).company || {};
      const allMeasurements = VSStorage.measurements
        .get()
        .filter((m) => m.trabajo === job.id);
      const includeSaved =
        mode === "saved" ||
        (needsPhoto && (!session.savedCount || sheetIncludeMeasures.checked));
      const blob = VSJobSheetPDF.build(
        job,
        client,
        company,
        includeSaved ? allMeasurements : [],
        {
          gridMode: mode === "empty" ? "empty" : "content",
          measurePhotos,
          vectorDrawings,
          photoSize,
          cleanNotes: mode === "empty" ? "" : session.cleanNotes || "",
        },
      ).output("blob");
      const filename =
        "visita-" + String(job.id).replace(/[^a-z0-9_-]/gi, "-") + ".pdf";
      const file = new File([blob], filename, { type: "application/pdf" });
      VSShowPDFActions(
        sheetResult,
        file,
        "Tu hoja de visita está lista para compartir como archivo adjunto.",
      );
      if (
        session.photos?.length ||
        session.photos === null ||
        session.savedCount > 0
      ) {
        const back = document.createElement("button");
        back.type = "button";
        back.textContent = "Volver a opciones";
        back.onclick = () =>
          session.photos
            ? renderSheetOptions(session, true)
            : void loadSheetPhotos(session, true);
        sheetResult.append(back);
      }
      sheetResult.hidden = false;
      sheetMessage("");
      if (focus) sheetResult.querySelector("button")?.focus();
    } catch (error) {
      if (!activeSheet(session)) return;
      sheetOptions.hidden = !(session.photos?.length || session.savedCount > 0);
      sheetRecovery.hidden = false;
      sheetOmit.hidden = !selected.length;
      sheetMessage(
        readingPhoto
          ? error?.message?.startsWith("No se detectaron trazos")
            ? error.message
            : `No se pudo preparar «${readingPhoto}». Puedes reintentar, excluirla o generar sin fotos.`
          : "No se pudo generar la hoja de visita.",
        focus,
      );
      if (!sheetOptions.hidden) showThumbnails(session);
    } finally {
      session.busy = false;
      if (activeSheet(session) && !sheetOptions.hidden)
        syncSheetSelection(session);
    }
  }

  sheetOptions.addEventListener("change", (event) => {
    if (!sheetSession) return;
    syncSheetSelection(sheetSession);
    if (
      event.target.matches("[data-sheet-mode]") ||
      event.target.closest(".exp-sheet-photo-list")
    ) {
      if (getSheetMode() === "vector")
        scheduleVectorPreview(sheetSession, true);
    }
  });
  sheetVectorSensitivity.addEventListener("input", () => {
    updateSensitivityUi(sheetVectorSensitivity.value);
    if (sheetSession && getSheetMode() === "vector")
      scheduleVectorPreview(sheetSession, false);
  });
  for (const btn of sheetVectorPresets) {
    btn.addEventListener("click", () => {
      updateSensitivityUi(btn.dataset.vectorPreset);
      if (sheetSession && getSheetMode() === "vector")
        scheduleVectorPreview(sheetSession, true);
    });
  }
  sheetVectorPrev.addEventListener("click", () => {
    if (!sheetSession) return;
    const selected = selectPhotos(sheetSession);
    if (selected.length <= 1) return;
    sheetSession.vectorIndex =
      ((sheetSession.vectorIndex || 0) - 1 + selected.length) % selected.length;
    scheduleVectorPreview(sheetSession, true);
  });
  sheetVectorNext.addEventListener("click", () => {
    if (!sheetSession) return;
    const selected = selectPhotos(sheetSession);
    if (selected.length <= 1) return;
    sheetSession.vectorIndex =
      ((sheetSession.vectorIndex || 0) + 1) % selected.length;
    scheduleVectorPreview(sheetSession, true);
  });
  sheetOptions.addEventListener("submit", (event) => {
    event.preventDefault();
    if (sheetSession) void generateSheet(sheetSession, true);
  });
  sheetRetry.addEventListener("click", () => {
    if (!sheetSession || sheetSession.busy) return;
    if (sheetSession.photos === null) void loadSheetPhotos(sheetSession, true);
    else if (!sheetGenerate.disabled || !sheetSession.photos.length)
      void generateSheet(sheetSession, true);
    else sheetModeInputs.find((i) => !i.closest("[hidden]"))?.focus();
  });
  sheetOmit.addEventListener("click", () => {
    if (sheetSession) void generateSheet(sheetSession, false);
  });
  sheetReadAi.addEventListener("click", () => {
    if (sheetSession) void readSheetWithAi(sheetSession, true);
  });
  sheetAiEdit.addEventListener("click", () => {
    if (sheetSession?.aiDraft)
      renderAiReview(sheetSession, sheetSession.aiDraft, true);
  });
  sheetAiClear.addEventListener("click", () => {
    if (!sheetSession) return;
    sheetSession.cleanNotes = "";
    syncSheetSelection(sheetSession);
  });
  sheetAiAddPiece.addEventListener("click", () => {
    sheetAiPieces.append(createAiPieceRow());
  });
  sheetAiCancel.addEventListener("click", () => {
    if (sheetSession) renderSheetOptions(sheetSession, true);
  });
  sheetAiApply.addEventListener("click", () => {
    if (!sheetSession || sheetSession.busy) return;
    let notes = sheetAiTranscript.value.trim();
    if (!notes) {
      const summary = Array.from(
        sheetAiPieces.querySelectorAll(".exp-ai-piece-row"),
      )
        .filter((row) => row.querySelector("[data-ai-piece-include]")?.checked)
        .map((row) => {
          const w = row.querySelector("[data-ai-w]").value.trim();
          const h = row.querySelector("[data-ai-h]").value.trim();
          const q = row.querySelector("[data-ai-qty]").value.trim() || "1";
          const t = row.querySelector("[data-ai-type]").value;
          const th = row.querySelector("[data-ai-thick]").value.trim();
          const obs = row.querySelector("[data-ai-obs]").value.trim();
          return [
            q + "x",
            w && h ? `${w} x ${h} cm` : "",
            t,
            th ? `${th} mm` : "",
            obs,
          ]
            .filter(Boolean)
            .join(" · ");
        })
        .filter(Boolean);
      notes = summary.join("\n");
    }
    sheetSession.cleanNotes = notes;
    if (sheetSession.aiDraft) sheetSession.aiDraft.transcript = notes;
    if (sheetAiOmitRaw.checked) setSheetMode("saved");
    sheetAiReview.hidden = true;
    void generateSheet(sheetSession, !sheetAiOmitRaw.checked, true);
  });
  sheetAiSavePieces.addEventListener("click", async () => {
    if (!sheetSession || sheetSession.busy) return;
    const rows = Array.from(
      sheetAiPieces.querySelectorAll(".exp-ai-piece-row"),
    ).filter(
      (row) =>
        row.dataset.saved !== "1" &&
        row.querySelector("[data-ai-piece-include]")?.checked,
    );
    if (!rows.length) {
      aiStatusMessage("Marca al menos una pieza nueva para guardarla.");
      return;
    }
    const newPieces = [];
    for (const row of rows) {
      const rawW = row.querySelector("[data-ai-w]").value.trim();
      const rawH = row.querySelector("[data-ai-h]").value.trim();
      const rawQty = row.querySelector("[data-ai-qty]").value.trim();
      const tipo = row.querySelector("[data-ai-type]").value || "Otro";
      const rawThick = row.querySelector("[data-ai-thick]").value.trim();
      const observaciones = row.querySelector("[data-ai-obs]").value.trim();
      const parsePos = (raw) => {
        if (!raw) return null;
        const n = Number(raw.replace(",", "."));
        return Number.isFinite(n) && n > 0 && n <= 10000 ? n : NaN;
      };
      const ancho = parsePos(rawW);
      const alto = parsePos(rawH);
      if (Number.isNaN(ancho) || Number.isNaN(alto)) {
        aiStatusMessage(
          "Revisa el ancho y alto: deben ser números mayores a 0.",
        );
        return;
      }
      if ((ancho === null || alto === null) && !observaciones) {
        aiStatusMessage(
          "Cada pieza sin medidas completas necesita observaciones.",
        );
        return;
      }
      const cantidad = Number(rawQty);
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10000) {
        aiStatusMessage("La cantidad debe ser un entero entre 1 y 10000.");
        return;
      }
      let espesor = "";
      if (rawThick) {
        const th = Number(rawThick.replace(",", "."));
        if (!Number.isFinite(th) || th < 0 || th > 200) {
          aiStatusMessage("El espesor debe estar entre 0 y 200 mm.");
          return;
        }
        espesor = th;
      }
      newPieces.push({
        id: crypto.randomUUID(),
        trabajo: sheetSession.job.id,
        ancho: ancho ?? "",
        alto: alto ?? "",
        cantidad,
        tipo,
        espesor,
        observaciones,
        fecha: new Date().toISOString().slice(0, 10),
      });
    }
    sheetAiSavePieces.disabled = true;
    aiStatusMessage("Guardando piezas en Mediciones…");
    try {
      const currentList = VSStorage.measurements.get();
      await VSStorage.measurements.replace([...currentList, ...newPieces]);
      window.vidresReloadData?.();
      for (const row of rows) {
        row.dataset.saved = "1";
        row
          .querySelectorAll("input, select")
          .forEach((el) => (el.disabled = true));
      }
      aiStatusMessage(`${newPieces.length} pieza(s) guardadas en Mediciones.`);
    } catch (error) {
      aiStatusMessage(
        error?.message || "No se pudieron guardar las piezas en Mediciones.",
      );
    } finally {
      sheetAiSavePieces.disabled = false;
    }
  });

  function showSheet(opener, config = {}) {
    const job = getJob();
    if (!job) return;
    clearSheet();
    const session = {
      job,
      opener,
      photos: null,
      savedCount: 0,
      cleanNotes: "",
      aiDraft: null,
      inkFields: new Map(),
      vectors: new Map(),
      vectorIndex: 0,
      vectorTimer: null,
      vectorController: null,
      vectorEmpty: false,
      controller: new AbortController(),
    };
    sheetSession = session;
    sheetDialog.showModal();
    void loadSheetPhotos(session, false, config);
  }
  const photoUrls = new Set();
  let galleryPhotos = [];
  function clearPhotoUrls() {
    if (viewerSession?.owner === dialog) closeViewer(false);
    galleryPhotos = [];
    for (const url of photoUrls) URL.revokeObjectURL(url);
    photoUrls.clear();
  }
  function photoUrl(blob) {
    const url = URL.createObjectURL(blob);
    photoUrls.add(url);
    return url;
  }
  dialog.addEventListener("close", () => {
    revision++;
    window.VSOperations?.unmount();

    clearSheet();
    clearPhotoUrls();
  });
  let scale = 1;
  try {
    scale = Math.min(
      1.5,
      Math.max(0.9, Number(VSStorage.local.getItem("vidres-text-scale")) || 1),
    );
  } catch {}
  document.documentElement.style.setProperty("--vs-text-scale", String(scale));
  async function photos(jobId = current) {
    return (await VSFiles.all("photos")).filter((p) => p.trabajo === jobId);
  }
  async function savePhoto(record) {
    return VSFiles.put("photos", record);
  }
  async function removePhoto(id) {
    return VSFiles.remove("photos", id);
  }
  async function documentItems() {
    return (await VSFiles.all("documents")).filter(
      (d) => d.trabajo === current,
    );
  }
  async function storeDocument(record) {
    return VSFiles.put("documents", record);
  }
  async function deleteDocument(id) {
    return VSFiles.remove("documents", id);
  }
  async function openDocument(id) {
    const item = (await documentItems()).find((x) => x.id === id);
    if (!item) return;
    VSDownloadFile(
      new File([item.blob], item.nombre, { type: item.blob.type }),
    );
  }
  function compress(file) {
    return VSFiles.compressImage(file);
  }
  const getJob = () => window.vidresGetJobs?.().find((j) => j.id === current);

  function bindLetterSignature(pad) {
    const canvas = pad.querySelector("canvas");
    const context = canvas.getContext("2d");
    let pointer = null;
    let previous = null;
    let signed = false;
    context.strokeStyle = "#202020";
    context.lineWidth = 4;
    context.lineCap = "round";
    const clear = () => {
      pointer = null;
      previous = null;
      signed = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
    };
    const point = (event) => {
      const bounds = canvas.getBoundingClientRect();
      return [
        ((event.clientX - bounds.left) / bounds.width) * canvas.width,
        ((event.clientY - bounds.top) / bounds.height) * canvas.height,
      ];
    };
    canvas.addEventListener("pointerdown", (event) => {
      if (pointer !== null || event.button !== 0) return;
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      previous = point(event);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointer) return;
      const next = point(event);
      if (Math.hypot(next[0] - previous[0], next[1] - previous[1]) < 1) return;
      context.beginPath();
      context.moveTo(...previous);
      context.lineTo(...next);
      context.stroke();
      previous = next;
      signed = true;
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      canvas.addEventListener(type, (event) => {
        if (event.pointerId === pointer) pointer = null;
      });
    }
    pad.querySelector("button").addEventListener("click", clear);
    return {
      clear,
      hasInk: () => signed,
      image: () => (signed ? canvas.toDataURL("image/png") : null),
    };
  }

  async function createResponsibilityLetter() {
    const job = getJob();
    if (!job) return VSUI.notice("No se encontró el expediente.");
    const form = document.createElement("dialog");
    form.className = "responsibility-dialog";
    form.setAttribute("aria-labelledby", "responsibility-title");
    const field = (label, name, value = "") =>
      "<label>" +
      label +
      '<input name="' +
      name +
      '" maxlength="180" value="' +
      esc(value) +
      '"></label>';
    const signaturePad = (id, label) =>
      `<fieldset class="responsibility-signature" data-signature="${id}">
        <legend>${label}</legend>
        <canvas width="600" height="240" role="img" aria-label="${label}. Dibuja con el dedo o el ratón."></canvas>
        <button type="button">Borrar firma</button>
      </fieldset>`;
    form.innerHTML =
      '<form method="dialog"><h2 id="responsibility-title">Carta de responsabilidad</h2><p>Documento vinculado al expediente · Revisa las cláusulas antes de firmar.</p>' +
      field("Cliente", "cliente", job.cliente) +
      field(
        "Dirección de intervención",
        "direccion",
        [job.direccion, job.poblacion].filter(Boolean).join(", "),
      ) +
      field(
        "Trabajo (editable)",
        "trabajo",
        [VSUtils.jobReference(job), job.descripcion]
          .filter(Boolean)
          .join(" · "),
      ) +
      '<label>Responsabilidad por rotura<select name="rotura"><option value="evaluar">Evaluar según causa acreditada</option><option value="empresa">Vidres Sosa: daños imputables</option><option value="preexistentes">Considerar defectos preexistentes</option></select></label>' +
      '<label>Daños a elementos existentes<select name="danos"><option value="preexistentes">Riesgos preexistentes informados</option><option value="evaluar">Evaluar según causa acreditada</option><option value="empresa">Vidres Sosa: daños imputables</option></select></label>' +
      '<label>Observaciones<textarea name="observaciones" maxlength="1200" rows="3"></textarea></label>' +
      '<p class="responsibility-notice">Borrador sujeto a revisión jurídica. La firma no elimina responsabilidades legalmente exigibles.</p>' +
      "<h3>Firmas</h3><p>Puedes revisar el PDF antes de firmar con el dedo o el ratón. Si cambias los datos después de firmar, se borrarán las firmas.</p>" +
      field(
        "Nombre del empleado que firma",
        "empleado",
        window.VSAuth?.user?.nombre,
      ) +
      signaturePad("employee", "Firma del empleado de Vidres Sosa") +
      signaturePad("client", "Firma del cliente") +
      '<div class="exp-sheet-actions"><button type="button" data-save-letter class="primary">Guardar PDF en expediente</button><button type="button" data-preview-letter>Vista previa PDF</button><button value="cancel">Cancelar</button></div><p data-letter-status role="status"></p></form>';
    // Keep the editor inside the already modal expediente, so iOS Safari does not hide it behind the parent dialog.
    dialog.appendChild(form);
    form.addEventListener("click", (event) => event.stopPropagation());
    const cleanup = () => {
      form.remove();
      if (dialog.open)
        body
          .querySelector("[data-exp-new-letter]")
          ?.focus({ preventScroll: true });
    };
    form.addEventListener("close", cleanup, { once: true });
    const employeeSignature = bindLetterSignature(
      form.querySelector('[data-signature="employee"]'),
    );
    const clientSignature = bindLetterSignature(
      form.querySelector('[data-signature="client"]'),
    );
    const status = form.querySelector("[data-letter-status]");
    form.addEventListener("input", () => {
      if (!employeeSignature.hasInk() && !clientSignature.hasInk()) return;
      employeeSignature.clear();
      clientSignature.clear();
      status.textContent =
        "Se han borrado las firmas. Revisa los cambios y vuelve a firmar.";
    });
    form.showModal();
    async function generate(save) {
      const fields = new FormData(form.querySelector("form"));
      const cliente = String(fields.get("cliente") || "").trim();
      if (!cliente) return VSUI.notice("Introduce el cliente.");
      const doc = new jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
      const red = "#d9071b",
        green = "#00aa72",
        darkGreen = "#006044",
        ink = "#202020",
        rule = "#d9dfdc",
        left = 12,
        width = 186,
        right = left + width,
        bottom = 281,
        lineHeight = 3.8;
      const date = new Date().toLocaleDateString("es-ES");
      const work = String(fields.get("trabajo") || "").trim();
      const robot = /robot|grúa|grua|elevador/i.test(work);

      function bodyText() {
        doc.setFont("helvetica", "normal");
        doc.setTextColor(ink);
        doc.setFontSize(9.5);
      }
      const lineOptions = { lineHeightFactor: 1.13 };
      function section(label, y) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(darkGreen);
        doc.setFillColor(red);
        doc.rect(left, y, 1.4, 4, "F");
        doc.text(label, left + 4, y + 3.2);
      }
      function card(x, y, h, label, accent, background) {
        doc.setDrawColor(rule);
        doc.setFillColor(background);
        doc.setLineWidth(0.25);
        doc.roundedRect(x, y, 91, h, 2, 2, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(accent);
        doc.text(label, x + 4, y + 6);
      }

      const brand = window.VSBrandLogo;
      if (brand?.draw) brand.draw(doc, left, 8, 85);
      else {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(17);
        doc.setTextColor(red);
        doc.text("VIDRES", left, 19);
        doc.setTextColor(green);
        doc.text("SOSA", left + 27, 19);
      }
      bodyText();
      doc.text(
        ["Carrer de la Plata, 8", "43006 Tarragona", "www.vidressosa.com"],
        right,
        12,
        { ...lineOptions, align: "right" },
      );
      doc.setFillColor(darkGreen);
      doc.roundedRect(left, 27, width, 22, 2, 2, "F");
      doc.setFillColor(green);
      doc.rect(left + 3, 31, 1.4, 14, "F");
      doc.setTextColor("#ffffff");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19);
      doc.text("Carta de responsabilidad", left + 8, 37);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      doc.text("Aceptación de riesgos", left + 8, 44);

      // Draw the robot icon only for robot / crane interventions.
      if (robot) {
        doc.setDrawColor("#ffffff");
        doc.setLineWidth(0.75);
        doc.roundedRect(170, 41, 17, 4, 1, 1, "S");
        doc.line(174, 41, 179, 32);
        doc.line(179, 32, 189, 36);
        doc.line(189, 36, 189, 41);
        doc.rect(186, 41, 7, 5);
        doc.circle(189, 43.5, 1);
      }

      bodyText();
      const detailCards = [
        {
          x: left,
          title: "DATOS DEL CLIENTE",
          accent: red,
          tint: "#fff5f5",
          lines: [
            "Cliente: " + cliente,
            "Dirección: " + String(fields.get("direccion") || ""),
            "Teléfono: " + String(job.telefono || ""),
          ],
        },
        {
          x: right - 91,
          title: "DATOS DEL TRABAJO",
          accent: darkGreen,
          tint: "#f1f9f5",
          lines: [
            "Expediente: " + job.id,
            "Fecha: " + date,
            "Trabajo: " + work,
          ],
        },
      ].map((item) => ({
        ...item,
        lines: item.lines.flatMap((line) => doc.splitTextToSize(line, 83)),
      }));
      const detailsY = 54;
      const detailsHeight =
        12 +
        lineHeight * Math.max(...detailCards.map((item) => item.lines.length));
      for (const { x, title, accent, tint, lines } of detailCards) {
        card(x, detailsY, detailsHeight, title, accent, tint);
        bodyText();
        doc.text(lines, x + 4, detailsY + 12, lineOptions);
      }

      const rotura = {
        evaluar:
          "En caso de rotura, la responsabilidad se determinará atendiendo a las circunstancias, causas acreditadas y obligaciones legales y contractuales de las partes.",
        empresa:
          "Vidres Sosa responderá de las roturas que legalmente le sean imputables durante la intervención.",
        preexistentes:
          "Se valorarán los defectos preexistentes y las causas acreditadas, sin excluir las responsabilidades legalmente exigibles.",
      };
      const danos = {
        preexistentes:
          "El cliente declara haber sido informado de los riesgos previsibles sobre elementos existentes. Los daños se atribuirán según su causa acreditada. Esta cláusula no exime a Vidres Sosa de negligencias o incumplimientos imputables.",
        evaluar:
          "Los daños a elementos preexistentes se evaluarán según las causas acreditadas y la responsabilidad legal de cada parte.",
        empresa:
          "Vidres Sosa responderá por los daños a elementos existentes que le sean legalmente imputables.",
      };
      const clauses = [
        [
          "1. OBJETO",
          "Este documento establece las condiciones de ejecución, los riesgos previsibles y las responsabilidades correspondientes a los trabajos de " +
            (work || "la intervención indicada") +
            ".",
        ],
        [
          "2. ROTURA DE VIDRIOS",
          rotura[fields.get("rotura")] || rotura.evaluar,
        ],
        [
          "3. DAÑOS A ELEMENTOS PREEXISTENTES",
          danos[fields.get("danos")] || danos.preexistentes,
        ],
        [
          "4. SEGURIDAD",
          "Vidres Sosa podrá suspender o aplazar los trabajos cuando las condiciones de acceso, estabilidad, climatología o seguridad no permitan realizarlos con garantías suficientes.",
        ],
        [
          "5. CONFORMIDAD",
          "Las partes manifiestan haber leído las condiciones descritas, sin renunciar a derechos legalmente irrenunciables ni excluir responsabilidades exigibles.",
        ],
      ];
      let y = detailsY + detailsHeight + 6;
      section("CONDICIONES Y RESPONSABILIDADES", y);
      y += 7;
      for (const [label, content] of clauses) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        const labels = doc.splitTextToSize(label, 41);
        bodyText();
        const lines = doc.splitTextToSize(content, 136);
        const height = 4 + lineHeight * Math.max(labels.length, lines.length);
        doc.setDrawColor(rule);
        doc.setLineWidth(0.2);
        doc.line(left, y, right, y);
        doc.setTextColor(darkGreen);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(labels, left + 3, y + 5, lineOptions);
        bodyText();
        doc.text(lines, left + 47, y + 5, lineOptions);
        y += height;
      }
      doc.line(left, y, right, y);
      y += 5;

      const employee = String(fields.get("empleado") || "").trim();
      const signers = [
        {
          x: left,
          label: "POR VIDRES SOSA",
          name: employee || "______________________",
          accent: darkGreen,
          image: employeeSignature.image(),
        },
        {
          x: right - 91,
          label: "POR EL CLIENTE",
          name: cliente,
          accent: red,
          image: clientSignature.image(),
        },
      ].map((signer) => ({
        ...signer,
        nameLines: doc.splitTextToSize("Nombre: " + signer.name, 83),
      }));
      const signatureOffset =
        12 +
        lineHeight *
          Math.max(...signers.map((signer) => signer.nameLines.length));
      const signatureHeight = signatureOffset + 29;
      const observations = String(fields.get("observaciones") || "").trim();
      const observationLines = doc.splitTextToSize(
        observations || "Sin observaciones adicionales.",
        width - 8,
      );
      const observationHeight = (count) => 12 + count * lineHeight;
      const drawObservations = (lines, continued) => {
        section(
          continued ? "OBSERVACIONES (CONTINUACIÓN)" : "OBSERVACIONES",
          y,
        );
        const height = observationHeight(lines.length);
        doc.setFillColor("#f7f9f8");
        doc.roundedRect(left, y + 7, width, height - 7, 1.5, 1.5, "F");
        bodyText();
        doc.text(lines, left + 4, y + 12, lineOptions);
        y += height;
      };
      const addContinuation = () => {
        doc.addPage();
        section("CARTA DE RESPONSABILIDAD", 13);
        bodyText();
        doc.text("Expediente: " + job.id, right, 16.2, { align: "right" });
        y = 25;
      };
      // Keep the signature cards together with the end of the observations.
      let start = 0;
      while (
        y +
          observationHeight(observationLines.length - start) +
          5 +
          signatureHeight >
        bottom
      ) {
        const capacity = Math.floor(
          (bottom - y - observationHeight(0)) / lineHeight,
        );
        const count = Math.min(capacity, observationLines.length - start - 1);
        if (count > 0) {
          drawObservations(
            observationLines.slice(start, start + count),
            start > 0,
          );
          start += count;
        }
        addContinuation();
      }
      drawObservations(observationLines.slice(start), start > 0);
      y += 5;

      for (const { x, label, nameLines, accent, image } of signers) {
        card(x, y, signatureHeight, label, accent, "#ffffff");
        bodyText();
        doc.text(nameLines, x + 4, y + 12, lineOptions);
        doc.text("Firma:", x + 4, y + signatureOffset + 10);
        if (image) {
          doc.addImage(image, "PNG", x + 20, y + signatureOffset, 50, 20);
        }
        doc.setDrawColor(accent);
        doc.line(
          x + 20,
          y + signatureOffset + 20,
          x + 86,
          y + signatureOffset + 20,
        );
        doc.text(
          "Fecha: " + (image ? date : "____ / ____ / ______"),
          x + 4,
          y + signatureOffset + 25,
        );
      }

      const pages = doc.getNumberOfPages();
      for (let page = 1; page <= pages; page++) {
        doc.setPage(page);
        doc.setFillColor(green);
        doc.rect(left, 284, width - 16, 0.65, "F");
        doc.setFillColor(red);
        doc.rect(right - 16, 284, 16, 0.65, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(ink);
        doc.text("Vidres Sosa", left, 289);
        doc.text(page + " / " + pages, right, 289, { align: "right" });
      }
      const blob = doc.output("blob");
      const filename =
        "Carta-responsabilidad-" +
        String(job.id).replace(/[^a-zA-Z0-9_-]/g, "-") +
        "-" +
        new Date().toISOString().slice(0, 10) +
        ".pdf";
      const file = new File([blob], filename, { type: "application/pdf" });
      if (save) {
        status.textContent = "Guardando documento…";
        await storeDocument({
          id: crypto.randomUUID(),
          trabajo: job.id,
          nombre: filename,
          blob,
          fecha: new Date().toISOString(),
          tipo: "responsabilidad",
        });
        status.textContent = "PDF guardado en Documentos vinculados.";
        VSDownloadFile(file);
        tab = "documentos";
        form.close();
        await render();
      } else {
        VSDownloadFile(file);
      }
    }
    form.addEventListener("click", async (e) => {
      const button = e.target.closest("button");
      if (!button) return;
      const save = button.hasAttribute("data-save-letter");
      if (!save && !button.hasAttribute("data-preview-letter")) return;
      button.disabled = true;
      status.textContent = "";
      try {
        await generate(save);
      } catch (error) {
        status.textContent = "No se pudo generar o guardar: " + error.message;
      } finally {
        button.disabled = false;
      }
    });
  }

  const date = (v) => (v ? new Date(v).toLocaleString("es-ES") : "—");
  const quoteAmount = (value) => (Number.isFinite(value) ? money(value) : "—");
  function quoteSummary(jobId) {
    const quotes = window.vidresQuotesForJob(jobId);
    if (!quotes.length) return "";

    return `<section class="exp-section exp-summary-quotes">
      <h3>Presupuestos</h3>
      ${quotes
        .map(
          (q) => `<article data-exp-quote-summary>
            <h4>Presupuesto <span class="exp-quote-reference">${esc(q.id)}</span></h4>
            <ul>${[...q.descriptions, ...(q.workDescriptions || q.bluntDescriptions || [])].map((description) => `<li>${esc(description)}</li>`).join("")}</ul>
            <p class="exp-quote-totals">
              <span>Total sin IVA <strong>${quoteAmount(q.base)}</strong></span>
              <span>Total con IVA <strong>${quoteAmount(q.total)}</strong></span>
            </p>
            <p>${VSQuoteDocuments.profitBadge(q.profit)}</p>
          </article>`,
        )
        .join("")}
    </section>`;
  }

  function summaryLocation({ direccion, poblacion }) {
    const fields = [
      ["Dirección", direccion],
      ["Población", poblacion],
    ].filter(([, value]) => value);
    if (!fields.length) return "";
    const query = encodeURIComponent(
      fields.map(([, value]) => value).join(", "),
    );
    return `<div class="exp-location">
      <dl>${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>
      <a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query=${query}">Abrir en mapas <span aria-hidden="true">↗</span></a>
    </div>`;
  }

  async function render() {
    clearSheet();
    const renderId = ++revision,
      jobId = current;
    clearPhotoUrls();
    const active = () => renderId === revision && jobId === current;
    const j = getJob();
    if (!j) {
      dialog.close();
      return;
    }
    clientName.textContent = j.cliente;
    jobReference.textContent = j.id;
    const reference = VSUtils.jobReference(j);
    workReference.textContent = reference;
    workReference.hidden = !reference;
    window.VSOperations?.unmount();
    tabs.forEach((button) => {
      const selected = button.dataset.expTab === tab;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected) {
        body.setAttribute("aria-labelledby", button.id);
        dialog.querySelector("[data-exp-active]").textContent =
          button.querySelector(".exp-tab-label").textContent;
      }
    });
    const measures = (window.vidresGetMeasurements?.() || []).filter(
      (m) => m.trabajo === current,
    );
    const detail =
      '<div class="exp-details"><div><button type="button" class="exp-status-trigger" data-exp-status-open aria-expanded="false" aria-controls="exp-status-editor"><small>Estado ▾</small><strong class="pill exp-status-pill ' +
      VSHomeView.statusClass(j.estado, !!j.archivadoEn) +
      '">' +
      esc(j.archivadoEn ? "Archivado" : VSUtils.jobStatusLabel(j.estado)) +
      "</strong></button>" +
      '<div id="exp-status-editor" hidden><label for="exp-status">Nuevo estado</label><select id="exp-status">' +
      [...document.querySelectorAll('#form [name="estado"] option')]
        .map(
          (option) =>
            '<option value="' +
            esc(option.value) +
            '"' +
            (option.value === j.estado ? " selected" : "") +
            ">" +
            esc(option.textContent) +
            "</option>",
        )
        .join("") +
      '</select><button type="button" data-exp-status-save>Cambiar estado</button><p data-exp-status-message role="status" aria-live="polite"></p></div>' +
      "</div><div><small>Responsable</small><strong>" +
      esc(j.responsable || "Sin asignar") +
      "</strong></div><div><small>Fecha prevista</small><strong>" +
      esc(
        (j.fecha || "Sin fecha") +
          (j.hora ? " · " + j.hora : "") +
          (j.duracion ? " · " + j.duracion + " min" : ""),
      ) +
      "</strong></div><div><small>Tipo de cliente</small><strong>" +
      esc(j.tipoCliente || "Particular") +
      "</strong></div></div>";
    if (tab === "gestion") {
      body.replaceChildren();
      window.VSOperations.mount(body, j.id);
      return;
    }
    if (tab === "resumen") {
      body.innerHTML = `${VSMilestones.badges(j)}${detail}
        <div class="exp-two">
          <div class="exp-col-stack">
            <section class="exp-section">
              <h3>Descripción del trabajo</h3>
              <p>${esc(j.descripcion)}</p>
              ${reference ? `<p><strong>Referencia / Ubicación:</strong> ${esc(reference)}</p>` : ""}
              ${summaryLocation(j)}
            </section>
            ${quoteSummary(j.id)}
          </div>
          <div class="exp-col-stack">
            <section class="exp-section"><h3>Notas</h3><p>${esc(j.notas || "Sin notas")}</p></section>
            <section class="exp-section">
              <h3>Resumen de actividad</h3>
              <dl class="exp-activity">
                <div><dt>Piezas medidas</dt><dd>${measures.length}</dd></div>
                <div><dt>Movimientos registrados</dt><dd>${Array.isArray(j.historial) ? j.historial.length : 0}</dd></div>
              </dl>
            </section>
          </div>
        </div>
        <section id="exp-summary-photos" class="exp-section exp-summary-photos" hidden></section>`;
      if (j.estado === "Instalado pendiente de cobro" && !j.archivadoEn) {
        body.insertAdjacentHTML(
          "beforeend",
          '<section class="exp-section"><h3>Facturación</h3><label>' +
            '<input type="checkbox" data-exp-invoiced ' +
            (j.facturado ? "checked" : "") +
            '> Facturado</label><p role="status" data-exp-invoice-status></p></section>',
        );
      }
      if (j.estado === "Finalizado" || j.archivadoEn) {
        body.insertAdjacentHTML(
          "beforeend",
          '<section class="exp-section"><h3>Cierre administrativo</h3><p>Finalizado: ' +
            esc(
              j.finalizadoEn
                ? new Date(j.finalizadoEn).toLocaleString("es-ES")
                : "Sin fecha registrada",
            ) +
            "</p><p>Facturado: <strong>" +
            (j.facturado ? "Sí" : "Pendiente") +
            "</strong> · Cobrado: <strong>" +
            (j.cobrado ? "Sí" : "Pendiente") +
            "</strong></p><p>" +
            (j.archivadoEn ? "Expediente archivado" : "Pendiente de archivar") +
            "</p></section>",
        );
      }
      const client = VSStorage.read("vidres-clientes-v1", []).find(
        (c) =>
          String(c.nombre || "")
            .trim()
            .toLocaleLowerCase("es") ===
          String(j.cliente || "")
            .trim()
            .toLocaleLowerCase("es"),
      );
      const telefono = j.telefono || client?.telefono;
      if (telefono) {
        let tel = String(telefono).replace(/[^+0-9]/g, "");
        let wa = tel.replace(/^\+|^00/, "");
        if (/^\d{9}$/.test(wa)) wa = "34" + wa;
        body.insertAdjacentHTML(
          "beforeend",
          '<section class="exp-section"><h3>Contacto</h3><p>' +
            esc(telefono) +
            '</p><a href="tel:' +
            esc(tel) +
            '">Llamar</a> · <a target="_blank" rel="noopener noreferrer" href="https://wa.me/' +
            esc(wa) +
            '">WhatsApp</a></section>',
        );
      }
      try {
        const items = (await photos(jobId)).filter((p) => p.tipo !== "medidas");
        if (!active()) return;
        const host = body.querySelector("#exp-summary-photos");
        if (items.length && host) {
          galleryPhotos = items;
          host.hidden = false;
          host.innerHTML =
            '<div class="exp-section-head"><h3>Fotos del trabajo</h3><button type="button" data-exp-view-photos>Ver todas (' +
            items.length +
            ')</button></div><div class="exp-summary-gallery">' +
            items
              .slice(0, 3)
              .map(
                (p) =>
                  '<button type="button" data-exp-photo-open="' +
                  esc(p.id) +
                  '"><img src="' +
                  photoUrl(p.blob) +
                  '" alt="' +
                  esc(p.nombre) +
                  '"></button>',
              )
              .join("") +
            "</div>";
        }
      } catch {
        if (!active()) return;
        const host = body.querySelector("#exp-summary-photos");
        if (host) {
          host.hidden = false;
          host.textContent =
            "No se pudieron cargar las fotos. Inténtalo desde la sección Fotos.";
        }
      }
    }

    if (tab === "medidas") {
      const { measurementArea } = VSMeasurementsView;
      const sketchCount = measures.filter((m) =>
        window.vidresSketch.hasContent(m.croquis),
      ).length;
      const area = measures.reduce((sum, m) => sum + measurementArea(m), 0);
      const quoteGlass = window.VSCutSheet?.quoteGlassForJob?.(jobId);
      const quoteRows = quoteGlass?.rows || [];
      const quoteQty = quoteRows.reduce((n, r) => n + (Number(r.qty) || 1), 0);
      const quoteArea = quoteRows.reduce(
        (n, r) =>
          n +
          ((Number(r.widthMm) * Number(r.heightMm) * (Number(r.qty) || 1)) /
            1e6 || 0),
        0,
      );
      const key = (w, h) => Math.round(w) + "x" + Math.round(h);
      const tally = (items) =>
        items.reduce((map, [w, h, q]) => {
          map.set(key(w, h), (map.get(key(w, h)) || 0) + q);
          return map;
        }, new Map());
      const sitePieces = measures
        .filter((m) => Number(m.ancho) > 0 && Number(m.alto) > 0)
        .map((m) => [
          Number(m.ancho) * 10,
          Number(m.alto) * 10,
          Number(m.cantidad) || 1,
        ]);
      const siteTally = tally(sitePieces),
        quoteTally = tally(
          quoteRows.map((r) => [
            Number(r.widthMm),
            Number(r.heightMm),
            Number(r.qty) || 1,
          ]),
        );
      const sameMeasures =
        siteTally.size === quoteTally.size &&
        [...siteTally].every(([k, v]) => quoteTally.get(k) === v);
      const siteQty = sitePieces.reduce((n, p) => n + p[2], 0);
      const diffBanner =
        quoteGlass && measures.length
          ? sameMeasures
            ? `<p class="exp-measure-diff-banner is-match" role="status">Las medidas de obra coinciden con el presupuesto ${esc(quoteGlass.id)}.</p>`
            : `<p class="exp-measure-diff-banner" role="status">Las medidas de obra difieren del presupuesto ${esc(quoteGlass.id)} (${siteQty} uds. / ${area.toFixed(2)} m² en obra vs ${quoteQty} uds. / ${quoteArea.toFixed(2)} m² en presupuesto).</p>`
          : "";
      const budgetBlock = quoteGlass
        ? `<section class="exp-section exp-budget-measures"><h3>Presupuesto ${esc(quoteGlass.id)} · ${esc(quoteGlass.status)} · Orientativas</h3>
        <p class="exp-origin-pill is-orientative">Medidas del presupuesto, no de obra. Revísalas antes de cortar.</p>${diffBanner}
        <ul>${quoteRows
          .map(
            (r) =>
              "<li>" +
              esc(r.glass || "Vidrio") +
              " · " +
              VSUtils.formatMeters(Number(r.widthMm) / 10) +
              " × " +
              VSUtils.formatMeters(Number(r.heightMm) / 10) +
              " m · " +
              esc(r.qty || 1) +
              " ud." +
              (r.note ? " · " + esc(r.note) : "") +
              "</li>",
          )
          .join("")}</ul>
        <button type="button" data-exp-copy-quote-measures="${esc(quoteGlass.id)}">Copiar a medición para ajustar</button></section>`
        : "";
      body.innerHTML = `<section class="exp-section exp-measure-section">
        <h3>${measures.length ? "Mediciones en obra (Definitivas)" : "Mediciones del expediente"}</h3>
        <dl class="exp-measure-stats">
          <div><dt>Piezas</dt><dd>${measures.length}</dd></div>
          <div><dt>m² reales</dt><dd>${area.toFixed(4)}</dd></div>
          <div><dt>Croquis</dt><dd>${sketchCount}</dd></div>
          <div><dt>Fotos en papel</dt><dd><span data-exp-paper-count role="status">Cargando…</span></dd></div>
        </dl>
        <div class="exp-measure-actions">
          <button type="button" class="primary" data-exp-add-measure>${VSUtils.icon("anadir")}<span>Añadir pieza</span></button>
          <button type="button" data-exp-draw-measure>${VSUtils.icon("lapiz")}<span>Dibujar croquis</span></button>
          <button type="button" data-exp-photo-picker="exp-measure-camera">${VSUtils.icon("camara")}<span>Foto en papel</span></button>
          <input id="exp-measure-camera" type="file" accept="image/*" capture="environment" data-exp-measure-photo hidden>
          <button type="button" class="exp-measure-gallery-button" data-exp-photo-picker="exp-measure-gallery">${VSUtils.icon("galeria")}<span>Galería</span></button>
          <input id="exp-measure-gallery" type="file" accept="image/*" multiple data-exp-measure-photo hidden>
          <button type="button" data-exp-cut-measures>${VSUtils.icon("corte")}<span>Hoja de corte</span></button><button type="button" data-exp-quote-measures ${measures.length ? "" : "disabled"}>${VSUtils.icon("presupuesto")}<span>Crear presupuesto desde medidas</span></button>
        </div>
        ${
          measures.length
            ? `<div class="exp-measure-grid">${measures
                .map((m, index) => {
                  const label = "pieza " + (index + 1);
                  const thumbnail = window.vidresSketch.hasContent(m.croquis)
                    ? window.vidresSketch.preview(m.croquis)
                    : "";
                  const dimension = (cm) =>
                    Number(cm) > 0 ? VSUtils.formatMeters(cm) : "—";
                  return `<article>
            ${thumbnail ? `<button type="button" class="exp-measure-thumbnail" data-exp-open-sketch="${esc(m.id)}" aria-label="Abrir miniatura del croquis de la ${label}"><img src="${esc(thumbnail)}" alt=""></button>` : ""}
            <div class="exp-measure-info">
              <strong>${esc(m.tipo || "Pieza")}${m.espesor ? " · " + esc(m.espesor) + " mm" : ""}</strong>
              <p>${dimension(m.ancho)} × ${dimension(m.alto)} m · ${esc(m.cantidad ?? "—")} ud.</p>
              <p>${measurementArea(m).toFixed(4)} m² reales</p>
            </div>
            <div class="exp-measure-card-actions">
              <button type="button" data-exp-open-sketch="${esc(m.id)}" aria-label="Abrir bloc de la ${label}" title="Abrir bloc">${VSUtils.icon("notas")}</button>
              <button type="button" data-exp-measure="${esc(m.id)}" aria-label="Editar la ${label}" title="Editar">${VSUtils.icon("lapiz")}</button>
            </div>
          </article>`;
                })
                .join("")}</div>`
            : '<p class="muted">Todavía no hay piezas medidas.</p>'
        }
      </section>${budgetBlock}
      <section class="exp-section exp-measure-section">
        <h3>Medidas en papel</h3>
        <div id="exp-paper-photos" class="measure-paper-grid"><p class="vs-loading" role="status">Cargando fotos…</p></div>
      </section>`;
      const paperCount = body.querySelector("[data-exp-paper-count]");
      try {
        const paper = (await photos(jobId)).filter(
          (photo) => photo.tipo === "medidas",
        );
        if (!active()) return;
        const host = body.querySelector("#exp-paper-photos");
        galleryPhotos = paper;
        paperCount.textContent = String(paper.length);
        if (host)
          host.innerHTML = paper.length
            ? paper
                .map(
                  (photo) =>
                    '<figure><button type="button" class="paper-photo-open" data-exp-paper-open="' +
                    esc(photo.id) +
                    '"><img src="' +
                    photoUrl(photo.blob) +
                    '" alt="' +
                    esc(photo.nombre) +
                    '"></button><label>Nota<input maxlength="180" data-exp-photo-note="' +
                    esc(photo.id) +
                    '" value="' +
                    esc(photo.nota || "") +
                    '"></label><div class="exp-paper-actions"><button type="button" data-exp-paper-ai="' +
                    esc(photo.id) +
                    '">Leer con IA</button><button type="button" data-exp-delete-photo="' +
                    esc(photo.id) +
                    '">Eliminar</button></div></figure>',
                )
                .join("")
            : '<p class="muted">No hay fotos de medidas en papel.</p>';
      } catch {
        if (!active()) return;
        const host = body.querySelector("#exp-paper-photos");
        paperCount.textContent = "No disponible";
        if (host) host.textContent = "No se pudieron cargar las fotos.";
      }
    }
    if (tab === "fotos") {
      body.innerHTML =
        '<div class="exp-section"><div class="exp-section-head"><h3>Fotografías del trabajo</h3><label class="exp-upload">+ Añadir fotos<input id="exp-files" type="file" accept="image/*" multiple hidden></label></div><p class="muted">Las imágenes se comprimen antes de guardarse. Se guardan en el servidor privado y se incluyen en la copia completa.</p><div id="exp-photos" class="exp-gallery"><p class="vs-loading" role="status">Cargando fotos…</p></div></div>';
      try {
        const items = (await photos(jobId)).filter((p) => p.tipo !== "medidas");
        if (!active()) return;
        const host = dialog.querySelector("#exp-photos");
        galleryPhotos = items;
        if (host)
          host.innerHTML = items.length
            ? items
                .map(
                  (p) =>
                    '<figure><button type="button" data-exp-photo-open="' +
                    esc(p.id) +
                    '"><img src="' +
                    photoUrl(p.blob) +
                    '" alt="' +
                    esc(p.nombre) +
                    '"></button><figcaption>' +
                    esc(p.nombre) +
                    '</figcaption><button data-exp-delete-photo="' +
                    esc(p.id) +
                    '">Eliminar</button></figure>',
                )
                .join("")
            : "<p>No hay fotos adjuntas.</p>";
      } catch {
        if (!active()) return;
        const host = dialog.querySelector("#exp-photos");
        if (host)
          host.textContent =
            "No se pudo acceder al almacenamiento de fotografías.";
      }
    }
    if (tab === "presupuestos") {
      const quotes = window.vidresQuotesForJob?.(current) || [];
      body.innerHTML =
        '<section class="exp-section"><div class="exp-section-head"><h3>Presupuestos vinculados</h3><button class="primary" data-exp-new-quote>+ Nuevo presupuesto</button></div><p class="muted">Los presupuestos se guardan en el servidor privado. Se abre el presupuestador existente, con sus tarifas y cálculos.</p>' +
        (quotes.length
          ? '<div class="exp-quote-list">' +
            quotes
              .map(
                (q) =>
                  '<article class="exp-quote-item"><div><strong>' +
                  esc(q.id) +
                  "</strong><p>" +
                  esc(q.date + " · " + (q.status || "Borrador")) +
                  " · " +
                  q.lines +
                  " concepto(s)</p><span>Base: " +
                  quoteAmount(q.base) +
                  " · IVA: " +
                  quoteAmount(q.iva) +
                  "</span></div><div><strong>" +
                  quoteAmount(q.total) +
                  "</strong><div>" +
                  VSQuoteDocuments.profitBadge(q.profit) +
                  '</div><button type="button" data-exp-quote="' +
                  esc(q.id) +
                  '">Abrir presupuesto</button><button type="button" data-exp-quote-whatsapp="' +
                  esc(q.id) +
                  '">Enviar por WhatsApp</button></div></article>',
              )
              .join("") +
            "</div>"
          : '<div class="empty-state">No hay presupuestos vinculados a este trabajo.</div>') +
        "</section>";
    }
    if (tab === "documentos") {
      body.innerHTML =
        '<section class="exp-section"><div class="exp-section-head"><h3>Documentos vinculados</h3><button type="button" data-exp-new-letter class="primary">+ Carta de responsabilidad</button><label class="exp-upload">+ Añadir documento<input id="exp-doc-files" type="file" accept=".pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,application/pdf" multiple hidden></label></div><p class="muted">Documentos privados compartidos entre dispositivos e incluidos en la copia completa. Máximo 8 MB por archivo.</p><div id="exp-doc-list"><p class="vs-loading" role="status">Cargando documentos…</p></div></section>';
      try {
        const items = await documentItems();
        if (!active() || tab !== "documentos") return;
        const host = dialog.querySelector("#exp-doc-list");
        if (host) {
          host.innerHTML = items.length
            ? '<div class="exp-doc-list">' +
              items
                .map(
                  (d) =>
                    '<article class="exp-doc-item"><div><strong>' +
                    esc(d.nombre) +
                    "</strong><p>" +
                    Math.ceil(d.blob.size / 1024) +
                    " KB · " +
                    esc(date(d.fecha)) +
                    '</p></div><div><button type="button" data-exp-doc-open="' +
                    esc(d.id) +
                    '">Descargar</button><button type="button" data-exp-doc-delete="' +
                    esc(d.id) +
                    '">Eliminar</button></div></article>',
                )
                .join("") +
              "</div>"
            : '<div class="empty-state">Aún no hay documentos adjuntos.</div>';
          host.querySelectorAll(".exp-doc-item").forEach((row, index) => {
            const item = items[index];
            if (
              item.blob.type !== "application/pdf" &&
              !/\.pdf$/i.test(item.nombre)
            )
              return;
            const file = new File([item.blob], item.nombre, {
              type: "application/pdf",
            });
            const actions = row.lastElementChild;
            const status = document.createElement("p");
            status.setAttribute("role", "status");
            actions.prepend(VSSharePDF(file, null, status));
            row.firstElementChild.append(status);
          });
        }
      } catch {
        if (!active()) return;
        const host = dialog.querySelector("#exp-doc-list");
        if (host)
          host.textContent =
            "No se pudo acceder al almacenamiento de documentos.";
      }
    }
    if (tab === "historial")
      body.innerHTML =
        '<section class="exp-section"><h3>Historial de estados</h3>' +
        (Array.isArray(j.historial) && j.historial.length
          ? '<ol class="exp-history">' +
            j.historial
              .slice()
              .reverse()
              .map(
                (h) =>
                  "<li><strong>" +
                  esc(VSUtils.jobStatusLabel(h.de || "Nuevo")) +
                  " → " +
                  esc(VSUtils.jobStatusLabel(h.a)) +
                  "</strong><span>" +
                  esc(date(h.fecha)) +
                  " · " +
                  esc(h.responsable || "Sin indicar") +
                  "</span></li>",
              )
              .join("") +
            "</ol>"
          : "<p>Este trabajo todavía no tiene cambios de estado registrados.</p>") +
        "</section>";
  }
  async function showTab(section) {
    if (dialog.open) tabOffsets.set(tab, body.scrollTop);
    tab = section;
    const offset = tabOffsets.get(tab) || 0;
    const pending = render();
    const version = revision;
    revealTab();
    body.scrollTop = offset;
    await pending;
    if (version === revision && body.scrollTop < offset)
      body.scrollTop = offset;
  }
  function open(id, section = "resumen") {
    if (current !== id) tabOffsets.clear();
    current = id;
    showTab(section);
    dialog.showModal();
    if (section !== "resumen")
      tabs
        .find((button) => button.dataset.expTab === section)
        ?.focus({ preventScroll: true });
    revealTab();
  }
  async function openQuoteFromJob(openQuote) {
    tabOffsets.set(tab, body.scrollTop);
    const jobId = current;
    const originPage = window.vidresQuotePage;
    const returnToJob = () => {
      if (!window.vidresGetJobs().some((job) => job.id === jobId)) return false;
      window.vidresNavigate(originPage, { back: true });
      open(jobId, "presupuestos");
      return true;
    };
    if (await openQuote(returnToJob)) dialog.close();
  }
  tabList.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    if (index === -1) return;
    let next;
    switch (event.key) {
      case "ArrowLeft":
        next = (index + tabs.length - 1) % tabs.length;
        break;
      case "ArrowRight":
        next = (index + 1) % tabs.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  });
  document.querySelector("#content").addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("[data-id]");
      if (b && window.vidresGetJobs?.().some((j) => j.id === b.dataset.id)) {
        e.stopImmediatePropagation();
        open(b.dataset.id);
      }
    },
    true,
  );
  function changeScale(step) {
    scale =
      step === 0
        ? 1
        : Math.max(
            0.9,
            Math.min(1.5, Math.round((scale + step * 0.1) * 10) / 10),
          );
    document.documentElement.style.setProperty(
      "--vs-text-scale",
      String(scale),
    );
    try {
      VSStorage.local.setItem("vidres-text-scale", String(scale));
    } catch {}
    document
      .querySelectorAll('[data-text-scale="0"]')
      .forEach((b) => (b.textContent = Math.round(scale * 100) + " %"));
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-text-scale]");
    if (b) changeScale(Number(b.dataset.textScale));
  });

  // The sketch keeps native pinch zoom. The viewer handles its own pointers.
  const zoomSurface = ".sketch-sheet, .sketch-sheet *";
  let allowPinch = false;
  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.target.closest(".photo-viewer-stage")) return;
      if (e.touches.length === 1)
        allowPinch = Boolean(e.target.closest(zoomSurface));
      if (e.touches.length > 1 && !allowPinch) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    "touchmove",
    (e) => {
      if (e.target.closest(".photo-viewer-stage")) return;
      if (e.touches.length > 1 && !allowPinch) e.preventDefault();
    },
    { passive: false },
  );
  for (const type of ["gesturestart", "gesturechange"]) {
    document.addEventListener(
      type,
      (e) => {
        if (!e.target.closest(zoomSurface)) e.preventDefault();
      },
      { passive: false },
    );
  }
  const typeFromGlass = (name) =>
    /lamin|\d\+\d/i.test(name)
      ? "Laminado"
      : /templ/i.test(name)
        ? "Templado"
        : /c[aá]mara|climalit|\d+\/\d+/i.test(name)
          ? "Cámara"
          : /monol/i.test(name)
            ? "Monolítico"
            : "Otro";
  async function copyQuoteMeasures(button) {
    if (button.disabled) return;
    button.disabled = true;
    const jobId = current;
    try {
      const quote = window.VSCutSheet?.quoteGlassForJob?.(jobId);
      if (!quote) return;
      const list = VSStorage.measurements.get();
      const mine = list.filter((m) => m.trabajo === jobId);
      if (
        mine.length &&
        !(await VSUI.confirm(
          "Este expediente ya tiene " +
            mine.length +
            " pieza(s) medidas. ¿Añadir también las del presupuesto " +
            quote.id +
            " para ajustarlas?",
        ))
      )
        return;
      const date = new Date().toISOString().slice(0, 10);
      const pieces = quote.rows.map((row) => ({
        id: crypto.randomUUID(),
        trabajo: jobId,
        ancho: Number((Number(row.widthMm) / 10).toFixed(2)),
        alto: Number((Number(row.heightMm) / 10).toFixed(2)),
        cantidad: Number(row.qty) || 1,
        tipo: typeFromGlass(row.glass || ""),
        espesor: "",
        observaciones: [row.glass, row.note, "Copiado de " + quote.id]
          .filter(Boolean)
          .join(" · "),
        fecha: date,
      }));
      await VSStorage.measurements.replace([...list, ...pieces]);
      window.vidresReloadData?.();
      if (current === jobId && dialog.open) await render();
      VSUI.notice(
        pieces.length + " pieza(s) copiadas del presupuesto " + quote.id + ".",
      );
    } catch (error) {
      VSUI.notice(error?.message || "No se pudieron copiar las medidas.");
    } finally {
      button.disabled = false;
    }
  }
  dialog.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-exp-new-letter")) {
      await createResponsibilityLetter();
    } else if (b.hasAttribute("data-exp-copy-quote-measures")) {
      await copyQuoteMeasures(b);
    } else if (b.hasAttribute("data-exp-cut-measures")) {
      VSCutSheet.openFromJob(current);
    } else if (b.hasAttribute("data-exp-sheet")) {
      showSheet(b);
    } else if (b.hasAttribute("data-exp-status-open")) {
      const editor = body.querySelector("#exp-status-editor");
      editor.hidden = !editor.hidden;
      b.setAttribute("aria-expanded", String(!editor.hidden));
      if (!editor.hidden) body.querySelector("#exp-status").focus();
    } else if (b.hasAttribute("data-exp-status-save")) {
      const jobId = current;
      const select = body.querySelector("#exp-status");
      const message = body.querySelector("[data-exp-status-message]");
      if (select.value === getJob()?.estado) {
        message.textContent = "El expediente ya tiene este estado.";
        return;
      }
      b.disabled = select.disabled = true;
      message.textContent = "Guardando estado…";
      try {
        await window.vidresChangeJobStatus(jobId, select.value);
        window.vidresReloadData();
        if (current === jobId && dialog.open) {
          await render();
          const message = body.querySelector("[data-exp-status-message]");
          message.closest("#exp-status-editor").hidden = false;
          body
            .querySelector("[data-exp-status-open]")
            .setAttribute("aria-expanded", "true");
          message.textContent = "Estado guardado.";
        }
      } catch (error) {
        message.textContent = "No se pudo guardar el estado: " + error.message;
      } finally {
        b.disabled = select.disabled = false;
      }
    } else if (b.hasAttribute("data-exp-view-photos")) {
      await showTab("fotos");
    } else if (b.dataset.expTab) {
      await showTab(b.dataset.expTab);
    } else if (b.hasAttribute("data-exp-delete")) {
      if (await window.vidresDeleteJob(current)) dialog.close();
    } else if (b.hasAttribute("data-exp-quote-measures")) {
      const pieces = (window.vidresGetMeasurements?.() || []).filter(
        (m) => m.trabajo === current,
      );
      if (!pieces.length) {
        VSUI.notice("Añade primero una medida al expediente");
        return;
      }
      await openQuoteFromJob((onBack) =>
        window.vidresQuoteStartForJob(
          current,
          getJob()?.cliente,
          pieces,
          onBack,
        ),
      );
    } else if (b.hasAttribute("data-exp-new-quote")) {
      await openQuoteFromJob((onBack) =>
        window.vidresQuoteStartForJob(
          current,
          getJob()?.cliente,
          undefined,
          onBack,
        ),
      );
    } else if (b.dataset.expQuote) {
      await openQuoteFromJob((onBack) =>
        window.vidresQuoteOpenSaved(b.dataset.expQuote, onBack),
      );
    } else if (b.dataset.expQuoteWhatsapp) {
      window.vidresQuoteWhatsApp?.(b.dataset.expQuoteWhatsapp);
    } else if (b.dataset.expDocOpen) {
      try {
        await openDocument(b.dataset.expDocOpen);
      } catch {
        VSUI.notice("No se pudo descargar el documento.");
      }
    } else if (b.dataset.expDocDelete) {
      if (!(await VSUI.confirm("¿Eliminar este documento del expediente?")))
        return;
      try {
        await deleteDocument(b.dataset.expDocDelete);
        render();
      } catch {
        VSUI.notice("No se pudo eliminar el documento.");
      }
    } else if (b.hasAttribute("data-exp-edit")) {
      dialog.close();
      window.vidresOpenJobEditor?.(current);
    } else if (b.dataset.expPhotoPicker) {
      document.getElementById(b.dataset.expPhotoPicker).click();
    } else if (b.hasAttribute("data-exp-draw-measure")) {
      dialog.close();
      window.vidresOpenMeasurement?.(null, current, true);
    } else if (b.hasAttribute("data-exp-add-measure")) {
      dialog.close();
      window.vidresOpenMeasurement?.(null, current);
    } else if (b.dataset.expOpenSketch) {
      dialog.close();
      window.vidresOpenMeasurement?.(b.dataset.expOpenSketch, undefined, true);
    } else if (b.dataset.expMeasure) {
      dialog.close();
      window.vidresOpenMeasurement?.(b.dataset.expMeasure);
    } else if (b.dataset.expDeletePhoto) {
      if (!(await VSUI.confirm("¿Eliminar esta fotografía?"))) return;
      await removePhoto(b.dataset.expDeletePhoto);
      render();
    } else if (b.dataset.expPaperAi) {
      showSheet(b, {
        preselectPhotoId: b.dataset.expPaperAi,
        autoReadAi: true,
      });
    } else if (b.dataset.expPhotoOpen || b.dataset.expPaperOpen) {
      const id = b.dataset.expPhotoOpen || b.dataset.expPaperOpen;
      const index = galleryPhotos.findIndex((photo) => photo.id === id);
      if (dialog.open && b.isConnected)
        void openPhotoViewer(galleryPhotos, index, b, dialog);
    } else if (b.hasAttribute("data-exp-close")) dialog.close();
  });
  dialog.addEventListener("change", async (e) => {
    const control = e.target;
    if (control.matches("[data-exp-invoiced]")) {
      const jobId = current;
      const invoiced = control.checked;
      const message = body.querySelector("[data-exp-invoice-status]");
      control.disabled = true;
      message.textContent = "Guardando…";
      try {
        await VSStorage.updateValues((values) => {
          const job = values[VSStorage.keys.trabajos].find(
            (item) => item.id === jobId,
          );
          if (
            !job ||
            job.archivadoEn ||
            job.estado !== "Instalado pendiente de cobro"
          )
            throw Error("El expediente ya no está en este estado.");
          job.facturado = invoiced;
        });
        window.vidresReloadData();
        message.textContent = "Facturación actualizada.";
      } catch (error) {
        control.checked = !invoiced;
        message.textContent = "No se pudo guardar: " + error.message;
      } finally {
        control.disabled = false;
      }
      return;
    }
    if (e.target.dataset.expPhotoNote) {
      const photo = (await photos()).find(
        (item) => item.id === e.target.dataset.expPhotoNote,
      );
      if (photo)
        await savePhoto({ ...photo, nota: String(e.target.value).trim() });
      return;
    }
    if (e.target.hasAttribute("data-exp-measure-photo")) {
      const files = [...e.target.files];
      if (!files.length) return;
      if (files.length > 12) {
        VSUI.notice("Añade un máximo de 12 fotos por operación.");
        return;
      }
      for (const file of files) {
        const reason = VSUtils.photoRejection(file);
        if (reason) {
          VSUI.notice(
            "Archivo no admitido: " + file.name + " (" + reason + ")",
          );
          continue;
        }
        try {
          await savePhoto({
            id: crypto.randomUUID(),
            trabajo: current,
            tipo: "medidas",
            nota: "",
            nombre: file.name.slice(0, 100),
            blob: await compress(file),
            fecha: new Date().toISOString(),
          });
        } catch (error) {
          VSUI.notice("No se pudo guardar " + file.name + ": " + error.message);
        }
      }
      render();
      return;
    }
    if (e.target.id === "exp-doc-files") {
      const files = [...e.target.files];
      if (files.length > 12) {
        VSUI.notice("Añade como máximo 12 documentos a la vez.");
        return;
      }
      const allowed = /\.(pdf|txt|csv|doc|docx|xls|xlsx|jpg|jpeg|png)$/i;
      for (const file of files) {
        if (file.size > 8_000_000 || !allowed.test(file.name)) {
          VSUI.notice("Documento no admitido (máximo 8 MB): " + file.name);
          continue;
        }
        try {
          await storeDocument({
            id: crypto.randomUUID(),
            trabajo: current,
            nombre: file.name.slice(0, 160),
            blob: file,
            fecha: new Date().toISOString(),
          });
        } catch {
          VSUI.notice("No se pudo guardar " + file.name);
        }
      }
      render();
      return;
    }
    if (e.target.id !== "exp-files") return;
    const photoJobId = current;
    const files = [...e.target.files];
    if (!files.length) return;
    if (files.length > 12) {
      VSUI.notice("Añade un máximo de 12 fotos por operación.");
      return;
    }
    for (const file of files) {
      const reason = VSUtils.photoRejection(file);
      if (reason) {
        VSUI.notice("Archivo no admitido: " + file.name + " (" + reason + ")");
        continue;
      }
      try {
        const blob = await compress(file);
        await savePhoto({
          id: crypto.randomUUID(),
          trabajo: photoJobId,
          tipo: "normal",
          nombre: file.name.slice(0, 100),
          blob,
          fecha: new Date().toISOString(),
        });
      } catch (err) {
        VSUI.notice("No se pudo guardar " + file.name + ": " + err.message);
      }
    }
    render();
  });
  const viewer = document.querySelector("#measure-photo-viewer");
  const stage = viewer.querySelector(".photo-viewer-stage"),
    viewerImage = stage.querySelector("img"),
    viewerClose = viewer.querySelector(".measure-photo-close"),
    viewerPrev = viewer.querySelector("[data-viewer-prev]"),
    viewerNext = viewer.querySelector("[data-viewer-next]"),
    viewerOut = viewer.querySelector("[data-viewer-out]"),
    viewerReset = viewer.querySelector("[data-viewer-reset]"),
    viewerZoomLabel = viewerReset.querySelector("span"),
    viewerIn = viewer.querySelector("[data-viewer-in]"),
    viewerShare = viewer.querySelector("[data-viewer-share]"),
    viewerSave = viewer.querySelector("[data-viewer-save]"),
    viewerCount = viewer.querySelector("[data-viewer-count]"),
    viewerStatus = viewer.querySelector("[data-viewer-status]"),
    saveHint = viewer.querySelector("#photo-viewer-save-hint");
  const appleMobile =
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const camera = { scale: 1, x: 0, y: 0, width: 0, height: 0 };
  const pointers = new Map();
  let viewerSession = null,
    viewerUrl = "",
    photoRequest = null,
    lastTap = null,
    lastTouchEnd = -Infinity;

  function releasePointers() {
    const ids = [...pointers.keys()];
    pointers.clear();
    for (const id of ids)
      if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    stage.removeAttribute("data-panning");
    lastTap = null;
  }

  function cancelPhotoRequest() {
    if (photoRequest?.url) URL.revokeObjectURL(photoRequest.url);
    photoRequest = null;
  }

  function closeViewer(restoreFocus = true) {
    const opener = viewerSession?.opener;
    viewerSession = null;
    cancelPhotoRequest();
    releasePointers();
    viewerImage.removeAttribute("src");
    viewerImage.alt = "";
    if (viewerUrl) URL.revokeObjectURL(viewerUrl);
    viewerUrl = "";
    viewerStatus.textContent = "";
    if (viewer.open) viewer.close();
    if (restoreFocus && opener?.isConnected)
      opener.focus({ preventScroll: true });
  }

  function drawPhoto() {
    const { scale, width, height } = camera;
    const maxX = Math.max(0, (width * scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (height * scale - stage.clientHeight) / 2);
    camera.x = Math.min(maxX, Math.max(-maxX, camera.x));
    camera.y = Math.min(maxY, Math.max(-maxY, camera.y));
    viewerImage.style.transform =
      "translate(" + camera.x + "px, " + camera.y + "px) scale(" + scale + ")";
    stage.toggleAttribute("data-zoomed", scale > 1);
    viewerOut.disabled = scale <= 1;
    viewerIn.disabled = scale >= 4;
    viewerZoomLabel.textContent = Math.round(scale * 100) + " %";
    viewerReset.setAttribute(
      "aria-label",
      "Ampliación " + viewerZoomLabel.textContent + ". Restablecer al 100 %",
    );
  }

  function fitPhoto() {
    const photo = viewerSession?.image;
    if (!viewer.open || !photo) return;
    const fit = Math.min(
      stage.clientWidth / photo.naturalWidth,
      stage.clientHeight / photo.naturalHeight,
    );
    camera.width = photo.naturalWidth * fit;
    camera.height = photo.naturalHeight * fit;
    viewerImage.style.width = camera.width + "px";
    viewerImage.style.height = camera.height + "px";
    drawPhoto();
  }

  function zoomPhoto(scale, anchor = { x: 0, y: 0 }, destination = anchor) {
    scale = Math.min(4, Math.max(1, scale));
    const ratio = scale / camera.scale;
    camera.x = destination.x - (anchor.x - camera.x) * ratio;
    camera.y = destination.y - (anchor.y - camera.y) * ratio;
    camera.scale = scale;
    drawPhoto();
  }

  function stagePoint(clientX, clientY) {
    const rect = stage.getBoundingClientRect();
    return {
      x: clientX - rect.left - stage.clientWidth / 2,
      y: clientY - rect.top - stage.clientHeight / 2,
    };
  }

  function togglePhotoZoom(anchor) {
    zoomPhoto(camera.scale > 1 ? 1 : 2, anchor);
  }

  function imageType(bytes) {
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
      return "image/jpeg";
    if (
      bytes.length >= 8 &&
      [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)
    )
      return "image/png";
    return "";
  }

  async function photoFile(blob, name, image, type) {
    if (!type) {
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext("2d").drawImage(image, 0, 0);
      blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (blob?.type !== "image/png")
        throw Error("No se pudo convertir la imagen");
      type = "image/png";
    }
    const stem = String(name || "")
      .replace(/\.[a-z\d]{1,6}$/i, "")
      .replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")
      .slice(0, 120)
      .replace(/^[.\s]+|[.\s]+$/g, "");
    return new File(
      [blob],
      (stem || "foto") + (type === "image/png" ? ".png" : ".jpg"),
      { type },
    );
  }

  function canSharePhoto(file) {
    try {
      return (
        typeof navigator.share === "function" &&
        (typeof navigator.canShare !== "function" ||
          navigator.canShare({ files: [file] }))
      );
    } catch {
      return false;
    }
  }

  function syncPhotoActions() {
    const session = viewerSession;
    const ready = Boolean(
      session?.file && !session.loading && !session.sharing,
    );
    viewerShare.disabled = viewerSave.disabled = !ready;
    saveHint.hidden = !appleMobile || !session?.file;
    if (!saveHint.hidden)
      saveHint.textContent = canSharePhoto(session.file)
        ? "En el menú de Guardar, elige «Guardar imagen»."
        : "Si la descarga no aparece en Fotos, búscala en Archivos.";
  }

  async function showViewerPhoto(session, index) {
    const photo = session.items[index];
    const request = { url: "" };
    cancelPhotoRequest();
    photoRequest = request;
    const active = () =>
      viewerSession === session &&
      photoRequest === request &&
      (!session.owner || (session.owner.open && session.opener.isConnected));
    session.loading = true;
    viewerStatus.textContent = "";
    syncPhotoActions();
    try {
      if (!photo?.blob?.size) throw Error("Foto no disponible");
      const type = imageType(
        new Uint8Array(await photo.blob.slice(0, 8).arrayBuffer()),
      );
      if (!active()) return;
      const source =
        type && photo.blob.type !== type
          ? new Blob([photo.blob], { type })
          : photo.blob;
      request.url = URL.createObjectURL(source);
      const image = new Image();
      image.src = request.url;
      await image.decode();
      if (!active()) return;

      session.index = index;
      session.image = image;
      session.file = null;
      session.loading = false;
      syncPhotoActions();
      releasePointers();
      camera.scale = 1;
      camera.x = camera.y = 0;
      viewerImage.alt = photo.nombre || "Fotografía";
      viewerImage.src = request.url;
      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
      viewerUrl = request.url;
      request.url = "";
      viewerCount.textContent = index + 1 + " de " + session.items.length;
      const focused = document.activeElement;
      viewerPrev.disabled = index === 0;
      viewerNext.disabled = index === session.items.length - 1;
      if (!viewer.open) viewer.showModal();
      else if (focused === viewerPrev && viewerPrev.disabled)
        viewerNext.focus();
      else if (focused === viewerNext && viewerNext.disabled)
        viewerPrev.focus();
      fitPhoto();

      viewerStatus.textContent = "Preparando el archivo…";
      try {
        const file = await photoFile(photo.blob, photo.nombre, image, type);
        if (active()) {
          session.file = file;
          viewerStatus.textContent = "";
        }
      } catch {
        if (active())
          viewerStatus.textContent =
            "No se pudo preparar esta imagen para compartir o guardar.";
      }
    } catch {
      if (!active()) return;
      if (viewer.open)
        viewerStatus.textContent = "No se pudo abrir esa fotografía.";
      else {
        closeViewer(false);
        VSUI.notice("No se pudo abrir esa fotografía.");
      }
    } finally {
      if (photoRequest === request) {
        cancelPhotoRequest();
        session.loading = false;
        syncPhotoActions();
      }
    }
  }

  function openPhotoViewer(items, index, opener, owner = null) {
    if (!items[index]?.blob?.size) {
      VSUI.notice("La fotografía ya no está disponible.");
      return;
    }
    closeViewer(false);
    const session = {
      items,
      index,
      opener,
      owner,
      image: null,
      file: null,
      loading: false,
      sharing: false,
    };
    viewerSession = session;
    return showViewerPhoto(session, index);
  }

  function moveViewerPhoto(step) {
    const session = viewerSession;
    if (!viewer.open || !session || session.loading) return;
    const index = session.index + step;
    if (index >= 0 && index < session.items.length)
      void showViewerPhoto(session, index);
  }

  function downloadViewerPhoto(file, message) {
    try {
      VSDownloadFile(file);
      viewerStatus.textContent = message;
    } catch {
      viewerStatus.textContent = "No se pudo iniciar la descarga.";
    }
  }

  async function exportViewerPhoto(save) {
    const session = viewerSession;
    const file = session?.file;
    if (!viewer.open || !file || session.loading || session.sharing) return;
    const downloadMessage = save
      ? appleMobile
        ? "Descarga iniciada. Si la imagen no aparece en Fotos, búscala en Archivos."
        : "Descarga iniciada."
      : "Descarga iniciada. Adjunta el archivo en la aplicación que elijas.";
    if ((save && !appleMobile) || !canSharePhoto(file)) {
      downloadViewerPhoto(file, downloadMessage);
      return;
    }
    session.sharing = true;
    syncPhotoActions();
    viewerStatus.textContent = save ? "Elige «Guardar imagen» en el menú." : "";
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (viewerSession !== session || session.file !== file) return;
      if (error?.name === "AbortError") viewerStatus.textContent = "";
      else if (
        save ||
        ["NotSupportedError", "NotAllowedError", "TypeError"].includes(
          error?.name,
        )
      )
        downloadViewerPhoto(file, downloadMessage);
      else
        viewerStatus.textContent =
          "No se pudo abrir el menú. Puedes reintentar o descargar la imagen.";
    } finally {
      session.sharing = false;
      if (viewerSession === session) syncPhotoActions();
    }
  }

  viewerClose.addEventListener("click", () => closeViewer());
  viewer.addEventListener("cancel", (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeViewer();
  });
  viewer.addEventListener("close", () => {
    if (!viewer.open && viewerSession) closeViewer();
  });
  viewerPrev.addEventListener("click", () => moveViewerPhoto(-1));
  viewerNext.addEventListener("click", () => moveViewerPhoto(1));
  viewer.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    moveViewerPhoto(event.key === "ArrowLeft" ? -1 : 1);
  });
  viewerOut.addEventListener("click", () =>
    zoomPhoto(camera.scale / Math.SQRT2),
  );
  viewerIn.addEventListener("click", () =>
    zoomPhoto(camera.scale * Math.SQRT2),
  );
  viewerReset.addEventListener("click", () => zoomPhoto(1));
  viewerShare.addEventListener("click", () => void exportViewerPhoto(false));
  viewerSave.addEventListener("click", () => void exportViewerPhoto(true));
  new ResizeObserver(fitPhoto).observe(stage);

  stage.addEventListener(
    "wheel",
    (event) => {
      if (!viewerSession?.image) return;
      event.preventDefault();
      const mode =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? stage.clientHeight
            : 1;
      zoomPhoto(
        camera.scale * Math.exp(-event.deltaY * mode * 0.002),
        stagePoint(event.clientX, event.clientY),
      );
    },
    { passive: false },
  );
  stage.addEventListener("dblclick", (event) => {
    if (viewerSession?.image && performance.now() - lastTouchEnd > 400)
      togglePhotoZoom(stagePoint(event.clientX, event.clientY));
  });

  function pointerGesture() {
    const [first, second] = pointers.values();
    return second
      ? {
          x: (first.x + second.x) / 2,
          y: (first.y + second.y) / 2,
          distance: Math.hypot(first.x - second.x, first.y - second.y),
        }
      : { x: first.x, y: first.y, distance: 0 };
  }

  stage.addEventListener("pointerdown", (event) => {
    if (!viewerSession?.image || event.button !== 0 || pointers.size === 2)
      return;
    const point = stagePoint(event.clientX, event.clientY);
    pointers.set(event.pointerId, {
      ...point,
      start: point,
      time: performance.now(),
      tap: event.pointerType === "touch",
    });
    if (pointers.size === 2) {
      for (const pointer of pointers.values()) pointer.tap = false;
      lastTap = null;
    }
    stage.setPointerCapture(event.pointerId);
    stage.setAttribute("data-panning", "");
  });
  stage.addEventListener("pointermove", (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    const before = pointerGesture();
    const point = stagePoint(event.clientX, event.clientY);
    Object.assign(pointer, point);
    if (Math.hypot(point.x - pointer.start.x, point.y - pointer.start.y) > 10)
      pointer.tap = false;
    const after = pointerGesture();
    const ratio = before.distance > 0 ? after.distance / before.distance : 1;
    zoomPhoto(camera.scale * ratio, before, after);
  });

  function endPhotoPointer(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointers.delete(event.pointerId);
    if (stage.hasPointerCapture(event.pointerId))
      stage.releasePointerCapture(event.pointerId);
    if (!pointers.size) stage.removeAttribute("data-panning");
    if (event.pointerType !== "touch") return;
    lastTouchEnd = performance.now();
    const point = stagePoint(event.clientX, event.clientY);
    if (
      event.type !== "pointerup" ||
      !pointer.tap ||
      lastTouchEnd - pointer.time > 300 ||
      Math.hypot(point.x - pointer.start.x, point.y - pointer.start.y) > 10
    ) {
      lastTap = null;
      return;
    }
    if (
      lastTap &&
      lastTouchEnd - lastTap.time < 320 &&
      Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 28
    ) {
      togglePhotoZoom(point);
      lastTap = null;
    } else lastTap = { ...point, time: lastTouchEnd };
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    stage.addEventListener(type, endPhotoPointer);

  window.VSPhotoViewer = {
    openReference(image, opener) {
      // Quote references already contain the PNG snapshot or the original data URL.
      const source = image?.src.match(/^data:([^;,]+);base64,(.+)$/);
      if (!source) {
        VSUI.notice("La imagen de referencia no está disponible.");
        return;
      }
      try {
        const bytes = Uint8Array.from(atob(source[2]), (char) =>
          char.charCodeAt(0),
        );
        const blob = new Blob([bytes], { type: source[1] });
        return openPhotoViewer([{ blob, nombre: image.alt }], 0, opener);
      } catch {
        VSUI.notice("No se pudo abrir la imagen de referencia.");
      }
    },
  };
})();
