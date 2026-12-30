<div align="center">
  <img src="brand/wordmark.png" alt="Orynth Utility" width="380" />

  <h3>Utilidad de código abierto para remapear teclados en Windows con interfaz 3D, detección automática de juegos y selector radial.</h3>

  <p>
    <img src="https://img.shields.io/badge/versi%C3%B3n-0.19.0-7a3aea?style=flat-square" alt="Versión 0.19.0" />
    <img src="https://img.shields.io/badge/licencia-MIT%20(Open%20Source)-4ad08a?style=flat-square" alt="Licencia MIT" />
    <img src="https://img.shields.io/badge/plataforma-Windows%2010%2F11%20x64-1a1a22?style=flat-square" alt="Windows 10/11 x64" />
    <img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/Rust-2021-orange?style=flat-square" alt="Rust" />
    <img src="https://img.shields.io/badge/Three.js-0.170-black?style=flat-square" alt="Three.js" />
    <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square" alt="React 18" />
    <a href="https://github.com/Lost365/orynth/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Lost365/orynth/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" /></a>
  </p>
</div>

---

## Código abierto (Open Source)

**Orynth es software de código abierto bajo la [Licencia MIT](LICENSE).**  
Cualquier persona puede inspeccionar el código, auditar el comportamiento del hook de teclado y del servidor QR, compilarlo desde fuente, crear *forks* y proponer mejoras mediante *Issues* o *Pull Requests*.

La rama `main` está protegida en GitHub: ningún cambio se integra ni modifica el repositorio oficial sin revisión y aprobación del propietario (`Lost365`).

---

## Características principales

- **Audio y captura (`src/AudioPanel.jsx`):** panel de sonidos locales (no reproduce nada sin que tú pulses, con control de volumen, botón **Detener todo**, parada inmediata desde el atajo de emergencia y guía para micrófono virtual externo en Discord), acceso directo al mezclador de volumen de Windows, silencio de micrófono (Discord) y disparadores de capturas/clips nativos de Windows (`Win+Alt+G`, `Win+Alt+Impr Pant`, `Win+Alt+R`) y OBS (`Ctrl+Shift+F2/F3`).
- **Diagnóstico local (`src/Diagnostics.jsx`):** probador de teclas y ghosting (muestra qué teclas se detectaron juntas sin afirmar límites de hardware), detector de teclas pegadas, detector de **posible rebote** en doble clic con umbral ajustable, intervalos orientativos de entrada (sin prometer latencia real) y avisos opcionales de `Bloq Mayús` / `Bloq Num` apagados por defecto. Suspende remapeos y suelta todo al entrar/salir sin reactivar si estaba pausado por emergencia.
- **Actualizaciones firmadas desde GitHub Releases (`tauri-plugin-updater`):** verificación criptográfica *minisign* contra `latest.json` en GitHub Releases. Comprueba al iniciar y desde **Ajustes → Buscar actualizaciones**, y **siempre pregunta antes de descargar e instalar**. La clave privada y su contraseña se guardan exclusivamente fuera del repositorio.
- **Buscador de comandos (`Ctrl + K`):** paleta rápida estilo Obsidian Glass dentro de la app para cambiar de perfil, abrir cualquier teclado/mouse, navegar entre secciones, activar/pausar remapeo, disparar parada de emergencia, lanzar el escáner y abrir la guía inicial.
- **Rueda de acciones independiente (`Ctrl + Alt + A`):** segundo selector circular con efecto glass y sin robar foco (`SW_SHOWNOACTIVATE`) para **multimedia, programas y macros**, separado de la rueda de perfiles. Los programas incluidos en perfiles importados llegan **sin confirmar (`trusted = false`)** y no se ejecutan hasta que el usuario los revise y apruebe; el atajo de emergencia cierra inmediatamente cualquiera de las dos ruedas.
- **Toque corto y pulsación larga (`Action::TapHold`):** asigna dos acciones distintas a una misma tecla o botón del mouse con tiempo umbral ajustable (`80–1000 ms` en UI, `50–5000 ms` en motor). Solo aplica a teclas configuradas; si pulsas otra tecla mientras espera, resuelve el toque corto primero en el flujo del hook para **no perder ni desordenar letras**, y el atajo de emergencia cancela cualquier espera pendiente.
- **Grabador de macros en vivo (`src/MacroRecorder.jsx`):** graba únicamente mientras el usuario pulsa **Grabar**, con indicador rojo pulsante visible, aviso explícito de no grabar contraseñas, captura estrictamente en memoria (nada fuera de la macro), **pausas editables en ms**, reordenamiento/borrado de pasos y parada inmediata al activar el atajo de emergencia.
- **Atajo global de emergencia (pausa y liberación total):** `Ctrl + Alt + Esc` (editable, registrado vía `RegisterHotKey` e independiente de los hooks) cancela al instante las macros en ejecución (`AtomicU64` + esperas cancelables de `10 ms`), suelta en orden inverso todas las teclas, modificadores, teclas multimedia y botones de mouse sintéticos, limpia `held`/`held_mouse` y **deja el remapeo pausado** hasta que lo reactives manualmente. Disponible también desde la bandeja del sistema y desde **Ajustes**.
- **Layouts por teclado y catálogo completo de teclas:** **ANSI 104**, **TKL (80%)**, **75%**, **60%** e **ISO Latinoamericano (con Ñ y `<>`)**, elegibles individualmente por teclado desde **Dispositivos** y persistidos por `ContainerId` (`device_layouts`). Todas las teclas asignables, incluidas `Impr Pant` (`0x137`), `Bloq Despl` (`0x46`), `Pausa` (`0x45`), teclado numérico completo y `<>` ISO (`0x56`), manteniendo `AltGr` (`0x138`) intacto.
- **Escáner con corrección de perspectiva y edición directa:** modo de **4 esquinas** arrastrables (`cv.getPerspectiveTransform` + `cv.warpPerspective` en el Web Worker local sin repetir la foto), arrastre para **mover** cajas, esquina inferior derecha para **redimensionar**, añadir y borrar cajas manualmente.
- **Renombrar, exportar e importar perfiles:** renombrado atómico (`profiles`, `mouse_profiles`, `profile_meta`, `active`), exportación a `.json` versionado (`orynth-profile` v1) e importación con validación estricta (formato, versión, scan codes, combos, macros y rechazo del clic izquierdo).
- **Guía corta inicial:** modal de bienvenida de 3 pasos la primera vez que se abre Orynth (`onboarding_done`), con botón **Ver guía inicial** en **Ajustes**.
- **Pantalla inicial «Dispositivos» y barra superior estilo G HUB:** tarjetas por cada teclado y mouse físico agrupadas por `ContainerId` real (sin fusionar dos dispositivos con el mismo `VID:PID`), nombre real HID con opción de renombrar alias, actualización en vivo (`WM_INPUT_DEVICE_CHANGE` / `RIDEV_DEVNOTIFY`) y vistas previas 3D en Three.js.
- **Editor 3D detallado del mouse y remapeo `WH_MOUSE_LL`:** carcasa esculpida paramétricamente con palas independientes con bisagra, rueda ranurada de 24 relieves, iluminación de estudio (`RoomEnvironment` PMREM), órbita libre (`OrbitControls`) y 7 etiquetas con líneas guía proyectadas hacia cada botón. Reasignación no bloqueante (`WM_MOUSEMOVE` sin mutex), protección absoluta del clic izquierdo, liberación consistente tras cambio de perfil (`held_mouse`) y soporte para abrir la rueda de perfiles (`Action::Radial`).
- **Control seguro de puntero (sin comandos HID a ciegas):** velocidad del puntero (`1–20`) y **Modo precisión** vía `SystemParametersInfoW` con `fWinIni = 0` (no permanente), respaldo automático en disco (`pointer_backup.json`) antes del primer cambio, restauración al salir y recuperación automática tras cierres inesperados. No etiqueta como DPI ningún mouse sin protocolo comprobado.
- **Teclado interactivo 3D (Three.js):** keycaps redondeados y biselados (`ExtrudeGeometry`), sombras suaves (`PCFSoftShadowMap`), iluminación de estudio con `ACESFilmicToneMapping`, inclinación amortiguada con el ratón, elevación en *hover* y hundimiento tanto al hacer clic como al pulsar la tecla física (solo con ventana enfocada y fuera de campos editables). Renderiza bajo demanda y se pausa cuando la ventana está oculta. Incluye *fallback* 2D automático si WebGL no está disponible.
- **Estética Obsidian Glass:** negro profundo (`#08080b` / `#0a0a0a`), acento único `#7a3aea`, tipografías **Figtree** y **Barlow Semi Condensed** empaquetadas localmente con `@fontsource`, efecto glass sutil en la app y cristal ahumado completo en el selector circular.
- **9 perfiles listos para usar** (solo remapean `F1–F12`, sin alterar letras, números ni modificadores): `Escritorio`, `Juego genérico`, `Photoshop`, `OBS`, `Streamlabs`, `Discord`, `Overwolf`, `Multimedia` y `Navegador`.
- **Gestión completa de perfiles:** crear, editar, duplicar, eliminar (siempre conservando al menos uno), restaurar perfiles por defecto a sus teclas originales y recuperar predeterminados borrados. Los perfiles modificados nunca se sobrescriben al actualizar.
- **Iconos reales del sistema:** extracción nativa desde los `.exe` instalados en tu PC (`ExtractIconExW` / `SHGetFileInfoW`) con codificador PNG RGBA propio en Rust (sin crates externos). Si una app no está instalada, se muestra el icono propio de Orynth.
- **Detección automática de juegos en 8 launchers:** Steam (excluyendo utilidades como Wallpaper Engine, SteamVR o redistribuibles), Epic, Riot, EA, Ubisoft, Battle.net, GOG y Xbox.
  - Coincidencia por **carpeta de instalación** (`exe_matches_install_dir`).
  - Los navegadores y demás aplicaciones no cambian tu perfil.
  - Si cambias de perfil manualmente dentro de un juego, se respeta hasta que cambies de juego (`AutoSwitchState`).
  - Aviso único *«¿Es un juego?»* para programas desconocidos a pantalla completa, recordando la respuesta.
  - Opción de respaldo **«Añadir desde abiertos»**.
