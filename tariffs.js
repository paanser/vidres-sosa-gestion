"use strict";
(() => {
  const key = "vs-tariffs-prototype-v1";
  const norm = (s) =>
    String(s || "")
      .trim()
      .toLocaleLowerCase("es");
  function merge(current, items) {
    const result = [],
      index = new Map();
    for (const item of [...current, ...items]) {
      const name = norm(item.name);
      if (!name) continue;
      if (index.has(name)) {
        const i = index.get(name);
        result[i] = { ...result[i], ...item, id: result[i].id };
      } else {
        index.set(name, result.length);
        result.push({ ...item });
      }
    }
    return result;
  }
  // Net glass prices transcribed from pages 1–4. A dash is unavailable, never zero.
  const reuglassRows = [
    ["Float 3", 23.1, null, null],
    ["Float 4", 16.72, null, 29.95],
    ["Float 5", 17.96, 8.98, 31.86],
    ["Float 6", 21.51, 10.75, 36.92],
    ["Float 8", 31.08, 47.09, 48.77],
    ["Float 10", 39.52, 59.88, 60.58],
    ["Float 12", 60.31, 91.37, 100.63],
    ["Float 15", 77.85, 117.95, 158.0],
    ["Float 19", 151.31, null, 291.0],
    ["Mate ácido 4", 28.39, 17.55, 57.87],
    ["Mate ácido 5", 30.15, 18.64, 61.5],
    ["Mate ácido 6", 35.26, 21.8, 70.0],
    ["Mate ácido 8", 46.13, 37.74, 97.0],
    ["Mate ácido 10", 56.01, 45.82, 115.0],
    ["Novomat 5", 60.96, 60.96, null],
    ["Carglass new 4mm", 23.76, 22.7, 43.8],
    ["Carglass incoloro 4mm", 21.78, 20.57, 43.8],
    ["Carglass incoloro 6mm", 31.68, 29.92, 61.0],
    ["Carglass armado incoloro 6", 48.4, null, null],
    ["Baldosilla armada 6mm", 70.0, null, null],
    ["Catedral incoloro", 37.5, null, null],
    ["Catedral Armado", 57.5, 57.5, null],
    ["Flutes 4", 48.37, 48.37, null],
    ["FL 6", 62.94, 62.94, 86.94],
    ["FL 8", 107.78, 107.78, 139.78],
    ["FR 6", 89.18, 89.18, 113.18],
    ["FR 8", 111.3, 111.3, 143.3],
    ["Plata incolora 3", 23.63, null, null],
    ["Plata incolora 4", 26.89, null, null],
    ["Plata incolora 5", 32.58, null, null],
    ["Plata incolora 6", 58.24, null, null],
    ["Plata Gris / Bronce 5", 56.06, null, null],
    ["Plata Mateada 5", 67.52, null, null],
    ["Plata Optica 5", 87.34, null, null],
    ["SNX60 6", null, 46.4, null],
    ["SNX60 44.1", null, 62.03, null],
    ["SNX60 66.1", null, 77.05, null],
    ["SN 70/35 6", null, 30.9, null],
    ["SN 70/35 44.1", null, 43.45, null],
    ["SN 70/35 66.1", null, 60.63, null],
    ["Guardian Sun 4", null, 12.49, null],
    ["Guardian Sun 6", null, 20.18, null],
    ["Guardian Sun 44.1", null, 33.33, null],
    ["Guardian Sun 44.2 P2A", null, 53.88, null],
    ["Guardian Sun 44.2 Acustico P2A", null, 58.86, null],
    ["Guardian Sun 66.1", null, 67.09, null],
    ["WINN 54/31 6", null, 48.01, 94.01],
    ["WINN 54/31 8", null, 81.54, 123.54],
    ["WINN 54/31 44.1", null, 56.19, null],
    ["Climaguard Premium 4", null, 9.44, null],
    ["Climaguard Premium 6", null, 14.89, null],
    ["Climaguard Premium 33.1", null, 30.79, null],
    ["Climaguard Premium 44.1", null, 31.44, null],
    ["Climaguard Premium 44.2 P2A", null, 53.95, null],
    ["Climaguard Premium 44.2 Acustico P2A", null, 59.25, null],
    ["Climaguard Premium 66.1", null, 69.07, null],
    ["Sunguard Royal Blue 20 6", null, 79.52, 83.12],
    ["Sunguard Grey 6", null, 64.36, 70.72],
    ["Sunguard Silver Clear 20 6", null, 66.62, 78.67],
    ["Stopsol Classic Incoloro 5", 40.1, 40.1, 62.11],
    ["Stopsol Classic Incoloro 6", 60.84, 60.84, 79.82],
    ["Stopsol Classic Gris / Bronce 6", 91.65, 91.65, 102.0],
    ["Stopsol Supersilver Incoloro 6", 71.82, 71.82, 79.82],
    ["Stopsol Supersilver Gris / Bronce 6", 91.65, 91.65, 102.0],
    ["Laminado Stopsol Classic 55.1", 133.37, 133.37, null],
    ["Laminado Stopsol Supersilver Gris 66.1", 163.3, 163.3, null],
    ["Laminado 33.1", 26.41, 20.07, null],
    ["Laminado 44.1", 33.14, 25.19, 120.0],
    ["Laminado 55.1", 38.32, 29.12, 150.0],
    ["Laminado 66.1", 44.68, 34.85, 180.0],
    ["Laminado 88.2", 57.95, 52.16, 240.0],
    ["Laminado 33.2", 30.63, 27.03, null],
    ["Laminado 44.2", 36.68, 32.36, null],
    ["Laminado 55.2", 42.94, 37.89, null],
    ["Laminado 66.2", 50.17, 44.26, null],
    ["Laminado 1010.2", 76.44, 68.8, 280.0],
    ["Laminado 1212.2", 96.78, null, 300.0],
    ["Laminado 22.1 mate", 56.78, 51.21, null],
    ["Laminado 33.1 mate", 41.89, 33.16, null],
    ["Laminado 44.1 mate", 49.48, 39.17, 140.0],
    ["Laminado 55.1 mate", 57.67, 52.86, 170.0],
    ["Laminado 66.1 mate", 65.83, 60.35, 200.0],
    ["Laminado 88.2 mate", 95.68, 82.55, 280.0],
    ["Laminado 1010.2 mate", 120.83, 104.24, 310.0],
    ["Laminado 33.1 acústico", 40.07, 31.87, null],
    ["Laminado 44.1 acústico", 45.47, 36.17, null],
    ["Laminado 44.2 acústico P2A", 81.82, 76.48, null],
    ["Laminado 55.1 acústico", 56.02, 57.42, null],
    ["Laminado 55.2 acústico P2A", 87.43, 81.73, null],
    ["Laminado 66.1 acústico", 67.74, 63.12, null],
    ["Laminado 66.2 acústico P2A", 95.42, 89.2, null],
    ["Laminado 88.1 acústico", 115.08, 107.57, null],
    ["Laminado 33.1 color", 47.4, 47.4, null],
    ["Laminado 44.1 color", 56.53, 56.53, 140.0],
    ["Laminado 55.1 color", 66.38, 66.38, 170.0],
    ["Laminado 66.1 color", 76.2, 76.2, 200.0],
    ["Laminado 44.1 mate gris", 172.68, 172.68, null],
    ["Laminado Polar White 33.1", 155.23, 155.23, null],
    ["Laminado Polar White 55.1", 258.02, 258.02, null],
    ["Laminado Espejo Espia 44.1", 165.0, 165.0, null],
    ["Laminado 44.4 P4A", 67.83, 67.83, null],
    ["Laminado 44.6 P5A", 81.14, 81.14, null],
    ["Laminado 66.4 P4A", 87.17, 87.17, null],
    ["Laminado 66.6 P5A", 100.25, 100.25, null],
    ["Laminado 66.8 P6B", 115.14, 115.14, null],
    ["Laminado 666.2", 139.3, 139.3, null],
    ["Laminado 36663.4 (BR2-S)", 296.66, 296.66, null],
    ["Extraclaro 4", 37.91, 37.91, 46.0],
    ["Extraclaro 5", 48.58, 48.58, 57.3],
    ["Extraclaro 6", 56.88, 56.88, 68.51],
    ["Extraclaro 8", 77.44, 77.44, 93.3],
    ["Extraclaro 10", 103.22, 103.22, 119.0],
    ["Extraclaro 12", 136.28, 136.28, 161.3],
    ["Extraclaro 15", 279.71, 279.71, 343.0],
    ["Parsol Gris / Bronce 4", 34.52, 34.52, 46.81],
    ["Parsol Gris / Bronce 5", 43.72, 43.72, 58.21],
    ["Parsol Gris / Bronce 6", 52.35, 52.35, 69.62],
    ["Parsol Gris / Bronce 8", 70.21, 70.21, 109.58],
    ["Parsol Gris / Bronce 10", 89.81, 89.81, 113.51],
    ["Madras 4mm", 162.7, 162.7, null],
    ["Brillglass 4mm", 201.1, 201.1, null],
    ["Brillglass Elegant 4mm", 216.3, 216.3, null],
    ["Velglass", 30.42, null, null],
    ["Neoceram 4mm", 545.94, null, null],
    ["Pyrobel EI-30", 621.75, null, null],
    ["Pyrobel EI-60", 803.31, null, null],
    ["Lacobel blanco 9010 4", 60.94, null, null],
    ["Lacobel negro 9005 4", 60.94, null, null],
    ["Lacobel Pure White 9003 4", 82.33, null, null],
    ["Lacobel blanco 9010 5", 70.35, null, null],
    ["Lacobel negro 9005 5", 70.35, null, null],
    ["Lacobel blanco 9010 6", 85.84, null, null],
    ["Lacobel negro 9005 6", 85.84, null, null],
    ["Lacobel color 4", 108.75, null, null],
    ["Lacobel color 5", 109.93, null, null],
    ["Lacobel color 6", 111.12, null, null],
    ["1010.2 DOT incoloro", 202.5, null, null],
    ["1010.2 DOT translucido", 222.75, null, null],
  ];
  const providers = [
    {
      id: "reuglass",
      label: "Reuglass",
      pdf: "documents/tarifa-reuglass.pdf",
      defaultDoubleBase: 27,
    },
    {
      id: "controlglass",
      label: "Control Glass 2026",
      pdf: "documents/tarifa-controlglass-2026.pdf",
      defaultDoubleBase: "",
    },
    {
      id: "agc",
      label: "AGC",
      defaultDoubleBase: "",
    },
    {
      id: "mapfre",
      label: "MAPFRE 2026 · Aseguradora",
      kind: "insurer",
    },
    {
      id: "custom",
      label: "Tarifas propias (CSV / manual)",
    },
  ];
  function providerOf(itemOrId) {
    if (!itemOrId) return "reuglass";
    if (typeof itemOrId === "object") {
      if (itemOrId.provider) return itemOrId.provider;
      return providerOf(itemOrId.id || itemOrId.name || "");
    }
    const text = String(itemOrId).trim();
    if (text.startsWith("mapfre-2026-")) return "mapfre";
    if (/^controlglass-/i.test(text) || /^Tarifa Control Glass\b/i.test(text))
      return "controlglass";
    if (/^agc-/i.test(text) || /^Tarifa AGC\b/i.test(text)) return "agc";
    if (/^reuglass-/i.test(text) || /^Tarifa Reuglass\b/i.test(text))
      return "reuglass";
    return "custom";
  }
  const bluntProviders = ["reuglass", "controlglass", "agc"];
  function bluntTariffId(provider, tariff) {
    return bluntProviders.includes(provider)
      ? provider
      : provider === "custom" && tariff
        ? "custom:" + tariff
        : "manual";
  }
  function bluntPrice(id, config, custom) {
    if (bluntProviders.includes(id))
      return config.bluntPrices?.[id]?.bluntUnitPrice ?? null;
    if (id.startsWith("custom:"))
      return (
        custom.find((item) => item.id === id.slice(7))?.bluntUnitPrice ?? null
      );
    return null;
  }
  const modes = ["MF", "Sustituciones", "Templado"];
  const reuglassBuiltin = reuglassRows.flatMap(([name, ...prices], row) =>
    prices.flatMap((price, column) =>
      price === null
        ? []
        : [
            {
              id: `reuglass-${row + 1}-${column}`,
              name: `Tarifa Reuglass · ${name} · ${modes[column]}`,
              price,
              edge: 0,
              provider: "reuglass",
            },
          ],
    ),
  );
  // Control Glass 2026 V7 (págs. 2–5): [nombre, MF (corte/laminado), Templado]. Guion = no disponible.
  const controlGlassRows = [
    // Pág. 2 · Vidrio plano por espesor
    ["Float incoloro 3 mm", 14.61, null],
    ["Float incoloro 4 mm", 14.63, 21.0],
    ["Float incoloro 5 mm", 18.31, 26.0],
    ["Float incoloro 6 mm", 21.97, 31.0],
    ["Float incoloro 8 mm", 29.88, 42.0],
    ["Float incoloro 10 mm", 38.07, 53.0],
    ["Float incoloro 12 mm", 54.9, 72.0],
    ["Float incoloro 15 mm", 105.39, 124.0],
    ["Float incoloro 19 mm", 149.73, 201.0],
    ["Ultraclear 3 mm", 21.36, null],
    ["Ultraclear 4 mm", 28.83, 32.0],
    ["Ultraclear 5 mm", 36.86, 41.0],
    ["Ultraclear 6 mm", 44.14, 51.0],
    ["Ultraclear 8 mm", 59.54, 66.0],
    ["Ultraclear 10 mm", 75.73, 84.0],
    ["Ultraclear 12 mm", 105.27, 112.0],
    ["Ultraclear 15 mm", 186.38, 187.0],
    ["Mate 3 mm", 23.18, null],
    ["Mate 4 mm", 25.71, 31.0],
    ["Mate 5 mm", 31.05, 38.0],
    ["Mate 6 mm", 36.06, 46.0],
    ["Mate 8 mm", 45.03, 56.0],
    ["Mate 10 mm", 54.67, 68.0],
    ["Mate 12 mm", 77.37, null],
    ["Mate 15 mm", 101.87, null],
    ["Parsol Gris 4 mm", 25.34, null],
    ["Parsol Gris 5 mm", 32.18, null],
    ["Parsol Gris 6 mm", 38.53, null],
    ["Parsol Gris 10 mm", 51.69, null],
    ["Parsol Gris 12 mm", 66.41, null],
    ["Parsol Bronce 4 mm", 25.34, null],
    ["Parsol Bronce 5 mm", 32.18, null],
    ["Parsol Bronce 6 mm", 38.53, null],
    ["Parsol Bronce 10 mm", 51.69, null],
    ["Parsol Bronce 12 mm", 66.41, null],
    ["Parsol Verde 4 mm", 25.34, null],
    ["Parsol Verde 5 mm", 32.18, null],
    ["Parsol Verde 6 mm", 38.53, null],
    ["Parsol Verde 10 mm", 51.69, null],
    ["Parsol Verde 12 mm", 66.41, null],
    ["Parsol Gris / Bronce 4 mm", null, 32.0],
    ["Parsol Gris / Bronce 5 mm", null, 40.0],
    ["Parsol Gris / Bronce 6 mm", null, 48.0],
    ["Parsol Gris / Bronce 8 mm", null, 64.0],
    ["Parsol Gris / Bronce 10 mm", null, 82.0],
    ["Parsol Gris / Bronce Mate 6 mm", 51.2, 62.0],
    ["Parsol Gris / Bronce Mate 8 mm", 62.1, 75.0],
    ["Micropunto Incoloro 4 mm", 106.63, 113.0],
    ["Micropunto Incoloro 5 mm", 110.31, 118.0],
    ["Micropunto Incoloro 6 mm", 113.17, 123.0],
    ["Micropunto Incoloro 8 mm", 121.88, 134.0],
    ["Micropunto Incoloro 10 mm", 130.07, 145.0],
    ["Micropunto Incoloro 12 mm", 146.9, 164.0],
    ["Micropunto Incoloro 15 mm", 197.39, 216.0],
    ["Micropunto Incoloro 19 mm", null, 293.0],
    ["Micropunto Ultraclear 4 mm", 120.83, 124.0],
    ["Micropunto Ultraclear 5 mm", 128.86, 133.0],
    ["Micropunto Ultraclear 6 mm", 136.14, 143.0],
    ["Micropunto Ultraclear 8 mm", 151.54, 158.0],
    ["Micropunto Ultraclear 10 mm", 167.73, 176.0],
    ["Micropunto Ultraclear 12 mm", 197.27, 204.0],
    ["Micropunto Ultraclear 15 mm", 278.38, 279.0],
    // Pág. 2 · Otros vidrios al corte
    ["Espejo 3 mm", 23.35, null],
    ["Espejo 4 mm", 27.82, null],
    ["Espejo 5 mm", 32.65, null],
    ["Espejo 6 mm", 42.31, null],
    ["Solar.lite Clear (reflex) 4 mm", 27.43, null],
    ["Solar.lite Clear (reflex) 5 mm", 30.64, null],
    ["Solar.lite Clear (reflex) 6 mm", 43.42, null],
    ["Dicroico 10 mm", 115.0, 129.0],
    ["Lacoglass Negro 4 mm", 26.17, null],
    ["Lacoglass Negro 6 mm", 39.15, null],
    ["Lacoglass Ultrablanco 4 mm", 37.58, null],
    ["Lacoglass Ultrablanco 6 mm", 55.59, null],
    ["Novomat Blanco 4 mm", 46.45, null],
    ["Novomat Blanco 10 mm", 105.8, null],
    ["Clarglas 4 mm", 19.07, 29.0],
    ["Clarglas 6 mm", 34.36, 48.0],
    ["Clarglas 8 mm", 38.64, 56.8],
    ["Clarglas 10 mm", 48.3, 71.0],
    ["Clarglas New 4 mm", 28.54, null],
    ["Armado 6 mm", 43.48, null],
    ["Mirastar 6 mm", 52.88, 66.0],
    ["Mirastar 8 mm", 74.64, 91.0],
    ["Canalite 4 mm", 33.49, 42.0],
    ["Canalite 6 mm", 52.67, 65.0],
    ["Canalite 8 mm", 73.21, 86.0],
    ["Canalite 10 mm", 94.6, 110.0],
    ["Dark Grey 6 mm", 66.49, 65.0],
    ["Dark Grey 8 mm", 87.06, 99.0],
    ["Dark Grey 10 mm", 108.81, 123.0],
    // Pág. 2 · Vidrios de precio unitario
    ["Neoceram (mín. 0,10 m²)", 345.0, null],
    ["Velglass", 31.83, null],
    ["Sencillo", 15.38, null],
    // Pág. 3 · Laminados a medida fija
    ["Laminado Float incoloro 33.1", 27.37, null],
    ["Laminado Float incoloro 44.1", 33.11, null],
    ["Laminado Float incoloro 55.1", 39.04, null],
    ["Laminado Float incoloro 66.1", 45.14, null],
    ["Laminado Float incoloro 88.1", 64.7, null],
    ["Laminado Float incoloro 1010.2", 83.02, null],
    ["Laminado Float incoloro 1212.2", 122.98, null],
    ["Laminado Float incoloro 1515.2", 208.21, null],
    ["Laminado Float incoloro 1919.2", 432.84, null],
    ["Laminado Ultraclear 44.1", 63.15, null],
    ["Laminado Ultraclear 55.1", 71.76, null],
    ["Laminado Ultraclear 66.1", 85.42, null],
    ["Laminado Ultraclear 88.1", 99.08, null],
    ["Laminado Ultraclear 1010.2", 131.65, null],
    ["Laminado Ultraclear 1212.2", 172.11, null],
    ["Laminado Ultraclear 1515.2", 191.08, null],
    ["Laminado Ultraclear 1919.2", 343.4, null],
    ["Laminado Solar Control 74/49 33.1", 61.78, null],
    ["Laminado Solar Control 74/49 44.1", 67.52, null],
    ["Laminado Solar Control 74/49 55.1", 73.45, null],
    ["Laminado Solar Control 74/49 66.1", 79.55, null],
    ["Laminado Solar Control 74/49 88.1", 99.11, null],
    ["Laminado Solar Control 74/49 1010.2", 117.43, null],
    ["Laminado Solar Control 74/49 1212.2", 157.39, null],
    ["Laminado Solar Control 74/49 1515.2", 242.62, null],
    ["Laminado Solar Control 74/49 1919.2", 467.25, null],
    // Pág. 3 · Laminados PROTEK P.S.
    ["Protek P409 4+4 (9,5 mm · P4A)", 64.0, null],
    ["Protek P411 5+5 (11,5 mm · P4A)", 70.38, null],
    ["Protek P413 6+6 (13,5 mm · P4A)", 72.57, null],
    ["Protek P510 4+4 (10,5 mm · P5A)", 79.7, null],
    ["Protek P513 5+5 (12,5 mm · P5A)", 83.26, null],
    ["Protek P515 6+6 (14,5 mm · P5A)", 85.91, null],
    ["Protek P615 M 4+4+4 (15 mm · P6B)", 115.49, null],
    ["Protek P615 6+6 (15 mm · P6B)", 101.09, null],
    // Pág. 3 · Laminados PROTEK GPLUS
    ["Protek GP611 12 mm (P6B)", 644.05, null],
    ["Protek GP713 13 mm (P7B)", 658.37, null],
    ["Protek GP818 18 mm (P8B)", 685.21, null],
    ["Protek GP618 antiproyección 18 mm (P6B)", 812.22, null],
    // Pág. 3 · DEFENDER Vidrio antibala
    ["Defender DF114 BR1 13,5 mm", 100.63, null],
    ["Defender DF223 BR2 22,6 mm", 210.92, null],
    ["Defender DF324 BR3 23,8 mm", 218.4, null],
    ["Defender DF433 BR4 32,5 mm", 247.17, null],
    // Pág. 4 · Composiciones especiales
    ["Laminado 6+6+6 incoloro", 91.69, null],
    ["Laminado 10+10 antideslizante (Aluminium, Incus, Lunaris)", 231.44, null],
    ["Laminado 10+10 antideslizante (Dreams o Elegance)", 205.72, null],
    [
      "Laminado 10+10+6 antideslizante (Aluminium, Incus, Lunaris)",
      250.3,
      null,
    ],
    // Pág. 5 · Templado-laminado
    ["Laminado 44.2", null, 64.18],
    ["Laminado 55.2", null, 72.71],
    ["Laminado 66.2", null, 81.18],
    ["Laminado 88.4", null, 113.25],
    ["Laminado 1010.4", null, 130.28],
    ["Laminado 1212.4", null, 163.26],
    ["Laminado 1515.4", null, 283.61],
    ["Laminado 1919.4", null, 402.0],
  ];
  // Pág. 7 · Suplementos por tipo de luna (57 sustituciones UVA)
  const controlGlassSubstitutions = [
    ["Float 5 mm", 4.47],
    ["Float 6 mm", 7.25],
    ["Float 8 mm", 15.26],
    ["Float 10 mm", 24.33],
    ["Clarglas 4 mm incoloro", 12.65],
    ["Clarglas New 4 mm incoloro", 15.53],
    ["Armado incoloro", 29.72],
    ["Laminado 3+3", 16.49],
    ["Laminado 4+4", 22.23],
    ["Laminado 5+5", 27.03],
    ["Laminado 6+6", 31.96],
    ["Laminado 8+8", 58.7],
    ["Laminado 10+10", 84.0],
    ["Protek PS 409", 43.83],
    ["Protek PS 413", 57.37],
    ["Protek PS 510", 60.52],
    ["Protek PS 513", 66.09],
    ["Templado 4 mm", 19.13],
    ["Templado 5 mm", 23.93],
    ["Templado 6 mm", 28.71],
    ["Templado 8 mm", 38.8],
    ["Templado 10 mm", 49.12],
    ["Parsol gris / bronce / verde 4 mm", 14.79],
    ["Solar.lite Clear 6 mm (reflex)", 36.8],
    ["Mate 4 mm", 12.86],
    ["Mate 5 mm", 15.53],
    ["Mate 6 mm", 18.03],
    ["Climaguard 4 mm", 5.2],
    ["Climaguard 6 mm", 12.85],
    ["Climaguard 8 mm", 25.61],
    ["Climaguard 4 mm templado", 19.85],
    ["Climaguard 6 mm templado", 32.03],
    ["Climaguard 8 mm templado", 51.45],
    ["Laminado 3+3 Climaguard", 26.0],
    ["Laminado 4+4 Climaguard", 27.9],
    ["Laminado 4+4.2 Climaguard", 32.9],
    ["Laminado 6+6 Climaguard", 42.75],
    ["Laminado 8+8 Climaguard", 69.07],
    ["Guardian Sun 4 mm", 14.42],
    ["Guardian Sun 6 mm", 24.98],
    ["Guardian Sun 8 mm", 35.04],
    ["Guardian Sun 4 mm templado", 27.41],
    ["Guardian Sun 6 mm templado", 44.31],
    ["Guardian Sun 8 mm templado", 66.15],
    ["Guardian Sun 10 mm templado", 77.44],
    ["Laminado 3+3.2 Guardian Sun", 41.58],
    ["Laminado 4+4 Guardian Sun", 41.16],
    ["Laminado 4+4.2 Guardian Sun", 46.57],
    ["Laminado 6+6 Guardian Sun", 55.44],
    ["Laminado 8+8.2 Guardian Sun", 75.94],
    ["SunGuard SNX60 4 mm", 29.82],
    ["SunGuard SNX60 6 mm", 40.43],
    ["SunGuard SNX60 6 mm templado", 59.18],
    ["SunGuard SNX60 8 mm templado", 70.89],
    ["Laminado 4+4 SunGuard SNX60", 64.75],
    ["Laminado 6+6 SunGuard SNX60", 76.94],
    ["SunGuard Royal Blue HD 20 6 mm templado", 44.28],
  ];
  const controlGlassBuiltin = [
    ...controlGlassRows.flatMap(([name, mf, tempered], row) =>
      [
        mf === null
          ? null
          : {
              id: `controlglass-${row + 1}-0`,
              name: `Tarifa Control Glass · ${name} · MF`,
              price: mf,
              edge: 0,
              provider: "controlglass",
            },
        tempered === null
          ? null
          : {
              id: `controlglass-${row + 1}-2`,
              name: `Tarifa Control Glass · ${name} · Templado`,
              price: tempered,
              edge: 0,
              provider: "controlglass",
            },
      ].filter(Boolean),
    ),
    ...controlGlassSubstitutions.map(([name, price], i) => ({
      id: `controlglass-sub-${i + 1}`,
      name: `Tarifa Control Glass · ${name} · Sustituciones`,
      price,
      edge: 0,
      provider: "controlglass",
    })),
  ];
  // AGC (Articulos C V1 marzo 20, págs. 1–9): [nombre, Precio neto, HE Cortada, MF].
  // Excluidas las 18 filas #¡REF! y Clearsight double AR 6mm on Clearvision (0,00).
  const agcRows = [
    // Pág. 1
    ["Planibel Clear 1,9mm", 7.02, 8.07, 11.23],
    ["Planibel Clearlite 3mm", 6.48, 7.45, 10.37],
    ["Planibel Clearlite 4mm", 7.45, 8.57, 11.92],
    ["Planibel Clearlite 5mm", 9.46, 10.88, 15.13],
    ["Planibel Clearlite 6mm", 11.32, 13.02, 18.11],
    ["Planibel Clearlite 8mm", 15.19, 17.47, 24.31],
    ["Planibel Clearlite 10mm", 19.51, 22.44, 31.22],
    ["Planibel Clearlite 12mm", 28.53, 32.81, 45.64],
    ["Planibel Linea Azurra 15mm", 51.37, 59.07, 82.19],
    ["Planibel Linea Azurra 19mm", 63.22, 72.7, 101.15],
    ["Planibel Linea Azurra 25mm", 81.77, 94.03, 130.83],
    ["Matobel glass one-side 1.9mm", 18.53, 21.31, 29.65],
    ["SV Picture base clara", 17.54, 20.17, 28.06],
    ["Planibel Bronze 3mm", 11.49, 13.21, 18.38],
    ["Planibel Grey 3mm", 11.49, 13.21, 18.38],
    ["Planibel Green 4mm", 13.52, 15.54, 21.63],
    ["Planibel Grey 4mm", 13.52, 15.54, 21.63],
    ["Planibel Bronce 4mm", 13.52, 15.54, 21.63],
    ["Planibel Green 5mm", 17.16, 19.74, 27.46],
    ["Planibel Grey 5mm", 17.16, 19.74, 27.46],
    ["Planibel Bronce 5mm", 17.16, 19.74, 27.46],
    ["Planibel Green 6mm", 20.54, 23.63, 32.87],
    ["Planibel Grey 6mm", 20.54, 23.63, 32.87],
    ["Planibel Bronce 6mm", 20.54, 23.63, 32.87],
    ["Planibel Grey 8mm", 27.57, 31.71, 44.12],
    ["Planibel Green 8mm", 27.57, 31.71, 44.12],
    ["Planibel Bronce 8mm", 27.57, 31.71, 44.12],
    ["Planibel Green 10mm", 35.42, 40.74, 56.68],
    ["Planibel Grey 10mm", 35.42, 40.74, 56.68],
    ["Planibel Bronce 10mm", 35.42, 40.74, 56.68],
    ["Mirox MNGE Clear 2mm", 16.41, 18.87, 26.26],
    ["Mirox MNGE Clear 3mm", 10.91, 12.55, 17.46],
    ["Mirox MNGE Clear 4mm", 12.71, 14.62, 20.34],
    ["Mirox MNGE Clear 5mm", 15.26, 17.55, 24.41],
    ["Mirox MNGE Clear 6mm", 18.44, 21.2, 29.5],
    ["MIROX 4GREEN CLEAR 3MM", 15.73, 18.09, 25.17],
    ["MIROX 4GREEN CLEAR 4MM", 17.83, 20.51, 28.53],
    ["MIROX 4GREEN CLEAR 5MM", 20.8, 23.92, 33.28],
    ["Mirox MNGE Clear Safe 3mm", 24.19, 27.82, 38.7],
    ["Mirox MNGE Clear Safe 4mm", 20.33, 23.38, 32.53],
    ["Mirox MNGE Clear Safe 5mm", 23.3, 26.8, 37.28],
    ["Mirox MNGE Grey 3mm", 18.69, 21.49, 29.9],
    // Pág. 2
    ["Mirox MNGE Grey 4mm", 22.25, 25.59, 35.6],
    ["Mirox MNGE Grey 5mm", 26.7, 30.71, 42.72],
    ["Mirox MNGE Bronze 3mm", 18.69, 21.49, 29.9],
    ["Mirox MNGE Bronze 4mm", 22.25, 25.59, 35.6],
    ["Mirox MNGE Bronze 5mm", 26.7, 30.71, 42.72],
    ["Mirox MNGE Green 5mm", 26.7, 30.71, 42.72],
    ["I Crepi 4mm (Carglass)", 9.52, 10.95, 16.67],
    ["Kathedral Klein Clear 4mm", 16.61, 19.11, 29.07],
    ["Atlantic Clear 4mm (Monumental)", 16.61, 19.11, 29.07],
    ["I Krizet Clear 4mm", 16.61, 19.11, 29.07],
    ["I KURA CLAIR 4MM (Iguazú)", 12.13, 13.95, 21.23],
    ["I Screen Clear 4mm (New Carglass)", 16.61, 19.11, 29.07],
    ["I Gothic Clear 4mm", 20.6, 23.69, 36.05],
    ["I Crepi 6mm (Carglass)", 18.44, 21.21, 32.27],
    ["I Crepi 8mm (Carglass)", 25.48, 29.3, 44.59],
    ["I Crepi 10mm (Carglass)", 66.29, 76.23, 116.0],
    ["I CLARGLAS WIRED CLEAR 6MM (Armado)", 24.05, 27.66, 42.09],
    ["Patterned Glass 130 Clear 5mm", 21.6, 24.84, 37.8],
    ["I Listral 151 5", 20.56, 23.64, 35.98],
    ['CLEAR WIRED 0 1" 6 MM (Kathedral Armado)', 26.61, 30.61, 46.57],
    ["I BALDOSILLA ARMADA INCOLORO 6MM", 34.35, 39.5, 60.11],
    ["IN U-GLAS CLEAR 6MM", 64.0, 73.6, 112.0],
    ["IN U-GLASS WIRED CLEAR 6 MM", 31.67, 36.42, 55.42],
    ["Stratobel Clear 22.1", 21.44, 24.66, 33.97],
    ["Stratobel Clearlite 33.1", 16.3, 18.74, 24.79],
    ["Stratobel Clearlite 44.1", 18.64, 21.43, 30.54],
    ["Stratobel Clearlite 55.1", 21.4, 24.61, 35.34],
    ["Stratobel Clearlite 66.1", 24.16, 27.79, 40.08],
    ["Stratobel Clearlite 88.1", 32.28, 37.12, 57.78],
    ["Stratobel ClearliteTerra Brown 33.1", 20.99, 24.14, 36.09],
    ["Stratobel ClearliteTerra Brown 44.1", 23.52, 27.05, 41.85],
    ["Stratobel ClearliteTerra Brown 55.1", 26.28, 30.22, 46.65],
    ["Stratobel Clearlite Terra Brown 66.1", 29.39, 33.8, 51.39],
    ["Stratobel Clearlite Mineral Grey 33.1", 21.24, 24.42, 41.52],
    ["Stratobel Clearlite Mineral Grey 44.1", 23.8, 27.37, 41.85],
    ["Stratobel Clearlite Mineral Grey 55.1", 26.6, 30.58, 46.65],
    ["Stratobel Clearlite White Mat 65 22.1", 26.56, 30.54, 50.51],
    ["Stratobel Clearlite White Mat 65 33.1", 21.06, 24.22, 41.32],
    // Pág. 3
    ["Stratobel Clearlite White Mat 65 44.1", 23.62, 27.16, 47.08],
    ["Stratobel Clearlite White Mat 65 55.1", 26.42, 30.38, 51.88],
    ["Stratobel Clearlite White Mat 65 66.1", 29.21, 33.6, 56.62],
    ["Stratobel Clearlite White Mat 65 88.1", 37.43, 43.04, 74.32],
    ["Stratobel Stone Grey&White mat 65 55.2", 34.93, 40.17, 88.33],
    ["Stratophone Clearlite 33.1", 22.39, 25.75, 43.2],
    ["Stratophone Clearlite 44.1", 25.18, 28.96, 49.22],
    ["Stratophone Clearlite 55.1", 28.23, 32.47, 54.23],
    ["Stratophone Clearlite 66.1", 31.29, 35.98, 59.19],
    ["Stratophone Clearlite 88.1", 40.25, 46.28, 77.69],
    ["Stratobel Clearlite 10/10.2", 56.55, 65.04, 78.61],
    ["Stratobel Clearlite 12/12.2", 60.84, 69.96, 98.75],
    ["Stratobel Clearlite White Mat 65 10/10.2", 62.52, 71.9, 102.28],
    ["Stratobel Clear pvb mat 65 12/12.2", 86.13, 99.05, 122.43],
    ["Stratobel Clearlite 66.2 P2A", 34.39, 39.55, 49.34],
    ["Stratobel Clearlite 88.2", 44.69, 51.39, 63.63],
    ["Stratobel Clear 666.2 P3A", 64.96, 74.7, 77.94],
    ["Stratobel Clearlite 44.4 P4A", 39.12, 44.99, 55.1],
    ["Stratobel Clearlite 44.6 P5A", 47.48, 54.6, 79.08],
    ["Stratobel Clearlite 66.4 P4A", 48.66, 55.96, 65.07],
    ["Stratobel Clearlite 66.6 P5A", 57.12, 65.69, 87.75],
    ["Stratobel Security P6B 15 502-2", 68.88, 79.21, 101.08],
    ["Stratobel Security P6B 18", 106.37, 122.32, 144.84],
    ["Stratobel Security P7B 21 103-7", 331.63, 381.38, 193.41],
    ["Stratobel Security BR2-S 902-7-B", null, null, 171.71],
    ["Stratobel Security BR3-S 403-5-B", null, null, 308.7],
    ["Stratobel Security BR4-S 004-8-B", null, null, 337.49],
    ["Stratobel Security BR5-S 504-4-B", null, null, 394.68],
    ["Stratobel Strong on Clearlite 88.2", 80.26, 92.3, 90.22],
    ["Stratobel Strong on Clearlite 1010.2", 94.21, 108.34, 109.51],
    ["Luxclear Protect 55.1", 49.48, 56.91, 86.6],
    ["Polished Wired Safety Glass 7mm", 97.79, 112.46, 156.46],
    ["I Flutes Clear 4mm", 17.31, 19.9, 29.42],
    ["I Flutes Clear 6mm", 26.31, 30.25, 44.72],
    ["I DELTA CLAIR 4MM", 19.81, 22.78, 33.67],
    ["I DELTA CLAIR MATE 4MM", 26.86, 30.89, 45.66],
    ["I CHINCHILLA CLAIR 4MM", 17.31, 19.9, 29.42],
    ["I Raywall 45 Clear 4mm", 19.81, 22.78, 33.67],
    ["I Raywall 90T Clear 4mm", 19.81, 22.78, 33.67],
    ["I Raywall 90T Clear 8mm", 41.6, 47.84, 70.71],
    ["Lacobel 1015 Beige Light 4mm", 29.02, 33.38, 46.44],
    ["Lacobel 1236 Brown Light 4mm", 29.02, 33.38, 46.44],
    // Pág. 4
    ["Lacobel Red Luminous 1586 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Green Teal 4020 TR 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Blue Vintage 4520 TR 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Green Artichoke 4620 TR 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Blue Shadow 7000 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Grey Classic 7035 4mm", 29.02, 33.38, 46.44],
    ["Lacobel 7016 Anthracite Authentic 4mm", 29.02, 33.38, 46.44],
    ["Lacobel 7016 Anthracite Authentic 6mm", 29.02, 33.38, 46.44],
    ["Lacobel Brown Natural 7013 4mm", 29.02, 33.38, 46.44],
    ["Lacobel 8615 Green Soft 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Green Sage 8715 4mm", 29.02, 33.38, 46.44],
    ["Lacobel 8815 Red Terracotta 4mm", 29.02, 33.38, 46.44],
    ["Lacobel Copper Rich 0128 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Black Starlight 0337 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Taupe Metal 0627 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 1014 Beige Classic 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 1023 RICH YELLOW 4MM", 37.73, 43.39, 60.37],
    ["Lacobel 1164 Green Luminous 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 1227 Blue Classic 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 1603 Blue Pastel 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Green Pastel 1604 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Orange Classic 2001 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 3004 Red Dark 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 4006 Fuchsia 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Yellow Yuzu 4120 EX 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Blue Ice 4220 EX 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Pink Nude 4320 EX 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Orange Tangerine 4420 TR 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 8017 Brown Dark 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Grey Metal 9006 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 9007 Aluminium Rich 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Brown Starlight 9015 4mm", 37.73, 43.39, 60.37],
    ["Lacobel White Traffic 9016 EX 4mm", 37.73, 43.39, 60.37],
    ["Lacobel White Extrasoft 9110 EX 4mm", 37.73, 43.39, 60.37],
    ["Lacobel Copper Metal 9115 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 9005 Black Classic 3mm", 22.99, 26.44, 36.78],
    ["Lacobel 9005 Black Classic 4mm", 26.12, 30.04, 41.8],
    ["Lacobel 9005 Black Classic 5mm", 31.35, 36.05, 50.15],
    ["Lacobel 9005 Black Classic 6mm", 37.88, 43.56, 60.6],
    ["Lacobel 9005 Black Classic 8mm", 52.24, 60.08, 83.59],
    ["Lacobel 9005 Black Classic 10mm", 65.3, 75.1, 104.49],
    ["Lacobel 9010 White Soft 3mm", 22.99, 26.44, 36.78],
    ["Lacobel 9010 White Soft 4mm", 26.12, 30.04, 41.8],
    ["Lacobel 9010 White Soft 5mm", 31.35, 36.05, 50.15],
    ["Lacobel 9010 White Soft 6mm", 37.88, 43.56, 60.6],
    ["Lacobel White Soft 9010 8mm", 52.24, 60.08, 83.59],
    ["Lacobel White Soft 9010 10mm", 65.3, 75.1, 104.49],
    // Pág. 5
    ["Lacobel White Pearl 1013 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 9003 White Pure 4mm", 37.73, 43.39, 60.37],
    ["Lacobel 9003 White Pure 5mm", 45.28, 52.07, 72.44],
    ["Lacobel 9003 White Pure 6mm", 54.71, 62.92, 87.54],
    ["Lacobel 9003 White Pure 8mm", 75.46, 86.78, 120.74],
    ["Lacobel 9003 White Pure 10mm", 94.33, 108.48, 150.93],
    ["LT Lacobel T Cool White 1502 4mm", 42.65, 49.04, 68.23],
    ["LT Lacobel T Cool White 1502 6mm", 57.15, 65.72, 91.43],
    ["LT Lacobel T Cool White 1502 8mm", 74.88, 86.11, 119.8],
    ["LT Lacobel T Cool White 1502 10 mm", 91.0, 104.65, 145.6],
    ["LT Lacobel T Crisp White 1000 4mm", 35.21, 40.49, 56.33],
    ["LT Lacobel T Crisp White 1000 6mm", 46.38, 53.33, 74.2],
    ["LT Lacobel T Crisp White 1000 8mm", 60.0, 69.0, 96.0],
    ["LT Lacobel T Crisp White 1000 10 mm", 72.4, 83.26, 115.83],
    ["LT Lacobel T Deep Black 8502 4mm", 35.21, 40.49, 56.33],
    ["LT Lacobel T Deep Black 8502 6mm", 46.38, 53.33, 74.2],
    ["LT Lacobel T Deep Black 8502 8mm", 60.0, 69.0, 96.0],
    ["LT Lacobel T Deep Black 8502 10mm", 72.4, 83.26, 115.83],
    ["NOVOMAT 4", 32.5, 37.38, 56.88],
    ["NOVOMAT 5", 38.3, 44.05, 67.03],
    ["Matelac Black Classic 9005 4mm", 39.54, 45.47, 63.26],
    ["Matelac Anthracite Authentic 7016 4mm", 42.44, 48.8, 67.9],
    ["Matelac White Soft 9010 4mm", 42.44, 48.8, 67.9],
    ["Matelac White Soft 9010 6mm", 55.51, 63.84, 88.82],
    ["Matelac Beige Warm 1015 4mm", 42.44, 48.8, 67.9],
    ["Matelac Brown Light 1236 4mm", 42.44, 48.8, 67.9],
    ["Matelac Grey Classic 7035 4mm", 42.44, 48.8, 67.9],
    ["Matelac Green Soft 8615 4mm", 51.15, 58.82, 81.83],
    ["Matelac Green Sage 8715 4mm", 51.15, 58.82, 81.83],
    ["Matelac Red Terracotta 8815 4mm", 51.15, 58.82, 81.83],
    ["Matelac Grey Metal 9006 4mm", 51.15, 58.82, 81.83],
    ["Matelac Taupe Metal 0627 6mm", 68.12, 78.34, 109.0],
    ["Matelac White Pearl 1013 4mm", 51.15, 58.82, 81.83],
    ["Matelac Blue Shadow 7000 4mm", 51.15, 58.82, 81.83],
    // Pág. 6 (Matelux Clear con DTO 38% ya aplicado)
    ["Matelac Brown Walnut 8915 4mm", 51.15, 58.82, 81.83],
    ["Matelac White Pure 9003 4mm", 51.15, 58.82, 81.83],
    ["Matelac White Pure 9003 10mm", 92.55, 106.43, 148.08],
    ["Matelac Silver Clear 4mm", 34.8, 40.02, 55.68],
    ["Matelac Silver Bronze 4mm", 41.94, 48.23, 67.1],
    ["Matelac Silver Grey 4mm", 41.94, 48.23, 67.1],
    ["Matelac Silver Bronze 5mm", 48.12, 55.34, 76.99],
    ["Matelux Clear 3mm", 11.55, 13.28, 18.48],
    ["Matelux Clear 4mm", 13.75, 15.81, 22.0],
    ["Matelux Clear 5mm", 16.5, 18.97, 26.4],
    ["Matelux Clear 6mm", 18.56, 21.34, 29.7],
    ["Matelux Clear 8mm", 24.06, 27.67, 38.49],
    ["Matelux Clear 10mm", 34.37, 39.53, 54.99],
    ["Matelux Clear 12mm", 41.24, 47.43, 65.99],
    ["MATELUX CLEARVISION 4MM", 48.67, 55.97, 77.87],
    ["MATELUX CLEARVISION 5MM", 59.13, 68.0, 94.61],
    ["MATELUX CLEARVISION 6 mm", 67.9, 78.09, 108.64],
    ["MATELUX CLEARVISION 8 MM", 88.83, 102.16, 142.13],
    ["MATELUX CLEARVISION 10 MM", 121.67, 139.92, 194.67],
    ["MATELUX CLEARVISION 12 MM", 145.03, 166.79, 232.05],
    ["MATELUX BRONZE 4MM", 28.51, 32.79, 45.61],
    ["MATELUX BRONZE 5MM", 34.21, 39.34, 54.74],
    ["Matelux Grey 4mm", 28.51, 32.79, 45.61],
    ["Matelux Light Clear 4mm", 6.07, 6.98, 9.72],
    ["Matelux Light Clear 5mm", 7.31, 8.41, 11.69],
    ["Mirox Morena 3mm", 56.81, 65.34, 90.9],
    ["Mirox Morena 4mm", 59.65, 68.6, 95.44],
    ["Mirox Morena 5mm", 74.56, 85.75, 119.3],
    ["Mirox MNGE Clearvision 4mm", 23.33, 26.83, 37.33],
    ["Mirox MNGE Clearvision 5mm", 28.39, 32.64, 45.42],
    ["Mirox MNGE Clearvision 6mm", 34.22, 39.35, 54.75],
    ["PLANIBEL CLEARVISION 3 mm", 17.89, 20.57, 31.31],
    ["PLANIBEL CLEARVISION 4 mm", 21.05, 24.2, 36.83],
    ["PLANIBEL CLEARVISION 5 mm", 26.73, 30.74, 46.78],
    ["PLANIBEL CLEARVISION 6 mm", 31.99, 36.79, 55.98],
    ["PLANIBEL CLEARVISION 8 mm", 42.93, 49.38, 75.14],
    ["PLANIBEL CLEARVISION 10 mm", 55.14, 63.41, 96.5],
    ["PLANIBEL CLEARVISION 12 MM", 82.08, 94.39, 143.64],
    ["PLANIBEL CLEARVISION 15 mm", 136.8, 157.32, 239.4],
    // Pág. 7
    ["Clearsight single AR 4mm on Clearvision", 93.41, 107.42, 149.45],
    ["Clearsight single AR 6mm on Clearvision", 106.2, 122.14, 169.93],
    ["Stratobel Clearsight 44.2", 206.45, 237.42, 361.3],
    ["Stratobel Clearsight 66.2", 229.45, 263.87, 401.55],
    ["Planibel Azur 4mm", 20.17, 23.2, 32.27],
    ["Planibel Azur 6mm", 30.66, 35.26, 49.06],
    ["Planibel Azur 10mm", 52.85, 60.78, 84.56],
    ["Planibel Dark Blue 4mm", 20.17, 23.2, 32.27],
    ["Planibel Dark Blue 6mm", 30.66, 35.26, 49.06],
    ["Planibel Dark Blue 8mm", 41.15, 47.32, 65.84],
    ["Planibel PrivaBlue 4mm", 20.17, 23.2, 32.27],
    ["Planibel PrivaBlue 6mm", 30.66, 35.26, 49.06],
    ["PLANIBEL DARK GREY 4 mm", 20.17, 23.2, 32.27],
    ["PLANIBEL DARK GREY 6 MM", 30.66, 35.26, 49.06],
    ["PLANIBEL DARK GREY 8 mm", 41.15, 47.32, 65.84],
    ["PLANIBEL DARK GREY 10 mm", 52.85, 60.78, 84.56],
    ["MATELUX DARK GREY 4 MM", 37.33, 42.93, 59.73],
    ["MATELUX DARK GREY 6 MM", 50.39, 57.95, 80.63],
    ["MATELUX DARK GREY 8 MM", 65.33, 75.12, 104.52],
    ["Mirox MNGE Black 4mm", 26.56, 30.54, 42.49],
    ["Pyrobel 07mm", null, null, 210.0],
    ["Pyrobel 11mm", null, null, 301.0],
    ["Pyrobel 16mm", null, null, 263.0],
    ["Pyrobel 25mm", null, null, 393.0],
    ["Pyrobel 25mm ISO", null, null, 578.15],
    ["Pyrobel 30mm", null, null, 808.0],
    ["Pyrobel 30mm ISO", null, null, 993.15],
    ["Pyrobel 35 mm", null, null, 808.0],
    ["Pyrobel 54mm", null, null, 983.0],
    ["Pyrobel 54mm ISO", null, null, 1168.15],
    ["Stopsol Classic Clear 4mm", 27.84, 32.02, 48.73],
    ["Stopsol Classic Clear 5mm", 29.88, 34.36, 52.29],
    ["Stopsol Classic Clear 6mm", 33.96, 39.05, 59.43],
    ["Stopsol classc bronze 4mm", 34.8, 40.02, 60.91],
    ["Stopsol classc bronze 5mm", 37.35, 42.96, 65.37],
    ["Stopsol classc bronze 6mm", 42.45, 48.82, 74.29],
    ["Stopsol Classic Green 5mm", 37.35, 42.96, 65.37],
    ["Stopsol Classic Green 6mm", 42.45, 48.82, 74.29],
    ["Stopsol Classic Grey 4mm", 34.8, 40.02, 60.91],
    ["Stopsol Classic Grey 6mm", 42.45, 48.82, 74.29],
    ["Stopsol Supersilver Clear 4mm", 27.84, 32.02, 48.73],
    ["Stopsol Supersilver Clear 6mm", 33.96, 39.05, 59.43],
    ["Stopsol Supersilver Clear 8mm", 45.84, 52.72, 80.23],
    ["Stopsol Supersilver Dark Blue 6mm", 50.14, 57.66, 87.74],
    // Pág. 8
    ["Stopsol Supersilver Dark Blue 8mm", 67.69, 77.84, 118.45],
    ["Stopsol Supersilver Green 6mm", 42.45, 48.82, 74.29],
    ["Stopsol Supersilver Grey 5mm", 37.35, 42.96, 65.37],
    ["Stopsol Supersilver Grey 6mm", 42.45, 48.82, 74.29],
    ["Stopray Smart 51 4mm", 28.55, 32.83, 49.95],
    ["Stopray Smart 51 6mm", 36.02, 41.42, 63.03],
    ["Planibel G 4mm", 19.09, 21.95, 30.55],
    ["Planibel G 6mm", 29.02, 33.37, 46.43],
    ["Sunergy Clear 4mm", 29.04, 33.39, 46.46],
    ["Sunergy Clear 6mm", 35.4, 40.71, 56.64],
    ["Sunergy Clear 8mm", 47.78, 54.95, 76.45],
    ["Sunergy Clear 10mm", 60.18, 69.21, 96.29],
    ["Stratobel Clearlite Polar White Opaque 55.1", 63.98, 73.58, 111.97],
    ["Stratobel Clearvision Polar White Opaque 55.1", 83.98, 96.58, 146.97],
    ["Stratobel Clearlite Black Opaque 55.1", 63.98, 73.58, 111.97],
    ["Stratobel Clearvision 33.1", 45.09, 51.85, 78.91],
    ["Stratobel Clearvision 44.1", 54.76, 62.97, 95.82],
    ["Stratobel Clearvision 55.1", 64.87, 74.6, 113.52],
    ["Stratobel Clearvision 66.1", 74.98, 86.22, 131.21],
    ["Stratobel Clearvision 88.1", 100.09, 115.1, 175.16],
    ["Stratobel Clearvision Mat 65 55.1", 74.87, 86.1, 131.02],
    ["Stratobel Stopsol Classic Clear 44.1", 45.8, 52.67, 80.15],
    ["Stratobel Stopsol Classic Clear 55.1", 50.05, 57.56, 87.59],
    ["Stratobel Stopsol Classic Clear 66.1", 54.3, 62.45, 95.03],
    ["Stratobel Stopsol Classic Grey 66.1", 69.3, 79.7, 121.28],
    ["Stratobel Stopsol Supersilver Clear 55.1", 50.05, 57.56, 87.59],
    ["Stratobel Stopsol Supersilver Grey 55.1", 59.88, 68.87, 104.8],
    ["Stratobel Stopsol Supersilver Grey 66.1", 66.63, 76.63, 116.61],
    ["Stratobel Stopsol Supersilver Green 66.1", 66.63, 76.63, 116.61],
    ["Str Stopsol Supersilver Dark Blue 66.1", 91.63, 105.38, 160.36],
    ["Str Stopsol Supersilver Dark Blue 64.1", 80.67, 92.77, 141.17],
    ["Stratobel 44.1 Planibel G", 38.63, 44.43, 67.61],
    ["Stratobel Sunergy Clear 44.1", 48.8, 56.12, 85.4],
    ["Stratobel Sunergy Clear 66.1", 57.3, 65.9, 100.28],
    ["Stratobel Sunergy Clear 88.1", 69.63, 80.08, 121.86],
    ["Stratobel Sunergy Clear 10/10.2", 90.55, 104.13, 158.46],
    ["Mirox Stratobel Mono 33.2", 51.17, 58.84, 89.54],
    ["Mirox Stratobel DUO 33.2", 56.17, 64.59, 98.29],
    ["Str Classic Bronze pvb Mid Brown 44.1 (Espía)", 65.42, 75.23, 114.48],
    ["Str Stopsol CL Bronze Terra Brown 44.1 (Espía)", 65.42, 75.23, 114.48],
    ["Stratobel Matelux Antislip 10/10.2", 105.45, 121.26, 184.53],
    // Pág. 9
    ["Stratobel Matelux Antislip 12/12.2", 121.82, 140.09, 213.19],
    ["Stratobel Antislip Dot 18 mat 1010.2", 130.6, 150.19, 228.54],
    ["Stratobel Antislip Dot 18 1010.2", 126.49, 145.47, 221.36],
    ["Glamatt Clear 2mm", 18.58, 21.37, 29.73],
    ["VITROCERAM ROBAX 4 mm", 140.0, 161.0, 239.65],
    ["PROTECTIVE GLASS X-RAY LX (2MMPb) 9 MM", null, null, 3500.0],
  ];
  const agcModes = [
    ["neto", "Precio neto"],
    ["he", "HE Cortada"],
    ["mf", "MF"],
  ];
  const agcBuiltin = agcRows.flatMap(([name, ...prices], row) =>
    prices.flatMap((price, column) =>
      price === null
        ? []
        : [
            {
              id: `agc-${row + 1}-${agcModes[column][0]}`,
              groupId: `agc-${row + 1}`,
              mode: agcModes[column][0],
              modeLabel: agcModes[column][1],
              name: `Tarifa AGC · ${name} · ${agcModes[column][1]}`,
              price,
              edge: 0,
              provider: "agc",
            },
          ],
    ),
  );
  const agcGroupList = agcRows.map(([name, neto, he, mf], row) => {
    const groupId = `agc-${row + 1}`;
    return {
      groupId,
      name,
      prices: { neto, he, mf },
      ids: {
        neto: neto === null ? "" : `${groupId}-neto`,
        he: he === null ? "" : `${groupId}-he`,
        mf: mf === null ? "" : `${groupId}-mf`,
      },
    };
  });
  function agcGroups() {
    return agcGroupList;
  }
  function agcModeOf(tariffId) {
    const match = String(tariffId || "").match(/^(agc-\d+)-(neto|he|mf)$/i);
    return match
      ? { groupId: match[1].toLowerCase(), mode: match[2].toLowerCase() }
      : null;
  }
  function agcTariffFor(groupId, mode = "mf") {
    const group = agcGroupList.find((item) => item.groupId === groupId);
    if (!group) return null;
    const chosen = group.prices[mode] !== null ? mode : "mf";
    const id = group.ids[chosen];
    return agcBuiltin.find((item) => item.id === id) || null;
  }
  function catalog(current = [], options = {}) {
    const provider = options?.provider;
    if (provider === "mapfre") return VSMapfreTariff.catalog;
    const customItems = (current || []).map((item) => ({
      ...item,
      provider: item.provider || providerOf(item),
    }));
    if (provider === "reuglass")
      return merge(
        reuglassBuiltin,
        customItems.filter((item) => item.provider === "reuglass"),
      );
    if (provider === "controlglass")
      return merge(
        controlGlassBuiltin,
        customItems.filter((item) => item.provider === "controlglass"),
      );
    if (provider === "agc")
      return merge(
        agcBuiltin,
        customItems.filter((item) => item.provider === "agc"),
      );
    if (provider === "custom")
      return customItems.filter((item) => item.provider === "custom");
    return merge(
      [...reuglassBuiltin, ...controlGlassBuiltin, ...agcBuiltin],
      customItems,
    );
  }
  const isSubstitution = (item) => /·\s*Sustituciones\s*$/i.test(item.name);
  function matches(item, query) {
    const normalize = (value) =>
      String(value ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLocaleLowerCase("es")
        .replace(/(\d)\s*\+\s*(?=\d)/g, "$1");
    const text = normalize([item.name, item.price, item.edge].join(" "));
    return normalize(query)
      .trim()
      .split(/\s+/)
      .every((term) => text.includes(term));
  }
  function mapfreTable(query) {
    const { esc, money } = VSUtils;
    const entries = VSMapfreTariff.search(query);
    if (!entries.length)
      return '<p class="muted">No hay códigos que coincidan.</p>';
    return `<div class="consult-table" tabindex="0" aria-label="Baremo MAPFRE"><table><thead><tr><th>Código</th><th>Familia</th><th>Descripción</th><th>Unidad</th><th>Precio sin IVA</th></tr></thead><tbody>${entries.map((entry) => `<tr><th scope="row">${entry.code}</th><td>${entry.family} · ${esc(VSMapfreTariff.families[entry.family])}</td><td>${esc(entry.name)}</td><td>${entry.unit}</td><td>${entry.price === null ? "Según TSR / consultar" : money(entry.price)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function glassTable(query = "", provider = "reuglass") {
    const { esc, money } = VSUtils;
    if (provider === "mapfre") return mapfreTable(query);
    if (provider === "controlglass") {
      const rows = controlGlassRows.filter(
        ([name, mf, tempered]) =>
          (mf !== null || tempered !== null) && matches({ name }, query),
      );
      const subs = controlGlassSubstitutions.filter(([name]) =>
        matches({ name }, query),
      );
      if (!rows.length && !subs.length)
        return '<p class="muted">No hay vidrios que coincidan.</p>';
      const mainTable = rows.length
        ? `<div class="consult-table"><table><thead><tr><th>Vidrio</th><th>Corte / Laminado (MF)</th><th>Templado</th></tr></thead><tbody>${rows
            .map(
              ([name, mf, tempered]) =>
                `<tr><th scope="row">${esc(name)}</th>${[mf, tempered].map((price) => `<td>${price === null ? "—" : money(price)}</td>`).join("")}</tr>`,
            )
            .join("")}</tbody></table></div>`
        : "";
      const subsTable = subs.length
        ? `<h3>Suplementos Doble Acristalamiento (Sustituciones)</h3><div class="consult-table"><table><thead><tr><th>Tipo de luna</th><th>Suplemento €/m²</th></tr></thead><tbody>${subs
            .map(
              ([name, price]) =>
                `<tr><th scope="row">${esc(name)}</th><td>${money(price)}</td></tr>`,
            )
            .join("")}</tbody></table></div>`
        : "";
      return mainTable + subsTable;
    }
    if (provider === "agc") {
      const rows = agcRows.filter(([name]) => matches({ name }, query));
      if (!rows.length)
        return '<p class="muted">No hay vidrios que coincidan.</p>';
      return `<div class="consult-table"><table><thead><tr><th>Vidrio</th><th>Precio neto</th><th>HE Cortada</th><th>MF</th></tr></thead><tbody>${rows
        .map(
          ([name, neto, he, mf]) =>
            `<tr><th scope="row">${esc(name)}</th>${[neto, he, mf].map((price) => `<td>${price === null ? "—" : money(price)}</td>`).join("")}</tr>`,
        )
        .join("")}</tbody></table></div>`;
    }
    const rows = reuglassRows.filter(
      ([name, mf, , tempered]) =>
        (mf !== null || tempered !== null) && matches({ name }, query),
    );
    if (!rows.length)
      return '<p class="muted">No hay vidrios que coincidan.</p>';
    return `<div class="consult-table"><table><thead><tr><th>Vidrio</th><th>MF</th><th>Templado</th></tr></thead><tbody>${rows
      .map(
        ([name, mf, , tempered]) =>
          `<tr><th scope="row">${esc(name)}</th>${[mf, tempered].map((price) => `<td>${price === null ? "—" : money(price)}</td>`).join("")}</tr>`,
      )
      .join("")}</tbody></table></div>`;
  }
  function documentPanel(provider = "reuglass") {
    if (provider === "mapfre") {
      const { esc } = VSUtils;
      return `<p><a href="${VSMapfreTariff.pdf}" target="_blank" rel="noopener">Abrir PDF completo de MAPFRE 2026 · Tarragona</a></p><details class="price-group"><summary>Condiciones de aplicación (págs. 2–3)</summary><ul>${VSMapfreTariff.conditions.map((condition) => `<li>${esc(condition)}</li>`).join("")}</ul></details>`;
    }
    if (provider === "controlglass") {
      return '<section class="panel"><h2>Tarifa Control Glass 2026</h2><p>Precios de tarifa en €/m² sin IVA (V7 2026), separados en Corte/Laminado (MF), Templado y Suplementos de unidad aislante (Sustituciones). El guion indica espesor no disponible.</p><p><strong>Mínimos facturables (múltiplos de 6×6 cm):</strong> 0,50 m² en monolítico, laminado a medida fija, templado y laminado templado; 0,70 m² en unidad de vidrio aislante; 1 m² en curvados e impresión digital/serigrafía; 1 m.l. en barrotillo/perfil duplo; 0,10 m² en Neoceram.</p><p><strong>Doble acristalamiento (pág. 7–8):</strong> el precio base queda editable a mano en cada presupuesto; cámaras 18–20 mm +1,60 €/m², 22–24 mm +1,90 €/m², Warm Edge hasta +4,00 €/m², argón doble +3,00 €/m², triple +6,00 €/m², cantos industriales desde 0,60 a 2,50 €/ml y barrotillo inglés desde 11,00 €/ml.</p><p><strong>Butirales, manufacturas y recargos (págs. 4–6, 9–10):</strong> butirales acústico/color/Vanceva, serigrafía e impresión digital, antical, manufacturas monolíticas y laminadas, recargos por grandes formatos (&gt;6/8/10/12 m² y &gt;3210 mm), formas y decalajes en el PDF completo.</p><a href="documents/tarifa-controlglass-2026.pdf" target="_blank" rel="noopener">Abrir PDF completo de Tarifa Control Glass 2026</a></section>';
    }
    if (provider === "agc") {
      return '<section class="panel"><h2>Tarifa AGC</h2><p>Precios netos en €/m² sin IVA, separados en Precio neto, HE Cortada y MF (corte a medida). El guion (—) indica modalidad no disponible.</p><p><strong>Modalidad en presupuestos:</strong> por defecto se aplica <strong>MF</strong>, con desplegable para cambiar a HE Cortada o Precio neto. Los vidrios técnicos solo-MF (<code>Pyrobel</code>, <code>Stratobel Security BR2-S..BR5-S</code> y <code>Protective Glass X-Ray</code>) solo admiten MF.</p><p><strong>Condiciones:</strong> precios netos con el descuento aplicable ya incluido (38 % DTO aplicado en <code>Matelux Clear 3mm–12mm</code>). Las sustituciones de doble acristalamiento no están incluidas en esta tarifa.</p></section>';
    }
    if (provider === "custom") {
      return '<section class="panel"><h2>Tarifas propias (CSV / manual)</h2><p>Artículos importados desde CSV o añadidos manualmente en Ajustes → Tarifas de vidrio.</p></section>';
    }
    return '<section class="panel"><h2>Tarifa Reuglass</h2><p>Precios netos de vidrio en €/m², separados por MF, Sustituciones y Templado. El guion del documento indica precio no disponible. Cantos no incluidos.</p><p>Los presupuestos nuevos y guardados calculan automáticamente los recargos por medidas y superficie. Puedes desactivarlos en el presupuesto. Selecciona las formas en Formas y mecanizado. Consulta los tratamientos, encolados y mínimos de facturación en el PDF. EVA no incluye el vidrio float.</p><p>UVA 4 / TPS 16 / 4: 27,00 €/m² · Cámaras 22 / 24 / 27: +2,00 €/m² · Gas: +1,25 €/m².</p><p>Busca los laminados por 4+4 o 44. Para consultar los precios de sustitución, activa el doble acristalamiento en el presupuesto.</p><p>Documento: TARIFA 2025 · NAVAS_10 · 01.07.2026.</p><a href="documents/tarifa-reuglass.pdf" target="_blank" rel="noopener">Abrir PDF completo de Tarifa Reuglass</a></section>';
  }
  window.vidresTariffs = {
    merge,
    key,
    providers,
    providerOf,
    bluntProviders,
    bluntTariffId,
    bluntPrice,
    catalog,
    agcGroups,
    agcModeOf,
    agcTariffFor,
    agcModes,
    isSubstitution,
    matches,
    glassTable,
    documentPanel,
  };
})();
