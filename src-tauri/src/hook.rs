use crate::{
    engine::{Action, Engine, MediaKey, MouseButton, Step},
    radial,
};
use std::{
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::{LPARAM, LRESULT, WPARAM},
    System::{LibraryLoader::GetModuleHandleW, Threading::GetCurrentThreadId},
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

const MARK: usize = 0x4F52594E; // "ORYN": identifica nuestros propios eventos
const WM_ORYN_INSTALL: u32 = WM_APP + 10;
const WM_ORYN_UNINSTALL: u32 = WM_APP + 11;

static ENGINE: OnceLock<Arc<Mutex<Engine>>> = OnceLock::new();
static HOOK_THREAD_ID: AtomicU32 = AtomicU32::new(0);
static HOOK_INSTALLED: AtomicBool = AtomicBool::new(false);
static FOCUS_BLOCK_WIN: AtomicBool = AtomicBool::new(false);
static MACRO_GEN: AtomicU64 = AtomicU64::new(1);
static TAPHOLD_SEQ: AtomicU64 = AtomicU64::new(1);
static HELD_SCANCODES: OnceLock<Mutex<Vec<u16>>> = OnceLock::new();
static HELD_VKS: OnceLock<Mutex<Vec<(u16, bool)>>> = OnceLock::new();
static HELD_MOUSE: OnceLock<Mutex<Vec<MouseButton>>> = OnceLock::new();
static PENDING_TAPHOLD: OnceLock<Mutex<Vec<PendingTapHold>>> = OnceLock::new();

#[derive(Clone)]
struct PendingTapHold {
    id: u64,
    trigger: u32,
    tap: Action,
    hold: Action,
    resolved_hold: bool,
}

fn pending_taphold() -> &'static Mutex<Vec<PendingTapHold>> {
    PENDING_TAPHOLD.get_or_init(|| Mutex::new(Vec::new()))
}

fn trigger_for_key(code: u16) -> u32 {
    code as u32
}

fn trigger_for_mouse(btn: MouseButton) -> u32 {
    0x10000 + btn as u32
}

fn start_taphold(trigger: u32, tap: Action, hold: Action, threshold_ms: u64) {
    let id = TAPHOLD_SEQ.fetch_add(1, Ordering::SeqCst);
    let gen = MACRO_GEN.load(Ordering::SeqCst);
    if let Ok(mut list) = pending_taphold().lock() {
        list.retain(|p| p.trigger != trigger);
        list.push(PendingTapHold {
            id,
            trigger,
            tap,
            hold: hold.clone(),
            resolved_hold: false,
        });
    }
    let ms = threshold_ms.clamp(50, 5000);
    thread::spawn(move || {
        if !sleep_cancelable(ms, gen) {
            return;
        }
        let fire_hold = {
            let Ok(mut list) = pending_taphold().lock() else {
                return;
            };
            if let Some(entry) = list.iter_mut().find(|p| p.id == id && !p.resolved_hold) {
                entry.resolved_hold = true;
                Some(entry.hold.clone())
            } else {
                None
            }
        };
        if let Some(h) = fire_hold {
            dispatch_action(h, true, false);
        }
    });
}

fn release_taphold(trigger: u32) {
    let removed = pending_taphold().lock().ok().and_then(|mut list| {
        let pos = list.iter().position(|p| p.trigger == trigger)?;
        Some(list.remove(pos))
    });
    if let Some(entry) = removed {
        if entry.resolved_hold {
            dispatch_action(entry.hold, false, false);
        } else {
            dispatch_impulse(entry.tap);
        }
    }
}

/// Resuelve cualquier TapHold pendiente como `tap` inmediatamente antes de otra tecla,
/// garantizando el orden exacto sin perder ni desordenar letras.
fn flush_pending_tapholds_before(other_trigger: u32) -> bool {
    let to_tap: Vec<Action> = pending_taphold()
        .lock()
        .map(|mut list| {
            let mut taps = Vec::new();
            let mut i = 0;
            while i < list.len() {
                if !list[i].resolved_hold && list[i].trigger != other_trigger {
                    taps.push(list.remove(i).tap);
                } else {
                    i += 1;
                }
            }
            taps
        })
        .unwrap_or_default();

    if to_tap.is_empty() {
        return false;
    }
    for tap in to_tap {
        dispatch_impulse(tap);
    }
    true
}

