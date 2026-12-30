//! Atajo global de emergencia mediante `RegisterHotKey` (independiente de los hooks).
//! Detiene macros en curso, suelta todas las teclas/botones sintéticos y deja el remapeo
//! pausado hasta que el usuario lo reactive manualmente.
use serde::Serialize;
use std::{
    ptr::null_mut,
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex, OnceLock,
    },
    thread,
};
use tauri::{AppHandle, Emitter};
use windows_sys::Win32::{
    System::Threading::GetCurrentThreadId,
    UI::{
        Input::KeyboardAndMouse::{
            MapVirtualKeyW, RegisterHotKey, UnregisterHotKey, MAPVK_VSC_TO_VK_EX, MOD_ALT,
            MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MOD_WIN,
        },
        WindowsAndMessaging::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY},
    },
};

const EMERGENCY_HOTKEY_ID: i32 = 0x4F45; // "OE"
const WM_ORYN_EMERG_REBIND: u32 = WM_APP + 31;

static THREAD_ID: AtomicU32 = AtomicU32::new(0);
static PENDING_HOTKEY: OnceLock<Mutex<Vec<u16>>> = OnceLock::new();
static STATUS: OnceLock<Mutex<EmergencyStatus>> = OnceLock::new();

#[derive(Clone, Debug, Default, Serialize)]
pub struct EmergencyStatus {
    pub registered: bool,
    pub hotkey: Vec<u16>,
    pub warning: Option<String>,
}

fn status_cell() -> &'static Mutex<EmergencyStatus> {
    STATUS.get_or_init(|| Mutex::new(EmergencyStatus::default()))
}

fn hotkey_cell() -> &'static Mutex<Vec<u16>> {
    PENDING_HOTKEY.get_or_init(|| Mutex::new(vec![0x1d, 0x38, 0x01])) // Ctrl + Alt + Esc
}

pub fn current_status() -> EmergencyStatus {
    status_cell().lock().unwrap().clone()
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

fn parse_hotkey(codes: &[u16]) -> Option<(u32, u32)> {
    let mut mods = 0u32;
    let mut key_vk = 0u32;
    for &c in codes {
        match c {
            0x1d | 0x11d => mods |= MOD_CONTROL,
            0x2a | 0x36 => mods |= MOD_SHIFT,
            0x38 | 0x138 => mods |= MOD_ALT,
            0x15b | 0x15c => mods |= MOD_WIN,
            other => {
                let vk = scancode_to_vk(other);
                if vk != 0 {
                    key_vk = vk;
                }
            }
        }
    }
    if key_vk == 0 {
        return None;
    }
    Some((mods | MOD_NOREPEAT, key_vk))
}

fn try_register(app: &AppHandle, codes: &[u16]) {
    unsafe {
        UnregisterHotKey(null_mut(), EMERGENCY_HOTKEY_ID);
    }
    let Some((mods, vk)) = parse_hotkey(codes) else {
        let st = EmergencyStatus {
            registered: false,
            hotkey: codes.to_vec(),
            warning: Some(
                "Atajo no válido: incluye una tecla principal además de Ctrl/Alt/Shift.".into(),
            ),
        };
        *status_cell().lock().unwrap() = st.clone();
        let _ = app.emit("emergency-status", st);
        return;
    };

    let ok = unsafe { RegisterHotKey(null_mut(), EMERGENCY_HOTKEY_ID, mods, vk) != 0 };
    let st = if ok {
        EmergencyStatus {
            registered: true,
            hotkey: codes.to_vec(),
            warning: None,
        }
    } else {
        EmergencyStatus {
            registered: false,
            hotkey: codes.to_vec(),
            warning: Some(
                "El atajo de emergencia ya está ocupado por otra aplicación. Elige otro en Ajustes."
                    .into(),
            ),
        }
    };
    *status_cell().lock().unwrap() = st.clone();
    let _ = app.emit("emergency-status", st);
}

pub fn start(app: AppHandle, initial_hotkey: Vec<u16>) {
    *hotkey_cell().lock().unwrap() = initial_hotkey;
    thread::spawn(move || unsafe {
        let tid = GetCurrentThreadId();
        THREAD_ID.store(tid, Ordering::SeqCst);
        let mut msg: MSG = std::mem::zeroed();
        PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);

        let initial = hotkey_cell().lock().unwrap().clone();
        try_register(&app, &initial);

        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            match msg.message {
                WM_ORYN_EMERG_REBIND => {
                    let next = hotkey_cell().lock().unwrap().clone();
                    try_register(&app, &next);
                }
                WM_HOTKEY if msg.wParam as i32 == EMERGENCY_HOTKEY_ID => {
                    crate::apply_emergency_pause(&app, "hotkey");
                }
                _ => {}
            }
        }
        UnregisterHotKey(null_mut(), EMERGENCY_HOTKEY_ID);
    });
}

pub fn update_hotkey(codes: Vec<u16>) {
    *hotkey_cell().lock().unwrap() = codes;
    let tid = THREAD_ID.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            PostThreadMessageW(tid, WM_ORYN_EMERG_REBIND, 0, 0);
        }
    }
}
