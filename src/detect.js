const MAX_SIDE = 1280;
const DETECT_TIMEOUT_MS = 20000;

let sharedWorker = null;
let nextId = 1;

function getWorker() {
  if (!sharedWorker) {
    sharedWorker = new Worker("/detect.worker.js");
  }
  return sharedWorker;
}

function resetWorker() {
  if (sharedWorker) {
    try {
      sharedWorker.terminate();
    } catch {
      // ignore
    }
    sharedWorker = null;
  }
}

async function sourceToBlob(source) {
  if (source instanceof Blob) return source;
  if (typeof source === "string") {
    const res = await fetch(source);
    return res.blob();
  }
  throw new Error("Formato de imagen no soportado.");
}

async function loadBitmapWithOrientation(blob) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob, { imageOrientation: "from-image" });
    } catch {
      try {
        return await createImageBitmap(blob);
      } catch {
        // Fallback a HTMLImageElement
      }
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = objectUrl;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareImage(source) {
  const blob = await sourceToBlob(source);
  const img = await loadBitmapWithOrientation(blob);
  try {
    const srcW = img.width;
    const srcH = img.height;
    if (!srcW || !srcH) {
      throw new Error("La imagen está vacía o dañada.");
    }
    const k = Math.min(1, MAX_SIDE / Math.max(srcW, srcH));
    const W = Math.max(1, Math.round(srcW * k));
    const H = Math.max(1, Math.round(srcH * k));

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);

    const url = canvas.toDataURL("image/jpeg", 0.8);
    const imageData = ctx.getImageData(0, 0, W, H);
    return { W, H, url, imageData };
  } finally {
    if (typeof img.close === "function") img.close();
  }
}

function makeError(message, code, preview) {
  const err = new Error(message);
  if (code) err.code = code;
  if (preview) err.preview = preview;
  return err;
}

function bufferToJpegUrl(buffer, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const imgData = new ImageData(new Uint8ClampedArray(buffer), width, height);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Corrige la perspectiva de una imagen ya preparada usando 4 esquinas [TL, TR, BR, BL] y detecta cajas. */
export async function detectWithPerspective(prepared, corners, { signal } = {}) {
  if (!prepared?.url || !prepared?.W || !prepared?.H) {
    throw makeError("No hay imagen cargada para corregir la perspectiva.", "IMAGE");
  }
  if (signal?.aborted) {
    throw makeError("Detección cancelada.", "ABORT");
  }

  // Reconstruir RGBA desde la URL de la foto ya cargada (sin repetir la captura)
  const img = new Image();
  img.src = prepared.url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = prepared.W;
  canvas.height = prepared.H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, prepared.W, prepared.H);
  const imageData = ctx.getImageData(0, 0, prepared.W, prepared.H);

  const worker = getWorker();
  const id = nextId++;

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };

    const fail = (message, code, terminate = false) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (terminate) resetWorker();
      reject(makeError(message, code, prepared));
    };

    const onMessage = (e) => {
      const msg = e.data;
      if (!msg || msg.id !== id) return;
      if (settled) return;
      settled = true;
      cleanup();
      if (msg.error) {
        reject(makeError(msg.error, "WORKER", prepared));
        return;
      }
      const url = bufferToJpegUrl(msg.warpedBuffer, msg.width, msg.height);
      resolve({
        W: msg.width,
        H: msg.height,
        url,
        boxes: msg.boxes ?? [],
      });
    };

    const onError = (e) => fail(e.message || "Error inesperado en el worker.", "WORKER", true);
    const onAbort = () => fail("Corrección de perspectiva cancelada.", "ABORT", true);
    const timer = setTimeout(
      () => fail("La corrección tardó más de 20 segundos.", "TIMEOUT", true),
      DETECT_TIMEOUT_MS
    );

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });

    const buffer = imageData.data.buffer;
    worker.postMessage(
      { id, mode: "warp", buffer, width: prepared.W, height: prepared.H, corners },
      [buffer]
    );
  });
}

export async function detect(source, { signal, onPrepared } = {}) {
  const startedAt = Date.now();
  let preview = null;

  if (signal?.aborted) {
    throw makeError("Detección cancelada.", "ABORT");
  }

  let prepared;
  try {
    prepared = await prepareImage(source);
  } catch (e) {
    throw makeError(e instanceof Error ? e.message : String(e), "IMAGE");
  }

  preview = { W: prepared.W, H: prepared.H, url: prepared.url, boxes: [] };
  onPrepared?.(preview);

  if (signal?.aborted) {
    throw makeError("Detección cancelada.", "ABORT", preview);
  }

  // El límite de 20 s incluye preparación, creación del worker y carga de OpenCV
  const remaining = Math.max(1, DETECT_TIMEOUT_MS - (Date.now() - startedAt));
  const worker = getWorker();
  const id = nextId++;

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };

    const fail = (message, code, terminate = false) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (terminate) resetWorker();
      reject(makeError(message, code, preview));
    };

    const onMessage = (e) => {
      const msg = e.data;
      if (!msg || msg.id !== id) return;
      if (settled) return;
      settled = true;
      cleanup();
      if (msg.error) {
        reject(makeError(msg.error, "WORKER", preview));
      } else {
        resolve({ W: preview.W, H: preview.H, url: preview.url, boxes: msg.boxes ?? [] });
      }
    };

    const onError = (e) => {
      fail(e.message || "Error inesperado en el worker de detección.", "WORKER", true);
    };

    const onAbort = () => {
      fail("Detección cancelada.", "ABORT", true);
    };

    const timer = setTimeout(() => {
      fail("La detección tardó más de 20 segundos.", "TIMEOUT", true);
    }, remaining);

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });

    const buffer = prepared.imageData.data.buffer;
    worker.postMessage(
      { id, buffer, width: preview.W, height: preview.H },
      [buffer]
    );
  });
}
