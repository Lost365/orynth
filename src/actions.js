import { nameOf } from "./layout.js";

export const MEDIA_LABELS = {
  volume_up: "Subir volumen",
  volume_down: "Bajar volumen",
  volume_mute: "Silenciar",
  play_pause: "Play / Pausa",
  prev_track: "Pista anterior",
  next_track: "Pista siguiente",
};

export const MOUSE_BUTTONS = [
  { id: "left", label: "Clic izquierdo", protected: true, hint: "Protegido (no modificable)" },
  { id: "right", label: "Clic derecho" },
  { id: "middle", label: "Clic central" },
  { id: "wheel_up", label: "Rueda arriba" },
  { id: "wheel_down", label: "Rueda abajo" },
  { id: "x2", label: "Lateral adelante" },
  { id: "x1", label: "Lateral atrás" },
];

export const MOUSE_BUTTON_NAMES = Object.fromEntries(
  MOUSE_BUTTONS.map((b) => [b.id, b.label])
);

export function mouseButtonLabel(id) {
  return MOUSE_BUTTON_NAMES[id] ?? id;
}

export function describeAction(a) {
  if (!a) return "";
  if (a.type === "disabled") return "Desactivada";
  if (a.type === "radial") return "Rueda de perfiles";
  if (a.type === "mouse") return mouseButtonLabel(a.button);
  if (a.type === "taphold") {
    return `Toque: ${describeAction(a.tap)} / Larga: ${describeAction(a.hold)} (${a.threshold_ms ?? 220} ms)`;
  }
  if (a.type === "key") return nameOf(a.code);
  if (a.type === "macro") return `Macro de ${a.steps.length} pasos`;
  if (a.type === "media") return MEDIA_LABELS[a.key] ?? a.key;
  if (a.type === "fkey") return `F${a.n}`;
  return (a.codes ?? []).map(nameOf).join(" + ");
}

export function formatHotkey(codes) {
  if (!codes?.length) return "Sin asignar";
  return codes.map(nameOf).join(" + ");
}

const CTRL = 0x1d;
const SHIFT = 0x2a;
const TAB = 0x0f;
const GRAVE = 0x29;
const B = 0x30;
const V = 0x2f;
const H = 0x23;
const Z = 0x2c;
const G = 0x22;
const J = 0x24;
const E = 0x12;
const N = 0x31;
const T = 0x14;
const W = 0x11;
const M = 0x32;
const D = 0x20;
const K0 = 0x0b;
const K1 = 0x02;
const K_MINUS = 0x0c;
const K_PLUS = 0x0d;
const F1 = 0x3b;
const F2 = 0x3c;
const F3 = 0x3d;
const F4 = 0x3e;
const F5 = 0x3f;
const F6 = 0x40;
const F7 = 0x41;
const F8 = 0x42;

