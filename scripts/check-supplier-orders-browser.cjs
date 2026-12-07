const assert = require("node:assert/strict");

module.exports = async function checkSupplierOrders(page) {
  await page.locator('#nav [data-page="proveedores"]').click();
  const catalogTab = page.getByRole("tab", { name: "Proveedores y productos" });
  const ordersTab = page.getByRole("tab", { name: "Pedidos" });
  await catalogTab.waitFor();
  await catalogTab.focus();
  await catalogTab.press("ArrowRight");
  assert.equal(await ordersTab.getAttribute("aria-selected"), "true");
  await ordersTab.press("ArrowLeft");
  assert.equal(await catalogTab.getAttribute("aria-selected"), "true");
  await ordersTab.click();

  const panel = page.locator("#orders-panel");
  await panel.getByRole("heading", { name: "Pedidos" }).waitFor();

  const quoteInfo = await page.evaluate(() => {
    const quotes = VSStorage.read(VSStorage.keys.presupuestos, []);
    const q = quotes.find((item) =>
      (item.lines || []).some((l) => l.kind === "material"),
    );
    return q ? { id: q.id, client: q.client } : null;
  });
  assert.ok(quoteInfo, "Existe un presupuesto guardado con material");

  await panel.getByRole("button", { name: "Nuevo pedido" }).click();
  const form = panel.locator("form.order-editor");
  await form.waitFor();
  await form.locator('[name="quote"]').selectOption(quoteInfo.id);
  const lineSelect = form.locator('[name="line"]');
  const lineCount = await lineSelect.locator("option").count();
  if (lineCount > 1) {
    await lineSelect.selectOption({ index: 1 });
    await form
      .getByRole("button", { name: "Añadir línea seleccionada" })
      .click();
  }
  if (!(await form.locator('[name="supplierName"]').inputValue()).trim()) {
    await form.locator('[name="supplierName"]').fill("Proveedor Pruebas");
    if (
      lineCount > 1 &&
      (await form.locator("[data-lines] fieldset").count()) === 0
    ) {
      await form
        .getByRole("button", { name: "Añadir línea seleccionada" })
        .click();
    }
  }
  await form.getByRole("button", { name: "Añadir línea libre" }).click();
  const lastLine = form.locator("[data-lines] fieldset").last();
  await lastLine.locator('[data-field="description"]').fill("Tornillería inox");
  await lastLine.locator('[data-field="quantity"]').fill("2");
  await lastLine.locator('[data-field="unit"]').fill("caja");
  await lastLine.locator('[data-field="unitPrice"]').fill("12,50");
  await form.locator('[name="notes"]').fill("Entrega en taller");
  await form.getByRole("button", { name: "Guardar pedido" }).click();

  await panel.getByText(/Por pedir/).waitFor();
  await panel.getByRole("button", { name: "Editar pedido" }).click();
  await form.locator('[name="notes"]').fill("Entrega urgente en taller");
  await form.getByRole("button", { name: "Guardar pedido" }).click();
  await panel.getByText("Entrega urgente en taller").waitFor();

  await panel.locator('[name="reference"]').fill("PED-2026-001");
  await panel.getByRole("button", { name: "Marcar pedido" }).click();
  await panel.getByText(/· Pedido$/).waitFor();

  await panel.getByRole("button", { name: "‹ Volver a pedidos" }).click();
  await panel.locator('[name="search"]').fill("PED-2026-001");
  await panel.getByText("1 pedido").waitFor();
  await panel.getByRole("button", { name: "Ver pedido" }).click();
  await panel.getByRole("button", { name: "Marcar recibido" }).click();
  await panel.getByText(/· Recibido$/).waitFor();
  assert.equal(
    await panel.getByRole("button", { name: "Marcar pedido" }).count(),
    0,
  );
  assert.equal(
    await panel.getByRole("button", { name: "Cancelar pedido" }).count(),
    0,
  );
  await panel.getByRole("button", { name: "‹ Volver a pedidos" }).click();
  assert.equal(
    await panel.locator('[name="search"]').inputValue(),
    "PED-2026-001",
  );
  await panel.locator('[name="search"]').fill("");

  await panel.getByRole("button", { name: "Nuevo pedido" }).click();
  await form.locator('[name="supplierName"]').fill("Proveedor Cancelable");
  await form.getByRole("button", { name: "Añadir línea libre" }).click();
  const cancelLine = form.locator("[data-lines] fieldset").first();
  await cancelLine.locator('[data-field="description"]').fill("Perfil prueba");
  await cancelLine.locator('[data-field="quantity"]').fill("1");
  await cancelLine.locator('[data-field="unit"]').fill("ud");
  await form.getByRole("button", { name: "Guardar pedido" }).click();
  await panel.getByRole("button", { name: "Cancelar pedido" }).click();
  await panel.getByText(/· Cancelado$/).waitFor();
  await panel.getByRole("button", { name: "‹ Volver a pedidos" }).click();

  await panel.locator('[name="status"]').selectOption("received");
  await panel.locator("[data-orders]").getByText("PED-2026-001").waitFor();
  await panel.locator('[name="status"]').selectOption("cancelled");
  await panel
    .locator("[data-orders]")
    .getByText("Proveedor Cancelable")
    .waitFor();
  await panel.locator('[name="status"]').selectOption("active");

  await page.evaluate(async () => {
    await VSStorage.updateValues((state) => {
      const jobs = (state[VSStorage.keys.trabajos] ??= []);
      jobs.push({
        id: "job-cut-test",
        cliente: "Cliente Corte",
        fecha: "2026-12-07",
        estado: "Pendiente",
        operativa: {
          pedidos: [
            {
              id: "cut-1",
              fecha: "2026-12-07",
              proveedor: "Cristalería Central",
              referencia: "CORTE-99",
              notas: "",
              piezas: [
                {
                  id: "piece-1",
                  ancho: 100,
                  alto: 50,
                  tipo: "4+4 laminar",
                  espesor: "8",
                  observaciones: "",
                  cantidad: 4,
                  recibidas: 1,
                },
              ],
            },
          ],
        },
      });
    });
  });
  await page.locator('#nav [data-page="inicio"]').click();
  await page.locator('#nav [data-page="proveedores"]').click();
  await ordersTab.click();
  await panel.locator('[name="type"]').selectOption("cut");
  await panel.getByText("Corte de vidrio · Cristalería Central").waitFor();
  await panel.getByText("1 de 4 piezas recibidas").waitFor();
  assert.equal(
    await panel.getByRole("button", { name: "Abrir expediente" }).count(),
    1,
  );

  await page.evaluate(async () => {
    await VSStorage.updateValues((state) => {
      state[VSStorage.keys.trabajos] = (
        state[VSStorage.keys.trabajos] || []
      ).filter((j) => j.id !== "job-cut-test");
      state[VSStorage.keys.pedidosProveedores] = [];
    });
  });
  await page.locator('#nav [data-page="inicio"]').click();
  console.log(
    "PASS pedidos a proveedores: pestañas, alta, transiciones, cancelación, filtros y corte de vidrio",
  );
};
