# Changelog

All notable changes to **Orynth** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.19.0] - 2026-12-30

### Added
- **Phase 5 — Session & focus mode** (`src-tauri/src/hook.rs`, `src-tauri/src/main.rs`, `src/App.jsx`): off-by-default **Modo concentración** toggle in **Ajustes** that blocks physical `Win` keys (`FOCUS_BLOCK_WIN`) and suppresses non-critical toasts; automatically reset on emergency stop (`Ctrl + Alt + Esc`). Includes a button to clear local session history.

---

## [0.18.0] - 2026-12-30

### Added
- **Phase 4 — Personalization** (`src/PersonalizationPanel.jsx`, `src/App.jsx`): new **Personalizar** tab (and `Ctrl + K` shortcut) with per-profile cursor style preference, optional Wallpaper Engine association per profile, and local per-game notes card.

---

## [0.17.0] - 2026-12-30

### Added
- **Phase 3 — On-screen tools** (`src/ScreenPanel.jsx`, `src/App.jsx`): new **En pantalla** tab (and `Ctrl + K` shortcut), all off by default and immediately disabled on emergency stop (`stopSignal={emergencySeq}`).
- Includes local WASD/click viewer for streaming, customizable crosshair preview (cross/dot/circle, color & size) with anticheat warning, local countdown timer, local quick notes (`localStorage`), and subtle cursor highlight ring.

---

## [0.16.0] - 2026-12-30

### Added
- **Phase 2 — Audio & capture** (`src/AudioPanel.jsx`, `src-tauri/src/main.rs`, `src-tauri/src/hook.rs`, `src/App.jsx`): new **Audio** tab (and `Ctrl + K` shortcut).
- **Local soundboard**: never auto-plays; requires explicit user click, includes volume slider, **■ Detener todo** button, instant cut on emergency stop (`stopSignal={emergencySeq}`), refuses untrusted imported audio (`!trusted`), and includes a short VB-Cable guide for Discord.
- **Volume mixer & native capture triggers** (`trigger_capture_action`): launches Windows Volume Mixer (`sndvol.exe`), sends Discord mute (`Ctrl+Shift+M`), and triggers Xbox Game Bar (`Win+Alt+G`, `Win+Alt+Impr Pant`, `Win+Alt+R`) or OBS (`Ctrl+Shift+F2/F3`) shortcuts without injecting into games.

---

## [0.15.0] - 2026-12-30

### Added
- **Phase 1 — Diagnostics** (`src/Diagnostics.jsx`, `src-tauri/src/main.rs`, `src/App.jsx`, `src/styles.css`): new **Diagnóstico** tab (and `Ctrl + K` shortcut), strictly in-memory with zero disk logging or network calls.
- **Safe remapping suspension** (`set_diagnostic_mode`): releases all synthetic keys/buttons on enter and leave (`emergency_stop` + `clear_held`), suspends remapping while focused inside **Diagnóstico**, and restores it only if **Diagnóstico** itself suspended it (never overrides an emergency or manual pause).
- **Tools**: key & ghosting tester (displays exact simultaneous key set without claiming hardware limits), stuck-key detector with adjustable threshold, double-click **posible rebote** detector with adjustable threshold, orientative input intervals (with explicit note that it does not measure hardware latency), and optional `Bloq Mayús` / `Bloq Num` notices (off by default).

---

## [0.14.3] - 2026-12-30

### Changed
- Test release solely to verify end-to-end signed updates from `v0.14.2` via `latest.json`. No functional changes from `v0.14.2`.

---

## [0.14.2] - 2026-12-30

### Fixed
- **Updater ACL permissions** (`src-tauri/capabilities/updater.json`): grants `updater:default` to the `main` window, fixing `Command plugin:updater|check not allowed by ACL`.
- **Startup managed state ordering** (`src-tauri/src/main.rs`): moves all `.manage(...)` calls onto `tauri::Builder::default()` before `.setup()` and window creation, permanently fixing `state not managed ... get_store` on startup.