export const ACTION_CATEGORIES = [
  {
    id: "orynth",
    label: "Orynth",
    note: "Acciones propias de Orynth y clics del mouse.",
    items: [
      { id: "or_radial", label: "Abrir rueda de perfiles", action: { type: "radial" } },
      { id: "or_m_right", label: "Clic derecho", action: { type: "mouse", button: "right" } },
      { id: "or_m_mid", label: "Clic central", action: { type: "mouse", button: "middle" } },
      { id: "or_m_x2", label: "Botón lateral adelante", action: { type: "mouse", button: "x2" } },
      { id: "or_m_x1", label: "Botón lateral atrás", action: { type: "mouse", button: "x1" } },
    ],
  },
  {
    id: "multimedia",
    label: "Multimedia",
    note: "Usa las teclas multimedia nativas de Windows (compatibles con todos los programas).",
    items: [
      { id: "vol_up", label: "Subir volumen", action: { type: "media", key: "volume_up" } },
      { id: "vol_down", label: "Bajar volumen", action: { type: "media", key: "volume_down" } },
      { id: "vol_mute", label: "Silenciar", action: { type: "media", key: "volume_mute" } },
      { id: "play_pause", label: "Play / Pausa", action: { type: "media", key: "play_pause" } },
      { id: "prev", label: "Pista anterior", action: { type: "media", key: "prev_track" } },
      { id: "next", label: "Pista siguiente", action: { type: "media", key: "next_track" } },
    ],
  },
  {
    id: "navegador",
    label: "Navegador",
    note: "Atajos oficiales comunes en Chrome, Edge y Firefox en Windows.",
    items: [
      { id: "br_new_tab", label: "Nueva pestaña", action: { type: "combo", codes: [CTRL, T] }, editable: true },
      { id: "br_close_tab", label: "Cerrar pestaña", action: { type: "combo", codes: [CTRL, W] }, editable: true },
      { id: "br_reopen_tab", label: "Reabrir pestaña cerrada", action: { type: "combo", codes: [CTRL, SHIFT, T] }, editable: true },
      { id: "br_new_win", label: "Nueva ventana", action: { type: "combo", codes: [CTRL, N] }, editable: true },
    ],
  },
  {
    id: "photoshop",
    label: "Photoshop",
    note: "Atajos oficiales predeterminados de Adobe Photoshop para Windows (editables).",
    items: [
      { id: "ps_brush", label: "Pincel", action: { type: "key", code: B }, editable: true },
      { id: "ps_move", label: "Mover", action: { type: "key", code: V }, editable: true },
      { id: "ps_hand", label: "Mano", action: { type: "key", code: H }, editable: true },
      { id: "ps_zoom", label: "Zoom", action: { type: "key", code: Z }, editable: true },
      { id: "ps_undo", label: "Deshacer", action: { type: "combo", codes: [CTRL, Z] }, editable: true },
      { id: "ps_redo", label: "Rehacer", action: { type: "combo", codes: [CTRL, SHIFT, Z] }, editable: true },
      { id: "ps_zoom_in", label: "Acercar", action: { type: "combo", codes: [CTRL, K_PLUS] }, editable: true },
      { id: "ps_zoom_out", label: "Alejar", action: { type: "combo", codes: [CTRL, K_MINUS] }, editable: true },
      { id: "ps_fit", label: "Ajustar a pantalla", action: { type: "combo", codes: [CTRL, K0] }, editable: true },
      { id: "ps_100", label: "Vista 100 %", action: { type: "combo", codes: [CTRL, K1] }, editable: true },
      { id: "ps_dup_layer", label: "Duplicar capa", action: { type: "combo", codes: [CTRL, J] }, editable: true },
      { id: "ps_group", label: "Agrupar capas", action: { type: "combo", codes: [CTRL, G] }, editable: true },
      { id: "ps_ungroup", label: "Desagrupar capas", action: { type: "combo", codes: [CTRL, SHIFT, G] }, editable: true },
      { id: "ps_merge", label: "Combinar visibles", action: { type: "combo", codes: [CTRL, SHIFT, E] }, editable: true },
      { id: "ps_new_layer", label: "Nueva capa", action: { type: "combo", codes: [CTRL, SHIFT, N] }, editable: true },
      { id: "ps_layers_panel", label: "Panel de capas", action: { type: "key", code: F7 }, editable: true },
    ],
  },
  {
    id: "discord",
    label: "Discord",
    note: "Aviso: los atajos de Discord pueden funcionar solo con Discord enfocado si no se configuran como atajos globales. Para hacerlos globales: Ajustes de usuario → Atajos de teclado (Keybinds).",
    items: [
      { id: "dc_mute", label: "Alternar silencio (mic)", action: { type: "combo", codes: [CTRL, SHIFT, M] }, editable: true },
      { id: "dc_deafen", label: "Alternar ensordecer", action: { type: "combo", codes: [CTRL, SHIFT, D] }, editable: true },
      { id: "dc_overlay", label: "Overlay de Discord", action: { type: "combo", codes: [SHIFT, GRAVE] }, editable: true },
      { id: "dc_ptt", label: "Pulsar para hablar", action: { type: "combo", codes: [CTRL, SHIFT, F4] }, editable: true },
      { id: "dc_leave", label: "Desconectar voz", action: { type: "combo", codes: [CTRL, SHIFT, F5] }, editable: true },
    ],
  },
  {
    id: "overwolf",
    label: "Overwolf",
    note: "Dock oficial: Ctrl + Tab. Para otras acciones de apps de Overwolf: Configuración → Overlay y atajos (Overlay & Hotkeys).",
    items: [
      { id: "ow_dock", label: "Dock / Overlay Overwolf", action: { type: "combo", codes: [CTRL, TAB] }, editable: true },
      { id: "ow_app1", label: "Acción de app 1", action: { type: "combo", codes: [CTRL, SHIFT, F2] }, editable: true },
      { id: "ow_app2", label: "Acción de app 2", action: { type: "combo", codes: [CTRL, SHIFT, F3] }, editable: true },
    ],
  },
  {
    id: "obs",
    label: "OBS Studio",
    note: "OBS no trae atajos globales por defecto. Usa Ctrl+Shift+F1 hasta F8 y regístralos en OBS: Ajustes → Atajos. Si el juego corre como administrador, ejecuta OBS también como administrador.",
    items: [
      { id: "obs_stream", label: "Iniciar/detener transmisión", action: { type: "combo", codes: [CTRL, SHIFT, F1] }, editable: true },
      { id: "obs_record", label: "Iniciar/detener grabación", action: { type: "combo", codes: [CTRL, SHIFT, F2] }, editable: true },
      { id: "obs_pause_rec", label: "Pausar/reanudar grabación", action: { type: "combo", codes: [CTRL, SHIFT, F3] }, editable: true },
      { id: "obs_mute_mic", label: "Silenciar micrófono", action: { type: "combo", codes: [CTRL, SHIFT, F4] }, editable: true },
      { id: "obs_mute_desk", label: "Silenciar audio escritorio", action: { type: "combo", codes: [CTRL, SHIFT, F5] }, editable: true },
      { id: "obs_scene1", label: "Escena 1", action: { type: "combo", codes: [CTRL, SHIFT, F6] }, editable: true },
      { id: "obs_scene2", label: "Escena 2", action: { type: "combo", codes: [CTRL, SHIFT, F7] }, editable: true },
      { id: "obs_scene3", label: "Escena 3", action: { type: "combo", codes: [CTRL, SHIFT, F8] }, editable: true },
    ],
  },
  {
    id: "streamlabs",
    label: "Streamlabs Desktop",
    note: "Streamlabs no trae atajos globales por defecto. Usa Ctrl+Shift+F1 hasta F8 y regístralos en: Ajustes → Atajos. Si el juego corre como administrador, ejecuta Streamlabs como administrador.",
    items: [
      { id: "sl_stream", label: "Iniciar/detener transmisión", action: { type: "combo", codes: [CTRL, SHIFT, F1] }, editable: true },
      { id: "sl_record", label: "Iniciar/detener grabación", action: { type: "combo", codes: [CTRL, SHIFT, F2] }, editable: true },
      { id: "sl_replay", label: "Guardar repetición", action: { type: "combo", codes: [CTRL, SHIFT, F3] }, editable: true },
      { id: "sl_mute_mic", label: "Silenciar micrófono", action: { type: "combo", codes: [CTRL, SHIFT, F4] }, editable: true },
      { id: "sl_mute_desk", label: "Silenciar audio escritorio", action: { type: "combo", codes: [CTRL, SHIFT, F5] }, editable: true },
      { id: "sl_scene1", label: "Escena 1", action: { type: "combo", codes: [CTRL, SHIFT, F6] }, editable: true },
      { id: "sl_scene2", label: "Escena 2", action: { type: "combo", codes: [CTRL, SHIFT, F7] }, editable: true },
      { id: "sl_scene3", label: "Escena 3", action: { type: "combo", codes: [CTRL, SHIFT, F8] }, editable: true },
    ],
  },
];

