#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod devices;
mod emergency;
mod engine;
mod games;
mod hook;
mod icons;
mod pointer;
mod radial;
mod scan;

use engine::{Action, ActionWheelItem, ActionWheelKind, AutoSwitchState, Engine, MouseButton, Store};
use games::DetectedGame;
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::PathBuf,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

type Shared = Arc<Mutex<Engine>>;
type SharedAuto = Arc<Mutex<AutoSwitchState>>;
type SharedGames = Arc<Mutex<Vec<DetectedGame>>>;
type SharedPrompted = Arc<Mutex<HashSet<String>>>;
type SharedLoadWarning = Arc<Mutex<Option<String>>>;

#[derive(Clone, Default)]
struct DiagnosticState {
    /// true solo si Diagnóstico suspendió el remapeo (nunca pisa pausa de emergencia o manual).
    suspended_by_diag: bool,
}

type SharedDiag = Arc<Mutex<DiagnosticState>>;

fn acquire_single_instance() -> bool {
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
    #[link(name = "kernel32")]
    extern "system" {
        fn CreateMutexW(
            lp_mutex_attributes: *const std::ffi::c_void,
            b_initial_owner: i32,
            lp_name: *const u16,
        ) -> *mut std::ffi::c_void;
    }
    let name: Vec<u16> = "Local\\OrynthUtilitySingleInstanceMutex\0"
        .encode_utf16()
        .collect();
    unsafe {
        let handle = CreateMutexW(std::ptr::null(), 1, name.as_ptr());
        if handle.is_null() {
            return true; // No bloquear si Windows no permite crear el mutex
        }
        // Mantener el handle vivo durante toda la vida del proceso (sin CloseHandle)
        GetLastError() != ERROR_ALREADY_EXISTS
    }
}

/// Carga `profiles.json` sin sobrescribir jamás un archivo existente si no se puede leer o parsear.
fn load_store_safe(app: &AppHandle) -> (Store, Option<String>) {
    let path = match file(app) {
        Ok(p) => p,
        Err(e) => {
            return (
                Store::default(),
                Some(format!("No se pudo acceder a la carpeta de configuración: {e}")),
            );
        }
    };

    if !path.exists() {
        let store = Store::default();
        if let Ok(json) = serde_json::to_string_pretty(&store) {
            let _ = fs::write(&path, json);
        }
        return (store, None);
    }

    let raw = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) => {
            return (
                Store::default(),
                Some(format!(
                    "No se pudo leer profiles.json ({e}). Se conservó tu archivo intacto; no se sobrescribirá."
                )),
            );
        }
    };

    let mut store: Store = match serde_json::from_str(&raw) {
        Ok(s) => s,
        Err(e) => {
            return (
                Store::default(),
                Some(format!(
                    "profiles.json está dañado o tiene formato inválido ({e}). Se conservó tu archivo intacto; no se sobrescribirá."
                )),
            );
        }
    };

    if store.ensure_defaults() {
        if let Ok(json) = serde_json::to_string_pretty(&store) {
            let _ = fs::write(&path, json);
        }
    }
    (store, None)
}

#[derive(Clone, Serialize)]
struct HookStatus {
    installed: bool,
    enabled: bool,
    paused_for_game: Option<String>,
}

#[derive(Clone, Serialize)]
struct ProfileSwitched {
    profile: String,
    reason: String,
}

#[derive(Clone, Serialize)]
struct UnknownFullscreenEvent {
    exe_name: String,
    exe_path: String,
    icon: Option<String>,
}

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("profiles.json"))
}

#[derive(Clone, Serialize)]
struct EmergencyStopEvent {
    reason: String,
    released_count: u32,
}

#[derive(Clone, Serialize)]
struct ProgramConfirmEvent {
    id: String,
    label: String,
    path: String,
}