---

## [0.14.1] - 2026-12-30

### Changed
- Test release to verify signed updater detection, *minisign* signature verification, and download from GitHub Releases (`latest.json`). No functional changes from `v0.14.0`.

---

## [0.14.0] - 2026-12-30

### Added
- **Signed updates from GitHub Releases** (`tauri-plugin-updater`, `@tauri-apps/plugin-updater`, `src-tauri/tauri.conf.json`, `src/App.jsx`): embeds only the public *minisign* key in `plugins.updater.pubkey`, points to `https://github.com/Lost365/orynth/releases/latest/download/latest.json`, enables `createUpdaterArtifacts`, checks silently on startup and manually from **Ajustes → Buscar actualizaciones** (and `Ctrl + K`), and **always asks before downloading and installing**.
- **Key isolation**: private signing key and password are generated and stored strictly outside the repository (`~/.tauri/`), never committed to Git.

---

## [0.13.0] - 2026-12-30

### Added
- **Default 2.5D CSS/SVG view (zero WebGL)** (`src/Keyboard25D.jsx`, `src/Mouse25D.jsx`, `src/DevicePreview25D.jsx`): replaces WebGL thumbnails in **Dispositivos** and defaults both editors to lightweight 2.5D views with volume, soft shadows, subtle tilt, mouse callout lines, and direct DOM keypress state (`classList`) to avoid re-rendering the entire keyboard per keystroke.
- **Vista: 2.5D / 3D toggle** in **Ajustes**: `Keyboard3D` and `Mouse3D` are now lazy-loaded via `React.lazy` only when the user selects 3D; `Keyboard3D` disables `shadowMap` and caps `pixelRatio` at `1.5`.
- **Command palette (`Ctrl + K`)** (`src/CommandPalette.jsx`, `src/App.jsx`, `src/styles.css`): instant fuzzy filtering with keyboard navigation (`↑`/`↓`/`Enter`/`Esc`) and a clickable topbar button to switch profiles, jump to any device editor or section, run emergency stop, toggle hook/animations, launch the scanner, or reopen the guide.

### Fixed
- **Startup state race & single-instance hotfix** (`src-tauri/src/main.rs`, `src/App.jsx`): added Win32 single-instance mutex (`Local\OrynthUtilitySingleInstanceMutex`), `load_store_safe()` so unreadable/corrupt `profiles.json` files are **never overwritten** (warning banner + write lock), and a **Reintentar** button on startup error.
- **Profile wheel hotkey reliability (`Ctrl + Alt + Space`)** (`src-tauri/src/radial.rs`): added `saw_all_down` grace check before closing on `GetAsyncKeyState` so the wheel cannot close instantaneously when `WM_HOTKEY` fires before the key state refreshes, and clarified conflict warnings involving Windows `Alt + Space`.

---

## [0.12.0] - 2026-12-29

### Added
- **Separate action wheel** (`src-tauri/src/radial.rs`, `src-tauri/src/engine.rs`, `src/RadialOverlay.jsx`, `src/App.jsx`): second global `RegisterHotKey` (`Ctrl + Alt + A` by default, editable with conflict warnings) launching the non-activating full-glass overlay in `mode: "actions"` for **multimedia**, **programs**, and **macros**.
- **Explicit trust gate for imported programs**: any `ActionWheelKind::Program` imported via `import_profile` is forced to `trusted: false`; `execute_action_wheel_item` refuses to launch it and emits `"program-confirm-required"` displaying the exact path until the user explicitly confirms (`confirm_and_run_program`).
- **Emergency stop integration**: `apply_emergency_pause` calls `radial::force_cancel()` to immediately close any open wheel.
- 1 new Rust unit test (`imported_profile_program_items_start_untrusted`) — **22 passed; 0 failed**.

---

## [0.11.0] - 2026-12-29

