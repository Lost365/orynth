import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { check as checkForAppUpdate } from "@tauri-apps/plugin-updater";
import Splash from "./Splash.jsx";
import Scanner from "./Scanner.jsx";
import Keyboard25D from "./Keyboard25D.jsx";
import Mouse25D from "./Mouse25D.jsx";
import DevicePreview25D from "./DevicePreview25D.jsx";
import MacroRecorder from "./MacroRecorder.jsx";
import CommandPalette from "./CommandPalette.jsx";
import Diagnostics from "./Diagnostics.jsx";
import AudioPanel from "./AudioPanel.jsx";
import ScreenPanel from "./ScreenPanel.jsx";
import PersonalizationPanel from "./PersonalizationPanel.jsx";

// 3D se carga bajo demanda solo si el usuario elige "Vista: 3D" en Ajustes
const Keyboard3D = lazy(() => import("./Keyboard3D.jsx"));
const Mouse3D = lazy(() => import("./Mouse3D.jsx"));
import wordmark from "./assets/wordmark.png";
import appIcon from "./assets/app-icon.png";
import { ROWS, KEYS, CODES, MODS, LAYOUT_OPTIONS, buildLayout, nameOf } from "./layout.js";
import {
  ACTION_CATEGORIES,
  APP_SHORTCUT_GUIDES,
  PRESET_ICON_FALLBACK_ORDER,
  describeAction,
  formatHotkey,
  mouseButtonLabel,
} from "./actions.js";

const APP_VERSION = "0.19.0";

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