pub fn apply_emergency_pause(app: &AppHandle, reason: &str) -> u32 {
    radial::force_cancel();
    let released_synth = hook::emergency_stop();
    let cleared_held = {
        let state = app.state::<Shared>();
        let mut e = state.lock().unwrap();
        let c = e.clear_held() as u32;
        e.enabled = false;
        c
    };
    hook::set_installed(false);
    refresh(app);
    emit_hook_status(app);
    let total = released_synth.max(cleared_held);
    let _ = app.emit(
        "emergency-stop",
        EmergencyStopEvent {
            reason: reason.to_string(),
            released_count: total,
        },
    );
    total
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let (store, enabled, paused_exe) = {
        let state = app.state::<Shared>();
        let e = state.lock().unwrap();
        (e.store.clone(), e.enabled, e.active_game_exe.clone())
    };
    let auto = app.autolaunch().is_enabled().unwrap_or(false);
    let m = Menu::new(app)?;
    m.append(&MenuItem::with_id(app, "open", "Abrir Orynth", true, None::<&str>)?)?;
    let toggle_label = if let Some(ref exe) = paused_exe {
        format!("Remapeo pausado ({exe})")
    } else {
        "Remapeo activo".to_string()
    };
    m.append(&CheckMenuItem::with_id(app, "toggle", toggle_label, true, enabled && paused_exe.is_none(), None::<&str>)?)?;
    for name in store.profiles.keys() {
        let label = format!("Perfil: {name}");
        m.append(&CheckMenuItem::with_id(
            app,
            format!("p:{name}"),
            label,
            true,
            *name == store.active,
            None::<&str>,
        )?)?;
    }
    m.append(&CheckMenuItem::with_id(app, "auto", "Iniciar con Windows", true, auto, None::<&str>)?)?;
    m.append(&MenuItem::with_id(
        app,
        "emergency",
        "Detener todo (emergencia)",
        true,
        None::<&str>,
    )?)?;
    m.append(&MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?)?;
    Ok(m)
}

fn refresh(app: &AppHandle) {
    if let (Some(tray), Ok(m)) = (app.tray_by_id("main"), menu(app)) {
        let _ = tray.set_menu(Some(m));
    }
}

fn emit_hook_status(app: &AppHandle) {
    let (enabled, paused) = {
        let state = app.state::<Shared>();
        let e = state.lock().unwrap();
        (e.enabled, e.active_game_exe.clone())
    };
    let _ = app.emit(
        "hook-status",
        HookStatus {
            installed: hook::is_installed(),
            enabled,
            paused_for_game: paused,
        },
    );
}

fn persist(app: &AppHandle, store: Store) -> Result<(), String> {
    if let Some(warn) = app.try_state::<SharedLoadWarning>() {
        if let Some(msg) = warn.lock().unwrap().clone() {
            return Err(format!(
                "Guardado bloqueado para proteger tu archivo: {msg}"
            ));
        }
    }
    let json = serde_json::to_string_pretty(&store).map_err(|e| e.to_string())?;
    fs::write(file(app)?, json).map_err(|e| e.to_string())?;
    app.state::<Shared>().lock().unwrap().store = store;
    refresh(app);
    Ok(())
}

fn mutate_store<F>(app: &AppHandle, f: F) -> Result<Store, String>
where
    F: FnOnce(&mut Store) -> Result<(), String>,
{
    let mut store = app.state::<Shared>().lock().unwrap().store.clone();
    f(&mut store)?;
    persist(app, store.clone())?;
    let _ = app.emit("store", store.clone());
    Ok(store)
}

#[tauri::command]
fn get_store(engine: State<Shared>) -> Store {
    engine.lock().unwrap().store.clone()
}

#[tauri::command]
fn get_load_warning(warning: State<SharedLoadWarning>) -> Option<String> {
    warning.lock().unwrap().clone()
}

#[tauri::command]
fn save_store(app: AppHandle, store: Store) -> Result<(), String> {
    let prev_active = app.state::<Shared>().lock().unwrap().store.active.clone();
    let mut next = store;
    next.ensure_defaults();
    let active_changed = next.active != prev_active;
    if active_changed {
        app.state::<SharedAuto>().lock().unwrap().on_manual_switch();
    }
    persist(&app, next.clone())?;
    let _ = app.emit("store", next.clone());
    if active_changed {
        let _ = app.emit(
            "profile-switched",
            ProfileSwitched {
                profile: next.active,
                reason: "manual".into(),
            },
        );
    }
    Ok(())
}

#[tauri::command]
fn select_profile(app: AppHandle, name: String, reason: Option<String>) -> Result<Store, String> {
    let store = mutate_store(&app, |s| {
        if !s.profiles.contains_key(&name) {
            return Err(format!("No existe el perfil «{name}»."));
        }
        s.active = name.clone();
        Ok(())
    })?;
    app.state::<SharedAuto>().lock().unwrap().on_manual_switch();
    let _ = app.emit(
        "profile-switched",
        ProfileSwitched {
            profile: name,
            reason: reason.unwrap_or_else(|| "manual".into()),
        },
    );
    Ok(store)
}