- **Pausa real por juego (anticheat):** interruptor **Pausar Orynth** por cada `.exe` que desinstala físicamente el hook (`UnhookWindowsHookEx`) mientras ese juego esté en primer plano y lo reinstala al salir.
- **Selector circular de perfiles (estilo GTA V):** ventana flotante con efecto glass centrada en el monitor activo, activada con `RegisterHotKey` (`Ctrl + Alt + Espacio`, editable) incluso cuando el hook está desinstalado. No roba el foco (`SW_SHOWNOACTIVATE`), se elige moviendo el ratón, se confirma al soltar y se cancela con `Esc`.
- **Catálogo de acciones por categorías:** Multimedia nativo de Windows, Navegador, Photoshop, Discord, Overwolf, OBS Studio y Streamlabs Desktop, con atajos editables y guías integradas.
- **Escáner de teclado por QR y foto:** servidor LAN temporal con token aleatorio de un solo uso (expira en 5 min), detección con **OpenCV.js en Web Worker clásico local** (sin internet, tope de `1280 px` respetando orientación EXIF, límite de `20 s`, botón **Cancelar** y editor manual).
- **Macros, bandeja del sistema y autoinicio:** macros en hilo separado para no bloquear el hook, menú en bandeja para alternar remapeo/perfiles y arranque oculto con Windows (`--hidden`).

---

## Arquitectura técnica

### Flujo interno de entrada (`WH_KEYBOARD_LL` + `engine.rs`)

```text
Tecla física
   │
   ▼
WH_KEYBOARD_LL (src-tauri/src/hook.rs)
   ├─ Ignora eventos propios: dwExtraInfo == 0x4F52594E ("ORYN")
   ├─ Ignora Ctrl falso de AltGr: scanCode > 0xFF
   ├─ Normaliza extendidas: flags & LLKHF_EXTENDED && code != 0x36 -> code |= 0x100
   ▼
Engine::resolve(code, down) (src-tauri/src/engine.rs — sin dependencias Win32)
   ├─ Soltar (!down): libera la acción exacta registrada en `held` al presionar
   │                  (aunque el perfil haya cambiado mientras se mantenía pulsada)
   ├─ Autorrepetición: si ya existe en `held`, devuelve repeat = true
   ├─ Si !enabled || paused_for_game: devuelve None (pasa tecla original)
   └─ Si hay remapeo: inserta en `held` y devuelve Some((Action, false))
   ▼
Despacho de salida
   ├─ Action::Key / Combo -> SendInput (KEYEVENTF_SCANCODE, suelta en orden inverso)
   ├─ Action::Media       -> SendInput (VK_VOLUME_* / VK_MEDIA_* + KEYEVENTF_EXTENDEDKEY)
   ├─ Action::Fkey        -> SendInput (VK_F13..=VK_F24)
   ├─ Action::Macro       -> thread::spawn (nunca bloquea el callback del hook)
   └─ Action::Disabled    -> retorna 1 (bloquea la tecla original)
```

### Esquema de datos (`profiles.json`)

Persistido en `%APPDATA%\com.orynth.utility\profiles.json` con `#[serde(default)]` en todos los campos nuevos para mantener retrocompatibilidad total entre versiones:

```json
{
  "active": "Juego genérico",
  "profiles": {
    "Juego genérico": {
      "59": { "type": "media", "key": "volume_mute" },
      "60": { "type": "media", "key": "volume_down" },
      "61": { "type": "media", "key": "volume_up" },
      "63": { "type": "combo", "codes": [29, 42, 50] }
    }
  },
  "profile_meta": {
    "Juego genérico": { "exes": ["cs2.exe"], "preset_id": "juego" }
  },
  "settings": {
    "auto_switch": true,
    "animations_enabled": true,
    "custom_game_exes": [],
    "ignored_game_exes": [],
    "paused_game_exes": ["valorant.exe"],
    "radial_hotkey": [29, 56, 57]
  },
  "defaults_initialized": true
}
```

