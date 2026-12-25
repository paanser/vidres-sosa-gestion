"use strict";
(() => {
  const { esc } = VSUtils,
    base = "/api/stock",
    currency = (n) =>
      Number(n).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
  const categories = ["vidrio", "aluminio", "herraje", "otro"],
    states = ["disponible", "reservado", "usado"];
  const options = (values) =>
    values
      .map(
        (v) =>
          `<option value="${v}">${v[0].toUpperCase() + v.slice(1)}</option>`,
      )
      .join("");
  const size = (i) =>
    [i.ancho_mm, i.alto_mm].filter(Boolean).join(" × ") +
    (i.ancho_mm || i.alto_mm ? " mm" : "");
  let items = [],
    generation = 0,
    paint = () => {};
  async function refresh() {
    const serial = ++generation;
    try {
      const result = await VSAuth.json(
        base +
          (window.vidresQuotePage === "presupuestos"
            ? "?estado=disponible"
            : ""),
      );
      if (serial === generation) {
        items = result.items;
        paint();
      }
    } catch (e) {
      if (serial === generation) {
        items = [];
        paint();
        throw e;
      }
    }
  }
  function button(action, label) {
    return `<button type="button" data-stock-action="${action}">${label}</button>`;
  }
  function actions(i) {
    return `<div class="stock-actions">${i.foto_url ? button("photo", "Ver foto") : ""}${i.estado === "disponible" ? button("reservado", "Reservar") : ""}${i.estado !== "usado" ? button("usado", "Marcar usado") : ""}${i.estado !== "disponible" ? button("disponible", "Volver a disponible") : ""}</div>`;
  }
  async function viewPhoto(i) {
    const r = await VSAuth.request(i.foto_url);
    const url = URL.createObjectURL(await r.blob()),
      dialog = document.createElement("dialog");
    dialog.className = "stock-viewer";
    dialog.innerHTML = `<form method="dialog"><button>Cerrar</button> ${esc(i.descripcion)}</form><img alt="Foto del retal" src="${url}">`;
    dialog.onclose = () => {
      URL.revokeObjectURL(url);
      dialog.remove();
    };
    document.body.append(dialog);
    dialog.showModal();
  }
  async function act(e, i, quoteId) {
    const b = e.target.closest("[data-stock-action]");
    if (!b) return;
    e.stopPropagation();
    const a = b.dataset.stockAction,
      path = base + "/" + i.id;
    b.disabled = true;
    try {
      if (a === "photo") return await viewPhoto(i);
      if (a === "delete") {
        if (
          !(await VSUI.confirm(
            "¿Eliminar la ficha y su foto de forma permanente? " +
              i.descripcion,
          ))
        )
          return;
        await VSAuth.json(path + "?revision=" + i.revision, "DELETE");
      } else {
        if (
          (quoteId !== undefined || i.cantidad > 1) &&
          !(await VSUI.confirm(
            "¿Cambiar a " +
              a +
              " la ficha completa de " +
              i.descripcion +
              " (" +
              i.cantidad +
              " ud.)?",
          ))
        )
          return;
        await VSAuth.json(path + "/status", "PATCH", {
          revision: i.revision,
          estado: a,
          usedQuoteId: quoteId || null,
        });
      }
      await refresh();
    } catch (err) {
      VSUI.notice(err.message);
      refresh().catch(() => {});
    } finally {
      b.disabled = false;
    }
  }
  function watch(editor, getLines, id) {
    paint = () => {
      if (!editor.isConnected) return;
      const stale = new Set(editor.querySelectorAll(".stock-match-banner"));
      for (const [host, line] of getLines()) {
        if (!host || !line) continue;
        const match = VSStockMatching.findMatches(line, items)[0];
        if (!match) continue;
        const { item: i, saving, type, rotated } = match;
        const key = JSON.stringify([i.id, i.revision, type, rotated, saving]);
        const previous =
          host.id === "quick-result"
            ? host.previousElementSibling
            : host.querySelector(".stock-match-banner");
        if (previous?.dataset.stockKey === key) {
          stale.delete(previous);
          continue;
        }
        const box = document.createElement("aside");
        box.dataset.stockKey = key;
        box.className = "stock-match-banner";
        box.setAttribute("role", "status");
        box.innerHTML = `<strong>Ya está en la nave · ${esc(i.ubicacion || "Sin ubicación")}</strong><span>${esc(i.descripcion)} · ${i.cantidad} ud. · ${size(i)} ${type === "exact" ? "Medida exacta" : type === "cuttable" ? "Recortable" : "Por referencia"}${rotated ? " · Giro 90°" : ""}</span><b>${saving == null ? "Valor pendiente" : "Ahorro estimado por pieza " + currency(saving)}</b>${actions(i)}`;
        box.onclick = (e) => act(e, i, id || "");
        if (host.id === "quick-result") host.before(box);
        else host.append(box);
      }
      stale.forEach((el) => el.remove());
    };
    paint();
    refresh().catch(() => {});
  }
  function mount(host) {
    host.innerHTML = `<section class="stock-page">
<header><h2>Inventario de nave</h2><button class="primary" id="stock-new">+ Alta rápida</button></header>
<form hidden class="panel" id="stock-form">
<fieldset><legend>Nueva ficha</legend>
<label class="stock-upload">Subir foto o abrir cámara<input type="file" accept="image/*" id="stock-file"></label>
<img hidden alt="Foto seleccionada" id="stock-preview">
<label>Nota rápida<textarea name="notas" maxlength="500" rows="2" placeholder="Laminar 5+5, 1800 × 950 mm, 75 €, CAB-2"></textarea></label>
<button type="button" id="stock-ai">Rellenar con IA</button>
<small>Al pulsar, se envían la foto seleccionada y la nota a OpenAI. Revisa los datos antes de guardar.</small>
<div class="stock-main">
<label>Qué es<input name="descripcion" required minlength="2" maxlength="180" placeholder="Ej. Laminar 5+5"></label>
<label>Cuánto vale (€/ud.)<input type="number" step=".01" min="0" max="10000000" inputmode="decimal" name="valor_estimado"></label>
<label>Dónde está<input name="ubicacion" maxlength="40" placeholder="CAB-2"></label>
</div><div class="stock-actions">${["CAB-1", "CAB-2", "ALU-1", "EST-A1", "EST-A2"].map((v) => `<button type="button" data-location="${v}">${v}</button>`).join("")}</div>
<div class="stock-grid">
<label>Categoría<select name="categoria">${options(categories)}</select></label>
<label>Cantidad<input name="cantidad" type="number" value="1" min="1" max="100000" required></label>
<label>Medidas en<select name="unit"><option>mm</option><option>cm</option></select></label>
<label>Ancho<input name="ancho_mm" type="number" step="any" min=".01" inputmode="decimal"></label>
<label>Alto<input name="alto_mm" type="number" step="any" min=".01" inputmode="decimal"></label>
<label>Grosor o serie<input name="grosor_o_serie" maxlength="60"></label>
<label>Acabado o color<input name="acabado_color" maxlength="80"></label>
</div>
<div class="stock-actions"><button class="primary" type="submit">Guardar ficha</button><button type="button" id="stock-cancel">Cancelar</button></div>
</fieldset></form>
<p role="status" id="stock-status"></p>
<div class="stock-grid" id="stock-filter"><input type="search" aria-label="Buscar en stock" placeholder="Material, serie o ubicación"><select aria-label="Categoría"><option value="">Todas las categorías</option>${options(categories)}</select><select aria-label="Estado"><option value="">Todos los estados</option>${options(states)}</select><button id="stock-refresh">Actualizar</button></div>
<div id="stock-list"></div></section>`;
    const root = host.firstElementChild,
      $ = (s) => root.querySelector(s),
      form = $("#stock-form"),
      f = form.elements,
      status = $("#stock-status"),
      file = $("#stock-file"),
      preview = $("#stock-preview"),
      list = $("#stock-list"),
      filter = $("#stock-filter");
    let editing,
      blob,
      readUrl,
      previousUnit = "mm";
    f.unit.onchange = () => {
      const scale = previousUnit === "mm" ? 0.1 : 10;
      for (const el of [f.ancho_mm, f.alto_mm])
        if (el.value) el.value = Number((Number(el.value) * scale).toFixed(5));
      previousUnit = f.unit.value;
    };
    const busy = (b) => {
      form.querySelector("fieldset").disabled = b;
      $("#stock-new").disabled = b;
    };
    const error = (e) => (status.textContent = e.message);
    function open(i) {
      editing = i;
      form.reset();
      previousUnit = "mm";
      blob = readUrl = null;
      preview.hidden = true;
      preview.removeAttribute("src");
      form.hidden = false;
      status.textContent = "";
      form.querySelector("legend").textContent = i
        ? "Editar ficha"
        : "Nueva ficha";
      if (i)
        for (const [k, v] of Object.entries(i))
          if (f.namedItem(k)) f.namedItem(k).value = v ?? "";
      form.scrollIntoView({ block: "start" });
    }
    $("#stock-new").onclick = () => open();
    $("#stock-cancel").onclick = () => {
      form.hidden = true;
      status.textContent = "";
    };
    form.onclick = (e) => {
      if (e.target.dataset.location)
        f.ubicacion.value = e.target.dataset.location;
    };
    file.onchange = async () => {
      if (!file.files[0]) return;
      busy(true);
      blob = readUrl = null;
      preview.hidden = true;
      try {
        blob = await VSFiles.compressProductPhoto(file.files[0]);
        readUrl = await new Promise((ok, fail) => {
          const reader = new FileReader();
          reader.onload = () => ok(reader.result);
          reader.onerror = () => fail(reader.error);
          reader.readAsDataURL(blob);
        });
        preview.src = readUrl;
        preview.hidden = false;
        status.textContent = "";
      } catch (e) {
        error(e);
      } finally {
        busy(false);
      }
    };
    $("#stock-ai").onclick = async () => {
      busy(true);
      status.textContent = "Leyendo…";
      try {
        $("#stock-ai").after(status);
        const note = f.notas.value.trim();
        if (!note && !readUrl) throw Error("Añade una foto o una nota.");
        if (note.length > 300)
          throw Error("Reduce la nota a 300 caracteres para usar la IA.");
        const result = await VSAuth.json("/ai/leer-retal", "POST", {
          image: readUrl,
          note,
        });
        for (const [k, v] of Object.entries(result.fields)) {
          const el = f.namedItem(k);
          if (
            !el ||
            (el.value &&
              !(k === "categoria" || (k === "cantidad" && el.value === "1")))
          )
            continue;
          if (k === "categoria" && !categories.includes(v)) continue;
          el.value =
            (k === "ancho_mm" || k === "alto_mm") && f.unit.value === "cm"
              ? v / 10
              : v;
        }
        status.textContent =
          "Revisa la propuesta antes de guardar. " + result.avisos.join(" ");
      } catch (e) {
        status.textContent = e.message + " Puedes rellenar la ficha a mano.";
      } finally {
        busy(false);
      }
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      form.after(status);
      const data = Object.fromEntries(new FormData(form)),
        scale = data.unit === "cm" ? 10 : 1;
      delete data.unit;
      for (const k of ["ancho_mm", "alto_mm", "cantidad", "valor_estimado"])
        data[k] =
          data[k] === ""
            ? null
            : Number(data[k]) * (k.endsWith("_mm") ? scale : 1);
      busy(true);
      try {
        const result = editing
          ? await VSAuth.json(base + "/" + editing.id, "PATCH", {
              ...data,
              revision: editing.revision,
            })
          : await VSAuth.json(base, "POST", data);
        editing = result.item;
        if (blob) {
          try {
            await VSAuth.request(
              base + "/" + editing.id + "/photo?revision=" + editing.revision,
              {
                method: "PUT",
                body: blob,
                headers: { "Content-Type": blob.type },
              },
            );
          } catch (e) {
            throw Error(
              "Ficha guardada sin actualizar la foto. Vuelve a guardar para reintentarlo. " +
                e.message,
            );
          }
        }
        form.hidden = true;
        status.textContent = "Ficha guardada.";
        filter
          .querySelectorAll("input,select")
          .forEach((el) => (el.value = ""));
        await refresh();
      } catch (e) {
        error(e);
      } finally {
        busy(false);
      }
    };
    paint = () => {
      const [q, c, s] = filter.querySelectorAll("input,select"),
        norm = VSStockMatching.normalize;
      const visible = items.filter(
        (i) =>
          (!c.value || c.value === i.categoria) &&
          (!s.value || s.value === i.estado) &&
          norm(
            [
              i.descripcion,
              i.ubicacion,
              i.grosor_o_serie,
              i.acabado_color,
              i.notas,
            ].join(" "),
          ).includes(norm(q.value)),
      );
      list.replaceChildren();
      for (const i of visible) {
        const el = document.createElement("article");
        el.className = "panel";
        el.innerHTML = `<header><strong>${esc(i.ubicacion || "Sin ubicación")}</strong><small>${i.estado}</small></header><h3>${esc(i.descripcion)}</h3><span>${esc([i.categoria, size(i), i.grosor_o_serie, i.acabado_color].filter(Boolean).join(" · "))}</span><b>${i.cantidad} ud. · ${i.valor_estimado == null ? "Sin valorar" : currency(i.valor_estimado) + "/ud."}</b><small>${esc(i.notas)}</small>${actions(i)}<div class="stock-actions"><button type="button" data-edit>Editar</button>${button("delete", "Eliminar ficha")}</div>`;
        el.onclick = (e) =>
          e.target.closest("[data-edit]") ? open(i) : act(e, i);
        list.append(el);
      }
      if (!visible.length)
        list.textContent = items.length
          ? "Sin coincidencias."
          : "Todavía no hay fichas.";
    };
    filter.oninput = () => paint();
    $("#stock-refresh").onclick = () => {
      status.textContent = "";
      refresh().catch(error);
    };
    refresh().catch(error);
  }
  window.VSStock = {
    refresh,
    mount,
    watch,
    update: () => paint(),
    clear() {
      items = [];
      generation++;
      paint = () => {};
    },
  };
})();
