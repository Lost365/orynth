import { useEffect, useRef, useState } from "react";
import splashGif from "./assets/splash.gif";

const GIF_DURATION_MS = 2000;
const REVEAL_WAIT_MS = 140;
const FADE_MS = 450;

export default function Splash({ onReveal, onDone }) {
  const [leaving, setLeaving] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const startedRef = useRef(false);
  const timersRef = useRef([]);
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const onRevealRef = useRef(onReveal);
  const onDoneRef = useRef(onDone);
  onRevealRef.current = onReveal;
  onDoneRef.current = onDone;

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
      return true;
    } catch {
      return false;
    }
  };

  const startCountdown = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    // Esperar al primer frame pintado antes de contar los 2000 ms del GIF
    requestAnimationFrame(() => {
      const t1 = setTimeout(() => {
        freezeLastFrame();
        // Monta la app y el teclado 3D detrás del splash opaco
        onRevealRef.current?.();
        const t2 = setTimeout(() => {
          setLeaving(true);
          const t3 = setTimeout(() => onDoneRef.current?.(), FADE_MS);
          timersRef.current.push(t3);
        }, REVEAL_WAIT_MS);
        timersRef.current.push(t2);
      }, GIF_DURATION_MS);
      timersRef.current.push(t1);
    });
  };

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      startCountdown();
    }
    const safety = setTimeout(startCountdown, 1500);
    timersRef.current.push(safety);
    return () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, []);

  return (
    <div
      className={`splash${leaving ? " leaving" : ""}`}
      aria-label="Orynth"
      aria-hidden={leaving ? "true" : undefined}
    >
      <img
        ref={imgRef}
        className={`splash-gif${frozen ? " hidden" : ""}`}
        src={splashGif}
        alt="Orynth"
        decoding="sync"
        onLoad={startCountdown}
        onError={() => {
          onRevealRef.current?.();
          onDoneRef.current?.();
        }}
      />
      <canvas
        ref={canvasRef}
        className={`splash-gif splash-canvas${frozen ? " visible" : ""}`}
        aria-hidden="true"
      />
    </div>
  );
}
