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
    /// Teclas extendidas F13..=F24 (se envían con VK_F13..=VK_F24).
    Fkey { n: u8 },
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
            Action::Disabled | Action::Macro { .. } | Action::Media { .. } | Action::Fkey { .. } => {
                vec![]
            }
        }
    }
}

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default)]
pub struct ProfileMeta {
    /// Ejecutables (.exe) asociados a este perfil.
    pub exes: Vec<String>,
    /// Identificador si proviene de un perfil por defecto.
    pub preset_id: Option<String>,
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
            m.insert(F5, Action::Combo { codes: vec![CTRL, SHIFT, M] }); // Discord silenciar mic
            m.insert(F6, Action::Combo { codes: vec![CTRL, TAB] });      // Overwolf overlay
        }
        "photoshop" | "edicion" => {
            // Atajos oficiales verificados de Adobe Photoshop para Windows
            m.insert(F1, Action::Key { code: B });                       // Pincel
            m.insert(F2, Action::Key { code: V });                       // Mover
            m.insert(F3, Action::Key { code: H });                       // Mano
            m.insert(F4, Action::Key { code: Z });                       // Zoom
            m.insert(F5, Action::Combo { codes: vec![CTRL, Z] });        // Deshacer
            m.insert(F6, Action::Combo { codes: vec![CTRL, SHIFT, Z] }); // Rehacer
            m.insert(F7, Action::Combo { codes: vec![CTRL, K0] });       // Ajustar a pantalla
            m.insert(F8, Action::Combo { codes: vec![CTRL, K1] });       // Vista 100 %
            m.insert(F9, Action::Combo { codes: vec![CTRL, J] });        // Duplicar capa
            m.insert(F10, Action::Combo { codes: vec![CTRL, G] });       // Agrupar capas
            m.insert(F11, Action::Combo { codes: vec![CTRL, SHIFT, E] });// Combinar visibles
            m.insert(F12, Action::Combo { codes: vec![CTRL, SHIFT, N] });// Nueva capa
        }
        "obs" | "streaming" | "streamlabs" => {
            // Sin atajos globales por defecto en OBS / Streamlabs -> Ctrl+Shift+F1..F8 (teclas reales en todos los teclados)
            m.insert(F1, Action::Combo { codes: vec![CTRL, SHIFT, F1] }); // Iniciar/detener transmisión
            m.insert(F2, Action::Combo { codes: vec![CTRL, SHIFT, F2] }); // Iniciar/detener grabación
            m.insert(F3, Action::Combo { codes: vec![CTRL, SHIFT, F3] }); // Pausar grabación / guardar repetición
            m.insert(F4, Action::Combo { codes: vec![CTRL, SHIFT, F4] }); // Silenciar micrófono
            m.insert(F5, Action::Combo { codes: vec![CTRL, SHIFT, F5] }); // Silenciar audio escritorio
            m.insert(F6, Action::Combo { codes: vec![CTRL, SHIFT, F6] }); // Escena 1
            m.insert(F7, Action::Combo { codes: vec![CTRL, SHIFT, F7] }); // Escena 2
            m.insert(F8, Action::Combo { codes: vec![CTRL, SHIFT, F8] }); // Escena 3
        }
        "discord" => {
            // Atajos oficiales verificados de Discord (pueden requerir foco si no son Keybinds globales)
            m.insert(F1, Action::Combo { codes: vec![CTRL, SHIFT, M] });  // Alternar silencio mic
            m.insert(F2, Action::Combo { codes: vec![CTRL, SHIFT, D] });  // Alternar ensordecer
            m.insert(F3, Action::Combo { codes: vec![SHIFT, GRAVE] });    // Overlay Discord
            m.insert(F4, Action::Combo { codes: vec![CTRL, SHIFT, F4] }); // Pulsar para hablar (asignar en Keybinds)
            m.insert(F5, Action::Combo { codes: vec![CTRL, SHIFT, F5] }); // Desconectar (asignar en Keybinds)
        }
        "overwolf" => {
            // Atajo oficial verificado de Overwolf Dock/Overlay
            m.insert(F1, Action::Combo { codes: vec![CTRL, TAB] });       // Dock / Menú Overwolf
            m.insert(F2, Action::Combo { codes: vec![CTRL, SHIFT, F2] }); // Acción app 1 (asignar en Overwolf)
            m.insert(F3, Action::Combo { codes: vec![CTRL, SHIFT, F3] }); // Acción app 2 (asignar en Overwolf)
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
            // Atajos oficiales Chrome / Edge / Firefox en Windows
            m.insert(F1, Action::Combo { codes: vec![CTRL, T] });        // Nueva pestaña
            m.insert(F2, Action::Combo { codes: vec![CTRL, W] });        // Cerrar pestaña
            m.insert(F3, Action::Combo { codes: vec![CTRL, SHIFT, T] }); // Reabrir pestaña
            m.insert(F4, Action::Combo { codes: vec![CTRL, N] });        // Nueva ventana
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
            profile_meta: BTreeMap::new(),
            settings: Settings::default(),
            defaults_initialized: false,
        };
        store.ensure_defaults();
        store
    }
}