#[tauri::command]
fn duplicate_profile(app: AppHandle, source: String, new_name: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.duplicate_profile(&source, &new_name))
}

#[tauri::command]
fn rename_profile(app: AppHandle, old_name: String, new_name: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.rename_profile(&old_name, &new_name))
}

#[tauri::command]
fn export_profile(engine: State<Shared>, name: String) -> Result<String, String> {
    engine.lock().unwrap().store.export_profile(&name)
}

#[derive(Clone, Serialize)]
struct ImportResult {
    name: String,
    store: Store,
}

#[tauri::command]
fn import_profile(app: AppHandle, json: String) -> Result<ImportResult, String> {
    let mut imported_name = String::new();
    let store = mutate_store(&app, |s| {
        imported_name = s.import_profile(&json)?;
        Ok(())
    })?;
    Ok(ImportResult {
        name: imported_name,
        store,
    })
}

#[tauri::command]
fn delete_profile(app: AppHandle, name: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.delete_profile(&name))
}

#[tauri::command]
fn restore_default_profile(app: AppHandle, name: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.restore_default_profile(&name))
}

#[tauri::command]
fn restore_missing_defaults(app: AppHandle) -> Result<Store, String> {
    mutate_store(&app, |s| {
        s.restore_missing_defaults();
        Ok(())
    })
}

#[tauri::command]
fn set_profile_exes(app: AppHandle, name: String, exes: Vec<String>) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_profile_exes(&name, exes))
}

#[tauri::command]
fn assign_exe_to_profile(
    app: AppHandle,
    exe: String,
    profile: Option<String>,
) -> Result<Store, String> {
    mutate_store(&app, |s| s.assign_exe_to_profile(&exe, profile.as_deref()))
}

#[tauri::command]
fn set_game_paused(app: AppHandle, exe: String, paused: bool) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_game_paused(&exe, paused))
}

#[tauri::command]
fn set_game_custom(app: AppHandle, exe: String, custom: bool) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_game_custom(&exe, custom))
}

#[tauri::command]
fn set_game_ignored(app: AppHandle, exe: String, ignored: bool) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_game_ignored(&exe, ignored))
}

#[tauri::command]
fn set_auto_switch(app: AppHandle, enabled: bool) -> Result<Store, String> {
    mutate_store(&app, |s| {
        s.settings.auto_switch = enabled;
        Ok(())
    })
}

#[tauri::command]
fn set_animations_enabled(app: AppHandle, enabled: bool) -> Result<Store, String> {
    mutate_store(&app, |s| {
        s.settings.animations_enabled = enabled;
        Ok(())
    })
}

#[tauri::command]
fn set_radial_hotkey(app: AppHandle, codes: Vec<u16>) -> Result<Store, String> {
    let store = mutate_store(&app, |s| {
        s.settings.radial_hotkey = codes.clone();
        Ok(())
    })?;
    radial::update_hotkey(codes);
    Ok(store)
}

#[tauri::command]
fn get_radial_status() -> radial::RadialStatus {
    radial::current_status()
}

#[tauri::command]
fn set_action_wheel_hotkey(app: AppHandle, codes: Vec<u16>) -> Result<Store, String> {
    let store = mutate_store(&app, |s| {
        s.settings.action_wheel_hotkey = codes.clone();
        Ok(())
    })?;
    radial::update_actions_hotkey(codes);
    Ok(store)
}

#[tauri::command]
fn get_action_wheel_status() -> radial::RadialStatus {
    radial::current_actions_status()
}

#[tauri::command]
fn set_action_wheel(app: AppHandle, items: Vec<ActionWheelItem>) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_action_wheel(items))
}

#[tauri::command]
fn execute_action_wheel_item(app: AppHandle, id: String) -> Result<bool, String> {
    let item = {
        let state = app.state::<Shared>();
        let e = state.lock().unwrap();
        e.store
            .settings
            .action_wheel
            .iter()
            .find(|x| x.id == id)
            .cloned()
    }
    .ok_or_else(|| "No se encontró esa acción en la rueda.".to_string())?;

    match item.kind {
        ActionWheelKind::Media { key } => {
            hook::trigger_media(key);
            Ok(true)
        }
        ActionWheelKind::Macro { steps } => {
            hook::trigger_macro(steps);
            Ok(true)
        }
        ActionWheelKind::Program { path } => {
            if !item.trusted {
                let _ = app.emit(
                    "program-confirm-required",
                    ProgramConfirmEvent {
                        id: item.id,
                        label: item.label,
                        path,
                    },
                );
                return Ok(false);
            }
            std::process::Command::new(&path)
                .spawn()
                .map_err(|e| format!("No se pudo abrir «{path}»: {e}"))?;
            Ok(true)
        }
    }
}

