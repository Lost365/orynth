import { useEffect, useState } from "react";

const CROSSHAIR_DEFAULTS = {
  enabled: false,
  shape: "cross", // "cross" | "dot" | "circle"
  size: 16,
  thickness: 2,
  color: "#7a3aea",
  opacity: 0.9,
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

export default function ScreenPanel({ stopSignal }) {
  const [wasdEnabled, setWasdEnabled] = useState(false);
  const [pressed, setPressed] = useState({});
  const [crosshair, setCrosshair] = useState(() =>
    loadJson("orynth.crosshair", CROSSHAIR_DEFAULTS)
  );
  const [timerSec, setTimerSec] = useState(60);
  const [remainingSec, setRemainingSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [notes, setNotes] = useState(() => {
    try {
      return localStorage.getItem("orynth.quickNotes") || "";
    } catch {
      return "";
    }
  });
  const [cursorHighlight, setCursorHighlight] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 0, y: 0 });

  // El atajo de emergencia apaga overlays y temporizador al instante
  useEffect(() => {
    if (stopSignal > 0) {
      setWasdEnabled(false);
      setCursorHighlight(false);
      setTimerRunning(false);
      setCrosshair((c) => ({ ...c, enabled: false }));
    }
  }, [stopSignal]);

  useEffect(() => {
    try {
      localStorage.setItem("orynth.crosshair", JSON.stringify(crosshair));
    } catch {
      // ignore
    }
  }, [crosshair]);

  useEffect(() => {
    try {
      localStorage.setItem("orynth.quickNotes", notes);
    } catch {
      // ignore
    }
  }, [notes]);

  // Visor de WASD y clics (solo escucha si el usuario lo activa)
  useEffect(() => {
    if (!wasdEnabled) {
      setPressed({});
      return;
    }
    const down = (e) => {
      if (["KeyW", "KeyA", "KeyS", "KeyD", "Space"].includes(e.code)) {
        setPressed((p) => ({ ...p, [e.code]: true }));
      }
    };
    const up = (e) => {
      if (["KeyW", "KeyA", "KeyS", "KeyD", "Space"].includes(e.code)) {
        setPressed((p) => ({ ...p, [e.code]: false }));
      }
    };
    const mdown = (e) => setPressed((p) => ({ ...p, [`M${e.button}`]: true }));
    const mup = (e) => setPressed((p) => ({ ...p, [`M${e.button}`]: false }));
    const blur = () => setPressed({});

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("mousedown", mdown);
    window.addEventListener("mouseup", mup);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("mousedown", mdown);
      window.removeEventListener("mouseup", mup);
      window.removeEventListener("blur", blur);
    };
  }, [wasdEnabled]);

  // Temporizador local
  useEffect(() => {
    if (!timerRunning) return;
    if (remainingSec <= 0) {
      setTimerRunning(false);
      return;
    }
    const id = setInterval(() => {
      setRemainingSec((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, remainingSec]);

  // Resaltado sutil del cursor dentro de la ventana
  useEffect(() => {
    if (!cursorHighlight) return;
    const onMove = (e) => setCursorPos({ x: e.clientX, y: e.clientY });
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [cursorHighlight]);

  const fmtTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  return (
    <section className="panel-page">
      <header className="stage-header-inline">
        <div>
          <span className="stage-eyebrow">Visor WASD · Mira · Temporizador · Notas</span>
          <h1 className="stage-title">En pantalla</h1>
        </div>
      </header>

      <p className="panel-lead">
        Todo viene <strong>apagado por defecto</strong> y no consume recursos cuando no se
        usa. El atajo de emergencia (<code>Ctrl + Alt + Esc</code>) apaga cualquier vista
        activa al instante.
      </p>

      <p className="anticheat-note">
        <strong>Aviso anticheat:</strong> Orynth no inyecta código en juegos ni lee su
        memoria. Aun así, en juegos con anticheat estricto evita usar miras o overlays
        superpuestos si sus reglas lo prohíben.
      </p>

      {cursorHighlight && (
        <div
          style={{
            position: "fixed",
            left: cursorPos.x - 18,
            top: cursorPos.y - 18,
            width: 36,
            height: 36,
            borderRadius: "50%",
            border: "2px solid #9c66ff",
            background: "rgba(122, 58, 234, 0.14)",
            pointerEvents: "none",
            zIndex: 9999,
          }}
        />
      )}

      <div className="settings-grid">
        {/* Visor WASD y clics */}
        <div className="settings-card">
          <h2 className="section-title">Visor de WASD y clics</h2>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={wasdEnabled}
              onChange={(e) => setWasdEnabled(e.target.checked)}
            />
            <span>Activar visor local para stream</span>
          </label>
          <div className="diag-chips" style={{ justifyContent: "center", marginTop: 8 }}>
            <span className={`diag-chip${pressed.KeyW ? " active" : ""}`}>W</span>
          </div>
          <div className="diag-chips" style={{ justifyContent: "center" }}>
            <span className={`diag-chip${pressed.KeyA ? " active" : ""}`}>A</span>
            <span className={`diag-chip${pressed.KeyS ? " active" : ""}`}>S</span>
            <span className={`diag-chip${pressed.KeyD ? " active" : ""}`}>D</span>
            <span className={`diag-chip${pressed.Space ? " active" : ""}`}>Espacio</span>
          </div>
          <div className="diag-chips" style={{ justifyContent: "center" }}>
            <span className={`diag-chip${pressed.M0 ? " active" : ""}`}>Clic izq.</span>
            <span className={`diag-chip${pressed.M2 ? " active" : ""}`}>Clic der.</span>
          </div>
        </div>

        {/* Mira personalizable */}
        <div className="settings-card">
          <h2 className="section-title">Mira personalizable</h2>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={crosshair.enabled}
              onChange={(e) => setCrosshair({ ...crosshair, enabled: e.target.checked })}
            />
            <span>Mostrar vista previa de mira</span>
          </label>
          <div className="btn-row" style={{ flexWrap: "wrap" }}>
            <select
              value={crosshair.shape}
              onChange={(e) => setCrosshair({ ...crosshair, shape: e.target.value })}
            >
              <option value="cross">Cruz</option>
              <option value="dot">Punto</option>
              <option value="circle">Círculo</option>
            </select>
            <input
              type="color"
              value={crosshair.color}
              onChange={(e) => setCrosshair({ ...crosshair, color: e.target.value })}
              style={{ width: 42, padding: 2, height: 30 }}
            />
          </div>
          <label className="field-stack">
            <span className="field-label">Tamaño: {crosshair.size} px</span>
            <input
              type="range"
              min="6"
              max="36"
              value={crosshair.size}
              onChange={(e) => setCrosshair({ ...crosshair, size: Number(e.target.value) })}
            />
          </label>
          <div
            style={{
              height: 68,
              borderRadius: 8,
              background: "rgba(10,10,14,0.8)",
              border: "1px solid rgba(255,255,255,0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            {crosshair.enabled && crosshair.shape === "dot" && (
              <span
                style={{
                  width: crosshair.thickness + 3,
                  height: crosshair.thickness + 3,
                  borderRadius: "50%",
                  background: crosshair.color,
                  opacity: crosshair.opacity,
                }}
              />
            )}
            {crosshair.enabled && crosshair.shape === "circle" && (
              <span
                style={{
                  width: crosshair.size,
                  height: crosshair.size,
                  borderRadius: "50%",
                  border: `${crosshair.thickness}px solid ${crosshair.color}`,
                  opacity: crosshair.opacity,
                }}
              />
            )}
            {crosshair.enabled && crosshair.shape === "cross" && (
              <div style={{ position: "relative", width: crosshair.size, height: crosshair.size, opacity: crosshair.opacity }}>
                <span
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: "50%",
                    height: crosshair.thickness,
                    transform: "translateY(-50%)",
                    background: crosshair.color,
                  }}
                />
                <span
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: "50%",
                    width: crosshair.thickness,
                    transform: "translateX(-50%)",
                    background: crosshair.color,
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Temporizador y resaltado */}
        <div className="settings-card">
          <h2 className="section-title">Temporizador y cursor</h2>
          <label className="field-stack">
            <span className="field-label">Duración (segundos)</span>
            <input
              type="number"
              min="5"
              max="3600"
              value={timerSec}
              onChange={(e) => setTimerSec(Math.max(5, Number(e.target.value) || 60))}
            />
          </label>
          <div className="btn-row">
            <strong style={{ fontSize: 18, minWidth: 64 }}>
              {fmtTime(timerRunning || remainingSec > 0 ? remainingSec : timerSec)}
            </strong>
            <button
              type="button"
              className="btn-compact btn-primary"
              onClick={() => {
                if (timerRunning) {
                  setTimerRunning(false);
                } else {
                  if (remainingSec <= 0) setRemainingSec(timerSec);
                  setTimerRunning(true);
                }
              }}
            >
              {timerRunning ? "Pausar" : "Iniciar"}
            </button>
            <button
              type="button"
              className="btn-compact"
              onClick={() => {
                setTimerRunning(false);
                setRemainingSec(0);
              }}
            >
              Reiniciar
            </button>
          </div>

          <label className="toggle-row" style={{ marginTop: 8 }}>
            <input
              type="checkbox"
              checked={cursorHighlight}
              onChange={(e) => setCursorHighlight(e.target.checked)}
            />
            <span>Resaltar cursor (anillo local)</span>
          </label>
        </div>

        {/* Notas rápidas */}
        <div className="settings-card">
          <h2 className="section-title">Notas rápidas (solo en este PC)</h2>
          <textarea
            rows={5}
            placeholder="Apunta estrategias, atajos o recordatorios por juego…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            style={{
              width: "100%",
              resize: "vertical",
              borderRadius: 8,
              background: "rgba(14,14,20,0.75)",
              border: "1px solid rgba(255,255,255,0.12)",
              color: "#f4f3f8",
              padding: 10,
              fontFamily: "var(--font-sans)",
              fontSize: 12.5,
            }}
          />
        </div>
      </div>
    </section>
  );
}