fn held_scancodes() -> &'static Mutex<Vec<u16>> {
    HELD_SCANCODES.get_or_init(|| Mutex::new(Vec::new()))
}

fn held_vks() -> &'static Mutex<Vec<(u16, bool)>> {
    HELD_VKS.get_or_init(|| Mutex::new(Vec::new()))
}

fn held_mouse() -> &'static Mutex<Vec<MouseButton>> {
    HELD_MOUSE.get_or_init(|| Mutex::new(Vec::new()))
}

fn track_scancodes(codes: &[u16], down: bool) {
    if let Ok(mut list) = held_scancodes().lock() {
        for &c in codes {
            if down {
                if !list.contains(&c) {
                    list.push(c);
                }
            } else {
                list.retain(|&x| x != c);
            }
        }
    }
}

fn track_vk(vk: u16, extended: bool, down: bool) {
    if let Ok(mut list) = held_vks().lock() {
        if down {
            if !list.iter().any(|&(v, e)| v == vk && e == extended) {
                list.push((vk, extended));
            }
        } else {
            list.retain(|&(v, e)| !(v == vk && e == extended));
        }
    }
}

fn track_mouse(button: MouseButton, down: bool) {
    if matches!(button, MouseButton::WheelUp | MouseButton::WheelDown) {
        return;
    }
    if let Ok(mut list) = held_mouse().lock() {
        if down {
            if !list.contains(&button) {
                list.push(button);
            }
        } else {
            list.retain(|&b| b != button);
        }
    }
}

fn send_scancodes(codes: &[u16], down: bool) {
    let mut inputs: Vec<INPUT> = codes
        .iter()
        .map(|&c| {
            let mut flags = KEYEVENTF_SCANCODE;
            if c & 0x100 != 0 {
                flags |= KEYEVENTF_EXTENDEDKEY;
            }
            if !down {
                flags |= KEYEVENTF_KEYUP;
            }
            INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: 0,
                        wScan: c & 0xFF,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: MARK,
                    },
                },
            }
        })
        .collect();
    if inputs.is_empty() {
        return;
    }
    if !down {
        inputs.reverse(); // soltar en orden inverso
    }
    track_scancodes(codes, down);
    unsafe {
        SendInput(
            inputs.len() as u32,
            inputs.as_ptr(),
            std::mem::size_of::<INPUT>() as i32,
        )
    };
}

fn send_vk(vk: u16, extended: bool, down: bool) {
    let mut flags = 0u32;
    if extended {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if !down {
        flags |= KEYEVENTF_KEYUP;
    }
    track_vk(vk, extended, down);
    let input = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: MARK,
            },
        },
    };
    unsafe { SendInput(1, &input, std::mem::size_of::<INPUT>() as i32) };
}

fn send_media(key: MediaKey, down: bool) {
    send_vk(key.vk(), true, down);
}

fn send_fkey(n: u8, down: bool) {
    if (13..=24).contains(&n) {
        let vk = 0x7C + (n - 13) as u16;
        send_vk(vk, false, down);
    }
}

fn send_mouse_button(button: MouseButton, down: bool) {
    let (flags, data) = match button {
        MouseButton::Left => (
            if down {
                MOUSEEVENTF_LEFTDOWN
            } else {
                MOUSEEVENTF_LEFTUP
            },
            0,
        ),
        MouseButton::Right => (
            if down {
                MOUSEEVENTF_RIGHTDOWN
            } else {
                MOUSEEVENTF_RIGHTUP
            },
            0,
        ),
        MouseButton::Middle => (
            if down {
                MOUSEEVENTF_MIDDLEDOWN
            } else {
                MOUSEEVENTF_MIDDLEUP
            },
            0,
        ),
        MouseButton::X1 => (
            if down {
                MOUSEEVENTF_XDOWN
            } else {
                MOUSEEVENTF_XUP
            },
            1,
        ),
        MouseButton::X2 => (
            if down {
                MOUSEEVENTF_XDOWN
            } else {
                MOUSEEVENTF_XUP
            },
            2,
        ),
        MouseButton::WheelUp => {
            if !down {
                return;
            }
            (MOUSEEVENTF_WHEEL, 120u32)
        }
        MouseButton::WheelDown => {
            if !down {
                return;
            }
            (MOUSEEVENTF_WHEEL, (-120i32) as u32)
        }
    };
    track_mouse(button, down);
    let input = INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dx: 0,
                dy: 0,
                mouseData: data,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: MARK,
            },
        },
    };
    unsafe { SendInput(1, &input, std::mem::size_of::<INPUT>() as i32) };
}

