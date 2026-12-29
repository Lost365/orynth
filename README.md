<div align="center">
  <img src="brand/wordmark.png" alt="Orynth Utility" width="380" />

  <h3>Utilidad de escritorio para remapear teclados en Windows con interfaz 3D, detección automática de juegos y selector radial.</h3>

  <p>
    <img src="https://img.shields.io/badge/versi%C3%B3n-0.3.1-7a3aea?style=flat-square" alt="Versión 0.3.1" />
    <img src="https://img.shields.io/badge/plataforma-Windows%2010%2F11%20x64-1a1a22?style=flat-square" alt="Windows 10/11 x64" />
    <img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/Rust-2021-orange?style=flat-square" alt="Rust" />
    <img src="https://img.shields.io/badge/Three.js-0.170-black?style=flat-square" alt="Three.js" />
    <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square" alt="React 18" />
  </p>
</div>

---

## Características principales

- **Teclado interactivo 3D (Three.js)** con keycaps redondeados y biselados, sombras suaves, inclinación sutil con el ratón, elevación en *hover* y hundimiento tanto al hacer clic como al pulsar la tecla física. Renderiza bajo demanda y se pausa cuando la ventana está oculta. Incluye *fallback* 2D automático si WebGL no está disponible.
- **Estética Obsidian Glass:** negro profundo (`#0a0a0a`), acento único `#7a3aea`, tipografías **Figtree** y **Barlow Semi Condensed** empaquetadas localmente, efecto glass sutil en la app y cristal ahumado completo en el selector circular.
- **9 perfiles listos para usar** (solo remapean `F1–F12`, sin alterar letras, números ni modificadores): `Escritorio`, `Juego genérico`, `Photoshop`, `OBS`, `Streamlabs`, `Discord`, `Overwolf`, `Multimedia` y `Navegador`.
- **Gestión completa de perfiles:** crear, editar, duplicar, eliminar (siempre conservando al menos uno), restaurar perfiles por defecto a sus teclas originales y recuperar predeterminados borrados. Los perfiles modificados nunca se sobrescriben al actualizar.
- **Iconos reales del sistema:** extracción nativa desde los `.exe` instalados en tu PC (`ExtractIconExW` / `SHGetFileInfoW`) con codificador PNG propio en Rust. Si una app no está instalada, se muestra el icono propio de Orynth.
- **Detección automática de juegos en 8 launchers:** Steam (excluyendo utilidades como Wallpaper Engine, SteamVR o redistribuibles), Epic, Riot, EA, Ubisoft, Battle.net, GOG y Xbox.
  - Coincidencia por **carpeta de instalación** (no adivina el `.exe` principal).
  - Los navegadores y demás aplicaciones no cambian tu perfil.
  - Si cambias de perfil manualmente dentro de un juego, se respeta hasta que cambies de juego.
  - Aviso único *«¿Es un juego?»* para programas desconocidos a pantalla completa, recordando la respuesta.
  - Opción de respaldo **«Añadir desde abiertos»**.
- **Pausa real por juego (anticheat):** interruptor **Pausar Orynth** por cada `.exe` que desinstala físicamente el hook (`UnhookWindowsHookEx`) mientras ese juego esté en primer plano y lo reinstala al salir.
- **Selector circular de perfiles (estilo GTA V):** ventana flotante con efecto glass centrada en el monitor activo, activada con `RegisterHotKey` (`Ctrl + Alt + Espacio`, editable) incluso cuando el hook está desinstalado. No roba el foco, se elige moviendo el ratón, se confirma al soltar y se cancela con `Esc`.
- **Catálogo de acciones por categorías:** Multimedia nativo de Windows, Navegador, Photoshop, Discord, Overwolf, OBS Studio y Streamlabs Desktop, con atajos editables y guías de configuración integradas.
- **Escáner de teclado por QR y foto:** servidor LAN temporal con token de un solo uso (expira en 5 min), detección con **OpenCV.js en Web Worker local** (sin internet, tope de 1280 px respetando orientación EXIF, límite de 20 s, botón **Cancelar** y editor manual).
- **Macros, bandeja del sistema y autoinicio:** macros en hilo separado para no bloquear el hook, menú en bandeja para alternar remapeo/perfiles y arranque oculto con Windows (`--hidden`).

---

## Perfiles por defecto y atajos verificados

Todos los perfiles usan exclusivamente teclas `F1–F12` como disparadores:

