"use strict";
(() => {
  const toastTimers = new WeakMap();
  const toastRegions = new WeakMap();
  function notice(message) {
    const host =
      document.activeElement?.closest("dialog:modal") ||
      [...document.querySelectorAll("dialog:modal")].at(-1) ||
      document.body;
    let region = toastRegions.get(host);
    if (!region?.isConnected) {
      region = document.createElement("div");
      region.className = "vs-notices";
      region.setAttribute("role", "status");
      region.setAttribute("aria-atomic", "true");
      host.append(region);
      toastRegions.set(host, region);
    }
    const previous = toastTimers.get(region);
    clearTimeout(previous?.show);
    clearTimeout(previous?.hide);
    region.textContent = "";
    toastTimers.set(region, {
      show: setTimeout(() => {
        region.textContent = String(message ?? "");
      }, 50),
      hide: setTimeout(() => {
        region.textContent = "";
      }, 6000),
    });
  }

  const dialog = document.createElement("dialog");
  dialog.id = "vs-question";
  dialog.setAttribute("aria-labelledby", "vs-question-title");
  dialog.setAttribute("aria-describedby", "vs-question-message");
  dialog.innerHTML = `
    <form method="dialog">
      <h2 id="vs-question-title"></h2>
      <p id="vs-question-message"></p>
      <label data-question-field hidden><span>Nombre</span><input type="text"></label>
      <div class="vs-question-actions">
        <button type="button" data-question-cancel>Cancelar</button>
        <button class="primary" type="submit" value="accept" data-question-accept>Confirmar</button>
      </div>
    </form>`;
  document.body.append(dialog);

  const title = dialog.querySelector("#vs-question-title");
  const description = dialog.querySelector("#vs-question-message");
  const label = dialog.querySelector("[data-question-field]");
  const input = label.querySelector("input");
  const cancel = dialog.querySelector("[data-question-cancel]");
  const accept = dialog.querySelector("[data-question-accept]");
  cancel.addEventListener("click", () => dialog.close("cancel"));

  let waiting = Promise.resolve();
  function ask(message, withInput) {
    const answer = waiting.then(
      () =>
        new Promise((resolve) => {
          title.textContent = withInput
            ? "Nombre de la plantilla"
            : "Confirmar acción";
          description.textContent = String(message);
          label.hidden = !withInput;
          input.value = "";
          accept.textContent = withInput ? "Guardar" : "Confirmar";
          cancel.toggleAttribute("autofocus", !withInput);
          input.toggleAttribute("autofocus", withInput);
          dialog.returnValue = "";
          dialog.addEventListener(
            "close",
            () => {
              const accepted = dialog.returnValue === "accept";
              resolve(withInput ? (accepted ? input.value : null) : accepted);
            },
            { once: true },
          );
          dialog.showModal();
        }),
    );
    waiting = answer.catch(() => {});
    return answer;
  }

  window.VSUI = {
    notice,
    confirm: (message) => ask(message, false),
    prompt: (message) => ask(message, true),
  };
})();
