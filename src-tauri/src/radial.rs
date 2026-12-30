//! Selector circular de perfiles mediante `RegisterHotKey` (independiente del hook)
//! y apertura por botón/tecla (`Action::Radial`). No roba el foco al juego (`SW_SHOWNOACTIVATE`).
use serde::Serialize;
use std::{
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Mutex, OnceLock,
    },
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};
use windows_sys::Win32::{
    Foundation::{HWND, POINT},
    Graphics::Gdi::{GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST},
    System::Threading::GetCurrentThreadId,
    UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, MapVirtualKeyW, RegisterHotKey, UnregisterHotKey, MAPVK_VSC_TO_VK_EX,
            MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN, VK_ESCAPE, VK_LBUTTON,
        },
        WindowsAndMessaging::{
            GetCursorPos, GetMessageW, PeekMessageW, PostThreadMessageW, ShowWindow, MSG,
            PM_NOREMOVE, SW_HIDE, SW_SHOWNOACTIVATE, WM_APP, WM_HOTKEY,
        },
    },
};

const HOTKEY_ID: i32 = 0x4F52;
const ACTIONS_HOTKEY_ID: i32 = 0x4F41; // "OA"
const WM_ORYN_REBIND: u32 = WM_APP + 21;
const WM_ORYN_OPEN_HOLD: u32 = WM_APP + 22;
const WM_ORYN_OPEN_IMPULSE: u32 = WM_APP + 23;
const WM_ORYN_REBIND_ACTIONS: u32 = WM_APP + 24;

static THREAD_ID: AtomicU32 = AtomicU32::new(0);
static ACTIVE_OPEN: AtomicBool = AtomicBool::new(false);
static HOLD_TRIGGER_DOWN: AtomicBool = AtomicBool::new(false);
static IMPULSE_CONFIRM: AtomicBool = AtomicBool::new(false);
static IMPULSE_CANCEL: AtomicBool = AtomicBool::new(false);
static PENDING_HOTKEY: OnceLock<Mutex<Vec<u16>>> = OnceLock::new();
static PENDING_ACTIONS_HOTKEY: OnceLock<Mutex<Vec<u16>>> = OnceLock::new();
static STATUS: OnceLock<Mutex<RadialStatus>> = OnceLock::new();
static ACTIONS_STATUS: OnceLock<Mutex<RadialStatus>> = OnceLock::new();

#[derive(Clone, Debug, Serialize)]
struct RadialOpenPayload {
    mode: String,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct RadialStatus {
    pub registered: bool,
    pub hotkey: Vec<u16>,
    pub warning: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
struct RadialCursorPayload {
    dx: i32,
    dy: i32,
}

fn status_cell() -> &'static Mutex<RadialStatus> {
    STATUS.get_or_init(|| Mutex::new(RadialStatus::default()))
}

fn actions_status_cell() -> &'static Mutex<RadialStatus> {
    ACTIONS_STATUS.get_or_init(|| Mutex::new(RadialStatus::default()))
}

fn hotkey_cell() -> &'static Mutex<Vec<u16>> {
    PENDING_HOTKEY.get_or_init(|| Mutex::new(vec![0x1d, 0x38, 0x39]))
}

fn actions_hotkey_cell() -> &'static Mutex<Vec<u16>> {
    PENDING_ACTIONS_HOTKEY.get_or_init(|| Mutex::new(vec![0x1d, 0x38, 0x1e]))
}

pub fn current_status() -> RadialStatus {
    status_cell().lock().unwrap().clone()
}

pub fn current_actions_status() -> RadialStatus {
    actions_status_cell().lock().unwrap().clone()
}

/// Cierra inmediatamente cualquiera de las ruedas abiertas (usado por parada de emergencia).
pub fn force_cancel() {
    IMPULSE_CANCEL.store(true, Ordering::SeqCst);
    HOLD_TRIGGER_DOWN.store(false, Ordering::SeqCst);
}

fn scancode_to_vk(code: u16) -> u32 {
    match code {
        0x1d | 0x11d => 0x11,
        0x2a | 0x36 => 0x10,
        0x38 | 0x138 => 0x12,
        0x15b => 0x5B,
        0x15c => 0x5C,
        0x39 => 0x20,
        0x01 => 0x1B,
        0x0f => 0x09,
        0x1c | 0x11c => 0x0D,
        _ => unsafe { MapVirtualKeyW((code & 0xFF) as u32, MAPVK_VSC_TO_VK_EX) },
    }
}

fn parse_hotkey(codes: &[u16]) -> Option<(u32, u32, Vec<u32>)> {
    let mut mods = 0u32;
    let mut key_vk = 0u32;
    let mut all_vks = Vec::new();
    for &c in codes {
        match c {
            0x1d | 0x11d => {
                mods |= MOD_CONTROL;
                all_vks.push(0x11);
            }
            0x2a | 0x36 => {
                mods |= MOD_SHIFT;
                all_vks.push(0x10);
            }
            0x38 | 0x138 => {
                mods |= MOD_ALT;
                all_vks.push(0x12);
            }
            0x15b | 0x15c => {
                mods |= MOD_WIN;
                all_vks.push(if c == 0x15c { 0x5C } else { 0x5B });
            }
            other => {
                let vk = scancode_to_vk(other);
                if vk != 0 {
                    key_vk = vk;
                    all_vks.push(vk);
                }
            }
        }
    }
    if key_vk == 0 {
        return None;
    }
    Some((mods | MOD_NOREPEAT, key_vk, all_vks))
}

