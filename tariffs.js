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
    if (/^controlglass-/i.test(text) || /^Tarifa Control Glass\b/i.test(text))
      return "controlglass";
    if (/^reuglass-/i.test(text) || /^Tarifa Reuglass\b/i.test(text))
      return "reuglass";
    return "custom";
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
  function catalog(current = [], options = {}) {
    const provider = options?.provider;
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
    if (provider === "custom")
      return customItems.filter((item) => item.provider === "custom");
    return merge([...reuglassBuiltin, ...controlGlassBuiltin], customItems);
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
  function glassTable(query = "", provider = "reuglass") {
    const { esc, money } = VSUtils;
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
    if (provider === "controlglass") {
      return '<section class="panel"><h2>Tarifa Control Glass 2026</h2><p>Precios de tarifa en €/m² sin IVA (V7 2026), separados en Corte/Laminado (MF), Templado y Suplementos de unidad aislante (Sustituciones). El guion indica espesor no disponible.</p><p><strong>Mínimos facturables (múltiplos de 6×6 cm):</strong> 0,50 m² en monolítico, laminado a medida fija, templado y laminado templado; 0,70 m² en unidad de vidrio aislante; 1 m² en curvados e impresión digital/serigrafía; 1 m.l. en barrotillo/perfil duplo; 0,10 m² en Neoceram.</p><p><strong>Doble acristalamiento (pág. 7–8):</strong> el precio base queda editable a mano en cada presupuesto; cámaras 18–20 mm +1,60 €/m², 22–24 mm +1,90 €/m², Warm Edge hasta +4,00 €/m², argón doble +3,00 €/m², triple +6,00 €/m², cantos industriales desde 0,60 a 2,50 €/ml y barrotillo inglés desde 11,00 €/ml.</p><p><strong>Butirales, manufacturas y recargos (págs. 4–6, 9–10):</strong> butirales acústico/color/Vanceva, serigrafía e impresión digital, antical, manufacturas monolíticas y laminadas, recargos por grandes formatos (&gt;6/8/10/12 m² y &gt;3210 mm), formas y decalajes en el PDF completo.</p><a href="documents/tarifa-controlglass-2026.pdf" target="_blank" rel="noopener">Abrir PDF completo de Tarifa Control Glass 2026</a></section>';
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
    catalog,
    isSubstitution,
    matches,
    glassTable,
    documentPanel,
  };
})();
