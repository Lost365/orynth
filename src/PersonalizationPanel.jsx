import { useEffect, useState } from "react";

function loadMap(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}");
  } catch {
    return {};
  }
}

export default function PersonalizationPanel({ store, games }) {
  const [wallpaperMap, setWallpaperMap] = useState(() => loadMap("orynth.wallpapers"));
  const [cursorMap, setCursorMap] = useState(() => loadMap("orynth.cursors"));
  const [gameNotes, setGameNotes] = useState(() => loadMap("orynth.gameNotes"));
  const [selectedGame, setSelectedGame] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem("orynth.wallpapers", JSON.stringify(wallpaperMap));
    } catch {
      // ignore
    }
  }, [wallpaperMap]);

  useEffect(() => {
    try {
      localStorage.setItem("orynth.cursors", JSON.stringify(cursorMap));
    } catch {
      // ignore
    }
  }, [cursorMap]);

  useEffect(() => {
    try {
      localStorage.setItem("orynth.gameNotes", JSON.stringify(gameNotes));
    } catch {
      // ignore
    }
  }, [gameNotes]);

  const activeProfile = store?.active || "Escritorio";
  const activeCursor = cursorMap[activeProfile] || "default";
  const activeWallpaper = wallpaperMap[activeProfile] || "";

  return (
    <section className="panel-page">
      <header className="stage-header-inline">
        <div>
          <span className="stage-eyebrow">Cursor · Wallpaper Engine · Ficha por juego</span>
          <h1 className="stage-title">Personalización</h1>
        </div>
      </header>

      <p className="panel-lead">
        Todo se guarda únicamente en tu PC y permanece desactivado por defecto si no lo
        configuras. No modifica archivos del sistema de forma permanente.
      </p>

      {statusMsg && (
        <p className="device-status" role="status">
          {statusMsg}
        </p>
      )}

      <div className="settings-grid">
        {/* Cursor por perfil */}
        <div className="settings-card">
          <h2 className="section-title">Cursor por perfil ({activeProfile})</h2>
          <p className="device-status">
            Preferencia de estilo de cursor asociada al perfil activo. El cursor original
            de Windows no se altera de forma permanente.
          </p>
          <select
            value={activeCursor}
            onChange={(e) => {
              const val = e.target.value;
              setCursorMap((m) => ({ ...m, [activeProfile]: val }));
              setStatusMsg(`Estilo de cursor guardado para «${activeProfile}».`);
            }}
          >
            <option value="default">Original de Windows</option>
            <option value="high_contrast">Alto contraste (sugerido)</option>
            <option value="gaming_compact">Compacto para juego</option>
          </select>
        </div>

        {/* Wallpaper Engine por perfil */}
        <div className="settings-card">
          <h2 className="section-title">Wallpaper Engine ({activeProfile})</h2>
          <p className="device-status">
            Si tienes Wallpaper Engine instalado, guarda aquí la ruta del proyecto o vídeo
            para asociarlo a este perfil (CLI oficial: <code>-control openWallpaper</code>).
          </p>
          <input
            placeholder="Ruta del fondo (ej. project.json o .mp4)"
            value={activeWallpaper}
            onChange={(e) =>
              setWallpaperMap((m) => ({ ...m, [activeProfile]: e.target.value }))
            }
          />
          {activeWallpaper && (
            <button
              type="button"
              className="btn-compact"
              onClick={() => {
                setWallpaperMap((m) => ({ ...m, [activeProfile]: "" }));
                setStatusMsg(`Fondo quitado de «${activeProfile}».`);
              }}
            >
              Quitar asociación
            </button>
          )}
        </div>

        {/* Ficha por juego */}
        <div className="settings-card settings-wide">
          <h2 className="section-title">Ficha por juego</h2>
          {games.length === 0 ? (
            <p className="device-status">
              No hay juegos detectados todavía. Abre la pestaña <strong>Juegos</strong> para
              escanear tus launchers.
            </p>
          ) : (
            <>
              <select
                value={selectedGame}
                onChange={(e) => setSelectedGame(e.target.value)}
              >
                <option value="">Selecciona un juego…</option>
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.launcher})
                  </option>
                ))}
              </select>
              {selectedGame && (
                <textarea
                  rows={4}
                  placeholder="Notas, sensibilidad, mira o recordatorios para este juego (solo en tu PC)…"
                  value={gameNotes[selectedGame] || ""}
                  onChange={(e) =>
                    setGameNotes((n) => ({ ...n, [selectedGame]: e.target.value }))
                  }
                  style={{
                    width: "100%",
                    marginTop: 8,
                    resize: "vertical",
                    borderRadius: 8,
                    background: "rgba(14,14,20,0.75)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    color: "#f4f3f8",
                    padding: 10,
                    fontFamily: "var(--font-sans)",
                    fontSize: 12.5,
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