impl Store {
    /// Asegura que los perfiles por defecto existan sin sobrescribir jamás perfiles ya existentes o modificados.
    /// Devuelve true si modificó el store.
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

        // Asegura que siempre exista al menos un perfil y que active apunte a uno válido.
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

        changed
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
        let exes = self
            .profile_meta
            .get(source)
            .map(|m| m.exes.clone())
            .unwrap_or_default();
        self.profiles.insert(trimmed.to_string(), map);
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

    pub fn assign_exe_to_profile(&mut self, exe: &str, target_profile: Option<&str>) -> Result<(), String> {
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
/// Respeta: solo juegos, vuelve al perfil previo al salir, y NO pisa cambios manuales dentro del mismo juego.
#[derive(Default, Debug, Clone, PartialEq, Eq)]
pub struct AutoSwitchState {
    pub current_game_key: Option<String>,
    pub previous_profile: Option<String>,
    pub manual_override: bool,
}

impl AutoSwitchState {
    /// Llamar cuando el usuario cambia el perfil manualmente.
    pub fn on_manual_switch(&mut self) {
        if self.current_game_key.is_some() {
            self.manual_override = true;
        }
    }

    /// Devuelve `Some(perfil_destino)` si corresponde cambiar el perfil activo.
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
                        return None; // no pisar el cambio manual hasta cambiar de juego
                    }
                    if let Some(target) = mapped_profile {
                        if target != active_profile {
                            return Some(target.to_string());
                        }
                    }
                    return None;
                }
                // Entramos a un juego nuevo (o cambiamos de un juego a otro).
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
                // Salimos del juego (o el foco fue a una app no-juego).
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
    /// Pausa física del hook por anticheat (se gestiona independientemente de `enabled`).
    pub paused_for_game: bool,
    pub active_game_exe: Option<String>,
    /// Teclas físicas presionadas y la acción que se les aplicó al bajar.
    held: HashMap<u16, Action>,
}

impl Engine {
    pub fn new(store: Store) -> Self {
        Engine {
            store,
            enabled: true,
            paused_for_game: false,
            active_game_exe: None,
            held: HashMap::new(),
        }
    }

