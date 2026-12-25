import quoteVector from "../quote-vector.js";
import utils from "../utils.js";
import calculations from "../calculations.js";
import mapfre from "../mapfre-tariff.js";
import materials from "../material-catalog.js";
import { validateOperations } from "./operations.js";
import supplierOrders from "../supplier-order-schema.js";
import {
  fail,
  readJSON,
  text,
  random,
  digest,
  atomic,
  audit,
} from "./security.js";
export const KEYS = {
  trabajos: "vidres-sosa-demo-v01",
  clientes: "vidres-clientes-v1",
  proveedores: "vidres-proveedores-v1",
  pedidosProveedores: "vs-supplier-orders-v1",
  presupuestos: "vs-quote-prototype-v1",
  tarifas: "vs-tariffs-prototype-v1",
  preciosMateriales: "vs-material-prices-v1",
  configuracion: "vs-config-v1",
  numeracion: "vs-quote-sequence-v1",
  notas: "vidres-notas-v1",
  plantillas: "vidres-plantillas-v1",
  catalogo: "vs-pdf-catalog-v1",
};
const object = (v) => v && typeof v === "object" && !Array.isArray(v);
const id = (v) => text(v, 150, 1);
const number = (v, min = 0, max = 1e12) => {
  if (
    !["number", "string"].includes(typeof v) ||
    String(v).trim() === "" ||
    !Number.isFinite(Number(v)) ||
    Number(v) < min ||
    Number(v) > max
  )
    fail(400, "Número no válido");
};
function validateBluntPrice(value) {
  if (value != null && calculations.bluntUnitPrice(value) === null)
    fail(400, "Precio de punta roma no válido");
}
function validateBluntLine(line) {
  const keys = [
    "bluntCount",
    "bluntUnitPrice",
    "bluntTariffId",
    "mapfreBluntFinish",
    "mapfreBluntThickness",
    "mapfreBluntCode",
    "bluntBaseProvider",
  ];
  if (
    line.bluntPricingVersion == null &&
    !keys.some((key) => Object.hasOwn(line, key))
  )
    return;
  if (line.bluntPricingVersion !== 1 || line.kind != null)
    fail(400, "Modalidad de punta roma no válida");
  if (calculations.bluntCount(line.bluntCount) === null)
    fail(400, "Introduce entre 1 y 100 puntas romas por pieza.");
  if (mapfre.isLine(line)) {
    if (
      ["bluntUnitPrice", "bluntTariffId", "bluntBaseProvider"].some((key) =>
        Object.hasOwn(line, key),
      )
    )
      fail(400, "MAPFRE usa su propio baremo de punta roma");
    strings(line, {
      mapfreBluntFinish: 10,
      mapfreBluntThickness: 16,
      mapfreBluntCode: 3,
    });
    return;
  }
  if (
    !calculations.bluntSelected(line) ||
    keys.slice(3, 6).some((key) => Object.hasOwn(line, key))
  )
    fail(400, "Forma o tarifa de punta roma incompatible");
  if (
    typeof line.bluntTariffId !== "string" ||
    !/^(?:reuglass|controlglass|agc|manual|custom:.{1,150})$/.test(
      line.bluntTariffId,
    )
  )
    fail(400, "Elige la tarifa de punta roma");
  const source = (ref) => {
    if (typeof ref !== "string" || !ref) return null;
    return (
      /^(reuglass|controlglass|agc)-/i.exec(ref)?.[1].toLowerCase() ||
      "custom:" + ref
    );
  };
  const base = line.bluntBaseProvider;
  if (!["reuglass", "controlglass", "agc", "custom"].includes(base))
    fail(400, "Proveedor base de punta roma no válido");
  const fallback = base === "custom" ? "manual" : base;
  const expected = line.doubleGlazing
    ? [source(line.faceOne) || fallback, source(line.faceTwo) || fallback]
    : [source(line.tariff) || fallback];
  if (!expected.includes(line.bluntTariffId))
    fail(400, "La tarifa de punta roma no coincide con la partida");
  const { missing } = calculations.bluntDetails(line, Number(line.qty));
  if (missing) fail(400, missing);
}
function validateMachiningLine(line) {
  if (line.machining == null) return;
  if (line.kind != null || mapfre.isLine(line))
    fail(400, "Mecanizados no válidos en esta partida");
  if (!Array.isArray(line.machining))
    fail(400, "Lista de mecanizados no válida");
  if (line.machining.length > 20)
    fail(400, "Demasiados mecanizados en una partida");
  const validTypes = calculations.machiningTypes.map((t) => t.id);
  for (const item of line.machining) {
    if (!object(item)) fail(400, "Mecanizado no válido");
    if (!validTypes.includes(item.type))
      fail(400, "Tipo de mecanizado no válido");
    if (item.label != null) text(item.label, 120);
    if (item.type === "otro" && !String(item.label || "").trim())
      fail(400, "Escribe la descripción del mecanizado");
    if (calculations.bluntCount(item.count) === null)
      fail(400, "Introduce entre 1 y 100 unidades por pieza");
    if (calculations.bluntUnitPrice(item.unitPrice) === null)
      fail(400, "Precio de mecanizado no válido");
  }
}
const strings = (v, fields) => {
  for (const [key, max] of Object.entries(fields))
    if (v[key] != null) text(v[key], max);
};
function tree(value, depth = 0, field = "") {
  if (depth > 20) fail(400, "Datos demasiado anidados");
  if (typeof value === "string")
    text(value, field === "drawing" ? 60000 : 10000);
  else if (typeof value === "number" && !Number.isFinite(value))
    fail(400, "Número no válido");
  else if (Array.isArray(value)) {
    if (value.length > 10000) fail(400, "Lista demasiado grande");
    value.forEach((x) => tree(x, depth + 1));
  } else if (object(value))
    for (const [key, v] of Object.entries(value)) {
      text(key, 100, 1);
      if (["__proto__", "constructor", "prototype"].includes(key))
        fail(400, "Clave no permitida");
      tree(v, depth + 1, key);
    }
}
function validateMilestones(record) {
  if (record.hitos == null) return;
  if (
    !object(record.hitos) ||
    Object.entries(record.hitos).some(
      ([key, value]) =>
        !["M", "F", "PM", "MO"].includes(key) || typeof value !== "boolean",
    )
  )
    fail(400, "Hitos no válidos");
}
export function validateValues(values) {
  if (!object(values)) fail(400, "Datos no válidos");
  tree(values);
  if (Object.hasOwn(values, KEYS.pedidosProveedores)) {
    try {
      supplierOrders.validate(values[KEYS.pedidosProveedores]);
    } catch (error) {
      fail(400, error.message);
    }
  }
  if (Object.keys(values).some((k) => !Object.values(KEYS).includes(k)))
    fail(400, "Colección no permitida");
  const result = {};
  for (const [name, key] of Object.entries(KEYS)) {
    const value =
      values[key] ?? (["configuracion", "numeracion"].includes(name) ? {} : []);
    if (["configuracion", "numeracion"].includes(name)) {
      if (!object(value)) fail(400, "Configuración no válida");
      if (name === "numeracion")
        for (const [year, n] of Object.entries(value)) {
          if (!/^\d{4}$/.test(year) || !Number.isSafeInteger(n) || n < 0)
            fail(400, "Numeración no válida");
        }
      if (name === "configuracion") {
        if (value.bluntPrices != null) {
          if (!object(value.bluntPrices))
            fail(400, "Precios de punta roma no válidos");
          for (const [provider, settings] of Object.entries(
            value.bluntPrices,
          )) {
            if (
              !["reuglass", "controlglass", "agc"].includes(provider) ||
              !object(settings)
            )
              fail(400, "Tarifa de punta roma no válida");
            validateBluntPrice(settings.bluntUnitPrice);
          }
        }
        if (value.materialCategories != null) {
          if (
            !Array.isArray(value.materialCategories) ||
            value.materialCategories.length > 500
          )
            fail(400, "Categorías de materiales no válidas");
          for (const category of value.materialCategories)
            text(category, 100, 1);
        }
        if (value.materialMargin != null && value.materialMargin !== "")
          number(value.materialMargin, 0, 10000);
        if (value.vat != null) number(value.vat, 0, 100);
        if (value.energy != null && value.energy !== "") number(value.energy);
        if (value.unit != null && !["mm", "cm", "m"].includes(value.unit))
          fail(400, "Unidad no válida");
        if (value.company != null && !object(value.company))
          fail(400, "Empresa no válida");
        if (value.company)
          strings(value.company, {
            name: 200,
            taxId: 100,
            address: 500,
            phone: 100,
            email: 200,
            conditions: 5000,
            logo: 9500,
          });
        if (
          value.company?.logo &&
          !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
            value.company.logo,
          )
        )
          fail(400, "Logo no válido");
      }
    } else {
      if (
        !Array.isArray(value) ||
        value.length > 5000 ||
        value.some((x) => !object(x))
      )
        fail(400, "Lista no válida");
      if (name !== "catalogo") {
        const ids = value.map((x) =>
          name === "clientes" ? id(x.id || x.nombre) : id(x.id),
        );
        if (new Set(ids).size !== ids.length)
          fail(400, "Referencias duplicadas");
      }
    }
    result[key] = value;
  }
  for (const record of result[KEYS.preciosMateriales]) {
    if (record.offers != null && !Array.isArray(record.offers))
      fail(400, "Ofertas de material no válidas");
    const product = materials.normalizeProduct(record);
    for (const [field, length] of [
      ["name", 200],
      ["category", 100],
      ["unit", 30],
    ])
      if (!text(product[field], length, 1).trim())
        fail(400, "Producto no válido");
    strings(product, { reference: 200 });
    if (product.salePrice != null) number(product.salePrice);
    if (product.barLength != null && product.barLength !== "")
      number(product.barLength, 0.000001, 1000000);
    if (!product.offers.length || product.offers.length > 200)
      fail(400, "Ofertas de material no válidas");
    const ids = new Set();
    for (const offer of product.offers) {
      if (!object(offer) || ids.has(id(offer.id)))
        fail(400, "Oferta de material no válida");
      ids.add(offer.id);
      number(offer.price);
      if (
        offer.listPrice != null ||
        offer.discountPercent != null ||
        offer.priceInputMode != null
      ) {
        number(offer.listPrice);
        number(offer.discountPercent, 0, 100);
        if (!materials.matchesDiscount(offer))
          fail(400, "El coste de compra no coincide con el descuento indicado");
      }
      strings(offer, {
        supplier: 200,
        supplierId: 150,
        date: 100,
        reference: 200,
      });
    }
    if (product.preferredOfferId != null && !ids.has(product.preferredOfferId))
      fail(400, "Oferta preferida no válida");
  }
  const jobs = new Set(result[KEYS.trabajos].map((j) => j.id));
  const legacyStatuses = {
    Instalado: "Instalado pendiente de cobro",
    Colocado: "Instalado pendiente de cobro",
    "Pendiente de cobro": "Instalado pendiente de cobro",
    "En curso": "Medido",
    "En medición": "Medido",
    "En producción": "Medido",
    Presupuestado: "Presupuesto entregado",
  };
  for (const j of result[KEYS.trabajos]) {
    if (typeof j.estado === "string" && Object.hasOwn(legacyStatuses, j.estado))
      j.estado = legacyStatuses[j.estado];
    text(j.cliente, 100, 1);
    if (Object.hasOwn(j, "referencia")) text(j.referencia, 120);
    validateOperations(j);
    strings(j, {
      descripcion: 180,
      direccion: 180,
      poblacion: 100,
      telefono: 30,
      responsable: 80,
      fecha: 10,
      hora: 5,
      estado: 40,
      notas: 1000,
      tipoCliente: 100,
      finalizadoEn: 40,
      archivadoEn: 40,
    });
    if (j.estado !== "Crítico" && !utils.jobStatuses.includes(j.estado))
      fail(400, "Estado no válido");
    validateMilestones(j);
    if (j.historial && !Array.isArray(j.historial))
      fail(400, "Historial no válido");
    if (j.historial)
      j.historial.forEach((h) => {
        if (!object(h)) fail(400, "Historial no válido");
        strings(h, { de: 40, a: 40, fecha: 40, responsable: 100 });
      });
    for (const k of ["facturado", "cobrado"])
      if (j[k] != null && typeof j[k] !== "boolean")
        fail(400, "Control administrativo no válido");
  }
  for (const c of result[KEYS.clientes]) {
    if (c.priceProfile != null) {
      if (
        !object(c.priceProfile) ||
        !["default", "markup", "fixed"].includes(c.priceProfile.mode)
      )
        fail(400, "Perfil de precios no válido");
      number(c.priceProfile.value, 0, 1000000);
    }
    strings(c, {
      nombre: 100,
      telefono: 100,
      direccion: 500,
      nif: 100,
      email: 200,
    });
  }
  // Measurements are kept as a separate collection, including vector sketches.
  return result;
}
KEYS.mediciones = "vidres-mediciones-servidor-v1";
const baseValidate = validateValues;
export function checked(values) {
  const out = baseValidate(values),
    jobs = new Set(out[KEYS.trabajos].map((j) => j.id));
  for (const m of out[KEYS.mediciones]) {
    if (!jobs.has(m.trabajo)) fail(400, "Medición sin trabajo");
    const field = utils.measurementError(m);
    if (field) fail(400, "Medición " + m.id + ": revisa " + field);
    strings(m, { tipo: 100, espesor: 50, observaciones: 1000 });
    if (m.croquis) {
      const s = m.croquis;
      if (
        !object(s) ||
        !Array.isArray(s.strokes) ||
        s.strokes.length > 5000 ||
        !Array.isArray(s.dims || []) ||
        (s.dims || []).length > 60
      )
        fail(400, "Croquis no válido");
      let count = 0;
      const point = (p) => {
        if (
          !Array.isArray(p) ||
          p.length !== 2 ||
          p.some((n) => typeof n !== "number" || !Number.isFinite(n))
        )
          fail(400, "Punto no válido");
      };
      s.strokes.forEach((t) => {
        if (!object(t) || !Array.isArray(t.points))
          fail(400, "Trazo no válido");
        count += t.points.length;
        t.points.forEach(point);
      });
      if (count > 5000) fail(400, "Croquis demasiado grande");
      (s.dims || []).forEach((d) => {
        if (!object(d)) fail(400, "Cota no válida");
        point(d.a);
        point(d.b);
        text(d.valor, 12);
        if (d.unit != null && !["m", "cm", "mm"].includes(d.unit))
          fail(400, "Unidad de cota no válida");
        id(d.id);
      });
      text(s.notes || "", 1000);
    }
  }
  for (const q of out[KEYS.presupuestos]) {
    validateMilestones(q);
    text(q.client, 100);
    strings(q, {
      clientId: 150,
      job: 150,
      date: 40,
      status: 40,
      enviado: 40,
      seguimiento: 40,
      observations: 3000,
    });
    if (
      q.materialExtraMode != null &&
      !["included", "separate"].includes(q.materialExtraMode)
    )
      fail(400, "Presentación del material no válida");
    if (q.clientSource != null && !["quote", "quick"].includes(q.clientSource))
      fail(400, "Origen de cliente no válido");
    if (q.clientData != null) {
      if (!object(q.clientData)) fail(400, "Datos de cliente no válidos");
      strings(q.clientData, {
        taxId: 100,
        phone: 100,
        address: 500,
        email: 200,
      });
    }
    if (q.pdfOptions != null) {
      if (
        !object(q.pdfOptions) ||
        Object.entries(q.pdfOptions).some(
          ([key, value]) =>
            ![
              "dimensions",
              "quantity",
              "area",
              "unitPrice",
              "observations",
              "conditions",
              "validity",
            ].includes(key) || typeof value !== "boolean",
        )
      )
        fail(400, "Opciones de PDF no válidas");
    }
    if (
      q.mapfreIntervention != null &&
      typeof q.mapfreIntervention !== "boolean"
    )
      fail(400, "Estado de intervención MAPFRE no válido");
    if (q.job && !jobs.has(q.job)) fail(400, "Presupuesto sin trabajo");
    if (
      !Array.isArray(q.lines) ||
      !q.lines.length ||
      q.lines.filter((line) => line?.kind !== "material").length > 200
    )
      fail(400, "Líneas no válidas");
    const linkError = calculations.aluminumLinkError(q.lines);
    if (linkError) fail(400, linkError);
    if (
      q.lines.reduce((n, l) => {
        const size =
          l?.vectorSpec == null
            ? 0
            : new TextEncoder().encode(JSON.stringify(l.vectorSpec)).length;
        if (size > 8000) fail(413, "Croquis demasiado grande");
        return (
          n + size + (typeof l?.drawing === "string" ? l.drawing.length : 0)
        );
      }, 0) > 350000
    )
      fail(413, "Demasiados dibujos: reduce el tamaño o divide el presupuesto");
    q.lines.forEach((l) => {
      if (!object(l)) fail(400, "Línea no válida");
      if (
        Object.hasOwn(l, "matricula") &&
        (typeof l.matricula !== "string" || l.matricula.length > 100)
      )
        fail(400, "Matrícula no válida");
      if (l.vectorSpec != null) {
        try {
          quoteVector.validate(l.vectorSpec);
        } catch {
          fail(400, "Croquis no válido");
        }
        const alu = l.kind === "aluminum";
        if (
          l.drawing ||
          mapfre.isLine(l) ||
          (l.kind != null && !alu) ||
          alu !== (l.vectorSpec.family === "aluminum")
        )
          fail(400, "Croquis incompatible con la partida");
        if (
          !alu &&
          (Math.abs(Number(l.w) * 10 - l.vectorSpec.widthMm) > 1e-6 ||
            Math.abs(Number(l.h) * 10 - l.vectorSpec.heightMm) > 1e-6)
        )
          fail(400, "El croquis no coincide con las medidas");
      }
      validateBluntLine(l);
      validateMachiningLine(l);
      if (mapfre.isLine(l)) {
        const error = mapfre.validationError(l);
        if (error) fail(400, error);
        return;
      }
      if (Object.hasOwn(l, "materialPricingMode")) {
        const mode = l.materialPricingMode,
          snapshot = l.materialSnapshot;
        if (
          l.kind !== "material" ||
          !object(snapshot) ||
          !["tariff", "quoteMargin", "customMargin", "fixed"].includes(mode)
        )
          fail(400, "Modo de precio del material no válido");
        if (
          (mode !== "fixed" && l.materialSaleUnitPrice != null) ||
          (mode !== "customMargin" &&
            [l.materialMargin, l.materialMarginBase, l.materialMarginMode].some(
              (v) => v != null,
            ))
        )
          fail(400, "Campos de precio incompatibles con el modo del material");
        if (snapshot.salePrice != null) number(snapshot.salePrice);
        if (snapshot.listPrice != null) number(snapshot.listPrice);
        if (snapshot.supplierId != null) id(snapshot.supplierId);
        if (
          snapshot.discountPercent != null ||
          snapshot.priceInputMode != null
        ) {
          number(snapshot.listPrice);
          number(snapshot.discountPercent, 0, 100);
          if (!materials.matchesDiscount(snapshot))
            fail(400, "El coste del material no coincide con el descuento");
        }
        const result = calculations.materialPricing(l, q.pricing || {});
        if (!result) fail(400, "Datos del precio de material no válidos");
        number(result.cost);
        number(result.sale);
        number(result.unitSale);
      }
      if (l.kind === "aluminum") {
        text(l.description, 3000, 1);
        if (!l.description.trim()) fail(400, "Descripción no válida");
        number(l.amount);
        number(l.aluminumMargin ?? 0, 0, 10000);
        if (
          l.drawing != null &&
          l.drawing !== "" &&
          (typeof l.drawing !== "string" ||
            l.drawing.length > 60000 ||
            !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(l.drawing))
        )
          fail(400, "Dibujo no válido");
        return;
      }
      if (l.kind === "concept" || l.kind === "material") {
        text(l.description, 300, 1);
        if (!l.description.trim()) fail(400, "Descripción no válida");
        if (l.kind === "material" && l.materialSnapshot != null) {
          const material = l.materialSnapshot;
          if (!object(material)) fail(400, "Material no válido");
          id(material.productId);
          id(material.offerId);
          text(material.name, 200, 1);
          text(material.supplier, 200, 1);
          text(material.unit, 30, 1);
          number(material.price);
          if (material.barLength != null)
            number(material.barLength, 0.000001, 1000000);
          number(l.materialQuantity, 0.000001, 1000000);
          if (l.materialUnitPrice != null) number(l.materialUnitPrice);
          if (
            l.materialSaleUnitPrice != null &&
            l.materialSaleUnitPrice !== ""
          ) {
            number(l.materialSaleUnitPrice);
            number(calculations.materialFixedSale(l));
          }
          if (material.unit === "barra") {
            if (!["m", "barra"].includes(l.materialQuantityUnit))
              fail(400, "Unidad de material no válida");
            const length = l.materialBarLength ?? material.barLength;
            if (
              l.materialQuantityUnit === "m" ||
              (length != null && length !== "")
            )
              number(length, 0.000001, 1000000);
          }
          number(calculations.materialCost(l));
        } else number(l.amount);
        if (l.kind === "material") {
          if (
            l.extraMode != null &&
            !["description", "included", "separate"].includes(l.extraMode)
          )
            fail(400, "Presentación del material no válida");
          if (
            l.materialMarginMode != null &&
            !["cost", "sale"].includes(l.materialMarginMode)
          )
            fail(400, "Tipo de margen del material no válido");
          if (l.materialMargin != null && l.materialMargin !== "") {
            number(l.materialMargin, 0, 10000);
            if (
              l.materialMarginMode === "sale" &&
              Number(l.materialMargin) >= 100
            )
              fail(
                400,
                "El margen sobre venta del material debe ser inferior al 100 %",
              );
          }
        }
        return;
      }
      if (l.kind != null) fail(400, "Tipo de línea no válido");
      number(l.w, 0.001);
      number(l.h, 0.001);
      number(l.qty, 1, 100000);
      if (!Number.isInteger(Number(l.qty))) fail(400, "Cantidad no válida");
      number(l.price || 0);
      number(l.edgePrice || 0);
      if (l.thickness != null && l.thickness !== "") number(l.thickness, 0.001);
      if (
        q.pricing?.energyDisabled !== true &&
        q.pricing?.energyMode === "kg" &&
        Number(q.pricing.energy) > 0
      )
        number(l.thickness, 0.001);
      for (const key of ["angles", "curves"]) {
        const value = l["surcharge_" + key];
        if (value != null && value !== "") {
          number(value, 0, 100);
          if (!Number.isInteger(Number(value)))
            fail(400, "Cantidad de recargo no válida");
        }
      }
      for (const key of [
        "blunt",
        "circles",
        "drills",
        "regular",
        "template",
        "irregular",
      ])
        if (
          l["surcharge_" + key] != null &&
          typeof l["surcharge_" + key] !== "boolean"
        )
          fail(400, "Forma de vidrio no válida");
      if (l.mixedFaceTariffs != null && typeof l.mixedFaceTariffs !== "boolean")
        fail(400, "Selección de tarifas de las caras no válida");
      strings(l, { glass: 200, tariff: 150 });
      for (const field of ["sizeSupplement", "areaSupplement"])
        if (l[field] != null && typeof l[field] !== "boolean")
          fail(400, "Activación de recargo no válida");
      if (
        l.supplementFamily != null &&
        !["", "mono", "laminated", "double"].includes(l.supplementFamily)
      )
        fail(400, "Familia de recargo no válida");
      if (
        l.shape != null &&
        !["0", "1", "2", "3", "4", "5", "6"].includes(String(l.shape))
      )
        fail(400, "Forma no válida");
      if (l.extraAmount != null && l.extraAmount !== "") number(l.extraAmount);
      strings(l, { extraDescription: 160 });
      if (
        l.extraMode != null &&
        !["description", "included", "separate"].includes(l.extraMode)
      )
        fail(400, "Presentación del concepto no válida");
      if (
        Number(l.extraAmount) > 0 &&
        l.extraMode === "separate" &&
        !l.extraDescription?.trim()
      )
        fail(400, "Falta la descripción del concepto");
      if (
        l.sides &&
        (!Array.isArray(l.sides) ||
          l.sides.some((s) => !["top", "bottom", "left", "right"].includes(s)))
      )
        fail(400, "Cantos no válidos");
    });
    if (q.pricing) {
      if (!object(q.pricing)) fail(400, "Fiscalidad no válida");
      number(q.pricing.vat ?? 21, 0, 100);
      if (
        q.pricing.priceMode != null &&
        !["markup", "fixed"].includes(q.pricing.priceMode)
      )
        fail(400, "Modo de precio no válido");
      if (q.pricing.priceMode === "fixed")
        number(q.pricing.fixedPrice, 0, 1000000);
      if (
        q.pricing.minimumArea != null &&
        !["auto", "0.35", "0.5", "0.7", "1"].includes(
          String(q.pricing.minimumArea),
        )
      )
        fail(400, "Metraje mínimo no válido");
      if (q.pricing.surchargeRules != null) {
        const rules = q.pricing.surchargeRules;
        const keys = [
          "angles",
          "blunt",
          "curves",
          "circles",
          "drills",
          "regular",
          "template",
          "irregular",
          "longSide",
          "area4",
          "area5",
          "area8",
        ];
        if (
          !object(rules) ||
          Object.entries(rules).some(
            ([key, value]) => !keys.includes(key) || typeof value !== "boolean",
          )
        )
          fail(400, "Reglas de recargos no válidas");
      }
      if (q.pricing.energy) number(q.pricing.energy);
      if (
        q.pricing.energyDisabled != null &&
        typeof q.pricing.energyDisabled !== "boolean"
      )
        fail(400, "Opción del recargo energético no válida");
      if (
        q.pricing.energySeparate != null &&
        typeof q.pricing.energySeparate !== "boolean"
      )
        fail(400, "Presentación del recargo energético no válida");
      if (q.pricing.margin != null && q.pricing.margin !== "")
        number(q.pricing.margin);
      if (
        q.pricing.marginMode != null &&
        !["cost", "sale"].includes(q.pricing.marginMode)
      )
        fail(400, "Tipo de margen no válido");
      if (q.pricing.marginMode === "sale" && Number(q.pricing.margin) >= 100)
        fail(400, "El margen sobre venta debe ser inferior al 100 %");
    }
    if (q.lines.some(calculations.hasLaborFields)) {
      const { errors } = calculations.customerQuoteLines(
        q,
        calculations.quoteDetails(q),
      );
      if (errors.size) fail(400, errors.values().next().value);
    }
  }
  for (const t of out[KEYS.tarifas]) {
    text(t.name, 200, 1);
    number(t.price, 0.001);
    number(t.edge || 0);
    validateBluntPrice(t.bluntUnitPrice);
  }
  for (const supplier of out[KEYS.proveedores]) {
    text(supplier.name, 120, 1);
    if (!supplier.name.trim()) fail(400, "Indica el nombre del proveedor");
    strings(supplier, {
      contact: 150,
      taxId: 50,
      phone: 50,
      email: 200,
      notes: 1000,
    });
  }
  for (const n of out[KEYS.notas]) {
    text(n.texto, 1000, 1);
    strings(n, { cliente: 100, aviso: 40, hora: 5, creada: 40, parte: 150 });
    if (typeof n.hecha !== "boolean") fail(400, "Nota no válida");
  }
  for (const p of out[KEYS.plantillas]) {
    text(p.nombre, 100, 1);
    strings(p, { descripcion: 180, tipoCliente: 100, notas: 1000 });
    if (!Array.isArray(p.piezas) || p.piezas.length > 200)
      fail(400, "Plantilla no válida");
    p.piezas.forEach((v) => {
      if (!object(v)) fail(400, "Pieza no válida");
      strings(v, { tipo: 100, espesor: 50, observaciones: 1000 });
    });
  }
  for (const p of out[KEYS.catalogo]) strings(p, { name: 200, date: 100 });
  return out;
}
export async function state(db) {
  // A single SELECT gives a consistent snapshot including revision, even during concurrent saves.
  const { results } = await db
    .prepare(
      "SELECT w.revision,r.collection,r.id,r.data FROM workspace w LEFT JOIN records r ON 1=1 WHERE w.id=1 ORDER BY r.collection,r.ordinal",
    )
    .all();
  const values = Object.fromEntries(
    Object.entries(KEYS).map(([n, k]) => [
      k,
      ["configuracion", "numeracion"].includes(n) ? {} : [],
    ]),
  );
  for (const r of results)
    if (r.collection in values) {
      const v = JSON.parse(r.data);
      if (Array.isArray(values[r.collection])) values[r.collection].push(v);
      else values[r.collection] = v;
    }
  return { revision: results[0].revision, values };
}
export function stateStatements(db, values) {
  const statements = [db.prepare("DELETE FROM records")];
  for (const [collection, value] of Object.entries(values)) {
    const rows = (Array.isArray(value) ? value : [value]).map(
      (data, ordinal) => ({
        id: Array.isArray(value)
          ? String(data.id || data.nombre || ordinal)
          : "singleton",
        ordinal,
        data,
      }),
    );
    // Bound chunks stay below D1's per-value limit; a large state is never stored in one SQL row.
    let chunk = [],
      size = 0;
    const flush = () => {
      if (!chunk.length) return;
      statements.push(
        db
          .prepare(
            "INSERT INTO records(collection,id,ordinal,data) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.ordinal'),json_extract(value,'$.data') FROM json_each(?)",
          )
          .bind(collection, JSON.stringify(chunk)),
      );
      chunk = [];
      size = 0;
    };
    for (const row of rows) {
      const bytes = new TextEncoder().encode(JSON.stringify(row)).length;
      if (bytes > 500000) fail(413, "Registro demasiado grande");
      if (size + bytes > 800000) flush();
      chunk.push(row);
      size += bytes;
    }
    flush();
  }
  statements.push(
    db
      .prepare(
        "DELETE FROM files WHERE import_id IS NULL AND NOT EXISTS(SELECT 1 FROM records r WHERE r.collection=? AND r.id=files.job_id)",
      )
      .bind(KEYS.trabajos),
  );
  statements.push(
    db.prepare("UPDATE workspace SET revision=revision+1 WHERE id=1"),
  );
  return statements;
}
function preserveOmittedCollections(input, values, previous) {
  if (!Object.hasOwn(input, KEYS.pedidosProveedores))
    values[KEYS.pedidosProveedores] = previous[KEYS.pedidosProveedores];
  const key = KEYS.preciosMateriales;
  if (Object.hasOwn(input, key)) return;
  values[key] = previous[key];
  const config = values[KEYS.configuracion];
  for (const field of ["materialCategories", "materialMargin"])
    if (
      config[field] === undefined &&
      previous[KEYS.configuracion][field] !== undefined
    )
      config[field] = previous[KEYS.configuracion][field];
}
function isPendingInvoice(job) {
  return Boolean(
    job &&
    !job.archivadoEn &&
    !job.facturado &&
    [
      "Instalado pendiente de cobro",
      "Instalado",
      "Colocado",
      "Pendiente de cobro",
    ].includes(job.estado),
  );
}
function checkClosurePhotos(values, files, previous) {
  const owners = new Map(
    files.filter((f) => f.kind === "photos").map((f) => [f.id, f.job_id]),
  );
  const historical = new Map(
    previous?.[KEYS.trabajos].map((j) => [j.id, j.operativa?.cierre?.fotos]),
  );
  for (const job of values[KEYS.trabajos]) {
    const photos = job.operativa?.cierre?.fotos;
    // Do not block unrelated edits to old records with unchanged orphan links.
    if (
      !photos?.length ||
      JSON.stringify(photos) === JSON.stringify(historical.get(job.id))
    )
      continue;
    if (photos.some((id) => owners.get(id) !== job.id))
      fail(
        400,
        "Cierre de " +
          job.id +
          ": falta una foto o pertenece a otro expediente.",
      );
  }
}
export async function saveState(req, db, auth, onNotification) {
  const b = await readJSON(req, 8_000_000);
  if (!Number.isSafeInteger(b.revision) || b.revision < 0)
    fail(400, "Revisión no válida");
  const values = checked(b.values),
    old = await state(db);
  if (old.revision !== b.revision)
    fail(409, "La revisión ha cambiado. Recarga antes de guardar.");
  preserveOmittedCollections(b.values, values, old.values);
  if (values[KEYS.trabajos].some((j) => j.operativa?.cierre?.fotos?.length))
    checkClosurePhotos(values, (await fileList(db)).files, old.values);
  // Do not reuse identifiers of deleted quotations; serialize reservation with the data write.
  for (const [year, n] of Object.entries(old.values[KEYS.numeracion]))
    values[KEYS.numeracion][year] = Math.max(
      n,
      values[KEYS.numeracion][year] || 0,
    );
  await atomic(db, auth, stateStatements(db, values), { revision: b.revision });
  if (onNotification) {
    const previousJobs = new Map(
      old.values[KEYS.trabajos].map((job) => [job.id, job]),
    );
    const jobs = values[KEYS.trabajos];
    const newCount = jobs.filter((job) => !previousJobs.has(job.id)).length;
    const pendingCount = jobs.filter(
      (job) =>
        isPendingInvoice(job) && !isPendingInvoice(previousJobs.get(job.id)),
    ).length;
    if (newCount) onNotification("new-jobs", newCount);
    if (pendingCount) onNotification("pending-invoice", pendingCount);
  }
  return { revision: b.revision + 1, values };
}
export async function fileList(db) {
  const { results } = await db
    .prepare(
      "SELECT w.revision AS workspace_revision,f.* FROM workspace w LEFT JOIN files f ON f.import_id IS NULL AND EXISTS(SELECT 1 FROM records r WHERE r.collection=? AND r.id=f.job_id) WHERE w.id=1 ORDER BY f.id",
    )
    .bind(KEYS.trabajos)
    .all();
  return {
    revision: results[0].workspace_revision,
    files: results.filter((row) => row.id != null),
  };
}
export const publicFile = (r) => ({
  ...JSON.parse(r.metadata),
  id: r.id,
  trabajo: r.job_id,
  kind: r.kind,
  size: r.size,
  sha256: r.sha256,
  version: r.version,
});
export async function productPhotosRoute(req, env, db, auth, path) {
  if (path === "/api/product-photos" && req.method === "GET") {
    const { results } = await db
      .prepare(
        "SELECT product_id AS productId,sha256,size,updated_at AS updatedAt FROM product_photos",
      )
      .all();
    return { photos: results };
  }
  const id = decodeURIComponent(path.slice("/api/product-photos/".length));
  if (!/^[\w.-]{1,160}$/.test(id)) fail(400, "Producto no válido");
  const old = await db
    .prepare("SELECT * FROM product_photos WHERE product_id=?")
    .bind(id)
    .first();
  if (req.method === "GET") {
    const object = old && (await env.FILES.get(old.object_key));
    if (!object) fail(404, "Foto no disponible");
    return new Response(object.body, {
      headers: {
        "Content-Type": old.mime,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  }
  if (req.method === "DELETE") {
    if (old) {
      await db
        .prepare(
          "DELETE FROM product_photos WHERE product_id=? AND object_key=?",
        )
        .bind(id, old.object_key)
        .run();
      await env.FILES.delete(old.object_key);
    }
    return { ok: true };
  }
  if (req.method !== "PUT") fail(405, "Método no permitido");
  const { bytes, size, mime } = await readPhoto(req, 300 * 1024);
  const hash = await digest(bytes);
  const key = "product-photos/" + random(16);
  await env.FILES.put(key, bytes);
  const updatedAt = new Date().toISOString();
  try {
    await db
      .prepare(
        "INSERT INTO product_photos(product_id,object_key,mime,size,sha256,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET object_key=excluded.object_key,mime=excluded.mime,size=excluded.size,sha256=excluded.sha256,updated_at=excluded.updated_at",
      )
      .bind(id, key, mime, size, hash, updatedAt)
      .run();
  } catch (error) {
    await env.FILES.delete(key);
    throw error;
  }
  if (old) await env.FILES.delete(old.object_key);
  return { productId: id, size, sha256: hash, updatedAt };
}
export async function filesRoute(req, env, db, auth, path) {
  if (path === "/api/files" && req.method === "GET") {
    const { revision, files } = await fileList(db);
    return { revision, files: files.map(publicFile) };
  }
  const m = path.match(/^\/api\/files\/([a-f0-9]{32})$/);
  if (!m) return null;
  const file = await db
    .prepare("SELECT * FROM files WHERE id=? AND import_id IS NULL")
    .bind(m[1])
    .first();
  if (req.method === "PUT") {
    const metaRaw = req.headers.get("X-File-Metadata");
    let meta;
    try {
      meta = JSON.parse(decodeURIComponent(metaRaw || ""));
    } catch {
      fail(400, "Metadatos no válidos");
    }
    if (!object(meta)) fail(400, "Metadatos no válidos");
    const kind = meta.kind;
    if (!["photos", "documents"].includes(kind)) fail(400, "Tipo no válido");
    id(meta.trabajo);
    text(meta.nombre, 160, 1);
    strings(meta, { tipo: 40, nota: 180, fecha: 40 });
    const importId = meta.importId || null;
    if (
      !importId &&
      (!Number.isSafeInteger(meta.revision) || meta.revision < 0)
    )
      fail(400, "Revisión no válida");
    if (file && importId) fail(409, "Referencia de archivo duplicada");
    if (importId) {
      if (auth.user.role !== "administrador")
        fail(403, "Solo un administrador puede importar");
      const imp = await db
        .prepare(
          "SELECT * FROM imports WHERE id=? AND owner_id=? AND status='staging'",
        )
        .bind(importId, auth.user.id)
        .first();
      if (!imp) fail(400, "Importación no válida");
    } else if (
      !(await db
        .prepare("SELECT id FROM records WHERE collection=? AND id=?")
        .bind(KEYS.trabajos, meta.trabajo)
        .first())
    )
      fail(400, "Trabajo no encontrado");
    const bytes = await readBytes(req, 8_000_000),
      hash = await digest(bytes);
    const mime = req.headers.get("Content-Type") || "application/octet-stream";
    if (
      kind === "photos" &&
      !["image/jpeg", "image/png", "image/webp"].includes(mime)
    )
      fail(400, "Imagen no admitida");
    const metadata = JSON.stringify({
      nombre: meta.nombre,
      tipo: meta.tipo || "",
      nota: meta.nota || "",
      fecha: meta.fecha || new Date().toISOString(),
      mime,
    });
    const objectKey = random();
    await env.FILES.put(objectKey, bytes, {
      httpMetadata: { contentType: mime },
    });
    try {
      const statements = [
        db
          .prepare(
            `INSERT INTO files(id,kind,job_id,object_key,metadata,size,sha256,owner_id,import_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET object_key=excluded.object_key,metadata=excluded.metadata,size=excluded.size,sha256=excluded.sha256,version=files.version+1 WHERE files.version=? AND files.import_id IS NULL AND files.job_id=excluded.job_id AND files.kind=excluded.kind AND excluded.import_id IS NULL`,
          )
          .bind(
            m[1],
            kind,
            meta.trabajo,
            objectKey,
            metadata,
            bytes.byteLength,
            hash,
            auth.user.id,
            importId,
            new Date().toISOString(),
            Number(meta.version) || 0,
          ),
        db.prepare(
          "INSERT INTO file_assertions(code) SELECT 'FILE_CONFLICT' WHERE changes()!=1",
        ),
      ];
      if (!importId)
        statements.push(
          db.prepare("UPDATE workspace SET revision=revision+1 WHERE id=1"),
        );
      await atomic(db, auth, statements, {
        admin: Boolean(importId),
        importId,
        revision: importId ? null : meta.revision,
      });
    } catch (e) {
      await env.FILES.delete(objectKey).catch(() => {});
      throw e;
    }
    if (file?.object_key)
      await env.FILES.delete(file.object_key).catch(() => {});
    return {
      ok: true,
      id: m[1],
      sha256: hash,
      ...(importId ? {} : { revision: meta.revision + 1 }),
    };
  }
  if (!file) fail(404, "Archivo no encontrado");
  if (
    !(await db
      .prepare("SELECT id FROM records WHERE collection=? AND id=?")
      .bind(KEYS.trabajos, file.job_id)
      .first())
  )
    fail(404, "Archivo no encontrado");
  if (req.method === "GET") {
    const obj = await env.FILES.get(file.object_key);
    if (!obj) fail(404, "Archivo no encontrado");
    const meta = JSON.parse(file.metadata);
    return new Response(obj.body, {
      headers: {
        "Content-Type": meta.mime,
        "Content-Disposition":
          "attachment; filename*=UTF-8''" + encodeURIComponent(meta.nombre),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }
  if (req.method === "DELETE") {
    const b = await readJSON(req);
    if (!Number.isSafeInteger(b.revision) || b.revision < 0)
      fail(400, "Revisión no válida");
    if (file.kind === "photos") {
      const row = await db
        .prepare("SELECT data FROM records WHERE collection=? AND id=?")
        .bind(KEYS.trabajos, file.job_id)
        .first();
      if (
        row &&
        JSON.parse(row.data).operativa?.cierre?.fotos?.includes(file.id)
      )
        fail(400, "Quita primero la foto del cierre del expediente.");
    }
    await atomic(
      db,
      auth,
      [
        db.prepare("DELETE FROM files WHERE id=?").bind(file.id),
        db.prepare("UPDATE workspace SET revision=revision+1 WHERE id=1"),
      ],
      { revision: b.revision },
    );
    await env.FILES.delete(file.object_key).catch(() => {});
    return { ok: true, revision: b.revision + 1 };
  }

  return null;
}
async function readBytes(req, max) {
  const reader = req.body?.getReader();
  if (!reader) fail(400, "Archivo vacío");
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      fail(413, "Archivo demasiado grande");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  return bytes;
}
export async function importsRoute(req, db, auth, path) {
  if (auth.user.role !== "administrador")
    fail(403, "Solo un administrador puede importar");
  if (path === "/admin/imports" && req.method === "POST") {
    const b = await readJSON(req);
    if (!Number.isSafeInteger(b.revision)) fail(400, "Revisión no válida");
    const importId = random(16);
    await atomic(
      db,
      auth,
      [
        db
          .prepare("INSERT INTO imports VALUES(?,?,?,'staging',?)")
          .bind(importId, auth.user.id, b.revision, new Date().toISOString()),
      ],
      { revision: b.revision, admin: true },
    );
    return { id: importId };
  }
  const match = path.match(/^\/admin\/imports\/([a-f0-9]{32})$/);
  if (!match) return null;
  const imp = await db
    .prepare(
      "SELECT * FROM imports WHERE id=? AND owner_id=? AND status='staging'",
    )
    .bind(match[1], auth.user.id)
    .first();
  if (!imp) fail(404, "Importación no encontrada");
  if (req.method === "DELETE") {
    await atomic(
      db,
      auth,
      [
        db
          .prepare("UPDATE imports SET status='cancelled' WHERE id=?")
          .bind(imp.id),
      ],
      { admin: true },
    );
    return { ok: true };
  }
  if (req.method !== "POST") return null;
  const b = await readJSON(req, 8_000_000),
    values = checked(b.values);
  if (!Array.isArray(b.files) || b.files.length > 5000)
    fail(400, "Lista de archivos no válida");
  if (
    b.files.some(
      (f) =>
        !object(f) ||
        typeof f.id !== "string" ||
        !/^([a-f0-9]{32})$/.test(f.id) ||
        typeof f.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(f.sha256) ||
        !Number.isSafeInteger(f.size) ||
        f.size < 0,
    ) ||
    new Set(b.files.map((f) => f.id)).size !== b.files.length
  )
    fail(400, "Manifiesto no válido");
  const { results: files } = await db
    .prepare("SELECT * FROM files WHERE import_id=?")
    .bind(imp.id)
    .all();
  if (
    files.length !== b.files.length ||
    files.some(
      (f) =>
        !b.files.some(
          (x) => x.id === f.id && x.sha256 === f.sha256 && x.size === f.size,
        ),
    )
  )
    fail(400, "No se pudieron verificar los archivos importados");
  const jobs = new Set(values[KEYS.trabajos].map((j) => j.id));
  const keepFiles = b.keepFiles === true;
  if (keepFiles && files.length)
    fail(400, "No se pueden mezclar archivos actuales e importados");
  const inventory = keepFiles ? (await fileList(db)).files : files;
  checkClosurePhotos(values, inventory);
  if (inventory.some((f) => !jobs.has(f.job_id)))
    fail(400, "Archivo sin trabajo");
  const old = await state(db);
  if (old.revision !== imp.revision)
    fail(409, "La revisión ha cambiado. Revisa la copia antes de importar.");
  preserveOmittedCollections(b.values, values, old.values);
  for (const [year, n] of Object.entries(old.values[KEYS.numeracion]))
    values[KEYS.numeracion][year] = Math.max(
      n,
      values[KEYS.numeracion][year] || 0,
    );
  await atomic(
    db,
    auth,
    [
      ...stateStatements(db, values),
      ...(keepFiles
        ? []
        : [db.prepare("DELETE FROM files WHERE import_id IS NULL")]),
      db
        .prepare("UPDATE files SET import_id=NULL WHERE import_id=?")
        .bind(imp.id),
      db
        .prepare(
          "UPDATE imports SET status='committed' WHERE id=? AND status='staging'",
        )
        .bind(imp.id),
      audit(db, auth, "data-import", imp.id),
    ],
    { revision: imp.revision, admin: true, importId: imp.id },
  );
  return { ok: true, revision: imp.revision + 1, values };
}

export async function reserveQuoteNumber(req, db, auth) {
  const body = await readJSON(req);
  if (!Number.isSafeInteger(body.revision) || body.revision < 0)
    fail(400, "Revisión no válida");
  const current = await state(db),
    year = new Intl.DateTimeFormat("en", {
      timeZone: "Europe/Madrid",
      year: "numeric",
    }).format(new Date()),
    prefix = "P-" + year + "-";
  const sequence = { ...current.values[KEYS.numeracion] };
  const max = current.values[KEYS.presupuestos].reduce(
    (n, q) =>
      q.id.startsWith(prefix)
        ? Math.max(n, Number(q.id.slice(prefix.length)) || 0)
        : n,
    sequence[year] || 0,
  );
  if (!Number.isSafeInteger(max + 1)) fail(400, "Numeración agotada");
  sequence[year] = max + 1;
  await atomic(
    db,
    auth,
    [
      db
        .prepare(
          "INSERT INTO records(collection,id,ordinal,data) VALUES(?,'singleton',0,?) ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data",
        )
        .bind(KEYS.numeracion, JSON.stringify(sequence)),
      db.prepare("UPDATE workspace SET revision=revision+1 WHERE id=1"),
    ],
    { revision: body.revision },
  );
  return {
    id: prefix + String(max + 1).padStart(4, "0"),
    numeracion: sequence,
    revision: body.revision + 1,
  };
}

export async function readPhoto(req, limit) {
  if (Number(req.headers.get("content-length")) > limit)
    fail(413, "Foto demasiado grande");
  const reader = req.body?.getReader();
  if (!reader) fail(400, "Foto vacía");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      fail(413, "Foto demasiado grande");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const starts = (signature, start = 0) =>
    signature.every((v, i) => bytes[start + i] === v);
  const mime = starts([255, 216, 255])
    ? "image/jpeg"
    : starts([137, 80, 78, 71, 13, 10, 26, 10])
      ? "image/png"
      : starts([82, 73, 70, 70]) && starts([87, 69, 66, 80], 8)
        ? "image/webp"
        : "";
  if (!mime || mime !== req.headers.get("content-type"))
    fail(415, "Formato de foto no válido");
  return { bytes, size, mime };
}
