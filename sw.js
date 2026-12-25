"use strict";
const RELEASE = "__BUILD_VERSION__";
const VERSION = RELEASE.startsWith("__") ? "20261225-dictado-safari" : RELEASE;
const PREFIX = "vidres-sosa:" + self.registration.scope + ":",
  CACHE = PREFIX + VERSION;
const ASSETS = [
  "./",
  "index.html",
  "version.json",
  "loader.js",
  "auth.js",
  "users.js",
  "migration.js",
  "styles.css",
  "ui.js",
  "utils.js",
  "storage.js",
  "mapfre-tariff.js",
  "calculations.js",
  "files.js",
  "material-catalog.js",
  "aramar-catalog.js",
  "supplier-order-schema.js",
  "backup.js",
  "tariffs.js",
  "supplier-orders.js",
  "materials.js",
  "tools.js",
  "vendor/inter-latin-variable.woff2",
  "vendor/inter-LICENSE.txt",
  "vendor/jspdf.umd.min.js",
  "vendor/jspdf.plugin.autotable.min.js",
  "brand-logo.js",
  "quote-vector.js",
  "quote-vector-ui.js",
  "quote-pdf.js",
  "milestones.js",
  "facturadirecta.js",
  "quote-documents.js",
  "quote-list.js",
  "cut-optimizer.js",
  "cut-sheet-pdf.js",
  "cut-sheet.js",
  "stock-matching.js",
  "stock.js",
  "quotes.js",
  "sketch.js",
  "job-measures.js",
  "app-home.js",
  "app-measurements.js",
  "app.js",
  "ai-config.js",
  "voice.js",
  "assistant-engine.js",
  "assistant.js",
  "enhancements.js",
  "measure-vector.js",
  "job-sheet-pdf.js",
  "expediente.js",
  "operations-model.js",
  "cut-glass-pdf.js",
  "operations.js",
  "pwa.js",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/app-logo.png",
  "icons/vidres-sosa-horizontal.svg",
  "icons/app-icon-192.png",
  "icons/apple-touch-vs-180.png",
  "icons/app-vs-192.png",
  "icons/app-vs-512.png",
  "icons/app-icon-512.png",
];
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(
        ASSETS.map(
          (name) =>
            new Request(new URL(name, self.registration.scope), {
              cache: "reload",
            }),
        ),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.href.startsWith(self.registration.scope) ||
    url.pathname.includes("/api/")
  )
    return;
  const name = url.pathname.slice(
    new URL(self.registration.scope).pathname.length,
  );
  if (!ASSETS.includes(name || "./") && req.mode !== "navigate") return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE),
        v = url.searchParams.get("v");
      if (v && v !== VERSION)
        return fetch(new Request(req, { cache: "no-cache" }));
      try {
        const response = await fetch(new Request(req, { cache: "no-cache" }));
        if (response.ok) return response;
        throw Error("Servidor no disponible");
      } catch {
        const hit =
          (await cache.match(req, { ignoreSearch: true })) ||
          (req.mode === "navigate"
            ? await cache.match(new URL("index.html", self.registration.scope))
            : null);
        return (
          hit ||
          new Response(
            "Sin conexión. Abre la aplicación una vez con internet.",
            {
              status: 503,
              headers: { "Content-Type": "text/plain;charset=utf-8" },
            },
          )
        );
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (payload?.type === "manual-notice") {
    const message = payload.message;
    if (
      typeof message !== "string" ||
      !message.trim() ||
      [...message].length > 200 ||
      /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]|\p{Surrogate}/u.test(message)
    )
      return;
    showPush(event, "Aviso", message);
    return;
  }
  if (!["new-jobs", "pending-invoice"].includes(payload?.type)) return;
  const pending = payload.type === "pending-invoice";
  const title = pending ? "Pendiente de facturar" : "Partes de trabajo";
  const body = pending
    ? payload.count > 1
      ? `${payload.count} expedientes han quedado pendientes de facturar.`
      : "Un expediente ha quedado pendiente de facturar."
    : payload.count > 1
      ? `Se han creado ${payload.count} partes de trabajo.`
      : "Se ha creado un nuevo parte de trabajo.";
  showPush(event, title, body);
});

function showPush(event, title, body) {
  event.waitUntil(
    self.registration.showNotification("Vidres Sosa · " + title, {
      body,
      icon: new URL("icons/app-vs-192.png", self.registration.scope).href,
    }),
  );
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const app = clients.find((client) => client.url.startsWith(scope));
      if (app) {
        const focused = await app.focus();
        focused.postMessage({ type: "refresh-after-notification" });
      } else await self.clients.openWindow(scope);
    })(),
  );
});
