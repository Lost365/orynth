import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { detect, detectWithPerspective } from "./detect.js";
import { KEYS, CODES, nameOf } from "./layout.js";

function defaultCorners(W, H) {
  const mx = Math.round(W * 0.08);
  const my = Math.round(H * 0.14);
  return [
    { x: mx, y: my },
    { x: W - mx, y: my },
    { x: W - mx, y: H - my },
    { x: mx, y: H - my },
  ];
}

export default function Scanner({ onDone, onClose }) {
  const [qr, setQr] = useState(null);
  const [scan, setScan] = useState(null);
  const [sel, setSel] = useState(0);
  const [msg, setMsg] = useState("");
  const [detecting, setDetecting] = useState(false);
  const [perspectiveMode, setPerspectiveMode] = useState(false);
  const [corners, setCorners] = useState([]);
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const timer = useRef();
  const abortRef = useRef(null);
  const lastPreviewRef = useRef(null);

  const clientToSvg = (clientX, clientY) => {
    const svg = svgRef.current;
    if (!svg || !scan) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(scan.W, ((clientX - r.left) / r.width) * scan.W)),
      y: Math.max(0, Math.min(scan.H, ((clientY - r.top) / r.height) * scan.H)),
    };
  };

  const cancelDetect = () => {
    const controller = abortRef.current;
    if (!controller) return;
    abortRef.current = null;
    controller.abort();
    setDetecting(false);
    if (lastPreviewRef.current) {
      setScan(lastPreviewRef.current);
      setSel(0);
      setMsg("Detección cancelada. Haz clic en la imagen para añadir cajas a mano.");
    } else {
      setMsg("Detección cancelada.");
    }
  };

  const process = async (source) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    lastPreviewRef.current = null;
    setPerspectiveMode(false);
    setDetecting(true);
    setMsg("Detectando teclas…");
    try {
      const r = await detect(source, {
        signal: controller.signal,
        onPrepared: (preview) => {
          lastPreviewRef.current = preview;
        },
      });
      if (abortRef.current !== controller) return;
      abortRef.current = null;
      setDetecting(false);
      setScan(r);
      setCorners(defaultCorners(r.W, r.H));
      setSel(0);
      setMsg(
        r.boxes.length
          ? ""
          : "No se detectaron teclas. Haz clic en la imagen para añadir cajas a mano o corrige la perspectiva."
      );
    } catch (e) {
      if (abortRef.current !== controller) return;
      abortRef.current = null;
      setDetecting(false);
      const preview = e?.preview ?? lastPreviewRef.current;
      if (preview) {
        setScan(preview);
        setCorners(defaultCorners(preview.W, preview.H));
        setSel(0);
      }
      if (e?.code === "ABORT") {
        setMsg(
          preview
            ? "Detección cancelada. Haz clic en la imagen para añadir cajas a mano."
            : "Detección cancelada."
        );
      } else if (e?.code === "TIMEOUT") {
        setMsg("La detección superó los 20 s. Haz clic en la imagen para añadir cajas a mano o repite la foto.");
      } else {
        setMsg(
          preview
            ? `Falló la detección (${e?.message ?? e}). Puedes dibujar las cajas a mano.`
            : `Falló la detección: ${e?.message ?? e}`
        );
      }
    }
  };

  const applyPerspective = async () => {
    if (!scan || corners.length !== 4) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setDetecting(true);
    setMsg("Corrigiendo perspectiva y re-detectando teclas…");
    try {
      const r = await detectWithPerspective(scan, corners, { signal: controller.signal });
      if (abortRef.current !== controller) return;
      abortRef.current = null;
      setDetecting(false);
      setPerspectiveMode(false);
      setScan(r);
      setCorners(defaultCorners(r.W, r.H));
      setSel(0);
      setMsg(
        r.boxes.length
          ? `Perspectiva aplicada: ${r.boxes.length} cajas detectadas.`
          : "Perspectiva aplicada. No se detectaron cajas: añádelas a mano."
      );
    } catch (e) {
      if (abortRef.current !== controller) return;
      abortRef.current = null;
      setDetecting(false);
      setMsg(`No se pudo corregir la perspectiva: ${e?.message ?? e}`);
    }
  };

  const newQr = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    lastPreviewRef.current = null;
    setPerspectiveMode(false);
    setDetecting(false);
    setScan(null);
    setCorners([]);
    setSel(0);
    setMsg("");
    invoke("start_scan")
      .then(setQr)
      .catch((e) => setMsg(String(e)));
  };

  useEffect(() => {
    let wasEnabled;
    invoke("set_enabled", { enabled: false }).then((v) => (wasEnabled = v));
    const off = listen("photo", (e) => process(e.payload));
    off.then(newQr);
    return () => {
      abortRef.current?.abort();
      clearTimeout(timer.current);
      off.then((f) => f());
      invoke("stop_scan");
      if (wasEnabled) invoke("set_enabled", { enabled: true });
    };
  }, []);

  const assign = (id) => {
    setScan((s) => {
      if (!s || !s.boxes.length) return s;
      const idx = Math.max(0, Math.min(sel, s.boxes.length - 1));
      return {
        ...s,
        boxes: s.boxes.map((b, i) => (i === idx ? { ...b, id } : b)),
      };
    });
    setSel((i) => {
      if (!scan?.boxes.length) return 0;
      return Math.min(i + 1, scan.boxes.length - 1);
    });
  };

  useEffect(() => {
    if (!scan?.boxes.length || perspectiveMode) return;
    const down = (e) => {
      e.preventDefault();
      const i = CODES.indexOf(e.code);
      clearTimeout(timer.current);
      if (i >= 0 && !e.repeat) timer.current = setTimeout(() => assign(KEYS[i].id), 40);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [scan, sel, perspectiveMode]);

  useEffect(() => {
    const onMove = (e) => {
      const d = dragRef.current;
      if (!d || !scan) return;
      const pt = clientToSvg(e.clientX, e.clientY);
      if (d.kind === "corner") {
        setCorners((prev) =>
          prev.map((c, i) => (i === d.index ? { x: pt.x, y: pt.y } : c))
        );
      } else if (d.kind === "move") {
        const dx = pt.x - d.startPt.x;
        const dy = pt.y - d.startPt.y;
        d.moved = Math.hypot(dx, dy) > 3;
        setScan((s) => {
          if (!s) return s;
          return {
            ...s,
            boxes: s.boxes.map((b, i) =>
              i === d.index
                ? {
                    ...b,
                    x: Math.max(0, Math.min(s.W - b.w, d.orig.x + dx)),
                    y: Math.max(0, Math.min(s.H - b.h, d.orig.y + dy)),
                  }
                : b
            ),
          };
        });
      } else if (d.kind === "resize") {
        const dx = pt.x - d.startPt.x;
        const dy = pt.y - d.startPt.y;
        d.moved = true;
        setScan((s) => {
          if (!s) return s;
          return {
            ...s,
            boxes: s.boxes.map((b, i) =>
              i === d.index
                ? {
                    ...b,
                    w: Math.max(18, Math.min(s.W - b.x, d.orig.w + dx)),
                    h: Math.max(18, Math.min(s.H - b.y, d.orig.h + dy)),
                  }
                : b
            ),
          };
        });
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [scan]);

  const addBox = (e) => {
    if (!scan || perspectiveMode) return;
    if (e.target !== svgRef.current && e.target.tagName !== "image") return;
    const pt = clientToSvg(e.clientX, e.clientY);
    const size = scan.boxes[sel]?.h ?? scan.H / 10;
    const box = {
      x: Math.max(0, Math.min(scan.W - size, pt.x - size / 2)),
      y: Math.max(0, Math.min(scan.H - size, pt.y - size / 2)),
      w: size,
      h: size,
      id: null,
    };
    setScan({ ...scan, boxes: [...scan.boxes, box] });
    setSel(scan.boxes.length);
  };

  const file = (e) => {
    const picked = e.target.files?.[0];
    if (picked) process(picked);
    e.target.value = "";
  };

  const hasBoxes = Boolean(scan?.boxes.length);
  const cornerPoints = corners.map((c) => `${c.x},${c.y}`).join(" ");
  const cornerLabels = ["SI", "SD", "ID", "II"];

  return (
    <div className="scanner">
      <header>
        <button onClick={onClose}>Cerrar</button>
        {detecting && <button onClick={cancelDetect}>Cancelar</button>}
        {scan && !detecting && <button onClick={newQr}>Repetir foto</button>}
        {scan && !detecting && (
          <button
            className={perspectiveMode ? "btn-primary" : ""}
            onClick={() => {
              if (!perspectiveMode && corners.length !== 4) {
                setCorners(defaultCorners(scan.W, scan.H));
              }
              setPerspectiveMode((v) => !v);
            }}
          >
            {perspectiveMode ? "Salir de perspectiva" : "Corregir perspectiva"}
          </button>
        )}
        {scan && !detecting && perspectiveMode && (
          <button className="btn-primary" onClick={applyPerspective}>
            Aplicar perspectiva
          </button>
        )}
        {scan && !detecting && !perspectiveMode && (
          <button
            disabled={!scan.boxes.some((b) => b.id)}
            onClick={() => onDone(scan)}
          >
            Usar este teclado
          </button>
        )}
      </header>
      {msg && <p role="status">{msg}</p>}
      {!scan && !detecting && qr && (
        <>
          <p>Escanea con tu celular (misma red Wi-Fi). Vence en 5 minutos.</p>
          <div className="qr" dangerouslySetInnerHTML={{ __html: qr[1] }} />
          <p>{qr[0]}</p>
          <label>
            O carga una foto desde el PC:{" "}
            <input type="file" accept="image/*" onChange={file} />
          </label>
        </>
      )}
      {scan && !detecting && (
        <>
          <p>
            {perspectiveMode
              ? "Arrastra las 4 esquinas del teclado (SI → SD → ID → II) y pulsa «Aplicar perspectiva»."
              : hasBoxes
              ? "Pulsa la tecla física de la caja marcada. Arrastra una caja para moverla, su esquina inferior derecha para redimensionar, o haz clic en un hueco para añadir otra."
              : "Haz clic en la imagen para añadir cajas manualmente, luego pulsa cada tecla física."}
          </p>
          {!perspectiveMode && (
            <div className="scanner-controls">
              <select
                value=""
                disabled={!hasBoxes}
                onChange={(e) => e.target.value && assign(Number(e.target.value))}
              >
                <option value="">Elegir de la lista…</option>
                {KEYS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <button
                disabled={!hasBoxes}
                onClick={() => {
                  setScan({
                    ...scan,
                    boxes: scan.boxes.filter((_, i) => i !== sel),
                  });
                  setSel(Math.max(0, sel - 1));
                }}
              >
                Borrar caja
              </button>
            </div>
          )}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${scan.W} ${scan.H}`}
            onClick={addBox}
            style={{ touchAction: "none", userSelect: "none" }}
          >
            <image href={scan.url} width={scan.W} height={scan.H} />

            {!perspectiveMode &&
              scan.boxes.map((b, i) => (
                <g key={i}>
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={b.h}
                    fill={i === sel ? "#7a3aea66" : "transparent"}
                    stroke={b.id ? "#7a3aea" : "#fff"}
                    strokeWidth="3"
                    style={{ cursor: "move" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSel(i);
                      dragRef.current = {
                        kind: "move",
                        index: i,
                        startPt: clientToSvg(e.clientX, e.clientY),
                        orig: { x: b.x, y: b.y, w: b.w, h: b.h },
                        moved: false,
                      };
                    }}
                  />
                  {b.id && (
                    <text
                      x={b.x + 4}
                      y={b.y + 20}
                      fill="#fff"
                      fontSize="18"
                      pointerEvents="none"
                    >
                      {nameOf(b.id)}
                    </text>
                  )}
                  {i === sel && (
                    <rect
                      x={b.x + b.w - 10}
                      y={b.y + b.h - 10}
                      width={14}
                      height={14}
                      rx={3}
                      fill="#7a3aea"
                      stroke="#fff"
                      strokeWidth="2"
                      style={{ cursor: "nwse-resize" }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          kind: "resize",
                          index: i,
                          startPt: clientToSvg(e.clientX, e.clientY),
                          orig: { x: b.x, y: b.y, w: b.w, h: b.h },
                          moved: false,
                        };
                      }}
                    />
                  )}
                </g>
              ))}

            {perspectiveMode && corners.length === 4 && (
              <g>
                <polygon
                  points={cornerPoints}
                  fill="#7a3aea24"
                  stroke="#7a3aea"
                  strokeWidth="3"
                />
                {corners.map((c, i) => (
                  <g
                    key={i}
                    style={{ cursor: "grab" }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      dragRef.current = { kind: "corner", index: i };
                    }}
                  >
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={18}
                      fill="#7a3aea"
                      stroke="#ffffff"
                      strokeWidth="3"
                    />
                    <text
                      x={c.x}
                      y={c.y + 5}
                      textAnchor="middle"
                      fill="#fff"
                      fontSize="12"
                      fontWeight="700"
                      pointerEvents="none"
                    >
                      {cornerLabels[i]}
                    </text>
                  </g>
                ))}
              </g>
            )}
          </svg>
        </>
      )}
    </div>
  );
}
