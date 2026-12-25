"use strict";
(() => {
  const { esc, num, priceError, materialCategories } = VSUtils;
  const {
    normalizeProduct,
    supplierName,
    cheapest,
    defaultOffer,
    offerPricing,
    profitAtSalePrice,
  } = VSMaterialCatalog;
  const { preciosMateriales: key, configuracion: configKey } = VSStorage.keys;
  const products = () => VSStorage.read(key, []).map(normalizeProduct);
  const config = () => VSStorage.read(configKey, {});
  const sorted = (values) =>
    [...new Set(values.filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "es"),
    );
  const categories = (items) =>
    sorted([
      ...(config().materialCategories ?? materialCategories),
      ...items.map((item) => item.category),
    ]);
  const supplierRecords = () => VSStorage.read(VSStorage.keys.proveedores, []);
  const supplierKey = (name) => name.trim().toLocaleLowerCase("es");
  function suppliers(items = products(), records = supplierRecords()) {
    const directory = new Map(
      records.map((record) => [
        supplierKey(record.name),
        { ...record, count: 0 },
      ]),
    );
    const namesById = new Map(
      records.map((record) => [record.id, record.name]),
    );
    for (const product of items) {
      const names = new Map(
        product.offers.map((offer) => {
          const name = namesById.get(offer.supplierId) || supplierName(offer);
          return [supplierKey(name), name];
        }),
      );
      for (const [key, name] of names) {
        if (!key) continue;
        if (!directory.has(key)) directory.set(key, { name, count: 0 });
        directory.get(key).count++;
      }
    }
    const aramar = VSAramarCatalog.supplier(records);
    const keyAramar = supplierKey(aramar.name);
    if (!directory.has(keyAramar))
      directory.set(keyAramar, { ...aramar, count: 0 });
    directory.get(keyAramar).count +=
      5371 -
      items.filter(
        (p) =>
          p.id.startsWith("aramar-") &&
          p.offers.some(
            (o) =>
              supplierKey(namesById.get(o.supplierId) || supplierName(o)) ===
              keyAramar,
          ),
      ).length;
    return [...directory.values()].sort((a, b) =>
      a.name.localeCompare(b.name, "es"),
    );
  }
  const searchKey = (value) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es");
  const existingName = (list, value) =>
    list.find((name) => searchKey(name) === searchKey(value)) || value;
  const dateToday = () => new Date().toLocaleDateString("en-CA");
  const decimalInput = (name, value = "", required = false) =>
    `<input name="${name}" type="text" inputmode="decimal" data-price-input value="${esc(value)}" ${required ? "required" : ""}>`;
  const textInput = (name, length, value = "", required = false, list = "") =>
    `<input name="${name}" maxlength="${length}" value="${esc(value)}" ${list ? `list="${list}" autocomplete="off"` : ""} ${required ? 'required pattern=".*\\S.*"' : ""}>`;
  const options = (values) =>
    values.map((value) => `<option value="${esc(value)}"></option>`).join("");
  const inputValue = (form, name) => form.elements[name].value.trim();
  const priceLabelText = (discounted) =>
    discounted
      ? "Precio de tarifa antes del descuento (€ sin IVA)"
      : "Precio de compra (€ sin IVA)";
  const offerFields = (supplierList, offer = {}) =>
    `<label>Proveedor${textInput("supplier", 200, offer.id ? supplierLabel(offer) : "", true, supplierList)}</label>
     <label><span data-purchase-price-label>${priceLabelText(offer.discountPercent != null)}</span>${decimalInput("price", offer.priceInputMode === "net" ? offer.price : (offer.listPrice ?? offer.price), true)}</label>`;
  const discountFields = (offer = {}) =>
    `<label class="material-discount-check"><input type="checkbox" name="hasDiscount" ${offer.discountPercent != null ? "checked" : ""}> Tengo descuento de proveedor</label>
     <div class="quote-fields" data-discount-fields hidden>
       <label>Precio introducido<select name="priceInputMode"><option value="list">Tarifa antes del descuento</option><option value="net" ${offer.priceInputMode === "net" ? "selected" : ""}>Coste neto tras el descuento</option></select></label>
       <label>Descuento del proveedor (%)${decimalInput("discountPercent", offer.discountPercent)}</label>
     </div>
     <div class="material-price-preview" data-price-preview role="status" hidden></div>`;
  const offerOptions = (offer = {}) =>
    `<label>Fecha de compra<input type="date" name="date" value="${esc(offer.date ?? dateToday())}"></label>
     <label>Referencia del proveedor${textInput("offerReference", 200, offer.reference)}</label>`;
  function lists(prefix, items) {
    return [
      ["categories", categories(items)],
      ["suppliers", suppliers(items).map((supplier) => supplier.name)],
      [
        "units",
        sorted([
          "ud",
          "m",
          "barra",
          "kg",
          "juego",
          "litro",
          ...items.map((item) => item.unit),
        ]),
      ],
    ]
      .map(
        ([name, values]) =>
          `<datalist id="${prefix}-${name}">${options(values)}</datalist>`,
      )
      .join("");
  }
  function bindLists(host, prefix) {
    const refresh = () => {
      host.querySelector("[data-material-lists]").innerHTML = lists(
        prefix,
        products(),
      );
    };
    refresh();
    return refresh;
  }
  function readOfferPricing(form, mode = form.elements.priceInputMode.value) {
    const read = (field) => {
      const raw = inputValue(form, field);
      if (!raw || priceError(raw))
        throw Error("Introduce un precio y un descuento válidos.");
      const decimal = raw.includes(",") ? raw.split(",")[1] : raw.split(".")[1];
      if (decimal && /[1-9]/.test(decimal.slice(6)))
        throw Error("Introduce un máximo de seis decimales.");
      return num(raw);
    };
    return offerPricing(
      read("price"),
      form.elements.hasDiscount.checked ? read("discountPercent") : null,
      mode,
    );
  }
  function readOffer(form, items) {
    const input = inputValue(form, "supplier");
    const record = suppliers(items).find(
      (entry) => supplierKey(entry.name) === supplierKey(input),
    );
    const supplier = record?.name || input;
    const prices = readOfferPricing(form);
    return {
      id: crypto.randomUUID(),
      supplier,
      ...(record?.id ? { supplierId: record.id } : {}),
      listPrice: undefined,
      discountPercent: undefined,
      priceInputMode: undefined,
      ...prices,
      date: inputValue(form, "date"),
      reference: inputValue(form, "offerReference"),
    };
  }
  const updateProducts = (change) =>
    VSStorage.updateValues((state) => {
      const existing = new Map(
        (state[key] || []).map((item) => [item.id, item]),
      );
      const items = [...existing.values()].map(normalizeProduct);
      const before = new Map(
        items.map((item) => [item.id, JSON.stringify(item)]),
      );
      change(items, state);
      state[key] = items.map((item) =>
        before.get(item.id) === JSON.stringify(item)
          ? existing.get(item.id)
          : item,
      );
    });
  function productFields(prefix, product = { unit: "ud" }) {
    return `<label>Nombre del producto${textInput("name", 200, product.name, true)}</label>
      <label>Categoría${textInput("category", 100, product.category, true, prefix + "-categories")}</label>
      <label>Unidad de compra${textInput("unit", 30, product.unit, true, prefix + "-units")}</label>`;
  }
  function productOptions(product = {}) {
    return `<label>Referencia del producto${textInput("reference", 200, product.reference)}</label>
      <label>Largo de barra (m)${decimalInput("barLength", product.barLength)}</label>`;
  }
  const salePriceField = (product = {}) =>
    `<label>Precio de venta al cliente (€ sin IVA)${decimalInput("salePrice", product.salePrice)}<small class="muted">Opcional. Con descuento, la tarifa se usa como referencia si lo dejas vacío.</small></label>`;
  function readProduct(form, items) {
    const sale = inputValue(form, "salePrice");
    if (num(sale) > 1e12) throw Error("Introduce un precio de venta válido.");
    return {
      name: inputValue(form, "name"),
      category: existingName(categories(items), inputValue(form, "category")),
      unit: inputValue(form, "unit").toLocaleLowerCase("es"),
      reference: inputValue(form, "reference"),
      barLength: num(inputValue(form, "barLength")) || undefined,
      salePrice: sale === "" ? undefined : num(sale),
    };
  }
  function bindQuickProduct(host, { prefix, onSave, keepOpen = false }) {
    host.innerHTML = `<form class="material-form">
      <div class="quote-fields">
        ${productFields(prefix)}
        ${offerFields(prefix + "-suppliers")}
      </div>
      ${discountFields()}
      <details><summary>Más opciones</summary><div class="quote-fields">
        ${productOptions()}
        ${offerOptions()}
        ${salePriceField()}
      </div></details>
      <div class="material-actions">
        <button type="submit" class="primary">${keepOpen ? "Guardar y añadir otro" : "Guardar y preparar partida"}</button>
      </div>
      <div data-material-lists></div>
    </form>`;
    const form = host.querySelector("form");
    bindOfferPricing(form);
    const refresh = bindLists(host, prefix);
    form.addEventListener(
      "submit",
      VSForms.guard(async () => {
        let product;
        await updateProducts((items) => {
          product = {
            id: crypto.randomUUID(),
            ...readProduct(form, items),
            offers: [readOffer(form, items)],
          };
          items.push(product);
        });
        form.reset();
        form.elements.category.value = product.category;
        form.elements.supplier.value = product.offers[0].supplier;
        form.elements.date.value = dateToday();
        form.querySelector("details").open = false;
        refresh();
        if (keepOpen) form.elements.name.focus();
        onSave(product);
      }),
    );
    return form;
  }
  function dateLabel(date) {
    if (!date) return "Sin fecha";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    if (date === dateToday()) return "Hoy";
    const timestamp = Date.parse(date);
    if (!Number.isFinite(timestamp)) return date;
    const days = Math.round((Date.parse(dateToday()) - timestamp) / 86400000);
    const [value, unit] =
      Math.abs(days) < 30
        ? [days, "day"]
        : Math.abs(days) < 365
          ? [Math.trunc(days / 30), "month"]
          : [Math.trunc(days / 365), "year"];
    return (
      new Intl.RelativeTimeFormat("es", { numeric: "always" }).format(
        -value,
        unit,
      ) +
      " · " +
      date.split("-").reverse().join("/")
    );
  }
  const supplierLabel = (offer) =>
    (offer.supplierId &&
      supplierRecords().find((record) => record.id === offer.supplierId)
        ?.name) ||
    supplierName(offer) ||
    "Sin proveedor";
  const unitPriceFormat = new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 6,
  });
  const priceLabel = (product, offer) =>
    `${unitPriceFormat.format(num(offer.price))}/${product.unit}`;
  const percentFormat = new Intl.NumberFormat("es-ES", {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const percentage = (value) => percentFormat.format(value / 100);
  const validPrice = (value) =>
    Boolean(value && !priceError(value) && num(value) <= 1e12);
  function pricingSummary(offer, salePrice) {
    const discounted = offer.discountPercent != null;
    const sale = salePrice ?? offer.listPrice;
    const cost = Number(offer.price);
    const figures = [];
    if (discounted) {
      figures.push(
        ["Precio de tarifa", unitPriceFormat.format(Number(offer.listPrice))],
        ["Tu descuento", percentage(Number(offer.discountPercent))],
      );
    }
    figures.push(["Tu coste de compra", unitPriceFormat.format(cost)]);
    if (sale != null) {
      const { profit, marginPercent } = profitAtSalePrice(cost, Number(sale));
      figures.push(
        [
          salePrice == null
            ? "Venta de referencia (tarifa)"
            : "Venta al cliente",
          unitPriceFormat.format(Number(sale)),
        ],
        ["Beneficio bruto", unitPriceFormat.format(profit)],
        [
          "Margen sobre la venta",
          marginPercent == null
            ? "Sin margen calculable"
            : percentage(marginPercent),
        ],
      );
    }
    return `<dl class="material-price-summary">${figures
      .map(
        ([label, amount]) =>
          `<div><dt>${esc(label)}</dt><dd>${esc(amount)}</dd></div>`,
      )
      .join("")}</dl>`;
  }
  function bindOfferPricing(form, salePrice) {
    const {
      hasDiscount,
      price,
      discountPercent,
      priceInputMode,
      salePrice: sale,
    } = form.elements;
    const fields = form.querySelector("[data-discount-fields]");
    const label = form.querySelector("[data-purchase-price-label]");
    const preview = form.querySelector("[data-price-preview]");
    const update = () => {
      const discounted = hasDiscount.checked;
      fields.hidden = discountPercent.disabled = !discounted;
      discountPercent.required = discounted;
      discountPercent.toggleAttribute("data-price-input", discounted);
      label.textContent =
        discounted && priceInputMode.value === "net"
          ? "Coste neto de compra (€ sin IVA)"
          : priceLabelText(discounted);
      const priceValue = price.value.trim();
      const discountValue = discountPercent.value.trim();
      const saleValue = sale?.value.trim();
      const saleValid = validPrice(saleValue);
      const valid =
        (discounted || saleValid || salePrice != null) &&
        validPrice(priceValue) &&
        (!discounted ||
          (validPrice(discountValue) && num(discountValue) <= 100));
      preview.hidden = !valid;
      if (!valid) {
        preview.replaceChildren();
        return;
      }
      let offer;
      try {
        offer = readOfferPricing(form);
      } catch (error) {
        preview.textContent = error.message;
        return;
      }
      preview.innerHTML = pricingSummary(
        offer,
        saleValid ? num(saleValue) : salePrice,
      );
    };
    for (const input of [price, discountPercent, sale])
      input?.addEventListener("input", update);
    let previousMode = priceInputMode.value;
    priceInputMode.addEventListener("change", () => {
      try {
        const previous = readOfferPricing(form, previousMode);
        if (priceInputMode.value !== "net" || previous.discountPercent < 100)
          price.value = String(
            priceInputMode.value === "net"
              ? previous.price
              : previous.listPrice,
          ).replace(".", ",");
      } catch {
        // Mantiene la entrada incompleta para que pueda corregirse.
      }
      previousMode = priceInputMode.value;
      update();
    });
    hasDiscount.addEventListener("change", update);
    form.addEventListener("reset", () =>
      queueMicrotask(() => {
        previousMode = priceInputMode.value;
        update();
      }),
    );
    update();
  }
  function bindSalePricing(form, offer) {
    const sale = form.elements.salePrice;
    const preview = form.querySelector("[data-price-preview]");
    const update = () => {
      const value = sale.value.trim();
      const valid = validPrice(value);
      preview.hidden = !(valid || (!value && offer.discountPercent != null));
      preview.innerHTML = preview.hidden
        ? ""
        : pricingSummary(offer, valid ? num(value) : undefined);
    };
    sale.addEventListener("input", update);
    update();
  }
  function card(product, currentOffer, prefix, openOffers) {
    const best = cheapest(product);
    const flag = (offer) =>
      `${offer.id === best.id ? '<span class="material-badge">Más barata</span>' : ""}
       ${offer.id === product.preferredOfferId ? '<span class="material-badge">Preferida</span>' : ""}`;
    const description = (offer) =>
      `<strong>${esc(priceLabel(product, offer))}</strong> · ${esc(supplierLabel(offer))}<br><small>${esc(dateLabel(offer.date))}</small> ${flag(offer)}`;
    const otherOffers = product.offers.filter(
      (offer) => offer.id !== currentOffer.id,
    );
    return `<article class="material-card" data-product="${esc(product.id)}">
      <h3 tabindex="-1">${esc(product.name)}</h3>
      <p class="muted">${esc(product.category)} · ${esc(product.unit)}${product.reference ? " · " + esc(product.reference) : ""}</p>
      <p class="material-best">${description(currentOffer)}${currentOffer.reference ? `<br><small>Ref. ${esc(currentOffer.reference)}</small>` : ""}</p>
      ${currentOffer.discountPercent != null || product.salePrice != null ? `<section class="material-profit"><h4>Rentabilidad por ${esc(product.unit === "ud" ? "unidad" : product.unit)} · sin IVA</h4>${pricingSummary(currentOffer, product.salePrice)}</section>` : ""}
      <div class="supplier-catalog-actions"><button type="button" data-edit-current-offer>Editar precio y descuento</button></div>
      <details><summary>Editar producto</summary>
        <form data-edit-product class="material-form">
          <div class="quote-fields">${productFields(prefix, product)}${productOptions(product)}${salePriceField(product)}</div>
          <div class="material-price-preview" data-price-preview role="status" hidden></div>
          <div class="material-actions">
            <button type="submit">Guardar producto</button>
            <button type="button" data-delete-product>Eliminar producto</button>
          </div>
        </form>
      </details>
      <details data-material-offers ${openOffers ? "open" : ""}>
        <summary>Ofertas (${product.offers.length})${product.preferredOfferId && product.preferredOfferId !== best.id ? " · con oferta preferida" : ""}</summary>
        <ul class="material-offers">${[currentOffer, ...otherOffers]
          .map(
            (offer) =>
              `<li>${description(offer)}${offer.reference ? `<br><small>Ref. ${esc(offer.reference)}</small>` : ""}
            <button type="button" data-prefer="${esc(offer.id)}">${offer.id === product.preferredOfferId ? "Quitar preferencia" : "Marcar preferida"}</button>
            <details ${offer.id === currentOffer.id ? "data-current-offer" : ""}><summary>Editar oferta</summary><form data-edit-offer="${esc(offer.id)}" class="material-form">
              <div class="quote-fields">${offerFields(prefix + "-suppliers", offer)}${offerOptions(offer)}</div>
              ${discountFields(offer)}
              <button type="submit">Guardar oferta</button>
            </form></details>
          </li>`,
          )
          .join("")}</ul>
      </details>
      <details><summary>Añadir otro proveedor/precio</summary>
        <form data-add-offer class="material-form">
          <div class="quote-fields">${offerFields(prefix + "-suppliers")}${offerOptions()}</div>
          ${discountFields()}
          <button type="submit">Añadir oferta</button>
        </form>
      </details>
    </article>`;
  }
  function catalogCard(product, offer, row) {
    const src = VSAramarCatalog.thumbnail(product.id);
    const net =
      offer.listPrice === row.l && offer.discountPercent === row.d
        ? row.n
        : offer.price;
    return (
      '<li><button type="button" class="aramar-item" data-open-product="' +
      esc(product.id) +
      '">' +
      (src
        ? '<img loading="lazy" decoding="async" alt="" src="' + src + '">'
        : '<span class="aramar-placeholder">Sin foto</span>') +
      "<span><strong>" +
      esc(product.reference) +
      "</strong><small>" +
      esc(product.name) +
      "</small><small>" +
      esc(product.category) +
      (row.p ? " · Pág. " + esc(row.p) : "") +
      "</small></span>" +
      "<span><strong>" +
      esc(unitPriceFormat.format(net)) +
      "</strong><small>Tarifa " +
      esc(unitPriceFormat.format(offer.listPrice ?? offer.price)) +
      " · " +
      esc(offer.discountPercent ?? 0) +
      " % dto.</small></span></button></li>"
    );
  }
  function showProductPhoto(host, product, photoMap) {
    const panel = document.createElement("section");
    panel.className = "material-photo-panel";
    panel.innerHTML =
      '<button type="button" data-enlarge aria-label="Ampliar foto"><img alt="Foto del producto" loading="lazy" decoding="async"></button><label><span>Añadir foto</span><input type="file" accept="image/jpeg,image/png,image/webp,image/heic"></label><button type="button" data-remove hidden>Quitar foto</button><small role="status"></small><dialog><img alt="Foto ampliada"><button type="button">Cerrar</button></dialog>';
    host.prepend(panel);
    const enlarge = panel.querySelector("[data-enlarge]"),
      img = enlarge.firstChild,
      remove = panel.querySelector("[data-remove]"),
      input = panel.querySelector("input"),
      notice = panel.querySelector("small"),
      dialog = panel.querySelector("dialog");
    let url = "",
      disposed = false;
    const base = VSAramarCatalog.thumbnail(product.id);
    const setImage = (src) => {
      enlarge.hidden = !src;
      if (src) img.src = src;
      else img.removeAttribute("src");
      panel.querySelector("label span").textContent = src
        ? "Cambiar foto"
        : "Añadir foto";
    };
    setImage(base);
    const stop = () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
      observer.disconnect();
    };
    const observer = new MutationObserver(() => {
      if (!panel.isConnected) stop();
    });
    observer.observe(document.body, { subtree: true, childList: true });
    const render = async () => {
      const map = await photoMap;
      if (disposed) return;
      input.disabled = !map;
      if (!map) {
        notice.textContent = "Fotos personalizadas no disponibles.";
        return;
      }
      remove.hidden = !map.has(product.id);
      if (!remove.hidden) {
        const blob = await VSFiles.getProductPhotoBlob(product.id);
        if (disposed) return;
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(blob);
        setImage(url);
      } else {
        if (url) URL.revokeObjectURL(url);
        url = "";
        setImage(base);
        notice.textContent = base ? "" : "Sin foto";
      }
    };
    const error = (e) => {
      notice.textContent = e.message;
    };
    render().catch(error);
    enlarge.onclick = () => {
      dialog.querySelector("img").src = img.src;
      dialog.showModal();
    };
    dialog.querySelector("button").onclick = () => dialog.close();
    const update = async (file) => {
      input.disabled = remove.disabled = true;
      try {
        const map = await photoMap;
        if (file)
          map.set(product.id, await VSFiles.putProductPhoto(product.id, file));
        else {
          await VSFiles.removeProductPhoto(product.id);
          map.delete(product.id);
        }
        notice.textContent = "";
        await render();
      } catch (e) {
        error(e);
      } finally {
        input.value = "";
        input.disabled = remove.disabled = false;
      }
    };
    input.onchange = () => {
      if (input.files[0]) update(input.files[0]);
    };
    remove.onclick = () => update(null);
    return stop;
  }
  function render(root, openSupplierEditor) {
    const prefix = "catalog-material";
    let view = "list",
      catalogItems = [];
    const isAramar = () => VSAramarCatalog.isSupplier(activeSupplier);
    const visibleItems = () => (isAramar() ? catalogItems : items);
    const photos = VSFiles.productPhotos()
      .then((list) => new Map(list.map((photo) => [photo.productId, photo])))
      .catch(() => null);
    let releasePhoto = () => {};
    let activeSupplier = "";
    let activeProduct = "";
    let pageIndex = 0;
    let directoryScroll = 0;
    let catalogScroll = 0;
    let items = [];
    let directoryEntries = [];
    let namesById = new Map();
    let entry;
    const catalogSupplierName = (offer) =>
      namesById.get(offer.supplierId) || supplierName(offer) || "Sin proveedor";
    const matches = (query, fields) => {
      const haystack = searchKey(fields.filter(Boolean).join(" "));
      return searchKey(query.trim())
        .split(/\s+/)
        .every((term) => haystack.includes(term));
    };
    const contact = (supplier) =>
      [supplier.contact, supplier.phone, supplier.email]
        .filter(Boolean)
        .join(" · ");
    const avatar = (name) =>
      `<span class="supplier-avatar" aria-hidden="true">${esc(
        name
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join("")
          .toLocaleUpperCase("es"),
      )}</span>`;
    const productCount = (count) =>
      `${count} ${count === 1 ? "producto" : "productos"}`;
    const categoryOptions = (names) =>
      names
        .map((name) => `<option value="${esc(name)}">${esc(name)}</option>`)
        .join("");

    root.innerHTML = `<div class="supplier-tabs" role="tablist" aria-label="Proveedores"><button type="button" role="tab" id="catalog-tab" aria-controls="catalog-panel" aria-selected="true">Proveedores y productos</button><button type="button" role="tab" id="orders-tab" aria-controls="orders-panel" aria-selected="false" tabindex="-1">Pedidos</button></div><div class="materials-page" role="tabpanel" id="catalog-panel" aria-labelledby="catalog-tab">
      <section id="supplier-directory" class="panel supplier-panel" aria-label="Directorio de proveedores">
        <div class="supplier-catalog-heading">
          <div class="supplier-directory-search">
            <input id="supplier-search" aria-label="Buscar proveedor" type="search" placeholder="Buscar proveedor…" autocomplete="off">
          </div>
          <div class="supplier-catalog-actions">
            <button type="button" data-go="stock">Stock y retales</button>
            <button type="button" id="material-all">Todos los materiales</button>
            <button type="button" class="primary" id="material-new-supplier">Nuevo proveedor</button>
          </div>
        </div>
        <p id="supplier-count" class="muted supplier-count" role="status"></p>
        <div class="supplier-directory-labels supplier-directory-row" aria-hidden="true"><span>Proveedor</span><span>Contacto</span><span>Catálogo</span></div>
        <div id="supplier-directory-results"></div>
      </section>

      <section id="supplier-products" class="panel supplier-panel" aria-labelledby="supplier-products-title" hidden>
        <button type="button" class="supplier-catalog-back" data-material-back>‹ Proveedores</button>
        <div class="supplier-catalog-heading">
          <div class="supplier-heading-name">
            <span data-supplier-avatar></span>
            <div>
              <h2 id="supplier-products-title" tabindex="-1"></h2>
              <p class="muted supplier-catalog-subtitle">Productos del proveedor</p>
            </div>
          </div>
          <div class="supplier-catalog-actions">
            <button type="button" id="material-supplier-edit">Ver ficha</button>
            <button type="button" class="primary" id="material-add-product" aria-expanded="false" aria-controls="material-quick-form">Añadir producto</button>
          </div>
        </div>
        <div id="material-quick-form" hidden></div>
        <details id="material-catalog-settings" hidden>
          <summary>Categorías y margen sugerido</summary>
          <form id="material-settings" class="material-form">
            <div class="quote-fields">
              <label>Categoría a renombrar<select name="oldCategory"></select></label>
              <label>Nombre de categoría${textInput("category", 100)}</label>
              <label>Margen sugerido (%)${decimalInput("margin", config().materialMargin)}</label>
            </div>
            <div class="supplier-catalog-actions">
              <button type="submit">Guardar ajustes</button>
              <button type="button" data-tool-go="ajustes-tarifas">Tarifas de vidrio</button>
            </div>
          </form>
        </details>
        <div class="supplier-product-list">
          <div class="supplier-search-bar">
            <input type="search" id="material-search" aria-label="Buscar por referencia, nombre o precio" placeholder="Referencia, nombre o precio…" autocomplete="off">
            <button type="button" id="material-toggle-filters" aria-controls="material-filters" aria-expanded="false">Filtros</button>
          </div>
          <div id="material-filters" class="supplier-catalog-filters" hidden>
            <label>Categoría<select id="material-category"></select></label>
            <label>Orden<select id="material-sort"><option value="name">Nombre (A–Z)</option><option value="reference">Referencia</option><option value="asc">Precio ascendente</option><option value="desc">Precio descendente</option><option value="date">Fecha del precio</option></select></label>
            <button type="button" id="material-reset-filters">Limpiar filtros</button>
          </div>
          <div class="supplier-view-toggle" role="group" aria-label="Vista de productos"><button type="button" data-catalog-view="list">Listado</button><button type="button" data-catalog-view="grid">Cuadrícula</button></div>
          <div class="supplier-product-labels supplier-product-grid" aria-hidden="true"><span>Producto</span><span>Categoría</span><span>Fecha del precio</span><span>Coste sin IVA</span></div>
          <ul id="material-results" class="supplier-catalog-list"></ul>
          <div class="supplier-pagination">
            <span id="material-range" role="status"></span>
            <div id="material-pagination-controls" aria-label="Paginación">
              <button type="button" data-catalog-step="-1" aria-label="Página anterior">${VSUtils.icon("anterior")}</button>
              <span id="material-page-number"></span>
              <button type="button" data-catalog-step="1" aria-label="Página siguiente">${VSUtils.icon("siguiente")}</button>
            </div>
          </div>
        </div>
      </section>

      <section id="supplier-product-detail" class="panel supplier-panel" aria-label="Detalle del producto" hidden>
        <button type="button" class="supplier-catalog-back" data-material-back>‹ Volver a productos</button>
        <div id="material-detail-body"></div>
      </section>
      <p id="material-status" class="muted" role="status"></p>
    </div><section id="orders-panel" class="panel supplier-panel" role="tabpanel" aria-labelledby="orders-tab" hidden></section>`;
    const find = (selector) => root.querySelector(selector);
    const directory = find("#supplier-directory");
    const directoryResults = find("#supplier-directory-results");
    const supplierSearch = find("#supplier-search");
    const catalog = find("#supplier-products");
    const title = find("#supplier-products-title");
    const detail = find("#supplier-product-detail");
    const detailBody = find("#material-detail-body");
    const results = find("#material-results");
    const search = find("#material-search");
    const category = find("#material-category");
    const sort = find("#material-sort");
    const filterPanel = find("#material-filters");
    const filterButton = find("#material-toggle-filters");
    const settings = find("#material-settings");
    const settingsPanel = find("#material-catalog-settings");
    const status = find("#material-status");
    const addButton = find("#material-add-product");
    const quickHost = find("#material-quick-form");

    function renderDirectory() {
      const visible = directoryEntries.filter((supplier) =>
        matches(supplierSearch.value, [
          supplier.name,
          contact(supplier),
          supplier.taxId,
        ]),
      );
      find("#supplier-count").textContent =
        `${visible.length} ${visible.length === 1 ? "proveedor" : "proveedores"}`;
      directoryResults.innerHTML =
        visible
          .map(
            (
              supplier,
            ) => `<section class="supplier-directory-row" aria-label="${esc(supplier.name)}">
        <div class="supplier-heading-name">
          ${avatar(supplier.name)}
          <button type="button" class="supplier-text-button" data-material-supplier-edit="${esc(supplierKey(supplier.name))}" aria-label="${supplier.id ? "Ficha de" : "Crear ficha de"} ${esc(supplier.name)}">${esc(supplier.name)}</button>
        </div>
        <span class="supplier-contact">${esc(contact(supplier) || "Sin contacto")}</span>
        <div class="supplier-directory-catalog supplier-catalog-actions">
          <small>${productCount(supplier.count)}</small>
          <button type="button" data-open-catalog="${esc(supplierKey(supplier.name))}" aria-label="Ver productos de ${esc(supplier.name)}">Ver productos <span aria-hidden="true">›</span></button>
        </div>
      </section>`,
          )
          .join("") ||
        `<p class="supplier-empty muted">${supplierSearch.value.trim() ? "No hay proveedores para esta búsqueda." : "Aún no hay proveedores registrados."}</p>`;
    }

    function scopedOffers(product) {
      return product.offers.filter(
        (offer) => supplierKey(catalogSupplierName(offer)) === activeSupplier,
      );
    }

    function displayOffer(product, offers) {
      if (!activeSupplier) return cheapest(product);
      return offers.reduce((selected, offer) => {
        if (!selected || (offer.date || "") > (selected.date || ""))
          return offer;
        if (
          (offer.date || "") === (selected.date || "") &&
          num(offer.price) < num(selected.price)
        )
          return offer;
        return selected;
      }, null);
    }

    function catalogRows() {
      return visibleItems().flatMap((product) => {
        const offers = activeSupplier ? scopedOffers(product) : product.offers;
        const offer = displayOffer(product, offers);
        return offer ? [{ product, offer, offers }] : [];
      });
    }

    function renderResults() {
      const rows = catalogRows();
      const toggle = find(".supplier-view-toggle");
      toggle.hidden = !isAramar();
      toggle.querySelectorAll("button").forEach((button) => {
        button.setAttribute(
          "aria-pressed",
          String(view === button.dataset.catalogView),
        );
        button.onclick = () => {
          view = button.dataset.catalogView;
          renderResults();
        };
      });
      results.classList.toggle(
        "supplier-catalog-grid-cards",
        isAramar() && view === "grid",
      );
      find(".supplier-product-labels").hidden = isAramar();
      const names = sorted(rows.map(({ product }) => product.category));
      const selectedCategory = category.value;
      category.innerHTML =
        '<option value="">Todas las categorías</option>' +
        categoryOptions(names);
      if (names.includes(selectedCategory)) category.value = selectedCategory;
      const activeFilters =
        Number(Boolean(category.value)) + Number(sort.value !== "name");
      filterButton.textContent = activeFilters
        ? `Filtros (${activeFilters})`
        : "Filtros";
      const filtered = rows
        .filter(
          ({ product, offers }) =>
            (!category.value || product.category === category.value) &&
            matches(search.value.replace(/€/g, "").trim(), [
              product.name,
              product.category,
              product.reference,
              VSAramarCatalog.row(product.id)?.f,
              VSAramarCatalog.row(product.id)?.p,
              VSAramarCatalog.prices(VSAramarCatalog.row(product.id)?.n),
              ...offers.flatMap((offer) => [
                offer.reference,
                VSAramarCatalog.prices(offer.price, offer.listPrice),
                !activeSupplier && catalogSupplierName(offer),
              ]),
            ]),
        )
        .sort(
          (a, b) =>
            (search.value.trim()
              ? Number(b.product.reference === search.value.trim()) -
                  Number(a.product.reference === search.value.trim()) ||
                Number(
                  (b.product.reference || "").startsWith(search.value.trim()),
                ) -
                  Number(
                    (a.product.reference || "").startsWith(search.value.trim()),
                  )
              : 0) ||
            (sort.value === "reference"
              ? (a.product.reference || "").localeCompare(
                  b.product.reference || "",
                  "es",
                )
              : sort.value === "asc"
                ? a.offer.price - b.offer.price
                : sort.value === "desc"
                  ? b.offer.price - a.offer.price
                  : 0) ||
            (sort.value === "date"
              ? (b.offer.date || "").localeCompare(a.offer.date || "")
              : 0) ||
            a.product.name.localeCompare(b.product.name, "es"),
        );
      const pageSize = isAramar() ? 24 : 8;
      const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
      pageIndex = Math.min(pageIndex, totalPages - 1);
      const start = pageIndex * pageSize;
      const end = Math.min(filtered.length, start + pageSize);
      results.innerHTML =
        filtered
          .slice(start, end)
          .map(({ product, offer }) => {
            const reference = offer.reference || product.reference;
            const row = VSAramarCatalog.row(product.id);
            if (row && isAramar()) return catalogCard(product, offer, row);
            const date =
              offer.date && /^\d{4}-\d{2}-\d{2}$/.test(offer.date)
                ? offer.date.split("-").reverse().join("/")
                : offer.date || "Sin fecha";
            return `<li><button type="button" data-open-product="${esc(product.id)}" class="supplier-product-grid">
          <span><strong>${esc(product.name)}</strong>${reference ? `<small>${esc(reference)}</small>` : ""}${!activeSupplier ? `<small>${esc(catalogSupplierName(offer))}</small>` : ""}</span>
          <span class="supplier-product-meta">${esc(product.category)}</span>
          <span class="supplier-product-meta">${esc(date)}</span>
          <strong class="supplier-catalog-price">${esc(priceLabel(product, offer))}</strong>
        </button></li>`;
          })
          .join("") ||
        `<li class="supplier-empty muted">${rows.length ? "No hay productos para esta búsqueda." : "Aún no hay productos en este catálogo."}</li>`;
      find("#material-range").textContent = filtered.length
        ? `${start + 1}–${end} de ${productCount(filtered.length)}`
        : productCount(0);
      find("#material-pagination-controls").hidden = totalPages < 2;
      find("#material-page-number").textContent =
        `${pageIndex + 1} / ${totalPages}`;
      find('[data-catalog-step="-1"]').disabled = pageIndex === 0;
      find('[data-catalog-step="1"]').disabled = pageIndex >= totalPages - 1;
    }

    function show(section) {
      releasePhoto();
      for (const panel of [directory, catalog, detail])
        panel.hidden = panel !== section;
      window.scrollTo(0, 0);
    }

    function closeProduct() {
      const id = activeProduct;
      activeProduct = "";
      detailBody.replaceChildren();
      show(catalog);
      renderResults();
      window.scrollTo(0, catalogScroll);
      const trigger = [...results.querySelectorAll("[data-open-product]")].find(
        (button) => button.dataset.openProduct === id,
      );
      (trigger || title).focus({ preventScroll: true });
    }

    function renderDetail(openOffers) {
      releasePhoto();
      const product = visibleItems().find((item) => item.id === activeProduct);
      const offer =
        product &&
        displayOffer(
          product,
          activeSupplier ? scopedOffers(product) : product.offers,
        );
      if (!offer) {
        closeProduct();
        return;
      }
      detailBody.innerHTML = card(product, offer, prefix, openOffers);
      if (VSAramarCatalog.row(product.id)) {
        const reset = detailBody.querySelector("[data-delete-product]");
        reset.hidden = !items.some((saved) => saved.id === product.id);
        reset.textContent = "Restablecer producto de tarifa";
      }
      releasePhoto = showProductPhoto(detailBody, product, photos);
      detailBody.querySelector("[data-edit-current-offer]").onclick = () => {
        detailBody.querySelector("[data-material-offers]").open = true;
        const editor = detailBody.querySelector("[data-current-offer]");
        editor.open = true;
        editor.querySelector('[name="price"]').focus();
      };
      detailBody.querySelectorAll("form").forEach((form) => {
        const editingProduct = form.hasAttribute("data-edit-product");
        if (editingProduct) bindSalePricing(form, offer);
        else bindOfferPricing(form, product.salePrice);
        form.addEventListener(
          "submit",
          VSForms.guard(async () => {
            await updateProducts((items) => {
              let item = items.find((item) => item.id === product.id);
              if (!item && VSAramarCatalog.row(product.id)) {
                item = structuredClone(product);
                items.push(item);
              }
              if (!item) throw Error("El producto ya no existe.");
              if (editingProduct) {
                Object.assign(item, readProduct(form, items));
                return;
              }
              const offer = readOffer(form, items);
              const editId = form.dataset.editOffer;
              if (!editId) {
                item.offers.push(offer);
                return;
              }
              const old = item.offers.find((entry) => entry.id === editId);
              if (!old) throw Error("La oferta ya no existe.");
              if (!offer.supplierId) delete old.supplierId;
              Object.assign(old, offer, { id: editId });
            });
            status.textContent = editingProduct
              ? "Producto guardado."
              : "Oferta guardada.";
            refresh();
            if (activeProduct === product.id) renderDetail(!editingProduct);
          }),
        );
      });
      detailBody.querySelector("h3").focus({ preventScroll: true });
    }

    function renderCatalogHeading() {
      title.textContent = entry?.name || "Todos los materiales";
      catalog.querySelector("[data-supplier-avatar]").innerHTML = entry
        ? avatar(entry.name)
        : "";
      catalog.querySelector(".supplier-catalog-subtitle").hidden = !entry;
      const editButton = find("#material-supplier-edit");
      editButton.hidden = !entry;
      editButton.textContent = entry?.id ? "Ver ficha" : "Crear ficha";
      settingsPanel.hidden = Boolean(entry);
    }

    function refresh() {
      items = products();
      const records = supplierRecords();
      directoryEntries = suppliers(items, records);
      namesById = new Map(records.map((record) => [record.id, record.name]));
      entry = directoryEntries.find(
        (supplier) => supplierKey(supplier.name) === activeSupplier,
      );
      if (isAramar()) catalogItems = VSAramarCatalog.merge(items, entry);
      renderDirectory();
      if (directory.hidden) {
        if (activeSupplier && !entry) {
          closeCatalog();
          return;
        }
        renderCatalogHeading();
        renderResults();
      }
      settings.elements.oldCategory.innerHTML =
        '<option value="">Añadir categoría</option>' +
        categoryOptions(categories(items));
      quickHost.querySelector("[data-material-lists]").innerHTML = lists(
        prefix,
        items,
      );
    }

    function editSupplier(record) {
      const previousKey = record && supplierKey(record.name);
      openSupplierEditor(record, (nextName) => {
        if (!directory.isConnected) return;
        if (activeSupplier && activeSupplier === previousKey && nextName) {
          activeSupplier = nextName;
          quickForm.elements.supplier.value =
            suppliers().find(
              (supplier) => supplierKey(supplier.name) === nextName,
            )?.name || "";
        }
        refresh();
      });
    }

    function toggleQuickProduct(open) {
      quickHost.hidden = !open;
      addButton.setAttribute("aria-expanded", String(open));
      if (open) quickForm.elements.name.focus();
    }

    function showFilters(open) {
      filterPanel.hidden = !open;
      filterButton.setAttribute("aria-expanded", String(open));
    }

    async function openCatalog(key) {
      view = "list";
      activeSupplier = key;
      entry = directoryEntries.find(
        (supplier) => supplierKey(supplier.name) === key,
      );
      directoryScroll = window.scrollY;
      pageIndex = 0;
      search.value = category.value = "";
      sort.value = "name";
      settingsPanel.open = false;
      quickForm.reset();
      quickForm.elements.supplier.value = entry?.name || "";
      quickForm.elements.date.value = dateToday();
      quickForm.querySelector("details").open = false;
      toggleQuickProduct(false);
      showFilters(false);
      status.textContent = "";
      renderCatalogHeading();
      renderResults();
      show(catalog);
      title.focus({ preventScroll: true });
      if (isAramar()) {
        status.textContent = "Cargando tarifa ARAMAR…";
        try {
          await VSAramarCatalog.load();
          if (activeSupplier !== key || !catalog.isConnected) return;
          catalogItems = VSAramarCatalog.merge(items, entry);
          status.textContent = "";
          renderResults();
        } catch (error) {
          if (activeSupplier === key) status.textContent = error.message;
        }
      }
    }

    function closeCatalog() {
      const key = activeSupplier;
      activeProduct = activeSupplier = "";
      detailBody.replaceChildren();
      show(directory);
      window.scrollTo(0, directoryScroll);
      const trigger = [
        ...directoryResults.querySelectorAll("[data-open-catalog]"),
      ].find((button) => button.dataset.openCatalog === key);
      (trigger || (key ? supplierSearch : find("#material-all"))).focus({
        preventScroll: true,
      });
    }

    const quickForm = bindQuickProduct(quickHost, {
      prefix,
      keepOpen: true,
      onSave(product) {
        status.textContent = `${product.name} guardado.`;
        refresh();
      },
    });
    supplierSearch.addEventListener("input", renderDirectory);
    find("#material-all").onclick = () => openCatalog("");
    find("#material-new-supplier").onclick = () => editSupplier();
    directoryResults.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-open-catalog"))
        openCatalog(button.dataset.openCatalog);
      if (button.hasAttribute("data-material-supplier-edit"))
        editSupplier(
          directoryEntries.find(
            (supplier) =>
              supplierKey(supplier.name) ===
              button.dataset.materialSupplierEdit,
          ),
        );
    });
    find("#material-supplier-edit").onclick = () => editSupplier(entry);
    addButton.onclick = () => toggleQuickProduct(quickHost.hidden);
    catalog.querySelector("[data-material-back]").onclick = closeCatalog;
    detail.querySelector("[data-material-back]").onclick = closeProduct;
    filterButton.onclick = () => showFilters(filterPanel.hidden);
    const resetPage = () => {
      pageIndex = 0;
      renderResults();
    };
    search.addEventListener("input", resetPage);
    category.addEventListener("change", resetPage);
    sort.addEventListener("change", resetPage);
    find("#material-reset-filters").onclick = () => {
      category.value = "";
      sort.value = "name";
      resetPage();
    };
    find("#material-pagination-controls").addEventListener("click", (event) => {
      const button = event.target.closest("[data-catalog-step]");
      if (!button) return;
      pageIndex += Number(button.dataset.catalogStep);
      renderResults();
      if (button.disabled)
        find("[data-catalog-step]:enabled")?.focus({ preventScroll: true });
    });
    results.addEventListener("click", (event) => {
      const button = event.target.closest("[data-open-product]");
      if (!button) return;
      activeProduct = button.dataset.openProduct;
      catalogScroll = window.scrollY;
      show(detail);
      renderDetail(false);
    });

    detailBody.addEventListener("click", async (event) => {
      const button = event.target.closest(
        "[data-delete-product], [data-prefer]",
      );
      if (!button || button.disabled) return;
      const id = activeProduct;
      const removing = button.hasAttribute("data-delete-product");
      button.disabled = true;
      try {
        if (
          removing &&
          !(await VSUI.confirm(
            VSAramarCatalog.row(id)
              ? "¿Restablecer los datos de este producto a la tarifa original?"
              : "¿Eliminar este producto del catálogo?",
          ))
        )
          return;
        await updateProducts((items) => {
          let index = items.findIndex((product) => product.id === id);
          if (index < 0 && !removing && VSAramarCatalog.row(id)) {
            const product = catalogItems.find((p) => p.id === id);
            if (product) index = items.push(structuredClone(product)) - 1;
          }
          if (index < 0) throw Error("El producto ya no existe.");
          if (removing) {
            items.splice(index, 1);
            return;
          }
          const product = items[index];
          if (product.preferredOfferId === button.dataset.prefer)
            delete product.preferredOfferId;
          else product.preferredOfferId = button.dataset.prefer;
        });
        status.textContent = removing
          ? VSAramarCatalog.row(id)
            ? "Producto restablecido."
            : "Producto eliminado."
          : "Preferencia guardada.";
        refresh();
        if (activeProduct === id) renderDetail(!removing);
      } catch (error) {
        VSUI.notice(error.message);
      } finally {
        button.disabled = false;
      }
    });
    settings.elements.oldCategory.addEventListener("change", () => {
      settings.elements.category.value = settings.elements.oldCategory.value;
    });
    settings.addEventListener(
      "submit",
      VSForms.guard(async () => {
        const oldName = inputValue(settings, "oldCategory");
        const newName = inputValue(settings, "category");
        const margin = inputValue(settings, "margin");
        if (oldName && !newName) {
          VSUI.notice("Escribe el nuevo nombre de la categoría.");
          return;
        }
        if (num(margin) > 10000) {
          VSUI.notice("El margen sugerido debe ser de hasta 10.000 %.");
          return;
        }
        await updateProducts((items, state) => {
          const current = (state[configKey] ??= {});
          if (newName) {
            const names = current.materialCategories ?? [...materialCategories];
            const target = existingName(
              categories(items).filter((name) => name !== oldName),
              newName,
            );
            current.materialCategories = sorted([
              ...names.filter((name) => name !== oldName),
              target,
            ]);
            if (oldName)
              for (const product of items)
                if (product.category === oldName) product.category = target;
          }
          current.materialMargin = margin === "" ? "" : num(margin);
        });
        settings.elements.category.value = "";
        status.textContent = "Ajustes guardados.";
        refresh();
      }),
    );
    refresh();
    VSSupplierOrders.mount(root);
  }

  window.VSCatalog = {
    products,
    suppliers,
    defaultOffer,
    priceLabel,
    supplierLabel,
    bindQuickProduct,
    render,
  };
})();