fn sleep_cancelable(ms: u64, gen: u64) -> bool {
    let mut remaining = ms.min(10_000);
    while remaining > 0 {
        if MACRO_GEN.load(Ordering::SeqCst) != gen {
            return false;
        }
        let chunk = remaining.min(10);
        thread::sleep(Duration::from_millis(chunk));
        remaining -= chunk;
    }
    MACRO_GEN.load(Ordering::SeqCst) == gen
}

fn play(steps: Vec<Step>) {
    let gen = MACRO_GEN.load(Ordering::SeqCst);
    // En otro hilo: el callback del hook no puede esperar.
    thread::spawn(move || {
        for s in steps {
            if !sleep_cancelable(s.delay, gen) {
                return;
            }
            if MACRO_GEN.load(Ordering::SeqCst) != gen {
                return;
            }
            send_scancodes(&s.codes, true);
            send_scancodes(&s.codes, false);
        }
    });
}

/// Cancela todas las macros activas y suelta cualquier tecla, VK o botón de mouse sintético.
pub fn emergency_stop() -> u32 {
    MACRO_GEN.fetch_add(1, Ordering::SeqCst);

    let pending_cleared = pending_taphold()
        .lock()
        .map(|mut v| {
            let n = v.len();
            v.clear();
            n
        })
        .unwrap_or(0);
    FOCUS_BLOCK_WIN.store(false, Ordering::SeqCst);

    let scs: Vec<u16> = held_scancodes()
        .lock()
        .map(|mut v| std::mem::take(&mut *v))
        .unwrap_or_default();
    let vks: Vec<(u16, bool)> = held_vks()
        .lock()
        .map(|mut v| std::mem::take(&mut *v))
        .unwrap_or_default();
    let btns: Vec<MouseButton> = held_mouse()
        .lock()
        .map(|mut v| std::mem::take(&mut *v))
        .unwrap_or_default();

    let count = (pending_cleared + scs.len() + vks.len() + btns.len()) as u32;

    if !scs.is_empty() {
        send_scancodes(&scs, false);
    }
    for (vk, ext) in vks.into_iter().rev() {
        send_vk(vk, ext, false);
    }
    for btn in btns.into_iter().rev() {
        send_mouse_button(btn, false);
    }
    count
}

fn dispatch_action(action: Action, down: bool, repeat: bool) {
    match action {
        Action::Macro { steps } => {
            if down && !repeat {
                play(steps);
            }
        }
        Action::Media { key } => send_media(key, down),
        Action::Fkey { n } => send_fkey(n, down),
        Action::Mouse { button } => send_mouse_button(button, down),
        Action::Radial => {
            if down && !repeat {
                radial::open_from_hold();
            } else if !down {
                radial::release_from_hold();
            }
        }
        Action::TapHold { .. } => {}
        a => send_scancodes(&a.codes(), down),
    }
}

fn dispatch_triggered_action(trigger: u32, action: Action, down: bool, repeat: bool) {
    if let Action::TapHold {
        tap,
        hold,
        threshold_ms,
    } = action
    {
        if down {
            if !repeat {
                start_taphold(trigger, *tap, *hold, threshold_ms);
            }
        } else {
            release_taphold(trigger);
        }
        return;
    }
    dispatch_action(action, down, repeat);
}