Tipos de `Action` soportados (`#[serde(tag = "type", rename_all = "lowercase")]`):
- `key`: `{ "type": "key", "code": <scan_code_u16> }`
- `combo`: `{ "type": "combo", "codes": [<scan_code_u16>, ...] }`
- `disabled`: `{ "type": "disabled" }`
- `macro`: `{ "type": "macro", "steps": [{ "codes": [...], "delay": <ms_u64> }] }`
- `media`: `{ "type": "media", "key": "volume_up" | "volume_down" | "volume_mute" | "play_pause" | "prev_track" | "next_track" }`
- `fkey`: `{ "type": "fkey", "n": 13..24 }` *(mantenido por retrocompatibilidad)*

### Pipeline de iconos nativos (`src-tauri/src/icons.rs`)
1. `ExtractIconExW(path, 0, &mut large, null, 1)` con *fallback* a `SHGetFileInfoW(..., SHGFI_ICON | SHGFI_LARGEICON)`.
2. `GetIconInfo` + `GetObjectW` + `GetDIBits` (`BI_RGB`, 32 bpp top-down); convierte `BGRA → RGBA` respetando canal alfa o aplicando la máscara `hbmMask` si el bitmap no trae alfa.
3. Codificación PNG RGBA desde cero (firma PNG + `IHDR` + `IDAT` zlib *stored* con Adler-32 + `IEND` + CRC-32) y Base64 sin dependencias externas.
4. Caché en memoria (`OnceLock<Mutex<HashMap<String, Option<String>>>>`) para evitar re-extracciones.

### Detección de juegos y pausa por anticheat (`src-tauri/src/games.rs`)
- **Steam:** Registro `HKLM\SOFTWARE\WOW6432Node\Valve\Steam` (`InstallPath`, *fallback* `SOFTWARE\Valve\Steam` y `HKCU\Software\Valve\Steam`) → `steamapps\libraryfolders.vdf` → `appmanifest_*.acf`. Excluye IDs y nombres de utilidades (`228980`, `250820`, `431960` Wallpaper Engine, `629520`, `993090`, Proton, runtimes, OBS Steam, Blender, servidores dedicados).
- **Epic Games:** JSON `.item` en `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests` (`AppName`, `DisplayName`, `InstallLocation`, `LaunchExecutable`).
- **Riot Games:** `C:\ProgramData\Riot Games\Metadata\*\*.product_settings.yaml` (`product_install_full_path`).
- **EA Games:** `HKLM\SOFTWARE\WOW6432Node\EA Games` y `HKLM\SOFTWARE\EA Games` (`Install Dir`, `DisplayName`).
- **Ubisoft Connect:** `HKLM\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs\*` (`InstallDir`).
- **Battle.net:** claves `Uninstall` en Registro filtradas por `Publisher` (`Blizzard` / `Activision`).
- **GOG:** `HKLM\SOFTWARE\WOW6432Node\GOG.com\Games\*` (`path`, `gameName`, `exe`).
- **Xbox:** exploración de `<drive>:\XboxGames\*\Content` en unidades `C:`–`G:`.
- **Monitor de primer plano:** hilo dedicado con sondeo cada `450 ms` usando `GetForegroundWindow`, `GetWindowThreadProcessId`, `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)`, `QueryFullProcessImageNameW` y comparación `GetWindowRect` vs `MONITORINFO.rcMonitor` (tolerancia `4 px`) para detectar pantalla completa.
- **Suspensión física del hook:** el hilo de `hook.rs` recibe mensajes `WM_ORYN_UNINSTALL` / `WM_ORYN_INSTALL` mediante `PostThreadMessageW` para invocar `UnhookWindowsHookEx` o `SetWindowsHookExW` en el propio hilo dueño de la cola de mensajes.

---

## Perfiles por defecto y atajos verificados

Todos los perfiles usan exclusivamente teclas `F1–F12` como disparadores:

