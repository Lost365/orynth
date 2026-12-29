# Política de Seguridad

## Reportar una vulnerabilidad

Si detectas un problema de seguridad en **Orynth** (por ejemplo, en el servidor temporal de escaneo QR o en la gestión del hook de teclado), por favor **no** publiques detalles explotables en un *Issue* público.

Abre un aviso privado mediante **GitHub Security Advisories** en la pestaña *Security* del repositorio, o contacta al propietario a través de su perfil de GitHub.

## Nota sobre hooks de teclado y sistemas anticheat

Orynth utiliza la API estándar de Windows `WH_KEYBOARD_LL` y `SendInput` (sin drivers de kernel propios ni inyección en procesos de terceros).

- Para juegos con sistemas anticheat sensibles, activa **Pausar Orynth** en la tarjeta del juego dentro de la pestaña **Juegos**; esto desinstala físicamente el hook (`UnhookWindowsHookEx`) mientras ese juego esté en primer plano.
- El servidor local del escáner QR solo se activa mientras la ventana de escaneo está abierta, usa un token aleatorio de un solo uso y expira automáticamente a los 5 minutos.
