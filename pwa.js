"use strict";
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || document.querySelector("#pwa-update")) return;
    if (document.querySelector("#startup-screen")?.hidden === false) {
      location.reload();
      return;
    }
    const panel = document.createElement("div");
    panel.id = "pwa-update";
    panel.setAttribute("role", "status");
    panel.innerHTML =
      '<span>Hay una versión nueva. Guarda los cambios antes de recargar.</span><button type="button">Recargar</button>';
    panel.querySelector("button").onclick = () => location.reload();
    document.body.appendChild(panel);
  });
  navigator.serviceWorker
    .register("sw.js", { updateViaCache: "none" })
    .then((reg) => reg.update())
    .catch(() =>
      console.info(
        "No se pudo preparar el modo sin conexión. Reintenta con internet.",
      ),
    );
}

(() => {
  const preference = "vidres-push-disabled";
  const path = "/notifications";
  const available = () =>
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  let disabled = false;
  try {
    disabled = localStorage.getItem(preference) === "1";
  } catch {}
  let loading,
    pending,
    prompt,
    settingsOpened = false;
  const request = (method, body) =>
    VSAuth.json(path, method, body, { signal: AbortSignal.timeout(10000) });

  async function load() {
    const registration = await beforeDeadline(
      navigator.serviceWorker.ready,
      10000,
      "No se pudo preparar la aplicación. Recarga e inténtalo de nuevo.",
    );
    const manager = registration.pushManager;
    const subscription = await manager.getSubscription();
    const { publicKey, active } = await request("POST", {
      endpoint: subscription?.endpoint,
    });
    return { manager, subscription, publicKey, active };
  }

  function getState() {
    loading ||= load().catch((error) => {
      loading = null;
      throw error;
    });
    return loading;
  }

  function savePreference(value) {
    disabled = value;
    try {
      if (value) localStorage.setItem(preference, "1");
      else localStorage.removeItem(preference);
    } catch {}
  }

  async function enable(state) {
    const key = Uint8Array.from(
      atob(state.publicKey.replace(/-/g, "+").replace(/_/g, "/")),
      (byte) => byte.charCodeAt(0),
    );
    const existingKey = state.subscription?.options.applicationServerKey;
    if (existingKey) {
      const bytes = new Uint8Array(existingKey);
      if (
        bytes.length !== key.length ||
        !key.every((byte, i) => bytes[i] === byte)
      ) {
        await state.subscription.unsubscribe();
        state.subscription = null;
      }
    }
    // A first subscription must start inside the click on browsers such as Safari.
    state.subscription ||= await state.manager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    await request("PUT", state.subscription.toJSON());
    state.active = true;
    savePreference(false);
  }

  async function disable(state) {
    if (state.subscription)
      await request("DELETE", { endpoint: state.subscription.endpoint });
    state.active = false;
    savePreference(true);
    if (
      state.subscription &&
      (await state.subscription.unsubscribe().catch(() => false))
    )
      state.subscription = null;
  }

  function change(state, enabled) {
    if (!pending)
      pending = (enabled ? enable(state) : disable(state)).finally(() => {
        pending = null;
      });
    return pending;
  }

  window.vidresStartPush = async () => {
    if (
      disabled ||
      !available() ||
      Notification.permission === "denied" ||
      !(
        navigator.standalone || matchMedia("(display-mode: standalone)").matches
      )
    )
      return;
    try {
      const state = await getState();
      if (disabled || !state.publicKey || state.active || settingsOpened)
        return;
      if (Notification.permission === "granted") {
        try {
          await change(state, true);
          return;
        } catch {
          // Some browsers also require a click when permission was granted earlier.
        }
      }
      if (settingsOpened || Notification.permission === "denied") return;
      prompt = document.createElement("section");
      prompt.className = "panel";
      prompt.innerHTML =
        "<p>Permite las notificaciones para recibir avisos de nuevos partes, expedientes pendientes de facturar y mensajes del equipo en este móvil.</p>" +
        '<button type="button" class="primary">Permitir avisos</button> ' +
        '<button type="button">Ahora no</button><p role="status" hidden></p>';
      const [allow, later] = prompt.querySelectorAll("button");
      const status = prompt.querySelector('[role="status"]');
      allow.onclick = async () => {
        allow.disabled = true;
        try {
          await change(state, true);
          prompt.remove();
        } catch {
          if (Notification.permission === "denied") {
            prompt.remove();
            return;
          }
          status.hidden = false;
          status.textContent =
            "No se pudieron preparar los avisos. Inténtalo de nuevo.";
        } finally {
          allow.disabled = false;
        }
      };
      later.onclick = () => prompt.remove();
      document.querySelector("#content").before(prompt);
    } catch {
      // Startup remains usable while push is unavailable or the network is offline.
    }
  };

  window.vidresPushSettings = async (root) => {
    settingsOpened = true;
    prompt?.remove();
    const panel = document.createElement("section");
    panel.className = "panel";
    panel.innerHTML = `
      <h2>Notificaciones</h2>
      <p>Recibe avisos de nuevos partes, expedientes pendientes de facturar y mensajes del equipo en este dispositivo.</p>
      <p>En iPhone y iPad, abre la aplicación desde la pantalla de inicio.</p>
      <button type="button" class="primary" hidden></button>
      <button type="button" hidden>Desactivar avisos</button>
      <p role="status">Comprobando disponibilidad…</p>`;
    root.append(panel);
    const [allow, stop] = panel.querySelectorAll("button");
    const status = panel.querySelector('[role="status"]');
    if (!available()) {
      status.textContent =
        "Las notificaciones no están disponibles en esta aplicación o navegador.";
      return;
    }
    try {
      const state = await getState();
      await pending?.catch(() => {});
      function update() {
        const denied = Notification.permission === "denied";
        allow.textContent = disabled ? "Activar avisos" : "Permitir avisos";
        allow.hidden =
          !state.publicKey || denied || (state.active && !disabled);
        stop.hidden =
          (disabled && !state.active) || (!state.publicKey && !state.active);
        if (disabled)
          status.textContent = "Avisos desactivados en este dispositivo.";
        else if (denied)
          status.textContent =
            "El dispositivo bloquea los avisos. Puedes cambiar el permiso en sus ajustes.";
        else if (state.active)
          status.textContent = "Avisos activados en este dispositivo.";
        else if (state.publicKey)
          status.textContent =
            "Permite los avisos para completar la activación.";
        else
          status.textContent = "Las notificaciones aún no están disponibles.";
      }
      async function toggle(enabled) {
        allow.disabled = stop.disabled = true;
        try {
          await change(state, enabled);
          update();
        } catch (error) {
          update();
          if (Notification.permission !== "denied" || !enabled)
            status.textContent =
              "No se pudo cambiar el estado de los avisos. " + error.message;
        } finally {
          allow.disabled = stop.disabled = false;
        }
      }
      allow.onclick = () => toggle(true);
      stop.onclick = () => toggle(false);
      update();
    } catch (error) {
      status.textContent =
        "No se pudo comprobar el estado de los avisos. " + error.message;
    }
  };

  const noticeReasons = new Map([
    ["invalid_subscription", "Suscripción no válida"],
    ["request_build", "No se pudo preparar el envío"],
    ["signal_unsupported", "No se pudo configurar el plazo de envío"],
    ["timeout", "El servicio tardó demasiado"],
    ["network", "Falló la conexión con el servicio"],
    ["http_400", "El servicio rechazó la solicitud"],
    ["http_401", "El servicio no aceptó la identificación"],
    ["http_403", "El servicio denegó el envío"],
    ["http_404", "Suscripción no encontrada"],
    ["http_410", "Suscripción caducada"],
    ["http_429", "El servicio recibió demasiadas solicitudes"],
    ["http_5xx", "Error del servicio de notificaciones"],
    ["http_other", "Respuesta inesperada del servicio"],
    ["cleanup_failed", "No se pudo retirar una suscripción obsoleta"],
    ["not_attempted_deadline", "Sin intentar por fin del plazo"],
    ["unknown", "Fallo sin clasificar"],
  ]);

  function noticeFailureSummary(reasons, failed) {
    if (!Array.isArray(reasons) || reasons.length > noticeReasons.size)
      return "";
    const seen = new Set();
    let remaining = failed;
    const details = [];
    for (const item of reasons) {
      const { code, count } = item || {};
      const label = noticeReasons.get(code);
      if (
        !label ||
        seen.has(code) ||
        !Number.isSafeInteger(count) ||
        count <= 0 ||
        count > remaining
      )
        return "";
      seen.add(code);
      remaining -= count;
      details.push(label + ": " + count);
    }
    return remaining === 0 && details.length
      ? " Motivos: " + details.join(". ") + "."
      : "";
  }

  const noticeMax = 200;
  let noticeDraft = "";
  let noticeStatus = "";
  let sendingNotice = false;
  let updateNoticeView = () => {};

  window.vidresManualNoticeSettings = (root) => {
    const panel = document.createElement("section");
    panel.className = "panel";
    panel.innerHTML = `
      <form id="manual-notice-form">
        <label for="manual-notice-message">Texto del aviso</label>
        <textarea id="manual-notice-message" name="message" rows="4" required
          aria-describedby="manual-notice-count manual-notice-help"></textarea>
        <p id="manual-notice-count" class="muted"></p>
        <p id="manual-notice-help">El aviso puede verse en la pantalla bloqueada.</p>
        <button type="submit" class="primary" disabled>Enviar aviso</button>
        <p role="status" aria-live="polite"></p>
      </form>`;
    root.append(panel);
    const form = panel.querySelector("form");
    const field = form.elements.message;
    const counter = panel.querySelector("#manual-notice-count");
    const submit = panel.querySelector("button");
    const status = panel.querySelector('[role="status"]');
    const readDraft = () => {
      const normalized = noticeDraft
        .replace(/\r\n?/g, "\n")
        .replace(/\t/g, " ");
      const message = normalized.trim();
      return {
        message,
        length: [...message].length,
        invalid:
          /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]|\p{Surrogate}/u.test(
            normalized,
          ),
      };
    };
    updateNoticeView = () => {
      const { length, invalid } = readDraft();
      if (field.value !== noticeDraft) field.value = noticeDraft;
      field.readOnly = sendingNotice;
      const tooLong = length > noticeMax;
      submit.disabled = sendingNotice || !length || tooLong || invalid;
      field.setAttribute("aria-invalid", String(tooLong || invalid));
      counter.textContent = length + " / " + noticeMax + " caracteres";
      status.textContent = invalid
        ? "El aviso contiene caracteres no válidos."
        : tooLong
          ? "Reduce el aviso a 200 caracteres."
          : noticeStatus;
    };
    field.addEventListener("input", () => {
      noticeDraft = field.value;
      noticeStatus = "";
      updateNoticeView();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const { message, length, invalid } = readDraft();
      if (sendingNotice || !length || length > noticeMax || invalid) return;
      sendingNotice = true;
      noticeStatus = "Enviando aviso…";
      updateNoticeView();
      try {
        const { total, sent, failed, reasons } = await VSAuth.json(
          "/notifications/send",
          "POST",
          { message },
          { signal: AbortSignal.timeout(35000) },
        );
        if (
          ![total, sent, failed].every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          ) ||
          sent + failed !== total
        )
          throw Error("Respuesta de envío no válida");
        noticeStatus = total
          ? sent +
            " de " +
            total +
            " aceptados por el servicio de notificaciones. Fallidos: " +
            failed +
            "." +
            (failed ? noticeFailureSummary(reasons, failed) : "")
          : "No hay dispositivos suscritos para recibir el aviso.";
        if (total && !failed) noticeDraft = "";
      } catch (error) {
        noticeStatus = [400, 401, 403, 413, 429, 503].includes(error.status)
          ? error.message
          : "No se pudo confirmar el envío. El aviso podría haberse enviado.";
      } finally {
        sendingNotice = false;
        updateNoticeView();
      }
    });
    updateNoticeView();
  };
})();
