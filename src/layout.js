// Definición de teclas (id = scan code; +0x100 si es extendida) y layouts seleccionables por teclado.
const k = (label, id, w = 1, h = 1, x = null, y = null) => ({ label, id, w, h, x, y });
const seq = (labels, start) => [...labels].map((l, i) => k(l, start + i));

export const LAYOUT_OPTIONS = [
  { id: "tkl", label: "TKL (80%)" },
  { id: "ansi104", label: "ANSI 104 (Completo)" },
  { id: "75", label: "75% Compacto" },
  { id: "60", label: "60% Compacto" },
  { id: "iso_la", label: "ISO Latinoamericano (Ñ)" },
];

export const ROWS = [
  [k("Esc", 1), ...["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10"].map((l, i) => k(l, 0x3b + i)), k("F11", 0x57), k("F12", 0x58)],
  [k("`", 0x29), ...seq("1234567890-=", 2), k("Retroceso", 0x0e, 2), k("Ins", 0x152), k("Inicio", 0x147), k("RePág", 0x149)],
  [k("Tab", 0x0f, 1.5), ...seq("QWERTYUIOP[]", 0x10), k("\\", 0x2b, 1.5), k("Supr", 0x153), k("Fin", 0x14f), k("AvPág", 0x151)],
  [k("Bloq Mayús", 0x3a, 1.75), ...seq("ASDFGHJKL;'", 0x1e), k("Enter", 0x1c, 2.25)],
  [k("Shift", 0x2a, 2.25), ...seq("ZXCVBNM,./", 0x2c), k("Shift der.", 0x36, 2.75), k("↑", 0x148)],
  [k("Ctrl", 0x1d, 1.25), k("Win", 0x15b, 1.25), k("Alt", 0x38, 1.25), k("Espacio", 0x39, 6.25), k("AltGr", 0x138, 1.25), k("Menú", 0x15d, 1.25), k("Ctrl der.", 0x11d, 1.25), k("←", 0x14b), k("↓", 0x150), k("→", 0x14d)],
];

// Lista completa de teclas asignables (incluye Impr Pant, Bloq Despl, Pausa, <> ISO y NumPad).
export const KEYS = [
  ...ROWS.flat(),
  ...[
    ["<>", 0x56],
    ["Bloq Num", 0x145],
    ["Num /", 0x135],
    ["Num *", 0x37],
    ["Num -", 0x4a],
    ["Num 7", 0x47],
    ["Num 8", 0x48],
    ["Num 9", 0x49],
    ["Num +", 0x4e],
    ["Num 4", 0x4b],
    ["Num 5", 0x4c],
    ["Num 6", 0x4d],
    ["Num 1", 0x4f],
    ["Num 2", 0x50],
    ["Num 3", 0x51],
    ["Num Enter", 0x11c],
    ["Num 0", 0x52],
    ["Num .", 0x53],
    ["Impr Pant", 0x137],
    ["Bloq Despl", 0x46],
    ["Pausa", 0x45],
  ].map(([l, i]) => k(l, i)),
];

// Etiquetas amigables para ISO LA (comparten los mismos scan codes físicos).
const ISO_LABELS = {
  0x29: "|",
  0x0c: "'",
  0x0d: "¿",
  0x1a: "´",
  0x1b: "+",
  0x27: "Ñ",
  0x28: "{",
  0x2b: "}",
  0x35: "-",
};

export const nameOf = (id, layoutId = null) => {
  if (layoutId === "iso_la" && ISO_LABELS[id]) return ISO_LABELS[id];
  return KEYS.find((x) => x.id === id)?.label ?? `0x${id.toString(16)}`;
};

export const MODS = [
  ["Ctrl", 0x1d],
  ["Shift", 0x2a],
  ["Alt", 0x38],
  ["Win", 0x15b],
];

