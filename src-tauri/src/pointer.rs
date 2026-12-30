//! Control seguro de velocidad del puntero y "modo precisión" vía API oficial de Windows.
//! - Nunca envía comandos HID a ciegas.
//! - Nunca escribe de forma permanente en Windows (`fWinIni = 0`).
//! - Guarda en disco los valores originales antes de modificarlos para restaurarlos si la app
//!   se cierra mal o al salir normalmente.
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SystemParametersInfoW, SPI_GETMOUSE, SPI_GETMOUSESPEED, SPI_SETMOUSE, SPI_SETMOUSESPEED,
};

const BACKUP_FILE: &str = "pointer_backup.json";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct PointerBackup {
    pub original_speed: u32,
    pub original_mouse_params: [i32; 3],
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PointerState {
    pub speed: u32,
    pub precision_mode: bool,
    pub original_speed: u32,
    pub original_precision: bool,
    pub modified: bool,
    pub recovered_from_crash: bool,
    pub dpi_supported: bool,
}

pub struct PointerManager {
    backup_path: PathBuf,
    backup: Option<PointerBackup>,
    current_speed: u32,
    current_params: [i32; 3],
    recovered_from_crash: bool,
}

fn read_windows_speed() -> u32 {
    let mut speed: u32 = 10;
    unsafe {
        SystemParametersInfoW(
            SPI_GETMOUSESPEED,
            0,
            (&mut speed as *mut u32).cast(),
            0,
        );
    }
    speed.clamp(1, 20)
}

fn write_windows_speed(speed: u32) -> bool {
    let clamped = speed.clamp(1, 20);
    unsafe {
        // fWinIni = 0 -> NO escribe en el registro ni de forma permanente en Windows.
        SystemParametersInfoW(SPI_SETMOUSESPEED, 0, clamped as usize as *mut _, 0) != 0
    }
}

fn read_windows_mouse_params() -> [i32; 3] {
    let mut params = [6i32, 10i32, 1i32];
    unsafe {
        SystemParametersInfoW(SPI_GETMOUSE, 0, params.as_mut_ptr().cast(), 0);
    }
    params
}

fn write_windows_mouse_params(params: &[i32; 3]) -> bool {
    let mut buf = *params;
    unsafe {
        // fWinIni = 0 -> cambio temporal, no permanente.
        SystemParametersInfoW(SPI_SETMOUSE, 0, buf.as_mut_ptr().cast(), 0) != 0
    }
}

fn precision_from_params(params: &[i32; 3]) -> bool {
    params[2] != 0
}

fn save_backup(path: &Path, backup: &PointerBackup) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(backup).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

fn load_backup(path: &Path) -> Option<PointerBackup> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn remove_backup(path: &Path) {
    let _ = fs::remove_file(path);
}

impl PointerManager {
    pub fn init(backup_path: PathBuf) -> Self {
        let mut recovered_from_crash = false;
        let current_speed;
        let current_params;

        // Si existe el respaldo en disco al arrancar, la sesión anterior se cerró mal:
        // restauramos inmediatamente los valores originales sin tomar los modificados como originales.
        if let Some(saved) = load_backup(&backup_path) {
            let _ = write_windows_speed(saved.original_speed);
            let _ = write_windows_mouse_params(&saved.original_mouse_params);
            remove_backup(&backup_path);
            current_speed = saved.original_speed.clamp(1, 20);
            current_params = saved.original_mouse_params;
            recovered_from_crash = true;
        } else {
            current_speed = read_windows_speed();
            current_params = read_windows_mouse_params();
        }

        PointerManager {
            backup_path,
            backup: None,
            current_speed,
            current_params,
            recovered_from_crash,
        }
    }

    fn ensure_backup(&mut self) -> Result<(), String> {
        if self.backup.is_none() {
            let snap = PointerBackup {
                original_speed: read_windows_speed(),
                original_mouse_params: read_windows_mouse_params(),
            };
            save_backup(&self.backup_path, &snap)?;
            self.backup = Some(snap);
        }
        Ok(())
    }

    pub fn state(&self) -> PointerState {
        let (orig_speed, orig_prec) = match &self.backup {
            Some(b) => (b.original_speed, precision_from_params(&b.original_mouse_params)),
            None => (self.current_speed, precision_from_params(&self.current_params)),
        };
        PointerState {
            speed: self.current_speed,
            precision_mode: precision_from_params(&self.current_params),
            original_speed: orig_speed,
            original_precision: orig_prec,
            modified: self.backup.is_some(),
            recovered_from_crash: self.recovered_from_crash,
            dpi_supported: false, // Sin protocolo HID DPI comprobado -> no enviar tramas a ciegas
        }
    }

    pub fn set_speed(&mut self, speed: u32) -> Result<PointerState, String> {
        let target = speed.clamp(1, 20);
        self.ensure_backup()?;
        if !write_windows_speed(target) {
            return Err("Windows no permitió cambiar la velocidad del puntero.".into());
        }
        self.current_speed = target;
        self.recovered_from_crash = false;
        Ok(self.state())
    }

    pub fn set_precision(&mut self, enabled: bool) -> Result<PointerState, String> {
        self.ensure_backup()?;
        let mut next = self.current_params;
        next[2] = if enabled { 1 } else { 0 };
        if !write_windows_mouse_params(&next) {
            return Err("Windows no permitió cambiar el modo precisión.".into());
        }
        self.current_params = next;
        self.recovered_from_crash = false;
        Ok(self.state())
    }

    pub fn restore(&mut self) -> PointerState {
        if let Some(b) = self.backup.take() {
            let _ = write_windows_speed(b.original_speed);
            let _ = write_windows_mouse_params(&b.original_mouse_params);
            remove_backup(&self.backup_path);
            self.current_speed = b.original_speed;
            self.current_params = b.original_mouse_params;
        }
        self.recovered_from_crash = false;
        self.state()
    }
}

pub type SharedPointer = std::sync::Arc<Mutex<PointerManager>>;

pub fn backup_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(BACKUP_FILE))
}

/// Restaura en salida limpia de la app.
pub fn restore_on_exit(app: &AppHandle) {
    if let Some(ptr) = app.try_state::<SharedPointer>() {
        if let Ok(mut mgr) = ptr.lock() {
            let _ = mgr.restore();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_serialization_roundtrip() {
        let b = PointerBackup {
            original_speed: 10,
            original_mouse_params: [6, 10, 1],
        };
        let json = serde_json::to_string(&b).unwrap();
        let dec: PointerBackup = serde_json::from_str(&json).unwrap();
        assert_eq!(b, dec);
        assert!(precision_from_params(&dec.original_mouse_params));
        assert!(!precision_from_params(&[6, 10, 0]));
    }
}
