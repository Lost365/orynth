// [etiqueta, id, ancho]. id = scan code; +0x100 si es tecla extendida.
const k = (label, id, w = 1) => ({ label, id, w });
const seq = (labels, start) => [...labels].map((l, i) => k(l, start + i));
export const ROWS = [
  [k("Esc",1), ...["F1","F2","F3","F4","F5","F6","F7","F8","F9","F10"].map((l,i)=>k(l,0x3b+i)), k("F11",0x57), k("F12",0x58)],
  [k("`",0x29), ...seq("1234567890-=",2), k("Retroceso",0x0e,2), k("Ins",0x152), k("Inicio",0x147), k("RePág",0x149)],
  [k("Tab",0x0f,1.5), ...seq("QWERTYUIOP[]",0x10), k("\\",0x2b,1.5), k("Supr",0x153), k("Fin",0x14f), k("AvPág",0x151)],
  [k("Bloq Mayús",0x3a,1.75), ...seq("ASDFGHJKL;'",0x1e), k("Enter",0x1c,2.25)],
  [k("Shift",0x2a,2.25), ...seq("ZXCVBNM,./",0x2c), k("Shift der.",0x36,2.75), k("↑",0x148)],
  [k("Ctrl",0x1d,1.25), k("Win",0x15b,1.25), k("Alt",0x38,1.25), k("Espacio",0x39,6.25), k("AltGr",0x138,1.25), k("Menú",0x15d,1.25), k("Ctrl der.",0x11d,1.25), k("←",0x14b), k("↓",0x150), k("→",0x14d)],
];
export const KEYS = ROWS.flat();
export const nameOf = (id) => KEYS.find((x) => x.id === id)?.label ?? `0x${id.toString(16)}`;
export const MODS = [["Ctrl",0x1d],["Shift",0x2a],["Alt",0x38],["Win",0x15b]];

// Teclas que no están en la vista TKL (numérico y tecla <> ISO).
KEYS.push(...[["<>",0x56],["Bloq Num",0x145],["Num /",0x135],["Num *",0x37],["Num -",0x4a],["Num 7",0x47],["Num 8",0x48],["Num 9",0x49],["Num +",0x4e],["Num 4",0x4b],["Num 5",0x4c],["Num 6",0x4d],["Num 1",0x4f],["Num 2",0x50],["Num 3",0x51],["Num Enter",0x11c],["Num 0",0x52],["Num .",0x53]].map(([l,i]) => k(l,i)));
// KeyboardEvent.code en el mismo orden que KEYS.
export const CODES = ("Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Insert Home PageUp " +
  "Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash Delete End PageDown CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter " +
  "ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp ControlLeft MetaLeft AltLeft Space AltRight ContextMenu ControlRight ArrowLeft ArrowDown ArrowRight " +
  "IntlBackslash NumLock NumpadDivide NumpadMultiply NumpadSubtract Numpad7 Numpad8 Numpad9 NumpadAdd Numpad4 Numpad5 Numpad6 Numpad1 Numpad2 Numpad3 NumpadEnter Numpad0 NumpadDecimal").split(" ");
