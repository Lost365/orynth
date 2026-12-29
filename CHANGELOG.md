# Changelog

All notable changes to **Orynth** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
