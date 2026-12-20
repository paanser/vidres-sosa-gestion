"use strict";
(() => {
  const V = window.VSQuoteVector;
  const modes = {
    fixed: "Fijo",
    turn_left: "Practicable · bisagra izq.",
    turn_right: "Practicable · bisagra der.",
    tilt_turn_left: "Oscilobatiente izq.",
    tilt_turn_right: "Oscilobatiente der.",
    tilt: "Abatible",
    slide_left: "Corredera ←",
    slide_right: "Corredera →",
  };
  const icons = {
    circle: "M12 2a10 10 0 1 0 .01 0",
    capsule: "M6 8a6 6 0 0 1 12 0v8a6 6 0 0 1-12 0Z",
    arch: "M3 22V11a9 9 0 0 1 18 0v11Z",
    rounded: "M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4Z",
    trapezoid: "M2 22V9L22 2V22Z",
    l_cut: "M2 22V10H11V2H22V22Z",
    chamfer: "M2 22V10L10 2H22V22Z",
    notch: "M2 22V2H9V9H15V2H22V22Z",
    alu_fixed: "M2 3H22V21H2ZM9 12H15M12 9V15",
    alu_sliding:
      "M1 4H23V20H1ZM12 4V20M3 12H10L7 9M10 12L7 15M21 12H14L17 9M14 12L17 15",
    alu_window: "M2 3H22V21H2ZM12 3V21M2 3L12 12L2 21",
    alu_door: "M5 22V2H19V22ZM5 17H19M15 12H18",
  };
  function open(line, options = {}) {
    const alu = line.kind === "aluminum",
      old = line.vectorSpec;
    const unit = VSMeasureInput.unit(),
      factor = { m: 1000, cm: 10, mm: 1 }[unit];
    let t =
      old?.template || options.template || (alu ? "alu_window" : "rounded");
    let width =
        old?.widthMm ||
        Math.round(Number(line.w) * 100) / 10 ||
        (alu ? 1200 : 800),
      height = old?.heightMm || Math.round(Number(line.h) * 100) / 10 || 1200;
    const dialog = document.createElement("dialog");
    dialog.id = "quote-vector-dialog";
    dialog.setAttribute("aria-labelledby", "qv-title");
    dialog.innerHTML = `<form novalidate>
 <header><h2 id="qv-title">Croquis técnico</h2><button type="button" data-cancel>Cerrar</button></header>
 <div class="qv-main"><div class="qv-preview"></div><div class="qv-controls">
 ${alu ? "<strong>Aluminio · vista interior</strong>" : '<div class="qv-chips"><button type="button" data-family="mirror">Espejo con forma</button><button type="button" data-family="glass">Cristal especial</button></div>'}
 <div class="qv-conflict" hidden></div><div class="qv-chips qv-templates"></div>
<strong>Medidas · ${unit}</strong><div class="qv-fields"></div><p class="qv-advice"></p><div class="qv-legend"></div>
${options.modeHint ? `<p>${options.modeHint}</p>` : ""}
 ${!alu && !Number(line.shape) ? '<p class="muted">Recuerda revisar el recargo por forma o puntas romas en la partida.</p>' : ""}
 </div></div><div id="qv-error" role="alert"></div>
 <footer><button type="button" data-cancel>Cancelar</button>${old ? '<button type="button" data-remove-vector>Quitar croquis</button>' : ""}<button class="primary" type="submit">Aplicar a la partida</button></footer></form>`;
    const $ = (sel) => dialog.querySelector(sel);
    const fields = $(".qv-fields"),
      preview = $(".qv-preview"),
      error = $("[role=alert]");
    const submit = $('[type="submit"]'),
      conflict = $(".qv-conflict");
    const drafts = new Map();
    const fmt = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
    if (options.conflict) {
      conflict.hidden = false;
      conflict.innerHTML = `<strong>Las medidas no coinciden · ancho × alto</strong><button type="button" data-size="line">Usar medidas de la partida · ${fmt(line.w * 10)} × ${fmt(line.h * 10)} mm</button><button type="button" data-size="saved">Restaurar las del croquis · ${fmt(width)} × ${fmt(height)} mm</button>`;
    }
    const num = (key, label, value) =>
      `<label>${label} (${unit})<input data-qv="${key}" inputmode="decimal" value="${Number((value / factor).toFixed(5))}"></label>`;
    const choice = (key, label, values, current) =>
      `<label class="qv-wide">${label}<select data-option="${key}">${Object.entries(
        values,
      )
        .map(
          ([v, name]) =>
            `<option value="${v}" ${v === String(current) ? "selected" : ""}>${name}</option>`,
        )
        .join("")}</select></label>`;
    const segments = (key, label, values, current) =>
      `<div class="qv-wide">${label}<div class="qv-chips">${Object.entries(
        values,
      )
        .map(
          ([v, name]) =>
            `<button type="button" ${key === "corner" ? 'aria-label="' + { TL: "Superior izquierda", TR: "Superior derecha", BL: "Inferior izquierda", BR: "Inferior derecha" }[v] + '"' : ""} data-option="${key}" value="${v}" aria-pressed="${v === String(current)}">${name}</button>`,
        )
        .join("")}</div></div>`;
    const option = (key) =>
      fields.querySelector(
        `select[data-option="${key}"],button[data-option="${key}"][aria-pressed=true]`,
      )?.value;
    function read(key) {
      const el = fields.querySelector('[data-qv="' + key + '"]');
      if (!el) return 0;
      const raw = el.value.trim().replace(",", ".");
      if (!/^\d+(?:\.\d+)?$/.test(raw)) return NaN;
      const n = Number(raw) * factor;
      return Math.abs(n * 10 - Math.round(n * 10)) < 1e-6
        ? Math.round(n * 10) / 10
        : NaN;
    }
    function render(p = {}, saved = null) {
      const family = V.TEMPLATES[t][0];
      dialog
        .querySelectorAll("[data-family]")
        .forEach((b) =>
          b.setAttribute("aria-pressed", b.dataset.family === family),
        );
      $(".qv-templates").innerHTML = Object.entries(V.TEMPLATES)
        .filter(([, v]) => v[0] === family)
        .map(
          ([key, [, label]]) =>
            `<button type="button" data-template="${key}" aria-pressed="${key === t}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="${icons[key]}"/></svg>${label}</button>`,
        )
        .join("");
      const roof = t === "trapezoid" && p.slopeMode !== "top_base";
      let html = num(
        "w",
        t === "circle"
          ? "Diámetro"
          : t === "trapezoid"
            ? "Base inferior"
            : "Ancho",
        width,
      );
      if (t !== "circle" && !roof)
        html += num("h", alu ? "Alto marco" : "Alto", height);
      const quarter = (n) => Math.max(0.1, Math.floor(n / 4));
      if (t === "arch") {
        html += choice(
          "archMode",
          "Arco",
          { semicircle: "Medio punto", segmental: "Rebajado" },
          p.archMode,
        );
        if (p.archMode === "segmental")
          html += num(
            "spring",
            "Arranque",
            p.springHeightMm ?? height - quarter(width),
          );
      }
      if (t === "rounded") {
        html += choice(
          "uniform",
          "Radios",
          { yes: "Un radio común", no: "Por esquina" },
          p.uniform === false ? "no" : "yes",
        );
        const names = {
          TL: "Superior izq.",
          TR: "Superior der.",
          BL: "Inferior izq.",
          BR: "Inferior der.",
        };
        for (const c of Object.keys(names)) {
          html += num(
            "r" + c,
            p.uniform === false ? names[c] : "Radio",
            p["r" + c] ?? Math.min(30, quarter(Math.min(width, height))),
          );
          if (p.uniform !== false) break;
        }
      }
      if (t === "trapezoid") {
        html += choice(
          "slopeMode",
          "Forma",
          { roof: "Techo inclinado", top_base: "Base superior menor" },
          p.slopeMode,
        );
        html += roof
          ? num(
              "left",
              "Alto izq.",
              p.leftHeightMm ?? Math.round(height * 0.7),
            ) + num("right", "Alto der.", p.rightHeightMm ?? height)
          : num(
              "top",
              "Base superior",
              p.topWidthMm ?? Math.round(width * 0.7),
            ) +
            choice(
              "align",
              "Alineación",
              { left: "Izquierda", center: "Centrada", right: "Derecha" },
              p.align || "center",
            );
      }
      if (t === "l_cut" || t === "chamfer") {
        html += segments(
          "corner",
          "Esquina",
          { TL: "↖", TR: "↗", BL: "↙", BR: "↘" },
          p.corner || "TL",
        );
        html +=
          num("x", "Recorte X", p.cutWidthMm ?? p.cutXMm ?? quarter(width)) +
          num("y", "Recorte Y", p.cutHeightMm ?? p.cutYMm ?? quarter(height));
      }
      if (t === "notch") {
        html += segments(
          "edge",
          "Borde",
          {
            top: "Superior",
            right: "Derecho",
            bottom: "Inferior",
            left: "Izquierdo",
          },
          p.edge || "top",
        );
        html +=
          num("offset", "Inicio", p.offsetMm ?? quarter(width)) +
          num("mouth", "Boca", p.notchWidthMm ?? quarter(width)) +
          num("depth", "Fondo", p.notchDepthMm ?? quarter(height)) +
          '<small class="qv-wide">Inicio desde la izquierda o desde arriba en bordes verticales.</small>';
      }
      if (alu) {
        const fixed = t === "alu_fixed",
          sliding = t === "alu_sliding";
        const n = p.leaves ?? (t === "alu_door" || fixed ? 1 : 2);
        const door = t === "alu_door",
          color = V.frameColor(p);
        if (door)
          html +=
            segments(
              "sandwich",
              "Fijo sándwich abajo",
              { off: "Sin sándwich", on: "Con panel sándwich" },
              p.doorPanelMm ? "on" : "off",
            ) +
            '<div class="qv-wide qv-panel" ' +
            (p.doorPanelMm ? "" : "hidden") +
            ">" +
            num(
              "panel",
              "Alto panel sándwich",
              p.doorPanelMm || Math.min(900, Math.floor(height * 0.75)),
            ) +
            "</div>";
        else
          html +=
            segments(
              "shutter",
              "Cajón de persiana",
              { off: "Sin cajón", on: "Con cajón" },
              p.shutterBoxMm ? "on" : "off",
            ) +
            '<div class="qv-wide qv-box" ' +
            (p.shutterBoxMm ? "" : "hidden") +
            ">" +
            num("shutterBoxMm", "Alto cajón", p.shutterBoxMm || 150) +
            '<div class="qv-chips">' +
            [150, 180, 200, 300]
              .map(
                (mm) =>
                  '<button type="button" data-preset="' +
                  mm +
                  '">' +
                  String(mm / factor).replace(".", ",") +
                  " " +
                  unit +
                  "</button>",
              )
              .join("") +
            "</div></div>";
        html +=
          '<details class="qv-wide qv-palette" open><summary>Color y acabado</summary><div class="qv-group">';
        html +=
          '<div class="qv-wide"><strong>Color del marco · Cortizo / Exlabesa</strong><div class="qv-chips qv-colors">' +
          ["ral_9016", "ral_7016", "ral_9005", "ral_9006", "madera_roble"]
            .map((id) => {
              const c = V.frameColor({ frameColor: id });
              return (
                '<button type="button" data-color="' +
                id +
                '"><i style="background:' +
                c.hex +
                '"></i>' +
                (c.code === "Madera" ? c.name : c.code) +
                "</button>"
              );
            })
            .join("") +
          "</div></div>" +
          choice(
            "color",
            '<span><i class="qv-swatch"></i> Carta completa</span>',
            Object.fromEntries(
              V.ALU_COLORS.map((c) => [c.id, c.code + " · " + c.name]),
            ),
            color.id,
          ) +
          choice(
            "finish",
            "Acabado",
            { "": "Sin especificar", ...V.FINISHES },
            p.frameFinish,
          );
        html +=
          '</div></details><details class="qv-wide qv-leaves" open><summary>Hojas y fijos</summary><div class="qv-group">';
        html +=
          segments(
            "leaves",
            fixed ? "Paños fijos" : "Hojas",
            sliding ? { 2: "2", 3: "3" } : { 1: "1", 2: "2", 3: "3" },
            n,
          ) +
          num("transom", "Superior", p.topTransom?.heightMm ?? 0) +
          choice(
            "transomMode",
            "Montante superior",
            { fixed: "Fijo", tilt: "Abatible" },
            p.topTransom?.opening,
          ) +
          num("left", "Fijo izq.", p.leftFixedMm ?? 0) +
          num("right", "Fijo der.", p.rightFixedMm ?? 0) +
          (t === "alu_door"
            ? ""
            : num("bottom", "Fijo inferior", p.bottomFixedMm ?? 0));
        html += choice(
          "split",
          "Anchos de hoja",
          { equal: "Reparto uniforme", custom: "Medidas individuales" },
          p.leafWidthsMm ? "custom" : "equal",
        );
        for (let i = 0; i < n; i++) {
          if (!fixed)
            html += choice(
              "open" + i,
              "Hoja " + (i + 1),
              sliding
                ? {
                    slide_right: modes.slide_right,
                    slide_left: modes.slide_left,
                    ...modes,
                  }
                : modes,
              p.leafOpenings?.[i] ||
                (sliding
                  ? i % 2
                    ? "slide_left"
                    : "slide_right"
                  : i % 2
                    ? t === "alu_window"
                      ? "tilt_turn_right"
                      : "turn_right"
                    : "turn_left"),
            );
          if (p.leafWidthsMm)
            html += num("leaf" + i, "Ancho " + (i + 1), p.leafWidthsMm[i]);
        }
      }
      fields.innerHTML =
        html +
        (alu ? '<small class="qv-wide qv-sum"></small></div></details>' : "");
      if (alu) fields.append($(".qv-palette"));
      if (saved) {
        fields.replaceChildren(...saved);
        if (alu) {
          $('[data-option="color"]').value = p.frameColor;
          $('[data-option="finish"]').value = p.frameFinish || "";
        }
      }
      update();
    }
    function spec() {
      const w = read("w"),
        h = t === "circle" ? w : read("h");
      const s = {
        v: 1,
        family: V.TEMPLATES[t][0],
        template: t,
        widthMm: w,
        heightMm: h,
        overrides: null,
      };
      let p = {};
      if (t === "circle") p = { diameterMm: w };
      if (t === "capsule")
        p = { orientation: h >= w ? "vertical" : "horizontal" };
      if (t === "arch")
        p = {
          archMode: option("archMode"),
          springHeightMm:
            option("archMode") === "segmental"
              ? read("spring")
              : Math.round((h - w / 2) * 10) / 10,
        };
      if (t === "rounded") {
        p.uniform = option("uniform") === "yes";
        for (const k of ["rTL", "rTR", "rBR", "rBL"])
          p[k] = read(p.uniform ? "rTL" : k);
      }
      if (t === "trapezoid") {
        const slopeMode = option("slopeMode"),
          roof = slopeMode === "roof";
        p = {
          slopeMode,
          bottomWidthMm: w,
          topWidthMm: roof ? w : read("top"),
          leftHeightMm: roof ? read("left") : h,
          rightHeightMm: roof ? read("right") : h,
          align: option("align") || "center",
        };
        s.heightMm = Math.max(p.leftHeightMm, p.rightHeightMm);
      }
      if (t === "l_cut")
        p = {
          corner: option("corner"),
          cutWidthMm: read("x"),
          cutHeightMm: read("y"),
        };
      if (t === "chamfer")
        p = { corner: option("corner"), cutXMm: read("x"), cutYMm: read("y") };
      if (t === "notch")
        p = {
          edge: option("edge"),
          offsetMm: read("offset"),
          notchWidthMm: read("mouth"),
          notchDepthMm: read("depth"),
        };
      if (alu) {
        const leaves = Number(option("leaves")),
          each = (fn) => Array.from({ length: leaves }, (_, i) => fn(i));
        p = {
          leaves,
          shutterBoxMm:
            option("shutter") === "on" ? read("shutterBoxMm") || NaN : 0,
          leafOpenings: each((i) =>
            t === "alu_fixed" ? "fixed" : option("open" + i),
          ),
          leafWidthsMm:
            option("split") === "custom" ? each((i) => read("leaf" + i)) : null,
          topTransom: {
            heightMm: read("transom"),
            opening: option("transomMode"),
          },
          leftFixedMm: read("left"),
          rightFixedMm: read("right"),
          bottomFixedMm: read("bottom"),
          doorPanelMm: option("sandwich") === "on" ? read("panel") || NaN : 0,
          frameColor: option("color"),
          ...(option("finish") ? { frameFinish: option("finish") } : {}),
        };
      }
      return { ...s, params: p };
    }
    function update() {
      const s = spec();
      if (alu) {
        $(".qv-swatch").style.background = V.frameColor(s.params).hex;
        fields
          .querySelectorAll("[data-color]")
          .forEach((b) =>
            b.setAttribute(
              "aria-pressed",
              b.dataset.color === s.params.frameColor,
            ),
          );
      }
      if (s.widthMm > 0 && Number.isFinite(s.widthMm)) width = s.widthMm;
      if (s.heightMm > 0 && Number.isFinite(s.heightMm) && t !== "circle")
        height = s.heightMm;
      const active = dialog.ownerDocument.activeElement;
      const p = s.params;
      const warning = $(".qv-advice");
      warning.textContent = "";
      if (alu) {
        $(".qv-leaves summary").textContent =
          "Hojas y fijos · " +
          p.leaves +
          " " +
          (p.leaves === 1 ? "hoja" : "hojas");
        $(".qv-palette summary").textContent =
          "Color y acabado · " +
          V.frameColor(p).code +
          " " +
          V.frameColor(p).name +
          (p.frameFinish ? " · " + V.FINISHES[p.frameFinish] : "");
        const room = s.widthMm - p.leftFixedMm - p.rightFixedMm;
        const sum = p.leafWidthsMm?.reduce((a, b) => a + b, 0);
        $(".qv-sum").textContent = p.leafWidthsMm
          ? "Anchos manuales · Hueco " +
            fmt(room) +
            " · Suma " +
            fmt(sum) +
            " · Diferencia " +
            fmt(room - sum) +
            " mm. Revisa el reparto al cambiar el número de hojas."
          : "";
        if (
          t === "alu_sliding" &&
          p.leafOpenings.every((v) => !v.startsWith("slide"))
        )
          warning.textContent =
            "Corredera sin hojas deslizantes. Revisa las aperturas.";
      }
      if (
        t === "notch" &&
        (!p.offsetMm ||
          p.offsetMm + p.notchWidthMm >=
            (["left", "right"].includes(p.edge) ? s.heightMm : s.widthMm))
      )
        warning.textContent =
          "El cajeado alcanza una esquina. Reduce la boca o utiliza la escuadra L.";
      fields.querySelectorAll("[aria-invalid]").forEach((el) => {
        el.removeAttribute("aria-invalid");
        el.removeAttribute("aria-describedby");
      });
      submit.disabled = true;
      try {
        if (
          t === "arch" &&
          p.archMode === "semicircle" &&
          Math.round(s.widthMm * 10) % 2
        )
          throw Error(
            "Para medio punto usa " +
              fmt(s.widthMm - 0.1) +
              " o " +
              fmt(s.widthMm + 0.1) +
              " mm de ancho, o elige Rebajado.",
          );
        const scene = V.compile(s);
        const title =
          V.TEMPLATES[t][1] +
          " · ancho × alto " +
          fmt(s.widthMm) +
          " × " +
          fmt(s.heightMm) +
          " mm";
        $(".qv-legend").textContent = scene.legend.join(" · ");
        preview.innerHTML =
          V.toSvg(scene, { title }) +
          "<strong>Ancho × alto · " +
          s.widthMm +
          " × " +
          s.heightMm +
          " mm" +
          (s.params.shutterBoxMm
            ? "<br>Marco " +
              s.heightMm +
              " + cajón " +
              s.params.shutterBoxMm +
              " = " +
              Math.round((s.heightMm + s.params.shutterBoxMm) * 10) / 10 +
              " mm en total"
            : "") +
          `</strong>${p.doorPanelMm ? "<small>Panel sándwich</small>" : ""}<button type="button" data-zoom aria-pressed="${preview.classList.contains("expanded")}">${preview.classList.contains("expanded") ? "Reducir" : "Ampliar"}</button>`;
        preview.classList.remove("stale");
        options.checkSize?.(s);
        error.textContent = conflict.hidden
          ? ""
          : "Elige las medidas que deseas aplicar.";
        submit.disabled = !conflict.hidden;
        return conflict.hidden ? s : null;
      } catch (e) {
        error.textContent = e.message;
        preview.classList.add("stale");
        const invalid =
          [...fields.querySelectorAll("input")].find(
            (el) =>
              !el.closest("[hidden]") && !Number.isFinite(read(el.dataset.qv)),
          ) || (active?.matches("[data-qv]") ? active : $('[data-qv="w"]'));
        invalid?.setAttribute("aria-invalid", "true");
        invalid?.setAttribute("aria-describedby", "qv-error");
        return null;
      }
    }
    function change(key) {
      const p = spec().params;
      const previous = new Map(
        [...fields.querySelectorAll("[data-qv]")].map((el) => [
          el.dataset.qv,
          el.value,
        ]),
      );
      function rebuild() {
        const closed = [...fields.querySelectorAll("details:not([open])")].map(
          (el) => el.classList[1],
        );
        render(p);
        for (const el of fields.querySelectorAll("[data-qv]"))
          if (previous.has(el.dataset.qv))
            el.value = previous.get(el.dataset.qv);
        closed.forEach((cls) => ($("." + cls).open = false));
        update();
        fields
          .querySelector(
            'select[data-option="' +
              key +
              '"],button[data-option="' +
              key +
              '"][aria-pressed=true]',
          )
          ?.focus({ preventScroll: true });
      }
      if (key === "sandwich")
        $(".qv-panel").hidden = option("sandwich") === "off";
      if (key === "shutter") $(".qv-box").hidden = option("shutter") === "off";
      if (key === "uniform" && !p.uniform) p.rTR = p.rBL = p.rBR = p.rTL;
      if (key === "leaves" || key === "split") {
        if (p.leafWidthsMm) {
          const tenths = Math.round(
            (width - p.leftFixedMm - p.rightFixedMm) * 10,
          );
          p.leafWidthsMm = p.leafOpenings.map(
            (_, i) =>
              (Math.round((tenths * (i + 1)) / p.leaves) -
                Math.round((tenths * i) / p.leaves)) /
              10,
          );
        }
        rebuild();
      } else if (["archMode", "slopeMode", "uniform"].includes(key)) {
        delete p.springHeightMm;
        delete p.topWidthMm;
        delete p.leftHeightMm;
        delete p.rightHeightMm;
        rebuild();
      } else update();
    }
    return new Promise((resolve) => {
      let result = null;
      dialog.onclose = () => {
        dialog.remove();
        resolve(result);
      };
      dialog.onclick = (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.hasAttribute("data-zoom")) {
          const on = preview.classList.toggle("expanded");
          b.textContent = on ? "Reducir" : "Ampliar";
          b.setAttribute("aria-pressed", on);
          return;
        }
        if (b.dataset.size) {
          conflict.hidden = true;
          fields.inert = false;
          if (b.dataset.size === "line") {
            width = Math.round(Number(line.w) * 100) / 10;
            height = Math.round(Number(line.h) * 100) / 10;
            const params = { ...old.params };
            if (t === "trapezoid" && params.slopeMode === "roof") {
              if (params.leftHeightMm > params.rightHeightMm)
                params.leftHeightMm = height;
              else params.rightHeightMm = height;
            }
            render(params);
            if (t === "circle" && width !== height) {
              const field = $('[data-qv="w"]');
              field.value = "";
              field.focus();
              update();
              error.textContent =
                "El círculo necesita un único diámetro. Indícalo para ambas medidas.";
            }
          } else render(old.params);
          return;
        }
        if (b.hasAttribute("data-cancel")) dialog.close();
        if (b.hasAttribute("data-remove-vector")) {
          result = { vectorSpec: null };
          dialog.close();
        }
        if (!conflict.hidden) return;
        if (b.dataset.family === V.TEMPLATES[t][0]) return;
        if (b.dataset.template || b.dataset.family) {
          const next =
            b.dataset.template ||
            (b.dataset.family === "glass" ? "l_cut" : "rounded");
          if (next !== t) {
            const { shutterBoxMm, frameColor, frameFinish } = spec().params;
            drafts.set(t, [...fields.children]);
            t = next;
            render({ shutterBoxMm, frameColor, frameFinish }, drafts.get(t));
            $('[data-template="' + t + '"]').focus({ preventScroll: true });
          }
        }
        if (b.dataset.color) {
          $('[data-option="color"]').value = b.dataset.color;
          update();
        }
        if (b.dataset.preset) {
          $('[data-qv="shutterBoxMm"]').value =
            Number(b.dataset.preset) / factor;
          update();
        }
        if (b.dataset.option) {
          if (b.getAttribute("aria-pressed") === "true") return;
          for (const btn of b.parentElement.children)
            btn.setAttribute("aria-pressed", btn === b);
          change(b.dataset.option);
        }
      };
      fields.oninput = (e) => {
        if (e.target.matches("input")) update();
      };
      fields.onchange = (e) => {
        if (e.target.matches("select")) change(e.target.dataset.option);
      };
      $("form").onsubmit = (e) => {
        e.preventDefault();
        const vectorSpec = update();
        if (vectorSpec) {
          result = { vectorSpec, ...V.boundingBoxCm(vectorSpec) };
          dialog.close();
        }
      };
      document.body.append(dialog);
      render(old?.params);
      if (!conflict.hidden) fields.inert = true;
      dialog.showModal();
    });
  }
  window.VSQuoteVectorUI = { open };
})();
