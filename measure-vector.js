"use strict";
(() => {
  const MAX_VERTICES_DEFAULT = 28000;
  const MAX_PATHS_DEFAULT = 3500;

  function sensitivityToThreshold(sensitivity) {
    const raw = Number(sensitivity);
    const s = Math.max(0, Math.min(100, Number.isFinite(raw) ? raw : 50));
    return s <= 50 ? 44 - (s / 50) * 22 : 22 - ((s - 50) / 50) * 12;
  }

  function buildInkField(rgba, width, height) {
    if (
      !rgba ||
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width < 3 ||
      height < 3 ||
      rgba.length < width * height * 4
    ) {
      throw Error("Imagen no válida para vectorizar.");
    }
    const total = width * height;
    const effs = new Float64Array(total);
    const stride = width + 1;
    const sat = new Float64Array(stride * (height + 1));

    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      const rowOffset = y * width;
      const satRow = (y + 1) * stride;
      const prevSatRow = y * stride;
      for (let x = 0; x < width; x++) {
        const p = rowOffset + x;
        const i = p * 4;
        const r = rgba[i];
        const g = rgba[i + 1];
        const b = rgba[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const eff = Math.max(0, lum - chroma * 0.35);
        effs[p] = eff;
        rowSum += eff;
        sat[satRow + x + 1] = sat[prevSatRow + x + 1] + rowSum;
      }
    }

    const radius = Math.max(10, Math.round(Math.min(width, height) / 36));
    const rawInk = new Uint8Array(total);
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      const s0 = y0 * stride;
      const s1 = (y1 + 1) * stride;
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width - 1, x + radius);
        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          sat[s1 + x1 + 1] - sat[s0 + x1 + 1] - sat[s1 + x0] + sat[s0 + x0];
        const localMean = sum / area;
        const p = rowOffset + x;
        const diff = localMean - effs[p];
        rawInk[p] =
          diff <= 0
            ? 0
            : Math.min(255, Math.round((diff / Math.max(48, localMean)) * 220));
      }
    }

    // Separable 3x3 [1, 2, 1] / 4 smoothing + 1px zero border for guaranteed closed loops.
    const tmp = new Uint8Array(total);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const p = row + x;
        tmp[p] = (rawInk[p - 1] + (rawInk[p] << 1) + rawInk[p + 1] + 2) >> 2;
      }
    }
    const ink = new Uint8Array(total);
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const p = row + x;
        ink[p] = (tmp[p - width] + (tmp[p] << 1) + tmp[p + width] + 2) >> 2;
      }
    }
    return { width, height, ink };
  }

  function perpendicularDistanceSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-9) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    const t = Math.max(
      0,
      Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq),
    );
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  function rdpRange(points, start, end, epsSq, keep) {
    let maxDistSq = 0;
    let maxIndex = -1;
    const [ax, ay] = points[start];
    const [bx, by] = points[end];
    for (let i = start + 1; i < end; i++) {
      const d = perpendicularDistanceSq(
        points[i][0],
        points[i][1],
        ax,
        ay,
        bx,
        by,
      );
      if (d > maxDistSq) {
        maxDistSq = d;
        maxIndex = i;
      }
    }
    if (maxDistSq > epsSq && maxIndex !== -1) {
      keep[maxIndex] = 1;
      rdpRange(points, start, maxIndex, epsSq, keep);
      rdpRange(points, maxIndex, end, epsSq, keep);
    }
  }

  function simplifyClosedLoop(points, epsilon) {
    const n = points.length;
    if (n <= 4 || epsilon <= 0) {
      return points.map(([x, y]) => [
        Math.round(x * 100) / 100,
        Math.round(y * 100) / 100,
      ]);
    }
    // Split at the two most distant vertices along the bounding axis.
    let iMin = 0;
    let iMax = 0;
    let minSum = Infinity;
    let maxSum = -Infinity;
    for (let i = 0; i < n; i++) {
      const val = points[i][0] + points[i][1];
      if (val < minSum) {
        minSum = val;
        iMin = i;
      }
      if (val > maxSum) {
        maxSum = val;
        iMax = i;
      }
    }
    if (iMin === iMax) iMax = (iMin + Math.floor(n / 2)) % n;

    const firstHalf = [];
    for (let i = iMin; ; i = (i + 1) % n) {
      firstHalf.push(points[i]);
      if (i === iMax) break;
    }
    const secondHalf = [];
    for (let i = iMax; ; i = (i + 1) % n) {
      secondHalf.push(points[i]);
      if (i === iMin) break;
    }

    const epsSq = epsilon * epsilon;
    const simplifyOpen = (arr) => {
      if (arr.length <= 2) return arr;
      const keep = new Uint8Array(arr.length);
      keep[0] = 1;
      keep[arr.length - 1] = 1;
      rdpRange(arr, 0, arr.length - 1, epsSq, keep);
      const out = [];
      for (let i = 0; i < arr.length; i++) {
        if (keep[i]) out.push(arr[i]);
      }
      return out;
    };

    const s1 = simplifyOpen(firstHalf);
    const s2 = simplifyOpen(secondHalf);
    const merged = [...s1.slice(0, -1), ...s2.slice(0, -1)];
    if (merged.length < 3) return [];
    return merged.map(([x, y]) => [
      Math.round(x * 100) / 100,
      Math.round(y * 100) / 100,
    ]);
  }

  function extractRawLoops(ink, W, H, T, signal) {
    const stride = W * H;
    const totalEdges = 2 * stride;
    const nextEdge = new Int32Array(totalEdges).fill(-1);
    const edgeX = new Float32Array(totalEdges);
    const edgeY = new Float32Array(totalEdges);

    const interp = (va, vb) => {
      const denom = vb - va;
      if (Math.abs(denom) < 1e-6) return 0.5;
      return Math.max(0, Math.min(1, (T - va) / denom));
    };

    const link = (inId, outId) => {
      nextEdge[inId] = outId;
    };

    for (let y = 0; y < H - 1; y++) {
      if ((y & 63) === 0) signal?.throwIfAborted?.();
      const row = y * W;
      const nextRow = (y + 1) * W;
      for (let x = 0; x < W - 1; x++) {
        const v0 = ink[row + x];
        const v1 = ink[row + x + 1];
        const v2 = ink[nextRow + x + 1];
        const v3 = ink[nextRow + x];
        const mask =
          (v0 >= T ? 8 : 0) |
          (v1 >= T ? 4 : 0) |
          (v2 >= T ? 2 : 0) |
          (v3 >= T ? 1 : 0);
        if (mask === 0 || mask === 15) continue;

        const topId = row + x;
        const rightId = stride + row + x + 1;
        const bottomId = nextRow + x;
        const leftId = stride + row + x;

        if (mask & 8 ? !(mask & 4) : mask & 4) {
          edgeX[topId] = x + interp(v0, v1);
          edgeY[topId] = y;
        }
        if (mask & 4 ? !(mask & 2) : mask & 2) {
          edgeX[rightId] = x + 1;
          edgeY[rightId] = y + interp(v1, v2);
        }
        if (mask & 1 ? !(mask & 2) : mask & 2) {
          edgeX[bottomId] = x + interp(v3, v2);
          edgeY[bottomId] = y + 1;
        }
        if (mask & 8 ? !(mask & 1) : mask & 1) {
          edgeX[leftId] = x;
          edgeY[leftId] = y + interp(v0, v3);
        }

        // Ink (>= T) is always kept on the left of the directed segment.
        switch (mask) {
          case 1:
            link(bottomId, leftId);
            break;
          case 2:
            link(rightId, bottomId);
            break;
          case 3:
            link(rightId, leftId);
            break;
          case 4:
            link(topId, rightId);
            break;
          case 5: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= T) {
              link(topId, leftId);
              link(bottomId, rightId);
            } else {
              link(topId, rightId);
              link(bottomId, leftId);
            }
            break;
          }
          case 6:
            link(topId, bottomId);
            break;
          case 7:
            link(topId, leftId);
            break;
          case 8:
            link(leftId, topId);
            break;
          case 9:
            link(bottomId, topId);
            break;
          case 10: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= T) {
              link(leftId, bottomId);
              link(rightId, topId);
            } else {
              link(leftId, topId);
              link(rightId, bottomId);
            }
            break;
          }
          case 11:
            link(rightId, topId);
            break;
          case 12:
            link(leftId, rightId);
            break;
          case 13:
            link(bottomId, rightId);
            break;
          case 14:
            link(leftId, bottomId);
            break;
        }
      }
    }

    const loops = [];
    for (let e = 0; e < totalEdges; e++) {
      if (nextEdge[e] === -1) continue;
      const pts = [];
      let curr = e;
      while (curr !== -1 && nextEdge[curr] !== -1) {
        pts.push([edgeX[curr], edgeY[curr]]);
        const nxt = nextEdge[curr];
        nextEdge[curr] = -1;
        curr = nxt;
      }
      if (pts.length < 3) continue;

      let twiceArea = 0;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[(i + 1) % pts.length];
        twiceArea += x0 * y1 - x1 * y0;
        if (x0 < minX) minX = x0;
        if (y0 < minY) minY = y0;
        if (x0 > maxX) maxX = x0;
        if (y0 > maxY) maxY = y0;
      }
      loops.push({
        pts,
        area: twiceArea * 0.5,
        minX,
        minY,
        maxX,
        maxY,
      });
    }
    return loops;
  }

  function filterLoops(loops, W, H, minAreaPx) {
    const valid = loops.filter(
      (l) => Math.abs(l.area) >= minAreaPx && l.pts.length >= 3,
    );
    // Outer ink loops have negative signed area in Y-down coordinates; holes have positive area.
    const solidBlobs = [];
    for (const loop of valid) {
      if (loop.area >= 0) continue;
      const touchesBorder =
        loop.minX <= 3 ||
        loop.minY <= 3 ||
        loop.maxX >= W - 4 ||
        loop.maxY >= H - 4;
      if (!touchesBorder || Math.abs(loop.area) <= 0.08 * W * H) continue;
      let holesArea = 0;
      for (const other of valid) {
        if (other.area <= 0) continue;
        if (
          other.minX >= loop.minX &&
          other.maxX <= loop.maxX &&
          other.minY >= loop.minY &&
          other.maxY <= loop.maxY
        ) {
          holesArea += other.area;
        }
      }
      if (holesArea < 0.35 * Math.abs(loop.area)) {
        solidBlobs.push(loop);
      }
    }

    if (!solidBlobs.length) return valid;
    return valid.filter((loop) => {
      for (const blob of solidBlobs) {
        if (loop === blob) return false;
        if (
          loop.area > 0 &&
          loop.minX >= blob.minX &&
          loop.maxX <= blob.maxX &&
          loop.minY >= blob.minY &&
          loop.maxY <= blob.maxY
        ) {
          return false;
        }
      }
      return true;
    });
  }

  function vectorizeField(field, options = {}) {
    if (
      !field ||
      !(field.ink instanceof Uint8Array) ||
      !Number.isSafeInteger(field.width) ||
      !Number.isSafeInteger(field.height)
    ) {
      throw Error("Campo de tinta no válido.");
    }
    const { width, height, ink } = field;
    const T =
      options.threshold != null
        ? Number(options.threshold)
        : sensitivityToThreshold(options.sensitivity ?? 50);
    const baseMinArea = options.minAreaPx ?? 3.0;
    const baseEpsilon = options.epsilon ?? 0.65;
    const maxVertices = options.maxVertices ?? MAX_VERTICES_DEFAULT;
    const maxPaths = options.maxPaths ?? MAX_PATHS_DEFAULT;
    const signal = options.signal;

    const rawLoops = extractRawLoops(ink, width, height, T, signal);
    const passes = [
      { epsilon: baseEpsilon, minArea: baseMinArea },
      {
        epsilon: Math.max(baseEpsilon, 1.1),
        minArea: Math.max(baseMinArea, 6),
      },
      {
        epsilon: Math.max(baseEpsilon, 1.6),
        minArea: Math.max(baseMinArea, 12),
      },
    ];

    let chosen = [];
    let vertexCount = 0;
    for (const pass of passes) {
      signal?.throwIfAborted?.();
      const filtered = filterLoops(rawLoops, width, height, pass.minArea);
      const simplified = [];
      let count = 0;
      for (const loop of filtered) {
        const pts = simplifyClosedLoop(loop.pts, pass.epsilon);
        if (pts.length < 3) continue;
        simplified.push({
          pts,
          absArea: Math.abs(loop.area),
          minX: loop.minX,
          minY: loop.minY,
          maxX: loop.maxX,
          maxY: loop.maxY,
        });
        count += pts.length;
      }
      chosen = simplified;
      vertexCount = count;
      if (vertexCount <= maxVertices && chosen.length <= maxPaths) break;
    }

    if (chosen.length > maxPaths || vertexCount > maxVertices) {
      chosen.sort((a, b) => b.absArea - a.absArea);
      const trimmed = [];
      let count = 0;
      for (const item of chosen) {
        if (trimmed.length >= maxPaths) break;
        if (count + item.pts.length > maxVertices && trimmed.length > 0)
          continue;
        trimmed.push(item);
        count += item.pts.length;
      }
      chosen = trimmed;
      vertexCount = count;
    }

    let bounds = null;
    if (chosen.length) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const item of chosen) {
        for (const [x, y] of item.pts) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
      bounds = { minX, minY, maxX, maxY };
    }

    return {
      kind: "contours",
      width,
      height,
      bounds,
      paths: chosen.map((c) => c.pts),
      vertexCount,
      threshold: T,
    };
  }

  function vectorizeRgba(rgba, width, height, options = {}) {
    const field = buildInkField(rgba, width, height);
    return vectorizeField(field, options);
  }

  function batchPathsForPdf(paths, maxVerticesPerBatch = 4000) {
    if (!Array.isArray(paths) || !paths.length) return [];
    const items = paths
      .filter((p) => Array.isArray(p) && p.length >= 3)
      .map((pts) => {
        let minY = Infinity;
        let maxY = -Infinity;
        for (const [, y] of pts) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        return { pts, minY, maxY, count: pts.length };
      })
      .sort((a, b) => a.minY - b.minY);

    // Merge vertically overlapping paths into disjoint Y-bands so even-odd holes never split across batches.
    const bands = [];
    for (const item of items) {
      const last = bands[bands.length - 1];
      if (last && item.minY <= last.maxY) {
        last.paths.push(item.pts);
        last.count += item.count;
        if (item.maxY > last.maxY) last.maxY = item.maxY;
      } else {
        bands.push({
          maxY: item.maxY,
          count: item.count,
          paths: [item.pts],
        });
      }
    }

    const batches = [];
    let current = [];
    let currentCount = 0;
    for (const band of bands) {
      if (current.length && currentCount + band.count > maxVerticesPerBatch) {
        batches.push(current);
        current = [];
        currentCount = 0;
      }
      for (const p of band.paths) current.push(p);
      currentCount += band.count;
    }
    if (current.length) batches.push(current);
    return batches;
  }

  function renderPreview(canvas, vectorDrawing) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cw = canvas.width || 360;
    const ch = canvas.height || 220;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);

    // Draw simulated 5mm grid background.
    ctx.strokeStyle = "#d9e2de";
    ctx.lineWidth = 1;
    const step = 12;
    ctx.beginPath();
    for (let x = 0.5; x < cw; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ch);
    }
    for (let y = 0.5; y < ch; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
    }
    ctx.stroke();

    if (
      !vectorDrawing ||
      !Array.isArray(vectorDrawing.paths) ||
      !vectorDrawing.paths.length ||
      !vectorDrawing.width ||
      !vectorDrawing.height
    ) {
      return;
    }

    const pad = 8;
    const scale = Math.min(
      (cw - pad * 2) / vectorDrawing.width,
      (ch - pad * 2) / vectorDrawing.height,
    );
    const ox = (cw - vectorDrawing.width * scale) * 0.5;
    const oy = (ch - vectorDrawing.height * scale) * 0.5;

    ctx.fillStyle = "#18201e";
    ctx.beginPath();
    for (const path of vectorDrawing.paths) {
      if (path.length < 3) continue;
      ctx.moveTo(ox + path[0][0] * scale, oy + path[0][1] * scale);
      for (let i = 1; i < path.length; i++) {
        ctx.lineTo(ox + path[i][0] * scale, oy + path[i][1] * scale);
      }
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }

  const api = {
    buildInkField,
    sensitivityToThreshold,
    vectorizeField,
    vectorizeRgba,
    batchPathsForPdf,
    renderPreview,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.VSMeasureVector = api;
})();
