#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod devices;
mod engine;
mod hook;
mod scan;

use engine::{Engine, Store};
use std::{fs, path::PathBuf, sync::{Arc, Mutex}};
use tauri::{menu::{CheckMenuItem, Menu, MenuItem}, tray::TrayIconBuilder, AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};

type Shared = Arc<Mutex<Engine>>;

fn file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("profiles.json"))
}

#[tauri::command]
fn get_store(engine: State<Shared>) -> Store {
    engine.lock().unwrap().store.clone()
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let (store, enabled) = {
        let state = app.state::<Shared>();
        let e = state.lock().unwrap();
        (e.store.clone(), e.enabled)
    };
    let auto = app.autolaunch().is_enabled().unwrap_or(false);
    let m = Menu::new(app)?;
    m.append(&MenuItem::with_id(app, "open", "Abrir Orynth", true, None::<&str>)?)?;
    m.append(&CheckMenuItem::with_id(app, "toggle", "Remapeo activo", true, enabled, None::<&str>)?)?;
    for name in store.profiles.keys() {
        let label = format!("Perfil: {name}");
        m.append(&CheckMenuItem::with_id(app, format!("p:{name}"), label, true, *name == store.active, None::<&str>)?)?;
    }
    m.append(&CheckMenuItem::with_id(app, "auto", "Iniciar con Windows", true, auto, None::<&str>)?)?;
    m.append(&MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?)?;
    Ok(m)
}

fn refresh(app: &AppHandle) {
    if let (Some(tray), Ok(m)) = (app.tray_by_id("main"), menu(app)) {
        let _ = tray.set_menu(Some(m));
    }
}

fn persist(app: &AppHandle, store: Store) -> Result<(), String> {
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
    Ok(store)
}

#[tauri::command]
fn save_store(app: AppHandle, store: Store) -> Result<(), String> {
    let mut next = store;
    next.ensure_defaults();
    persist(&app, next)
}

#[tauri::command]
fn duplicate_profile(app: AppHandle, source: String, new_name: String) -> Result<Store, String> {
    mutate_store(&app, |s| s.duplicate_profile(&source, &new_name))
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
fn set_game_paused(app: AppHandle, exe: String, paused: bool) -> Result<Store, String> {
    mutate_store(&app, |s| s.set_game_paused(&exe, paused))
}

#[tauri::command]
fn started_hidden() -> bool {
    std::env::args().any(|a| a == "--hidden")
}

#[tauri::command]
fn list_keyboards() -> Vec<String> {
    devices::keyboards()
}

/// Devuelve el estado anterior.
#[tauri::command]
fn set_enabled(app: AppHandle, enabled: bool) -> bool {
    let old = std::mem::replace(&mut app.state::<Shared>().lock().unwrap().enabled, enabled);
    refresh(&app);
    old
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
        "quit" => app.exit(0),
        "toggle" => {
            {
                let state = app.state::<Shared>();
                let mut e = state.lock().unwrap();
                e.enabled = !e.enabled;
            }
            refresh(app);
        }
        "auto" => {
            let auto = app.autolaunch();
            let result = if auto.is_enabled().unwrap_or(false) { auto.disable() } else { auto.enable() };
            if let Err(e) = result { eprintln!("Autoinicio: {e}"); }
            refresh(app);
        }
        _ => if let Some(name) = id.strip_prefix("p:") {
            let mut store = app.state::<Shared>().lock().unwrap().store.clone();
            store.active = name.to_string();
            if persist(app, store.clone()).is_ok() {
                let _ = app.emit("store", store);
            }
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .invoke_handler(tauri::generate_handler![
            get_store,
            save_store,
            duplicate_profile,
            delete_profile,
            restore_default_profile,
            restore_missing_defaults,
            set_profile_exes,
            set_game_paused,
            started_hidden,
            list_keyboards,
            set_enabled,
            scan::start_scan,
            scan::stop_scan
        ])
        .setup(|app| {
            let mut store: Store = file(app.handle()).ok()
                .and_then(|p| fs::read_to_string(p).ok())
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let upgraded = store.ensure_defaults();
            if upgraded {
                if let Ok(path) = file(app.handle()) {
                    if let Ok(json) = serde_json::to_string_pretty(&store) {
                        let _ = fs::write(path, json);
                    }
                }
            }
            let engine: Shared = Arc::new(Mutex::new(Engine::new(store)));
            app.manage(engine.clone());
            hook::start(engine);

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
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close(); // cerrar = quedarse en la bandeja
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar Orynth");
}
