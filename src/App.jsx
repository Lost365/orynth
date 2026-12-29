import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import Splash from "./Splash.jsx";
import Scanner from "./Scanner.jsx";
import Keyboard3D from "./Keyboard3D.jsx";
import wordmark from "./assets/wordmark.png";
import appIcon from "./assets/app-icon.png";
import { ROWS, KEYS, CODES, MODS, nameOf } from "./layout.js";
import {
  ACTION_CATEGORIES,
  APP_SHORTCUT_GUIDES,
  PRESET_ICON_FALLBACK_ORDER,
  describeAction,
  formatHotkey,
} from "./actions.js";

const APP_VERSION = "0.3.1";

const DEFAULT_PROFILE_NAMES = [
  "Escritorio",
  "Juego genérico",
  "Photoshop",
  "OBS",
  "Streamlabs",
  "Discord",
  "Overwolf",
  "Multimedia",
  "Navegador",
];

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

function loadCustomCatalog() {
  try {
    return JSON.parse(localStorage.getItem("orynth.catalogOverrides") || "{}");
  } catch {
    return {};
  }
}

function formatKeyEventToCombo(e) {
  const mods = [];
  if (e.ctrlKey) mods.push(0x1d);
  if (e.altKey) mods.push(0x38);
  if (e.shiftKey) mods.push(0x2a);
  if (e.metaKey) mods.push(0x15b);
  const idx = CODES.indexOf(e.code);
  if (idx < 0) return null;
  const code = KEYS[idx].id;
  if ([0x1d, 0x11d, 0x2a, 0x36, 0x38, 0x138, 0x15b].includes(code)) return null;
  return [...mods, code];
}