// KeyboardEvent.code en el mismo orden exacto que KEYS.
export const CODES = (
  "Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Insert Home PageUp " +
  "Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash Delete End PageDown CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter " +
  "ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp ControlLeft MetaLeft AltLeft Space AltRight ContextMenu ControlRight ArrowLeft ArrowDown ArrowRight " +
  "IntlBackslash NumLock NumpadDivide NumpadMultiply NumpadSubtract Numpad7 Numpad8 Numpad9 NumpadAdd Numpad4 Numpad5 Numpad6 Numpad1 Numpad2 Numpad3 NumpadEnter Numpad0 NumpadDecimal " +
  "PrintScreen ScrollLock Pause"
).split(" ");

function pushRow(boxes, items, y, startX = 0) {
  let x = startX;
  for (const item of items) {
    boxes.push({ x, y, w: item.w, h: item.h ?? 1, id: item.id, label: item.label });
    x += item.w;
  }
  return x;
}

function addNavAndArrows(boxes, navX, rowY) {
  pushRow(boxes, [k("Impr Pant", 0x137), k("Bloq Despl", 0x46), k("Pausa", 0x45)], 0, navX);
  pushRow(boxes, [k("Ins", 0x152), k("Inicio", 0x147), k("RePág", 0x149)], rowY, navX);
  pushRow(boxes, [k("Supr", 0x153), k("Fin", 0x14f), k("AvPág", 0x151)], rowY + 1, navX);
  boxes.push({ x: navX + 1, y: rowY + 3, w: 1, h: 1, id: 0x148, label: "↑" });
  pushRow(boxes, [k("←", 0x14b), k("↓", 0x150), k("→", 0x14d)], rowY + 4, navX);
}

function addNumpad(boxes, padX, rowY) {
  pushRow(boxes, [k("Bloq Num", 0x145), k("Num /", 0x135), k("Num *", 0x37), k("Num -", 0x4a)], rowY, padX);
  pushRow(boxes, [k("Num 7", 0x47), k("Num 8", 0x48), k("Num 9", 0x49)], rowY + 1, padX);
  boxes.push({ x: padX + 3, y: rowY + 1, w: 1, h: 2, id: 0x4e, label: "Num +" });
  pushRow(boxes, [k("Num 4", 0x4b), k("Num 5", 0x4c), k("Num 6", 0x4d)], rowY + 2, padX);
  pushRow(boxes, [k("Num 1", 0x4f), k("Num 2", 0x50), k("Num 3", 0x51)], rowY + 3, padX);
  boxes.push({ x: padX + 3, y: rowY + 3, w: 1, h: 2, id: 0x11c, label: "Num Enter" });
  pushRow(boxes, [k("Num 0", 0x52, 2), k("Num .", 0x53)], rowY + 4, padX);
}