### Added
- **Tap vs. Hold action** (`src-tauri/src/engine.rs`, `src-tauri/src/hook.rs`, `src/App.jsx`, `src/actions.js`): `Action::TapHold { tap, hold, threshold_ms }` with adjustable threshold (`80–1000 ms` slider in UI, `50–5000 ms` validated in Rust), supporting both keyboard keys and mouse buttons without affecting unconfigured keys.
- **Zero-reorder typing guarantee** (`flush_pending_tapholds_before`): pressing another key while a `TapHold` is waiting resolves the tap immediately and emits the new key right after it so letters are never lost or reordered.
- **Emergency stop integration**: `emergency_stop()` clears pending `TapHold` entries and bumps `MACRO_GEN` to cancel active wait timers immediately.
- 1 new Rust unit test (`taphold_serializes_and_validates`) — **21 passed; 0 failed**.

---

## [0.10.0] - 2026-12-29

### Added
- **Live macro recorder** (`src/MacroRecorder.jsx`, `src/App.jsx`, `src/styles.css`): integrated into both keyboard and mouse editors using the existing `Action::Macro { steps }` format.
- **Privacy & explicit recording state**: only captures while the user clicks **Grabar**, displays a pulsing red **Grabando…** indicator, warns explicitly **not to record passwords**, and keeps all captured steps strictly in memory (nothing saved outside the macro).
- **Editable pauses & step timeline**: captures real delays between keystrokes (`0–10 000 ms`) and modifier combinations; allows editing each step's delay (`ms`), reordering steps (`↑`/`↓`), and deleting individual steps.
- **Emergency stop integration**: triggering emergency stop (`"emergency-stop"` event) immediately stops any active macro recording and shows a notice.

---

## [0.9.0] - 2026-12-29

### Added
- **Global emergency stop hotkey** (`src-tauri/src/emergency.rs`): registered via `RegisterHotKey` (`Ctrl + Alt + Esc` by default, editable in **Ajustes** with conflict warnings), independent of keyboard and mouse hooks.
- **Instant macro cancellation & synthetic release** (`src-tauri/src/hook.rs`, `src-tauri/src/engine.rs`): atomic generation counter (`MACRO_GEN`) with `10 ms` chunked cancelable sleeps, tracking and reverse-order release of synthetic scancodes/VKs/mouse buttons (`emergency_stop()`), and `Engine::clear_held()`.
- **Pause-until-reactivated behavior**: triggering emergency stop via hotkey, tray menu (**Detener todo (emergencia)**), or **Detener todo ahora** sets `enabled = false`, physically unhooks `WH_KEYBOARD_LL`/`WH_MOUSE_LL`, emits `"emergency-stop"`, and displays a persistent banner with **Reactivar remapeo**.
- 2 new Rust unit tests (`emergency_hotkey_defaults_and_persists`, `clear_held_releases_keyboard_and_mouse_state`) — **20 passed; 0 failed**.

---

## [0.8.0] - 2026-12-29

### Added
- **Per-keyboard layout selector** (`src/layout.js`, `src/Keyboard3D.jsx`, `src-tauri/src/engine.rs`): **TKL (80%)**, **ANSI 104 (full)**, **75%**, **60%**, and **ISO Latinoamericano (con Ñ and `<>`)** selectable per physical keyboard from **Dispositivos** and the editor header, persisted by `ContainerId` (`device_layouts`).
- **Full assignable key set**: added `Impr Pant` (`0x137`, `PrintScreen`), `Bloq Despl` (`0x46`, `ScrollLock`), and `Pausa` (`0x45`, `Pause`) alongside ISO `<>` (`0x56`) and the full 17-key numpad, preserving `AltGr` (`0x138`) handling.
- **Scanner 4-corner perspective correction & direct box editing** (`public/detect.worker.js`, `src/detect.js`, `src/Scanner.jsx`): draggable 4-corner quad (`SI → SD → ID → II`) warped via OpenCV `getPerspectiveTransform` + `warpPerspective` inside the local Web Worker and re-detected without retaking the photo; drag-to-move boxes, bottom-right handle drag-to-resize, plus add/delete.
- **Profile rename, export & validated import** (`src-tauri/src/engine.rs`, `src-tauri/src/main.rs`, `src/App.jsx`): atomic `rename_profile` across `profiles`, `mouse_profiles`, `profile_meta`, and `active`; `export_profile` (versioned JSON `orynth-profile` v1); `import_profile` with strict validation (format, version, scan codes, combos, macros, and left-click rejection) and automatic name-collision suffixing.
- **First-run short guide / onboarding** (`onboarding_done` flag, welcome modal with 3 concise steps, and **Ver guía inicial** button in **Ajustes**).
- 4 new Rust unit tests (`device_layout_validates_and_persists`, `rename_profile_moves_keys_mouse_meta_and_active`, `export_and_import_profile_validates_strictly`, `onboarding_flag_defaults_false_and_updates`) — **18 passed; 0 failed**.