fn active_monitor_center(cursor: POINT) -> POINT {
    unsafe {
        let mon = MonitorFromPoint(cursor, MONITOR_DEFAULTTONEAREST);
        let mut mi: MONITORINFO = std::mem::zeroed();
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(mon, &mut mi) != 0 {
            let r = mi.rcMonitor;
            return POINT {
                x: (r.left + r.right) / 2,
                y: (r.top + r.bottom) / 2,
            };
        }
    }
    cursor
}

fn show_no_activate(app: &AppHandle, cx: i32, cy: i32) {
    if let Some(w) = app.get_webview_window("radial") {
        let half = 240;
        let _ = w.set_position(PhysicalPosition::new(cx - half, cy - half));
        if let Ok(hwnd) = w.hwnd() {
            unsafe {
                ShowWindow(hwnd.0 as HWND, SW_SHOWNOACTIVATE);
            }
        } else {
            let _ = w.show();
        }
    }
}

fn hide_radial(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("radial") {
        if let Ok(hwnd) = w.hwnd() {
            unsafe {
                ShowWindow(hwnd.0 as HWND, SW_HIDE);
            }
        } else {
            let _ = w.hide();
        }
    }
}

fn try_register_slot(
    app: &AppHandle,
    hotkey_id: i32,
    codes: &[u16],
    cell: &Mutex<RadialStatus>,
    event_name: &str,
    label: &str,
) -> (bool, Vec<u32>) {
    unsafe {
        UnregisterHotKey(null_mut(), hotkey_id);
    }
    let Some((mods, vk, all_vks)) = parse_hotkey(codes) else {
        let st = RadialStatus {
            registered: false,
            hotkey: codes.to_vec(),
            warning: Some(
                "Atajo no válido: incluye una tecla principal además de Ctrl/Alt/Shift.".into(),
            ),
        };
        *cell.lock().unwrap() = st.clone();
        let _ = app.emit(event_name, st);
        return (false, Vec::new());
    };

    let ok = unsafe { RegisterHotKey(null_mut(), hotkey_id, mods, vk) != 0 };
    let st = if ok {
        RadialStatus {
            registered: true,
            hotkey: codes.to_vec(),
            warning: None,
        }
    } else {
        RadialStatus {
            registered: false,
            hotkey: codes.to_vec(),
            warning: Some(format!(
                "El atajo de la {label} ya está ocupado por otra aplicación (o Windows). Pulsa Ctrl + Alt + Espacio en ese orden o cámbialo en Ajustes."
            )),
        }
    };
    *cell.lock().unwrap() = st.clone();
    let _ = app.emit(event_name, st);
    (ok, all_vks)
}

fn key_is_down(vk: u32) -> bool {
    unsafe { (GetAsyncKeyState(vk as i32) as u16) & 0x8000 != 0 }
}

enum RadialMode {
    Hotkey(Vec<u32>),
    Hold,
    Impulse,
}

fn run_radial_session(app: AppHandle, mode: RadialMode, wheel_mode: &'static str) {
    if ACTIVE_OPEN.swap(true, Ordering::SeqCst) {
        return;
    }
    IMPULSE_CONFIRM.store(false, Ordering::SeqCst);
    IMPULSE_CANCEL.store(false, Ordering::SeqCst);

    let mut cursor = POINT { x: 640, y: 360 };
    unsafe {
        GetCursorPos(&mut cursor);
    }
    let center = active_monitor_center(cursor);
    show_no_activate(&app, center.x, center.y);
    let _ = app.emit(
        "radial-open",
        RadialOpenPayload {
            mode: wheel_mode.to_string(),
        },
    );

    thread::spawn(move || {
        let mut canceled = false;
        let mut was_lbutton = key_is_down(VK_LBUTTON as u32);
        let mut saw_all_down = false;
        let mut ticks = 0u32;
        loop {
            thread::sleep(Duration::from_millis(20));
            ticks = ticks.saturating_add(1);
            if key_is_down(VK_ESCAPE as u32) || IMPULSE_CANCEL.load(Ordering::SeqCst) {
                canceled = true;
                break;
            }
            let mut pt = POINT {
                x: center.x,
                y: center.y,
            };
            unsafe {
                GetCursorPos(&mut pt);
            }
            let _ = app.emit(
                "radial-cursor",
                RadialCursorPayload {
                    dx: pt.x - center.x,
                    dy: pt.y - center.y,
                },
            );
            match &mode {
                RadialMode::Hotkey(vks) => {
                    let all_down = vks.iter().all(|&vk| key_is_down(vk));
                    if all_down {
                        saw_all_down = true;
                    }
                    // Evita cierre instantáneo si Windows aún no reflejó una tecla al llegar WM_HOTKEY
                    if !all_down && (saw_all_down || ticks >= 15) {
                        break;
                    }
                }
                RadialMode::Hold => {
                    if !HOLD_TRIGGER_DOWN.load(Ordering::SeqCst) {
                        break;
                    }
                }
                RadialMode::Impulse => {
                    let now_lbutton = key_is_down(VK_LBUTTON as u32);
                    if IMPULSE_CONFIRM.load(Ordering::SeqCst) || (now_lbutton && !was_lbutton) {
                        break;
                    }
                    was_lbutton = now_lbutton;
                }
            }
        }
        if canceled {
            let _ = app.emit("radial-cancel", ());
        } else {
            let _ = app.emit("radial-confirm", ());
        }
        thread::sleep(Duration::from_millis(160));
        hide_radial(&app);
        ACTIVE_OPEN.store(false, Ordering::SeqCst);
    });
}