| Perfil | Atajos asignados | Notas |
| :--- | :--- | :--- |
| **Escritorio** | Sin cambios | Perfil base limpio |
| **Juego genérico** | `F1` Silenciar · `F2` Vol- · `F3` Vol+ · `F4` Play/Pausa · `F5` `Ctrl+Shift+M` · `F6` `Ctrl+Tab` | Control multimedia + silencio Discord + overlay Overwolf |
| **Multimedia** | `F1` Silenciar · `F2` Vol- · `F3` Vol+ · `F4` Anterior · `F5` Play/Pausa · `F6` Siguiente | Virtual Keys multimedia nativas (`0xAD–0xB3`) |
| **Navegador** | `F1` `Ctrl+T` · `F2` `Ctrl+W` · `F3` `Ctrl+Shift+T` · `F4` `Ctrl+N` | Atajos oficiales de Chrome, Edge y Firefox |
| **Photoshop** | `F1` `B` · `F2` `V` · `F3` `H` · `F4` `Z` · `F5` `Ctrl+Z` · `F6` `Ctrl+Shift+Z` · `F7` `Ctrl+0` · `F8` `Ctrl+1` · `F9` `Ctrl+J` · `F10` `Ctrl+G` · `F11` `Ctrl+Shift+E` · `F12` `Ctrl+Shift+N` | Atajos oficiales de Adobe Photoshop (Windows) |
| **Discord** | `F1` `Ctrl+Shift+M` · `F2` `Ctrl+Shift+D` · `F3` ``Shift+` `` · `F4` `Ctrl+Shift+F4` · `F5` `Ctrl+Shift+F5` | Pueden requerir foco si no se registran como *Keybinds* globales en Discord |
| **Overwolf** | `F1` `Ctrl+Tab` · `F2` `Ctrl+Shift+F2` · `F3` `Ctrl+Shift+F3` | `Ctrl+Tab` abre el dock oficial; `F2–F3` configurables en *Overlay & Hotkeys* |
| **OBS** / **Streamlabs** | `F1–F8` → `Ctrl+Shift+F1` hasta `Ctrl+Shift+F8` | Ninguno trae atajos globales por defecto; regístralos en *Ajustes → Atajos* |

---

## Detalle técnico por versión

Consulta el registro estructurado completo en [CHANGELOG.md](CHANGELOG.md).

### v0.19.0 — `2026-12-30` *(Última)*
- **Fase 5 — Sesión y concentración (`src-tauri/src/hook.rs`, `src-tauri/src/main.rs`, `src/App.jsx`):** interruptor **Modo concentración** en **Ajustes** (apagado por defecto) que bloquea la tecla `Win` física y reduce avisos no críticos de Orynth; se desactiva automáticamente con `Ctrl + Alt + Esc` (`emergency_stop`). Incluye control para borrar el historial local de sesión.

### v0.18.0 — `2026-12-30`
- **Fase 4 — Personalización (`src/PersonalizationPanel.jsx`, `src/App.jsx`):** nueva pestaña **Personalizar** (y acceso en `Ctrl + K`) con estilo de cursor por perfil, asociación opcional de fondos de Wallpaper Engine por perfil (`-control openWallpaper`) y ficha local de notas por juego.

### v0.17.0 — `2026-12-30`
- **Fase 3 — En pantalla (`src/ScreenPanel.jsx`, `src/App.jsx`):** nueva pestaña **En pantalla** (y acceso en `Ctrl + K`), todo apagado por defecto y con corte inmediato desde el atajo de emergencia (`stopSignal={emergencySeq}`).
- **Incluye:** visor local de WASD y clics para stream, mira personalizable (cruz/punto/círculo, color y tamaño, con aviso anticheat), temporizador local, notas rápidas guardadas solo en el PC (`localStorage`) y resaltado sutil del cursor.

### v0.16.0 — `2026-12-30`
- **Fase 2 — Audio y captura (`src/AudioPanel.jsx`, `src-tauri/src/main.rs`, `src-tauri/src/hook.rs`, `src/App.jsx`):** nueva pestaña **Audio** (y acceso en `Ctrl + K`).
- **Panel de sonidos local:** solo reproduce archivos cuando el usuario pulsa **Reproducir**, control de volumen, botón **■ Detener todo**, corte inmediato desde el atajo de emergencia (`stopSignal={emergencySeq}`), bloqueo de audios no confirmados (`!trusted`) y guía para micrófono virtual externo (VB-Cable) en Discord.
- **Volumen y capturas nativas (`trigger_capture_action`):** abre el Mezclador de volumen de Windows (`sndvol.exe`), envía `Ctrl+Shift+M` para silenciar el micrófono en Discord y dispara clips/capturas de Xbox Game Bar (`Win+Alt+G`, `Win+Alt+Impr Pant`, `Win+Alt+R`) o atajos de OBS (`Ctrl+Shift+F2/F3`) sin inyectar en juegos.

### v0.15.0 — `2026-12-30`
- **Fase 1 — Diagnóstico (`src/Diagnostics.jsx`, `src-tauri/src/main.rs`, `src/App.jsx`):** nueva pestaña **Diagnóstico** (y acceso en `Ctrl + K`), estrictamente en memoria y sin registros en disco ni red.
- **Suspensión segura (`set_diagnostic_mode`):** al entrar o enfocar **Diagnóstico** suelta todas las teclas/botones sintéticos (`emergency_stop` + `clear_held`) y suspende temporalmente el remapeo; al salir o perder foco solo lo restaura si fue Diagnóstico quien lo suspendió (nunca pisa una pausa de emergencia o manual).
- **Herramientas:** probador de teclas y ghosting (lista exacta de teclas simultáneas), detector de teclas pegadas con umbral configurable, detector de **posible rebote** de doble clic con umbral ajustable, intervalos de entrada orientativos (con aviso explícito de que no mide latencia de hardware) y avisos opcionales `Bloq Mayús` / `Bloq Num` apagados por defecto.

### v0.14.3 — `2026-12-30`
- Versión de prueba publicada únicamente para verificar la actualización firmada de extremo a extremo desde `v0.14.2` mediante `latest.json`. Sin cambios funcionales respecto a `v0.14.2`.

### v0.14.2 — `2026-12-30`
- **Permisos ACL del actualizador (`src-tauri/capabilities/updater.json`):** añade `updater:default` exclusivamente para la ventana `main`, corrigiendo `Command plugin:updater|check not allowed by ACL`.
- **Estado gestionado antes de crear ventanas (`src-tauri/src/main.rs`):** mueve todos los `.manage(...)` (`engine`, `auto_state`, `games_cache`, `prompted`, `warning_state`, `ptr_mgr`) directamente a `tauri::Builder::default()` **antes** de `.setup()`, eliminando por completo la condición de carrera `state not managed ... get_store`.

### v0.14.1 — `2026-12-30`
- Versión de prueba publicada únicamente para verificar la detección, verificación de firma *minisign* y descarga del actualizador integrado desde GitHub Releases (`latest.json`). Sin cambios funcionales respecto a `v0.14.0`.

### v0.14.0 — `2026-12-30`
- **Actualizaciones firmadas (`tauri-plugin-updater`, `@tauri-apps/plugin-updater`, `src-tauri/tauri.conf.json`, `src/App.jsx`):** verificación de firma pública *minisign* contra `https://github.com/Lost365/orynth/releases/latest/download/latest.json`, `createUpdaterArtifacts: true`, comprobación silenciosa al iniciar y botón **Buscar actualizaciones** en **Ajustes** (y en `Ctrl + K`). Siempre muestra un modal de confirmación antes de descargar e instalar.
- **Seguridad de claves:** la clave privada (`orynth.key`) y su contraseña (`orynth.password.txt`) se generan y mantienen fuera del repositorio (`~/.tauri/`), nunca versionadas en Git.

### v0.13.0 — `2026-12-30`
- **Hotfix de arranque y protección de datos (`src-tauri/src/main.rs`, `src/App.jsx`):**
  - Instancia única mediante mutex de Windows (`Local\OrynthUtilitySingleInstanceMutex`).
  - `load_store_safe()` **nunca sobrescribe `profiles.json`** si el archivo existe y no se puede leer o parsear; conserva el archivo intacto, bloquea escrituras destructivas y muestra un aviso en pantalla.
  - Estado registrado de inmediato en `setup()` y botón **Reintentar** en la pantalla de carga si `get_store` falla.
  - Restauración automática de velocidad/precisión del puntero tras cierres forzados (`pointer_backup.json`).
- **Vista 2.5D predeterminada sin WebGL (`src/Keyboard25D.jsx`, `src/Mouse25D.jsx`, `src/DevicePreview25D.jsx`):**
  - Miniaturas 2.5D en SVG/CSS en **Dispositivos** (sin crear contextos WebGL).
  - Teclado 2.5D con volumen, sombra, inclinación sutil y hundimiento físico manipulando el DOM directamente (`classList.toggle("pressed")`) para no re-renderizar todo el teclado en cada pulsación.
  - Mouse 2.5D en SVG con líneas guía y etiquetas clicables.
  - Selector **Vista: 2.5D / 3D** en **Ajustes**; **Three.js se carga con `React.lazy`** únicamente si el usuario elige `3D`, con `shadowMap.enabled = false` y `pixelRatio` limitado a `1.5`.
- **Buscador de comandos (`src/CommandPalette.jsx`, `src/App.jsx`, `src/styles.css`):** paleta global `Ctrl + K` (y botón en la barra superior) con filtrado en vivo, navegación con `↑`/`↓`/`Enter`/`Esc` y acceso instantáneo a perfiles, dispositivos, vistas, parada de emergencia, escáner, animaciones y guía inicial.
- **Estabilidad de `Ctrl + Alt + Espacio` (`src-tauri/src/radial.rs`):** evita el cierre prematuro cuando `GetAsyncKeyState` aún no refleja una tecla al recibir `WM_HOTKEY` (`saw_all_down` + ventana de gracia corta) y mejora el mensaje de aviso en conflictos con Windows (`Alt + Espacio`).