#[tauri::command]
fn confirm_and_run_program(app: AppHandle, id: String) -> Result<Store, String> {
    let mut path_opt = None;
    let store = mutate_store(&app, |s| {
        path_opt = s.trust_action_wheel_item(&id)?;
        Ok(())
    })?;
    if let Some(path) = path_opt {
        std::process::Command::new(&path)
            .spawn()
            .map_err(|e| format!("No se pudo abrir «{path}»: {e}"))?;
    }
    Ok(store)
}

#[tauri::command]
fn set_emergency_hotkey(app: AppHandle, codes: Vec<u16>) -> Result<Store, String> {
    let store = mutate_store(&app, |s| {
        s.settings.emergency_hotkey = codes.clone();
        Ok(())
    })?;
    emergency::update_hotkey(codes);
    Ok(store)
}

#[tauri::command]
fn get_emergency_status() -> emergency::EmergencyStatus {
    emergency::current_status()
}

#[tauri::command]
fn trigger_emergency_stop(app: AppHandle) -> u32 {
    apply_emergency_pause(&app, "manual")
}

#[tauri::command]
fn get_hook_status(engine: State<Shared>) -> HookStatus {
    let e = engine.lock().unwrap();
    HookStatus {
        installed: hook::is_installed(),
        enabled: e.enabled,
        paused_for_game: e.active_game_exe.clone(),
    }
}

#[tauri::command]
fn get_preset_icons() -> HashMap<String, String> {
    icons::preset_icons()
}

#[tauri::command]
fn detect_games(cache: State<SharedGames>) -> Vec<DetectedGame> {
    let list = cache.lock().unwrap().clone();
    if !list.is_empty() {
        return list;
    }
    let found = games::detect_all_games();
    *cache.lock().unwrap() = found.clone();
    found
}

#[tauri::command]
fn refresh_games(cache: State<SharedGames>) -> Vec<DetectedGame> {
    let found = games::detect_all_games();
    *cache.lock().unwrap() = found.clone();
    found
}

#[tauri::command]
fn list_open_windows() -> Vec<games::OpenWindowInfo> {
    games::list_open_windows()
}

#[tauri::command]
fn started_hidden() -> bool {
    std::env::args().any(|a| a == "--hidden")
}

#[tauri::command]
fn list_keyboards() -> Vec<String> {
    devices::keyboards()
}

#[tauri::command]
fn list_devices() -> Vec<devices::ConnectedDevice> {
    devices::list_devices()
}

#[tauri::command]
fn set_device_alias(app: AppHandle, device_id: String, alias: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_device_alias(&device_id, &alias))
}

#[tauri::command]
fn set_device_layout(app: AppHandle, device_id: String, layout_id: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_device_layout(&device_id, &layout_id))
}

#[tauri::command]
fn set_onboarding_done(app: AppHandle, done: bool) -> Result<Store, String> {
    mutate_store(&app, |s| {
        s.set_onboarding_done(done);
        Ok(())
    })
}

#[tauri::command]
fn set_mouse_action(
    app: AppHandle,
    profile: String,
    button: MouseButton,
    action: Option<Action>,
) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_mouse_action(&profile, button, action))
}

#[tauri::command]
fn get_pointer_state(ptr: State<pointer::SharedPointer>) -> pointer::PointerState {
    ptr.lock().unwrap().state()
}

#[tauri::command]
fn set_pointer_speed(
    ptr: State<pointer::SharedPointer>,
    speed: u32,
) -> Result<pointer::PointerState, String> {
    ptr.lock().unwrap().set_speed(speed)
}

#[tauri::command]
fn set_pointer_precision(
    ptr: State<pointer::SharedPointer>,
    enabled: bool,
) -> Result<pointer::PointerState, String> {
    ptr.lock().unwrap().set_precision(enabled)
}

