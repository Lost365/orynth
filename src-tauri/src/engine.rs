//! Lógica pura de remapeo: no depende de Windows, así que Interception puede reutilizarla.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

pub const DEFAULT_PROFILES: [(&str, &str); 9] = [
    ("escritorio", "Escritorio"),
    ("juego", "Juego genérico"),
    ("photoshop", "Photoshop"),
    ("obs", "OBS"),
    ("streamlabs", "Streamlabs"),
    ("discord", "Discord"),
    ("overwolf", "Overwolf"),
    ("multimedia", "Multimedia"),
    ("navegador", "Navegador"),
];

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(rename_all = "snake_case")]
pub enum MouseButton {
    Left,
    Right,
    Middle,
    WheelUp,
    WheelDown,
    X1,
    X2,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MediaKey {
    VolumeUp,
    VolumeDown,
    VolumeMute,
    PlayPause,
    PrevTrack,
    NextTrack,
}

impl MediaKey {
    /// Código Virtual Key oficial de Windows (winuser.h).
    pub fn vk(self) -> u16 {
        match self {
            MediaKey::VolumeMute => 0xAD,
            MediaKey::VolumeDown => 0xAE,
            MediaKey::VolumeUp => 0xAF,
            MediaKey::NextTrack => 0xB0,
            MediaKey::PrevTrack => 0xB1,
            MediaKey::PlayPause => 0xB3,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Action {
    Key { code: u16 },
    Combo { codes: Vec<u16> },
    Disabled,
    Macro { steps: Vec<Step> },
    Media { key: MediaKey },
    /// Teclas extendidas F13..=F24 (compatibilidad con perfiles antiguos).
    Fkey { n: u8 },
    /// Abre la rueda de perfiles estilo GTA V.
    Radial,
    /// Emite un botón de mouse.
    Mouse { button: MouseButton },
    /// Acción distinta para toque corto y pulsación larga.
    #[serde(rename = "taphold")]
    TapHold {
        tap: Box<Action>,
        hold: Box<Action>,
        #[serde(default = "default_tap_hold_ms")]
        threshold_ms: u64,
    },
}

pub fn default_tap_hold_ms() -> u64 {
    220
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Step {
    pub codes: Vec<u16>,
    pub delay: u64,
}

impl Action {
    pub fn codes(&self) -> Vec<u16> {
        match self {
            Action::Key { code } => vec![*code],
            Action::Combo { codes } => codes.clone(),
            Action::Disabled
            | Action::Macro { .. }
            | Action::Media { .. }
            | Action::Fkey { .. }
            | Action::Radial
            | Action::Mouse { .. }
            | Action::TapHold { .. } => vec![],
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ProfileMeta {
    /// Ejecutables (.exe) asociados a este perfil.
    pub exes: Vec<String>,
    /// Identificador si proviene de un perfil por defecto.
    pub preset_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum ActionWheelKind {
    Media { key: MediaKey },
    Program { path: String },
    Macro { steps: Vec<Step> },
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct ActionWheelItem {
    pub id: String,
    pub label: String,
    pub kind: ActionWheelKind,
    /// Los programas importados desde un archivo siempre llegan con `trusted = false`
    /// y requieren confirmación explícita del usuario antes de ejecutarse.
    #[serde(default = "default_true")]
    pub trusted: bool,
}

fn default_true() -> bool {
    true
}

pub fn default_action_wheel() -> Vec<ActionWheelItem> {
    vec![
        ActionWheelItem {
            id: "aw-mute".into(),
            label: "Silenciar".into(),
            kind: ActionWheelKind::Media {
                key: MediaKey::VolumeMute,
            },
            trusted: true,
        },
        ActionWheelItem {
            id: "aw-voldown".into(),
            label: "Volumen -".into(),
            kind: ActionWheelKind::Media {
                key: MediaKey::VolumeDown,
            },
            trusted: true,
        },
        ActionWheelItem {
            id: "aw-volup".into(),
            label: "Volumen +".into(),
            kind: ActionWheelKind::Media {
                key: MediaKey::VolumeUp,
            },
            trusted: true,
        },
        ActionWheelItem {
            id: "aw-prev".into(),
            label: "Anterior".into(),
            kind: ActionWheelKind::Media {
                key: MediaKey::PrevTrack,
            },
            trusted: true,
        },
        ActionWheelItem {
            id: "aw-play".into(),
            label: "Play / Pausa".into(),
            kind: ActionWheelKind::Media {
                key: MediaKey::PlayPause,
            },
            trusted: true,
        },
        ActionWheelItem {
            id: "aw-next".into(),
            label: "Siguiente".into(),
            kind: ActionWheelKind::Media {
                key: MediaKey::NextTrack,
            },
            trusted: true,
        },
    ]
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct Settings {
    pub auto_switch: bool,
    /// Interruptor independiente del ajuste de Windows. Activado por defecto.
    pub animations_enabled: bool,
    pub custom_game_exes: Vec<String>,
    pub ignored_game_exes: Vec<String>,
    /// Juegos (.exe) donde se pausará Orynth (se desinstala el hook por anticheat).
    pub paused_game_exes: Vec<String>,
    /// Atajo global de la rueda de perfiles (scan codes). Por defecto: Ctrl + Alt + Espacio.
    pub radial_hotkey: Vec<u16>,
    /// Atajo global de la rueda de acciones (scan codes). Por defecto: Ctrl + Alt + A.
    pub action_wheel_hotkey: Vec<u16>,
    /// Sectores configurados en la rueda de acciones (multimedia, programas y macros).
    pub action_wheel: Vec<ActionWheelItem>,
    /// Atajo global de emergencia (detiene macros, suelta teclas y pausa remapeo). Por defecto: Ctrl + Alt + Esc.
    pub emergency_hotkey: Vec<u16>,
    /// Nombres personalizados por el usuario para dispositivos (por `ContainerId`).
    pub device_aliases: BTreeMap<String, String>,
    /// Layout de teclado elegido por el usuario (por `ContainerId`): tkl, ansi104, 75, 60, iso_la.
    pub device_layouts: BTreeMap<String, String>,
    /// Indica si el usuario ya vio la guía corta inicial.
    pub onboarding_done: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            auto_switch: true,
            animations_enabled: true,
            custom_game_exes: Vec::new(),
            ignored_game_exes: Vec::new(),
            paused_game_exes: Vec::new(),
            radial_hotkey: vec![0x1d, 0x38, 0x39], // Ctrl + Alt + Espacio
            action_wheel_hotkey: vec![0x1d, 0x38, 0x1e], // Ctrl + Alt + A
            action_wheel: default_action_wheel(),
            emergency_hotkey: vec![0x1d, 0x38, 0x01], // Ctrl + Alt + Esc
            device_aliases: BTreeMap::new(),
            device_layouts: BTreeMap::new(),
            onboarding_done: false,
        }
    }
}

pub const PROFILE_EXPORT_FORMAT: &str = "orynth-profile";
pub const PROFILE_EXPORT_VERSION: u32 = 1;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExportedProfile {
    pub format: String,
    pub version: u32,
    pub name: String,
    #[serde(default)]
    pub keys: BTreeMap<u16, Action>,
    #[serde(default)]
    pub mouse: BTreeMap<MouseButton, Action>,
    #[serde(default)]
    pub meta: ProfileMeta,
    #[serde(default)]
    pub action_wheel: Vec<ActionWheelItem>,
}

pub fn is_valid_layout_id(id: &str) -> bool {
    matches!(id, "tkl" | "ansi104" | "75" | "60" | "iso_la")
}

fn validate_scancode(code: u16) -> Result<(), String> {
    if code == 0 || code > 0x1ff {
        return Err(format!("Scan code inválido: 0x{code:x}."));
    }
    Ok(())
}

fn validate_action(action: &Action) -> Result<(), String> {
    match action {
        Action::Key { code } => validate_scancode(*code),
        Action::Combo { codes } => {
            if codes.is_empty() || codes.len() > 8 {
                return Err("Una combinación debe tener entre 1 y 8 teclas.".into());
            }
            for &c in codes {
                validate_scancode(c)?;
            }
            Ok(())
        }
        Action::Disabled | Action::Media { .. } | Action::Radial => Ok(()),
        Action::Fkey { n } => {
            if !(13..=24).contains(n) {
                return Err(format!("Tecla F extendida inválida: F{n}."));
            }
            Ok(())
        }
        Action::Mouse { button } => {
            if *button == MouseButton::Left {
                return Err("No se permite asignar ni remapear el clic izquierdo.".into());
            }
            Ok(())
        }
        Action::TapHold {
            tap,
            hold,
            threshold_ms,
        } => {
            if *threshold_ms < 50 || *threshold_ms > 5000 {
                return Err("El tiempo de pulsación larga debe estar entre 50 y 5000 ms.".into());
            }
            if matches!(tap.as_ref(), Action::TapHold { .. })
                || matches!(hold.as_ref(), Action::TapHold { .. })
            {
                return Err("No se permite anidar toque/pulsación larga dentro de sí mismo.".into());
            }
            validate_action(tap)?;
            validate_action(hold)?;
            Ok(())
        }
        Action::Macro { steps } => {
            if steps.is_empty() || steps.len() > 100 {
                return Err("Una macro debe tener entre 1 y 100 pasos.".into());
            }
            for step in steps {
                if step.codes.is_empty() || step.codes.len() > 8 {
                    return Err("Cada paso de macro debe tener entre 1 y 8 teclas.".into());
                }
                if step.delay > 60_000 {
                    return Err("La pausa de un paso de macro supera 60 000 ms.".into());
                }
                for &c in &step.codes {
                    validate_scancode(c)?;
                }
            }
            Ok(())
        }
    }
}

/// Normaliza un nombre o ruta de ejecutable a su basename en minúsculas (p. ej. "Juego.exe" -> "juego.exe").
pub fn normalize_exe(input: &str) -> Option<String> {
    let trimmed = input.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let base = trimmed
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(trimmed)
        .trim()
        .to_lowercase();
    if base.is_empty() {
        return None;
    }
    if base.ends_with(".exe") {
        Some(base)
    } else {
        Some(format!("{base}.exe"))
    }
}

fn normalize_exe_list(exes: Vec<String>) -> Vec<String> {
    let mut out = Vec::new();
    for raw in exes {
        if let Some(norm) = normalize_exe(&raw) {
            if !out.contains(&norm) {
                out.push(norm);
            }
        }
    }
    out
}

/// Mapa de remapeos por defecto para cada preset.
/// Solo usa F1-F12 como teclas de disparo (nunca cambia letras, números ni modificadores).
pub fn default_preset_map(preset_id: &str) -> BTreeMap<u16, Action> {
    const F1: u16 = 0x3b;
    const F2: u16 = 0x3c;
    const F3: u16 = 0x3d;
    const F4: u16 = 0x3e;
    const F5: u16 = 0x3f;
    const F6: u16 = 0x40;
    const F7: u16 = 0x41;
    const F8: u16 = 0x42;
    const F9: u16 = 0x43;
    const F10: u16 = 0x44;
    const F11: u16 = 0x57;
    const F12: u16 = 0x58;

    const CTRL: u16 = 0x1d;
    const SHIFT: u16 = 0x2a;
    const TAB: u16 = 0x0f;
    const GRAVE: u16 = 0x29;

    const B: u16 = 0x30;
    const V: u16 = 0x2f;
    const H: u16 = 0x23;
    const Z: u16 = 0x2c;
    const G: u16 = 0x22;
    const J: u16 = 0x24;
    const E: u16 = 0x12;
    const N: u16 = 0x31;
    const T: u16 = 0x14;
    const W: u16 = 0x11;
    const M: u16 = 0x32;
    const D: u16 = 0x20;
    const K0: u16 = 0x0b;
    const K1: u16 = 0x02;

    let mut m = BTreeMap::new();
    match preset_id {
        "escritorio" => {}
        "juego" | "fps" => {
            m.insert(F1, Action::Media { key: MediaKey::VolumeMute });
            m.insert(F2, Action::Media { key: MediaKey::VolumeDown });
            m.insert(F3, Action::Media { key: MediaKey::VolumeUp });
            m.insert(F4, Action::Media { key: MediaKey::PlayPause });
            m.insert(F5, Action::Combo { codes: vec![CTRL, SHIFT, M] });
            m.insert(F6, Action::Combo { codes: vec![CTRL, TAB] });
        }
        "photoshop" | "edicion" => {
            m.insert(F1, Action::Key { code: B });
            m.insert(F2, Action::Key { code: V });
            m.insert(F3, Action::Key { code: H });
            m.insert(F4, Action::Key { code: Z });
            m.insert(F5, Action::Combo { codes: vec![CTRL, Z] });
            m.insert(F6, Action::Combo { codes: vec![CTRL, SHIFT, Z] });
            m.insert(F7, Action::Combo { codes: vec![CTRL, K0] });
            m.insert(F8, Action::Combo { codes: vec![CTRL, K1] });
            m.insert(F9, Action::Combo { codes: vec![CTRL, J] });
            m.insert(F10, Action::Combo { codes: vec![CTRL, G] });
            m.insert(F11, Action::Combo { codes: vec![CTRL, SHIFT, E] });
            m.insert(F12, Action::Combo { codes: vec![CTRL, SHIFT, N] });
        }
        "obs" | "streaming" | "streamlabs" => {
            m.insert(F1, Action::Combo { codes: vec![CTRL, SHIFT, F1] });
            m.insert(F2, Action::Combo { codes: vec![CTRL, SHIFT, F2] });
            m.insert(F3, Action::Combo { codes: vec![CTRL, SHIFT, F3] });
            m.insert(F4, Action::Combo { codes: vec![CTRL, SHIFT, F4] });
            m.insert(F5, Action::Combo { codes: vec![CTRL, SHIFT, F5] });
            m.insert(F6, Action::Combo { codes: vec![CTRL, SHIFT, F6] });
            m.insert(F7, Action::Combo { codes: vec![CTRL, SHIFT, F7] });
            m.insert(F8, Action::Combo { codes: vec![CTRL, SHIFT, F8] });
        }
        "discord" => {
            m.insert(F1, Action::Combo { codes: vec![CTRL, SHIFT, M] });
            m.insert(F2, Action::Combo { codes: vec![CTRL, SHIFT, D] });
            m.insert(F3, Action::Combo { codes: vec![SHIFT, GRAVE] });
            m.insert(F4, Action::Combo { codes: vec![CTRL, SHIFT, F4] });
            m.insert(F5, Action::Combo { codes: vec![CTRL, SHIFT, F5] });
        }
        "overwolf" => {
            m.insert(F1, Action::Combo { codes: vec![CTRL, TAB] });
            m.insert(F2, Action::Combo { codes: vec![CTRL, SHIFT, F2] });
            m.insert(F3, Action::Combo { codes: vec![CTRL, SHIFT, F3] });
        }
        "multimedia" => {
            m.insert(F1, Action::Media { key: MediaKey::VolumeMute });
            m.insert(F2, Action::Media { key: MediaKey::VolumeDown });
            m.insert(F3, Action::Media { key: MediaKey::VolumeUp });
            m.insert(F4, Action::Media { key: MediaKey::PrevTrack });
            m.insert(F5, Action::Media { key: MediaKey::PlayPause });
            m.insert(F6, Action::Media { key: MediaKey::NextTrack });
        }
        "navegador" => {
            m.insert(F1, Action::Combo { codes: vec![CTRL, T] });
            m.insert(F2, Action::Combo { codes: vec![CTRL, W] });
            m.insert(F3, Action::Combo { codes: vec![CTRL, SHIFT, T] });
            m.insert(F4, Action::Combo { codes: vec![CTRL, N] });
        }
        _ => {}
    }
    m
}

pub fn preset_id_for_name(name: &str) -> Option<&'static str> {
    match name {
        "Juego genérico (FPS)" => Some("fps"),
        "Edición" => Some("edicion"),
        "Streaming" => Some("streaming"),
        other => DEFAULT_PROFILES
            .iter()
            .find(|(_, label)| *label == other)
            .map(|(id, _)| *id),
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Store {
    pub active: String,
    pub profiles: BTreeMap<String, BTreeMap<u16, Action>>,
    /// Remapeos de botones del mouse por perfil (compatible con todos los perfiles y apps).
    #[serde(default)]
    pub mouse_profiles: BTreeMap<String, BTreeMap<MouseButton, Action>>,
    #[serde(default)]
    pub profile_meta: BTreeMap<String, ProfileMeta>,
    #[serde(default)]
    pub settings: Settings,
    #[serde(default)]
    pub defaults_initialized: bool,
}

impl Default for Store {
    fn default() -> Self {
        let mut store = Store {
            active: DEFAULT_PROFILES[0].1.into(),
            profiles: BTreeMap::new(),
            mouse_profiles: BTreeMap::new(),
            profile_meta: BTreeMap::new(),
            settings: Settings::default(),
            defaults_initialized: false,
        };
        store.ensure_defaults();
        store
    }
}

impl Store {
    /// Asegura que los perfiles por defecto existan sin sobrescribir perfiles modificados,
    /// y elimina cualquier intento de remapear o desactivar el clic izquierdo.
    pub fn ensure_defaults(&mut self) -> bool {
        let mut changed = false;

        for (preset_id, label) in DEFAULT_PROFILES {
            if !self.profiles.contains_key(label) {
                self.profiles
                    .insert(label.to_string(), default_preset_map(preset_id));
                self.profile_meta.insert(
                    label.to_string(),
                    ProfileMeta {
                        exes: Vec::new(),
                        preset_id: Some(preset_id.to_string()),
                    },
                );
                changed = true;
            } else {
                let meta = self.profile_meta.entry(label.to_string()).or_default();
                if meta.preset_id.is_none() {
                    meta.preset_id = Some(preset_id.to_string());
                    changed = true;
                }
            }
        }

        if !self.defaults_initialized {
            self.defaults_initialized = true;
            changed = true;
        }

        if self.profiles.is_empty() {
            let (preset_id, label) = DEFAULT_PROFILES[0];
            self.profiles
                .insert(label.to_string(), default_preset_map(preset_id));
            self.profile_meta.insert(
                label.to_string(),
                ProfileMeta {
                    exes: Vec::new(),
                    preset_id: Some(preset_id.to_string()),
                },
            );
            self.active = label.to_string();
            changed = true;
        } else if !self.profiles.contains_key(&self.active) {
            if let Some(first) = self.profiles.keys().next().cloned() {
                self.active = first;
                changed = true;
            }
        }

        // El clic izquierdo nunca puede remapease ni desactivarse, sin excepciones.
        for map in self.mouse_profiles.values_mut() {
            if map.remove(&MouseButton::Left).is_some() {
                changed = true;
            }
        }

        changed
    }

    pub fn set_mouse_action(
        &mut self,
        profile: &str,
        button: MouseButton,
        action: Option<Action>,
    ) -> Result<(), String> {
        if button == MouseButton::Left {
            return Err("El clic izquierdo no se puede remapear ni desactivar.".into());
        }
        if !self.profiles.contains_key(profile) {
            return Err(format!("No existe el perfil «{profile}»."));
        }
        let map = self.mouse_profiles.entry(profile.to_string()).or_default();
        if let Some(act) = action {
            map.insert(button, act);
        } else {
            map.remove(&button);
        }
        Ok(())
    }

    pub fn duplicate_profile(&mut self, source: &str, new_name: &str) -> Result<(), String> {
        let trimmed = new_name.trim();
        if trimmed.is_empty() {
            return Err("Escribe un nombre para el perfil duplicado.".into());
        }
        if self.profiles.contains_key(trimmed) {
            return Err(format!("Ya existe un perfil llamado «{trimmed}»."));
        }
        let map = self
            .profiles
            .get(source)
            .cloned()
            .ok_or_else(|| format!("No existe el perfil «{source}»."))?;
        let mut mouse_map = self
            .mouse_profiles
            .get(source)
            .cloned()
            .unwrap_or_default();
        mouse_map.remove(&MouseButton::Left);

        let exes = self
            .profile_meta
            .get(source)
            .map(|m| m.exes.clone())
            .unwrap_or_default();
        self.profiles.insert(trimmed.to_string(), map);
        if !mouse_map.is_empty() {
            self.mouse_profiles.insert(trimmed.to_string(), mouse_map);
        }
        self.profile_meta.insert(
            trimmed.to_string(),
            ProfileMeta {
                exes,
                preset_id: None,
            },
        );
        self.active = trimmed.to_string();
        Ok(())
    }

    pub fn delete_profile(&mut self, name: &str) -> Result<(), String> {
        if self.profiles.len() <= 1 {
            return Err("Debe quedar al menos un perfil.".into());
        }
        if self.profiles.remove(name).is_none() {
            return Err(format!("No existe el perfil «{name}»."));
        }
        self.mouse_profiles.remove(name);
        self.profile_meta.remove(name);
        if self.active == name {
            if let Some(first) = self.profiles.keys().next().cloned() {
                self.active = first;
            }
        }
        Ok(())
    }

    pub fn restore_default_profile(&mut self, name: &str) -> Result<(), String> {
        if !self.profiles.contains_key(name) {
            return Err(format!("No existe el perfil «{name}»."));
        }
        let preset_id = self
            .profile_meta
            .get(name)
            .and_then(|m| m.preset_id.clone())
            .or_else(|| preset_id_for_name(name).map(str::to_string))
            .ok_or_else(|| format!("«{name}» no es un perfil por defecto."))?;
        let existing_exes = self
            .profile_meta
            .get(name)
            .map(|m| m.exes.clone())
            .unwrap_or_default();
        self.profiles
            .insert(name.to_string(), default_preset_map(&preset_id));
        self.mouse_profiles.remove(name);
        self.profile_meta.insert(
            name.to_string(),
            ProfileMeta {
                exes: existing_exes,
                preset_id: Some(preset_id),
            },
        );
        Ok(())
    }

    pub fn restore_missing_defaults(&mut self) -> usize {
        let mut added = 0;
        for (preset_id, label) in DEFAULT_PROFILES {
            if !self.profiles.contains_key(label) {
                self.profiles
                    .insert(label.to_string(), default_preset_map(preset_id));
                self.profile_meta.insert(
                    label.to_string(),
                    ProfileMeta {
                        exes: Vec::new(),
                        preset_id: Some(preset_id.to_string()),
                    },
                );
                added += 1;
            }
        }
        added
    }

    pub fn set_profile_exes(&mut self, name: &str, exes: Vec<String>) -> Result<(), String> {
        if !self.profiles.contains_key(name) {
            return Err(format!("No existe el perfil «{name}»."));
        }
        let normalized = normalize_exe_list(exes);
        let meta = self.profile_meta.entry(name.to_string()).or_default();
        meta.exes = normalized;
        Ok(())
    }

    pub fn assign_exe_to_profile(
        &mut self,
        exe: &str,
        target_profile: Option<&str>,
    ) -> Result<(), String> {
        let norm = normalize_exe(exe).ok_or_else(|| "Nombre de .exe no válido.".to_string())?;
        for meta in self.profile_meta.values_mut() {
            meta.exes.retain(|item| item != &norm);
        }
        if let Some(name) = target_profile {
            if !self.profiles.contains_key(name) {
                return Err(format!("No existe el perfil «{name}»."));
            }
            let meta = self.profile_meta.entry(name.to_string()).or_default();
            if !meta.exes.contains(&norm) {
                meta.exes.push(norm);
            }
        }
        Ok(())
    }

    pub fn set_game_paused(&mut self, exe: &str, paused: bool) -> Result<(), String> {
        let norm = normalize_exe(exe).ok_or_else(|| "Nombre de .exe no válido.".to_string())?;
        let list = &mut self.settings.paused_game_exes;
        if paused {
            if !list.contains(&norm) {
                list.push(norm);
                list.sort();
            }
        } else {
            list.retain(|item| item != &norm);
        }
        Ok(())
    }

    pub fn set_game_custom(&mut self, exe: &str, is_custom: bool) -> Result<(), String> {
        let norm = normalize_exe(exe).ok_or_else(|| "Nombre de .exe no válido.".to_string())?;
        if is_custom {
            self.settings.ignored_game_exes.retain(|i| i != &norm);
            if !self.settings.custom_game_exes.contains(&norm) {
                self.settings.custom_game_exes.push(norm);
                self.settings.custom_game_exes.sort();
            }
        } else {
            self.settings.custom_game_exes.retain(|i| i != &norm);
        }
        Ok(())
    }

    pub fn set_game_ignored(&mut self, exe: &str, ignored: bool) -> Result<(), String> {
        let norm = normalize_exe(exe).ok_or_else(|| "Nombre de .exe no válido.".to_string())?;
        if ignored {
            self.settings.custom_game_exes.retain(|i| i != &norm);
            if !self.settings.ignored_game_exes.contains(&norm) {
                self.settings.ignored_game_exes.push(norm);
                self.settings.ignored_game_exes.sort();
            }
        } else {
            self.settings.ignored_game_exes.retain(|i| i != &norm);
        }
        Ok(())
    }

    pub fn set_device_alias(&mut self, device_id: &str, alias: &str) -> Result<(), String> {
        let id = device_id.trim();
        if id.is_empty() {
            return Err("ID de dispositivo inválido.".into());
        }
        let cleaned = alias.trim();
        if cleaned.is_empty() {
            self.settings.device_aliases.remove(id);
        } else {
            self.settings
                .device_aliases
                .insert(id.to_string(), cleaned.to_string());
        }
        Ok(())
    }

    pub fn set_device_layout(&mut self, device_id: &str, layout_id: &str) -> Result<(), String> {
        let id = device_id.trim();
        if id.is_empty() {
            return Err("ID de dispositivo inválido.".into());
        }
        let lay = layout_id.trim();
        if !is_valid_layout_id(lay) {
            return Err(format!("Layout desconocido: «{lay}»."));
        }
        self.settings
            .device_layouts
            .insert(id.to_string(), lay.to_string());
        Ok(())
    }

    pub fn set_onboarding_done(&mut self, done: bool) {
        self.settings.onboarding_done = done;
    }

    pub fn rename_profile(&mut self, old_name: &str, new_name: &str) -> Result<(), String> {
        let trimmed = new_name.trim();
        if trimmed.is_empty() {
            return Err("Escribe un nombre para el perfil.".into());
        }
        if !self.profiles.contains_key(old_name) {
            return Err(format!("No existe el perfil «{old_name}»."));
        }
        if old_name == trimmed {
            return Ok(());
        }
        if self.profiles.contains_key(trimmed) {
            return Err(format!("Ya existe un perfil llamado «{trimmed}»."));
        }
        let map = self.profiles.remove(old_name).unwrap();
        self.profiles.insert(trimmed.to_string(), map);

        if let Some(mouse_map) = self.mouse_profiles.remove(old_name) {
            self.mouse_profiles.insert(trimmed.to_string(), mouse_map);
        }
        if let Some(meta) = self.profile_meta.remove(old_name) {
            self.profile_meta.insert(trimmed.to_string(), meta);
        }
        if self.active == old_name {
            self.active = trimmed.to_string();
        }
        Ok(())
    }

    pub fn export_profile(&self, name: &str) -> Result<String, String> {
        let keys = self
            .profiles
            .get(name)
            .cloned()
            .ok_or_else(|| format!("No existe el perfil «{name}»."))?;
        let mut mouse = self.mouse_profiles.get(name).cloned().unwrap_or_default();
        mouse.remove(&MouseButton::Left);
        let meta = self.profile_meta.get(name).cloned().unwrap_or_default();
        let exported = ExportedProfile {
            format: PROFILE_EXPORT_FORMAT.to_string(),
            version: PROFILE_EXPORT_VERSION,
            name: name.to_string(),
            keys,
            mouse,
            meta,
            action_wheel: Vec::new(),
        };
        serde_json::to_string_pretty(&exported).map_err(|e| e.to_string())
    }

    pub fn import_profile(&mut self, json_str: &str) -> Result<String, String> {
        let trimmed = json_str.trim();
        if trimmed.is_empty() {
            return Err("El archivo está vacío.".into());
        }
        let parsed: ExportedProfile = serde_json::from_str(trimmed)
            .map_err(|e| format!("El archivo no es un JSON de perfil válido: {e}"))?;

        if parsed.format != PROFILE_EXPORT_FORMAT {
            return Err("Formato no reconocido: se esperaba un perfil exportado de Orynth.".into());
        }
        if parsed.version != PROFILE_EXPORT_VERSION {
            return Err(format!(
                "Versión de perfil no soportada: {} (esperada {}).",
                parsed.version, PROFILE_EXPORT_VERSION
            ));
        }

        let base_name = parsed.name.trim();
        if base_name.is_empty() {
            return Err("El perfil no tiene un nombre válido.".into());
        }
        if parsed.keys.len() > 256 {
            return Err("El perfil contiene demasiadas teclas remapeadas.".into());
        }
        for (&code, action) in &parsed.keys {
            validate_scancode(code)?;
            validate_action(action)?;
        }
        if parsed.mouse.contains_key(&MouseButton::Left) {
            return Err("El perfil intenta modificar el clic izquierdo, lo cual no está permitido.".into());
        }
        for action in parsed.mouse.values() {
            validate_action(action)?;
        }

        let mut target_name = base_name.to_string();
        if self.profiles.contains_key(&target_name) {
            let mut idx = 1;
            loop {
                let candidate = if idx == 1 {
                    format!("{base_name} (importado)")
                } else {
                    format!("{base_name} (importado {idx})")
                };
                if !self.profiles.contains_key(&candidate) {
                    target_name = candidate;
                    break;
                }
                idx += 1;
            }
        }

        let meta = ProfileMeta {
            exes: normalize_exe_list(parsed.meta.exes),
            preset_id: None,
        };
        self.profiles.insert(target_name.clone(), parsed.keys);
        if !parsed.mouse.is_empty() {
            self.mouse_profiles
                .insert(target_name.clone(), parsed.mouse);
        }
        self.profile_meta.insert(target_name.clone(), meta);
        // Cualquier programa importado desde un archivo llega SIEMPRE sin confirmar (trusted = false).
        for mut item in parsed.action_wheel {
            if matches!(item.kind, ActionWheelKind::Program { .. }) {
                item.trusted = false;
            }
            if !item.id.trim().is_empty() && !item.label.trim().is_empty() {
                if !self.settings.action_wheel.iter().any(|x| x.id == item.id) {
                    self.settings.action_wheel.push(item);
                }
            }
        }
        self.active = target_name.clone();
        Ok(target_name)
    }

    pub fn set_action_wheel(&mut self, items: Vec<ActionWheelItem>) -> Result<(), String> {
        if items.len() > 16 {
            return Err("La rueda de acciones admite como máximo 16 sectores.".into());
        }
        for item in &items {
            if item.id.trim().is_empty() || item.label.trim().is_empty() {
                return Err("Cada sector debe tener un identificador y un nombre.".into());
            }
            match &item.kind {
                ActionWheelKind::Media { .. } => {}
                ActionWheelKind::Program { path } => {
                    if path.trim().is_empty() {
                        return Err("La ruta del programa no puede estar vacía.".into());
                    }
                }
                ActionWheelKind::Macro { steps } => {
                    if steps.is_empty() || steps.len() > 100 {
                        return Err("Una macro de rueda debe tener entre 1 y 100 pasos.".into());
                    }
                }
            }
        }
        self.settings.action_wheel = items;
        Ok(())
    }

    pub fn trust_action_wheel_item(&mut self, id: &str) -> Result<Option<String>, String> {
        let item = self
            .settings
            .action_wheel
            .iter_mut()
            .find(|x| x.id == id)
            .ok_or_else(|| "No se encontró esa acción en la rueda.".to_string())?;
        item.trusted = true;
        if let ActionWheelKind::Program { path } = &item.kind {
            Ok(Some(path.clone()))
        } else {
            Ok(None)
        }
    }

    pub fn is_game_paused(&self, exe: &str) -> bool {
        let Some(norm) = normalize_exe(exe) else {
            return false;
        };
        self.settings.paused_game_exes.iter().any(|e| e == &norm)
    }

    pub fn profile_for_exe(&self, exe: &str) -> Option<String> {
        let norm = normalize_exe(exe)?;
        for (name, meta) in &self.profile_meta {
            if self.profiles.contains_key(name) && meta.exes.iter().any(|e| e == &norm) {
                return Some(name.clone());
            }
        }
        None
    }
}

/// Estado puro para cambio automático de perfil en juegos.
#[derive(Default, Debug, Clone, PartialEq, Eq)]
pub struct AutoSwitchState {
    pub current_game_key: Option<String>,
    pub previous_profile: Option<String>,
    pub manual_override: bool,
}

impl AutoSwitchState {
    pub fn on_manual_switch(&mut self) {
        if self.current_game_key.is_some() {
            self.manual_override = true;
        }
    }

    pub fn on_foreground_game(
        &mut self,
        active_profile: &str,
        auto_switch_enabled: bool,
        game_key: Option<&str>,
        mapped_profile: Option<&str>,
    ) -> Option<String> {
        if !auto_switch_enabled {
            return None;
        }
        match game_key {
            Some(gk) => {
                let same_game = self.current_game_key.as_deref() == Some(gk);
                if same_game {
                    if self.manual_override {
                        return None;
                    }
                    if let Some(target) = mapped_profile {
                        if target != active_profile {
                            return Some(target.to_string());
                        }
                    }
                    return None;
                }
                if self.current_game_key.is_none() {
                    self.previous_profile = Some(active_profile.to_string());
                }
                self.current_game_key = Some(gk.to_string());
                self.manual_override = false;
                if let Some(target) = mapped_profile {
                    if target != active_profile {
                        return Some(target.to_string());
                    }
                }
                None
            }
            None => {
                if self.current_game_key.is_some() {
                    self.current_game_key = None;
                    let prev = self.previous_profile.take();
                    let was_manual = self.manual_override;
                    self.manual_override = false;
                    if !was_manual {
                        if let Some(p) = prev {
                            if p != active_profile {
                                return Some(p);
                            }
                        }
                    }
                }
                None
            }
        }
    }
}

pub struct Engine {
    pub store: Store,
    pub enabled: bool,
    pub paused_for_game: bool,
    pub active_game_exe: Option<String>,
    /// Teclas físicas presionadas y la acción que se les aplicó al bajar.
    held: HashMap<u16, Action>,
    /// Botones del mouse presionados y la acción aplicada al bajar (se libera la misma al soltar).
    held_mouse: HashMap<MouseButton, Action>,
}

impl Engine {
    pub fn new(store: Store) -> Self {
        Engine {
            store,
            enabled: true,
            paused_for_game: false,
            active_game_exe: None,
            held: HashMap::new(),
            held_mouse: HashMap::new(),
        }
    }

    /// Teclado: None = dejar pasar la tecla original.
    pub fn resolve(&mut self, code: u16, down: bool) -> Option<(Action, bool)> {
        if !down {
            return self.held.remove(&code).map(|a| (a, false));
        }
        if let Some(a) = self.held.get(&code) {
            return Some((a.clone(), true));
        }
        if !self.enabled || self.paused_for_game {
            return None;
        }
        let action = self.store.profiles.get(&self.store.active)?.get(&code)?.clone();
        self.held.insert(code, action.clone());
        Some((action, false))
    }

    /// Botones con estado down/up del mouse. Clic izquierdo SIEMPRE pasa sin tocar.
    pub fn resolve_mouse(&mut self, button: MouseButton, down: bool) -> Option<(Action, bool)> {
        if button == MouseButton::Left {
            return None;
        }
        if !down {
            return self.held_mouse.remove(&button).map(|a| (a, false));
        }
        if let Some(a) = self.held_mouse.get(&button) {
            return Some((a.clone(), true));
        }
        if !self.enabled || self.paused_for_game {
            return None;
        }
        let action = self
            .store
            .mouse_profiles
            .get(&self.store.active)?
            .get(&button)?
            .clone();
        self.held_mouse.insert(button, action.clone());
        Some((action, false))
    }

    /// Eventos discretos de rueda (`WheelUp` / `WheelDown`) que no tienen evento up.
    pub fn resolve_mouse_impulse(&self, button: MouseButton) -> Option<Action> {
        if button == MouseButton::Left || !self.enabled || self.paused_for_game {
            return None;
        }
        self.store
            .mouse_profiles
            .get(&self.store.active)?
            .get(&button)
            .cloned()
    }

    /// Limpia todas las teclas y botones registrados como presionados (parada de emergencia).
    pub fn clear_held(&mut self) -> usize {
        let count = self.held.len() + self.held_mouse.len();
        self.held.clear();
        self.held_mouse.clear();
        count
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn engine_with(entries: Vec<(u16, Action)>) -> Engine {
        let mut store = Store::default();
        store.profiles.get_mut("Escritorio").unwrap().extend(entries);
        Engine::new(store)
    }

    #[test]
    fn default_store_has_all_ready_profiles() {
        let store = Store::default();
        assert_eq!(store.active, "Escritorio");
        assert!(store.defaults_initialized);
        assert_eq!(store.profiles.len(), DEFAULT_PROFILES.len());
        assert!(store.settings.animations_enabled);
        for (preset_id, label) in DEFAULT_PROFILES {
            assert!(store.profiles.contains_key(label));
            assert_eq!(
                store.profile_meta[label].preset_id.as_deref(),
                Some(preset_id)
            );
            if preset_id == "escritorio" {
                assert!(store.profiles[label].is_empty());
            } else {
                assert!(!store.profiles[label].is_empty());
                for &trigger in store.profiles[label].keys() {
                    let is_fn = (0x3b..=0x44).contains(&trigger) || trigger == 0x57 || trigger == 0x58;
                    assert!(is_fn, "Perfil {label} modificó tecla no-F: 0x{trigger:x}");
                }
            }
        }
    }

    #[test]
    fn left_click_cannot_be_remapped_or_disabled_ever() {
        let mut store = Store::default();
        assert!(store
            .set_mouse_action("Escritorio", MouseButton::Left, Some(Action::Disabled))
            .is_err());
        assert!(store
            .set_mouse_action(
                "Escritorio",
                MouseButton::Left,
                Some(Action::Key { code: 0x01 })
            )
            .is_err());

        // Incluso si viene en JSON editado a mano, ensure_defaults lo limpia y resolve_mouse lo ignora
        let mut rogue = BTreeMap::new();
        rogue.insert(MouseButton::Left, Action::Disabled);
        rogue.insert(MouseButton::X1, Action::Radial);
        store.mouse_profiles.insert("Escritorio".into(), rogue);
        assert!(store.ensure_defaults());
        assert!(!store.mouse_profiles["Escritorio"].contains_key(&MouseButton::Left));
        assert_eq!(store.mouse_profiles["Escritorio"][&MouseButton::X1], Action::Radial);

        let mut engine = Engine::new(store);
        assert!(engine.resolve_mouse(MouseButton::Left, true).is_none());
        assert!(engine.resolve_mouse(MouseButton::Left, false).is_none());
    }

    #[test]
    fn mouse_button_release_frees_original_action_after_profile_switch() {
        let mut store = Store::default();
        store
            .set_mouse_action("Escritorio", MouseButton::X1, Some(Action::Key { code: 0x01 }))
            .unwrap();
        store
            .set_mouse_action(
                "Juego genérico",
                MouseButton::X1,
                Some(Action::Media {
                    key: MediaKey::VolumeMute,
                }),
            )
            .unwrap();
        let mut engine = Engine::new(store);

        let (a_down, _) = engine.resolve_mouse(MouseButton::X1, true).unwrap();
        assert_eq!(a_down, Action::Key { code: 0x01 });

        // Cambia de perfil mientras el botón sigue presionado
        engine.store.active = "Juego genérico".into();

        // Al soltar, libera la misma acción (Esc) que se presionó
        let (a_up, _) = engine.resolve_mouse(MouseButton::X1, false).unwrap();
        assert_eq!(a_up, Action::Key { code: 0x01 });

        // Siguiente pulsación ya usa el perfil nuevo
        let (a_next, _) = engine.resolve_mouse(MouseButton::X1, true).unwrap();
        assert_eq!(
            a_next,
            Action::Media {
                key: MediaKey::VolumeMute
            }
        );

        // Rueda discreta
        engine
            .store
            .set_mouse_action(
                "Juego genérico",
                MouseButton::WheelUp,
                Some(Action::Media {
                    key: MediaKey::VolumeUp,
                }),
            )
            .unwrap();
        assert_eq!(
            engine.resolve_mouse_impulse(MouseButton::WheelUp),
            Some(Action::Media {
                key: MediaKey::VolumeUp
            })
        );
    }

    #[test]
    fn legacy_profiles_json_deserializes_and_never_overwrites_modified() {
        let json = r#"{
            "active": "Photoshop",
            "profiles": {
                "General": { "58": { "type": "key", "code": 1 } },
                "Photoshop": { "59": { "type": "disabled" } }
            }
        }"#;
        let mut store: Store = serde_json::from_str(json).unwrap();
        assert!(store.ensure_defaults());
        assert_eq!(store.active, "Photoshop");
        assert_eq!(store.profiles["General"][&58].codes(), vec![1]);
        assert_eq!(store.profiles["Photoshop"].len(), 1);
        assert_eq!(store.profiles["Photoshop"][&59], Action::Disabled);
        store.restore_default_profile("Photoshop").unwrap();
        assert_eq!(store.profiles["Photoshop"].len(), 12);
    }

    #[test]
    fn media_radial_and_mouse_actions_serialize_and_resolve() {
        let mut engine = engine_with(vec![
            (0x3b, Action::Media { key: MediaKey::VolumeUp }),
            (0x3c, Action::Radial),
        ]);
        engine
            .store
            .set_mouse_action("Escritorio", MouseButton::X2, Some(Action::Radial))
            .unwrap();

        let json = serde_json::to_string(&engine.store).unwrap();
        assert!(json.contains("\"type\":\"media\""));
        assert!(json.contains("\"type\":\"radial\""));
        assert!(json.contains("\"x2\""));

        let decoded: Store = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.profiles["Escritorio"][&0x3c], Action::Radial);
        assert_eq!(decoded.mouse_profiles["Escritorio"][&MouseButton::X2], Action::Radial);
    }

    #[test]
    fn auto_switch_respects_manual_override_and_restores_previous() {
        let mut st = AutoSwitchState::default();
        assert_eq!(
            st.on_foreground_game("Escritorio", true, Some("game:cs2"), Some("Juego genérico")),
            Some("Juego genérico".into())
        );
        st.on_manual_switch();
        assert_eq!(
            st.on_foreground_game("Discord", true, Some("game:cs2"), Some("Juego genérico")),
            None
        );
        assert_eq!(st.on_foreground_game("Discord", true, None, None), None);
        assert_eq!(
            st.on_foreground_game("Discord", true, Some("game:valorant"), Some("Juego genérico")),
            Some("Juego genérico".into())
        );
        assert_eq!(
            st.on_foreground_game("Juego genérico", true, None, None),
            Some("Discord".into())
        );
    }

    #[test]
    fn duplicate_delete_and_last_profile_guard() {
        let mut store = Store::default();
        store
            .profiles
            .get_mut("Escritorio")
            .unwrap()
            .insert(0x3a, Action::Key { code: 0x01 });
        store
            .set_mouse_action("Escritorio", MouseButton::X1, Some(Action::Radial))
            .unwrap();
        store
            .set_profile_exes("Escritorio", vec!["C:\\Games\\Demo.EXE".into()])
            .unwrap();

        store
            .duplicate_profile("Escritorio", "Escritorio copia")
            .unwrap();
        assert_eq!(store.active, "Escritorio copia");
        assert_eq!(store.profiles["Escritorio copia"][&0x3a].codes(), vec![0x01]);
        assert_eq!(
            store.mouse_profiles["Escritorio copia"][&MouseButton::X1],
            Action::Radial
        );
        assert_eq!(store.profile_meta["Escritorio copia"].exes, vec!["demo.exe"]);
        assert_eq!(store.profile_meta["Escritorio copia"].preset_id, None);
        assert!(store.duplicate_profile("Escritorio", "Escritorio copia").is_err());

        store.delete_profile("Escritorio copia").unwrap();
        assert!(!store.mouse_profiles.contains_key("Escritorio copia"));
        assert!(store.profiles.contains_key(&store.active));

        let names: Vec<String> = store.profiles.keys().cloned().collect();
        for name in names.iter().skip(1) {
            store.delete_profile(name).unwrap();
        }
        assert_eq!(store.profiles.len(), 1);
        assert!(store.delete_profile(&names[0]).is_err());
    }

    #[test]
    fn exe_association_and_per_game_pause_are_independent() {
        let mut store = Store::default();
        store
            .set_profile_exes(
                "Juego genérico",
                vec!["D:\\Steam\\valorant.exe".into(), "CS2".into(), "cs2.exe".into()],
            )
            .unwrap();
        assert_eq!(
            store.profile_for_exe("C:\\Games\\CS2.EXE").as_deref(),
            Some("Juego genérico")
        );
        store.set_game_paused("valorant.exe", true).unwrap();
        assert!(store.is_game_paused("VALORANT.EXE"));
        assert!(!store.is_game_paused("cs2.exe"));
    }

    #[test]
    fn device_alias_sets_and_clears_by_container_id() {
        let mut store = Store::default();
        store.set_device_alias("cid-kbd-1", "Mi Mecánico").unwrap();
        assert_eq!(
            store.settings.device_aliases.get("cid-kbd-1").map(String::as_str),
            Some("Mi Mecánico")
        );
        store.set_device_alias("cid-kbd-1", "   ").unwrap();
        assert!(!store.settings.device_aliases.contains_key("cid-kbd-1"));
    }

    #[test]
    fn device_layout_validates_and_persists() {
        let mut store = Store::default();
        for id in ["tkl", "ansi104", "75", "60", "iso_la"] {
            store.set_device_layout("cid-kbd-1", id).unwrap();
            assert_eq!(
                store.settings.device_layouts.get("cid-kbd-1").map(String::as_str),
                Some(id)
            );
        }
        assert!(store.set_device_layout("cid-kbd-1", "desconocido").is_err());
        assert!(store.set_device_layout("   ", "tkl").is_err());
    }

    #[test]
    fn rename_profile_moves_keys_mouse_meta_and_active() {
        let mut store = Store::default();
        store.duplicate_profile("Escritorio", "Original").unwrap();
        store
            .profiles
            .get_mut("Original")
            .unwrap()
            .insert(0x3a, Action::Key { code: 0x01 });
        store
            .set_mouse_action("Original", MouseButton::X1, Some(Action::Radial))
            .unwrap();
        store
            .set_profile_exes("Original", vec!["demo.exe".into()])
            .unwrap();

        assert!(store.rename_profile("Original", "   ").is_err());
        assert!(store.rename_profile("Original", "Photoshop").is_err());
        assert!(store.rename_profile("Inexistente", "Nuevo").is_err());

        store.rename_profile("Original", "Renombrado").unwrap();
        assert_eq!(store.active, "Renombrado");
        assert!(!store.profiles.contains_key("Original"));
        assert_eq!(store.profiles["Renombrado"][&0x3a].codes(), vec![0x01]);
        assert_eq!(
            store.mouse_profiles["Renombrado"][&MouseButton::X1],
            Action::Radial
        );
        assert_eq!(store.profile_meta["Renombrado"].exes, vec!["demo.exe"]);
    }

    #[test]
    fn export_and_import_profile_validates_strictly() {
        let mut store = Store::default();
        store.duplicate_profile("Escritorio", "Trabajo").unwrap();
        store
            .profiles
            .get_mut("Trabajo")
            .unwrap()
            .insert(0x3b, Action::Media { key: MediaKey::VolumeMute });
        store
            .set_mouse_action("Trabajo", MouseButton::X2, Some(Action::Radial))
            .unwrap();
        store
            .set_profile_exes("Trabajo", vec!["C:\\Apps\\Tool.EXE".into()])
            .unwrap();

        let json = store.export_profile("Trabajo").unwrap();
        let imported_name = store.import_profile(&json).unwrap();
        assert_eq!(imported_name, "Trabajo (importado)");
        assert_eq!(store.active, "Trabajo (importado)");
        assert_eq!(
            store.profiles["Trabajo (importado)"][&0x3b],
            Action::Media { key: MediaKey::VolumeMute }
        );
        assert_eq!(
            store.mouse_profiles["Trabajo (importado)"][&MouseButton::X2],
            Action::Radial
        );
        assert_eq!(store.profile_meta["Trabajo (importado)"].exes, vec!["tool.exe"]);

        // Rechaza archivo malformado, formato equivocado, versión inválida y clic izquierdo
        assert!(store.import_profile("").is_err());
        assert!(store.import_profile("{no-json").is_err());
        assert!(store
            .import_profile(r#"{"format":"otro","version":1,"name":"X"}"#)
            .is_err());
        assert!(store
            .import_profile(r#"{"format":"orynth-profile","version":99,"name":"X"}"#)
            .is_err());
        assert!(store
            .import_profile(r#"{"format":"orynth-profile","version":1,"name":"X","mouse":{"left":{"type":"disabled"}}}"#)
            .is_err());
        assert!(store
            .import_profile(r#"{"format":"orynth-profile","version":1,"name":"X","keys":{"0":{"type":"disabled"}}}"#)
            .is_err());
        assert!(store
            .import_profile(r#"{"format":"orynth-profile","version":1,"name":"X","keys":{"59":{"type":"macro","steps":[]}}}"#)
            .is_err());
    }

    #[test]
    fn onboarding_flag_defaults_false_and_updates() {
        let mut store = Store::default();
        assert!(!store.settings.onboarding_done);
        store.set_onboarding_done(true);
        assert!(store.settings.onboarding_done);
    }

    #[test]
    fn emergency_hotkey_defaults_and_persists() {
        let store = Store::default();
        assert_eq!(store.settings.emergency_hotkey, vec![0x1d, 0x38, 0x01]);
        let json = serde_json::to_string(&store).unwrap();
        let decoded: Store = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.settings.emergency_hotkey, vec![0x1d, 0x38, 0x01]);

        // Compatibilidad con profiles.json antiguo sin emergency_hotkey
        let legacy = r#"{"active":"Escritorio","profiles":{"Escritorio":{}}}"#;
        let legacy_store: Store = serde_json::from_str(legacy).unwrap();
        assert_eq!(legacy_store.settings.emergency_hotkey, vec![0x1d, 0x38, 0x01]);
    }

    #[test]
    fn clear_held_releases_keyboard_and_mouse_state() {
        let mut store = Store::default();
        store
            .profiles
            .get_mut("Escritorio")
            .unwrap()
            .insert(0x3b, Action::Key { code: 0x01 });
        store
            .set_mouse_action("Escritorio", MouseButton::X1, Some(Action::Key { code: 0x02 }))
            .unwrap();
        let mut engine = Engine::new(store);

        assert!(engine.resolve(0x3b, true).is_some());
        assert!(engine.resolve_mouse(MouseButton::X1, true).is_some());
        assert_eq!(engine.clear_held(), 2);
        assert!(engine.resolve(0x3b, false).is_none());
        assert!(engine.resolve_mouse(MouseButton::X1, false).is_none());
        assert_eq!(engine.clear_held(), 0);
    }

    #[test]
    fn taphold_serializes_and_validates() {
        let action = Action::TapHold {
            tap: Box::new(Action::Key { code: 0x01 }),
            hold: Box::new(Action::Key { code: 0x1d }),
            threshold_ms: 250,
        };
        let json = serde_json::to_string(&action).unwrap();
        assert!(json.contains("\"type\":\"taphold\""));
        assert!(json.contains("\"threshold_ms\":250"));
        let decoded: Action = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, action);
        assert!(validate_action(&decoded).is_ok());

        // Rechaza tiempo fuera de rango y anidado
        let bad_time = Action::TapHold {
            tap: Box::new(Action::Key { code: 0x01 }),
            hold: Box::new(Action::Key { code: 0x1d }),
            threshold_ms: 10,
        };
        assert!(validate_action(&bad_time).is_err());

        let nested = Action::TapHold {
            tap: Box::new(action),
            hold: Box::new(Action::Disabled),
            threshold_ms: 220,
        };
        assert!(validate_action(&nested).is_err());
    }

    #[test]
    fn imported_profile_program_items_start_untrusted() {
        let mut store = Store::default();
        let json = r#"{
            "format": "orynth-profile",
            "version": 1,
            "name": "ConPrograma",
            "keys": {},
            "mouse": {},
            "meta": { "exes": [] },
            "action_wheel": [
                {
                    "id": "aw-ext-app",
                    "label": "Calculadora",
                    "kind": { "type": "program", "path": "C:\\Windows\\System32\\calc.exe" },
                    "trusted": true
                }
            ]
        }"#;
        store.import_profile(json).unwrap();
        let item = store
            .settings
            .action_wheel
            .iter()
            .find(|x| x.id == "aw-ext-app")
            .unwrap();
        assert!(!item.trusted, "Un programa importado nunca debe venir confirmado");
        let path = store.trust_action_wheel_item("aw-ext-app").unwrap();
        assert_eq!(path.as_deref(), Some("C:\\Windows\\System32\\calc.exe"));
        assert!(store
            .settings
            .action_wheel
            .iter()
            .find(|x| x.id == "aw-ext-app")
            .unwrap()
            .trusted);
    }
}