### v0.12.0 — `2026-12-29`
- **Rueda de acciones (`src-tauri/src/radial.rs`, `src-tauri/src/engine.rs`, `src/RadialOverlay.jsx`):** segundo atajo global `RegisterHotKey` (`Ctrl + Alt + A` por defecto, editable en **Ajustes** con aviso de conflicto) que reutiliza la ventana glass sin robar foco en modo `mode: "actions"` para **multimedia**, **programas** y **macros**.
- **Protección contra programas en perfiles importados:** `ActionWheelItem.trusted` siempre se fuerza a `false` al importar un perfil (`import_profile`). `execute_action_wheel_item` bloquea la ejecución y emite `"program-confirm-required"` para mostrar la ruta exacta y exigir confirmación explícita (`confirm_and_run_program`).
- **Parada de emergencia integrada:** `apply_emergency_pause` invoca `radial::force_cancel()`, cerrando inmediatamente cualquiera de las dos ruedas abiertas.
- **Pruebas:** `cargo test` ampliado a 22 pruebas unitarias (`imported_profile_program_items_start_untrusted`).

### v0.11.0 — `2026-12-29`
- **Acción `TapHold` (`src-tauri/src/engine.rs`, `src-tauri/src/hook.rs`):** `Action::TapHold { tap, hold, threshold_ms }` con `serde(rename = "taphold")`, validación estricta (rango `50–5000 ms`, prohibido anidar dentro de sí mismo) y compatibilidad total con perfiles existentes.
- **Orden estricto al teclear rápido (`flush_pending_tapholds_before`):** cuando una tecla `TapHold` está esperando el umbral y se pulsa otra tecla, el hook resuelve el toque corto síncronamente y emite la nueva tecla inmediatamente detrás en orden exacto (sin perder ni desordenar letras). No afecta a teclas sin configurar.
- **Cancelación por parada de emergencia:** `emergency_stop()` vacía `PENDING_TAPHOLD` y el incremento de `MACRO_GEN` cancela al instante cualquier temporizador en espera.
- **UI en teclado y mouse (`src/App.jsx`, `src/actions.js`):** interruptor **Toque corto / Pulsación larga** con selector de ambas acciones y deslizador de tiempo (`80–1000 ms`, por defecto `220 ms`).
- **Pruebas:** `cargo test` ampliado a 21 pruebas unitarias (`taphold_serializes_and_validates`).

### v0.10.0 — `2026-12-29`
- **Grabador de macros en vivo (`src/MacroRecorder.jsx`, `src/App.jsx`):** integrado en los editores de teclado y mouse, reutilizando el formato `Action::Macro { steps }`. Solo escucha teclas mientras `recording === true` (con indicador rojo `● Grabando…`), nunca escribe datos fuera de la macro y muestra aviso explícito de **no grabar contraseñas**.
- **Edición de pasos y pausas:** captura tiempos reales entre pulsaciones (limitados a `0–10 000 ms`) y combinaciones con modificadores; permite editar cada pausa manualmente, subir/bajar pasos y borrarlos individualmente.
- **Integración con parada de emergencia:** el evento `"emergency-stop"` incrementa `emergencySeq` y detiene inmediatamente cualquier grabación activa.

### v0.9.0 — `2026-12-29`
- **Atajo global de emergencia (`src-tauri/src/emergency.rs`):** registrado con `RegisterHotKey` (`Ctrl + Alt + Esc` por defecto, editable en **Ajustes** con aviso si está ocupado). Independiente de los hooks de teclado y mouse, por lo que sigue funcionando aunque estén pausados o bloqueados.
- **Cancelación real de macros y liberación total (`src-tauri/src/hook.rs`, `src-tauri/src/engine.rs`):** contador atómico `MACRO_GEN` (`AtomicU64`) con esperas fragmentadas de `10 ms` (`sleep_cancelable`), seguimiento de scancodes/VKs/botones sintéticos pulsados para soltarlos en orden inverso en `emergency_stop()`, y `Engine::clear_held()` para limpiar `held` y `held_mouse`.
- **Pausa hasta reactivación manual:** al activarse (por atajo global, menú de bandeja **«Detener todo (emergencia)»** o botón **«Detener todo ahora»**), establece `enabled = false`, desinstala físicamente los hooks (`UnhookWindowsHookEx`), emite `"emergency-stop"` y muestra un banner superior con botón **«Reactivar remapeo»**.
- **Pruebas:** `cargo test` ampliado a 20 pruebas unitarias (`emergency_hotkey_defaults_and_persists`, `clear_held_releases_keyboard_and_mouse_state`).

### v0.8.0 — `2026-12-29`
- **Layouts por teclado y catálogo completo de teclas (`src/layout.js`, `src/Keyboard3D.jsx`, `src-tauri/src/engine.rs`):** soporte para **TKL (80%)**, **ANSI 104 (completo)**, **75%**, **60%** e **ISO Latinoamericano (con Ñ y `<>`)**, elegibles individualmente por teclado desde **Dispositivos** y el encabezado del editor, persistidos por `ContainerId` (`device_layouts`). Añadidas `Impr Pant` (`0x137`, `PrintScreen`), `Bloq Despl` (`0x46`, `ScrollLock`) y `Pausa` (`0x45`, `Pause`) junto a `<>` ISO (`0x56`) y los 17 controles del teclado numérico, manteniendo `AltGr` (`0x138`) intacto.
- **Escáner con corrección de perspectiva y edición directa (`public/detect.worker.js`, `src/detect.js`, `src/Scanner.jsx`):** cuadrilátero de 4 esquinas arrastrables (`SI → SD → ID → II`) transformado con `cv.getPerspectiveTransform` + `cv.warpPerspective` en el Web Worker local y re-detectado sin repetir la foto; arrastre para mover cajas, tirador inferior derecho para redimensionar, añadir y borrar cajas.
- **Renombrar, exportar e importar perfiles (`src-tauri/src/engine.rs`, `src-tauri/src/main.rs`, `src/App.jsx`):** `rename_profile` atómico sobre `profiles`, `mouse_profiles`, `profile_meta` y `active`; `export_profile` (JSON versionado `orynth-profile` v1); e `import_profile` con validación estricta (formato, versión, scan codes, combos, macros y rechazo del clic izquierdo).
- **Guía inicial corta:** bandera `onboarding_done`, modal de bienvenida de 3 pasos en la primera apertura y botón **Ver guía inicial** en **Ajustes**.
- **Pruebas:** `cargo test` ampliado a 18 pruebas unitarias.

