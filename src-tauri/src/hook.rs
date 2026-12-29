use crate::engine::{Action, Engine, Step};
use std::{ptr::null_mut, sync::{Arc, Mutex, OnceLock}, thread, time::Duration};
use windows_sys::Win32::{
    Foundation::{LPARAM, LRESULT, WPARAM},
    System::LibraryLoader::GetModuleHandleW,
    UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
};

const MARK: usize = 0x4F52594E; // "ORYN": identifica nuestros propios eventos
static ENGINE: OnceLock<Arc<Mutex<Engine>>> = OnceLock::new();

fn send(codes: &[u16], down: bool) {
    let mut inputs: Vec<INPUT> = codes.iter().map(|&c| {
        let mut flags = KEYEVENTF_SCANCODE;
        if c & 0x100 != 0 { flags |= KEYEVENTF_EXTENDEDKEY; }
        if !down { flags |= KEYEVENTF_KEYUP; }
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: 0, wScan: c & 0xFF, dwFlags: flags, time: 0, dwExtraInfo: MARK } },
        }
    }).collect();
    if inputs.is_empty() { return; }
    if !down { inputs.reverse(); } // soltar en orden inverso
    unsafe { SendInput(inputs.len() as u32, inputs.as_ptr(), std::mem::size_of::<INPUT>() as i32) };
}

fn play(steps: Vec<Step>) {
    // En otro hilo: el callback del hook no puede esperar.
    thread::spawn(move || for s in steps {
        thread::sleep(Duration::from_millis(s.delay.min(10_000)));
        send(&s.codes, true);
        send(&s.codes, false);
    });
}

unsafe extern "system" fn proc(n: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if n == HC_ACTION as i32 {
        let k = &*(l as *const KBDLLHOOKSTRUCT);
        // scanCode > 0xFF: Ctrl falso que Windows genera con AltGr. No tocarlo.
        if k.dwExtraInfo != MARK && k.scanCode <= 0xFF {
            let mut code = k.scanCode as u16;
            // Shift derecho puede llegar marcado como extendido.
            if k.flags & LLKHF_EXTENDED != 0 && code != 0x36 { code |= 0x100; }
            let down = k.flags & LLKHF_UP == 0;
            let action = ENGINE.get().and_then(|e| e.lock().ok()?.resolve(code, down));
            if let Some((a, repeat)) = action {
                match a {
                    Action::Macro { steps } => if down && !repeat { play(steps) },
                    a => send(&a.codes(), down),
                }
                return 1; // bloquea la tecla original
            }
        }
    }
    CallNextHookEx(null_mut(), n, w, l)
}

pub fn start(engine: Arc<Mutex<Engine>>) {
    let _ = ENGINE.set(engine);
    thread::spawn(|| unsafe {
        let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(proc), GetModuleHandleW(std::ptr::null()), 0);
        if hook.is_null() {
            eprintln!("Orynth: no se pudo instalar el hook de teclado");
            return;
        }
        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {}
        UnhookWindowsHookEx(hook);
    });
}
