const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeMeasureText,
  convertMeasureValue,
  measureSuggestions,
} = require("../utils.js");

test("la entrada de piezas normaliza decimales sin interpretar texto ni pegar cifras ambiguas", () => {
  for (const [value, expected] of [
    ["001.23", "1,23"],
    ["0,", "0,"],
    ["", ""],
    ["0", "0"],
    ["1,,2", "1,2"],
    ["000", "0"],
    ["001,02", "1,02"],
    ["-85", "-85"],
    ["12a5", "12a5"],
    ["12 cm", "12 cm"],
    ["1.234,56", "1,23456"],
  ])
    assert.equal(normalizeMeasureText(value), expected);
  assert.equal(
    normalizeMeasureText("1.234,56", { paste: true, finish: true }),
    "1.234,56",
  );
  assert.equal(normalizeMeasureText(",85"), ",85");
  assert.equal(normalizeMeasureText(",85", { finish: true }), "0,85");
  assert.equal(normalizeMeasureText("120,", { finish: true }), "120");
  assert.equal(normalizeMeasureText(",", { finish: true }), ",");
});

test("las sugerencias son explícitas, positivas y respetan unidad, precisión y longitud", () => {
  const values = (value, unit, options) =>
    measureSuggestions(value, unit, options).map(({ etiqueta }) => etiqueta);
  assert.deepEqual(values("85", "m"), ["0,85 m"]);
  assert.deepEqual(values("1250", "cm"), ["125 cm"]);
  assert.deepEqual(values(",85", "m"), ["0,85 m"]);
  assert.deepEqual(values("120,", "cm"), ["120 cm", "120,5 cm"]);
  assert.deepEqual(values("1,2345", "m"), ["1,235 m"]);
  assert.deepEqual(values("99,999", "cm"), ["100,00 cm"]);
  assert.deepEqual(values("120,", "cm", { maxLength: 4 }), ["120 cm"]);
  for (const value of [
    "0",
    "0,0001",
    "1.000,50",
    "1200 mm",
    "-85",
    "999999999999999999,9999",
  ])
    assert.deepEqual(values(value, "m"), []);
  assert.deepEqual(measureSuggestions("85", "m"), [
    { valor: "0,85", unidad: "m", etiqueta: "0,85 m" },
  ]);
});

test("las conversiones exactas conservan milímetros y rechazan redondear al cambiar de unidad", () => {
  assert.equal(convertMeasureValue("1.234", "m", "cm"), "123,4");
  assert.equal(convertMeasureValue("123,4", "cm", "mm"), "1234");
  assert.equal(convertMeasureValue("1234", "mm", "m"), "1,234");
  assert.equal(convertMeasureValue("12,5", "mm", "cm"), "1,25");
  assert.equal(convertMeasureValue("1,234", "m", "m"), "1,234");
  assert.equal(convertMeasureValue("1,25", "cm", "m"), null);
  assert.equal(convertMeasureValue("0,01", "mm", "cm"), null);
  assert.equal(convertMeasureValue("120,", "cm", "mm"), null);
  assert.equal(convertMeasureValue("0", "cm", "mm"), null);
  assert.equal(convertMeasureValue("999999999999", "cm", "mm"), null);
});