### v0.7.0 — `2026-12-29`
- **Control seguro del puntero (`src-tauri/src/pointer.rs`):** ajusta la velocidad (`1–20`, `SPI_SETMOUSESPEED`) y el *modo precisión* (`SPI_SETMOUSE`) siempre con `fWinIni = 0` para no escribir cambios permanentes en el registro de Windows. Antes del primer cambio guarda los valores originales en `%APPDATA%\com.orynth.utility\pointer_backup.json`, los restaura al cerrar (`Salir` / `RunEvent::Exit`) y los recupera automáticamente en el siguiente arranque si la sesión anterior se cerró mal.
- **Sin comandos HID a ciegas:** ningún mouse sin protocolo DPI comprobado (incluido `1D57:FA55`) recibe paquetes HID ni se etiqueta como "DPI".
- **Fix del modelo 3D del mouse (`src/Mouse3D.jsx`):** corregido el orden de triángulos (`flipWinding`) en la pala del clic izquierdo, `DoubleSide` en carcasas y botones, patines PTFE bajados bajo la base (`y = 0.002`) y cámara frontal-superior (`[-0.32, 3.6, 2.7]`) para alinear las líneas guía sin cruces.
- **Pruebas:** `cargo test` ampliado a 14 pruebas unitarias.

### v0.6.0 — `2026-12-29`
- **Mouse 3D detallado (`src/Mouse3D.jsx`):** malla lofted paramétrica para chasis inferior y palma, palas independientes con bisagra y canal ergonómico, rueda de 24 ranuras con tapas metálicas y aros de acento, marcadores esculpidos para rueda arriba/abajo, botones laterales `X1`/`X2`, puerto USB-C frontal, patines PTFE, iluminación de estudio con `PMREMGenerator` + `RoomEnvironment`, `OrbitControls` y 7 callouts proyectados en SVG.
- **Motor de mouse (`src-tauri/src/engine.rs`):** `MouseButton`, `mouse_profiles` compartidos con perfiles y cambio automático por juego, `Action::Radial`, `Action::Mouse` y `held_mouse` (libera la misma acción presionada aunque cambie el perfil). Protección absoluta del clic izquierdo en UI, comando IPC, `ensure_defaults` y `resolve_mouse`.
- **Hook `WH_MOUSE_LL` no bloqueante (`src-tauri/src/hook.rs`):** salida inmediata en `WM_MOUSEMOVE`, `WM_LBUTTONDOWN` y `WM_LBUTTONUP` sin tomar el mutex; ignora eventos propios (`dwExtraInfo == MARK`); se desinstala junto con `WH_KEYBOARD_LL` al pausar un juego por anticheat.
- **Catálogo `Orynth` (`src/actions.js`):** opción **Abrir rueda de perfiles** y botones del mouse. Aviso explícito en el editor de que `WH_MOUSE_LL` se aplica a todos los mouse conectados.

### v0.5.0 — `2026-12-29`
- **Agrupación HID por `ContainerId` y hotplug (`src-tauri/src/devices.rs`):** consulta `CM_Get_Device_Interface_PropertyW` (`DEVPKEY_Device_ContainerId`, `DEVPKEY_Device_InstanceId`), `HidD_GetProductString` y `HidD_GetManufacturerString`; agrupa interfaces de un mismo dispositivo físico sin fusionar dos dispositivos con igual `VID:PID`; filtra drivers virtuales (`Microsoft Keyboard RID`, `UVHID`, `ROOT\SYSTEM`, `LGHUBDEVICE`); escucha `WM_INPUT_DEVICE_CHANGE` en ventana oculta (`OrynthHotplugWnd`) y emite `"devices-changed"`.
- **Alias persistentes:** `device_aliases` en `Settings` y comando `set_device_alias` para renombrar dispositivos genéricos.
- **Pantalla «Dispositivos» y barra superior (`src/App.jsx`, `src/DevicePreview3D.jsx`):** navegación superior (`Dispositivos`, `Juegos`, `Perfiles`, selector de perfil activo, `Ajustes`), tarjetas con miniatura 3D compartida en Three.js (giro suave en hover y pausa en segundo plano) y transición al editor.

### v0.3.1 — `2026-12-29`
- **Sustitución de `F13–F24` por combinaciones estándar:** `default_preset_map()` en `src-tauri/src/engine.rs`, `ACTION_CATEGORIES` / `APP_SHORTCUT_GUIDES` en `src/actions.js` y la UI de `src/App.jsx` migran OBS, Streamlabs y Streaming (`F1–F8` → `Ctrl+Shift+F1..F8`), Discord (`F4`–`F5`) y Overwolf (`F2`–`F3`) a teclas presentes en teclados estándar. `Action::Fkey` (`VK_F13..VK_F24`) permanece implementado para compatibilidad con perfiles ya guardados.
- **Centrado por monitor de la rueda radial:** `src-tauri/src/radial.rs` introduce `active_monitor_center()` (`MonitorFromPoint` + `GetMonitorInfoW`) para posicionar la ventana `480×480` exactamente en el centro de la pantalla donde está el cursor, independientemente de configuraciones multimonitor.
- **Transparencia absoluta y cristal ahumado:** `index.html` y `src/main.jsx` aplican la clase `is-radial` y `background: transparent` antes del primer render cuando `?view=radial`, eliminando esquinas oscuras en WebView2. `src/RadialOverlay.jsx` reemplaza el fondo plano por un disco circular `.radial-glass-disc` (`backdrop-filter: blur(22px) saturate(150%)`) con gradientes SVG translúcidos (`radialPurpleGlass`, `radialDarkGlass`, `radialInnerGlow`).
- **Obsidian Glass sutil en la ventana principal:** `src/styles.css` añade `backdrop-filter: blur(12px–22px)` moderado sobre paneles, tarjetas, modales y toasts con un fondo `#08080b` y halos radiales morados de baja opacidad (`0.06–0.10`), preservando contraste y legibilidad.

