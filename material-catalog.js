"use strict";
(function (root) {
  const normalizePrice = (price) =>
    typeof price === "string" && price.includes(",")
      ? Number(price.replace(/\./g, "").replace(",", "."))
      : price;
  function normalizeProduct(product) {
    if (Array.isArray(product.offers)) {
      if (product.offers.every((offer) => offer?.id)) return product;
      return {
        ...product,
        offers: product.offers.map((offer, i) =>
          offer && !offer.id ? { ...offer, id: "oferta-" + (i + 1) } : offer,
        ),
      };
    }
    const { supplier, supplierId, price, date, length, ...fields } = product;
    return {
      ...fields,
      category: product.category || "Otros",
      unit: product.unit || "ud",
      ...(product.barLength == null && length != null
        ? { barLength: normalizePrice(length) }
        : {}),
      offers: [
        {
          id: product.id,
          ...(supplierId ? { supplierId } : {}),
          supplier: supplier || "",
          price: normalizePrice(price),
          date: date ?? "",
          ...(product.reference != null
            ? { reference: product.reference }
            : {}),
        },
      ],
    };
  }
  const supplierName = (offer) => offer.supplier || offer.supplierId || "";
  const cheapest = (product) =>
    product.offers.reduce(
      (best, offer) =>
        !best || Number(offer.price) < Number(best.price) ? offer : best,
      null,
    );
  const defaultOffer = (product) =>
    product.offers.find((offer) => offer.id === product.preferredOfferId) ||
    cheapest(product);

  const api = { normalizeProduct, supplierName, cheapest, defaultOffer };
  if (typeof module !== "undefined") module.exports = api;
  else root.VSMaterialCatalog = api;
})(globalThis);
