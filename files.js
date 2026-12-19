"use strict";
(() => {
  let cache = [];
  const inventory = () => VSAuth.json("/api/files");
  const changed = () =>
    Error(
      "Los datos o adjuntos han cambiado. Actualiza y repite la operación.",
    );
  function applyInventory(list) {
    if (list.revision !== VSStorage.revision()) throw changed();
    cache = list.files;
  }
  const ready = Promise.all([VSStorage.ready, inventory()]).then(
    async ([, list]) => {
      if (list.revision === VSStorage.revision()) applyInventory(list);
      else await VSStorage.refresh();
    },
  );
  async function verifiedFiles(revision) {
    await ready;
    const start = await inventory();
    if (start.revision !== revision || revision !== VSStorage.revision())
      throw changed();
    const result = { photos: [], documents: [] };
    for (const item of start.files) {
      const blob = await getBlob(item).catch(() => {
        throw changed();
      });
      const hash = Array.from(
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
        ),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      if (blob.size !== item.size || hash !== item.sha256) throw changed();
      result[item.kind].push({ ...clean(item), blob });
    }
    const end = await inventory();
    const signature = (list) =>
      JSON.stringify(
        list.files.map(({ id, trabajo, kind, version, size, sha256 }) => [
          id,
          trabajo,
          kind,
          version,
          size,
          sha256,
        ]),
      );
    if (
      revision !== VSStorage.revision() ||
      end.revision !== revision ||
      signature(start) !== signature(end)
    )
      throw changed();
    applyInventory(end);
    return result;
  }
  const clean = ({
    blob,
    kind,
    size,
    sha256,
    version,
    importId,
    ...metadata
  }) => metadata;
  async function getBlob(item, signal) {
    const response = await VSAuth.request(
      "/api/files/" + encodeURIComponent(item.id),
      { signal },
    );
    return response.blob();
  }
  async function all(kind, filter = {}) {
    await ready;
    return Promise.all(
      cache
        .filter(
          (x) =>
            x.kind === kind &&
            Object.entries(filter).every(([key, value]) => x[key] === value),
        )
        .map(async (item) => ({ ...clean(item), blob: await getBlob(item) })),
    );
  }

  async function readPhotoWithDeadline(signal, delay, read) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.throwIfAborted();
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, delay);
    try {
      return await read(controller.signal);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
  async function measurePhotoMetadata(jobId, signal) {
    // Refresh the list without replacing the cache used by concurrent writes.
    const { files } = await readPhotoWithDeadline(signal, 15000, (signal) =>
      VSAuth.json("/api/files", "GET", undefined, { signal }),
    );
    return files
      .filter(
        (item) =>
          item.kind === "photos" &&
          item.trabajo === jobId &&
          item.tipo === "medidas",
      )
      .map(({ id, nombre, nota, fecha }) => ({ id, nombre, nota, fecha }));
  }
  async function uploadInner(kind, item, importId) {
    const old = cache.find((x) => x.id === item.id),
      id = importId
        ? crypto.randomUUID().replaceAll("-", "")
        : item.id.replaceAll("-", "");
    // New identifiers supplied by the old app are UUIDs; preserve a stable id after first upload.
    const actualId = /^[a-f0-9]{32}$/.test(id)
      ? id
      : crypto.randomUUID().replaceAll("-", "");
    const meta = {
      ...clean(item),
      kind,
      version: old?.version || 0,
      importId,
      revision: VSStorage.revision(),
    };
    const response = await VSAuth.request("/api/files/" + actualId, {
      method: "PUT",
      headers: {
        "Content-Type": item.blob.type || "application/octet-stream",
        "X-File-Metadata": encodeURIComponent(JSON.stringify(meta)),
      },
      body: item.blob,
    });
    const result = await response.json();
    if (!importId) {
      VSStorage.advanceRevision(result.revision);
      cache = cache.filter((x) => x.id !== item.id && x.id !== actualId);
      cache.push({
        ...meta,
        id: actualId,
        size: item.blob.size,
        sha256: result.sha256,
        version: (old?.version || 0) + 1,
      });
    }
    return { id: actualId, sha256: result.sha256, size: item.blob.size };
  }
  async function upload(kind, item, importId) {
    return importId
      ? uploadInner(kind, item, importId)
      : VSStorage.runMutation(() => uploadInner(kind, item));
  }
  async function remove(kind, id) {
    await ready;
    return VSStorage.runMutation(async () => {
      const r = await VSAuth.json("/api/files/" + id, "DELETE", {
        revision: VSStorage.revision(),
      });
      VSStorage.advanceRevision(r.revision);
      cache = cache.filter((x) => !(x.id === id && x.kind === kind));
    });
  }
  async function replace(kind, items) {
    await ready;
    for (const old of cache.filter((x) => x.kind === kind))
      if (!items.some((x) => x.id === old.id)) await remove(kind, old.id);
    for (const item of items) await upload(kind, item);
  }
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file),
        img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height)),
          canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas
          .getContext("2d")
          .drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (b) =>
            b ? resolve(b) : reject(Error("No se pudo comprimir la imagen")),
          "image/jpeg",
          0.72,
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(Error("Imagen no válida"));
      };
      img.src = url;
    });
  }

  function rasterType(bytes) {
    const ascii = (start, end) =>
      String.fromCharCode(...bytes.slice(start, end));
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
      return "image/jpeg";
    if ([137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n))
      return "image/png";
    if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
    if (["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "image/gif";
    if (ascii(0, 2) === "BM") return "image/bmp";
    if (ascii(4, 8) === "ftyp") {
      const brands = [ascii(8, 12)];
      for (let i = 16; i + 4 <= bytes.length; i += 4)
        brands.push(ascii(i, i + 4));
      if (brands.some((brand) => ["avif", "avis"].includes(brand)))
        return "image/avif";
      if (
        brands.some((brand) =>
          ["heic", "heix", "hevc", "hevx", "mif1"].includes(brand),
        )
      )
        return "image/heic";
    }
    throw Error("Formato de imagen no reconocido.");
  }
  function plainJpeg(bytes) {
    // Reuse standard canvas JPEGs. Convert files with EXIF, comments or other metadata.
    for (let i = 2; i + 4 < bytes.length; ) {
      const marker = bytes[i + 1];
      if (bytes[i] !== 255) return false;
      if (marker === 218) return true;
      const length = bytes[i + 2] * 256 + bytes[i + 3];
      if (length < 2 || i + 2 + length > bytes.length || marker === 254)
        return false;
      if (
        marker >= 224 &&
        marker <= 239 &&
        !(
          marker === 224 &&
          length === 16 &&
          String.fromCharCode(...bytes.slice(i + 4, i + 9)) === "JFIF\0"
        )
      )
        return false;
      i += 2 + length;
    }
    return false;
  }
  function blobDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("No se pudo leer la imagen."));
      reader.readAsDataURL(blob);
    });
  }
  function scanMeasureInk(rgba, width, height) {
    const stride = width + 1;
    const sat = new Float64Array(stride * (height + 1));
    const effs = new Float64Array(width * height);
    const chromas = new Float64Array(width * height);
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const i = p * 4;
        const r = rgba[i],
          g = rgba[i + 1],
          b = rgba[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const eff = Math.max(0, lum - chroma * 0.35);
        chromas[p] = chroma;
        effs[p] = eff;
        rowSum += eff;
        sat[(y + 1) * stride + (x + 1)] = sat[y * stride + (x + 1)] + rowSum;
      }
    }
    const radius = Math.max(12, Math.round(Math.min(width, height) / 32));
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width - 1, x + radius);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          sat[(y1 + 1) * stride + (x1 + 1)] -
          sat[y0 * stride + (x1 + 1)] -
          sat[(y1 + 1) * stride + x0] +
          sat[y0 * stride + x0];
        const localMean = sum / area;
        const p = y * width + x;
        const i = p * 4;
        const diff = localMean - effs[p];
        const low = Math.max(13, localMean * 0.1);
        const high = Math.max(low + 14, localMean * 0.24);
        if (diff <= low) {
          rgba[i] = 255;
          rgba[i + 1] = 255;
          rgba[i + 2] = 255;
          rgba[i + 3] = 0;
        } else {
          const alpha =
            diff >= high
              ? 255
              : Math.round(((diff - low) / (high - low)) * 255);
          if (chromas[p] > 35) {
            rgba[i] = Math.round(rgba[i] * 0.72);
            rgba[i + 1] = Math.round(rgba[i + 1] * 0.72);
            rgba[i + 2] = Math.round(rgba[i + 2] * 0.72);
          } else {
            rgba[i] = 24;
            rgba[i + 1] = 32;
            rgba[i + 2] = 30;
          }
          rgba[i + 3] = alpha;
        }
      }
    }
    return rgba;
  }
  async function decodeMeasureSource(blob, { thumbnail = false, signal } = {}) {
    const bytes = new Uint8Array(
      await blob.slice(0, thumbnail ? 128 : 65536).arrayBuffer(),
    );
    const type = rasterType(bytes.subarray(0, 128));
    if (type === "image/jpeg") {
      const tail = new Uint8Array(await blob.slice(-2).arrayBuffer());
      if (tail[0] !== 255 || tail[1] !== 217)
        throw Error("Imagen JPEG incompleta.");
    }
    signal?.throwIfAborted();
    const source = blob.type === type ? blob : new Blob([blob], { type });
    let bitmap, image, url;
    const stopDecode = () => image?.removeAttribute("src");
    try {
      if (typeof createImageBitmap === "function") {
        try {
          // The decoder applies EXIF once; the canvas only scales the result.
          bitmap = await createImageBitmap(source, {
            imageOrientation: "from-image",
          });
        } catch {
          signal?.throwIfAborted();
          // Some browsers support more image formats in <img> than in ImageBitmap.
        }
      }
      signal?.throwIfAborted();
      if (!bitmap) {
        image = new Image();
        url = URL.createObjectURL(source);
        signal?.addEventListener("abort", stopDecode, { once: true });
        image.src = url;
        await image.decode();
      }
      signal?.throwIfAborted();
      const originalWidth = bitmap?.width ?? image.naturalWidth;
      const originalHeight = bitmap?.height ?? image.naturalHeight;
      if (
        ![originalWidth, originalHeight].every(
          (n) => Number.isSafeInteger(n) && n > 0,
        )
      )
        throw Error("Dimensiones de imagen no válidas.");
      return {
        bytes,
        type,
        source,
        originalWidth,
        originalHeight,
        drawable: bitmap || image,
        cleanup() {
          bitmap?.close();
          if (url) {
            signal?.removeEventListener("abort", stopDecode);
            URL.revokeObjectURL(url);
          }
        },
      };
    } catch (error) {
      bitmap?.close();
      if (url) {
        signal?.removeEventListener("abort", stopDecode);
        URL.revokeObjectURL(url);
      }
      throw error;
    }
  }
  async function decodeMeasurePhotoPixels(
    blob,
    { maxSide = 1100, signal } = {},
  ) {
    const decoded = await decodeMeasureSource(blob, { signal });
    const canvas = document.createElement("canvas");
    try {
      const scale = Math.min(
        1,
        maxSide / Math.max(decoded.originalWidth, decoded.originalHeight),
      );
      const width = Math.max(1, Math.round(decoded.originalWidth * scale));
      const height = Math.max(1, Math.round(decoded.originalHeight * scale));
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(decoded.drawable, 0, 0, width, height);
      signal?.throwIfAborted();
      const imgData = ctx.getImageData(0, 0, width, height);
      return { rgba: imgData.data, width, height };
    } finally {
      canvas.width = canvas.height = 0;
      decoded.cleanup();
    }
  }
  async function prepareMeasurePhoto(
    blob,
    { thumbnail = false, scanner = false, maxSide: customMaxSide, signal } = {},
  ) {
    const decoded = await decodeMeasureSource(blob, { thumbnail, signal });
    try {
      const { bytes, type, source, originalWidth, originalHeight, drawable } =
        decoded;
      const useScanner = Boolean(scanner && !thumbnail);
      const maxSide = thumbnail
        ? 160
        : customMaxSide || (useScanner ? 1600 : 2000);
      const scale = Math.min(
        1,
        maxSide / Math.max(originalWidth, originalHeight),
      );
      const width = Math.max(1, Math.round(originalWidth * scale));
      const height = Math.max(1, Math.round(originalHeight * scale));
      let dataUrl;
      if (useScanner) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        try {
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, width, height);
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(drawable, 0, 0, width, height);
          const imgData = ctx.getImageData(0, 0, width, height);
          scanMeasureInk(imgData.data, width, height);
          signal?.throwIfAborted();
          ctx.putImageData(imgData, 0, 0);
          dataUrl = canvas.toDataURL("image/png");
        } finally {
          canvas.width = canvas.height = 0;
        }
        signal?.throwIfAborted();
        if (!dataUrl?.startsWith("data:image/png;base64,"))
          throw Error("No se pudo convertir la imagen en modo escáner.");
        return { dataUrl, format: "PNG", width, height };
      }
      if (
        !thumbnail &&
        scale === 1 &&
        type === "image/jpeg" &&
        plainJpeg(bytes)
      ) {
        dataUrl = await blobDataUrl(source);
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { alpha: false });
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, width, height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(drawable, 0, 0, width, height);
        dataUrl = canvas.toDataURL("image/jpeg", thumbnail ? 0.75 : 0.9);
        canvas.width = canvas.height = 0;
      }
      signal?.throwIfAborted();
      if (!dataUrl?.startsWith("data:image/jpeg;base64,/9j/"))
        throw Error("No se pudo convertir la imagen a JPEG.");
      return { dataUrl, format: "JPEG", width, height };
    } finally {
      decoded.cleanup();
    }
  }
  const photoPath = (id) => "/api/product-photos/" + encodeURIComponent(id);
  async function compressProductPhoto(file) {
    const decoded = await decodeMeasureSource(file);
    try {
      const scale = Math.min(
        1,
        640 / Math.max(decoded.originalWidth, decoded.originalHeight),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(decoded.originalWidth * scale));
      canvas.height = Math.max(1, Math.round(decoded.originalHeight * scale));
      const context = canvas.getContext("2d");
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(decoded.drawable, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.78, 0.65, 0.45]) {
        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/webp", quality),
        );
        if (blob && blob.size <= 307200) return blob;
      }
      throw Error("No se pudo comprimir la foto a 300 KB.");
    } finally {
      decoded.cleanup();
    }
  }
  window.VSFiles = {
    compressProductPhoto,
    productPhotos: async () =>
      (await VSAuth.json("/api/product-photos")).photos,
    getProductPhotoBlob: async (id, signal) =>
      (await VSAuth.request(photoPath(id), { signal })).blob(),
    putProductPhoto: async (id, file) => {
      const body = await compressProductPhoto(file);
      return (
        await VSAuth.request(photoPath(id), {
          method: "PUT",
          body,
          headers: { "Content-Type": body.type },
        })
      ).json();
    },
    removeProductPhoto: (id) =>
      VSAuth.request(photoPath(id), { method: "DELETE" }),
    ready,
    all,
    put: async (kind, item) => {
      await ready;
      return upload(kind, item);
    },
    remove,
    replace,
    compressImage,
    measurePhotoMetadata,
    measurePhotoBlob: (item, signal) =>
      readPhotoWithDeadline(signal, 30000, (signal) => getBlob(item, signal)),
    decodeMeasurePhotoPixels,
    prepareMeasurePhoto,
    scanMeasureInk,
    upload,
    clear() {
      cache = [];
    },
    inventory,
    applyInventory,
    verifiedFiles,
    retainJobs(jobs) {
      const ids = new Set(jobs.map((j) => j.id));
      cache = cache.filter((f) => ids.has(f.trabajo));
    },
    async refresh() {
      applyInventory(await inventory());
    },
  };
})();
