# Contribuir a Orynth

Gracias por tu interés en **Orynth**.

Este repositorio es **público únicamente para lectura, auditoría y descarga de versiones oficiales**. Ningún cambio se integra directamente sin la revisión y aprobación explícita del propietario del repositorio.

## Cómo proponer cambios o reportar errores

1. **Reportar un error:** abre un *Issue* usando la plantilla de **Bug Report** e incluye la versión de Orynth (por ejemplo, `v0.3.1`), tu versión de Windows y los pasos para reproducir el problema.
2. **Proponer una función:** abre un *Issue* con la plantilla de **Feature Request** describiendo el caso de uso.
3. **Pull Requests:** si deseas aportar código, crea un *fork* desde tu cuenta, trabaja en una rama descriptiva (`fix/...` o `feat/...`) y abre un *Pull Request* hacia `main`.

## Requisitos antes de enviar un PR

- Verifica que el frontend compile sin errores:
  ```powershell
  npm run build
  ```
- Verifica que todas las pruebas unitarias del motor en Rust pasen:
  ```powershell
  cargo test --manifest-path src-tauri/Cargo.toml
  ```
- Mantén el alcance de los cambios enfocado y documenta cualquier ajuste de comportamiento en `CHANGELOG.md`.
- No incluyas binarios compilados (`dist/`, `target/`, `.exe`) ni archivos personales de configuración en los commits.