function DeviceCard({
  device,
  alias,
  layoutId,
  isEditing,
  animationsEnabled,
  onEdit,
  onRename,
  onLayoutChange,
}) {
  const [hovered, setHovered] = useState(false);
  const [pointer, setPointer] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(alias || device.raw_name);

  const displayName = alias || device.raw_name;
  const showGenericTag = device.is_generic && !alias;

  const commitRename = () => {
    const trimmed = draft.trim();
    const nextAlias = trimmed === device.raw_name ? "" : trimmed;
    onRename(device.id, nextAlias);
    setRenaming(false);
  };

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    setPointer({ x: nx, y: ny });
  };

  return (
    <article
      className={`device-card${isEditing ? " active" : ""}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => {
        setHovered(false);
        setPointer(null);
      }}
      onMouseMove={onMove}
    >
      <div className="device-card-stage">
        <span className="device-kind-tag">
          {device.kind === "mouse" ? "Mouse" : "Teclado"}
        </span>
        {device.vid && device.pid && (
          <span className="device-vidpid">
            {device.vid}:{device.pid}
          </span>
        )}
        <DevicePreview25D
          kind={device.kind}
          hovered={hovered}
          active={isEditing}
          pointer={pointer}
        />
      </div>

      <div className="device-card-body">
        {renaming ? (
          <div className="device-rename-row">
            <input
              autoFocus
              value={draft}
              placeholder={device.raw_name}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") {
                  setDraft(alias || device.raw_name);
                  setRenaming(false);
                }
              }}
            />
            <button className="btn-compact btn-primary" onClick={commitRename}>
              Guardar
            </button>
            <button
              className="btn-compact"
              onClick={() => {
                setDraft(alias || device.raw_name);
                setRenaming(false);
              }}
            >
              ×
            </button>
          </div>
        ) : (
          <div className="device-title-row">
            <div className="device-title-wrap">
              <h3 title={displayName}>{displayName}</h3>
              {showGenericTag && (
                <span className="generic-badge" title="Nombre genérico: puedes renombrarlo">
                  Genérico
                </span>
              )}
              {alias && (
                <span className="alias-orig" title={`Nombre HID original: ${device.raw_name}`}>
                  HID: {device.raw_name}
                </span>
              )}
            </div>
            <button
              className="icon-btn"
              title="Renombrar dispositivo"
              onClick={() => {
                setDraft(alias || device.raw_name);
                setRenaming(true);
              }}
            >
              ✎
            </button>
          </div>
        )}

        <p className="device-mfg">
          {device.manufacturer || "Dispositivo HID estándar"}
        </p>

        <div className="device-ifaces">
          {device.interfaces.map((iface) => (
            <span key={iface} className="iface-chip">
              {iface}
            </span>
          ))}
        </div>

        {device.kind === "keyboard" && (
          <label className="device-layout-row">
            <span>Layout</span>
            <select
              value={layoutId || "tkl"}
              onChange={(e) => onLayoutChange(device.id, e.target.value)}
            >
              {LAYOUT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="device-card-footer">
          <button className="btn-edit-device" onClick={() => onEdit(device)}>
            Editar
          </button>
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [store, setStore] = useState(null);
  const [loadWarning, setLoadWarning] = useState(null);
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem("orynth.viewMode") === "3d" ? "3d" : "2.5d";
    } catch {
      return "2.5d";
    }
  });
  const [sel, setSel] = useState(null);
  const [mods, setMods] = useState([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("dispositivos"); // "dispositivos" | "juegos" | "perfiles" | "diagnostico" | "ajustes"
  const [lockNoticesEnabled, setLockNoticesEnabled] = useState(false);
  const [lockState, setLockState] = useState({ caps: false, num: false });
  const [focusMode, setFocusMode] = useState(false);
  const [sessionTimes, setSessionTimes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("orynth.sessionTimes") || "{}");
    } catch {
      return {};
    }
  });
  const [editingDevice, setEditingDevice] = useState(null);
  const [dialog, setDialog] = useState(null); // delete | restore | duplicate | rename
  const [dupName, setDupName] = useState("");
  const importInputRef = useRef(null);
  const [splashPhase, setSplashPhase] = useState("boot");
  const splashTriggeredRef = useRef(false);

  const [devices, setDevices] = useState([]);
  const [devicesLoading, setDevicesLoading] = useState(false);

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
  const [actionWheelStatus, setActionWheelStatus] = useState({
    registered: true,
    hotkey: [0x1d, 0x38, 0x1e],
    warning: null,
  });
  const [emergencyStatus, setEmergencyStatus] = useState({
    registered: true,
    hotkey: [0x1d, 0x38, 0x01],
    warning: null,
  });
  const [capturingHotkey, setCapturingHotkey] = useState(false);
  const [capturingActionHotkey, setCapturingActionHotkey] = useState(false);
  const [capturingEmergency, setCapturingEmergency] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [programConfirm, setProgramConfirm] = useState(null);
  const [availableUpdate, setAvailableUpdate] = useState(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateMsg, setUpdateMsg] = useState("");
  const [newWheelLabel, setNewWheelLabel] = useState("");
  const [newWheelType, setNewWheelType] = useState("media");
  const [newWheelValue, setNewWheelValue] = useState("play_pause");
  const [emergencySeq, setEmergencySeq] = useState(0);
  const [tapHoldOn, setTapHoldOn] = useState(false);
  const [tapCode, setTapCode] = useState("1"); // Esc
  const [holdCode, setHoldCode] = useState("29"); // Ctrl
  const [tapHoldMs, setTapHoldMs] = useState(220);
  const [unknownPrompt, setUnknownPrompt] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const [activeCat, setActiveCat] = useState("multimedia");
  const [catalogOverrides, setCatalogOverrides] = useState(loadCustomCatalog);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editComboDraft, setEditComboDraft] = useState(null);
  const [mouseSel, setMouseSel] = useState("x2");
  const [pointerState, setPointerState] = useState(null);

  const standardLayout = useMemo(() => buildPresetLayout(), []);

  const showToast = (title, subtitle = "") => {
    if (focusMode && title !== "Remapeo pausado") return;
    clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), title, subtitle });
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  };

  const refreshDevices = () => {
    setDevicesLoading(true);
    invoke("list_devices")
      .then((list) => {
        setDevices(list);
      })
      .catch((e) => setError(String(e)))
      .finally(() => setDevicesLoading(false));
  };

  const handleCheckUpdates = async (silent = false) => {
    if (!silent) {
      setUpdateBusy(true);
      setUpdateMsg("Buscando actualizaciones firmadas…");
    }
    try {
      const update = await checkForAppUpdate();
      if (update) {
        setAvailableUpdate(update);
        setUpdateMsg(`Nueva versión disponible: v${update.version}`);
      } else if (!silent) {
        setUpdateMsg(`Estás usando la última versión (v${APP_VERSION}).`);
      }
    } catch (e) {
      if (!silent) {
        setUpdateMsg(`No se pudo comprobar actualizaciones: ${e?.message ?? e}`);
      }
    } finally {
      if (!silent) setUpdateBusy(false);
    }
  };

  const installAvailableUpdate = async () => {
    if (!availableUpdate) return;
    setUpdateBusy(true);
    setUpdateMsg("Descargando e instalando actualización firmada…");
    try {
      await availableUpdate.downloadAndInstall();
      setUpdateMsg("Actualización instalada. Reinicia Orynth para aplicar los cambios.");
      setAvailableUpdate(null);
    } catch (e) {
      setUpdateMsg(`Error al instalar actualización: ${e?.message ?? e}`);
    } finally {
      setUpdateBusy(false);
    }
  };

  const loadInitialStore = () => {
    setError("");
    invoke("get_store")
      .then(setStore)
      .catch((e) => setError(String(e)));
    invoke("get_load_warning")
      .then(setLoadWarning)
      .catch(() => {});
  };

  useEffect(() => {
    loadInitialStore();
    refreshDevices();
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
    invoke("get_action_wheel_status")
      .then(setActionWheelStatus)
      .catch(() => {});
    invoke("get_emergency_status")
      .then(setEmergencyStatus)
      .catch(() => {});
    invoke("get_pointer_state")
      .then(setPointerState)
      .catch(() => {});
    // Comprobación silenciosa al iniciar (siempre pregunta antes de instalar)
    handleCheckUpdates(true);
  }, []);

  useEffect(() => {
    let alive = true;

    const offStore = listen("store", (e) => setStore(e.payload));
    const offDevices = listen("devices-changed", (e) => {
      const list = e.payload || [];
      setDevices(list);
      setEditingDevice((cur) => {
        if (!cur) return null;
        return list.find((d) => d.id === cur.id) || null;
      });
    });
    const offGames = listen("games-updated", (e) => setGames(e.payload));
    const offHook = listen("hook-status", (e) => setHookStatus(e.payload));
    const offRadial = listen("radial-status", (e) => setRadialStatus(e.payload));
    const offActionWheelStatus = listen("action-wheel-status", (e) =>
      setActionWheelStatus(e.payload)
    );
    const offProgramConfirm = listen("program-confirm-required", (e) =>
      setProgramConfirm(e.payload)
    );
    const offEmergencyStatus = listen("emergency-status", (e) =>
      setEmergencyStatus(e.payload)
    );
    const offEmergencyStop = listen("emergency-stop", (e) => {
      setEmergencySeq((n) => n + 1);
      setFocusMode(false);
      const { reason, released_count } = e.payload || {};
      const origin =
        reason === "bandeja"
          ? "Desde la bandeja"
          : reason === "manual"
          ? "Acción manual"
          : "Atajo de emergencia";
      const extra =
        released_count > 0 ? ` · ${released_count} liberadas` : "";
      showToast("Remapeo pausado", `${origin}${extra}`);
    });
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
      offDevices.then((f) => f());
      offGames.then((f) => f());
      offHook.then((f) => f());
      offRadial.then((f) => f());
      offActionWheelStatus.then((f) => f());
      offProgramConfirm.then((f) => f());
      offEmergencyStatus.then((f) => f());
      offEmergencyStop.then((f) => f());
      offUnknown.then((f) => f());
      offSwitched.then((f) => f());
      offShown.then((f) => f());
    };
  }, []);

  useEffect(() => {
    const onGlobalKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        if (capturingHotkey || capturingActionHotkey || capturingEmergency) return;
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [capturingHotkey, capturingActionHotkey, capturingEmergency]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e) => {
      if (e.key === "Escape") setDialog(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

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

  useEffect(() => {
    if (!capturingActionHotkey) return;
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setCapturingActionHotkey(false);
        return;
      }
      const combo = formatKeyEventToCombo(e);
      if (!combo) return;
      setCapturingActionHotkey(false);
      invoke("set_action_wheel_hotkey", { codes: combo })
        .then((next) => {
          setStore(next);
          showToast(formatHotkey(combo), "Atajo de la rueda de acciones actualizado");
        })
        .catch((err) => setError(String(err)));
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturingActionHotkey]);

  useEffect(() => {
    if (!capturingEmergency) return;
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const combo = formatKeyEventToCombo(e);
      if (!combo) return;
      setCapturingEmergency(false);
      invoke("set_emergency_hotkey", { codes: combo })
        .then((next) => {
          setStore(next);
          showToast(formatHotkey(combo), "Atajo de emergencia actualizado");
        })
        .catch((err) => setError(String(err)));
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturingEmergency]);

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
          {error && (
            <button className="btn-primary" onClick={loadInitialStore}>
              Reintentar
            </button>
          )}
        </div>
      </>
    );
  }

  const animationsEnabled = store.settings?.animations_enabled !== false;
  const deviceAliases = store.settings?.device_aliases ?? {};
  const deviceLayouts = store.settings?.device_layouts ?? {};
  const showOnboarding = store.settings?.onboarding_done === false;
  const activeLayoutId = editingDevice?.kind === "keyboard"
    ? deviceLayouts[editingDevice.id] || "tkl"
    : "tkl";
  const activePresetLayout = buildLayout(activeLayoutId);
  const profileNames = Object.keys(store.profiles);
  const map = store.profiles[store.active] ?? {};
  const mappedCount = Object.keys(map).length;
  const mouseMap = store.mouse_profiles?.[store.active] ?? {};
  const mouseMappedCount = Object.keys(mouseMap).length;
  const activeMeta = store.profile_meta?.[store.active] ?? { exes: [], preset_id: null };
  const pausedExes = store.settings?.paused_game_exes ?? [];
  const ignoredExes = store.settings?.ignored_game_exes ?? [];
  const customExes = store.settings?.custom_game_exes ?? [];
  const isDefaultActive = Boolean(
    activeMeta.preset_id || DEFAULT_PROFILE_NAMES.includes(store.active)
  );
  const hasMissingDefaults = DEFAULT_PROFILE_NAMES.some((n) => !store.profiles[n]);
  const activeLayout = useScanned && layout ? layout : activePresetLayout;
  const activeLayoutMeta = LAYOUT_OPTIONS.find((l) => l.id === activeLayoutId);
  const layoutLabel =
    useScanned && layout ? "Teclado escaneado" : activeLayoutMeta?.label || "TKL (80%)";

  const iconForProfile = (pName) => {
    const pid =
      store.profile_meta?.[pName]?.preset_id || PRESET_ICON_FALLBACK_ORDER[pName];
    if (pid && presetIcons[pid]) return presetIcons[pid];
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

  const assignMouse = (action) => {
    if (!mouseSel || mouseSel === "left") return;
    runStoreCmd("set_mouse_action", {
      profile: store.active,
      button: mouseSel,
      action: action || null,
    });
  };

  const pickMouseTarget = (value) => {
    if (!value || !mouseSel || mouseSel === "left") return;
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
    assignMouse(
      mods.length
        ? { type: "combo", codes: [...mods.filter((m) => m !== code), code] }
        : { type: "key", code }
    );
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

  const openRename = (target) => {
    setDupName(target);
    setDialog({ type: "rename", target });
  };

  const exportProfile = async (target) => {
    try {
      const json = await invoke("export_profile", { name: target });
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safe = target.replace(/[<>:"/\\|?*]+/g, "_");
      a.download = `orynth-perfil-${safe}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(target, "Perfil exportado a JSON");
    } catch (e) {
      setError(String(e));
    }
  };

  const handleImportFile = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    try {
      const text = await picked.text();
      const res = await invoke("import_profile", { json: text });
      setStore(res.store);
      setError("");
      showToast(res.name, "Perfil importado");
    } catch (err) {
      setError(String(err));
    }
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
    } else if (type === "rename") {
      const trimmed = dupName.trim();
      if (!trimmed) return;
      if (await runStoreCmd("rename_profile", { oldName: target, newName: trimmed })) {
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

  const openDeviceEditor = (dev) => {
    setEditingDevice(dev);
    setTab("dispositivos");
  };

  const selectTopTab = (nextTab) => {
    if (nextTab === "dispositivos") {
      setEditingDevice(null);
    }
    setTab(nextTab);
  };

  const renameDevice = (deviceId, alias) => {
    runStoreCmd("set_device_alias", { deviceId, alias });
  };

  const changeDeviceLayout = (deviceId, layoutId) => {
    runStoreCmd("set_device_layout", { deviceId, layoutId });
  };

  const editingName = editingDevice
    ? deviceAliases[editingDevice.id] || editingDevice.raw_name
    : "";

  const paletteCommands = [
    {
      id: "nav-devices",
      label: "Ir a Dispositivos",
      group: "Navegación",
      keywords: "teclado mouse hid",
      run: () => selectTopTab("dispositivos"),
    },
    {
      id: "nav-games",
      label: "Ir a Juegos",
      group: "Navegación",
      keywords: "steam epic riot auto",
      run: () => selectTopTab("juegos"),
    },
    {
      id: "nav-profiles",
      label: "Ir a Perfiles",
      group: "Navegación",
      keywords: "renombrar exportar importar",
      run: () => selectTopTab("perfiles"),
    },
    {
      id: "nav-diagnostics",
      label: "Ir a Diagnóstico",
      group: "Navegación",
      keywords: "ghosting teclas pegadas doble clic rebote",
      run: () => selectTopTab("diagnostico"),
    },
    {
      id: "nav-audio",
      label: "Ir a Audio y captura",
      group: "Navegación",
      keywords: "sonidos soundboard volumen microfono clip obs capture",
      run: () => selectTopTab("audio"),
    },
    {
      id: "nav-screen",
      label: "Ir a En pantalla",
      group: "Navegación",
      keywords: "wasd mira crosshair temporizador notas cursor",
      run: () => selectTopTab("pantalla"),
    },
    {
      id: "nav-personalization",
      label: "Ir a Personalización",
      group: "Navegación",
      keywords: "cursor wallpaper engine ficha juego",
      run: () => selectTopTab("personalizacion"),
    },
    {
      id: "nav-settings",
      label: "Ir a Ajustes",
      group: "Navegación",
      keywords: "configuracion atajos rueda",
      run: () => selectTopTab("ajustes"),
    },
    {
      id: "act-emergency",
      label: "Detener todo (emergencia)",
      group: "Seguridad",
      keywords: "pausar cancelar macro soltar",
      run: () => invoke("trigger_emergency_stop"),
    },
    {
      id: "act-toggle-hook",
      label: hookStatus.enabled ? "Pausar remapeo" : "Reactivar remapeo",
      group: "Seguridad",
      keywords: "hook activar desactivar",
      run: () => invoke("set_enabled", { enabled: !hookStatus.enabled }),
    },
    {
      id: "act-scan",
      label: "Escanear mi teclado (QR / foto)",
      group: "Herramientas",
      keywords: "camara perspectiva opencv",
      run: () => setScanning(true),
    },
    {
      id: "act-check-updates",
      label: "Buscar actualizaciones",
      group: "Sistema",
      keywords: "version github update firmar",
      run: () => {
        selectTopTab("ajustes");
        handleCheckUpdates(false);
      },
    },
    {
      id: "act-guide",
      label: "Ver guía inicial",
      group: "Ayuda",
      keywords: "onboarding bienvenida tutorial",
      run: () => runStoreCmd("set_onboarding_done", { done: false }),
    },
    {
      id: "act-anims",
      label: animationsEnabled ? "Desactivar animaciones" : "Activar animaciones",
      group: "Preferencias",
      keywords: "movimiento rendimiento 3d",
      run: () => runStoreCmd("set_animations_enabled", { enabled: !animationsEnabled }),
    },
    {
      id: "act-refresh-devices",
      label: "Actualizar dispositivos conectados",
      group: "Herramientas",
      keywords: "hid usb recargar",
      run: refreshDevices,
    },
    {
      id: "act-refresh-games",
      label: "Actualizar juegos detectados",
      group: "Herramientas",
      keywords: "steam epic launchers",
      run: handleRefreshGames,
    },
    ...devices.map((d) => ({
      id: `dev-${d.id}`,
      label: `Editar ${deviceAliases[d.id] || d.raw_name}`,
      group: d.kind === "mouse" ? "Mouse" : "Teclado",
      keywords: `${d.vid || ""} ${d.pid || ""} ${d.kind}`,
      run: () => openDeviceEditor(d),
    })),
    ...profileNames.map((p) => ({
      id: `prof-${p}`,
      label: `Cambiar a perfil: ${p}`,
      group: "Perfil",
      keywords: "activar seleccionar",
      run: () => switchProfile(p),
    })),
  ];

  return (
    <>
      {splashOverlay}
      <div className={`app-shell-v2${animationsEnabled ? " anim-on" : " anim-off"}`}>
        {scanning && <Scanner onDone={useScan} onClose={() => setScanning(false)} />}
        <CommandPalette
          open={paletteOpen}
          commands={paletteCommands}
          onClose={() => setPaletteOpen(false)}
        />

        {toast && (
          <div key={toast.id} className="toast" role="status">
            <span className="toast-dot" />
            <div className="toast-text">
              <strong>{toast.title}</strong>
              {toast.subtitle && <span>{toast.subtitle}</span>}
            </div>
          </div>
        )}

        {availableUpdate && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal-card">
              <h3 className="modal-title">Actualización disponible</h3>
              <p className="modal-text">
                Hay una nueva versión firmada de Orynth:{" "}
                <strong>v{availableUpdate.version}</strong> (actual: v{APP_VERSION}).
              </p>
              {availableUpdate.body && (
                <p className="anticheat-note">{availableUpdate.body}</p>
              )}
              <div className="modal-actions">
                <button
                  disabled={updateBusy}
                  onClick={() => setAvailableUpdate(null)}
                >
                  Más tarde
                </button>
                <button
                  className="btn-primary"
                  disabled={updateBusy}
                  onClick={installAvailableUpdate}
                >
                  {updateBusy ? "Instalando…" : "Descargar e instalar"}
                </button>
              </div>
            </div>
          </div>
        )}

        {programConfirm && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal-card">
              <h3 className="modal-title">Confirmar programa importado</h3>
              <p className="modal-text">
                La acción <strong>{programConfirm.label}</strong> proviene de un perfil
                importado y quiere abrir este programa:
              </p>
              <p className="anticheat-note">
                <code>{programConfirm.path}</code>
              </p>
              <div className="modal-actions">
                <button onClick={() => setProgramConfirm(null)}>Cancelar</button>
                <button
                  className="btn-primary"
                  onClick={() => {
                    const id = programConfirm.id;
                    setProgramConfirm(null);
                    invoke("confirm_and_run_program", { id })
                      .then((next) => {
                        setStore(next);
                        showToast(programConfirm.label, "Programa confirmado y abierto");
                      })
                      .catch((e) => setError(String(e)));
                  }}
                >
                  Confiar y abrir
                </button>
              </div>
            </div>
          </div>
        )}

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

        {showOnboarding && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal-card modal-wide onboarding-card">
              <div className="modal-head-row">
                <img className="modal-app-icon" src={appIcon} alt="" />
                <div>
                  <h3 className="modal-title">Bienvenido a Orynth</h3>
                  <p className="modal-sub">Guía rápida · v{APP_VERSION}</p>
                </div>
              </div>
              <ol className="onboarding-steps">
                <li>
                  <strong>Elige tu dispositivo y layout</strong>
                  <span>
                    En <em>Dispositivos</em> selecciona tu teclado (ANSI 104, TKL, 75%, 60% o
                    ISO con Ñ) o tu mouse. Se recuerda por dispositivo físico.
                  </span>
                </li>
                <li>
                  <strong>Perfiles, juegos y rueda</strong>
                  <span>
                    Crea, renombra, exporta o importa perfiles desde <em>Perfiles</em>. Mantén{" "}
                    <code>{formatHotkey(store.settings?.radial_hotkey)}</code> para abrir la
                    rueda en cualquier momento.
                  </span>
                </li>
                <li>
                  <strong>Escáner y puntero</strong>
                  <span>
                    Usa <em>Escanear mi teclado</em> con corrección de perspectiva de 4
                    esquinas. En el editor del mouse, la velocidad del puntero se restaura al
                    cerrar Orynth.
                  </span>
                </li>
              </ol>
              <div className="modal-actions">
                <button
                  className="btn-primary"
                  onClick={() => runStoreCmd("set_onboarding_done", { done: true })}
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        )}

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
                  : dialog.type === "rename"
                  ? "Renombrar perfil"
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
              {(dialog.type === "duplicate" || dialog.type === "rename") && (
                <label className="field-stack">
                  <span className="field-label">
                    {dialog.type === "rename" ? "Nuevo nombre" : "Nombre del nuevo perfil"}
                  </span>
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
                  disabled={
                    (dialog.type === "duplicate" || dialog.type === "rename") &&
                    !dupName.trim()
                  }
                  onClick={confirmDialog}
                >
                  {dialog.type === "delete"
                    ? "Eliminar"
                    : dialog.type === "restore"
                    ? "Restaurar"
                    : dialog.type === "rename"
                    ? "Renombrar"
                    : "Duplicar"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Barra superior */}
        <header className="topbar">
          <div className="topbar-left">
            <img className="topbar-wordmark" src={wordmark} alt="Orynth Utility" />
            <nav className="topbar-nav" aria-label="Navegación principal">
              <button
                className={`topbar-link${tab === "dispositivos" ? " on" : ""}`}
                onClick={() => selectTopTab("dispositivos")}
              >
                Dispositivos
                {devices.length > 0 && (
                  <span className="tab-badge">{devices.length}</span>
                )}
              </button>
              <button
                className={`topbar-link${tab === "juegos" ? " on" : ""}`}
                onClick={() => selectTopTab("juegos")}
              >
                Juegos
                {visibleGames.length > 0 && (
                  <span className="tab-badge">{visibleGames.length}</span>
                )}
              </button>
              <button
                className={`topbar-link${tab === "perfiles" ? " on" : ""}`}
                onClick={() => selectTopTab("perfiles")}
              >
                Perfiles
              </button>
              <button
                className={`topbar-link${tab === "diagnostico" ? " on" : ""}`}
                onClick={() => selectTopTab("diagnostico")}
              >
                Diagnóstico
              </button>
              <button
                className={`topbar-link${tab === "audio" ? " on" : ""}`}
                onClick={() => selectTopTab("audio")}
              >
                Audio
              </button>
              <button
                className={`topbar-link${tab === "pantalla" ? " on" : ""}`}
                onClick={() => selectTopTab("pantalla")}
              >
                En pantalla
              </button>
              <button
                className={`topbar-link${tab === "personalizacion" ? " on" : ""}`}
                onClick={() => selectTopTab("personalizacion")}
              >
                Personalizar
              </button>
              <button
                className={`topbar-link${tab === "ajustes" ? " on" : ""}`}
                onClick={() => selectTopTab("ajustes")}
              >
                Ajustes
              </button>
            </nav>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="btn-compact palette-trigger"
              title="Buscar comandos (Ctrl+K)"
              onClick={() => setPaletteOpen(true)}
            >
              Buscar <kbd>Ctrl+K</kbd>
            </button>
            <div className="topbar-profile-picker" title="Perfil activo">
              <img src={iconForProfile(store.active)} alt="" className="profile-icon" />
              <select
                aria-label="Perfil activo"
                value={store.active}
                onChange={(e) => switchProfile(e.target.value)}
              >
                {profileNames.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div
              className={`hook-pill${
                hookStatus.paused_for_game
                  ? " paused"
                  : hookStatus.installed
                  ? " active"
                  : " off"
              }`}
            >
              <span className="hook-dot" />
              {hookStatus.paused_for_game
                ? `Pausado (${hookStatus.paused_for_game})`
                : hookStatus.installed
                ? "Hook activo"
                : "Hook inactivo"}
            </div>
            <span className="app-version-pill">v{APP_VERSION}</span>
          </div>
        </header>

        {/* Contenido principal */}
        {lockNoticesEnabled && (
          <div className="lock-pills" role="status">
            <span className={`lock-pill${lockState.caps ? " on" : ""}`}>
              Bloq Mayús: {lockState.caps ? "ON" : "OFF"}
            </span>
            <span className={`lock-pill${lockState.num ? " on" : ""}`}>
              Bloq Num: {lockState.num ? "ON" : "OFF"}
            </span>
          </div>
        )}
        {loadWarning && (
          <div className="emergency-banner" role="alert">
            <span>
              <strong>Aviso de configuración:</strong> {loadWarning}
            </span>
          </div>
        )}
        {!hookStatus.enabled && !hookStatus.paused_for_game && (
          <div className="emergency-banner" role="status">
            <span>
              <strong>Remapeo pausado.</strong> Todas las teclas y macros fueron
              detenidas. Reactiva el remapeo cuando quieras continuar.
            </span>
            <button
              className="btn-compact btn-primary"
              onClick={() => invoke("set_enabled", { enabled: true })}
            >
              Reactivar remapeo
            </button>
          </div>
        )}
        <div className="shell-body">
          {/* Pantalla inicial: Tarjetas de Dispositivos */}
          {tab === "dispositivos" && !editingDevice && (
            <section className="panel-page devices-page">
              <header className="stage-header-inline">
                <div>
                  <span className="stage-eyebrow">Detección HID en vivo · ContainerId</span>
                  <h1 className="stage-title">Dispositivos</h1>
                </div>
                <div className="header-btn-group">
                  <button className="btn-compact" onClick={() => setScanning(true)}>
                    Escanear mi teclado
                  </button>
                  <button
                    className="btn-compact btn-primary"
                    disabled={devicesLoading}
                    onClick={refreshDevices}
                  >
                    {devicesLoading ? "Actualizando…" : "Actualizar"}
                  </button>
                </div>
              </header>

              <p className="panel-lead">
                Cada tarjeta agrupa todas las interfaces de un mismo dispositivo físico sin
                fusionar hardware distinto. Se actualiza automáticamente al conectar o
                desconectar teclados y mouse.
              </p>

              {devices.length === 0 ? (
                <div className="empty-state">
                  <p>
                    No se detectó ningún teclado o mouse físico. Conecta uno o pulsa{" "}
                    <strong>Actualizar</strong>.
                  </p>
                </div>
              ) : (
                <div className="devices-grid">
                  {devices.map((dev, idx) => (
                    <div
                      key={dev.id}
                      className="device-card-slot"
                      style={{ "--stagger": `${idx * 45}ms` }}
                    >
                      <DeviceCard
                        device={dev}
                        alias={deviceAliases[dev.id] || ""}
                        layoutId={deviceLayouts[dev.id] || "tkl"}
                        isEditing={false}
                        animationsEnabled={animationsEnabled}
                        onEdit={openDeviceEditor}
                        onRename={renameDevice}
                        onLayoutChange={changeDeviceLayout}
                      />
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <p className="error-banner" role="alert">
                  {error}
                </p>
              )}
            </section>
          )}

          {/* Editor de Teclado (transición desde tarjeta) */}
          {tab === "dispositivos" && editingDevice?.kind === "keyboard" && (
            <div key={editingDevice.id} className="editor-shell editor-enter">
              <section className="stage">
                <header className="stage-header">
                  <div className="stage-heading-row">
                    <button
                      className="btn-compact"
                      onClick={() => setEditingDevice(null)}
                    >
                      ← Dispositivos
                    </button>
                    <div className="stage-heading">
                      <span className="stage-eyebrow">
                        {editingName}
                        {editingDevice.vid && editingDevice.pid
                          ? ` · ${editingDevice.vid}:${editingDevice.pid}`
                          : ""}{" "}
                        · {layoutLabel}
                      </span>
                      <h1 className="stage-title">{store.active}</h1>
                    </div>
                  </div>
                  <div className="header-btn-group">
                    <select
                      className="layout-select"
                      aria-label="Layout del teclado"
                      value={activeLayoutId}
                      onChange={(e) => {
                        setUseScanned(false);
                        changeDeviceLayout(editingDevice.id, e.target.value);
                      }}
                    >
                      {LAYOUT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {layout && (
                      <button
                        className="btn-compact"
                        onClick={() => setUseScanned(!useScanned)}
                      >
                        {useScanned ? "Ver layout estándar" : "Ver mi teclado"}
                      </button>
                    )}
                    <button className="btn-compact" onClick={() => setScanning(true)}>
                      Escanear mi teclado
                    </button>
                    <div className="stage-badge">
                      <span className="dot" />
                      {mappedCount === 0
                        ? "Sin remapeos"
                        : mappedCount === 1
                        ? "1 tecla remapeada"
                        : `${mappedCount} teclas remapeadas`}
                    </div>
                  </div>
                </header>

                <div className="viewport">
                  {viewMode === "3d" && !webglFailed ? (
                    <Suspense
                      fallback={
                        <Keyboard25D
                          layout={activeLayout}
                          sel={sel}
                          mapped={map}
                          onSelect={selectKey}
                        />
                      }
                    >
                      <Keyboard3D
                        layout={activeLayout}
                        sel={sel}
                        mapped={map}
                        onSelect={selectKey}
                        onFallback={() => setWebglFailed(true)}
                        profileKey={store.active}
                        animationsEnabled={animationsEnabled}
                      />
                    </Suspense>
                  ) : (
                    <Keyboard25D
                      layout={activeLayout}
                      sel={sel}
                      mapped={map}
                      onSelect={selectKey}
                    />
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
              </section>

              {/* Columna derecha: Propiedades y Catálogo */}
              <aside className="sidebar-right">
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
                          checked={tapHoldOn}
                          onChange={(e) => setTapHoldOn(e.target.checked)}
                        />
                        <span>Toque corto / Pulsación larga</span>
                      </label>

                      {tapHoldOn && (
                        <div className="macro-panel">
                          <label className="field-stack">
                            <span className="field-label">Toque corto</span>
                            <select
                              value={tapCode}
                              onChange={(e) => setTapCode(e.target.value)}
                            >
                              <option value="disabled">Desactivada</option>
                              {KEYS.map((x) => (
                                <option key={x.id} value={String(x.id)}>
                                  {x.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field-stack">
                            <span className="field-label">Pulsación larga</span>
                            <select
                              value={holdCode}
                              onChange={(e) => setHoldCode(e.target.value)}
                            >
                              <option value="disabled">Desactivada</option>
                              {KEYS.map((x) => (
                                <option key={x.id} value={String(x.id)}>
                                  {x.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field-stack">
                            <span className="field-label">
                              Tiempo de pulsación larga ({tapHoldMs} ms)
                            </span>
                            <input
                              type="range"
                              min="80"
                              max="1000"
                              step="10"
                              value={tapHoldMs}
                              onChange={(e) => setTapHoldMs(Number(e.target.value))}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() =>
                              assign({
                                type: "taphold",
                                tap:
                                  tapCode === "disabled"
                                    ? { type: "disabled" }
                                    : { type: "key", code: Number(tapCode) },
                                hold:
                                  holdCode === "disabled"
                                    ? { type: "disabled" }
                                    : { type: "key", code: Number(holdCode) },
                                threshold_ms: Math.max(50, Math.min(5000, Number(tapHoldMs) || 220)),
                              })
                            }
                          >
                            Guardar toque / larga
                          </button>
                        </div>
                      )}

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
                          <MacroRecorder
                            steps={steps}
                            setSteps={setSteps}
                            stopSignal={emergencySeq}
                            onSave={(recorded) =>
                              assign({ type: "macro", steps: recorded })
                            }
                          />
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
            </div>
          )}

          {/* Editor de Mouse 3D (Fase 2) */}
          {tab === "dispositivos" && editingDevice?.kind === "mouse" && (
            <div key={editingDevice.id} className="editor-shell editor-enter">
              <section className="stage">
                <header className="stage-header">
                  <div className="stage-heading-row">
                    <button
                      className="btn-compact"
                      onClick={() => setEditingDevice(null)}
                    >
                      ← Dispositivos
                    </button>
                    <div className="stage-heading">
                      <span className="stage-eyebrow">
                        {editingName}
                        {editingDevice.vid && editingDevice.pid
                          ? ` · ${editingDevice.vid}:${editingDevice.pid}`
                          : ""}
                      </span>
                      <h1 className="stage-title">{store.active}</h1>
                    </div>
                  </div>
                  <div className="stage-badge">
                    <span className="dot" />
                    {mouseMappedCount === 0
                      ? "Sin botones remapeados"
                      : mouseMappedCount === 1
                      ? "1 botón remapeado"
                      : `${mouseMappedCount} botones remapeados`}
                  </div>
                </header>

                <div className="viewport mouse-viewport">
                  {viewMode === "3d" ? (
                    <Suspense
                      fallback={
                        <Mouse25D
                          sel={mouseSel}
                          mapped={mouseMap}
                          onSelect={(btnId) => {
                            setMouseSel(btnId);
                            setMods([]);
                            setSteps([]);
                          }}
                        />
                      }
                    >
                      <Mouse3D
                        sel={mouseSel}
                        mapped={mouseMap}
                        onSelect={(btnId) => {
                          setMouseSel(btnId);
                          setMods([]);
                          setSteps([]);
                        }}
                        animationsEnabled={animationsEnabled}
                      />
                    </Suspense>
                  ) : (
                    <Mouse25D
                      sel={mouseSel}
                      mapped={mouseMap}
                      onSelect={(btnId) => {
                        setMouseSel(btnId);
                        setMods([]);
                        setSteps([]);
                      }}
                    />
                  )}
                </div>

                <footer className="stage-footer">
                  <div className="legend">
                    <span className="legend-item">
                      <i className="swatch sel" />
                      Seleccionado
                    </span>
                    <span className="legend-item">
                      <i className="swatch mapped" />
                      Remapeado
                    </span>
                  </div>
                  <span className="stage-hint">
                    Los hooks de Windows se aplican a todos los mouse conectados.
                  </span>
                </footer>
              </section>

              <aside className="sidebar-right">
                <h2 className="section-title">Puntero</h2>
                {pointerState && (
                  <div className="pointer-panel">
                    {pointerState.recovered_from_crash && (
                      <p className="anticheat-note">
                        Se restauró la velocidad original tras un cierre inesperado.
                      </p>
                    )}
                    <div className="pointer-row">
                      <span className="field-label">Velocidad del puntero</span>
                      <strong className="pointer-val">{pointerState.speed} / 20</strong>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="20"
                      step="1"
                      value={pointerState.speed}
                      onChange={(e) => {
                        const speed = Number(e.target.value);
                        invoke("set_pointer_speed", { speed })
                          .then(setPointerState)
                          .catch((err) => setError(String(err)));
                      }}
                    />
                    <div className="pointer-actions">
                      <button
                        className={`btn-compact${pointerState.precision_mode ? " btn-primary" : ""}`}
                        onClick={() =>
                          invoke("set_pointer_precision", {
                            enabled: !pointerState.precision_mode,
                          })
                            .then(setPointerState)
                            .catch((err) => setError(String(err)))
                        }
                      >
                        Modo precisión: {pointerState.precision_mode ? "Sí" : "No"}
                      </button>
                      <button
                        className="btn-compact"
                        disabled={!pointerState.modified}
                        onClick={() =>
                          invoke("restore_pointer")
                            .then(setPointerState)
                            .catch((err) => setError(String(err)))
                        }
                      >
                        Restaurar
                      </button>
                    </div>
                    <p className="pointer-note">
                      Cambio temporal (no permanente): se restaura al cerrar Orynth.
                      Original: {pointerState.original_speed}/20.
                    </p>
                  </div>
                )}

                <h2 className="section-title">Botón del mouse</h2>

                <p className="anticheat-note">
                  <strong>Aviso:</strong> Windows no distingue entre dos mouse en{" "}
                  <code>WH_MOUSE_LL</code>. Estos remapeos se aplican a todos los mouse
                  conectados.
                </p>

                {!mouseSel ? (
                  <div className="empty-state">
                    <p>Elige un botón en el modelo 3D o en las etiquetas laterales.</p>
                  </div>
                ) : mouseSel === "left" ? (
                  <div className="props-body">
                    <div className="selected-key-card">
                      <span className="field-label">Botón protegido</span>
                      <h3 className="key-heading">{mouseButtonLabel(mouseSel)}</h3>
                      <p className="key-action-state">
                        El clic izquierdo no se puede remapear ni desactivar, sin excepciones,
                        para evitar quedarte sin control del puntero.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="props-body">
                    <div className="selected-key-card">
                      <span className="field-label">Botón físico</span>
                      <h3 className="key-heading">{mouseButtonLabel(mouseSel)}</h3>
                      <p className={`key-action-state${mouseMap[mouseSel] ? " active" : ""}`}>
                        {mouseMap[mouseSel]
                          ? `Ahora hace: ${describeAction(mouseMap[mouseSel])}`
                          : "Predeterminado"}
                      </p>
                    </div>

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
                          return (
                            <div key={item.id} className="cat-item">
                              <button
                                className="cat-item-btn"
                                onClick={() => assignMouse(eff)}
                                title={`Asignar ${item.label} a ${mouseButtonLabel(mouseSel)}`}
                              >
                                <span className="cat-item-label">{item.label}</span>
                                <span className="cat-item-key">{describeAction(eff)}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="prop-group">
                      <span className="field-label">Asignar tecla</span>
                      <select value="" onChange={(e) => pickMouseTarget(e.target.value)}>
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
                          checked={tapHoldOn}
                          onChange={(e) => setTapHoldOn(e.target.checked)}
                        />
                        <span>Toque corto / Pulsación larga</span>
                      </label>

                      {tapHoldOn && (
                        <div className="macro-panel">
                          <label className="field-stack">
                            <span className="field-label">Toque corto</span>
                            <select
                              value={tapCode}
                              onChange={(e) => setTapCode(e.target.value)}
                            >
                              <option value="disabled">Desactivada</option>
                              {KEYS.map((x) => (
                                <option key={x.id} value={String(x.id)}>
                                  {x.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field-stack">
                            <span className="field-label">Pulsación larga</span>
                            <select
                              value={holdCode}
                              onChange={(e) => setHoldCode(e.target.value)}
                            >
                              <option value="disabled">Desactivada</option>
                              {KEYS.map((x) => (
                                <option key={x.id} value={String(x.id)}>
                                  {x.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field-stack">
                            <span className="field-label">
                              Tiempo de pulsación larga ({tapHoldMs} ms)
                            </span>
                            <input
                              type="range"
                              min="80"
                              max="1000"
                              step="10"
                              value={tapHoldMs}
                              onChange={(e) => setTapHoldMs(Number(e.target.value))}
                            />
                          </label>
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() =>
                              assignMouse({
                                type: "taphold",
                                tap:
                                  tapCode === "disabled"
                                    ? { type: "disabled" }
                                    : { type: "key", code: Number(tapCode) },
                                hold:
                                  holdCode === "disabled"
                                    ? { type: "disabled" }
                                    : { type: "key", code: Number(holdCode) },
                                threshold_ms: Math.max(50, Math.min(5000, Number(tapHoldMs) || 220)),
                              })
                            }
                          >
                            Guardar toque / larga
                          </button>
                        </div>
                      )}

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
                          <MacroRecorder
                            steps={steps}
                            setSteps={setSteps}
                            stopSignal={emergencySeq}
                            onSave={(recorded) =>
                              assignMouse({ type: "macro", steps: recorded })
                            }
                          />
                        </div>
                      )}
                    </div>

                    <div className="prop-actions">
                      <button onClick={() => assignMouse({ type: "disabled" })}>
                        Desactivar botón
                      </button>
                      <button onClick={() => assignMouse(null)}>Restaurar botón</button>
                    </div>
                  </div>
                )}

                {error && (
                  <p className="error-banner" role="alert">
                    {error}
                  </p>
                )}
              </aside>
            </div>
          )}

          {/* Pestaña Juegos */}
          {tab === "juegos" && (
            <section className="panel-page">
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
            </section>
          )}

          {/* Pestaña Perfiles */}
          {tab === "perfiles" && (
            <section className="panel-page">
              <header className="stage-header-inline">
                <div>
                  <span className="stage-eyebrow">Gestión de perfiles</span>
                  <h1 className="stage-title">Perfiles</h1>
                </div>
                <div className="header-btn-group">
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: "none" }}
                    onChange={handleImportFile}
                  />
                  <button
                    className="btn-compact"
                    onClick={() => importInputRef.current?.click()}
                  >
                    Importar JSON
                  </button>
                  {hasMissingDefaults && (
                    <button
                      className="btn-compact"
                      onClick={() => runStoreCmd("restore_missing_defaults", {})}
                    >
                      Recuperar predeterminados
                    </button>
                  )}
                  <div className="create-profile-inline">
                    <input
                      value={name}
                      placeholder="Nuevo perfil"
                      onChange={(e) => setName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addProfile()}
                    />
                    <button className="btn-compact btn-primary" onClick={addProfile}>
                      Crear perfil
                    </button>
                  </div>
                </div>
              </header>

              <div className="profiles-grid">
                {profileNames.map((p) => {
                  const pMap = store.profiles[p] ?? {};
                  const pCount = Object.keys(pMap).length;
                  const pExes = store.profile_meta?.[p]?.exes ?? [];
                  const isActive = p === store.active;
                  const isDefault = Boolean(
                    store.profile_meta?.[p]?.preset_id || DEFAULT_PROFILE_NAMES.includes(p)
                  );
                  return (
                    <article
                      key={p}
                      className={`profile-card${isActive ? " on" : ""}`}
                      onClick={() => switchProfile(p)}
                    >
                      <div className="profile-card-head">
                        <img src={iconForProfile(p)} alt="" className="game-icon" />
                        <div className="profile-card-meta">
                          <h3>{p}</h3>
                          <span>
                            {pCount === 0
                              ? "Sin remapeos"
                              : pCount === 1
                              ? "1 tecla"
                              : `${pCount} teclas`}
                            {pExes.length > 0 ? ` · ${pExes.length} juegos` : ""}
                          </span>
                        </div>
                        {isActive && <span className="active-chip">Activo</span>}
                      </div>

                      {pExes.length > 0 && (
                        <div className="device-ifaces">
                          {pExes.map((exe) => (
                            <span key={exe} className="iface-chip">
                              {exe}
                            </span>
                          ))}
                        </div>
                      )}

                      <div
                        className="profile-card-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          className="btn-compact"
                          onClick={() => {
                            switchProfile(p);
                            const firstKbd = devices.find((d) => d.kind === "keyboard");
                            if (firstKbd) {
                              openDeviceEditor(firstKbd);
                            }
                          }}
                        >
                          Editar teclas
                        </button>
                        <button
                          className="btn-compact"
                          onClick={() => openRename(p)}
                        >
                          Renombrar
                        </button>
                        <button
                          className="btn-compact"
                          onClick={() => exportProfile(p)}
                        >
                          Exportar
                        </button>
                        <button
                          className="btn-compact"
                          onClick={() => {
                            switchProfile(p);
                            openDuplicate();
                          }}
                        >
                          Duplicar
                        </button>
                        <button
                          className="btn-compact"
                          disabled={!isDefault}
                          onClick={() => setDialog({ type: "restore", target: p })}
                        >
                          Restaurar
                        </button>
                        <button
                          className="btn-compact btn-compact-danger"
                          disabled={profileNames.length <= 1}
                          onClick={() => setDialog({ type: "delete", target: p })}
                        >
                          Eliminar
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="settings-card">
                <h2 className="section-title">
                  Teclas remapeadas en «{store.active}»
                </h2>
                {mappedCount === 0 ? (
                  <p className="device-status">
                    Este perfil no tiene teclas modificadas todavía.
                  </p>
                ) : (
                  <div className="bindings-list">
                    {Object.entries(map).map(([codeStr, action]) => {
                      const code = Number(codeStr);
                      return (
                        <div key={code} className="binding-row">
                          <strong>{nameOf(code)}</strong>
                          <span>→ {describeAction(action)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Pestaña Diagnóstico (Fase 1) */}
          {tab === "diagnostico" && (
            <Diagnostics
              lockNoticesEnabled={lockNoticesEnabled}
              onToggleLockNotices={setLockNoticesEnabled}
              onLockChange={setLockState}
            />
          )}

          {/* Pestaña Audio y captura (Fase 2) */}
          {tab === "audio" && <AudioPanel stopSignal={emergencySeq} />}

          {/* Pestaña En pantalla (Fase 3) */}
          {tab === "pantalla" && <ScreenPanel stopSignal={emergencySeq} />}

          {/* Pestaña Personalización (Fase 4) */}
          {tab === "personalizacion" && (
            <PersonalizationPanel store={store} games={games} />
          )}

          {/* Pestaña Ajustes */}
          {tab === "ajustes" && (
            <section className="panel-page">
              <header className="stage-header-inline">
                <div>
                  <span className="stage-eyebrow">Preferencias y guías</span>
                  <h1 className="stage-title">Ajustes</h1>
                </div>
              </header>

              <div className="settings-grid">
                <div className="settings-card">
                  <h2 className="section-title">Sesión y concentración</h2>
                  <label className="toggle-row">
                    <input
                      type="checkbox"
                      checked={focusMode}
                      onChange={(e) => {
                        const on = e.target.checked;
                        setFocusMode(on);
                        invoke("set_focus_block_win", { enabled: on }).catch(() => {});
                      }}
                    />
                    <span>Modo concentración (bloquear tecla Win y reducir avisos)</span>
                  </label>
                  <p className="device-status">
                    Apagado por defecto. Se desactiva automáticamente con el atajo de
                    emergencia (<code>Ctrl + Alt + Esc</code>).
                  </p>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-compact"
                      onClick={() => {
                        setSessionTimes({});
                        try {
                          localStorage.removeItem("orynth.sessionTimes");
                        } catch {
                          // ignore
                        }
                      }}
                    >
                      Borrar historial local ({Object.keys(sessionTimes).length})
                    </button>
                  </div>
                </div>

                <div className="settings-card">
                  <h2 className="section-title">Actualizaciones firmadas</h2>
                  <p className="device-status">
                    Versión actual: <strong>v{APP_VERSION}</strong>. Las actualizaciones se
                    verifican con firma criptográfica <em>minisign</em> desde GitHub Releases
                    y siempre te preguntan antes de instalar.
                  </p>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={updateBusy}
                      onClick={() => handleCheckUpdates(false)}
                    >
                      {updateBusy ? "Comprobando…" : "Buscar actualizaciones"}
                    </button>
                  </div>
                  {updateMsg && <p className="device-status">{updateMsg}</p>}
                </div>

                <div className="settings-card">
                  <h2 className="section-title">Vista de dispositivos</h2>
                  <div className="btn-row">
                    <button
                      type="button"
                      className={viewMode === "2.5d" ? "btn-primary" : ""}
                      onClick={() => {
                        setViewMode("2.5d");
                        try {
                          localStorage.setItem("orynth.viewMode", "2.5d");
                        } catch {
                          // ignore
                        }
                      }}
                    >
                      2.5D (Rápido)
                    </button>
                    <button
                      type="button"
                      className={viewMode === "3d" ? "btn-primary" : ""}
                      onClick={() => {
                        setViewMode("3d");
                        try {
                          localStorage.setItem("orynth.viewMode", "3d");
                        } catch {
                          // ignore
                        }
                      }}
                    >
                      3D (WebGL)
                    </button>
                  </div>
                  <p className="device-status">
                    La vista <strong>2.5D</strong> en CSS/SVG es la predeterminada (sin WebGL,
                    mínimo consumo de CPU/GPU). El motor 3D solo se carga si lo eliges aquí.
                  </p>
                </div>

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
                    <span>Activar animaciones de interfaz y modelos 3D</span>
                  </label>
                  <p className="device-status">
                    Activado por defecto e independiente del ajuste de animaciones de Windows.
                    No consume CPU/GPU cuando la ventana está oculta en la bandeja.
                  </p>
                  <button
                    className="btn-compact"
                    onClick={() => runStoreCmd("set_onboarding_done", { done: false })}
                  >
                    Ver guía inicial
                  </button>
                </div>

                <div className="settings-card">
                  <h2 className="section-title">Atajo de emergencia</h2>
                  <div className="hotkey-row">
                    <span className="hotkey-display">
                      {capturingEmergency
                        ? "Pulsa la nueva combinación…"
                        : formatHotkey(store.settings?.emergency_hotkey)}
                    </span>
                    <button
                      className={capturingEmergency ? "btn-danger" : "btn-primary"}
                      onClick={() => setCapturingEmergency(!capturingEmergency)}
                    >
                      {capturingEmergency ? "Cancelar" : "Cambiar atajo"}
                    </button>
                  </div>
                  {emergencyStatus.warning ? (
                    <p className="error-inline">{emergencyStatus.warning}</p>
                  ) : (
                    <p className="device-status">
                      Registrado con <code>RegisterHotKey</code>: funciona incluso si el
                      hook está pausado. Cancela macros en curso, suelta todas las teclas
                      y botones sintéticos y <strong>deja el remapeo pausado</strong> hasta
                      que lo reactives.
                    </p>
                  )}
                  <div className="btn-row">
                    <button
                      className="btn-danger"
                      onClick={() => invoke("trigger_emergency_stop")}
                    >
                      Detener todo ahora
                    </button>
                    {!hookStatus.enabled && !hookStatus.paused_for_game && (
                      <button
                        className="btn-primary"
                        onClick={() => invoke("set_enabled", { enabled: true })}
                      >
                        Reactivar remapeo
                      </button>
                    )}
                  </div>
                </div>

                <div className="settings-card">
                  <h2 className="section-title">Rueda de acciones</h2>
                  <div className="hotkey-row">
                    <span className="hotkey-display">
                      {capturingActionHotkey
                        ? "Pulsa la nueva combinación…"
                        : formatHotkey(store.settings?.action_wheel_hotkey)}
                    </span>
                    <button
                      className={capturingActionHotkey ? "btn-danger" : "btn-primary"}
                      onClick={() => setCapturingActionHotkey(!capturingActionHotkey)}
                    >
                      {capturingActionHotkey ? "Cancelar" : "Cambiar atajo"}
                    </button>
                  </div>
                  {actionWheelStatus.warning ? (
                    <p className="error-inline">{actionWheelStatus.warning}</p>
                  ) : (
                    <p className="device-status">
                      Rueda independiente para <strong>multimedia, programas y macros</strong>.
                      Los programas importados requieren confirmación antes de abrirse.
                    </p>
                  )}

                  <div className="bindings-list">
                    {(store.settings?.action_wheel ?? []).map((item) => (
                      <div key={item.id} className="binding-row">
                        <strong>
                          {item.label}
                          {!item.trusted && item.kind?.type === "program" ? " (Sin confirmar)" : ""}
                        </strong>
                        <div className="btn-row">
                          {!item.trusted && item.kind?.type === "program" && (
                            <button
                              className="btn-compact btn-primary"
                              onClick={() =>
                                invoke("confirm_and_run_program", { id: item.id })
                                  .then(setStore)
                                  .catch((e) => setError(String(e)))
                              }
                            >
                              Confiar
                            </button>
                          )}
                          <button
                            className="btn-compact"
                            onClick={() => {
                              const next = (store.settings?.action_wheel ?? []).filter(
                                (x) => x.id !== item.id
                              );
                              runStoreCmd("set_action_wheel", { items: next });
                            }}
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="btn-row" style={{ flexWrap: "wrap" }}>
                    <input
                      placeholder="Nombre (ej. Calculadora)"
                      value={newWheelLabel}
                      onChange={(e) => setNewWheelLabel(e.target.value)}
                    />
                    <select
                      value={newWheelType}
                      onChange={(e) => {
                        const t = e.target.value;
                        setNewWheelType(t);
                        setNewWheelValue(t === "media" ? "play_pause" : "");
                      }}
                    >
                      <option value="media">Multimedia</option>
                      <option value="program">Programa (.exe)</option>
                    </select>
                    {newWheelType === "media" ? (
                      <select
                        value={newWheelValue}
                        onChange={(e) => setNewWheelValue(e.target.value)}
                      >
                        <option value="volume_mute">Silenciar</option>
                        <option value="volume_down">Volumen -</option>
                        <option value="volume_up">Volumen +</option>
                        <option value="prev_track">Anterior</option>
                        <option value="play_pause">Play / Pausa</option>
                        <option value="next_track">Siguiente</option>
                      </select>
                    ) : (
                      <input
                        placeholder="Ruta ej. C:\Windows\System32\calc.exe"
                        value={newWheelValue}
                        onChange={(e) => setNewWheelValue(e.target.value)}
                      />
                    )}
                    <button
                      className="btn-compact btn-primary"
                      disabled={!newWheelLabel.trim() || !newWheelValue.trim()}
                      onClick={() => {
                        const current = store.settings?.action_wheel ?? [];
                        const item = {
                          id: `aw-${Date.now()}`,
                          label: newWheelLabel.trim(),
                          kind:
                            newWheelType === "media"
                              ? { type: "media", key: newWheelValue }
                              : { type: "program", path: newWheelValue.trim() },
                          trusted: true,
                        };
                        runStoreCmd("set_action_wheel", { items: [...current, item] });
                        setNewWheelLabel("");
                        if (newWheelType === "program") setNewWheelValue("");
                      }}
                    >
                      Añadir
                    </button>
                  </div>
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
            </section>
          )}
        </div>
      </div>
    </>
  );
}