| Perfil | Atajos asignados | Notas |
| :--- | :--- | :--- |
| **Escritorio** | Sin cambios | Perfil base limpio |
| **Juego genérico** | `F1` Silenciar · `F2` Vol- · `F3` Vol+ · `F4` Play/Pausa · `F5` `Ctrl+Shift+M` · `F6` `Ctrl+Tab` | Control multimedia + silencio Discord + overlay Overwolf |
| **Multimedia** | `F1` Silenciar · `F2` Vol- · `F3` Vol+ · `F4` Anterior · `F5` Play/Pausa · `F6` Siguiente | Virtual Keys multimedia nativas de Windows |
| **Navegador** | `F1` `Ctrl+T` · `F2` `Ctrl+W` · `F3` `Ctrl+Shift+T` · `F4` `Ctrl+N` | Atajos oficiales de Chrome, Edge y Firefox |
| **Photoshop** | `F1` `B` · `F2` `V` · `F3` `H` · `F4` `Z` · `F5` `Ctrl+Z` · `F6` `Ctrl+Shift+Z` · `F7` `Ctrl+0` · `F8` `Ctrl+1` · `F9` `Ctrl+J` · `F10` `Ctrl+G` · `F11` `Ctrl+Shift+E` · `F12` `Ctrl+Shift+N` | Atajos oficiales de Adobe Photoshop (Windows) |
| **Discord** | `F1` `Ctrl+Shift+M` · `F2` `Ctrl+Shift+D` · `F3` ``Shift+` `` · `F4` `Ctrl+Shift+F4` · `F5` `Ctrl+Shift+F5` | Pueden requerir foco si no se registran como *Keybinds* globales en Discord |
| **Overwolf** | `F1` `Ctrl+Tab` · `F2` `Ctrl+Shift+F2` · `F3` `Ctrl+Shift+F3` | `Ctrl+Tab` abre el dock oficial; `F2–F3` configurables en *Overlay & Hotkeys* |
| **OBS** / **Streamlabs** | `F1–F8` → `Ctrl+Shift+F1` hasta `Ctrl+Shift+F8` | Ninguno trae atajos globales por defecto; regístralos en *Ajustes → Atajos* |

---

## Historial de versiones

Consulta el detalle técnico completo en [CHANGELOG.md](CHANGELOG.md).

| Versión | Fecha | Resumen de cambios |
| :--- | :--- | :--- |
| **v0.3.1** | 2026-12-29 | Reemplaza `F13–F24` por `Ctrl+Shift+F1..F8`, rueda GTA V centrada en el monitor activo con efecto glass completo y efecto glass sutil en toda la app. |
| **v0.3.0** | 2026-12-29 | 9 perfiles listos para usar, teclas multimedia nativas, catálogo por categorías, iconos reales desde `.exe`, detección de 8 launchers, pausa real del hook por juego, rueda de perfiles con `RegisterHotKey` y animaciones visibles con interruptor propio. |
| **v0.2.0** | 2026-12-28 | Duplicar/eliminar/restaurar perfiles, asociaciones `.exe`, lista de pausa por juego y corrección completa del escáner QR (OpenCV local en Web Worker sin bucle `.then`, 1280 px, límite 20 s, botón Cancelar y editor manual). |
| **v0.1.0** | 2026-12-28 | Versión base con Tauri 2 + Rust + React, teclado 3D en Three.js, splash animado con `window-shown`, wordmark transparente, icono de bandeja, motor `engine.rs`, hook `WH_KEYBOARD_LL` y escáner QR inicial. |

---

## Descarga e instalación

Los instaladores oficiales para Windows (`.exe` NSIS) se publican en la sección **Releases** de GitHub (no se almacenan binarios dentro del historial de Git):

- Última versión: **`Orynth_0.3.1_x64-setup.exe`**
- Versiones anteriores disponibles en Releases: `v0.3.0`, `v0.2.0`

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
│   ├── Keyboard3D.jsx        # Teclado interactivo 3D con Three.js
│   ├── layout.js             # Mapa de scan codes TKL / extendidos / numéricos
│   ├── main.jsx              # Entrada principal y enrutado ?view=radial
│   ├── RadialOverlay.jsx     # Selector circular estilo GTA V (glass)
│   ├── Scanner.jsx           # Flujo QR, carga de foto y editor manual de cajas
│   ├── Splash.jsx            # Pantalla de inicio animada
│   └── styles.css            # Diseño Obsidian Glass, tipografías y animaciones
└── src-tauri/
    ├── src/
    │   ├── devices.rs        # Detección Raw Input de teclados USB (VID:PID)
    │   ├── engine.rs         # Lógica pura de perfiles, remapeos, Media y AutoSwitch
    │   ├── games.rs          # Detección de 8 launchers y monitor de ventana activa
    │   ├── hook.rs           # WH_KEYBOARD_LL + SendInput con pausa física del hook
    │   ├── icons.rs          # Extracción nativa de iconos .exe + encoder PNG RGBA
    │   ├── main.rs           # Bandeja, persistencia, comandos IPC y orquestación
    │   ├── phone.html        # Página móvil temporal para captura por QR
    │   ├── radial.rs         # Atajo global RegisterHotKey y posicionado no-activante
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

## Seguridad y contribuciones

- Lee [SECURITY.md](SECURITY.md) para detalles sobre cómo reportar vulnerabilidades y el funcionamiento del hook y el servidor QR.
- Lee [CONTRIBUTING.md](CONTRIBUTING.md) para proponer mejoras mediante *Issues* o *Pull Requests*. Ningún cambio se publica en `main` sin aprobación del propietario.
