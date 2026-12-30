import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const CODE_LABELS = {
  Escape: "Esc",
  MetaLeft: "Win izq.",
  MetaRight: "Win der.",
  PrintScreen: "Impr Pant",
  ScrollLock: "Bloq Despl",
  Pause: "Pausa",
  AltRight: "AltGr",
  AltLeft: "Alt",
  ControlLeft: "Ctrl",
  ControlRight: "Ctrl der.",
  ShiftLeft: "Shift",
  ShiftRight: "Shift der.",
  Space: "Espacio",
  Enter: "Enter",
  Backspace: "Retroceso",
  CapsLock: "Bloq Mayús",
  NumLock: "Bloq Num",
  Tab: "Tab",
  ContextMenu: "Menú",
};

function labelForEvent(e) {
  if (CODE_LABELS[e.code]) return CODE_LABELS[e.code];
  if (e.code?.startsWith("Key")) return e.code.slice(3);
  if (e.code?.startsWith("Digit")) return e.code.slice(5);
  return e.code || e.key || "?";
}

function mouseBtnName(button) {
  if (button === 0) return "Clic izquierdo";
  if (button === 1) return "Clic central";
  if (button === 2) return "Clic derecho";
  if (button === 3) return "Lateral atrás (X1)";
  if (button === 4) return "Lateral adelante (X2)";
  return `Botón ${button}`;
}