---

## [0.7.0] - 2026-12-29

### Added
- **Safe pointer speed & precision mode** (`src-tauri/src/pointer.rs`): controls Windows pointer speed (`1–20`, `SPI_SETMOUSESPEED`) and *Enhance Pointer Precision* (`SPI_SETMOUSE`) with **no permanent registry writes** (`fWinIni = 0`). Does **not** label it DPI and never sends unverified HID packets (e.g. `1D57:FA55`).
- **Crash-safe backup & restore**: saves original Windows pointer values to `%APPDATA%\com.orynth.utility\pointer_backup.json` before the first modification; restores originals on clean exit (`Salir` / `RunEvent::Exit`) and automatically recovers on next startup if the previous session crashed.
- Unit test for `PointerBackup` serialization roundtrip.

### Fixed
- **3D mouse geometry & callout layout** (`src/Mouse3D.jsx`): fixed inverted winding on the left click paddle (`flipWinding`), added `DoubleSide` on shells/buttons to eliminate backface culling gaps, lowered PTFE skates under the base (`y = 0.002`), and re-centered the default front-top camera (`[-0.32, 3.6, 2.7]`) so callout lines match each side cleanly without crossing.

---

## [0.6.0] - 2026-12-29

### Added
- **Detailed interactive 3D mouse editor** (`src/Mouse3D.jsx`): sculpted parametric lower chassis, palm shell, independent hinged left/right click paddles with comfort grooves, 24-ribbed scroll wheel with metal hub and accent rings, sculpted wheel-up/down chevrons, side buttons `X1`/`X2`, USB-C port, PTFE skates, `RoomEnvironment` PMREM studio lighting, `OrbitControls`, and 7 clickable SVG-projected callout labels.
- **Mouse remapping engine** (`src-tauri/src/engine.rs`): `MouseButton`, `mouse_profiles` (shared across app profiles and automatic game switching), `Action::Radial`, `Action::Mouse`, and `held_mouse` tracking so releasing a button after a profile switch releases the exact original action.
- **Absolute left-click protection**: blocked in UI, rejected in `set_mouse_action`, stripped in `ensure_defaults`, and ignored in `resolve_mouse`.
- **Non-blocking `WH_MOUSE_LL` hook** (`src-tauri/src/hook.rs`): returns immediately on `WM_MOUSEMOVE`, `WM_LBUTTONDOWN`, and `WM_LBUTTONUP` without locking any mutex; ignores own events (`dwExtraInfo == MARK`); uninstalled together with `WH_KEYBOARD_LL` when a game is paused for anticheat.
- **`Orynth` action category** (`src/actions.js`): quick assignment for **Abrir rueda de perfiles** and mouse buttons.
- Explicit UI notice that Windows `WH_MOUSE_LL` hooks apply to all connected mice.

---

## [0.5.0] - 2026-12-29