#[tauri::command]
fn restore_pointer(ptr: State<pointer::SharedPointer>) -> pointer::PointerState {
    ptr.lock().unwrap().restore()
}

/// Devuelve el estado anterior.
#[tauri::command]
fn set_enabled(app: AppHandle, enabled: bool) -> bool {
    let (old, paused_for_game) = {
        let state = app.state::<Shared>();
        let mut e = state.lock().unwrap();
        let old = std::mem::replace(&mut e.enabled, enabled);
        (old, e.paused_for_game)
    };
    if !paused_for_game {
        hook::set_installed(enabled);
    }
    refresh(&app);
    emit_hook_status(&app);
    old
}

/// Entra o sale del modo diagnóstico: siempre suelta todas las teclas/botones sintéticos
/// y solo reactiva el remapeo si FUE Diagnóstico quien lo suspendió (nunca tras emergencia).
#[tauri::command]
fn set_focus_block_win(enabled: bool) {
    hook::set_focus_block_win(enabled);
}

#[tauri::command]
fn trigger_capture_action(action: String) -> Result<(), String> {
    match action.as_str() {
        "win_clip" => hook::trigger_combo(&[0x15b, 0x38, 0x22]),       // Win + Alt + G
        "win_screenshot" => hook::trigger_combo(&[0x15b, 0x38, 0x137]), // Win + Alt + Impr Pant
        "win_record" => hook::trigger_combo(&[0x15b, 0x38, 0x13]),      // Win + Alt + R
        "obs_record" => hook::trigger_combo(&[0x1d, 0x2a, 0x3c]),       // Ctrl + Shift + F2
        "obs_replay" => hook::trigger_combo(&[0x1d, 0x2a, 0x3d]),       // Ctrl + Shift + F3
        "mic_mute" => hook::trigger_combo(&[0x1d, 0x2a, 0x32]),         // Ctrl + Shift + M
        "volume_mixer" => {
            std::process::Command::new("sndvol.exe")
                .spawn()
                .map_err(|e| format!("No se pudo abrir el mezclador de Windows: {e}"))?;
        }
        other => return Err(format!("Acción de captura desconocida: {other}")),
    }
    Ok(())
}

#[tauri::command]
fn set_diagnostic_mode(app: AppHandle, active: bool) -> bool {
    let _ = hook::emergency_stop();
    let (was_enabled, paused_for_game) = {
        let state = app.state::<Shared>();
        let mut e = state.lock().unwrap();
        let _ = e.clear_held();
        (e.enabled, e.paused_for_game)
    };

    let diag = app.state::<SharedDiag>();
    let mut d = diag.lock().unwrap();
    if active {
        if was_enabled && !paused_for_game && !d.suspended_by_diag {
            d.suspended_by_diag = true;
            hook::set_installed(false);
            let _ = app.emit(
                "hook-status",
                HookStatus {
                    installed: false,
                    enabled: false,
                    paused_for_game: None,
                },
            );
        }
        return d.suspended_by_diag;
    }

    if d.suspended_by_diag {
        d.suspended_by_diag = false;
        let still_enabled = app.state::<Shared>().lock().unwrap().enabled;
        if still_enabled && !paused_for_game {
            hook::set_installed(true);
            emit_hook_status(&app);
            return true;
        }
    }
    emit_hook_status(&app);
    false
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit("window-shown", ());
    }
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show(app),
        "emergency" => {
            apply_emergency_pause(app, "bandeja");
        }
        "quit" => {
            pointer::restore_on_exit(app);
            app.exit(0);
        }
        "toggle" => {
            let (now_enabled, paused) = {
                let state = app.state::<Shared>();
                let mut e = state.lock().unwrap();
                e.enabled = !e.enabled;
                (e.enabled, e.paused_for_game)
            };
            if !paused {
                hook::set_installed(now_enabled);
            }
            refresh(app);
            emit_hook_status(app);
        }
        "auto" => {
            let auto = app.autolaunch();
            let result = if auto.is_enabled().unwrap_or(false) {
                auto.disable()
            } else {
                auto.enable()
            };
            if let Err(e) = result {
                eprintln!("Autoinicio: {e}");
            }
            refresh(app);
        }
        _ => {
            if let Some(name) = id.strip_prefix("p:") {
                let _ = select_profile(app.clone(), name.to_string(), Some("bandeja".into()));
            }
        }
    }
}