export const APP_SHORTCUT_GUIDES = [
  {
    name: "OBS Studio",
    keys: "F1–F8 → Ctrl+Shift+F1 hasta Ctrl+Shift+F8 (Transmisión, Grabación, Pausa, Mic, Audio, Escenas 1–3)",
    how: "Abre OBS → Ajustes → Atajos. Haz clic en cada acción y pulsa F1–F8 (con Orynth activo) o Ctrl+Shift+F1..F8.",
  },
  {
    name: "Streamlabs Desktop",
    keys: "F1–F8 → Ctrl+Shift+F1 hasta Ctrl+Shift+F8 (Transmisión, Grabación, Repetición, Mic, Audio, Escenas 1–3)",
    how: "Abre Streamlabs → Ajustes (engranaje) → Atajos. Registra cada acción pulsando F1–F8 o Ctrl+Shift+F1..F8.",
  },
  {
    name: "Discord",
    keys: "F1 → Ctrl+Shift+M, F2 → Ctrl+Shift+D, F3 → Shift+`, F4 → Ctrl+Shift+F4 (PTT), F5 → Ctrl+Shift+F5 (Colgar)",
    how: "Los atajos de Discord pueden funcionar solo con Discord enfocado si no los configuras como globales en Ajustes de usuario → Atajos de teclado (Keybinds).",
  },
  {
    name: "Overwolf",
    keys: "F1 → Ctrl+Tab (Dock/Overlay), F2 → Ctrl+Shift+F2, F3 → Ctrl+Shift+F3",
    how: "Abre Configuración de Overwolf → Overlay y atajos (Overlay & Hotkeys) para asignar Ctrl+Shift+F2 y F3 a tus apps.",
  },
];

export const PRESET_ICON_FALLBACK_ORDER = {
  "Juego genérico": "juego",
  "Juego genérico (FPS)": "juego",
  Escritorio: "escritorio",
  Photoshop: "photoshop",
  Edición: "photoshop",
  OBS: "obs",
  Streaming: "obs",
  Streamlabs: "streamlabs",
  Discord: "discord",
  Overwolf: "overwolf",
  Multimedia: "multimedia",
  Navegador: "navegador",
};