export default function App() {
  const [store, setStore] = useState(null);
  const [sel, setSel] = useState(null);
  const [mods, setMods] = useState([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("teclado"); // "teclado" | "juegos" | "ajustes"
  const [dialog, setDialog] = useState(null); // delete | restore | duplicate
  const [dupName, setDupName] = useState("");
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

  // v0.3.0 estado: iconos reales, juegos, hook, rueda, toast, catálogo editable, fullscreen prompt
  const [presetIcons, setPresetIcons] = useState({});
  const [games, setGames] = useState([]);
  const [gamesLoading, setGamesLoading] = useState(false);
  const [openWindows, setOpenWindows] = useState(null);
  const [hookStatus, setHookStatus] = useState({
    installed: true,
    enabled: true,
    paused_for_game: null,
  });
  const [radialStatus, setRadialStatus] = useState({
    registered: true,
    hotkey: [0x1d, 0x38, 0x39],
    warning: null,
  });
  const [capturingHotkey, setCapturingHotkey] = useState(false);
  const [unknownPrompt, setUnknownPrompt] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [activeCat, setActiveCat] = useState("multimedia");
  const [catalogOverrides, setCatalogOverrides] = useState(loadCustomCatalog);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editComboDraft, setEditComboDraft] = useState(null);

  const standardLayout = useMemo(() => buildPresetLayout(), []);

  const showToast = (title, subtitle = "") => {
    clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), title, subtitle });
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  };

  useEffect(() => {
    invoke("get_store")
      .then(setStore)
      .catch((e) => setError(String(e)));
    invoke("get_preset_icons")
      .then(setPresetIcons)
      .catch(() => {});
    invoke("detect_games")
      .then(setGames)
      .catch(() => {});
    invoke("get_hook_status")
      .then(setHookStatus)
      .catch(() => {});
    invoke("get_radial_status")
      .then(setRadialStatus)
      .catch(() => {});
  }, []);

  const scan = () =>
    invoke("list_keyboards")
      .then(setBoards)
      .catch((e) => setError(String(e)));

  useEffect(() => {
    scan();
    let alive = true;

    const offStore = listen("store", (e) => setStore(e.payload));
    const offGames = listen("games-updated", (e) => setGames(e.payload));
    const offHook = listen("hook-status", (e) => setHookStatus(e.payload));
    const offRadial = listen("radial-status", (e) => setRadialStatus(e.payload));
    const offUnknown = listen("unknown-fullscreen", (e) => setUnknownPrompt(e.payload));
    const offSwitched = listen("profile-switched", (e) => {
      const { profile, reason } = e.payload || {};
      if (!profile) return;
      const label =
        reason === "rueda"
          ? "Desde la rueda"
          : reason === "bandeja"
          ? "Desde la bandeja"
          : reason === "return"
          ? "Regreso automático"
          : reason?.startsWith("auto:")
          ? `Juego: ${reason.slice(5)}`
          : "Perfil activado";
      showToast(profile, label);
    });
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
      clearTimeout(toastTimerRef.current);
      offStore.then((f) => f());
      offGames.then((f) => f());
      offHook.then((f) => f());
      offRadial.then((f) => f());
      offUnknown.then((f) => f());
      offSwitched.then((f) => f());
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

  // Captura de atajo global para la rueda de perfiles
  useEffect(() => {
    if (!capturingHotkey) return;
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setCapturingHotkey(false);
        return;
      }
      const combo = formatKeyEventToCombo(e);
      if (!combo) return;
      setCapturingHotkey(false);
      invoke("set_radial_hotkey", { codes: combo })
        .then((next) => {
          setStore(next);
          showToast(formatHotkey(combo), "Atajo de la rueda actualizado");
        })
        .catch((err) => setError(String(err)));
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturingHotkey]);

  // Captura para editar atajo de un elemento del catálogo
  useEffect(() => {
    if (!editingItemId) return;
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setEditingItemId(null);
        setEditComboDraft(null);
        return;
      }
      const combo = formatKeyEventToCombo(e);
      if (!combo) return;
      setEditComboDraft(combo);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [editingItemId]);

  const useScan = ({ url, ...next }) => {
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

  const animationsEnabled = store.settings?.animations_enabled !== false;
  const profileNames = Object.keys(store.profiles);
  const map = store.profiles[store.active] ?? {};
  const mappedCount = Object.keys(map).length;
  const activeMeta = store.profile_meta?.[store.active] ?? { exes: [], preset_id: null };
  const pausedExes = store.settings?.paused_game_exes ?? [];
  const ignoredExes = store.settings?.ignored_game_exes ?? [];
  const customExes = store.settings?.custom_game_exes ?? [];
  const isDefaultActive = Boolean(
    activeMeta.preset_id || DEFAULT_PROFILE_NAMES.includes(store.active)
  );
  const hasMissingDefaults = DEFAULT_PROFILE_NAMES.some((n) => !store.profiles[n]);
  const activeLayout = useScanned && layout ? layout : standardLayout;
  const layoutLabel = useScanned && layout ? "Teclado escaneado" : "Layout estándar";

  const iconForProfile = (pName) => {
    const pid =
      store.profile_meta?.[pName]?.preset_id || PRESET_ICON_FALLBACK_ORDER[pName];
    if (pid && presetIcons[pid]) return presetIcons[pid];
    // Si tiene un juego detectado asociado, mostrar su icono real
    const exes = store.profile_meta?.[pName]?.exes ?? [];
    for (const exe of exes) {
      const g = games.find((x) => x.exe_name === exe && x.icon);
      if (g?.icon) return g.icon;
    }
    return appIcon;
  };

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

  const switchProfile = (pName) => {
    if (pName === store.active) return;
    invoke("select_profile", { name: pName, reason: "manual" })
      .then((next) => setStore(next))
      .catch((e) => setError(String(e)));
  };

  const assign = (action) => {
    if (sel === null) return;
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
      if (await runStoreCmd("delete_profile", { name: target })) setDialog(null);
    } else if (type === "restore") {
      if (await runStoreCmd("restore_default_profile", { name: target })) setDialog(null);
    } else if (type === "duplicate") {
      const trimmed = dupName.trim();
      if (!trimmed) return;
      if (await runStoreCmd("duplicate_profile", { source: target, newName: trimmed })) {
        setDialog(null);
      }
    }
  };

  const handleRefreshGames = () => {
    setGamesLoading(true);
    invoke("refresh_games")
      .then(setGames)
      .catch((e) => setError(String(e)))
      .finally(() => setGamesLoading(false));
  };

  const openWindowPicker = () => {
    invoke("list_open_windows")
      .then(setOpenWindows)
      .catch((e) => setError(String(e)));
  };

  const profileForExe = (exe) => {
    if (!exe) return "";
    for (const [pName, meta] of Object.entries(store.profile_meta ?? {})) {
      if (store.profiles[pName] && (meta.exes ?? []).includes(exe)) {
        return pName;
      }
    }
    return "";
  };

  const effectiveCatalogAction = (item) => {
    const over = catalogOverrides[item.id];
    return over || item.action;
  };

  const saveCatalogOverride = (itemId, codes) => {
    const action = codes.length === 1 ? { type: "key", code: codes[0] } : { type: "combo", codes };
    const next = { ...catalogOverrides, [itemId]: action };
    setCatalogOverrides(next);
    try {
      localStorage.setItem("orynth.catalogOverrides", JSON.stringify(next));
    } catch {
      // ignore
    }
    setEditingItemId(null);
    setEditComboDraft(null);
  };

  const visibleGames = games.filter(
    (g) => !g.exe_name || !ignoredExes.includes(g.exe_name)
  );
  const customOnlyExes = customExes.filter(
    (exe) => !games.some((g) => g.exe_name === exe)
  );
  const activeCategoryObj =
    ACTION_CATEGORIES.find((c) => c.id === activeCat) ?? ACTION_CATEGORIES[0];

  const selectKey = (id) => {
    setSel(id);
    setMods([]);
    setSteps([]);
  };

  return (
    <>
      {splashOverlay}
      <main className={`app-shell${animationsEnabled ? " anim-on" : " anim-off"}`}>
        {scanning && <Scanner onDone={useScan} onClose={() => setScanning(false)} />}

        {/* Toast animado de cambio de perfil */}
        {toast && (
          <div key={toast.id} className="toast" role="status">
            <span className="toast-dot" />
            <div className="toast-text">
              <strong>{toast.title}</strong>
              {toast.subtitle && <span>{toast.subtitle}</span>}
            </div>
          </div>
        )}

        {/* Pregunta única de pantalla completa desconocida */}
        {unknownPrompt && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal-card">
              <div className="modal-head-row">
                <img
                  className="modal-app-icon"
                  src={unknownPrompt.icon || appIcon}
                  alt=""
                />
                <div>
                  <h3 className="modal-title">¿Es un juego?</h3>
                  <p className="modal-sub">{unknownPrompt.exe_name}</p>
                </div>
              </div>
              <p className="modal-text">
                Detectamos <strong>{unknownPrompt.exe_name}</strong> a pantalla completa y
                no pertenece a los launchers conocidos. Recordaremos tu respuesta.
              </p>
              <div className="modal-actions">
                <button
                  onClick={() => {
                    runStoreCmd("set_game_ignored", {
                      exe: unknownPrompt.exe_name,
                      ignored: true,
                    });
                    setUnknownPrompt(null);
                  }}
                >
                  No, ignorar
                </button>
                <button
                  className="btn-primary"
                  onClick={() => {
                    runStoreCmd("set_game_custom", {
                      exe: unknownPrompt.exe_name,
                      custom: true,
                    });
                    setUnknownPrompt(null);
                  }}
                >
                  Sí, es un juego
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal añadir desde programas abiertos */}
        {openWindows && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => setOpenWindows(null)}
          >
            <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
              <h3 className="modal-title">Añadir desde programas abiertos</h3>
              {openWindows.length === 0 ? (
                <p className="modal-text">No hay ventanas visibles disponibles.</p>
              ) : (
                <ul className="open-win-list">
                  {openWindows.map((w) => (
                    <li key={w.exe_name} className="open-win-row">
                      <img src={w.icon || appIcon} alt="" className="game-icon-sm" />
                      <div className="open-win-meta">
                        <strong>{w.title}</strong>
                        <span>{w.exe_name}</span>
                      </div>
                      <button
                        className="btn-compact btn-primary"
                        onClick={() => {
                          runStoreCmd("set_game_custom", {
                            exe: w.exe_name,
                            custom: true,
                          });
                          setOpenWindows(null);
                        }}
                      >
                        Añadir
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="modal-actions">
                <button onClick={() => setOpenWindows(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        )}

        {/* Modal confirmación / duplicación */}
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
                  ¿Restaurar <strong>{dialog.target}</strong> a sus teclas por defecto? Se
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

        {/* Columna izquierda */}
        <nav className="sidebar-left stagger-1">
          <div className="brand-header">
            <img className="brand-wordmark" src={wordmark} alt="Orynth Utility" />
          </div>

          <div className="nav-tabs" role="tablist">
            <button
              role="tab"
              aria-selected={tab === "teclado"}
              className={`nav-tab${tab === "teclado" ? " on" : ""}`}
              onClick={() => setTab("teclado")}
            >
              Teclado
            </button>
            <button
              role="tab"
              aria-selected={tab === "juegos"}
              className={`nav-tab${tab === "juegos" ? " on" : ""}`}
              onClick={() => setTab("juegos")}
            >
              Juegos
              {visibleGames.length > 0 && (
                <span className="tab-badge">{visibleGames.length}</span>
              )}
            </button>
            <button
              role="tab"
              aria-selected={tab === "ajustes"}
              className={`nav-tab${tab === "ajustes" ? " on" : ""}`}
              onClick={() => setTab("ajustes")}
            >
              Ajustes
            </button>
          </div>

          <div className="panel-section">
            <h2 className="section-title">Perfiles</h2>
            <div className="profile-list">
              {profileNames.map((p) => {
                const count = Object.keys(store.profiles[p] ?? {}).length;
                return (
                  <button
                    key={p}
                    className={`profile${p === store.active ? " on" : ""}`}
                    onClick={() => switchProfile(p)}
                  >
                    <span className="profile-name">
                      <img src={iconForProfile(p)} alt="" className="profile-icon" />
                      <span className="profile-label">{p}</span>
                    </span>
                    {count > 0 && <span className="profile-count">{count}</span>}
                  </button>
                );
              })}
            </div>

            <div className="profile-actions">
              <button className="btn-compact" onClick={openDuplicate}>
                Duplicar
              </button>
              <button
                className="btn-compact"
                disabled={!isDefaultActive}
                onClick={() => setDialog({ type: "restore", target: store.active })}
              >
                Restaurar
              </button>
              <button
                className="btn-compact btn-compact-danger"
                disabled={profileNames.length <= 1}
                onClick={() => setDialog({ type: "delete", target: store.active })}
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

          <div className="panel-section panel-grow">
            <div className={`hook-pill${hookStatus.paused_for_game ? " paused" : hookStatus.installed ? " active" : " off"}`}>
              <span className="hook-dot" />
              {hookStatus.paused_for_game
                ? `Hook pausado (${hookStatus.paused_for_game})`
                : hookStatus.installed
                ? "Hook activo"
                : "Hook desinstalado"}
            </div>
            <p className="device-status">
              {boards.length
                ? `USB: ${boards.join(", ")}`
                : "Sin teclados USB detectados"}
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

        {/* Escenario central */}
        <section className="stage stagger-2">
          {tab === "teclado" && (
            <>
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
                    profileKey={store.active}
                    animationsEnabled={animationsEnabled}
                  />
                ) : (
                  <div className="board">
                    {ROWS.map((row, i) => (
                      <div className="row" key={i}>
                        {row.map((key) => (
                          <button
                            key={key.id}
                            style={{ "--w": key.w }}
                            title={describeAction(map[key.id])}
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
                <span className="stage-hint">
                  Rueda de perfiles: <strong>{formatHotkey(store.settings?.radial_hotkey)}</strong>
                </span>
              </footer>
            </>
          )}

          {tab === "juegos" && (
            <div className="panel-page">
              <header className="stage-header-inline">
                <div>
                  <span className="stage-eyebrow">Detección automática</span>
                  <h1 className="stage-title">Juegos</h1>
                </div>
                <div className="header-btn-group">
                  <label className="toggle-pill">
                    <input
                      type="checkbox"
                      checked={store.settings?.auto_switch !== false}
                      onChange={(e) =>
                        runStoreCmd("set_auto_switch", { enabled: e.target.checked })
                      }
                    />
                    <span>Cambio automático</span>
                  </label>
                  <button className="btn-compact" onClick={openWindowPicker}>
                    Añadir desde abiertos
                  </button>
                  <button
                    className="btn-compact btn-primary"
                    disabled={gamesLoading}
                    onClick={handleRefreshGames}
                  >
                    {gamesLoading ? "Buscando…" : "Actualizar"}
                  </button>
                </div>
              </header>

              <p className="panel-lead">
                Detecta juegos por carpeta de instalación en Steam, Epic, Riot, EA,
                Ubisoft, Battle.net, GOG y Xbox. Los navegadores nunca cambian el perfil.
                Si cambias de perfil a mano dentro de un juego, se respeta hasta cambiar de juego.
              </p>

              {visibleGames.length === 0 && customOnlyExes.length === 0 ? (
                <div className="empty-state">
                  <p>
                    No se detectaron juegos instalados todavía. Pulsa{" "}
                    <strong>Actualizar</strong> o usa <strong>Añadir desde abiertos</strong>.
                  </p>
                </div>
              ) : (
                <div className="games-grid">
                  {visibleGames.map((g) => {
                    const exe = g.exe_name;
                    const assigned = exe ? profileForExe(exe) : "";
                    const isPaused = exe ? pausedExes.includes(exe) : false;
                    return (
                      <article key={g.id} className="game-card">
                        <div className="game-card-head">
                          <img src={g.icon || appIcon} alt="" className="game-icon" />
                          <div className="game-card-title">
                            <h3>{g.name}</h3>
                            <span className="launcher-chip">{g.launcher}</span>
                          </div>
                        </div>
                        <p className="game-dir" title={g.install_dir}>
                          {g.install_dir}
                        </p>
                        <div className="game-card-controls">
                          <select
                            disabled={!exe}
                            value={assigned}
                            onChange={(e) =>
                              exe &&
                              runStoreCmd("assign_exe_to_profile", {
                                exe,
                                profile: e.target.value || null,
                              })
                            }
                          >
                            <option value="">Sin perfil asignado</option>
                            {profileNames.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <div className="game-card-row">
                            <label
                              className={`pause-pill${isPaused ? " on" : ""}`}
                              title="Desinstala el hook mientras este juego está en primer plano (anticheat)"
                            >
                              <input
                                type="checkbox"
                                disabled={!exe}
                                checked={isPaused}
                                onChange={() =>
                                  exe &&
                                  runStoreCmd("set_game_paused", {
                                    exe,
                                    paused: !isPaused,
                                  })
                                }
                              />
                              <span>Pausar Orynth</span>
                            </label>
                            {exe && (
                              <button
                                className="btn-compact"
                                onClick={() =>
                                  runStoreCmd("set_game_ignored", {
                                    exe,
                                    ignored: true,
                                  })
                                }
                              >
                                Ignorar
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {customOnlyExes.map((exe) => {
                    const assigned = profileForExe(exe);
                    const isPaused = pausedExes.includes(exe);
                    return (
                      <article key={exe} className="game-card">
                        <div className="game-card-head">
                          <img src={appIcon} alt="" className="game-icon" />
                          <div className="game-card-title">
                            <h3>{exe}</h3>
                            <span className="launcher-chip">Añadido</span>
                          </div>
                        </div>
                        <div className="game-card-controls">
                          <select
                            value={assigned}
                            onChange={(e) =>
                              runStoreCmd("assign_exe_to_profile", {
                                exe,
                                profile: e.target.value || null,
                              })
                            }
                          >
                            <option value="">Sin perfil asignado</option>
                            {profileNames.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <div className="game-card-row">
                            <label className={`pause-pill${isPaused ? " on" : ""}`}>
                              <input
                                type="checkbox"
                                checked={isPaused}
                                onChange={() =>
                                  runStoreCmd("set_game_paused", {
                                    exe,
                                    paused: !isPaused,
                                  })
                                }
                              />
                              <span>Pausar Orynth</span>
                            </label>
                            <button
                              className="btn-compact"
                              onClick={() =>
                                runStoreCmd("set_game_custom", {
                                  exe,
                                  custom: false,
                                })
                              }
                            >
                              Quitar
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {ignoredExes.length > 0 && (
                <div className="ignored-section">
                  <h2 className="section-title">Ignorados</h2>
                  <div className="ignored-chips">
                    {ignoredExes.map((exe) => (
                      <button
                        key={exe}
                        className="btn-compact"
                        onClick={() =>
                          runStoreCmd("set_game_ignored", { exe, ignored: false })
                        }
                      >
                        {exe} ×
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "ajustes" && (
            <div className="panel-page">
              <header className="stage-header-inline">
                <div>
                  <span className="stage-eyebrow">Preferencias y guías</span>
                  <h1 className="stage-title">Ajustes</h1>
                </div>
              </header>

              <div className="settings-grid">
                <div className="settings-card">
                  <h2 className="section-title">Animaciones</h2>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={animationsEnabled}
                      onChange={(e) =>
                        runStoreCmd("set_animations_enabled", {
                          enabled: e.target.checked,
                        })
                      }
                    />
                    <span>Activar animaciones de interfaz y teclado 3D</span>
                  </label>
                  <p className="device-status">
                    Activado por defecto e independiente del ajuste de animaciones de Windows.
                    No consume CPU/GPU cuando la ventana está oculta en la bandeja.
                  </p>
                </div>

                <div className="settings-card">
                  <h2 className="section-title">Rueda de perfiles (estilo GTA V)</h2>
                  <div className="hotkey-row">
                    <span className="hotkey-display">
                      {capturingHotkey
                        ? "Pulsa la nueva combinación…"
                        : formatHotkey(store.settings?.radial_hotkey)}
                    </span>
                    <button
                      className={capturingHotkey ? "btn-danger" : "btn-primary"}
                      onClick={() => setCapturingHotkey(!capturingHotkey)}
                    >
                      {capturingHotkey ? "Cancelar" : "Cambiar atajo"}
                    </button>
                  </div>
                  {radialStatus.warning ? (
                    <p className="error-inline">{radialStatus.warning}</p>
                  ) : (
                    <p className="device-status">
                      Registrado con <code>RegisterHotKey</code>: funciona incluso cuando el
                      hook está desinstalado por anticheat. Mantén pulsado, elige con el ratón
                      y suelta para confirmar (<code>Esc</code> cancela).
                    </p>
                  )}
                  <p className="anticheat-note">
                    <strong>Limitación conocida:</strong> la rueda no roba el foco ni se inyecta
                    en juegos. En pantalla completa <em>exclusiva</em> puede no mostrarse (usa
                    ventana sin bordes). La rueda del ratón solo cambia el sector cuando la
                    ventana de la rueda tiene el foco; mover el ratón y <code>Esc</code>{" "}
                    funcionan siempre sin foco.
                  </p>
                </div>

                <div className="settings-card settings-wide">
                  <h2 className="section-title">Guía de atajos (F1–F8 y Discord)</h2>
                  <div className="guides-list">
                    {APP_SHORTCUT_GUIDES.map((g) => (
                      <div key={g.name} className="guide-row">
                        <strong>{g.name}</strong>
                        <span className="guide-keys">{g.keys}</span>
                        <p>{g.how}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Columna derecha: Propiedades y Catálogo */}
        <aside className="sidebar-right stagger-3">
          <h2 className="section-title">Propiedades</h2>

          {sel === null ? (
            <div className="empty-state">
              <p>Elige una tecla en el teclado 3D para asignarle una acción.</p>
            </div>
          ) : (
            <div className="props-body">
              <div className="selected-key-card">
                <span className="field-label">Tecla física</span>
                <h3 className="key-heading">{nameOf(sel)}</h3>
                <p className={`key-action-state${map[sel] ? " active" : ""}`}>
                  {map[sel] ? `Ahora hace: ${describeAction(map[sel])}` : "Sin cambios"}
                </p>
              </div>

              {/* Catálogo por categorías */}
              <div className="prop-group">
                <span className="field-label">Catálogo de acciones</span>
                <div className="cat-tabs">
                  {ACTION_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      className={`cat-chip${activeCat === c.id ? " on" : ""}`}
                      onClick={() => setActiveCat(c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                {activeCategoryObj.note && (
                  <p className="cat-note">{activeCategoryObj.note}</p>
                )}
                <div className="cat-items">
                  {activeCategoryObj.items.map((item) => {
                    const eff = effectiveCatalogAction(item);
                    const isEditing = editingItemId === item.id;
                    return (
                      <div key={item.id} className="cat-item">
                        <button
                          className="cat-item-btn"
                          onClick={() => assign(eff)}
                          title={`Asignar ${item.label} a ${nameOf(sel)}`}
                        >
                          <span className="cat-item-label">{item.label}</span>
                          <span className="cat-item-key">{describeAction(eff)}</span>
                        </button>
                        {item.editable && (
                          <button
                            className="cat-edit-btn"
                            title="Editar atajo"
                            onClick={() => {
                              setEditingItemId(isEditing ? null : item.id);
                              setEditComboDraft(null);
                            }}
                          >
                            ✎
                          </button>
                        )}
                        {isEditing && (
                          <div className="cat-edit-bar">
                            <span>
                              {editComboDraft
                                ? formatHotkey(editComboDraft)
                                : "Pulsa una tecla o combo…"}
                            </span>
                            <button
                              className="btn-compact btn-primary"
                              disabled={!editComboDraft}
                              onClick={() => saveCatalogOverride(item.id, editComboDraft)}
                            >
                              Guardar
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="prop-group">
                <span className="field-label">Asignar tecla</span>
                <select value="" onChange={(e) => pickTarget(e.target.value)}>
                  <option value="">Asignar tecla…</option>
                  {KEYS.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="prop-group">
                <span className="field-label">Modificadores y macro</span>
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