fn start_game_monitor(
    app: AppHandle,
    engine: Shared,
    auto_state: SharedAuto,
    games_cache: SharedGames,
    prompted: SharedPrompted,
) {
    thread::spawn(move || {
        // Detección inicial de launchers en segundo plano (sin bloquear el arranque de la UI)
        let initial = games::detect_all_games();
        *games_cache.lock().unwrap() = initial.clone();
        let _ = app.emit("games-updated", initial);

        let mut last_paused_flag = false;
        loop {
            thread::sleep(Duration::from_millis(450));
            let Some((_, exe_name, exe_path, is_fullscreen)) = games::foreground_window_info()
            else {
                continue;
            };

            let (store, enabled) = {
                let e = engine.lock().unwrap();
                (e.store.clone(), e.enabled)
            };

            let is_ignored = store
                .settings
                .ignored_game_exes
                .iter()
                .any(|x| x == &exe_name);
            let is_custom = store
                .settings
                .custom_game_exes
                .iter()
                .any(|x| x == &exe_name);

            // Coincidencia por carpeta de instalación en los launchers detectados
            let matched_game = if is_ignored {
                None
            } else {
                games_cache
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|g| {
                        let g_ignored = g
                            .exe_name
                            .as_deref()
                            .map(|n| store.settings.ignored_game_exes.iter().any(|x| x == n))
                            .unwrap_or(false);
                        !g_ignored && games::exe_matches_install_dir(&exe_path, &g.install_dir)
                    })
                    .cloned()
            };

            // Preguntar una sola vez si hay un programa a pantalla completa no reconocido
            if matched_game.is_none()
                && !is_custom
                && !is_ignored
                && is_fullscreen
                && !games::is_known_non_game(&exe_name)
                && prompted.lock().unwrap().insert(exe_name.clone())
            {
                let icon = icons::extract_exe_icon(&exe_path);
                let _ = app.emit(
                    "unknown-fullscreen",
                    UnknownFullscreenEvent {
                        exe_name: exe_name.clone(),
                        exe_path: exe_path.clone(),
                        icon,
                    },
                );
            }

            let game_key = if let Some(ref g) = matched_game {
                Some(g.id.clone())
            } else if is_custom {
                Some(format!("custom:{exe_name}"))
            } else {
                None
            };

            // Pausa real del hook (por anticheat), configurada por juego (.exe)
            let should_pause = game_key.is_some()
                && (store.is_game_paused(&exe_name)
                    || matched_game
                        .as_ref()
                        .and_then(|g| g.exe_name.as_deref())
                        .map(|n| store.is_game_paused(n))
                        .unwrap_or(false));

            if should_pause != last_paused_flag {
                last_paused_flag = should_pause;
                {
                    let mut e = engine.lock().unwrap();
                    e.paused_for_game = should_pause;
                    e.active_game_exe = if should_pause {
                        Some(exe_name.clone())
                    } else {
                        None
                    };
                }
                if should_pause {
                    hook::set_installed(false);
                } else if enabled {
                    hook::set_installed(true);
                }
                refresh(&app);
                emit_hook_status(&app);
            }

            // Determinar perfil asociado al juego (por .exe actual o por exe representativo de la carpeta)
            let mapped_profile = if game_key.is_some() {
                store.profile_for_exe(&exe_name).or_else(|| {
                    matched_game
                        .as_ref()
                        .and_then(|g| g.exe_name.as_deref())
                        .and_then(|n| store.profile_for_exe(n))
                })
            } else {
                None
            };

            let switch_target = auto_state.lock().unwrap().on_foreground_game(
                &store.active,
                store.settings.auto_switch,
                game_key.as_deref(),
                mapped_profile.as_deref(),
            );

            if let Some(target) = switch_target {
                if store.profiles.contains_key(&target) {
                    let mut next = store.clone();
                    next.active = target.clone();
                    if persist(&app, next.clone()).is_ok() {
                        let _ = app.emit("store", next);
                        let reason = if let Some(ref g) = matched_game {
                            format!("auto:{}", g.name)
                        } else if game_key.is_some() {
                            format!("auto:{exe_name}")
                        } else {
                            "return".into()
                        };
                        let _ = app.emit(
                            "profile-switched",
                            ProfileSwitched {
                                profile: target,
                                reason,
                            },
                        );
                    }
                }
            }
        }
    });
}

