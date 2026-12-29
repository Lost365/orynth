import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import Splash from "./Splash.jsx";
import Scanner from "./Scanner.jsx";
import Keyboard3D from "./Keyboard3D.jsx";
import wordmark from "./assets/wordmark.png";
import { ROWS, KEYS, MODS, nameOf } from "./layout.js";

const APP_VERSION = "0.2.0";

const DEFAULT_PROFILE_NAMES = [
  "Escritorio",
  "Juego genérico (FPS)",
  "Edición",
  "Streaming",
  "Discord",
];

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

function normalizeExeInput(input) {
  const cleaned = input.trim().replace(/^"+|"+$/g, "");
  if (!cleaned) return "";
  const parts = cleaned.split(/[\\/]/);
  const base = (parts[parts.length - 1] || "").trim().toLowerCase();
  if (!base) return "";
  return base.endsWith(".exe") ? base : `${base}.exe`;
}

export default function App() {
  const [store, setStore] = useState(null);
  const [sel, setSel] = useState(null);
  const [mods, setMods] = useState([]);
  const [name, setName] = useState("");
  const [exeInput, setExeInput] = useState("");
  const [error, setError] = useState("");
  // Modal de confirmación / duplicación: { type: "delete" | "restore" | "duplicate", target: string }
  const [dialog, setDialog] = useState(null);
  const [dupName, setDupName] = useState("");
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

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e) => {
      if (e.key === "Escape") setDialog(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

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

  const profileNames = Object.keys(store.profiles);
  const map = store.profiles[store.active] ?? {};
  const mappedCount = Object.keys(map).length;
  const activeMeta = store.profile_meta?.[store.active] ?? { exes: [], preset_id: null };
  const activeExes = activeMeta.exes ?? [];
  const pausedExes = store.settings?.paused_game_exes ?? [];
  const isDefaultActive = Boolean(
    activeMeta.preset_id || DEFAULT_PROFILE_NAMES.includes(store.active)
  );
  const hasMissingDefaults = DEFAULT_PROFILE_NAMES.some((n) => !store.profiles[n]);
  const activeLayout = useScanned && layout ? layout : standardLayout;
  const layoutLabel = useScanned && layout ? "Teclado escaneado" : "Layout estándar";

  const runStoreCmd = (cmd, args) =>
    invoke(cmd, args)
      .then((next) => {
        setStore(next);
        setError("");
        return next;
      })
      .catch((e) => {
        setError(String(e));
        return null;
      });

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
    const nextMeta = {
      ...(store.profile_meta ?? {}),
      [n]: { exes: [], preset_id: null },
    };
    save({
      ...store,
      active: n,
      profiles: { ...store.profiles, [n]: {} },
      profile_meta: nextMeta,
    });
    setName("");
  };

  const openDuplicate = () => {
    let candidate = `${store.active} (copia)`;
    let i = 2;
    while (store.profiles[candidate]) {
      candidate = `${store.active} (copia ${i++})`;
    }
    setDupName(candidate);
    setDialog({ type: "duplicate", target: store.active });
  };

  const confirmDialog = async () => {
    if (!dialog) return;
    const { type, target } = dialog;
    if (type === "delete") {
      const ok = await runStoreCmd("delete_profile", { name: target });
      if (ok) setDialog(null);
    } else if (type === "restore") {
      const ok = await runStoreCmd("restore_default_profile", { name: target });
      if (ok) setDialog(null);
    } else if (type === "duplicate") {
      const trimmed = dupName.trim();
      if (!trimmed) return;
      const ok = await runStoreCmd("duplicate_profile", {
        source: target,
        newName: trimmed,
      });
      if (ok) setDialog(null);
    }
  };

  const addExe = () => {
    const norm = normalizeExeInput(exeInput);
    if (!norm) return;
    const next = activeExes.includes(norm) ? activeExes : [...activeExes, norm];
    runStoreCmd("set_profile_exes", { name: store.active, exes: next }).then((res) => {
      if (res) setExeInput("");
    });
  };

  const removeExe = (exe) => {
    const next = activeExes.filter((x) => x !== exe);
    runStoreCmd("set_profile_exes", { name: store.active, exes: next });
  };

  const togglePausedExe = (exe) => {
    const isPaused = pausedExes.includes(exe);
    runStoreCmd("set_game_paused", { exe, paused: !isPaused });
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

        {dialog && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => setDialog(null)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <h3 className="modal-title">
                {dialog.type === "delete"
                  ? "Eliminar perfil"
                  : dialog.type === "restore"
                  ? "Restaurar perfil por defecto"
                  : "Duplicar perfil"}
              </h3>
              {dialog.type === "delete" && (
                <p className="modal-text">
                  ¿Eliminar el perfil <strong>{dialog.target}</strong>? Esta acción quitará
                  sus remapeos y asociaciones de ejecutables.
                </p>
              )}
              {dialog.type === "restore" && (
                <p className="modal-text">
                  ¿Restaurar <strong>{dialog.target}</strong> a sus remapeos originales? Se
                  conservarán los <code>.exe</code> asociados.
                </p>
              )}
              {dialog.type === "duplicate" && (
                <label className="field-stack">
                  <span className="field-label">Nombre del nuevo perfil</span>
                  <input
                    autoFocus
                    value={dupName}
                    placeholder="Nombre del perfil"
                    onChange={(e) => setDupName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && confirmDialog()}
                  />
                </label>
              )}
              <div className="modal-actions">
                <button onClick={() => setDialog(null)}>Cancelar</button>
                <button
                  className={dialog.type === "delete" ? "btn-danger" : "btn-primary"}
                  disabled={dialog.type === "duplicate" && !dupName.trim()}
                  onClick={confirmDialog}
                >
                  {dialog.type === "delete"
                    ? "Eliminar"
                    : dialog.type === "restore"
                    ? "Restaurar"
                    : "Duplicar"}
                </button>
              </div>
            </div>
          </div>
        )}

        <nav className="sidebar-left">
          <div className="brand-header">
            <img className="brand-wordmark" src={wordmark} alt="Orynth Utility" />
          </div>

          <div className="panel-section">
            <h2 className="section-title">Perfiles</h2>
            <div className="profile-list">
              {profileNames.map((p) => {
                const count = Object.keys(store.profiles[p] ?? {}).length;
                const exeCount = (store.profile_meta?.[p]?.exes ?? []).length;
                const isDefault = Boolean(
                  store.profile_meta?.[p]?.preset_id || DEFAULT_PROFILE_NAMES.includes(p)
                );
                return (
                  <button
                    key={p}
                    className={`profile${p === store.active ? " on" : ""}`}
                    onClick={() => save({ ...store, active: p })}
                  >
                    <span className="profile-name">
                      {p}
                      {isDefault && <span className="profile-tag" title="Perfil por defecto">•</span>}
                    </span>
                    <span className="profile-badges">
                      {exeCount > 0 && (
                        <span className="profile-count" title="Ejecutables asociados">
                          {exeCount} exe
                        </span>
                      )}
                      {count > 0 && (
                        <span className="profile-count" title="Teclas remapeadas">
                          {count}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="profile-actions">
              <button className="btn-compact" onClick={openDuplicate} title="Duplicar perfil activo">
                Duplicar
              </button>
              <button
                className="btn-compact"
                disabled={!isDefaultActive}
                onClick={() => setDialog({ type: "restore", target: store.active })}
                title={
                  isDefaultActive
                    ? "Restaurar a su valor original"
                    : "Solo disponible para perfiles por defecto"
                }
              >
                Restaurar
              </button>
              <button
                className="btn-compact btn-compact-danger"
                disabled={profileNames.length <= 1}
                onClick={() => setDialog({ type: "delete", target: store.active })}
                title={
                  profileNames.length <= 1
                    ? "Siempre debe quedar al menos un perfil"
                    : "Eliminar perfil activo"
                }
              >
                Eliminar
              </button>
            </div>

            {hasMissingDefaults && (
              <button
                className="btn-compact"
                onClick={() => runStoreCmd("restore_missing_defaults", {})}
              >
                Recuperar predeterminados
              </button>
            )}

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

          <div className="panel-section">
            <h2 className="section-title">Ejecutables del perfil</h2>
            <div className="exe-add-row">
              <input
                value={exeInput}
                placeholder="p. ej. juego.exe"
                onChange={(e) => setExeInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addExe()}
              />
              <button className="btn-compact" onClick={addExe} disabled={!exeInput.trim()}>
                Añadir
              </button>
            </div>

            {activeExes.length === 0 ? (
              <p className="device-status">
                Sin <code>.exe</code> asociados a este perfil.
              </p>
            ) : (
              <ul className="exe-list">
                {activeExes.map((exe) => {
                  const paused = pausedExes.includes(exe);
                  return (
                    <li key={exe} className="exe-item">
                      <span className="exe-name" title={exe}>
                        {exe}
                      </span>
                      <div className="exe-controls">
                        <label
                          className={`pause-pill${paused ? " on" : ""}`}
                          title="Pausar Orynth al abrir este juego (desinstala el hook por anticheat)"
                        >
                          <input
                            type="checkbox"
                            checked={paused}
                            onChange={() => togglePausedExe(exe)}
                          />
                          <span>Pausar</span>
                        </label>
                        <button
                          className="exe-remove"
                          aria-label={`Quitar ${exe}`}
                          onClick={() => removeExe(exe)}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="anticheat-note">
              <strong>Pausar</strong> se guarda por juego (<code>.exe</code>), no por perfil,
              para evitar conflictos con sistemas anticheat. El cambio automático y la
              desinstalación del hook se activan en la Fase 3.
            </p>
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
            <span className="app-version">Orynth v{APP_VERSION}</span>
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