export default function Diagnostics({
  lockNoticesEnabled,
  onToggleLockNotices,
  onLockChange,
}) {
  const [pressedMap, setPressedMap] = useState({}); // code -> { label, since }
  const [bestCombo, setBestCombo] = useState([]);
  const [stuckMs, setStuckMs] = useState(2000);
  const [stuckKeys, setStuckKeys] = useState([]);
  const [bounceMs, setBounceMs] = useState(65);
  const [bounces, setBounces] = useState([]);
  const [intervals, setIntervals] = useState([]); // últimos 40 intervalos orientativos
  const [lastMouse, setLastMouse] = useState("");
  const lastDownTsRef = useRef(0);
  const lastClickRef = useRef({}); // button -> timestamp

  // Suspende remapeo y suelta todo al entrar; restaura al salir o perder foco
  // (nunca reactiva si estaba pausado por emergencia o por el usuario).
  useEffect(() => {
    invoke("set_diagnostic_mode", { active: true }).catch(() => {});

    const onBlur = () => {
      setPressedMap({});
      setStuckKeys([]);
      invoke("set_diagnostic_mode", { active: false }).catch(() => {});
    };
    const onFocus = () => {
      invoke("set_diagnostic_mode", { active: true }).catch(() => {});
    };

    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      invoke("set_diagnostic_mode", { active: false }).catch(() => {});
    };
  }, []);

  // Detector de teclas pegadas (solo mientras Diagnóstico está abierto)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const stuck = Object.entries(pressedMap)
        .filter(([, info]) => now - info.since >= stuckMs)
        .map(([, info]) => `${info.label} (${Math.round((now - info.since) / 100) / 10} s)`);
      setStuckKeys(stuck);
    }, 250);
    return () => clearInterval(timer);
  }, [pressedMap, stuckMs]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const label = labelForEvent(e);
      if (e.getModifierState) {
        onLockChange?.({
          caps: e.getModifierState("CapsLock"),
          num: e.getModifierState("NumLock"),
        });
      }
      if (e.code === "AltRight" || e.code === "PrintScreen" || e.code === "MetaLeft" || e.code === "MetaRight") {
        e.preventDefault();
      }
      if (e.repeat) return;

      const nowPerf = performance.now();
      if (lastDownTsRef.current > 0) {
        const dt = Math.round((nowPerf - lastDownTsRef.current) * 10) / 10;
        if (dt > 0 && dt < 2000) {
          setIntervals((prev) => [...prev.slice(-39), dt]);
        }
      }
      lastDownTsRef.current = nowPerf;

      setPressedMap((prev) => {
        const next = {
          ...prev,
          [e.code]: { label, since: Date.now() },
        };
        const labels = Object.values(next).map((x) => x.label);
        setBestCombo((cur) => (labels.length > cur.length ? labels : cur));
        return next;
      });
    };

    const onKeyUp = (e) => {
      if (e.getModifierState) {
        onLockChange?.({
          caps: e.getModifierState("CapsLock"),
          num: e.getModifierState("NumLock"),
        });
      }
      setPressedMap((prev) => {
        if (!prev[e.code]) return prev;
        const copy = { ...prev };
        delete copy[e.code];
        return copy;
      });
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [onLockChange]);

  const handleTestMouseDown = (e) => {
    e.preventDefault();
    const btn = e.button;
    const name = mouseBtnName(btn);
    setLastMouse(name);

    const now = performance.now();
    const prev = lastClickRef.current[btn] || 0;
    lastClickRef.current[btn] = now;
    if (prev > 0) {
      const dt = Math.round(now - prev);
      if (dt > 0 && dt <= bounceMs) {
        setBounces((list) => [
          { id: Date.now() + Math.random(), btn: name, dt },
          ...list.slice(0, 7),
        ]);
      }
    }
  };

  const activeLabels = Object.values(pressedMap).map((x) => x.label);
  const avgMs = intervals.length
    ? Math.round((intervals.reduce((a, b) => a + b, 0) / intervals.length) * 10) / 10
    : 0;
  const minMs = intervals.length ? Math.min(...intervals) : 0;
  const maxMs = intervals.length ? Math.max(...intervals) : 0;

  return (
    <section className="panel-page">
      <header className="stage-header-inline">
        <div>
          <span className="stage-eyebrow">Pruebas locales en memoria · Sin remapeos activos</span>
          <h1 className="stage-title">Diagnóstico</h1>
        </div>
        <div className="header-btn-group">
          <label className="toggle-pill">
            <input
              type="checkbox"
              checked={lockNoticesEnabled}
              onChange={(e) => onToggleLockNotices(e.target.checked)}
            />
            <span>Avisos Bloq Mayús / Bloq Num</span>
          </label>
          <button
            className="btn-compact"
            onClick={() => {
              setBestCombo([]);
              setBounces([]);
              setIntervals([]);
              setStuckKeys([]);
              lastDownTsRef.current = 0;
            }}
          >
            Limpiar
          </button>
        </div>
      </header>

      <p className="panel-lead">
        Mientras esta pantalla está abierta y enfocada, Orynth suspende temporalmente los
        remapeos y suelta cualquier tecla sintética para probar el hardware físico.{" "}
        <strong>Ninguna pulsación se guarda en disco ni se envía fuera del PC.</strong>
      </p>

      <div className="settings-grid">
        {/* Teclas y Ghosting */}
        <div className="settings-card">
          <h2 className="section-title">Probador de teclas y ghosting</h2>
          <p className="device-status">
            Teclas pulsadas ahora ({activeLabels.length}):
          </p>
          <div className="diag-chips">
            {activeLabels.length === 0 ? (
              <span className="diag-empty">Pulsa una o varias teclas a la vez…</span>
            ) : (
              activeLabels.map((lbl, i) => (
                <span key={`${lbl}-${i}`} className="diag-chip active">
                  {lbl}
                </span>
              ))
            )}
          </div>
          <p className="device-status" style={{ marginTop: 10 }}>
            Mayor grupo detectado junto en esta sesión ({bestCombo.length}):{" "}
            <strong>{bestCombo.length ? bestCombo.join(" + ") : "—"}</strong>
          </p>
          <p className="anticheat-note">
            No afirma un límite del hardware. Teclas como <code>Win</code>,{" "}
            <code>Impr Pant</code> y <code>AltGr</code> pueden ser interceptadas por
            Windows antes de llegar a la ventana; si no aparecen, compruébalas en{" "}
            <em>Escanear mi teclado</em>.
          </p>
        </div>

        {/* Teclas pegadas */}
        <div className="settings-card">
          <h2 className="section-title">Detector de teclas pegadas</h2>
          <label className="field-stack">
            <span className="field-label">Umbral de alerta: {stuckMs} ms</span>
            <input
              type="range"
              min="500"
              max="5000"
              step="250"
              value={stuckMs}
              onChange={(e) => setStuckMs(Number(e.target.value))}
            />
          </label>
          {stuckKeys.length > 0 ? (
            <div className="diag-chips">
              {stuckKeys.map((s) => (
                <span key={s} className="diag-chip warn">
                  {s}
                </span>
              ))}
            </div>
          ) : (
            <p className="device-status">No se detectan teclas pegadas.</p>
          )}
        </div>

        {/* Doble clic / posible rebote */}
        <div className="settings-card">
          <h2 className="section-title">Posible rebote (doble clic)</h2>
          <label className="field-stack">
            <span className="field-label">Umbral de detección: {bounceMs} ms</span>
            <input
              type="range"
              min="20"
              max="180"
              step="5"
              value={bounceMs}
              onChange={(e) => setBounceMs(Number(e.target.value))}
            />
          </label>
          <div
            className="diag-click-pad"
            onMouseDown={handleTestMouseDown}
            onContextMenu={(e) => e.preventDefault()}
            role="button"
            tabIndex={0}
          >
            Haz clic aquí con cualquier botón del mouse
            {lastMouse && <span>Último: {lastMouse}</span>}
          </div>
          {bounces.length > 0 ? (
            <ul className="diag-list">
              {bounces.map((b) => (
                <li key={b.id}>
                  Posible rebote en <strong>{b.btn}</strong> ({b.dt} ms)
                </li>
              ))}
            </ul>
          ) : (
            <p className="device-status">
              Sin posibles rebotes detectados. Un aviso indica un clic muy rápido, no un
              fallo confirmado del switch.
            </p>
          )}
        </div>

        {/* Intervalos orientativos */}
        <div className="settings-card">
          <h2 className="section-title">Intervalos de entrada (orientativo)</h2>
          <div className="diag-stats">
            <div>
              <span>Mín</span>
              <strong>{intervals.length ? `${minMs} ms` : "—"}</strong>
            </div>
            <div>
              <span>Promedio</span>
              <strong>{intervals.length ? `${avgMs} ms` : "—"}</strong>
            </div>
            <div>
              <span>Máx</span>
              <strong>{intervals.length ? `${maxMs} ms` : "—"}</strong>
            </div>
          </div>
          <p className="device-status">
            Muestras recientes: {intervals.length} / 40. Mide solo el tiempo entre eventos
            recibidos por la app; <strong>no</strong> mide la latencia real del hardware.
          </p>
        </div>
      </div>
    </section>
  );
}
