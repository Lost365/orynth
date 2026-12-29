import { useEffect, useRef, useState } from "react";
import splashGif from "./assets/splash.gif";

const GIF_DURATION_MS = 2000;
const REVEAL_WAIT_MS = 140;
const FADE_MS = 450;

function logSplash(event, extra = {}) {
  try {
    const key = "orynth.splash_debug";
    const prev = JSON.parse(localStorage.getItem(key) || "[]");
    prev.push({ t: Math.round(performance.now()), vis: document.visibilityState, event, ...extra });
    localStorage.setItem(key, JSON.stringify(prev.slice(-30)));
  } catch {
    // ignore storage errors
  }
  console.info("[orynth:splash]", event, extra);
}

export default function Splash({ onReveal, onDone }) {
  const [src, setSrc] = useState(splashGif);
  const [leaving, setLeaving] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const startedRef = useRef(false);
  const retriedRef = useRef(false);
  const blobUrlRef = useRef(null);
  const timersRef = useRef([]);
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const onRevealRef = useRef(onReveal);
  const onDoneRef = useRef(onDone);
  onRevealRef.current = onReveal;
  onDoneRef.current = onDone;

  const scheduleTimer = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  const freezeLastFrame = () => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !img.naturalWidth || !img.naturalHeight) return false;
    try {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight);
      setFrozen(true);
      logSplash("frozen", { w: img.naturalWidth, h: img.naturalHeight });
      return true;
    } catch (e) {
      logSplash("freeze-error", { msg: String(e) });
      return false;
    }
  };

  const finishFlow = () => {
    onRevealRef.current?.();
    logSplash("reveal");
    scheduleTimer(() => {
      setLeaving(true);
      logSplash("leaving");
      scheduleTimer(() => {
        logSplash("done");
        onDoneRef.current?.();
      }, FADE_MS);
    }, REVEAL_WAIT_MS);
  };

  const beginWhenVisible = () => {
    if (startedRef.current) return;
    if (document.visibilityState !== "visible") {
      logSplash("waiting-visible");
      const onVis = () => {
        if (document.visibilityState === "visible") {
          document.removeEventListener("visibilitychange", onVis);
          beginWhenVisible();
        }
      };
      document.addEventListener("visibilitychange", onVis);
      return;
    }

    startedRef.current = true;
    logSplash("countdown-start", {
      w: imgRef.current?.naturalWidth || 0,
      h: imgRef.current?.naturalHeight || 0,
    });
    // Esperar dos frames pintados para que el frame 0 sea visible antes de contar 2000 ms
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        scheduleTimer(() => {
          freezeLastFrame();
          finishFlow();
        }, GIF_DURATION_MS);
      });
    });
  };

  const handleLoad = () => {
    logSplash("img-load", {
      src,
      w: imgRef.current?.naturalWidth || 0,
      h: imgRef.current?.naturalHeight || 0,
    });
    beginWhenVisible();
  };

  const handleError = async () => {
    logSplash("img-error", { src, retried: retriedRef.current });
    if (!retriedRef.current) {
      retriedRef.current = true;
      try {
        const res = await fetch(splashGif);
        logSplash("blob-fetch", { ok: res.ok, status: res.status, ct: res.headers.get("content-type") });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const blob = new Blob([buf], { type: "image/gif" });
        const url = URL.createObjectURL(blob);
        blobUrlRef.current = url;
        setSrc(url);
        return;
      } catch (e) {
        logSplash("blob-error", { msg: String(e) });
        setErrorMsg(`No se pudo cargar splash.gif: ${e?.message ?? e}`);
      }
    } else {
      setErrorMsg("No se pudo decodificar splash.gif.");
    }
    // No saltar en silencio: mostrar brevemente y luego abrir la app
    scheduleTimer(finishFlow, 1800);
  };

  useEffect(() => {
    try {
      localStorage.setItem("orynth.splash_debug", "[]");
    } catch {
      // ignore
    }
    logSplash("mount", { initialSrc: splashGif });
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      beginWhenVisible();
    }
    // Salvaguarda amplia (solo si nunca llega onLoad ni onError)
    scheduleTimer(() => {
      if (!startedRef.current && !errorMsg) {
        logSplash("safety-timeout");
        beginWhenVisible();
      }
    }, 3500);
    return () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  return (
    <div
      className={`splash${leaving ? " leaving" : ""}`}
      aria-label="Orynth"
      aria-hidden={leaving ? "true" : undefined}
    >
      {errorMsg ? (
        <p style={{ color: "#8e899c", fontSize: 13 }}>{errorMsg}</p>
      ) : (
        <>
          <img
            ref={imgRef}
            className={`splash-gif${frozen ? " hidden" : ""}`}
            src={src}
            alt="Orynth"
            decoding="sync"
            onLoad={handleLoad}
            onError={handleError}
          />
          <canvas
            ref={canvasRef}
            className={`splash-gif splash-canvas${frozen ? " visible" : ""}`}
            aria-hidden="true"
          />
        </>
      )}
    </div>
  );
}