### Added
- **`ContainerId` HID grouping & hotplug** (`src-tauri/src/devices.rs`): reads `DEVPKEY_Device_ContainerId`, `DEVPKEY_Device_InstanceId`, `HidD_GetProductString`, and `HidD_GetManufacturerString`; groups composite interfaces under one physical card without merging two identical `VID:PID` devices; filters virtual drivers (`Microsoft Keyboard RID`, `UVHID`, `ROOT\SYSTEM`, `LGHUBDEVICE`); monitors live connect/disconnect via hidden Win32 window (`RIDEV_DEVNOTIFY` / `WM_INPUT_DEVICE_CHANGE`).
- **Persistent device aliases** (`device_aliases` in `Store`, `set_device_alias` command) to rename generic devices such as `"USB Keyboard"`.
- **G HUB-style initial "Dispositivos" screen & top bar** (`src/App.jsx`, `src/DevicePreview3D.jsx`): top bar with `Dispositivos`, `Juegos`, `Perfiles`, active profile picker, `Ajustes`, and hook status; device cards with shared-renderer Three.js 3D previews that tilt smoothly on hover and pause when hidden.

---

## [0.3.1] - 2026-12-29

### Changed
- **Action presets moved off `F13–F24`**: replaced default bindings for **OBS**, **Streamlabs**, **Streaming** (`F1–F8` → `Ctrl+Shift+F1..F8`), **Discord** (`F4`–`F5`), and **Overwolf** (`F2`–`F3`) with standard key combinations present on all keyboards. Existing profiles can be updated via **Restaurar**; legacy `F13–F24` actions remain supported for backward compatibility.
- **Centered, full-glass radial wheel**: calculates the center of the active monitor (`MonitorFromPoint` + `GetMonitorInfoW`), forces transparent backgrounds from initial load (`?view=radial`), and renders a smoked-glass circular disc (`backdrop-filter: blur(22px)`) with translucent sectors and purple `#7a3aea` active highlight.
- **Subtle glass aesthetic across the app**: deep black base (`#08080b`) with faint purple radial accents and subtle translucent sidebars, cards, modals, and toasts.

### Fixed
- Eliminated dark square corners around the radial wheel overlay window.
- Updated in-app shortcut guide title and instructions from `F13–F24` to `F1–F8`.

---

## [0.3.0] - 2026-12-29

### Added
- **Ready-to-use default profiles** (`F1–F12` triggers only — never alters letters, numbers, or modifiers): `Escritorio`, `Juego genérico`, `Photoshop`, `OBS`, `Streamlabs`, `Discord`, `Overwolf`, `Multimedia`, and `Navegador`. Existing or modified profiles are never overwritten on startup.
- **New action types** in the Rust engine (`src-tauri/src/engine.rs`) and hook (`src-tauri/src/hook.rs`):
  - `Action::Media`: native Windows virtual keys (`volume_up`, `volume_down`, `volume_mute`, `play_pause`, `prev_track`, `next_track`).
  - `Action::Fkey`: extended `F13–F24` virtual keys (`VK_F13..VK_F24`).
- **Categorized action catalog** (`src/actions.js`): Multimedia, Navegador, Photoshop, Discord, Overwolf, OBS Studio, and Streamlabs Desktop with editable shortcut overrides, in-app configuration guides, and explicit focus notice for Discord keybinds.
- **Real native executable icons** (`src-tauri/src/icons.rs`): extracts genuine `.exe` icons on Windows via `ExtractIconExW` / `SHGetFileInfoW` with a zero-dependency RGBA PNG encoder and caching; falls back to Orynth's own icon when an app is not installed.
- **Automatic game detection across 8 launchers** (`src-tauri/src/games.rs`): Steam (`libraryfolders.vdf` + `appmanifest_*.acf`, excluding non-game utilities such as Wallpaper Engine, SteamVR, redistributables, Soundpad, Lossless Scaling, Proton, OBS, and Blender), Epic (`.item`), Riot, EA, Ubisoft, Battle.net, GOG, and Xbox.
  - Matches by installation folder (`exe_matches_install_dir`).
  - Preserves manual profile changes within the same game session and restores the previous profile on exit (`AutoSwitchState`).
  - One-time **"¿Es un juego?"** prompt for unrecognized fullscreen programs, remembering user choices.
  - Game cards with real icons, profile selector, per-game **Pausar Orynth** toggle, ignore list, and **"Añadir desde abiertos"** fallback.
