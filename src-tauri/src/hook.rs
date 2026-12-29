use crate::engine::{Action, Engine, MediaKey, Step};
use std::{
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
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
        let vk = 0x7C + (n - 13) as u16; // VK_F13..=VK_F24
        send_vk(vk, false, down);
    }
}

fn play(steps: Vec<Step>) {
    // En otro hilo: el callback del hook no puede esperar.
    thread::spawn(move || {
        for s in steps {
            thread::sleep(Duration::from_millis(s.delay.min(10_000)));
            send_scancodes(&s.codes, true);
            send_scancodes(&s.codes, false);
        }
    });
}

unsafe extern "system" fn proc(n: i32, w: WPARAM, l: LPARAM) -> LRESULT {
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
            let action = ENGINE
                .get()
                .and_then(|e| e.lock().ok()?.resolve(code, down));
            if let Some((a, repeat)) = action {
                match a {
                    Action::Macro { steps } => {
                        if down && !repeat {
                            play(steps);
                        }
                    }
                    Action::Media { key } => send_media(key, down),
                    Action::Fkey { n } => send_fkey(n, down),
                    a => send_scancodes(&a.codes(), down),
                }
                return 1; // bloquea la tecla original
            }
        }
    }
    CallNextHookEx(null_mut(), n, w, l)
}

unsafe fn install_hook() -> HHOOK {
    let h = SetWindowsHookExW(WH_KEYBOARD_LL, Some(proc), GetModuleHandleW(null_mut()), 0);
    if h.is_null() {
        eprintln!("Orynth: no se pudo instalar el hook de teclado");
        HOOK_INSTALLED.store(false, Ordering::SeqCst);
    } else {
        HOOK_INSTALLED.store(true, Ordering::SeqCst);
    }
    h
}

pub fn start(engine: Arc<Mutex<Engine>>) {
    let _ = ENGINE.set(engine);
    thread::spawn(|| unsafe {
        let tid = GetCurrentThreadId();
        HOOK_THREAD_ID.store(tid, Ordering::SeqCst);
        let mut msg: MSG = std::mem::zeroed();
        // Asegurar cola de mensajes antes de recibir WM_ORYN_*
        PeekMessageW(&mut msg, null_mut(), 0, 0, PM_NOREMOVE);

        let mut hook = install_hook();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            match msg.message {
                WM_ORYN_UNINSTALL => {
                    if !hook.is_null() {
                        UnhookWindowsHookEx(hook);
                        hook = null_mut();
                    }
                    HOOK_INSTALLED.store(false, Ordering::SeqCst);
                }
                WM_ORYN_INSTALL => {
                    if hook.is_null() {
                        hook = install_hook();
                    }
                }
                _ => {}
            }
        }
        if !hook.is_null() {
            UnhookWindowsHookEx(hook);
        }
        HOOK_INSTALLED.store(false, Ordering::SeqCst);
    });
}

/// Instala o desinstala físicamente el hook `WH_KEYBOARD_LL` (para juegos con anticheat).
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
