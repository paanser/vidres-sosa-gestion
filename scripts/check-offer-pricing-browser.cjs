const assert = require("node:assert/strict");

module.exports = async function checkOfferPricing(form) {
  const selector = form.getByRole("combobox", { name: "Precio introducido" });
  const price = form.locator('[name="price"]');
  const discount = form.locator('[name="discountPercent"]');
  const preview = form.locator("[data-price-preview]");
  await selector.focus();
  await selector.press("End");
  assert.equal(await selector.inputValue(), "net");
  assert.equal(await price.inputValue(), "78,4");
  await price.fill("1,234567");
  await discount.fill("31,123456");
  assert.match(await preview.textContent(), /Precio de tarifa/);
  assert.match(await preview.textContent(), /Tu coste de compra1,234567/);
  await discount.fill("100");
  assert.match(await preview.textContent(), /inferior al 100/);
  await discount.fill("20");
  await price.fill("78,4000001");
  assert.match(await preview.textContent(), /seis decimales/);
  await price.fill("78,4");
  await selector.selectOption("list");
  assert.equal(await price.inputValue(), "98");
  assert.match(await preview.textContent(), /Tu coste de compra78,40/);
};
