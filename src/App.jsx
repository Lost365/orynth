import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import Splash from "./Splash.jsx";
import Scanner from "./Scanner.jsx";
import Keyboard3D from "./Keyboard3D.jsx";
import wordmark from "./assets/wordmark.png";
import { ROWS, KEYS, MODS, nameOf } from "./layout.js";

const describe = (a) =>
  !a
    ? ""
    : a.type === "disabled"
    ? "Desactivada"
    : a.type === "key"
    ? nameOf(a.code)
    : a.type === "macro"
    ? `Macro de ${a.steps.length} pasos`
    : a.codes.map(nameOf).join(" + ");

function buildPresetLayout() {
  const boxes = [];
  let y = 0;
  let maxW = 0;
  ROWS.forEach((row, rIdx) => {
    let x = 0;
    row.forEach((key) => {
      boxes.push({ x, y, w: key.w, h: 1, id: key.id });
      x += key.w;
    });
    if (x > maxW) maxW = x;
    y += rIdx === 0 ? 1.38 : 1;
  });
  return { W: maxW, H: y, boxes };
}

export default function App() {
  const [store, setStore] = useState(null);
  const [sel, setSel] = useState(null);
  const [mods, setMods] = useState([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  // "boot" -> "playing" -> "fading" -> "done", o "waiting" (con --hidden hasta window-shown)
  const [splashPhase, setSplashPhase] = useState("boot");
  const splashTriggeredRef = useRef(false);
  const [boards, setBoards] = useState([]);
  const [macro, setMacro] = useState(false);
  const [steps, setSteps] = useState([]);
  const [delay, setDelay] = useState(50);
  const [scanning, setScanning] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [layout, setLayout] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("orynth.layout"));
    } catch {
      return null;
    }
  });
  const [useScanned, setUseScanned] = useState(Boolean(layout));

  const standardLayout = useMemo(() => buildPresetLayout(), []);

  useEffect(() => {
    invoke("get_store")
      .then(setStore)
      .catch((e) => setError(String(e)));
  }, []);

  const scan = () =>
    invoke("list_keyboards")
      .then(setBoards)
      .catch((e) => setError(String(e)));

  useEffect(() => {
    scan();
    let alive = true;

    const offStore = listen("store", (e) => setStore(e.payload));
    const offShown = listen("window-shown", () => {
      if (!alive || splashTriggeredRef.current) return;
      splashTriggeredRef.current = true;
      setSplashPhase("playing");
    });

    invoke("started_hidden")
      .catch(() => false)
      .then((hidden) => {
        if (!alive) return;
        if (hidden) {
          if (!splashTriggeredRef.current) setSplashPhase("waiting");
        } else if (!splashTriggeredRef.current) {
          splashTriggeredRef.current = true;
          setSplashPhase("playing");
        }
      });

    return () => {
      alive = false;
      offStore.then((f) => f());
      offShown.then((f) => f());
    };
  }, []);

  const useScan = ({ url, ...next }) => {
    // La foto no se guarda
    try {
      localStorage.setItem("orynth.layout", JSON.stringify(next));
    } catch (e) {
      setError(String(e));
    }
    setLayout(next);
    setUseScanned(true);
    setWebglFailed(false);
    setScanning(false);
  };

  if (splashPhase === "boot" || splashPhase === "waiting") {
    return <div className="splash" aria-hidden="true" />;
  }

  const splashOverlay =
    splashPhase === "playing" || splashPhase === "fading" ? (
      <Splash
        onReveal={() => setSplashPhase("fading")}
        onDone={() => setSplashPhase("done")}
      />
    ) : null;

  // Durante "playing" solo se muestra el splash para que Three.js no congele ni consuma frames del GIF.
  // Se mantiene el Fragment para que <Splash> no se desmonte al pasar a "fading".
  if (splashPhase === "playing") {
    return (
      <>
        {splashOverlay}
        {null}
      </>
    );
  }

  if (!store) {
    return (
      <>
        {splashOverlay}
        <div className="loading-screen">
          <p className="loading">{error || "Cargando Orynth…"}</p>
        </div>
      </>
    );
  }

  const map = store.profiles[store.active] ?? {};
  const mappedCount = Object.keys(map).length;
  const activeLayout = useScanned && layout ? layout : standardLayout;
  const layoutLabel = useScanned && layout ? "Teclado escaneado" : "Layout estándar";

  const save = (next) =>
    invoke("save_store", { store: next })
      .then(() => {
        setStore(next);
        setError("");
      })
      .catch((e) => setError(String(e)));

  const assign = (action) => {
    const m = { ...map };
    if (action) m[sel] = action;
    else delete m[sel];
    save({ ...store, profiles: { ...store.profiles, [store.active]: m } });
  };

  const pickTarget = (value) => {
    if (!value) return;
    const code = Number(value);
    if (macro) {
      setSteps([
        ...steps,
        {
          codes: [...mods.filter((m) => m !== code), code],
          delay: Math.max(0, Number(delay) || 0),
        },
      ]);
      return;
    }
    assign(
      mods.length
        ? { type: "combo", codes: [...mods.filter((m) => m !== code), code] }
        : { type: "key", code }
    );
  };

  const addProfile = () => {
    const n = name.trim();
    if (!n || store.profiles[n]) return;
    save({ active: n, profiles: { ...store.profiles, [n]: {} } });
    setName("");
  };

  const selectKey = (id) => {
    setSel(id);
    setMods([]);
    setSteps([]);
  };

  return (
    <>
      {splashOverlay}
      <main className="app-shell">
        {scanning && <Scanner onDone={useScan} onClose={() => setScanning(false)} />}

        <nav className="sidebar-left">
          <div className="brand-header">
            <img className="brand-wordmark" src={wordmark} alt="Orynth Utility" />
          </div>

          <div className="panel-section">
            <h2 className="section-title">Perfiles</h2>
            <div className="profile-list">
              {Object.keys(store.profiles).map((p) => {
                const count = Object.keys(store.profiles[p] ?? {}).length;
                return (
                  <button
                    key={p}
                    className={`profile${p === store.active ? " on" : ""}`}
                    onClick={() => save({ ...store, active: p })}
                  >
                    <span className="profile-name">{p}</span>
                    {count > 0 && <span className="profile-count">{count}</span>}
                  </button>
                );
              })}
            </div>
            <div className="create-profile">
              <input
                value={name}
                placeholder="Nuevo perfil"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addProfile()}
              />
              <button className="btn-primary" onClick={addProfile}>
                Crear perfil
              </button>
            </div>
          </div>

          <div className="panel-section panel-grow">
            <h2 className="section-title">Dispositivos</h2>
            <p className="device-status">
              {boards.length
                ? `Teclados USB: ${boards.join(", ")}`
                : "No se detectó ningún teclado USB"}
            </p>
            <button onClick={scan}>Buscar teclados</button>
            <button onClick={() => setScanning(true)}>Escanear mi teclado</button>
            {layout && (
              <button onClick={() => setUseScanned(!useScanned)}>
                {useScanned ? "Ver layout estándar" : "Ver mi teclado"}
              </button>
            )}
          </div>
        </nav>

        <section className="stage">
          <header className="stage-header">
            <div className="stage-heading">
              <span className="stage-eyebrow">{layoutLabel}</span>
              <h1 className="stage-title">{store.active}</h1>
            </div>
            <div className="stage-badge">
              <span className="dot" />
              {mappedCount === 0
                ? "Sin remapeos"
                : mappedCount === 1
                ? "1 tecla remapeada"
                : `${mappedCount} teclas remapeadas`}
            </div>
          </header>

          <div className="viewport">
            {!webglFailed ? (
              <Keyboard3D
                layout={activeLayout}
                sel={sel}
                mapped={map}
                onSelect={selectKey}
                onFallback={() => setWebglFailed(true)}
              />
            ) : (
              <div className="board">
                {ROWS.map((row, i) => (
                  <div className="row" key={i}>
                    {row.map((key) => (
                      <button
                        key={key.id}
                        style={{ "--w": key.w }}
                        title={describe(map[key.id])}
                        className={`key${sel === key.id ? " sel" : ""}${
                          map[key.id] ? " mapped" : ""
                        }`}
                        onClick={() => selectKey(key.id)}
                      >
                        {key.label}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          <footer className="stage-footer">
            <div className="legend">
              <span className="legend-item">
                <i className="swatch sel" />
                Seleccionada
              </span>
              <span className="legend-item">
                <i className="swatch mapped" />
                Remapeada
              </span>
            </div>
            <span className="stage-hint">Clic en una tecla para asignar</span>
          </footer>
        </section>

        <aside className="sidebar-right">
          <h2 className="section-title">Propiedades</h2>

          {sel === null ? (
            <div className="empty-state">
              <p>Elige una tecla para remapearla.</p>
            </div>
          ) : (
            <div className="props-body">
              <div className="selected-key-card">
                <span className="field-label">Tecla física</span>
                <h3 className="key-heading">{nameOf(sel)}</h3>
                <p className={`key-action-state${map[sel] ? " active" : ""}`}>
                  {map[sel] ? `Ahora hace: ${describe(map[sel])}` : "Sin cambios"}
                </p>
              </div>

              <div className="prop-group">
                <span className="field-label">Modificadores</span>
                <div className="mods">
                  {MODS.map(([label, code]) => {
                    const checked = mods.includes(code);
                    return (
                      <label key={code} className={`mod-chip${checked ? " on" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setMods(
                              e.target.checked
                                ? [...mods, code]
                                : mods.filter((m) => m !== code)
                            )
                          }
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="prop-group">
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={macro}
                    onChange={(e) => setMacro(e.target.checked)}
                  />
                  <span>Crear macro</span>
                </label>

                {macro && (
                  <div className="macro-panel">
                    <label className="field-stack">
                      <span className="field-label">Pausa antes del paso (ms)</span>
                      <input
                        type="number"
                        min="0"
                        max="10000"
                        value={delay}
                        onChange={(e) => setDelay(e.target.value)}
                      />
                    </label>
                    {steps.length > 0 && (
                      <ol className="macro-steps">
                        {steps.map((s, i) => (
                          <li key={i}>
                            {s.codes.map(nameOf).join(" + ")} <span>({s.delay} ms)</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <div className="btn-row">
                      <button
                        className="btn-primary"
                        disabled={!steps.length}
                        onClick={() => assign({ type: "macro", steps })}
                      >
                        Guardar macro
                      </button>
                      <button onClick={() => setSteps([])}>Vaciar pasos</button>
                    </div>
                  </div>
                )}
              </div>

              <div className="prop-group">
                <span className="field-label">Asignar acción</span>
                <select value="" onChange={(e) => pickTarget(e.target.value)}>
                  <option value="">Asignar tecla…</option>
                  {KEYS.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="prop-actions">
                <button onClick={() => assign({ type: "disabled" })}>
                  Desactivar tecla
                </button>
                <button onClick={() => assign(null)}>Restaurar tecla</button>
              </div>
            </div>
          )}

          {error && (
            <p className="error-banner" role="alert">
              {error}
            </p>
          )}
        </aside>
      </main>
    </>
  );
}
