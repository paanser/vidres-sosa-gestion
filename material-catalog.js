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

  // Keep the unit-price precision used by the catalog, including bulk items.
  const roundUnitPrice = (value) => Number(value.toFixed(6));
  const discountedPrice = (listPrice, discountPercent) =>
    roundUnitPrice(listPrice * ((100 - discountPercent) / 100));
  const supportedPrice = (v) =>
    Number.isFinite(v) && v >= 0 && v <= 1e12 && roundUnitPrice(v) === v;
  function offerPricing(input, discount, mode) {
    if (!supportedPrice(input))
      throw Error(
        "El precio debe tener como máximo seis decimales y no superar un billón.",
      );
    if (discount == null) return { price: input };
    if (!supportedPrice(discount) || discount > 100)
      throw Error(
        "Introduce un descuento entre 0 y 100 %, con un máximo de seis decimales.",
      );
    if (mode === "net") {
      if (discount === 100)
        throw Error(
          "Para calcular la tarifa desde el coste neto el descuento debe ser inferior al 100 %.",
        );
      const listPrice = roundUnitPrice(input / ((100 - discount) / 100));
      if (!supportedPrice(listPrice))
        throw Error("La tarifa equivalente supera el precio máximo.");
      return {
        price: input,
        listPrice,
        discountPercent: discount,
        priceInputMode: "net",
      };
    }
    return {
      price: discountedPrice(input, discount),
      listPrice: input,
      discountPercent: discount,
    };
  }
  function matchesDiscount(offer) {
    const price = Number(offer.price),
      list = Number(offer.listPrice),
      discount = Number(offer.discountPercent);
    if (offer.priceInputMode == null || offer.priceInputMode === "list")
      return price === discountedPrice(list, discount);
    if (
      offer.priceInputMode !== "net" ||
      ![price, list, discount].every(supportedPrice) ||
      discount >= 100
    )
      return false;
    const factor = (100 - discount) / 100;
    const expected = list * factor;
    return (
      list === roundUnitPrice(price / factor) &&
      Math.abs(price - expected) <=
        0.5e-6 * factor + 2 * Number.EPSILON * Math.max(price, expected)
    );
  }
  const profitAtSalePrice = (cost, salePrice) => {
    const profit = roundUnitPrice(salePrice - cost);
    return {
      profit,
      marginPercent: salePrice > 0 ? (profit / salePrice) * 100 : null,
    };
  };

  const api = {
    normalizeProduct,
    supplierName,
    cheapest,
    defaultOffer,
    discountedPrice,
    roundUnitPrice,
    offerPricing,
    matchesDiscount,
    profitAtSalePrice,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.VSMaterialCatalog = api;
})(globalThis);
