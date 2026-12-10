const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
function setup(navigator) {
  const window = {};
  const context = vm.createContext({ window, navigator });
  vm.runInContext(
    fs.readFileSync(require.resolve("../utils.js"), "utf8"),
    context,
  );
  context.document = { createElement: () => ({}) };
  const file = { name: "presupuesto.pdf", type: "application/pdf" };
  let downloads = 0;
  const status = {};
  const button = window.VSSharePDF(
    file,
    {
      click() {
        downloads++;
      },
    },
    status,
  );
  return { button, file, status, downloads: () => downloads };
}
test("shares only the PDF attachment, without a URL or text", async () => {
  let payload;
  const s = setup({
    canShare: () => true,
    share: async (data) => {
      payload = data;
    },
  });
  await s.button.onclick();
  assert.deepEqual(Object.keys(payload), ["files"]);
  assert.equal(payload.files[0], s.file);
  assert.equal(s.downloads(), 0);
  assert.equal(s.button.disabled, false);
});
test("downloads the PDF when file sharing is unavailable", async () => {
  const s = setup({
    canShare: () => false,
    share: () => assert.fail("must not share a link"),
  });
  await s.button.onclick();
  assert.equal(s.downloads(), 1);
  assert.match(s.status.textContent, /Adjunta este archivo/);
});
test("cancelling does not download or report an error", async () => {
  const s = setup({
    share: async () => {
      throw { name: "AbortError" };
    },
  });
  await s.button.onclick();
  assert.equal(s.downloads(), 0);
  assert.equal(s.status.textContent, undefined);
});
test("unsupported file sharing falls back to the file download", async () => {
  const s = setup({
    share: async () => {
      throw { name: "TypeError" };
    },
  });
  await s.button.onclick();
  assert.equal(s.downloads(), 1);
});
function setupActions(navigator) {
  const window = {};
  const createEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      attrs: {},
      children: [],
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      replaceChildren(...nodes) {
        this.children = nodes;
      },
      appendChild(n) {
        this.children.push(n);
      },
      remove() {},
      click() {},
    };
    return el;
  };
  const document = {
    body: { appendChild() {} },
    createElement: createEl,
    addEventListener() {},
  };
  const URL = {
    createObjectURL: () => "blob:http://localhost/test-pdf",
    revokeObjectURL() {},
  };
  const context = vm.createContext({
    window,
    navigator,
    document,
    URL,
    setTimeout,
  });
  vm.runInContext(
    fs.readFileSync(require.resolve("../utils.js"), "utf8"),
    context,
  );
  let downloads = 0;
  window.VSDownloadFile = () => {
    downloads++;
  };
  const host = createEl("div");
  const file = { name: "presupuesto.pdf", type: "application/pdf" };
  window.VSShowPDFActions(host, file, "PDF listo");
  return { host, file, downloads: () => downloads };
}
test("VSShowPDFActions renders no anchor elements or blob URLs", () => {
  const s = setupActions({ userAgent: "Mozilla/5.0 (Windows NT 10.0)" });
  const anchors = s.host.children.filter((c) => c.tagName === "A");
  assert.equal(anchors.length, 0);
  const save = s.host.children.find((c) => c.textContent === "Guardar PDF");
  assert.ok(save);
  assert.equal(
    s.host.children.some((c) =>
      String(c.attrs?.href || "").startsWith("blob:"),
    ),
    false,
  );
});
test("Guardar PDF downloads file directly on desktop", async () => {
  const s = setupActions({ userAgent: "Mozilla/5.0 (Windows NT 10.0)" });
  const save = s.host.children.find((c) => c.textContent === "Guardar PDF");
  await save.onclick();
  assert.equal(s.downloads(), 1);
});
test("Guardar PDF on iPhone uses navigator.share without blob download and tolerates AbortError", async () => {
  let shared = null;
  const s = setupActions({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    canShare: () => true,
    share: async (data) => {
      shared = data;
    },
  });
  const save = s.host.children.find((c) => c.textContent === "Guardar PDF");
  await save.onclick();
  assert.deepEqual(Object.keys(shared), ["files"]);
  assert.equal(shared.files[0], s.file);
  assert.equal(s.downloads(), 0);

  const sAbort = setupActions({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
    canShare: () => true,
    share: async () => {
      throw { name: "AbortError" };
    },
  });
  const saveAbort = sAbort.host.children.find(
    (c) => c.textContent === "Guardar PDF",
  );
  await saveAbort.onclick();
  assert.equal(sAbort.downloads(), 0);
  assert.equal(sAbort.host.children[0].textContent, "PDF listo");
});
