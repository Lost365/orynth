import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export default function AudioPanel({ stopSignal }) {
  const [sounds, setSounds] = useState([]); // { id, name, url, trusted }
  const [volume, setVolume] = useState(0.75);
  const [statusMsg, setStatusMsg] = useState("");
  const [newName, setNewName] = useState("");
  const [playingId, setPlayingId] = useState(null);
  const audioRef = useRef(null);
  const lastStopRef = useRef(stopSignal);
  const fileInputRef = useRef(null);

  const stopAll = (reason = "") => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingId(null);
    if (reason) setStatusMsg(reason);
  };

  // El atajo de emergencia corta inmediatamente cualquier audio en reproducción
  useEffect(() => {
    if (stopSignal !== lastStopRef.current) {
      lastStopRef.current = stopSignal;
      stopAll("Audio detenido por el atajo de emergencia.");
    }
  }, [stopSignal]);

  // Al salir del panel o desmontar, detener audio para no dejar nada sonando
  useEffect(() => {
    return () => stopAll();
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  const handleAddFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file);
    const label = newName.trim() || file.name.replace(/\.[^.]+$/, "");
    setSounds((prev) => [
      ...prev,
      { id: `snd-${Date.now()}`, name: label, url, trusted: true },
    ]);
    setNewName("");
    setStatusMsg(`Sonido «${label}» añadido en memoria (solo suena cuando tú lo pulses).`);
  };

  const playSound = (sound) => {
    if (!sound.trusted) {
      setStatusMsg(
        `«${sound.name}» proviene de un perfil importado. Confírmalo antes de reproducirlo.`
      );
      return;
    }
    stopAll();
    const audio = new Audio(sound.url);
    audio.volume = volume;
    audio.onended = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingId(null);
      }
    };
    audio.onerror = () => {
      setStatusMsg(`No se pudo reproducir «${sound.name}».`);
      setPlayingId(null);
    };
    audioRef.current = audio;
    setPlayingId(sound.id);
    audio.play().catch((err) => {
      setStatusMsg(`Error al reproducir: ${err?.message ?? err}`);
      setPlayingId(null);
    });
  };

  const removeSound = (id) => {
    const target = sounds.find((s) => s.id === id);
    if (playingId === id) stopAll();
    if (target?.url?.startsWith("blob:")) {
      URL.revokeObjectURL(target.url);
    }
    setSounds((prev) => prev.filter((s) => s.id !== id));
  };

  const triggerCapture = (action) => {
    invoke("trigger_capture_action", { action })
      .then(() => {
        const labels = {
          win_clip: "Enviado Win + Alt + G (guardar clip en Xbox Game Bar).",
          win_screenshot: "Enviado Win + Alt + Impr Pant (captura en Xbox Game Bar).",
          win_record: "Enviado Win + Alt + R (iniciar/detener grabación).",
          obs_record: "Enviado Ctrl + Shift + F2 (atajo de grabación de OBS).",
          obs_replay: "Enviado Ctrl + Shift + F3 (atajo de repetición de OBS).",
          mic_mute: "Enviado Ctrl + Shift + M (silenciar micrófono en Discord).",
          volume_mixer: "Abierto el Mezclador de volumen de Windows.",
        };
        setStatusMsg(labels[action] || "Acción ejecutada.");
      })
      .catch((e) => setStatusMsg(String(e)));
  };

  return (
    <section className="panel-page">
      <header className="stage-header-inline">
        <div>
          <span className="stage-eyebrow">Sonidos locales · Control de volumen · Capturas</span>
          <h1 className="stage-title">Audio y captura</h1>
        </div>
        <div className="header-btn-group">
          <button
            type="button"
            className="btn-compact btn-danger"
            onClick={() => stopAll("Todos los sonidos detenidos.")}
          >
            ■ Detener todo
          </button>
        </div>
      </header>

      <p className="panel-lead">
        El panel de sonidos no reproduce nada hasta que tú lo pulses. Los archivos añadidos
        permanecen solo en tu PC y cualquier audio importado desde un perfil requiere
        confirmación antes de cargarse.
      </p>

      {statusMsg && (
        <p className="device-status" role="status">
          {statusMsg}
        </p>
      )}

      <div className="settings-grid">
        {/* Panel de sonidos */}
        <div className="settings-card">
          <h2 className="section-title">Panel de sonidos</h2>
          <label className="field-stack">
            <span className="field-label">Volumen: {Math.round(volume * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
            />
          </label>

          <div className="btn-row" style={{ flexWrap: "wrap" }}>
            <input
              placeholder="Nombre opcional"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              style={{ display: "none" }}
              onChange={handleAddFile}
            />
            <button
              type="button"
              className="btn-compact btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              Añadir sonido local
            </button>
          </div>

          {sounds.length === 0 ? (
            <p className="device-status">
              No hay sonidos cargados todavía. Añade un archivo <code>.mp3</code>,{" "}
              <code>.wav</code> o <code>.ogg</code>.
            </p>
          ) : (
            <div className="bindings-list">
              {sounds.map((s) => (
                <div key={s.id} className="binding-row">
                  <strong>
                    {s.name}
                    {playingId === s.id ? " · Reproduciendo" : ""}
                    {!s.trusted ? " (Sin confirmar)" : ""}
                  </strong>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn-compact btn-primary"
                      onClick={() => playSound(s)}
                    >
                      Reproducir
                    </button>
                    <button
                      type="button"
                      className="btn-compact"
                      onClick={() => removeSound(s.id)}
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <p className="anticheat-note">
            <strong>Discord con micrófono virtual:</strong> Orynth no instala controladores de
            audio. Para enviar sonidos a Discord, instala un cable virtual externo (p. ej.{" "}
            <em>VB-Cable</em>), elige esa salida en Windows para Orynth y selecciona{" "}
            <em>CABLE Output</em> como micrófono en Discord.
          </p>
        </div>

        {/* Volumen por app y micrófono */}
        <div className="settings-card">
          <h2 className="section-title">Volumen por aplicación y micrófono</h2>
          <p className="device-status">
            Usa el mezclador nativo de Windows para ajustar el volumen individual de cada
            aplicación sin instalar servicios extra en segundo plano.
          </p>
          <div className="btn-row" style={{ flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-compact btn-primary"
              onClick={() => triggerCapture("volume_mixer")}
            >
              Abrir mezclador de Windows
            </button>
            <button
              type="button"
              className="btn-compact"
              onClick={() => triggerCapture("mic_mute")}
            >
              Silenciar mic (Discord)
            </button>
          </div>
          <p className="anticheat-note">
            Para asignar el silencio del micrófono a una tecla o botón del mouse, usa la
            categoría <strong>Discord</strong> o <strong>Multimedia</strong> en el editor de
            dispositivos.
          </p>
        </div>

        {/* Capturas y clips */}
        <div className="settings-card settings-wide">
          <h2 className="section-title">Capturas y clips (Windows / OBS)</h2>
          <p className="device-status">
            Dispara únicamente las funciones ya configuradas de Windows (Xbox Game Bar) o de
            OBS Studio. Orynth no inyecta código en juegos ni captura pantalla por su cuenta.
          </p>
          <div className="btn-row" style={{ flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-compact btn-primary"
              onClick={() => triggerCapture("win_clip")}
            >
              Guardar clip (Win+Alt+G)
            </button>
            <button
              type="button"
              className="btn-compact"
              onClick={() => triggerCapture("win_screenshot")}
            >
              Captura (Win+Alt+Impr Pant)
            </button>
            <button
              type="button"
              className="btn-compact"
              onClick={() => triggerCapture("win_record")}
            >
              Grabar (Win+Alt+R)
            </button>
            <button
              type="button"
              className="btn-compact"
              onClick={() => triggerCapture("obs_record")}
            >
              OBS Grabar (Ctrl+Shift+F2)
            </button>
            <button
              type="button"
              className="btn-compact"
              onClick={() => triggerCapture("obs_replay")}
            >
              OBS Clip (Ctrl+Shift+F3)
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