function addAnsiMain(boxes, rowY, iso = false) {
  // Fila de números
  const numLabels = iso ? ["|", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "'", "¿"] : ["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "="];
  const numCodes = [0x29, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  pushRow(boxes, [...numLabels.map((l, i) => k(l, numCodes[i])), k("Retroceso", 0x0e, 2)], rowY);

  // Fila QWERTY
  if (iso) {
    pushRow(boxes, [k("Tab", 0x0f, 1.5), ...seq("QWERTYUIOP", 0x10), k("´", 0x1a), k("+", 0x1b)], rowY + 1);
    boxes.push({ x: 13.5, y: rowY + 1, w: 1.5, h: 2, id: 0x1c, label: "Enter" });
  } else {
    pushRow(boxes, [k("Tab", 0x0f, 1.5), ...seq("QWERTYUIOP[]", 0x10), k("\\", 0x2b, 1.5)], rowY + 1);
  }

  // Fila ASDF
  if (iso) {
    pushRow(boxes, [k("Bloq Mayús", 0x3a, 1.75), ...seq("ASDFGHJKL", 0x1e), k("Ñ", 0x27), k("{", 0x28), k("}", 0x2b)], rowY + 2);
  } else {
    pushRow(boxes, [k("Bloq Mayús", 0x3a, 1.75), ...seq("ASDFGHJKL;'", 0x1e), k("Enter", 0x1c, 2.25)], rowY + 2);
  }

  // Fila ZXCV
  if (iso) {
    pushRow(boxes, [k("Shift", 0x2a, 1.25), k("<>", 0x56), ...seq("ZXCVBNM", 0x2c), k(",", 0x33), k(".", 0x34), k("-", 0x35), k("Shift der.", 0x36, 2.75)], rowY + 3);
  } else {
    pushRow(boxes, [k("Shift", 0x2a, 2.25), ...seq("ZXCVBNM,./", 0x2c), k("Shift der.", 0x36, 2.75)], rowY + 3);
  }

  // Fila inferior
  pushRow(
    boxes,
    [k("Ctrl", 0x1d, 1.25), k("Win", 0x15b, 1.25), k("Alt", 0x38, 1.25), k("Espacio", 0x39, 6.25), k("AltGr", 0x138, 1.25), k("Menú", 0x15d, 1.25), k("Ctrl der.", 0x11d, 1.25)],
    rowY + 4
  );
}

function addFunctionRow(boxes) {
  boxes.push({ x: 0, y: 0, w: 1, h: 1, id: 1, label: "Esc" });
  pushRow(boxes, ["F1", "F2", "F3", "F4"].map((l, i) => k(l, 0x3b + i)), 0, 2);
  pushRow(boxes, ["F5", "F6", "F7", "F8"].map((l, i) => k(l, 0x3f + i)), 0, 6.5);
  pushRow(boxes, ["F9", "F10"].map((l, i) => k(l, 0x43 + i)).concat([k("F11", 0x57), k("F12", 0x58)]), 0, 11);
}

/** Construye `{ W, H, boxes }` para cualquier layout estándar (`tkl`, `ansi104`, `75`, `60`, `iso_la`). */
export function buildLayout(layoutId = "tkl") {
  const boxes = [];
  if (layoutId === "60") {
    addAnsiMain(boxes, 0, false);
    boxes[0].id = 1; // en 60% el usuario suele usar Esc en ` o asignarlo
    boxes[0].label = "Esc / `";
    return { W: 15, H: 5, boxes };
  }

  if (layoutId === "75") {
    pushRow(
      boxes,
      [k("Esc", 1), ...["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10"].map((l, i) => k(l, 0x3b + i)), k("F11", 0x57), k("F12", 0x58), k("Impr Pant", 0x137), k("Supr", 0x153)],
      0
    );
    const ry = 1.15;
    pushRow(boxes, [k("`", 0x29), ...seq("1234567890-=", 2), k("Retroceso", 0x0e, 2), k("Inicio", 0x147)], ry);
    pushRow(boxes, [k("Tab", 0x0f, 1.5), ...seq("QWERTYUIOP[]", 0x10), k("\\", 0x2b, 1.5), k("RePág", 0x149)], ry + 1);
    pushRow(boxes, [k("Bloq Mayús", 0x3a, 1.75), ...seq("ASDFGHJKL;'", 0x1e), k("Enter", 0x1c, 2.25), k("AvPág", 0x151)], ry + 2);
    pushRow(boxes, [k("Shift", 0x2a, 2.25), ...seq("ZXCVBNM,./", 0x2c), k("Shift der.", 0x36, 1.75), k("↑", 0x148), k("Fin", 0x14f)], ry + 3);
    pushRow(boxes, [k("Ctrl", 0x1d, 1.25), k("Win", 0x15b, 1.25), k("Alt", 0x38, 1.25), k("Espacio", 0x39, 6.25), k("AltGr", 0x138, 1), k("Ctrl der.", 0x11d, 1), k("←", 0x14b), k("↓", 0x150), k("→", 0x14d)], ry + 4);
    return { W: 16, H: ry + 5, boxes };
  }

  const rowY = 1.38;
  addFunctionRow(boxes);
  addAnsiMain(boxes, rowY, layoutId === "iso_la");
  addNavAndArrows(boxes, 15.4, rowY);

  if (layoutId === "ansi104") {
    addNumpad(boxes, 18.8, rowY);
    return { W: 22.8, H: rowY + 5, boxes };
  }

  return { W: 18.4, H: rowY + 5, boxes };
}
