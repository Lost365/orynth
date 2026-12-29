//! Lógica pura de remapeo: no depende de Windows, así que Interception puede reutilizarla.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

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

#[derive(Clone, Serialize, Deserialize)]
pub struct Store {
    pub active: String,
    pub profiles: BTreeMap<String, BTreeMap<u16, Action>>,
}

impl Default for Store {
    fn default() -> Self {
        Store { active: "General".into(), profiles: BTreeMap::from([("General".into(), BTreeMap::new())]) }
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
        Engine { store, enabled: true, held: HashMap::new() }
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
        store.profiles.get_mut("General").unwrap().extend(entries);
        Engine::new(store)
    }

    #[test]
    fn default_store_has_general_profile() {
        let store = Store::default();
        assert_eq!(store.active, "General");
        assert!(store.profiles.contains_key("General"));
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
        store.profiles.get_mut("General").unwrap().insert(0x3a, Action::Key { code: 0x01 });
        store.profiles.insert("Juego".into(), BTreeMap::from([(0x3a, Action::Key { code: 0x1d })]));
        let mut engine = Engine::new(store);

        assert_eq!(engine.resolve(0x3a, true).unwrap().0.codes(), vec![0x01]);
        engine.store.active = "Juego".into();

        // Al soltar, libera Esc (0x01), no Ctrl (0x1d).
        assert_eq!(engine.resolve(0x3a, false).unwrap().0.codes(), vec![0x01]);
        // Siguiente pulsación usa el nuevo perfil.
        assert_eq!(engine.resolve(0x3a, true).unwrap().0.codes(), vec![0x1d]);
    }

    #[test]
    fn combo_and_macro_actions() {
        let mut engine = engine_with(vec![
            (0x3b, Action::Combo { codes: vec![0x1d, 0x2e] }),
            (0x3c, Action::Macro { steps: vec![Step { codes: vec![0x1e], delay: 25 }] }),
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
