"use strict";
(() => {
  const { esc, num, materialCategories } = VSUtils;
  const { normalizeProduct, supplierName, cheapest, defaultOffer } =
    VSMaterialCatalog;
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
  const offerFields = (supplierList, offer = {}) =>
    `<label>Proveedor${textInput("supplier", 200, offer.id ? supplierLabel(offer) : "", true, supplierList)}</label>
     <label>Precio de compra (€ sin IVA)${decimalInput("price", offer.price, true)}</label>`;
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
  function readOffer(form, items) {
    const input = inputValue(form, "supplier");
    const record = suppliers(items).find(
      (entry) => supplierKey(entry.name) === supplierKey(input),
    );
    const supplier = record?.name || input;
    return {
      id: crypto.randomUUID(),
      supplier,
      ...(record?.id ? { supplierId: record.id } : {}),
      price: num(inputValue(form, "price")),
      date: inputValue(form, "date"),
      reference: inputValue(form, "offerReference"),
    };
  }
  const updateProducts = (change) =>
    VSStorage.updateValues((state) => {
      const items = (state[key] || []).map(normalizeProduct);
      change(items, state);
      state[key] = items;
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
  function readProduct(form, items) {
    return {
      name: inputValue(form, "name"),
      category: existingName(categories(items), inputValue(form, "category")),
      unit: inputValue(form, "unit").toLocaleLowerCase("es"),
      reference: inputValue(form, "reference"),
      barLength: num(inputValue(form, "barLength")) || undefined,
    };
  }
  function bindQuickProduct(host, { prefix, onSave, keepOpen = false }) {
    host.innerHTML = `<form class="material-form">
      <div class="quote-fields">
        ${productFields(prefix)}
        ${offerFields(prefix + "-suppliers")}
      </div>
      <details><summary>Más opciones</summary><div class="quote-fields">
        ${productOptions()}
        ${offerOptions()}
      </div></details>
      <div class="material-actions">
        <button type="submit" class="primary">${keepOpen ? "Guardar y añadir otro" : "Guardar y preparar partida"}</button>
      </div>
      <div data-material-lists></div>
    </form>`;
    const form = host.querySelector("form");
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
  function card(product, groupSupplier, prefix) {
    const best = cheapest(product);
    const flag = (offer) =>
      `${offer.id === best.id ? '<span class="material-badge">Más barata</span>' : ""}
       ${offer.id === product.preferredOfferId ? '<span class="material-badge">Preferida</span>' : ""}`;
    const description = (offer) =>
      `<strong>${esc(priceLabel(product, offer))}</strong> · ${esc(supplierLabel(offer))}<br><small>${esc(dateLabel(offer.date))}</small> ${flag(offer)}`;
    const otherOffers = product.offers.filter((offer) => offer.id !== best.id);
    return `<article class="material-card" data-product="${esc(product.id)}">
      <h3>${esc(product.name)}</h3>
      <p class="muted">${esc(product.category)} · ${esc(product.unit)}${product.reference ? " · " + esc(product.reference) : ""}</p>
      <p class="material-best">${description(best)}</p>
      <details><summary>Editar producto</summary>
        <form data-edit-product class="material-form">
          <div class="quote-fields">${productFields(prefix, product)}${productOptions(product)}</div>
          <div class="material-actions">
            <button type="submit">Guardar producto</button>
            <button type="button" data-delete-product>Eliminar producto</button>
          </div>
        </form>
      </details>
      <details data-material-offers ${groupSupplier && otherOffers.some((offer) => supplierLabel(offer) === groupSupplier) ? "open" : ""}>
        <summary>Ofertas (${product.offers.length})${product.preferredOfferId && product.preferredOfferId !== best.id ? " · con oferta preferida" : ""}</summary>
        <ul class="material-offers">${[best, ...otherOffers]
          .map(
            (offer) =>
              `<li>${description(offer)}${offer.reference ? `<br><small>Ref. ${esc(offer.reference)}</small>` : ""}
            <button type="button" data-prefer="${esc(offer.id)}">${offer.id === product.preferredOfferId ? "Quitar preferencia" : "Marcar preferida"}</button>
            <details><summary>Editar oferta</summary><form data-edit-offer="${esc(offer.id)}" class="material-form">
              <div class="quote-fields">${offerFields(prefix + "-suppliers", offer)}${offerOptions(offer)}</div>
              <button type="submit">Guardar oferta</button>
            </form></details>
          </li>`,
          )
          .join("")}</ul>
      </details>
      <details><summary>Añadir otro proveedor/precio</summary>
        <form data-add-offer class="material-form">
          <div class="quote-fields">${offerFields(prefix + "-suppliers")}${offerOptions()}</div>
          <button type="submit">Añadir oferta</button>
        </form>
      </details>
    </article>`;
  }
  function render(root, openSupplierEditor) {
    let category = "";
    root.innerHTML = `<section class="panel materials-page">
      <h2>Materiales</h2>
      <div class="material-actions">
        <button type="button" id="material-new-supplier">+ Nuevo proveedor</button>
        <button type="button" data-tool-go="ajustes-tarifas">Tarifas de vidrio</button>
      </div>
      <details open><summary>Añadir producto</summary><div id="material-quick-form"></div></details>
      <details><summary>Categorías y margen sugerido</summary>
        <form id="material-settings" class="material-form">
          <div class="quote-fields">
            <label>Categoría a renombrar<select name="oldCategory"></select></label>
            <label>Nombre de categoría${textInput("category", 100)}</label>
            <label>Margen sugerido (%)${decimalInput("margin", config().materialMargin)}</label>
          </div>
          <button type="submit">Guardar ajustes</button>
        </form>
      </details>
      <p id="material-status" role="status"></p>
      <div id="material-categories" class="material-actions" aria-label="Filtrar por categoría"></div>
      <div class="quote-fields">
        <label>Vista<select id="material-view"><option value="category">Por categorías</option><option value="supplier">Por proveedores</option><option value="list">Lista</option></select></label>
        <label>Proveedor<select id="material-supplier"></select></label>
        <label>Buscar materiales<input type="search" id="material-search" placeholder="Producto, categoría o proveedor" autocomplete="off"></label>
      </div>
      <div id="material-results"></div>
    </section>`;
    const chips = root.querySelector("#material-categories");
    const results = root.querySelector("#material-results");
    const view = root.querySelector("#material-view");
    const filter = root.querySelector("#material-supplier");
    const search = root.querySelector("#material-search");
    const settings = root.querySelector("#material-settings");
    const status = root.querySelector("#material-status");
    const prefix = "catalog-material";
    function renderResults() {
      const items = products()
        .filter((product) => {
          const supplierNames = product.offers.map(supplierLabel);
          const haystack = searchKey(
            [
              product.name,
              product.category,
              product.reference,
              ...supplierNames,
            ].join(" "),
          );
          return (
            (!category || product.category === category) &&
            (!filter.value || supplierNames.includes(filter.value)) &&
            searchKey(search.value.trim())
              .split(/\s+/)
              .every((term) => haystack.includes(term))
          );
        })
        .sort((a, b) => a.name.localeCompare(b.name, "es"));
      const groups = new Map();
      const directory = new Map(
        suppliers().map((supplier) => [supplierKey(supplier.name), supplier]),
      );
      if (view.value === "supplier" && !category) {
        const terms = searchKey(search.value.trim()).split(/\s+/);
        for (const supplier of directory.values()) {
          const info = searchKey(
            [
              supplier.name,
              supplier.contact,
              supplier.phone,
              supplier.email,
              supplier.taxId,
            ]
              .filter(Boolean)
              .join(" "),
          );
          if (
            (!filter.value || supplier.name === filter.value) &&
            terms.every((term) => info.includes(term))
          )
            groups.set(supplier.name, []);
        }
      }
      for (const product of items) {
        const names =
          view.value === "category"
            ? [product.category]
            : view.value === "supplier"
              ? sorted(product.offers.map(supplierLabel)).filter(
                  (supplier) => !filter.value || supplier === filter.value,
                )
              : [""];
        for (const name of names) {
          if (!groups.has(name)) groups.set(name, []);
          groups.get(name).push(product);
        }
      }
      results.innerHTML =
        [...groups.keys()]
          .sort((a, b) => a.localeCompare(b, "es"))
          .map((name) => {
            const supplier =
              view.value === "supplier"
                ? directory.get(supplierKey(name))
                : null;
            const contacts =
              supplier &&
              [supplier.contact, supplier.phone, supplier.email]
                .filter(Boolean)
                .map(esc)
                .join(" · ");
            return `<section class="material-group" aria-label="${esc(name || "Productos")}">${name ? `<h3>${esc(name)}</h3>` : ""}
            ${
              supplier
                ? `<div class="material-actions">
              <button type="button" data-material-supplier-edit="${esc(name)}">${supplier.id ? "Editar ficha" : "Crear ficha"}</button>
              <button type="button" data-material-supplier-add="${esc(name)}">Añadir producto</button>
            </div>`
                : ""
            }
            ${contacts ? `<p class="supplier-contact">${contacts}</p>` : ""}
            <div class="material-grid">${groups
              .get(name)
              .map((product) => card(product, supplier?.name, prefix))
              .join("")}</div></section>`;
          })
          .join("") ||
        '<p class="muted">No hay productos para esta búsqueda.</p>';
      results.querySelectorAll("form").forEach((form) =>
        form.addEventListener(
          "submit",
          VSForms.guard(async () => {
            const id = form.closest("[data-product]").dataset.product;
            const editingProduct = form.hasAttribute("data-edit-product");
            await updateProducts((items) => {
              const product = items.find((item) => item.id === id);
              if (editingProduct) {
                Object.assign(product, readProduct(form, items));
                return;
              }
              const offer = readOffer(form, items);
              const editId = form.dataset.editOffer;
              if (editId) {
                const old = product.offers.find((item) => item.id === editId);
                if (!offer.supplierId) delete old.supplierId;
                Object.assign(old, offer, { id: editId });
              } else product.offers.push(offer);
            });
            status.textContent = editingProduct
              ? "Producto guardado."
              : "Oferta guardada.";
            refresh();
            if (editingProduct) return;
            for (const card of results.querySelectorAll("[data-product]"))
              if (card.dataset.product === id)
                card.querySelector("[data-material-offers]").open = true;
          }),
        ),
      );
    }
    function refresh() {
      const items = products();
      const names = categories(items);
      if (!names.includes(category)) category = "";
      chips.innerHTML = ["", ...names]
        .map(
          (name) =>
            `<button type="button" data-category="${esc(name)}" aria-pressed="${category === name}">${esc(name || "Todas")}</button>`,
        )
        .join("");
      const selected = filter.value;
      const list = sorted([
        ...suppliers(items).map((supplier) => supplier.name),
        ...items.flatMap((product) => product.offers.map(supplierLabel)),
      ]);
      filter.innerHTML =
        '<option value="">Todos los proveedores</option>' +
        list.map((name) => `<option>${esc(name)}</option>`).join("");
      if (list.includes(selected)) filter.value = selected;
      settings.elements.oldCategory.innerHTML =
        '<option value="">Añadir categoría</option>' +
        names.map((name) => `<option>${esc(name)}</option>`).join("");
      quickForm.querySelector("[data-material-lists]").innerHTML = lists(
        prefix,
        items,
      );
      renderResults();
    }
    const quickForm = bindQuickProduct(
      root.querySelector("#material-quick-form"),
      {
        prefix,
        keepOpen: true,
        onSave(product) {
          status.textContent = `${product.name} guardado.`;
          refresh();
        },
      },
    );
    chips.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-category]");
      if (!chip) return;
      category = chip.dataset.category;
      for (const button of chips.children)
        button.setAttribute("aria-pressed", String(button === chip));
      renderResults();
    });
    view.addEventListener("change", renderResults);
    filter.addEventListener("change", renderResults);
    search.addEventListener("input", renderResults);
    function editSupplier(record) {
      openSupplierEditor(record, (nextName) => {
        const selected = filter.value;
        view.value = "supplier";
        if (!root.contains(results)) return;
        refresh();
        if (selected === record?.name) {
          filter.value =
            suppliers().find(
              (supplier) => supplierKey(supplier.name) === nextName,
            )?.name || "";
          renderResults();
        }
      });
    }
    root.querySelector("#material-new-supplier").onclick = () => editSupplier();
    results.addEventListener("click", async (event) => {
      const edit = event.target.closest("[data-material-supplier-edit]");
      if (edit) {
        editSupplier(
          suppliers().find(
            (supplier) => supplier.name === edit.dataset.materialSupplierEdit,
          ),
        );
        return;
      }
      const add = event.target.closest("[data-material-supplier-add]");
      if (add) {
        quickForm.closest("details").open = true;
        quickForm.elements.supplier.value = add.dataset.materialSupplierAdd;
        quickForm.elements.name.focus();
        return;
      }
      const remove = event.target.closest("[data-delete-product]");
      if (remove) {
        const id = remove.closest("[data-product]").dataset.product;
        if (!(await VSUI.confirm("¿Eliminar este producto del catálogo?")))
          return;
        try {
          await updateProducts((items) => {
            const index = items.findIndex((product) => product.id === id);
            if (index >= 0) items.splice(index, 1);
          });
          status.textContent = "Producto eliminado.";
          refresh();
        } catch (error) {
          VSUI.notice(error.message);
        }
        return;
      }
      const button = event.target.closest("[data-prefer]");
      if (!button || button.disabled) return;
      const id = button.closest("[data-product]").dataset.product;
      button.disabled = true;
      try {
        await updateProducts((items) => {
          const product = items.find((item) => item.id === id);
          if (product.preferredOfferId === button.dataset.prefer)
            delete product.preferredOfferId;
          else product.preferredOfferId = button.dataset.prefer;
        });
        status.textContent = "Preferencia guardada.";
        renderResults();
        for (const card of results.querySelectorAll("[data-product]"))
          if (card.dataset.product === id)
            card.querySelector("[data-material-offers]").open = true;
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
          const current = state[configKey];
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
