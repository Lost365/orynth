let loading;
async function loadCv() {
  const mod = await import("@techstark/opencv-js");
  let cv = mod.default ?? mod;
  if (cv instanceof Promise) cv = await cv;
  else if (!cv.Mat) await new Promise((r) => (cv.onRuntimeInitialized = r));
  return { cv }; // envuelto: cv puede ser "thenable"
}

export async function detect(url) {
  const { cv } = await (loading ??= loadCv());
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, 1600 / img.width);
  const c = document.createElement("canvas");
  c.width = img.width * k; c.height = img.height * k;
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);

  const src = cv.imread(c), g = new cv.Mat(), list = new cv.MatVector(), h = new cv.Mat();
  const kernel = cv.Mat.ones(3, 3, cv.CV_8U);
  const found = [];
  try {
    cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(g, g, new cv.Size(5, 5), 0);
    cv.Canny(g, g, 30, 90);
    cv.dilate(g, g, kernel);
    cv.findContours(g, list, h, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    const total = c.width * c.height;
    for (let i = 0; i < list.size(); i++) {
      const m = list.get(i), r = cv.boundingRect(m), area = r.width * r.height;
      const ratio = r.width / r.height;
      if (area > total * 0.0005 && area < total * 0.06 && ratio > 0.6 && ratio < 9 && cv.contourArea(m) / area > 0.6) found.push(r);
      m.delete();
    }
  } finally {
    [src, g, list, h, kernel].forEach((x) => x.delete());
  }
  const hs = found.map((r) => r.height).sort((a, b) => a - b);
  const med = hs[hs.length >> 1];
  const boxes = [];
  const inside = (a, b) => { const x = a.x + a.width / 2, y = a.y + a.height / 2; return x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height; };
  found.filter((r) => r.height > med * 0.6 && r.height < med * 1.6)
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .forEach((r) => { if (!boxes.some((b) => inside(r, b) || inside(b, r))) boxes.push(r); });
  const out = boxes.map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height, id: null }));
  out.sort((a, b) => Math.round(a.y / med) - Math.round(b.y / med) || a.x - b.x);
  return { W: c.width, H: c.height, url: c.toDataURL("image/jpeg", 0.8), boxes: out };
}
