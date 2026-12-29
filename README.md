# Orynth (remapeo, macros, bandeja, autoinicio, splash, detección USB)
Activa el autoinicio solo desde la app instalada (npm run tauri build), no desde dev.

## Requisitos (Windows)
Node 20+, Rust (rustup), Build Tools de Visual Studio con "Desarrollo para el escritorio con C++", WebView2.

## Ejecutar
    npm install
    npm run tauri icon ruta\a\logo.png    # obligatorio: genera src-tauri/icons
    npm run tauri dev

## Prueba rápida
Remapea Bloq Mayús a Esc, abre el Bloc de notas y pruébalo.
Si algo sale mal: clic en el icono de bandeja > Activar / desactivar, o Salir (usa el ratón).

## Estructura
- src-tauri/src/engine.rs  lógica de remapeo y perfiles (sin Windows)
- src-tauri/src/hook.rs    WH_KEYBOARD_LL + SendInput
- src-tauri/src/main.rs    bandeja, guardado, comandos
- src/layout.js            teclas del layout TKL (base ANSI)
- src/App.jsx              interfaz