    /// None = dejar pasar la tecla original.
    pub fn resolve(&mut self, code: u16, down: bool) -> Option<(Action, bool)> {
        if !down {
            // Se suelta lo mismo que se presionó, aunque el perfil haya cambiado.
            return self.held.remove(&code).map(|a| (a, false));
        }
        if let Some(a) = self.held.get(&code) {
            return Some((a.clone(), true)); // autorrepetición
        }
        if !self.enabled || self.paused_for_game {
            return None;
        }
        let action = self.store.profiles.get(&self.store.active)?.get(&code)?.clone();
        self.held.insert(code, action.clone());
        Some((action, false))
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
                // Ningún perfil por defecto modifica letras, números ni modificadores
                for &trigger in store.profiles[label].keys() {
                    let is_fn = (0x3b..=0x44).contains(&trigger) || trigger == 0x57 || trigger == 0x58;
                    assert!(is_fn, "Perfil {label} modificó tecla no-F: 0x{trigger:x}");
                }
            }
        }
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
        // Photoshop ya existía: NO debe sobrescribirse
        assert_eq!(store.profiles["Photoshop"].len(), 1);
        assert_eq!(store.profiles["Photoshop"][&59], Action::Disabled);
        // Al restaurar Photoshop, recupera las 12 teclas oficiales
        store.restore_default_profile("Photoshop").unwrap();
        assert_eq!(store.profiles["Photoshop"].len(), 12);
    }

    #[test]
    fn media_and_fkey_actions_serialize_and_resolve() {
        let mut engine = engine_with(vec![
            (0x3b, Action::Media { key: MediaKey::VolumeUp }),
            (0x3c, Action::Fkey { n: 13 }),
        ]);
        let json = serde_json::to_string(&engine.store).unwrap();
        assert!(json.contains("\"type\":\"media\""));
        assert!(json.contains("\"volume_up\""));
        assert!(json.contains("\"type\":\"fkey\""));

        let decoded: Store = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.profiles["Escritorio"][&0x3b], Action::Media { key: MediaKey::VolumeUp });
        assert_eq!(decoded.profiles["Escritorio"][&0x3c], Action::Fkey { n: 13 });

        let (a, repeat) = engine.resolve(0x3b, true).unwrap();
        assert!(!repeat);
        assert_eq!(a, Action::Media { key: MediaKey::VolumeUp });
        assert_eq!(MediaKey::VolumeUp.vk(), 0xAF);
        assert!(engine.resolve(0x3b, true).unwrap().1);
        assert!(engine.resolve(0x3b, false).is_some());
    }

    #[test]
    fn auto_switch_respects_manual_override_and_restores_previous() {
        let mut st = AutoSwitchState::default();

        // Entrar al juego 1 -> cambia a Juego genérico
        assert_eq!(
            st.on_foreground_game("Escritorio", true, Some("game:cs2"), Some("Juego genérico")),
            Some("Juego genérico".into())
        );
        // Usuario cambia a mano a Discord dentro de cs2 -> NO debe pisarlo
        st.on_manual_switch();
        assert_eq!(
            st.on_foreground_game("Discord", true, Some("game:cs2"), Some("Juego genérico")),
            None
        );
        // Al salir de cs2, respeta el cambio manual
        assert_eq!(
            st.on_foreground_game("Discord", true, None, None),
            None
        );
        // Al entrar a otro juego, vuelve a aplicar cambio automático
        assert_eq!(
            st.on_foreground_game("Discord", true, Some("game:valorant"), Some("Juego genérico")),
            Some("Juego genérico".into())
        );
        // Al salir sin cambio manual, restaura Discord (el perfil previo al juego)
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
            .set_profile_exes("Escritorio", vec!["C:\\Games\\Demo.EXE".into()])
            .unwrap();

        store
            .duplicate_profile("Escritorio", "Escritorio copia")
            .unwrap();
        assert_eq!(store.active, "Escritorio copia");
        assert_eq!(store.profiles["Escritorio copia"][&0x3a].codes(), vec![0x01]);
        assert_eq!(store.profile_meta["Escritorio copia"].exes, vec!["demo.exe"]);
        assert_eq!(store.profile_meta["Escritorio copia"].preset_id, None);
        assert!(store.duplicate_profile("Escritorio", "Escritorio copia").is_err());

        store.delete_profile("Escritorio copia").unwrap();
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
    fn key_remap_and_profile_switch_and_macro() {
        let mut engine = engine_with(vec![
            (0x3a, Action::Key { code: 0x01 }),
            (0x3b, Action::Combo { codes: vec![0x1d, 0x2e] }),
            (0x3c, Action::Macro { steps: vec![Step { codes: vec![0x1e], delay: 25 }] }),
        ]);
        assert_eq!(engine.resolve(0x3a, true).unwrap().0.codes(), vec![0x01]);
        engine.store.active = "OBS".into();
        assert_eq!(engine.resolve(0x3a, false).unwrap().0.codes(), vec![0x01]);

        engine.store.active = "Escritorio".into();
        assert_eq!(engine.resolve(0x3b, true).unwrap().0.codes(), vec![0x1d, 0x2e]);
        assert_eq!(engine.resolve(0x3b, false).unwrap().0.codes(), vec![0x1d, 0x2e]);
        let (m, _) = engine.resolve(0x3c, true).unwrap();
        assert!(matches!(m, Action::Macro { steps } if steps.len() == 1 && steps[0].delay == 25));
    }
}
