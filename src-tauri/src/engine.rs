//! Lógica pura de remapeo: no depende de Windows, así que Interception puede reutilizarla.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

pub const DEFAULT_PROFILES: [(&str, &str); 5] = [
    ("escritorio", "Escritorio"),
    ("fps", "Juego genérico (FPS)"),
    ("edicion", "Edición"),
    ("streaming", "Streaming"),
    ("discord", "Discord"),
];

#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Action {
    Key { code: u16 },
    Combo { codes: Vec<u16> },
    Disabled,
    Macro { steps: Vec<Step> },
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Step {
    pub codes: Vec<u16>,
    pub delay: u64,
}

impl Action {
    pub fn codes(&self) -> Vec<u16> {
        match self {
            Action::Key { code } => vec![*code],
            Action::Combo { codes } => codes.clone(),
            Action::Disabled | Action::Macro { .. } => vec![],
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
    pub custom_game_exes: Vec<String>,
    pub ignored_game_exes: Vec<String>,
    /// Juegos (.exe) donde se pausará Orynth (se desinstala el hook por anticheat).
    pub paused_game_exes: Vec<String>,
    /// Atajo global de la rueda de perfiles (Fase 4).
    pub radial_hotkey: Vec<u16>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            auto_switch: true,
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
/// Se mantienen vacíos hasta que el usuario apruebe explícitamente qué teclas remapear en cada perfil.
pub fn default_preset_map(_preset_id: &str) -> BTreeMap<u16, Action> {
    BTreeMap::new()
}

pub fn preset_id_for_name(name: &str) -> Option<&'static str> {
    DEFAULT_PROFILES
        .iter()
        .find(|(_, label)| *label == name)
        .map(|(id, _)| *id)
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
    /// Asegura que los perfiles por defecto existan la primera vez sin sobrescribir perfiles existentes.
    /// Devuelve true si modificó el store.
    pub fn ensure_defaults(&mut self) -> bool {
        let mut changed = false;

        if !self.defaults_initialized {
            for (preset_id, label) in DEFAULT_PROFILES {
                if !self.profiles.contains_key(label) {
                    self.profiles
                        .insert(label.to_string(), default_preset_map(preset_id));
                }
                let meta = self.profile_meta.entry(label.to_string()).or_default();
                if meta.preset_id.is_none() {
                    meta.preset_id = Some(preset_id.to_string());
                }
            }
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
                preset_id: None, // una copia es un perfil personalizado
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

pub struct Engine {
    pub store: Store,
    pub enabled: bool,
    /// Teclas físicas presionadas y la acción que se les aplicó al bajar.
    held: HashMap<u16, Action>,
}

impl Engine {
    pub fn new(store: Store) -> Self {
        Engine {
            store,
            enabled: true,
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
        if !self.enabled {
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
    fn default_store_has_all_five_default_profiles_empty() {
        let store = Store::default();
        assert_eq!(store.active, "Escritorio");
        assert!(store.defaults_initialized);
        assert_eq!(store.profiles.len(), 5);
        for (preset_id, label) in DEFAULT_PROFILES {
            assert!(store.profiles.contains_key(label));
            assert!(store.profiles[label].is_empty());
            assert_eq!(
                store.profile_meta[label].preset_id.as_deref(),
                Some(preset_id)
            );
        }
    }

    #[test]
    fn legacy_profiles_json_deserializes_and_keeps_existing_profile() {
        let json = r#"{
            "active": "General",
            "profiles": {
                "General": {
                    "58": { "type": "key", "code": 1 }
                }
            }
        }"#;
        let mut store: Store = serde_json::from_str(json).unwrap();
        assert!(!store.defaults_initialized);
        assert!(store.ensure_defaults());
        assert_eq!(store.active, "General");
        assert!(store.profiles.contains_key("General"));
        assert_eq!(store.profiles["General"][&58].codes(), vec![1]);
        assert_eq!(store.profiles.len(), 6);
        assert!(!store.ensure_defaults());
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

        // No permite nombres duplicados
        assert!(store.duplicate_profile("Escritorio", "Escritorio copia").is_err());

        // Borrar el activo selecciona el primero restante
        store.delete_profile("Escritorio copia").unwrap();
        assert!(store.profiles.contains_key(&store.active));

        // Borrar hasta dejar exactamente uno
        let names: Vec<String> = store.profiles.keys().cloned().collect();
        for name in names.iter().skip(1) {
            store.delete_profile(name).unwrap();
        }
        assert_eq!(store.profiles.len(), 1);
        assert!(store.delete_profile(&names[0]).is_err());
    }

    #[test]
    fn restore_default_profile_resets_bindings_and_keeps_exes() {
        let mut store = Store::default();
        store
            .profiles
            .get_mut("Edición")
            .unwrap()
            .insert(0x3a, Action::Key { code: 0x01 });
        store
            .set_profile_exes("Edición", vec!["Photoshop.exe".into()])
            .unwrap();

        store.restore_default_profile("Edición").unwrap();
        assert!(store.profiles["Edición"].is_empty());
        assert_eq!(store.profile_meta["Edición"].exes, vec!["photoshop.exe"]);

        // Perfil personalizado no es restaurable
        store.duplicate_profile("Edición", "Mi Perfil").unwrap();
        assert!(store.restore_default_profile("Mi Perfil").is_err());

        // Recuperar perfiles por defecto borrados
        store.delete_profile("Discord").unwrap();
        assert_eq!(store.restore_missing_defaults(), 1);
        assert!(store.profiles.contains_key("Discord"));
    }

    #[test]
    fn exe_association_and_per_game_pause_are_independent() {
        let mut store = Store::default();
        store
            .set_profile_exes(
                "Juego genérico (FPS)",
                vec!["D:\\Steam\\valorant.exe".into(), "CS2".into(), "cs2.exe".into()],
            )
            .unwrap();
        assert_eq!(
            store.profile_meta["Juego genérico (FPS)"].exes,
            vec!["valorant.exe", "cs2.exe"]
        );
        assert_eq!(
            store.profile_for_exe("C:\\Games\\CS2.EXE").as_deref(),
            Some("Juego genérico (FPS)")
        );

        assert!(!store.is_game_paused("valorant.exe"));
        store.set_game_paused("C:\\Riot\\VALORANT.EXE", true).unwrap();
        assert!(store.is_game_paused("valorant.exe"));
        assert!(!store.is_game_paused("cs2.exe")); // el otro juego del mismo perfil NO se pausa
        store.set_game_paused("valorant.exe", false).unwrap();
        assert!(!store.is_game_paused("valorant.exe"));
    }

    #[test]
    fn unmapped_key_passes_through() {
        let mut engine = Engine::new(Store::default());
        assert!(engine.resolve(0x1e, true).is_none());
        assert!(engine.resolve(0x1e, false).is_none());
    }

    #[test]
    fn key_remap_handles_down_repeat_and_up() {
        let mut engine = engine_with(vec![(0x3a, Action::Key { code: 0x01 })]);

        let (a, repeat) = engine.resolve(0x3a, true).unwrap();
        assert!(!repeat);
        assert_eq!(a.codes(), vec![0x01]);

        let (a, repeat) = engine.resolve(0x3a, true).unwrap();
        assert!(repeat);
        assert_eq!(a.codes(), vec![0x01]);

        let (a, repeat) = engine.resolve(0x3a, false).unwrap();
        assert!(!repeat);
        assert_eq!(a.codes(), vec![0x01]);

        assert!(engine.resolve(0x3a, false).is_none());
    }

    #[test]
    fn disabled_key_blocks_without_emitting_codes() {
        let mut engine = engine_with(vec![(0x5b, Action::Disabled)]);
        let (a, repeat) = engine.resolve(0x5b, true).unwrap();
        assert!(!repeat);
        assert!(a.codes().is_empty());
        let (a, repeat) = engine.resolve(0x5b, false).unwrap();
        assert!(!repeat);
        assert!(a.codes().is_empty());
    }

    #[test]
    fn disabled_engine_releases_already_held_key_but_ignores_new_presses() {
        let mut engine = engine_with(vec![
            (0x3a, Action::Key { code: 0x01 }),
            (0x0f, Action::Key { code: 0x1c }),
        ]);

        assert!(engine.resolve(0x3a, true).is_some());
        engine.enabled = false;

        // Nueva tecla pasa sin remapear.
        assert!(engine.resolve(0x0f, true).is_none());
        // La que ya estaba presionada sí se libera con su acción original.
        let (a, repeat) = engine.resolve(0x3a, false).unwrap();
        assert!(!repeat);
        assert_eq!(a.codes(), vec![0x01]);
    }

    #[test]
    fn profile_switch_releases_original_action() {
        let mut store = Store::default();
        store
            .profiles
            .get_mut("Escritorio")
            .unwrap()
            .insert(0x3a, Action::Key { code: 0x01 });
        store
            .profiles
            .get_mut("Juego genérico (FPS)")
            .unwrap()
            .insert(0x3a, Action::Key { code: 0x1d });
        let mut engine = Engine::new(store);

        assert_eq!(engine.resolve(0x3a, true).unwrap().0.codes(), vec![0x01]);
        engine.store.active = "Juego genérico (FPS)".into();

        // Al soltar, libera Esc (0x01), no Ctrl (0x1d).
        assert_eq!(engine.resolve(0x3a, false).unwrap().0.codes(), vec![0x01]);
        // Siguiente pulsación usa el nuevo perfil.
        assert_eq!(engine.resolve(0x3a, true).unwrap().0.codes(), vec![0x1d]);
    }

    #[test]
    fn combo_and_macro_actions() {
        let mut engine = engine_with(vec![
            (0x3b, Action::Combo { codes: vec![0x1d, 0x2e] }),
            (
                0x3c,
                Action::Macro {
                    steps: vec![Step {
                        codes: vec![0x1e],
                        delay: 25,
                    }],
                },
            ),
        ]);

        assert_eq!(engine.resolve(0x3b, true).unwrap().0.codes(), vec![0x1d, 0x2e]);
        assert_eq!(engine.resolve(0x3b, false).unwrap().0.codes(), vec![0x1d, 0x2e]);

        let (m, repeat) = engine.resolve(0x3c, true).unwrap();
        assert!(!repeat);
        assert!(m.codes().is_empty());
        assert!(matches!(m, Action::Macro { steps } if steps.len() == 1 && steps[0].delay == 25));
        assert!(engine.resolve(0x3c, true).unwrap().1);
        assert!(engine.resolve(0x3c, false).is_some());
    }
}
