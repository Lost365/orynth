import { useEffect, useRef, useState } from "react";
import { CODES, KEYS, nameOf } from "./layout.js";

const MODIFIER_CODES = new Set([0x1d, 0x11d, 0x2a, 0x36, 0x38, 0x138, 0x15b, 0x15c]);

export default function MacroRecorder({ steps, setSteps, onSave, stopSignal }) {
  const [recording, setRecording] = useState(false);
  const [stoppedByEmergency, setStoppedByEmergency] = useState(false);
  const lastTsRef = useRef(0);
  const lastStopRef = useRef(stopSignal);

  // El atajo de emergencia detiene inmediatamente la grabación en curso.
  useEffect(() => {
    if (stopSignal !== lastStopRef.current) {
      lastStopRef.current = stopSignal;
      if (recording) {
        setRecording(false);
        setStoppedByEmergency(true);
      }
    }
  }, [stopSignal, recording]);

  useEffect(() => {
    if (!recording) return;
    lastTsRef.current = 0;

    const onKeyDown = (e) => {
      if (e.repeat) return;
      const idx = CODES.indexOf(e.code);
      if (idx < 0) return;
      const code = KEYS[idx].id;
      if (MODIFIER_CODES.has(code)) return;

      e.preventDefault();
      e.stopPropagation();

      const mods = [];
      if (e.ctrlKey) mods.push(0x1d);
      if (e.altKey) mods.push(0x38);
      if (e.shiftKey) mods.push(0x2a);
      if (e.metaKey) mods.push(0x15b);

      const now = performance.now();
      const rawDelay = lastTsRef.current > 0 ? Math.round(now - lastTsRef.current) : 0;
      lastTsRef.current = now;
      const clampedDelay = Math.max(0, Math.min(10000, rawDelay));

      setSteps((prev) => [
        ...prev,
        { codes: [...mods, code], delay: clampedDelay },
      ]);
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recording, setSteps]);

  const toggleRecording = () => {
    if (recording) {
      setRecording(false);
    } else {
      setStoppedByEmergency(false);
      setRecording(true);
    }
  };

  const updateDelay = (index, value) => {
    const parsed = Math.max(0, Math.min(10000, Number(value) || 0));
    setSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, delay: parsed } : step))
    );
  };

  const moveStep = (index, dir) => {
    setSteps((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeStep = (index) => {
    setSteps((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className={`macro-recorder${recording ? " is-recording" : ""}`}>
      <p className="macro-privacy-note">
        <strong>Aviso:</strong> solo graba mientras pulses <em>Grabar</em> y no guarda
        nada fuera de esta macro. <strong>No grabes contraseñas</strong> ni datos
        sensibles.
      </p>

      <div className="macro-rec-controls">
        <button
          type="button"
          className={recording ? "btn-danger" : "btn-primary"}
          onClick={toggleRecording}
        >
          {recording ? "■ Detener grabación" : "● Grabar"}
        </button>
        {recording && (
          <span className="rec-indicator" role="status">
            <i className="rec-dot" />
            Grabando…
          </span>
        )}
      </div>

      {stoppedByEmergency && (
        <p className="macro-emerg-note">
          Grabación detenida por el atajo de emergencia.
        </p>
      )}

      {steps.length > 0 ? (
        <ol className="macro-edit-list">
          {steps.map((s, i) => (
            <li key={i} className="macro-edit-row">
              <span className="macro-step-keys">
                {s.codes.map(nameOf).join(" + ")}
              </span>
              <label className="macro-delay-field" title="Pausa antes de ejecutar este paso (ms)">
                <input
                  type="number"
                  min="0"
                  max="10000"
                  value={s.delay}
                  onChange={(e) => updateDelay(i, e.target.value)}
                />
                <span>ms</span>
              </label>
              <div className="macro-step-btns">
                <button
                  type="button"
                  title="Subir paso"
                  disabled={i === 0}
                  onClick={() => moveStep(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  title="Bajar paso"
                  disabled={i === steps.length - 1}
                  onClick={() => moveStep(i, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  title="Eliminar paso"
                  onClick={() => removeStep(i)}
                >
                  ×
                </button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="device-status">
          Pulsa <strong>Grabar</strong> y presiona las teclas en el orden deseado, o
          añádelas desde el selector superior.
        </p>
      )}

      <div className="btn-row">
        <button
          type="button"
          className="btn-primary"
          disabled={!steps.length || recording}
          onClick={() => onSave(steps)}
        >
          Guardar macro
        </button>
        <button
          type="button"
          disabled={!steps.length && !recording}
          onClick={() => {
            setRecording(false);
            setSteps([]);
          }}
        >
          Vaciar pasos
        </button>
      </div>
    </div>
  );
}