### v0.3.0 — `2026-12-29`
- **Modelo de datos ampliado (`engine.rs`):** `Store` incorpora `profile_meta` (`exes`, `preset_id`), `settings` (`auto_switch`, `animations_enabled`, `custom_game_exes`, `ignored_game_exes`, `paused_game_exes`, `radial_hotkey`) y `defaults_initialized`. `ensure_defaults()` inserta los 9 perfiles preconfigurados sin sobrescribir perfiles existentes o editados.
- **Nuevos tipos de acción y `SendInput` por Virtual Key:** `Action::Media` (`VK_VOLUME_MUTE=0xAD`, `VK_VOLUME_DOWN=0xAE`, `VK_VOLUME_UP=0xAF`, `VK_MEDIA_NEXT_TRACK=0xB0`, `VK_MEDIA_PREV_TRACK=0xB1`, `VK_MEDIA_PLAY_PAUSE=0xB3` con `KEYEVENTF_EXTENDEDKEY`) y `Action::Fkey` (`VK_F13=0x7C..VK_F24=0x87`).
- **Control físico del hook (`hook.rs`):** cola de mensajes explícita con `PeekMessageW(..., PM_NOREMOVE)`, almacenamiento del Thread ID en `AtomicU32`, mensajes `WM_ORYN_UNINSTALL` (`WM_APP + 11`) y `WM_ORYN_INSTALL` (`WM_APP + 10`) para desinstalar/reinstalar `WH_KEYBOARD_LL` al entrar/salir de juegos marcados en `paused_game_exes`.
- **Subsistema de iconos (`icons.rs`):** extracción Win32 nativa + codificador PNG RGBA propio (zlib *stored*, CRC-32, Adler-32, Base64) y resolución automática de rutas de instalación para Photoshop, OBS, Streamlabs, Discord, Overwolf y navegadores (`chrome.exe`, `brave.exe`, `msedge.exe`, `firefox.exe`).
- **Subsistema de juegos (`games.rs`):** parsers VDF/ACF (Steam), JSON `.item` (Epic), YAML (Riot), subllaves de Registro (EA, Ubisoft, Battle.net, GOG) y directorios `XboxGames` (Xbox); matching estrictamente por prefijo de ruta (`exe_matches_install_dir`); `EnumWindows` para listar ventanas visibles; y `AutoSwitchState` con `manual_override` para no pisar cambios manuales durante la misma sesión de juego.
- **Ventana radial independiente (`radial.rs` + `RadialOverlay.jsx`):** segunda ventana Tauri (`transparent: true`, `decorations: false`, `alwaysOnTop: true`, `skipTaskbar: true`, `focus: false`) enrutada vía `index.html?view=radial` (sin modificar `vite.config.js`). Registrada con `RegisterHotKey(..., MOD_NOREPEAT, vk)` en un hilo separado, emitida al frontend mediante `radial-open`, `radial-cursor`, `radial-confirm` y `radial-cancel`, con seguimiento por `GetCursorPos` y `GetAsyncKeyState` cada `20 ms`.
- **Animaciones visibles + control de energía:** entrada escalonada (`stagger-1/2/3`), ensamblado escalonado tecla por tecla en `Keyboard3D.jsx` con *easing* `easeOutCubic` (`260 ms` + retardo diagonal `(nx*0.65 + ny*0.35)*280 ms`), toast animado (`toastPop`), interruptor **Animaciones** independiente de Windows y suspensión de `requestAnimationFrame` en `visibilitychange === "hidden"`.
- **Correcciones incluidas:** importación faltante de `HICON` en `icons.rs` y corrección del parser VDF para líneas indentadas en `games.rs`.
- **Pruebas:** `cargo test` ampliado a 10 pruebas unitarias (`engine`, `games`, `icons`).

### v0.2.0 — `2026-12-28`
- **Gestión de perfiles y comandos IPC (`engine.rs` + `main.rs`):** `duplicate_profile`, `delete_profile` (protección contra borrar el último perfil), `restore_default_profile` (conservando `exes` asociados), `restore_missing_defaults`, `set_profile_exes` y `set_game_paused` (pausa desacoplada del perfil y almacenada por `.exe`).
- **Normalización de ejecutables:** `normalize_exe()` convierte rutas completas, comillas y mayúsculas a basename en minúsculas terminado en `.exe`.
- **UI de confirmación propia (`App.jsx` + `styles.css`):** modales para eliminar, restaurar y duplicar perfiles sin diálogos nativos del navegador (`window.confirm`).
- **Reescritura del escáner QR/OpenCV (`public/detect.worker.js`, `public/opencv.js`, `src/detect.js`, `src/Scanner.jsx`):**
  - **Causa raíz corregida:** `@techstark/opencv-js` expone `Module["then"]` (thenable). El helper `_B` de Vite al compilar `await import("@techstark/opencv-js")` copiaba `.then` al namespace del módulo, disparando un bucle infinito de resolución de promesas que congelaba la UI en *«Detectando teclas…»*.
  - **Solución:** copia local de `opencv.js` (`10.37 MB`, cero red) cargada en un **Web Worker clásico** mediante `importScripts(new URL("opencv.js", self.location.href).href)`. El worker elimina `.then` de `self.cv` y `self.Module` y se engancha directamente a `self.cv.onRuntimeInitialized` (porque el `var Module = {}` del UMD sombrea `self.Module`).
  - **Procesamiento seguro:** reducción a máximo `1280 px` en el lado mayor usando `createImageBitmap(blob, { imageOrientation: "from-image" })`, transferencia de buffer `ImageData` (`Transferable`), tope `MAX_CONTOURS = 25000`, `try/finally` por cada `m.delete()`, guarda cuando `found.length === 0`, timeout global de `20 s` (incluyendo carga de OpenCV), cancelación real mediante `worker.terminate()` y apertura automática del editor manual con `boxes: []` ante error, timeout o cero detecciones.

### v0.1.0 — `2026-12-28`
- **Núcleo Tauri 2 + Rust + React + Vite:** motor puro `engine.rs` (sin Win32), hook `WH_KEYBOARD_LL` + `SendInput`, detección Raw Input de teclados USB (`VID:PID` en `devices.rs`), servidor LAN temporal de un solo uso con QR (`scan.rs` + `phone.html`), bandeja del sistema (`TrayIconBuilder`) y autoinicio (`tauri-plugin-autostart` con `--hidden`).
- **Rediseño 3D principal (`src/Keyboard3D.jsx`):** construcción de geometrías biseladas (`ExtrudeGeometry` + `RoundedShape`), chasis/placa/aro, `CanvasTexture` en **Figtree** actualizado tras `document.fonts.ready`, raycasting para hover/clic/selección, hundimiento con teclas físicas (`keydown`/`keyup` respetando `isEditableElement` y `document.hasFocus()`), separación entre construcción de escena (`[layout]`) y actualización de estados (`[sel, mapped]`), render bajo demanda y `ResizeObserver`.
- **Splash sin destello (`src/Splash.jsx` + `main.rs`):** fondo `#0a0a0a` inline en `index.html` y `backgroundColor` en `tauri.conf.json`, evento `window-shown` emitido desde `show()` para reproducir `splash.gif` (`640×360`, 20 frames, `2000 ms`) en la primera apertura tras iniciar con `--hidden`, congelación del último frame en `<canvas>` y fundido de `450 ms`.
- **Identidad de marca:** tipografías `@fontsource/figtree` y `@fontsource/barlow-semi-condensed`, wordmark RGBA transparente generado sin `mix-blend-mode`, y nuevo icono de bandeja `256×256` (silueta de keycap rellena `#7a3aea` con `"O"` blanca gruesa).

---

## Descarga e instalación

Los instaladores oficiales para Windows (`.exe` NSIS) se publican en la sección **Releases** de GitHub (no se almacenan binarios dentro del historial de Git):