fn main() {
    if !acquire_single_instance() {
        return;
    }

    // Registrar TODOS los estados en tauri::Builder ANTES de setup() y de crear ventanas,
    // para que ningún comando IPC (p. ej. get_store) pueda ejecutarse sin estado gestionado.
    let engine: Shared = Arc::new(Mutex::new(Engine::new(Store::default())));
    let auto_state: SharedAuto = Arc::new(Mutex::new(AutoSwitchState::default()));
    let games_cache: SharedGames = Arc::new(Mutex::new(Vec::new()));
    let prompted: SharedPrompted = Arc::new(Mutex::new(HashSet::new()));
    let warning_state: SharedLoadWarning = Arc::new(Mutex::new(None));
    let diag_state: SharedDiag = Arc::new(Mutex::new(DiagnosticState::default()));
    let ptr_mgr: pointer::SharedPointer = Arc::new(Mutex::new(pointer::PointerManager::init(
        PathBuf::from("pointer_backup.json"),
    )));

    let engine_setup = engine.clone();
    let auto_setup = auto_state.clone();
    let games_setup = games_cache.clone();
    let prompted_setup = prompted.clone();
    let warning_setup = warning_state.clone();
    let ptr_setup = ptr_mgr.clone();

    tauri::Builder::default()
        .manage(engine)
        .manage(auto_state)
        .manage(games_cache)
        .manage(prompted)
        .manage(warning_state)
        .manage(diag_state)
        .manage(ptr_mgr)
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            get_store,
            get_load_warning,
            save_store,
            select_profile,
            duplicate_profile,
            rename_profile,
            export_profile,
            import_profile,
            delete_profile,
            restore_default_profile,
            restore_missing_defaults,
            set_profile_exes,
            assign_exe_to_profile,
            set_game_paused,
            set_game_custom,
            set_game_ignored,
            set_auto_switch,
            set_animations_enabled,
            set_radial_hotkey,
            get_radial_status,
            set_action_wheel_hotkey,
            get_action_wheel_status,
            set_action_wheel,
            execute_action_wheel_item,
            confirm_and_run_program,
            set_emergency_hotkey,
            get_emergency_status,
            trigger_emergency_stop,
            get_hook_status,
            get_preset_icons,
            detect_games,
            refresh_games,
            list_open_windows,
            started_hidden,
            list_keyboards,
            list_devices,
            set_device_alias,
            set_device_layout,
            set_onboarding_done,
            set_mouse_action,
            get_pointer_state,
            set_pointer_speed,
            set_pointer_precision,
            restore_pointer,
            set_enabled,
            set_diagnostic_mode,
            set_focus_block_win,
            trigger_capture_action,
            scan::start_scan,
            scan::stop_scan
        ])
        .setup(move |app| {
            let (store, load_warning) = load_store_safe(app.handle());
            let initial_hotkey = store.settings.radial_hotkey.clone();
            let initial_actions_hotkey = store.settings.action_wheel_hotkey.clone();
            let initial_emergency_hotkey = store.settings.emergency_hotkey.clone();

            {
                let mut e = engine_setup.lock().unwrap();
                e.store = store;
            }
            {
                let mut w = warning_setup.lock().unwrap();
                *w = load_warning;
            }
            let ptr_path = pointer::backup_file_path(app.handle())
                .unwrap_or_else(|_| PathBuf::from("pointer_backup.json"));
            {
                let mut p = ptr_setup.lock().unwrap();
                *p = pointer::PointerManager::init(ptr_path);
            }

            hook::start(engine_setup.clone());
            devices::start_hotplug_monitor(app.handle().clone());
            radial::start(app.handle().clone(), initial_hotkey, initial_actions_hotkey);
            emergency::start(app.handle().clone(), initial_emergency_hotkey);
            start_game_monitor(
                app.handle().clone(),
                engine_setup,
                auto_setup,
                games_setup,
                prompted_setup,
            );

            TrayIconBuilder::with_id("main")
                .icon(tauri::include_image!("icons/tray.png"))
                .menu(&menu(app.handle())?)
                .on_menu_event(|app, e| on_menu(app, e.id.as_ref()))
                .build(app)?;
            if !std::env::args().any(|a| a == "--hidden") {
                show(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close(); // cerrar = quedarse en la bandeja
                    let _ = window.hide();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error al iniciar Orynth")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                pointer::restore_on_exit(app_handle);
            }
        });
}