fn dispatch_impulse(action: Action) {
    match action {
        Action::Macro { steps } => play(steps),
        Action::Media { key } => {
            send_media(key, true);
            send_media(key, false);
        }
        Action::Fkey { n } => {
            send_fkey(n, true);
            send_fkey(n, false);
        }
        Action::Mouse { button } => {
            send_mouse_button(button, true);
            send_mouse_button(button, false);
        }
        Action::Radial => radial::open_from_impulse(),
        Action::TapHold { tap, .. } => dispatch_impulse(*tap),
        Action::Disabled => {}
        a => {
            let codes = a.codes();
            send_scancodes(&codes, true);
            send_scancodes(&codes, false);
        }
    }
}

unsafe extern "system" fn kbd_proc(n: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if n == HC_ACTION as i32 {
        let k = &*(l as *const KBDLLHOOKSTRUCT);
        // scanCode > 0xFF: Ctrl falso que Windows genera con AltGr. No tocarlo.
        if k.dwExtraInfo != MARK && k.scanCode <= 0xFF {
            let mut code = k.scanCode as u16;
            // Shift derecho puede llegar marcado como extendido.
            if k.flags & LLKHF_EXTENDED != 0 && code != 0x36 {
                code |= 0x100;
            }
            let down = k.flags & LLKHF_UP == 0;
            // Modo concentración: bloquear tecla Win física mientras esté activo
            if FOCUS_BLOCK_WIN.load(Ordering::SeqCst) && (code == 0x15b || code == 0x15c) {
                return 1;
            }
            let trigger = trigger_for_key(code);

            // Si hay un TapHold pendiente y el usuario pulsa otra tecla, resolver el tap primero
            // y emitir la tecla nueva después en el mismo orden exacto.
            let flushed = if down {
                flush_pending_tapholds_before(trigger)
            } else {
                false
            };

            let action = ENGINE
                .get()
                .and_then(|e| e.lock().ok()?.resolve(code, down));
            if let Some((a, repeat)) = action {
                dispatch_triggered_action(trigger, a, down, repeat);
                return 1; // bloquea la tecla original
            }
            if flushed {
                send_scancodes(&[code], true);
                return 1; // ya se emitió en orden exacto detrás del tap
            }
        }
    }
    CallNextHookEx(null_mut(), n, w, l)
}

unsafe extern "system" fn mouse_proc(n: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if n != HC_ACTION as i32 {
        return CallNextHookEx(null_mut(), n, w, l);
    }
    let msg = w as u32;
    // Movimiento del puntero: salir inmediatamente sin tocar mutex ni estructuras.
    if msg == WM_MOUSEMOVE || msg == WM_LBUTTONDOWN || msg == WM_LBUTTONUP {
        return CallNextHookEx(null_mut(), n, w, l);
    }

    let m = &*(l as *const MSLLHOOKSTRUCT);
    // Ignorar eventos inyectados por Orynth.
    if m.dwExtraInfo == MARK {
        return CallNextHookEx(null_mut(), n, w, l);
    }

    let parsed = match msg {
        WM_RBUTTONDOWN => Some((MouseButton::Right, true, false)),
        WM_RBUTTONUP => Some((MouseButton::Right, false, false)),
        WM_MBUTTONDOWN => Some((MouseButton::Middle, true, false)),
        WM_MBUTTONUP => Some((MouseButton::Middle, false, false)),
        WM_XBUTTONDOWN => match (m.mouseData >> 16) as u16 {
            1 => Some((MouseButton::X1, true, false)),
            2 => Some((MouseButton::X2, true, false)),
            _ => None,
        },
        WM_XBUTTONUP => match (m.mouseData >> 16) as u16 {
            1 => Some((MouseButton::X1, false, false)),
            2 => Some((MouseButton::X2, false, false)),
            _ => None,
        },
        WM_MOUSEWHEEL => {
            let delta = (m.mouseData >> 16) as i16;
            if delta > 0 {
                Some((MouseButton::WheelUp, true, true))
            } else if delta < 0 {
                Some((MouseButton::WheelDown, true, true))
            } else {
                None
            }
        }
        _ => None,
    };

    if let Some((btn, down, is_impulse)) = parsed {
        if is_impulse {
            let action = ENGINE
                .get()
                .and_then(|e| e.lock().ok()?.resolve_mouse_impulse(btn));
            if let Some(a) = action {
                dispatch_impulse(a);
                return 1;
            }
        } else {
            let action = ENGINE
                .get()
                .and_then(|e| e.lock().ok()?.resolve_mouse(btn, down));
            if let Some((a, repeat)) = action {
                dispatch_triggered_action(trigger_for_mouse(btn), a, down, repeat);
                return 1;
            }
        }
    }

    CallNextHookEx(null_mut(), n, w, l)
}

