/* Web Worker clásico para detección de teclas con OpenCV incluido localmente (sin red). */
/* global importScripts */

const MAX_CONTOURS = 25000;

let cvRef = null;
let cvReady = false;
let initCallbacks = [];

function stripThen(obj) {
  if (!obj) return;
  try {
    if (typeof obj.then === "function") {
      delete obj.then;
    }
  } catch {
    try {
      obj.then = undefined;
    } catch {
      // ignore read-only property
    }
  }
}

function flushInit(err) {
  const cbs = initCallbacks;
  initCallbacks = [];
  for (let i = 0; i < cbs.length; i++) {
    cbs[i](err);
  }
}

function getCvCandidate() {
  if (self.cv && typeof self.cv === "object") return self.cv;
  if (self.Module && typeof self.Module === "object") return self.Module;
  return null;
}

function loadOpenCv(done) {
  if (cvReady && cvRef && cvRef.Mat) {
    done(null);
    return;
  }

  initCallbacks.push(done);
  if (initCallbacks.length > 1) return;

  try {
    const finish = () => {
      const mod = getCvCandidate();
      stripThen(self.Module);
      stripThen(self.cv);
      stripThen(mod);
      if (mod && mod.Mat) {
        cvRef = mod;
        cvReady = true;
        flushInit(null);
        return true;
      }
      return false;
    };

    const existing = getCvCandidate();
    if (existing && existing.Mat) {
      finish();
      return;
    }

    if (!self.Module) {
      self.Module = {};
    }
    const prevGlobalInit = self.Module.onRuntimeInitialized;
    self.Module.onRuntimeInitialized = function () {
      if (typeof prevGlobalInit === "function") prevGlobalInit();
      finish();
    };

    if (!existing) {
      const cvUrl = new URL("opencv.js", self.location.href).href;
      importScripts(cvUrl);
    }

    const mod = getCvCandidate();
    if (!mod) {
      flushInit(new Error("OpenCV no expuso el objeto cv tras cargar."));
      return;
    }

    // Quitar .then antes de cualquier uso para impedir bucles de promesas
    stripThen(self.Module);
    stripThen(self.cv);
    stripThen(mod);

    // Por si Emscripten inicializó síncronamente
    if (finish()) return;

    // En el wrapper UMD del navegador, `var Module = {}` dentro de opencv.js
    // puede sombrear self.Module, así que nos enganchamos directamente a self.cv
    const prevInit = mod.onRuntimeInitialized;
    mod.onRuntimeInitialized = function () {
      if (typeof prevInit === "function") prevInit();
      finish();
    };

    // Comprobación breve de respaldo si runtime ya estaba listo sin disparar callback
    const poll = () => {
      if (cvReady) return;
      if (finish()) return;
      setTimeout(poll, 25);
    };
    setTimeout(poll, 25);
  } catch (err) {
    flushInit(err instanceof Error ? err : new Error(String(err)));
  }
}

function detectBoxes(cv, data, width, height) {
  const src = cv.matFromImageData({
    data: new Uint8ClampedArray(data),
    width,
    height,
  });
  const g = new cv.Mat();
  const list = new cv.MatVector();
  const h = new cv.Mat();
  const kernel = cv.Mat.ones(3, 3, cv.CV_8U);
  const found = [];

  try {
    cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(g, g, new cv.Size(5, 5), 0);
    cv.Canny(g, g, 30, 90);
    cv.dilate(g, g, kernel);
    cv.findContours(g, list, h, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    const total = width * height;
    const count = Math.min(list.size(), MAX_CONTOURS);
    for (let i = 0; i < count; i++) {
      const m = list.get(i);
      try {
        const r = cv.boundingRect(m);
        const area = r.width * r.height;
        if (area <= total * 0.0005 || area >= total * 0.06 || r.height <= 0) continue;
        const ratio = r.width / r.height;
        if (ratio <= 0.6 || ratio >= 9) continue;
        if (cv.contourArea(m) / area > 0.6) {
          found.push(r);
        }
      } finally {
        m.delete();
      }
    }
  } finally {
    src.delete();
    g.delete();
    list.delete();
    h.delete();
    kernel.delete();
  }

  if (!found.length) return [];

  const hs = found.map((r) => r.height).sort((a, b) => a - b);
  const med = hs[hs.length >> 1];
  if (!med) return [];

  const boxes = [];
  const inside = (a, b) => {
    const x = a.x + a.width / 2;
    const y = a.y + a.height / 2;
    return x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;
  };

  found
    .filter((r) => r.height > med * 0.6 && r.height < med * 1.6)
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .forEach((r) => {
      if (!boxes.some((b) => inside(r, b) || inside(b, r))) boxes.push(r);
    });

  const out = boxes.map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height, id: null }));
  out.sort((a, b) => Math.round(a.y / med) - Math.round(b.y / med) || a.x - b.x);
  return out;
}

function warpPerspective(cv, data, width, height, corners) {
  if (!Array.isArray(corners) || corners.length !== 4) {
    throw new Error("Se necesitan exactamente 4 esquinas para corregir la perspectiva.");
  }
  const [tl, tr, br, bl] = corners;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const rawW = Math.max(dist(tl, tr), dist(bl, br));
  const rawH = Math.max(dist(tl, bl), dist(tr, br));
  if (rawW < 40 || rawH < 20) {
    throw new Error("El área seleccionada es demasiado pequeña.");
  }
  const k = Math.min(1, 1280 / Math.max(rawW, rawH));
  const dstW = Math.max(64, Math.round(rawW * k));
  const dstH = Math.max(32, Math.round(rawH * k));

  const src = cv.matFromImageData({
    data: new Uint8ClampedArray(data),
    width,
    height,
  });
  const dst = new cv.Mat();
  const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
    tl.x, tl.y,
    tr.x, tr.y,
    br.x, br.y,
    bl.x, bl.y,
  ]);
  const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
    0, 0,
    dstW, 0,
    dstW, dstH,
    0, dstH,
  ]);
  const M = cv.getPerspectiveTransform(srcTri, dstTri);

  try {
    cv.warpPerspective(
      src,
      dst,
      M,
      new cv.Size(dstW, dstH),
      cv.INTER_LINEAR,
      cv.BORDER_REPLICATE
    );
    const copy = new Uint8ClampedArray(dst.data);
    return { buffer: copy.buffer, width: dstW, height: dstH };
  } finally {
    src.delete();
    dst.delete();
    srcTri.delete();
    dstTri.delete();
    M.delete();
  }
}

self.onmessage = (event) => {
  const { id, mode, buffer, width, height, corners } = event.data || {};
  loadOpenCv((err) => {
    if (err) {
      self.postMessage({ id, error: err.message || String(err) });
      return;
    }
    try {
      // Nunca se hace await ni se devuelve cv en ninguna promesa
      if (mode === "warp") {
        const warped = warpPerspective(cvRef, buffer, width, height, corners);
        const boxes = detectBoxes(cvRef, warped.buffer, warped.width, warped.height);
        self.postMessage(
          {
            id,
            warpedBuffer: warped.buffer,
            width: warped.width,
            height: warped.height,
            boxes,
          },
          [warped.buffer]
        );
        return;
      }
      const boxes = detectBoxes(cvRef, buffer, width, height);
      self.postMessage({ id, boxes });
    } catch (e) {
      self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
    }
  });
};