pub fn start(app: AppHandle, initial_hotkey: Vec<u16>, initial_actions_hotkey: Vec<u16>) {
    *hotkey_cell().lock().unwrap() = initial_hotkey;
    *actions_hotkey_cell().lock().unwrap() = initial_actions_hotkey;
    thread::spawn(move || unsafe {
        let tid = GetCurrentThreadId();
        THREAD_ID.store(tid, Ordering::SeqCst);
        let mut msg: MSG = std::mem::zeroed();
        PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);

        let initial = hotkey_cell().lock().unwrap().clone();
        let (_, mut tracked_vks) = try_register_slot(
            &app,
            HOTKEY_ID,
            &initial,
            status_cell(),
            "radial-status",
            "rueda de perfiles",
        );

        let initial_act = actions_hotkey_cell().lock().unwrap().clone();
        let (_, mut tracked_actions_vks) = try_register_slot(
            &app,
            ACTIONS_HOTKEY_ID,
            &initial_act,
            actions_status_cell(),
            "action-wheel-status",
            "rueda de acciones",
        );

        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            match msg.message {
                WM_ORYN_REBIND => {
                    let next = hotkey_cell().lock().unwrap().clone();
                    let (_, vks) = try_register_slot(
                        &app,
                        HOTKEY_ID,
                        &next,
                        status_cell(),
                        "radial-status",
                        "rueda de perfiles",
                    );
                    tracked_vks = vks;
                }
                WM_ORYN_REBIND_ACTIONS => {
                    let next = actions_hotkey_cell().lock().unwrap().clone();
                    let (_, vks) = try_register_slot(
                        &app,
                        ACTIONS_HOTKEY_ID,
                        &next,
                        actions_status_cell(),
                        "action-wheel-status",
                        "rueda de acciones",
                    );
                    tracked_actions_vks = vks;
                }
                WM_HOTKEY if msg.wParam as i32 == HOTKEY_ID => {
                    run_radial_session(
                        app.clone(),
                        RadialMode::Hotkey(tracked_vks.clone()),
                        "profiles",
                    );
                }
                WM_HOTKEY if msg.wParam as i32 == ACTIONS_HOTKEY_ID => {
                    run_radial_session(
                        app.clone(),
                        RadialMode::Hotkey(tracked_actions_vks.clone()),
                        "actions",
                    );
                }
                WM_ORYN_OPEN_HOLD => {
                    run_radial_session(app.clone(), RadialMode::Hold, "profiles");
                }
                WM_ORYN_OPEN_IMPULSE => {
                    run_radial_session(app.clone(), RadialMode::Impulse, "profiles");
                }
                _ => {}
            }
        }
        UnregisterHotKey(null_mut(), HOTKEY_ID);
        UnregisterHotKey(null_mut(), ACTIONS_HOTKEY_ID);
    });
}

pub fn update_hotkey(codes: Vec<u16>) {
    *hotkey_cell().lock().unwrap() = codes;
    let tid = THREAD_ID.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            PostThreadMessageW(tid, WM_ORYN_REBIND, 0, 0);
        }
    }
}

pub fn update_actions_hotkey(codes: Vec<u16>) {
    *actions_hotkey_cell().lock().unwrap() = codes;
    let tid = THREAD_ID.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            PostThreadMessageW(tid, WM_ORYN_REBIND_ACTIONS, 0, 0);
        }
    }
}

/// Abre la rueda de perfiles mientras el usuario mantiene pulsado un botón/tecla (`Action::Radial`).
pub fn open_from_hold() {
    HOLD_TRIGGER_DOWN.store(true, Ordering::SeqCst);
    let tid = THREAD_ID.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            PostThreadMessageW(tid, WM_ORYN_OPEN_HOLD, 0, 0);
        }
    }
}

pub fn release_from_hold() {
    HOLD_TRIGGER_DOWN.store(false, Ordering::SeqCst);
}

/// Abre la rueda desde un evento discreto (p. ej. giro de rueda del mouse).
pub fn open_from_impulse() {
    if ACTIVE_OPEN.load(Ordering::SeqCst) {
        IMPULSE_CONFIRM.store(true, Ordering::SeqCst);
        return;
    }
    let tid = THREAD_ID.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            PostThreadMessageW(tid, WM_ORYN_OPEN_IMPULSE, 0, 0);
        }
    }
}