- Última versión: **[`Orynth_0.19.0_x64-setup.exe`](https://github.com/Lost365/orynth/releases/download/v0.19.0/Orynth_0.19.0_x64-setup.exe)** · ([Release `v0.19.0`](https://github.com/Lost365/orynth/releases/tag/v0.19.0))
- Versiones anteriores: **[`v0.18.0`](https://github.com/Lost365/orynth/releases/tag/v0.18.0)** · **[`v0.17.0`](https://github.com/Lost365/orynth/releases/tag/v0.17.0)** · **[`v0.16.0`](https://github.com/Lost365/orynth/releases/tag/v0.16.0)** · **[`v0.15.0`](https://github.com/Lost365/orynth/releases/tag/v0.15.0)** · **[`v0.14.3`](https://github.com/Lost365/orynth/releases/tag/v0.14.3)** · **[`v0.14.2`](https://github.com/Lost365/orynth/releases/tag/v0.14.2)** · **[`v0.14.1`](https://github.com/Lost365/orynth/releases/tag/v0.14.1)** · **[`v0.14.0`](https://github.com/Lost365/orynth/releases/tag/v0.14.0)** · **[`v0.13.0`](https://github.com/Lost365/orynth/releases/tag/v0.13.0)** · **[`v0.12.0`](https://github.com/Lost365/orynth/releases/tag/v0.12.0)** · **[`v0.11.0`](https://github.com/Lost365/orynth/releases/tag/v0.11.0)** · **[`v0.10.0`](https://github.com/Lost365/orynth/releases/tag/v0.10.0)** · **[`v0.9.0`](https://github.com/Lost365/orynth/releases/tag/v0.9.0)** · **[`v0.8.0`](https://github.com/Lost365/orynth/releases/tag/v0.8.0)** · **[`v0.7.0`](https://github.com/Lost365/orynth/releases/tag/v0.7.0)** · **[`v0.6.0`](https://github.com/Lost365/orynth/releases/tag/v0.6.0)** · **[`v0.5.0`](https://github.com/Lost365/orynth/releases/tag/v0.5.0)** · **[`v0.3.1`](https://github.com/Lost365/orynth/releases/tag/v0.3.1)** · **[`v0.3.0`](https://github.com/Lost365/orynth/releases/tag/v0.3.0)** · **[`v0.2.0`](https://github.com/Lost365/orynth/releases/tag/v0.2.0)** · **[`v0.1.0` (fuente)](https://github.com/Lost365/orynth/releases/tag/v0.1.0)**

> **Consejo:** activa *Iniciar con Windows* únicamente desde la versión instalada, no desde `tauri dev`.

---

## Compilar desde el código fuente

### Requisitos (Windows)
- **Node.js** 20+
- **Rust** (`rustup`, toolchain MSVC)
- **Visual Studio Build Tools** con la carga de trabajo *"Desarrollo para el escritorio con C++"*
- **Microsoft Edge WebView2 Runtime** (incluido en Windows 11)

### Comandos

```powershell
# Instalar dependencias del frontend
npm install

# Ejecutar pruebas unitarias del motor en Rust
cargo test --manifest-path src-tauri/Cargo.toml

# Compilar frontend de producción
npm run build

# Ejecutar en modo desarrollo
npm run tauri dev

# Generar ejecutable e instalador NSIS
npm run tauri build
```

El instalador resultante se genera en:
`src-tauri\target\release\bundle\nsis\Orynth_<version>_x64-setup.exe`

---

## Estructura del proyecto

```text
orynth/
├── .github/                  # CI (Windows build + cargo test) y plantillas de Issues
├── brand/                    # Recursos oficiales de marca (iconos, wordmark, splash)
├── public/
│   ├── detect.worker.js      # Web Worker clásico para detección de teclas
│   └── opencv.js             # OpenCV.js incluido localmente (sin descargas externas)
├── src/
│   ├── actions.js            # Catálogo por categorías, etiquetas y guías de atajos
│   ├── App.jsx               # Interfaz principal (3 columnas, Juegos y Ajustes)
│   ├── detect.js             # Reducción a 1280 px, timeout 20 s y control del worker
│   ├── DevicePreview3D.jsx   # Miniaturas 3D compartidas para tarjetas de Dispositivos
│   ├── Keyboard3D.jsx        # Teclado interactivo 3D con Three.js
│   ├── layout.js             # Mapa de scan codes TKL / extendidos / numéricos
│   ├── main.jsx              # Entrada principal y enrutado ?view=radial
│   ├── Mouse3D.jsx           # Mouse 3D paramétrico con OrbitControls y líneas guía
│   ├── RadialOverlay.jsx     # Selector circular estilo GTA V (glass)
│   ├── Scanner.jsx           # Flujo QR, carga de foto y editor manual de cajas
│   ├── Splash.jsx            # Pantalla de inicio animada
│   └── styles.css            # Diseño Obsidian Glass, tipografías y animaciones
└── src-tauri/
    ├── src/
    │   ├── devices.rs        # Detección HID por ContainerId + hotplug en vivo
    │   ├── engine.rs         # Lógica pura de perfiles, mouse, Media, Radial y AutoSwitch
    │   ├── games.rs          # Detección de 8 launchers y monitor de ventana activa
    │   ├── hook.rs           # WH_KEYBOARD_LL + WH_MOUSE_LL no bloqueantes + SendInput
    │   ├── icons.rs          # Extracción nativa de iconos .exe + encoder PNG RGBA
    │   ├── main.rs           # Bandeja, persistencia, comandos IPC y orquestación
    │   ├── phone.html        # Página móvil temporal para captura por QR
    │   ├── pointer.rs        # Velocidad/precisión temporal con respaldo en disco
    │   ├── radial.rs         # Atajo global RegisterHotKey y apertura desde mouse/teclado
    │   └── scan.rs           # Servidor LAN temporal de un solo uso y código QR
    ├── Cargo.toml
    └── tauri.conf.json
```

---

## Limitaciones conocidas

- **Pantalla completa exclusiva:** como la rueda de perfiles no se inyecta en procesos de terceros, puede no mostrarse encima de juegos en modo *pantalla completa exclusiva*. Usa *ventana sin bordes*.
- **Rueda del ratón en el selector circular:** al abrirse sin robar el foco (`SW_SHOWNOACTIVATE`), mover el ratón y pulsar `Esc` funcionan siempre; girar la rueda del ratón solo cambia el sector cuando la ventana de la rueda tiene el foco.
- **Atajos en juegos ejecutados como Administrador:** Windows bloquea el envío de eventos hacia ventanas elevadas (por ejemplo, OBS o juegos en modo administrador) si Orynth no se ejecuta con el mismo nivel de privilegio.

---

## Seguridad, contribuciones y licencia

- **Licencia:** publicado bajo la **[Licencia MIT](LICENSE)** (código abierto).
- **Seguridad:** lee [SECURITY.md](SECURITY.md) para detalles sobre cómo reportar vulnerabilidades y el funcionamiento del hook y el servidor QR.
- **Contribuciones:** lee [CONTRIBUTING.md](CONTRIBUTING.md) para proponer mejoras mediante *Issues* o *Pull Requests*. La rama `main` solo acepta cambios revisados y aprobados por el propietario.