unsafe fn install_hooks() -> (HHOOK, HHOOK) {
    let hinst = GetModuleHandleW(null_mut());
    let kbd = SetWindowsHookExW(WH_KEYBOARD_LL, Some(kbd_proc), hinst, 0);
    let mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), hinst, 0);
    if kbd.is_null() {
        eprintln!("Orynth: no se pudo instalar el hook de teclado");
    }
    if mouse.is_null() {
        eprintln!("Orynth: no se pudo instalar el hook de mouse");
    }
    HOOK_INSTALLED.store(!kbd.is_null() || !mouse.is_null(), Ordering::SeqCst);
    (kbd, mouse)
}

unsafe fn uninstall_hooks(kbd: &mut HHOOK, mouse: &mut HHOOK) {
    if !(*kbd).is_null() {
        UnhookWindowsHookEx(*kbd);
        *kbd = null_mut();
    }
    if !(*mouse).is_null() {
        UnhookWindowsHookEx(*mouse);
        *mouse = null_mut();
    }
    HOOK_INSTALLED.store(false, Ordering::SeqCst);
    emergency_stop();
}

pub fn start(engine: Arc<Mutex<Engine>>) {
    let _ = ENGINE.set(engine);
    thread::spawn(|| unsafe {
        let tid = GetCurrentThreadId();
        HOOK_THREAD_ID.store(tid, Ordering::SeqCst);
        let mut msg: MSG = std::mem::zeroed();
        PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);

        let (mut kbd_hook, mut mouse_hook) = install_hooks();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            match msg.message {
                WM_ORYN_UNINSTALL => {
                    uninstall_hooks(&mut kbd_hook, &mut mouse_hook);
                }
                WM_ORYN_INSTALL => {
                    if kbd_hook.is_null() && mouse_hook.is_null() {
                        (kbd_hook, mouse_hook) = install_hooks();
                    }
                }
                _ => {}
            }
        }
        uninstall_hooks(&mut kbd_hook, &mut mouse_hook);
    });
}

/// Instala o desinstala físicamente los hooks `WH_KEYBOARD_LL` y `WH_MOUSE_LL` (para anticheat).
pub fn set_installed(installed: bool) {
    let tid = HOOK_THREAD_ID.load(Ordering::SeqCst);
    if tid == 0 {
        return;
    }
    let msg = if installed {
        WM_ORYN_INSTALL
    } else {
        WM_ORYN_UNINSTALL
    };
    unsafe {
        PostThreadMessageW(tid, msg, 0, 0);
    }
}

pub fn is_installed() -> bool {
    HOOK_INSTALLED.load(Ordering::SeqCst)
}

/// Dispara una tecla multimedia desde la rueda de acciones reutilizando `SendInput`.
pub fn trigger_media(key: MediaKey) {
    send_media(key, true);
    send_media(key, false);
}

/// Dispara una macro cancelable desde la rueda de acciones.
pub fn trigger_macro(steps: Vec<Step>) {
    play(steps);
}

/// Dispara una combinación puntual de scancodes (usado por capturas y clips de Windows/OBS).
pub fn trigger_combo(codes: &[u16]) {
    send_scancodes(codes, true);
    send_scancodes(codes, false);
}

/// Activa o desactiva el bloqueo de la tecla Win (Modo concentración).
pub fn set_focus_block_win(enabled: bool) {
    FOCUS_BLOCK_WIN.store(enabled, Ordering::SeqCst);
}
