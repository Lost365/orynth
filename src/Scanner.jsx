import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { detect } from "./detect.js";
import { KEYS, CODES, nameOf } from "./layout.js";

export default function Scanner({ onDone, onClose }) {
  const [qr, setQr] = useState(null);
  const [scan, setScan] = useState(null);
  const [sel, setSel] = useState(0);
  const [msg, setMsg] = useState("");
  const [detecting, setDetecting] = useState(false);
  const timer = useRef();
  const abortRef = useRef(null);
  const lastPreviewRef = useRef(null);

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
      setSel(0);
      setMsg(
        r.boxes.length
          ? ""
          : "No se detectaron teclas. Haz clic en la imagen para añadir cajas a mano o repite la foto."
      );
    } catch (e) {
      if (abortRef.current !== controller) return;
      abortRef.current = null;
      setDetecting(false);
      const preview = e?.preview ?? lastPreviewRef.current;
      if (preview) {
        setScan(preview);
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

  const newQr = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    lastPreviewRef.current = null;
    setDetecting(false);
    setScan(null);
    setSel(0);
    setMsg("");
    invoke("start_scan")
      .then(setQr)
      .catch((e) => setMsg(String(e)));
  };

  useEffect(() => {
    let wasEnabled;
    invoke("set_enabled", { enabled: false }).then((v) => (wasEnabled = v)); // calibrar sin remapeos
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
    if (!scan?.boxes.length) return;
    const down = (e) => {
      e.preventDefault();
      const i = CODES.indexOf(e.code);
      clearTimeout(timer.current); // AltGr llega como Ctrl + AltDer: gana el último
      if (i >= 0 && !e.repeat) timer.current = setTimeout(() => assign(KEYS[i].id), 40);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [scan, sel]);

  const addBox = (e) => {
    if (!scan) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width) return;
    const k = scan.W / r.width;
    const size = scan.boxes[sel]?.h ?? scan.H / 10;
    const box = {
      x: (e.clientX - r.left) * k - size / 2,
      y: (e.clientY - r.top) * k - size / 2,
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

  return (
    <div className="scanner">
      <header>
        <button onClick={onClose}>Cerrar</button>
        {detecting && <button onClick={cancelDetect}>Cancelar</button>}
        {scan && !detecting && <button onClick={newQr}>Repetir foto</button>}
        {scan && !detecting && (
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
            {hasBoxes
              ? "Pulsa la tecla física de la caja marcada. Clic en una caja para elegirla, o en un hueco para añadir una."
              : "Haz clic en la imagen para añadir cajas manualmente, luego pulsa cada tecla física."}
          </p>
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
          <svg viewBox={`0 0 ${scan.W} ${scan.H}`} onClick={addBox}>
            <image href={scan.url} width={scan.W} height={scan.H} />
            {scan.boxes.map((b, i) => (
              <g
                key={i}
                onClick={(e) => {
                  e.stopPropagation();
                  setSel(i);
                }}
              >
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.w}
                  height={b.h}
                  fill={i === sel ? "#7a3aea88" : "transparent"}
                  stroke={b.id ? "#7a3aea" : "#fff"}
                  strokeWidth="3"
                />
                {b.id && (
                  <text x={b.x + 4} y={b.y + 20} fill="#fff" fontSize="18">
                    {nameOf(b.id)}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </>
      )}
    </div>
  );
}
