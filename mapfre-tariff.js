"use strict";
(function (root) {
  // Tarifa de vidrios MAPFRE, 43 Tarragona, 04/03/2026, páginas 4–12.
  const rows = [
    [
      "YYT",
      "Intervención base, incluso envío de datos a oficina, organización en taller, cortar hoja y organizar para manufactura y montador. Incluye 2 visitas de hasta 14 kms de radio de desplazamiento.",
      "ud",
      19.18,
    ],
    ["A0T", "Luna flotada incolora. Espesor 2 mm.", "m²", 33.79],
    ["A1T", "Luna flotada incolora. Espesor 3 mm.", "m²", 36.37],
    ["A2T", "Luna flotada incolora. Espesor 4 mm.", "m²", 40.1],
    ["A3T", "Luna flotada incolora. Espesor 5 mm.", "m²", 42.21],
    ["A4T", "Luna flotada incolora. Espesor 6 mm.", "m²", 46.01],
    ["A5T", "Luna flotada incolora. Espesor 8 mm.", "m²", 65.21],
    ["A6T", "Luna flotada incolora. Espesor 10 mm.", "m²", 78.05],
    ["A7T", "Luna flotada incolora. Espesor 12 mm.", "m²", 117.44],
    ["A8T", "Luna flotada incolora. Espesor 15 mm.", "m²", 157.24],
    ["A9T", "Luna flotada incolora. Espesor 19 mm.", "m²", 297.17],
    [
      "B0T",
      "Luna Parsol o luna flotada coloreada, color gris, bronce o verde. Espesor 4 mm.",
      "m²",
      48.49,
    ],
    [
      "B1T",
      "Luna Parsol o luna flotada coloreada, color gris, bronce o verde. Espesor 5 mm.",
      "m²",
      56.55,
    ],
    [
      "B2T",
      "Luna Parsol o luna flotada coloreada, color gris, bronce o verde. Espesor 6 mm.",
      "m²",
      63.66,
    ],
    [
      "B3T",
      "Luna Parsol o luna flotada coloreada, color gris, bronce o verde. Espesor 8 mm.",
      "m²",
      98.06,
    ],
    [
      "B4T",
      "Luna Parsol o luna flotada coloreada, color gris, bronce o verde. Espesor 10 mm.",
      "m²",
      106.48,
    ],
    [
      "B5T",
      "Luna Parsol o luna flotada coloreada, color rosa. Espesor 4 mm.",
      "m²",
      78.85,
    ],
    [
      "B6T",
      "Luna Parsol o luna flotada coloreada, color rosa. Espesor 5 mm.",
      "m²",
      91.18,
    ],
    [
      "B7T",
      "Luna Parsol o luna flotada coloreada, color rosa. Espesor 6 mm.",
      "m²",
      105.25,
    ],
    [
      "B8T",
      "Luna Parsol o luna flotada coloreada, color rosa. Espesor 8 mm.",
      "m²",
      146.36,
    ],
    [
      "B9T",
      "Luna Parsol o luna flotada coloreada, color rosa. Espesor 10 mm.",
      "m²",
      174.75,
    ],
    ["C0T", "Espejo incoloro. Espesor 2 mm.", "m²", 51.63],
    ["C1T", "Espejo incoloro. Espesor 3 mm.", "m²", 54.33],
    ["C2T", "Espejo incoloro. Espesor 4 mm.", "m²", 58.45],
    ["C3T", "Espejo incoloro. Espesor 5 mm.", "m²", 65.67],
    ["C4T", "Espejo incoloro. Espesor 6 mm.", "m²", 68.04],
    ["C5T", "Espejo incoloro. Espesor 8 mm.", "m²", 129.23],
    ["C6T", "Espejo incoloro envejecido. Espesor 3 mm.", "m²", 162.33],
    ["C7T", "Espejo incoloro envejecido. Espesor 4 mm.", "m²", 165.96],
    ["C8T", "Espejo incoloro envejecido. Espesor 5 mm.", "m²", 168.01],
    ["C9T", "Espejo incoloro envejecido. Espesor 6 mm.", "m²", 172.89],
    ["D0T", "Espejo color gris, bronce o verde. Espesor 3 mm.", "m²", 93.59],
    ["D1T", "Espejo color gris, bronce o verde. Espesor 4 mm.", "m²", 100.81],
    ["D2T", "Espejo color gris, bronce o verde. Espesor 5 mm.", "m²", 109.89],
    ["D3T", "Espejo color gris, bronce o verde. Espesor 6 mm.", "m²", 115.75],
    ["D4T", "Espejo color gris, bronce o verde. Espesor 8 mm.", "m²", 180.9],
    ["D5T", "Espejo color rosa. Espesor 3 mm.", "m²", 132.77],
    ["D6T", "Espejo color rosa. Espesor 4 mm.", "m²", 140.71],
    ["D7T", "Espejo color rosa. Espesor 5 mm.", "m²", 144.45],
    ["D8T", "Espejo color rosa. Espesor 6 mm.", "m²", 160.13],
    ["D9T", "Espejo color rosa. Espesor 8 mm.", "m²", 229.52],
    [
      "DAT",
      "Espejo envejecido color gris, bronce o verde. Espesor 4 mm.",
      "m²",
      168.06,
    ],
    [
      "DBT",
      "Espejo envejecido color gris, bronce o verde. Espesor 6 mm.",
      "m²",
      185.16,
    ],
    ["DCT", "Espejo envejecido color rosa. Espesor 4 mm.", "m²", 191.13],
    ["DDT", "Espejo envejecido color rosa. Espesor 6 mm.", "m²", 207.54],
    [
      "E0T",
      "Antelio o vidrio de control solar de similares características, color. Espesor 5 mm.",
      "m²",
      68.0,
    ],
    [
      "E1T",
      "Antelio o vidrio de control solar de similares características, color. Espesor 6 mm.",
      "m²",
      72.54,
    ],
    [
      "E2T",
      "Antelio o vidrio de control solar de similares características, color. Espesor 8 mm.",
      "m²",
      93.65,
    ],
    [
      "E3T",
      "Antelio o vidrio de control solar de similares características, color. Espesor 10 mm.",
      "m²",
      128.59,
    ],
    [
      "E4T",
      "Reflectasol o vidrio de control solar de similares características, incoloro. Espesor 5 mm.",
      "m²",
      59.31,
    ],
    [
      "E5T",
      "Reflectasol o vidrio de control solar de similares características, incoloro. Espesor 6 mm.",
      "m²",
      63.47,
    ],
    [
      "E6T",
      "Reflectasol o vidrio de control solar de similares características, color gris, bronce o verde. Espesor 5 mm.",
      "m²",
      95.36,
    ],
    [
      "E7T",
      "Reflectasol o vidrio de control solar de similares características, color gris, bronce o verde. Espesor 6 mm.",
      "m²",
      99.06,
    ],
    [
      "E8T",
      "Reflectasol o vidrio de control solar de similares características, color rosa. Espesor 5 mm.",
      "m²",
      119.39,
    ],
    [
      "E9T",
      "Reflectasol o vidrio de control solar de similares características, color rosa. Espesor 6 mm.",
      "m²",
      124.2,
    ],
    [
      "EAT",
      "Cool-lite o vidrio de control solar de similares características, color plata, azul, gris, bronce o verde. Espesor 6 mm.",
      "m²",
      102.95,
    ],
    [
      "EBT",
      "Cool-lite o vidrio de control solar de similares características, color plata, azul, gris, bronce o verde. Espesor 8 mm.",
      "m²",
      124.64,
    ],
    [
      "ECT",
      "Cool-lite o vidrio de control solar de similares características, color plata, azul, gris, bronce o verde. Espesor 10 mm.",
      "m²",
      134.26,
    ],
    [
      "EDT",
      "Cool-lite o vidrio de control solar de similares características, color rosa. Espesor 6 mm.",
      "m²",
      186.36,
    ],
    [
      "F1T",
      "Vidrio impreso incoloro, cualquier modelo (estriado, arena, gótico, brisa, catedral, clarglas, entrelazado, hojas, impreso 37, listral, kyoto, master carre, etc). Espesor 4 mm.",
      "m²",
      41.92,
    ],
    [
      "F2T",
      "Vidrio impreso incoloro, cualquier modelo (arena, brisa, clarglas, impreso 200, listral, master carre, etc). Espesor 6 mm.",
      "m²",
      53.64,
    ],
    [
      "F3T",
      "Vidrio impreso incoloro, cualquier modelo (arena, listral, master carre, etc). Espesor 10 mm.",
      "m²",
      90.07,
    ],
    [
      "F4T",
      "Vidrio impreso color, cualquier modelo (arena, brisa ambar, catedral, clarglas, entrelazado, hojas, listral, kyoto, etc). Espesor 4 mm.",
      "m²",
      94.89,
    ],
    [
      "F5T",
      "Vidrio impreso color, cualquier modelo (clarglas, etc). Espesor 6/7 mm.",
      "m²",
      100.4,
    ],
    ["F6T", "Vidrio impreso descatalogado.", "m²", 100.4],
    ["F7T", "U-Glass.", "m", 67.45],
    ["G5T", "U-Glass armado.", "m", 79.77],
    ["G1T", "Luna flotada armada incolora. Espesor 6 mm.", "m²", 133.6],
    ["G2T", "Vidrio impreso armado incoloro. Espesor 6 mm.", "m²", 54.97],
    ["G3T", "Vidrio impreso armado color. Espesor 6 mm.", "m²", 113.23],
    [
      "G4T",
      "Dravel o vidrio armado clasificado para llamas similar.",
      "m²",
      471.97,
    ],
    [
      "H1T",
      "Vidrios decorados Madrás. Modelos Gaudí, Astral, Hojas tricolor o Tom.",
      "m²",
      156.9,
    ],
    [
      "H2T",
      "Vidrios decorados Madrás. Modelos Picks, Mil rayas, Escarcha, Alhambra, Espigas, Triana, Rosas o Nebulosa.",
      "m²",
      119.23,
    ],
    [
      "J0T",
      "Doble acristalamiento. Base ►Luna flotada incolora de 4 mm + intercalario hasta 12 mm + Luna flotada incolora de 4 mm.",
      "m²",
      60.94,
    ],
    ["J1T", "Suplemento por luna flotada incolora. Espesor 5 mm.", "m²", 5.02],
    ["J2T", "Suplemento por luna flotada incolora. Espesor 6 mm.", "m²", 8.57],
    ["J3T", "Suplemento por luna flotada incolora. Espesor 8 mm.", "m²", 31.08],
    ["J4T", "Suplemento por luna flotada incolora. Espesor 10 mm.", "m²", 43.7],
    [
      "J5T",
      "Suplemento por luna Parsol o luna flotada coloreada. Espesor 4 mm.",
      "m²",
      18.16,
    ],
    [
      "J6T",
      "Suplemento por luna Parsol o luna flotada coloreada. Espesor 5 mm.",
      "m²",
      26.78,
    ],
    [
      "J7T",
      "Suplemento por luna Parsol o luna flotada coloreada. Espesor 6 mm.",
      "m²",
      35.69,
    ],
    [
      "J8T",
      "Suplemento por vidrio impreso incoloro, cualquier modelo. Espesor 4 mm.",
      "m²",
      7.49,
    ],
    [
      "J9T",
      "Suplemento por vidrio impreso color, cualquier modelo. Espesor 3/4 mm.",
      "m²",
      11.84,
    ],
    [
      "JAT",
      "Suplemento por Reflectasol o vidrio de control solar de similares características, incoloro. Espesor 5 mm.",
      "m²",
      11.46,
    ],
    [
      "JBT",
      "Suplemento por Reflectasol o vidrio de control solar de similares características, incoloro. Espesor 6 mm.",
      "m²",
      14.42,
    ],
    [
      "JCT",
      "Suplemento por Reflectasol o vidrio de control solar de similares características, color. Espesor 5 mm.",
      "m²",
      22.91,
    ],
    [
      "JDT",
      "Suplemento por Reflectasol o vidrio de control solar de similares características, color. Espesor 6 mm.",
      "m²",
      28.83,
    ],
    [
      "JET",
      "Suplemento por Antelio o vidrio de control solar de similares características. Espesor 6 mm.",
      "m²",
      25.75,
    ],
    [
      "JFT",
      "Suplemento por Antelio o vidrio de control solar de similares características. Espesor 8 mm.",
      "m²",
      44.85,
    ],
    [
      "JGT",
      "Suplemento por Antelio o vidrio de control solar de similares características. Espesor 10 mm.",
      "m²",
      72.82,
    ],
    [
      "JHT",
      "Suplemento por Cool-lite o vidrio de control solar de similares características. Espesor 6 mm.",
      "m²",
      51.55,
    ],
    [
      "JIT",
      "Suplemento por Cool-lite o vidrio de control solar de similares características. Espesor 8 mm.",
      "m²",
      71.31,
    ],
    [
      "JJT",
      "Suplemento por Cool-lite o vidrio de control solar de similares características. Espesor 10 mm.",
      "m²",
      79.19,
    ],
    [
      "JOT",
      "Suplemento por Planitherm S o vidrio de baja emisividad y aislamiento térmico reforzado de similares características. Espesor 4 mm.",
      "m²",
      21.37,
    ],
    [
      "JPT",
      "Suplemento por Planitherm S o vidrio de baja emisividad y aislamiento térmico reforzado de similares características. Espesor 6 mm.",
      "m²",
      29.93,
    ],
    [
      "JQT",
      "Suplemento por Planitherm Solar o vidrio de baja emisividad, aislamiento térmico reforzado y factor solar elevado de similares características. Espesor 4 mm.",
      "m²",
      29.93,
    ],
    [
      "JRT",
      "Suplemento por Planistar o vidrio de baja emisividad, aislamiento térmico reforzado y bajo factor solar de similares características. Espesor 4 mm.",
      "m²",
      21.71,
    ],
    [
      "JST",
      "Suplemento por Planistar o vidrio de baja emisividad, aislamiento térmico reforzado y bajo factor solar de similares características. Espesor 6 mm.",
      "m²",
      28.34,
    ],
    [
      "JTT",
      "Suplemento por Eko Plus S o vidrio de baja emisividad y aislamiento térmico reforzado de similares características. Espesor 4 mm.",
      "m²",
      31.19,
    ],
    [
      "JUT",
      "Suplemento por Eko Plus S o vidrio de baja emisividad y aislamiento térmico reforzado de similares características. Espesor 6 mm.",
      "m²",
      45.37,
    ],
    ["JKT", "Suplemento por laminar. Espesor 3+3 mm.", "m²", 38.42],
    ["JLT", "Suplemento por laminar. Espesor 4+4 mm.", "m²", 99.53],
    ["JMT", "Suplemento por laminar. Espesor 5+5 mm.", "m²", 108.61],
    ["JNT", "Suplemento por laminar. Espesor 6+6 mm.", "m²", 110.76],
    ["JVT", "Suplemento por luna mate . Espesor 4 mm.", "m²", 31.08],
    ["JWT", "Suplemento por luna mate. Espesor 5 mm.", "m²", 36.26],
    ["JXT", "Suplemento por luna mate. Espesor 6 mm.", "m²", 44.0],
    ["JYT", "Suplemento por intercalario de 14 mm o mayor.", "m²", 2.96],
    ["JZT", "Suplemento barrotillo.", "m", 11.69],
    ["K1T", "Vidrio laminar. Espesor 3+3 mm.", "m²", 89.76],
    ["K2T", "Vidrio laminar. Espesor 4+4 mm.", "m²", 116.8],
    ["K3T", "Vidrio laminar. Espesor 5+5 mm.", "m²", 134.76],
    ["K4T", "Vidrio laminar. Espesor 6+6 mm.", "m²", 159.62],
    ["K5T", "Vidrio laminar. Espesor 8+8 mm.", "m²", 202.26],
    ["K6T", "Vidrio laminar. Espesor 10+10 mm.", "m²", 249.51],
    ["K7T", "Vidrio laminar. Espesor 6+6+6 mm.", "m²", 253.67],
    ["K8T", "Vidrio laminar. Espesor 10+10+2,5 mm.", "m²", 442.6],
    ["K9T", "Vidrio laminar. Espesor 3+6+6+6+3 mm.", "m²", 338.92],
    ["L1T", "Butiral transparente color gris, bronce o verde.", "m²", 23.58],
    ["L2T", "Butiral translúcido color.", "m²", 23.58],
    ["L3T", "Butiral color blanco.", "m²", 31.45],
    ["L4T", "Butiral opaco color.", "m²", 31.45],
    ["L5T", "Butiral Silence.", "m²", 23.58],
    [
      "O1T",
      "Puerta templada normalizada incolora. Medidas 2090 a 2190 mm de alto y 796 a 896 mm de ancho.",
      "ud",
      387.7,
    ],
    [
      "O5T",
      "Puerta templada normalizada color gris, bronce o verde. Medida 2090 a 2190 mm de alto y 796 a 896 mm de ancho.",
      "ud",
      415.52,
    ],
    [
      "O9T",
      "Puerta templada normalizada Clarit. Medida 2090 a 2190 mm de alto y 796 a 896 mm de ancho.",
      "ud",
      486.83,
    ],
    [
      "ODT",
      "Suministro y colocación de pernios alto y bajo para puertas templadas.",
      "ud",
      79.12,
    ],
    [
      "OET",
      "Suministro y colocación de cerradura con llave y pomo para puertas templadas.",
      "ud",
      83.32,
    ],
    [
      "OFT",
      "Suministro y colocación de mecanismo de freno con caja y tapa para puertas templadas.",
      "ud",
      219.51,
    ],
    ["P1T", "Tapa de mesa terminada de 60 cm de diámetro.", "ud", 28.32],
    ["P2T", "Tapa de mesa terminada de 70 cm de diámetro.", "ud", 30.89],
    ["P3T", "Tapa de mesa terminada de 80 cm de diámetro.", "ud", 34.89],
    ["P4T", "Tapa de mesa terminada de 90 cm de diámetro.", "ud", 38.2],
    ["P5T", "Tapa de mesa terminada de 100 cm de diámetro.", "ud", 41.84],
    ["P6T", "Tapa de mesa terminada de 110 cm de diámetro.", "ud", 47.05],
    ["P7T", "Tapa de mesa terminada de 120 cm de diámetro.", "ud", 58.14],
    [
      "P8T",
      "Tapa de mesa terminada de entre 61 y 69 cm de diámetro.",
      "ud",
      32.26,
    ],
    [
      "P9T",
      "Tapa de mesa terminada de entre 71 y 79 cm de diámetro.",
      "ud",
      35.96,
    ],
    [
      "PAT",
      "Tapa de mesa terminada de entre 81 y 89 cm de diámetro.",
      "ud",
      39.66,
    ],
    [
      "PBT",
      "Tapa de mesa terminada de entre 91 y 99 cm de diámetro.",
      "ud",
      45.2,
    ],
    [
      "PCT",
      "Tapa de mesa terminada de entre 101 y 109 cm de diámetro.",
      "ud",
      50.75,
    ],
    [
      "PDT",
      "Tapa de mesa terminada de entre 111 y 119 cm de diámetro.",
      "ud",
      58.14,
    ],
    [
      "I1T",
      "Velglas o vidrio antirreflejo de similares características. Espesor 2 mm.",
      "m²",
      42.42,
    ],
    [
      "I2T",
      "Vimat o vidrio mate de similares características. Espesor 4/5 mm.",
      "m²",
      85.9,
    ],
    [
      "I3T",
      "Neoceram o vidrio resistente al calor para chimeneas de similares características. Espesor 5 mm.",
      "m²",
      422.42,
    ],
    ["I4T", "Vidrio lacado cualquier color. Espesor 4 mm.", "m²", 76.26],
    ["I5T", "Vidrio lacado cualquier color. Espesor 5-6 mm.", "m²", 98.33],
    ["I6T", "Baldosa pisable o baldosa grabada. Espesor 19 mm.", "m²", 242.08],
    [
      "IMT",
      "Intervención mínima con reposición de vidrio o vidrios. No incluye manufacturas.",
      "ud",
      26.48,
    ],
    ["M1T", "Mateado de vidrio. Espesor 2 a 4 mm.", "m²", 18.29],
    ["M2T", "Mateado de vidrio. Espesor 5 a 8 mm.", "m²", 22.44],
    ["M3T", "Mateado de vidrio. Espesor 10 a 12 mm.", "m²", 28.26],
    ["M4T", "Mateado de vidrio. Espesor 15 a 19 mm.", "m²", 56.03],
    ["N1T", "Templado de vidrio. Espesor 4 a 5 mm.", "m²", 31.27],
    ["N2T", "Templado de vidrio. Espesor 6 a 8 mm.", "m²", 46.91],
    ["N3T", "Templado de vidrio. Espesor 10 a 12 mm.", "m²", 76.23],
    ["N4T", "Templado de vidrio. Espesor 15 a 19 mm.", "m²", 107.5],
    ["Q0T", "Canto pulido recto en luna. Espesor hasta 6 mm.", "m", 2.48],
    ["Q1T", "Canto pulido recto en luna. Espesor de 8 a 12 mm.", "m", 4.28],
    ["Q2T", "Canto pulido recto en luna. Espesor 15 mm o mayor.", "m", 6.9],
    ["Q3T", "Canto pulido curvo en luna. Espesor hasta 6 mm.", "m", 4.46],
    ["Q4T", "Canto pulido curvo en luna. Espesor de 8 a 12 mm.", "m", 9.45],
    ["Q5T", "Canto pulido curvo en luna. Espesor 15 mm o mayor.", "m", 18.41],
    [
      "Q6T",
      "Canto pulido visto recto en laminar. Espesor hasta 6 mm.",
      "m",
      7.05,
    ],
    [
      "Q7T",
      "Canto pulido visto recto en laminar. Espesor de 7 a 12 mm.",
      "m",
      9.35,
    ],
    [
      "Q8T",
      "Canto pulido visto recto en laminar. Espesor de 13 a 20 mm.",
      "m",
      11.68,
    ],
    [
      "Q9T",
      "Canto pulido visto recto en laminar. Espesor 21 mm o mayor.",
      "m",
      14.02,
    ],
    [
      "QAT",
      "Canto pulido oculto recto en laminar. Espesor hasta 6 mm.",
      "m",
      3.52,
    ],
    [
      "QBT",
      "Canto pulido oculto recto en laminar. Espesor de 7 a 12 mm.",
      "m",
      4.67,
    ],
    [
      "QCT",
      "Canto pulido oculto en laminar. Espesor de 13 a 20 mm.",
      "m",
      5.84,
    ],
    [
      "QDT",
      "Canto pulido oculto en laminar. Espesor 21 mm o mayor.",
      "m",
      7.01,
    ],
    ["R1T", "Bisel sobre canto recto en luna. Espesor hasta 6 mm.", "m", 3.61],
    [
      "R2T",
      "Bisel sobre canto recto en luna. Espesor de 8 a 12 mm.",
      "m",
      5.11,
    ],
    [
      "R3T",
      "Bisel sobre canto recto en luna. Espesor 15 mm o mayor.",
      "m",
      6.32,
    ],
    ["R4T", "Bisel sobre canto curvo en luna. Espesor hasta 6 mm.", "m", 18.35],
    [
      "R5T",
      "Bisel sobre canto curvo en luna. Espesor de 8 a 12 mm.",
      "m",
      23.52,
    ],
    [
      "R6T",
      "Bisel sobre canto curvo en luna. Espesor 15 mm o mayor.",
      "m",
      30.08,
    ],
    [
      "S1T",
      "Pecho paloma sobre canto recto en luna. Espesor de 10 a 12 mm.",
      "m",
      20.28,
    ],
    [
      "S2T",
      "Pecho paloma sobre canto recto en luna. Espesor de 15 a 19 mm.",
      "m",
      24.34,
    ],
    [
      "S3T",
      "Pecho paloma sobre canto curvo en luna. Espesro de 10 a 12 mm.",
      "m",
      37.86,
    ],
    [
      "S4T",
      "Pecho paloma sobre canto curvo en luna. Espesor de 15 a 19 mm.",
      "m",
      43.26,
    ],
    ["T1T", "Inglete en laminar. Espesor hasta 12 mm.", "m", 23.45],
    [
      "T2T",
      "Inglete en laminar. Espesor de más de 12 y hasta 18 mm.",
      "m",
      27.48,
    ],
    ["T3T", "Inglete en laminar. Espesor de más de 18 mm.", "m", 34.41],
    ["U1T", "Taladro en luna. Espesor hasta 6 mm.", "ud", 5.7],
    ["U2T", "Taladro en luna. Espesor de 8 a 12 mm.", "ud", 7.75],
    ["U3T", "Taladro en luna. Espesor 15 mm o mayor.", "ud", 8.15],
    ["U4T", "Taladro en vidrio armado.", "ud", 12.21],
    [
      "V1T",
      "Esquina ochava o roma pulida en luna. Espesor hasta 6 mm.",
      "ud",
      4.87,
    ],
    [
      "V2T",
      "Esquina ochava o roma pulida en luna. Espesor de 8 a 12 mm.",
      "ud",
      6.69,
    ],
    [
      "V3T",
      "Esquina ochava o roma pulida en luna. Espesor 15 mm o mayor.",
      "ud",
      10.49,
    ],
    [
      "V4T",
      "Esquina ochava o roma biselada en luna. Espesor hasta 6 mm.",
      "ud",
      11.19,
    ],
    [
      "V5T",
      "Esquina ochava o roma biselada en luna. Espesor de 8 a 12 mm.",
      "ud",
      13.99,
    ],
    [
      "V6T",
      "Esquina ochava o roma biselada en luna. Espesor 15 mm o mayor.",
      "ud",
      19.83,
    ],
    [
      "W2T",
      "Círculo para salida de tubo o extractor en cualquier tipo de vidrio.",
      "ud",
      13.87,
    ],
    [
      "W3T",
      "Escuadra, cajeado o rejilla para ventilación en cualquier tipo de vidrio.",
      "ud",
      9.25,
    ],
    ["W4T", "Uñero en vidrio. Espesor hasta 5 mm.", "ud", 6.52],
    ["W5T", "Uñero en vidrio. Espesor 6 mm o mayor.", "ud", 12.41],
    ["W6T", "Estría en vidrio. Espesor hasta 5 mm.", "m", 13.6],
    ["W7T", "Estría en vidrio. Espesor 6 mm o mayor.", "m", 21.45],
    [
      "X1T",
      "Curvado de vidrio para vitrina expositora de comercio. Incluye molde necesario y curvado en horno. No incluye el vidrio ni otras manufacturas.",
      "ud",
      154.81,
    ],
    [
      "X2T",
      "Curvado de vidrio para cualquier vidrio curvo excepto vitrina expositora. Incluye molde necesario y curvado en horno. No incluye el vidrio ni otras manufacturas.",
      "ud",
      259.05,
    ],
    [
      "X3T",
      "Restauración vidriera emplomada de puerta, excepto pintura o tallas.",
      "ud",
      310.12,
    ],
    [
      "X4T",
      "Restauración vidriera de latón de puerta, excepto pintura o tallas.",
      "ud",
      310.12,
    ],
    [
      "X5T",
      "Talla al chorro de arena en vidrio de hasta 450 X 1000 mm.",
      "ud",
      290.08,
    ],
    [
      "X6T",
      "Talla con relieves al chorro de arena en vidrio de hasta 450 X 1000 mm.",
      "ud",
      387.86,
    ],
    ["X7T", "Línea al chorro de arena.", "m", 13.04],
    ["W1T", "Pegado de espejo.", "m²", 5.04],
    ["X8T", "Suplemento por camión grúa.", "ud", null],
    [
      "Y1T",
      "Intervención mínima sin reposición de vidrio, una sola visita.",
      "ud",
      17.39,
    ],
    [
      "YIT",
      "Visita solicitada expresamente por MAPFRE para realizar valoración e informe.",
      "ud",
      22.41,
    ],
    ["ZA8", "Trabajo sin precio en tarifa, por horas de oficial.", "h", 24.24],
    ["ZB9", "Trabajo sin precio en tarifa, pactado con TSR.", "ud", null],
  ];
  const families = {
    YY: "Intervención base",
    A: "Luna flotada incolora",
    B: "Luna flotada coloreada",
    C: "Espejo incoloro",
    D: "Espejo color",
    E: "Control solar",
    F: "Impreso",
    G: "Armado",
    H: "Madrás",
    I: "Otros vidrios",
    J: "Doble acristalamiento",
    K: "Laminar de seguridad",
    L: "Suplemento butiral",
    M: "Mateado",
    N: "Templado",
    O: "Puerta templada normalizada",
    P: "Tapa de mesa",
    Q: "Canto pulido",
    R: "Bisel",
    S: "Pecho paloma",
    T: "Ingletes",
    U: "Taladros",
    V: "Esquina ochava o roma",
    W: "Otras manufacturas y trabajos",
    X: "Otras manufacturas y trabajos",
    Y: "Visitas",
    Z: "Trabajos sin precio de tarifa",
  };
  const idPrefix = "mapfre-2026-";
  const label = "MAPFRE 2026 · Aseguradora";
  const pdf = "documents/tarifa-mapfre-tarragona-2026.pdf";
  const catalog = rows.map(([code, name, unit, price]) =>
    Object.freeze({
      id: idPrefix + code,
      provider: "mapfre",
      code,
      family: code === "YYT" ? "YY" : code[0],
      name,
      unit,
      price,
    }),
  );
  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  const intervention = byId.get(idPrefix + "YYT");
  // Las familias A–K identifican el suministro de vidrio en el catálogo.
  const isGlassAreaEntry = (entry) =>
    entry?.unit === "m²" && /^[A-K]$/.test(entry.family);
  const isLine = (line) => String(line.tariff || "").startsWith(idPrefix);
  const normalize = (value) =>
    String(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const search = (query) => {
    const tokens = normalize(query).split(/\s+/);
    return catalog.filter((entry) => {
      const text = normalize(
        [entry.code, entry.family, families[entry.family], entry.name].join(
          " ",
        ),
      );
      return tokens.every((token) => text.includes(token));
    });
  };
  const round = (value) =>
    Math.round((value + value * Number.EPSILON) * 100) / 100;
  const number = (value) =>
    Number(
      String(value ?? "")
        .trim()
        .replace(",", "."),
    );
  const validNumber = (value, min, max) =>
    Number.isFinite(value) && value >= min && value <= max;
  const bluntCodes = ["V1T", "V2T", "V3T", "V4T", "V5T", "V6T"].map((code) =>
    byId.get(idPrefix + code),
  );
  const supportsBlunt = (entry) =>
    entry?.unit === "m²" && /^[A-O]$/.test(entry.family);
  function bluntOptions(finish, thickness) {
    if (
      !["polished", "beveled"].includes(finish) ||
      !validNumber(thickness, 0.001, 1000)
    )
      return [];
    const offset = finish === "polished" ? 0 : 3;
    const tier =
      thickness <= 6
        ? 0
        : thickness >= 8 && thickness <= 12
          ? 1
          : thickness >= 15
            ? 2
            : -1;
    return tier === -1
      ? bluntCodes.slice(offset, offset + 3)
      : [bluntCodes[offset + tier]];
  }
  function bluntDetails(line, entry, pieces) {
    if (line.bluntPricingVersion !== 1) return null;
    const countValue = String(line.bluntCount ?? "").trim();
    const count = /^\d+$/.test(countValue) ? Number(countValue) : NaN;
    const thickness = number(line.mapfreBluntThickness);
    const options = bluntOptions(line.mapfreBluntFinish, thickness);
    const code =
      options.length === 1
        ? options[0]
        : options.find((option) => option.code === line.mapfreBluntCode);
    const missing = !supportsBlunt(entry)
      ? "Elige un código MAPFRE de vidrio compatible con punta roma."
      : !Number.isInteger(count) || count < 1 || count > 100
        ? "Introduce entre 1 y 100 puntas romas por pieza."
        : !options.length
          ? "Indica el acabado y el espesor de la punta roma MAPFRE."
          : !code
            ? "El espesor no coincide con un tramo. Selecciona el código MAPFRE aplicable."
            : "";
    return {
      entry: code,
      count,
      pieces,
      missing,
      amount: missing ? null : round(count * pieces * code.price),
    };
  }
  function lineDetails(line) {
    const entry = byId.get(line.tariff);
    if (!entry || entry === intervention)
      return { entry, missing: "Elige un código MAPFRE de partida." };
    const count = number(line.qty);
    const width = number(line.w);
    const height = number(line.h);
    const { unit } = entry;
    const usesWidth = unit === "m²" || unit === "m";
    const usesHeight = unit === "m²";
    const validCount =
      validNumber(count, unit === "h" ? 0.001 : 1, 100000) &&
      (unit === "h" || Number.isInteger(count));
    const validMeasure =
      (!usesWidth || validNumber(width, 0.001, 1000000)) &&
      (!usesHeight || validNumber(height, 0.001, 1000000));
    const quantity =
      validCount && validMeasure
        ? unit === "m²"
          ? (count * width * height) / 10000
          : unit === "m"
            ? (count * width) / 100
            : count
        : 0;
    const manual = number(line.mapfrePrice);
    const unitPrice =
      entry.price ??
      (line.mapfreTsr === true && validNumber(manual, 0.01, 1000000)
        ? manual
        : null);
    const blunt = bluntDetails(line, entry, count);
    const missing =
      unitPrice === null
        ? "Introduce el importe unitario y confirma que está autorizado por el TSR."
        : !validCount || !validMeasure
          ? "Revisa las medidas y la cantidad de la partida."
          : blunt?.missing || "";
    const baseAmount = round(quantity * unitPrice);
    return {
      entry,
      quantity,
      unitPrice,
      missing,
      ...(blunt ? { blunt, baseAmount } : {}),
      amount: missing ? null : round(baseAmount + (blunt?.amount ?? 0)),
    };
  }

  function summarize(lines, interventionEnabled = true) {
    const eligible = lines.some(
      ({ entry }) => entry && /^[A-X]$/.test(entry.family),
    );
    const interventionAmount =
      eligible && interventionEnabled ? intervention.price : 0;
    const subtotal = round(
      interventionAmount +
        lines.reduce((sum, line) => sum + (line.amount ?? 0), 0),
    );
    return {
      eligible,
      interventionAmount,
      subtotal,
      incomplete: lines.some((line) => line.missing),
      notifyTsr: subtotal >= 500,
    };
  }

  const description = (entry) => "MAPFRE " + entry.code + " · " + entry.name;
  const formatQuantity = (quantity, unit) =>
    quantity.toLocaleString("es-ES", { maximumFractionDigits: 7 }) + " " + unit;
  const conditions = [
    "Facturación por el importe de tarifa, sobre las dimensiones reales colocadas y sin aplicar múltiplos. Los trabajos fuera de tarifa requieren autorización del TSR: ZA8 por horas de oficial, ZB9 para trabajos pactados. Los materiales fuera de tarifa se desglosan sin impuestos.",
    "YYT se aplica una sola vez por intervención con trabajos de las familias A a X, aunque haya varios trabajos o expedientes. Las familias Y y Z no generan YYT. El código incluye dos visitas de hasta 14 km de radio.",
    "Las partidas incluyen los materiales salvo indicación expresa, los medios auxiliares, los operarios necesarios, el desmontaje, la colocación, la retirada de restos y la limpieza. Los materiales de fijación no se cobran aparte.",
    "Para laminados de más de 2400 × 3210 mm se puede facturar el suplemento por medida como material (M) si se acredita al TSR con la factura de suministro.",
    "Los trabajos por debajo de 500 € están preautorizados y quedan sujetos a validación definitiva del TSR. El PDF exige informar al TSR por encima de 500 €. En esta aplicación el aviso se muestra desde 500 € de baremo sin IVA.",
    "En horario de guardia se contempla la guardia además del trabajo y se registra la fecha y hora exactas. En urgencias en horario laboral no se factura la guardia.",
    "Al devolver el servicio se detallan el trabajo y su ubicación, materiales, unidades, medidas, importes, necesidad de otros oficios y datos que ayuden a tramitar el siniestro.",
  ];
  const api = {
    catalog,
    families,
    search,
    description,
    formatQuantity,
    label,
    pdf,
    conditions,
    intervention,
    supportsBlunt,
    isGlassAreaEntry,
    bluntOptions,
    isLine,
    lineDetails,
    validationError(line) {
      if (line.kind != null || line.doubleGlazing === true)
        return "Tipo de línea MAPFRE no válido";
      if (line.mapfreTsr != null && typeof line.mapfreTsr !== "boolean")
        return "Autorización TSR no válida";
      const result = lineDetails(line);
      if (result.missing) return result.missing;
      return validNumber(result.amount, 0, 1e12)
        ? ""
        : "Importe MAPFRE no válido";
    },
    summarize,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.VSMapfreTariff = api;
})(globalThis);