- **Real hook suspension for anticheat** (`src-tauri/src/hook.rs`): physically unhooks `WH_KEYBOARD_LL` (`UnhookWindowsHookEx`) while a paused game is in the foreground and reinstalls it automatically afterward.
- **GTA V-style radial profile wheel** (`src-tauri/src/radial.rs`, `src/RadialOverlay.jsx`): registered via `RegisterHotKey` (works even with the keyboard hook uninstalled), configurable hotkey (default `Ctrl+Alt+Espacio`), conflict warning, non-activating overlay (`SW_SHOWNOACTIVATE`), cursor angle selection, release-to-confirm, and `Esc` cancel.
- **Visible UI & 3D animations**: staggered column entrance, key-by-key 3D keyboard assembly on profile switch, hover lift, press dip, sliding panels, animated profile-switch toast, and an independent **Animaciones** toggle (enabled by default). Rendering pauses when the window is hidden.

### Fixed
- Fixed Steam VDF/ACF parsing line matching for indented keys in `games.rs`.
- Added missing `HICON` import in `icons.rs`.

---

## [0.2.0] - 2026-12-28

### Added
- **Profile management**: duplicate, delete (always preserving at least one profile), restore default profiles, recover deleted defaults, and custom in-app confirmation modals.
- **Per-profile `.exe` associations** and independent **per-game anticheat pause list** (`paused_game_exes`) in `Store` (`#[serde(default)]` for backward compatibility with legacy `profiles.json`).
- Versioned installer output directory convention (`versions/<version>/`).

### Fixed
- **Non-blocking QR photo scanner** (`public/detect.worker.js`, `public/opencv.js`, `src/detect.js`, `src/Scanner.jsx`):
  - Root cause resolved: Vite's dynamic import interop copied Emscripten's `Module.then` onto the namespace object, causing an infinite thenable resolution loop that froze the UI.
  - Moved OpenCV detection to a classic Web Worker using locally bundled `public/opencv.js` (no external network requests), stripping `.then` before use.
  - Resizes photos to max `1280 px` respecting EXIF orientation (`imageOrientation: "from-image"`).
  - Added `MAX_CONTOURS = 25000` cap, `try/finally` memory cleanup for every `Mat`, 20-second timeout including OpenCV load, **Cancelar** button (`worker.terminate()`), and automatic fallback to manual box editor (`boxes: []`).

---

## [0.1.0] - 2026-12-28

### Added
- **Initial Tauri 2 + Rust + React + Three.js desktop utility** for Windows keyboard remapping.
- **3D interactive keyboard** (`src/Keyboard3D.jsx`) built with Three.js as the primary view for both standard TKL layout and scanned keyboards (with 2D CSS fallback if WebGL is unavailable): rounded beveled keycaps, soft shadows, subtle mouse tilt, hover elevation, click and physical keypress depression, purple selection border, remapped indicator bar, on-demand rendering, and `ResizeObserver` sizing.
- **Redesigned 3-column interface** inspired by G HUB with Orynth identity: profiles/devices on the left, 3D stage in the center, properties panel on the right, **Figtree** and **Barlow Semi Condensed** bundled via `@fontsource`.
- **Brand assets**: transparent RGBA wordmark (without `mix-blend-mode`), solid `#7a3aea` keycap tray icon with bold white `O` (`src-tauri/icons/tray.png`).
- **Startup splash screen** (`src/Splash.jsx`): displays `src/assets/splash.gif` (`640×360`, 2 s) on `#0a0a0a` with fade transition and `window-shown` event support for `--hidden` autostart.
- **Core engine & Windows integration**: `WH_KEYBOARD_LL` + `SendInput` hook, pure Rust `engine.rs` with unit tests, combos, threaded macros, system tray menu, autostart plugin, Raw Input USB detection, and temporary LAN/QR photo scanner server.
