import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import Splash from "./Splash.jsx";
import Scanner from "./Scanner.jsx";
import Keyboard3D from "./Keyboard3D.jsx";
import wordmark from "./assets/wordmark.png";
import { ROWS, KEYS, MODS, nameOf } from "./layout.js";

const describe = (a) =>
  !a ? "" : a.type === "disabled" ? "Desactivada" : a.type === "key" ? nameOf(a.code) : a.type === "macro" ? `Macro de ${a.steps.length} pasos` : a.codes.map(nameOf).join(" + ");

export default function App() {
  const [store, setStore] = useState(null);
  const [sel, setSel] = useState(null);
  const [mods, setMods] = useState([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { invoke("get_store").then(setStore).catch((e) => setError(String(e))); }, []);
  const [splash, setSplash] = useState(null);
  const [boards, setBoards] = useState([]);
  const [macro, setMacro] = useState(false);
  const [steps, setSteps] = useState([]);
  const [delay, setDelay] = useState(50);
  const scan = () => invoke("list_keyboards").then(setBoards).catch((e) => setError(String(e)));
  useEffect(() => {
    scan();
    let t;
    let alive = true;
    invoke("started_hidden")
      .catch(() => false)
      .then((hidden) => {
        if (!alive) return;
        if (hidden) { setSplash(false); return; }
        setSplash(true);
        t = setTimeout(() => setSplash(false), 2000);
      });
    const off = listen("store", (e) => setStore(e.payload));
    return () => { alive = false; clearTimeout(t); off.then((f) => f()); };
  }, []);

  const [scanning, setScanning] = useState(false);
  const [layout, setLayout] = useState(() => { try { return JSON.parse(localStorage.getItem("orynth.layout")); } catch { return null; } });
  const [view3d, setView3d] = useState(!!layout);
  const useScan = ({ url, ...next }) => { // la foto no se guarda
    try { localStorage.setItem("orynth.layout", JSON.stringify(next)); } catch (e) { setError(String(e)); }
    setLayout(next); setView3d(true); setScanning(false);
  };

  if (splash === null) return <div className="splash" aria-hidden="true" />;
  if (splash) return <Splash />;
  if (!store) return <p className="loading">{error || "Cargando Orynth…"}</p>;

  const map = store.profiles[store.active];
  const save = (next) => invoke("save_store", { store: next }).then(() => { setStore(next); setError(""); }).catch((e) => setError(String(e)));
  const assign = (action) => {
    const m = { ...map };
    if (action) m[sel] = action; else delete m[sel];
    save({ ...store, profiles: { ...store.profiles, [store.active]: m } });
  };
  const pickTarget = (value) => {
    if (!value) return;
    const code = Number(value);
    if (macro) {
      setSteps([...steps, { codes: [...mods.filter((m) => m !== code), code], delay: Math.max(0, Number(delay) || 0) }]);
      return;
    }
    assign(mods.length ? { type: "combo", codes: [...mods.filter((m) => m !== code), code] } : { type: "key", code });
  };
  const addProfile = () => {
    const n = name.trim();
    if (!n || store.profiles[n]) return;
    save({ active: n, profiles: { ...store.profiles, [n]: {} } });
    setName("");
  };

  return (
    <main>
      {scanning && <Scanner onDone={useScan} onClose={() => setScanning(false)} />}
      <nav>
        <img className="brand-wordmark" src={wordmark} alt="Orynth Utility" />
        {Object.keys(store.profiles).map((p) => (
          <button key={p} className={p === store.active ? "profile on" : "profile"} onClick={() => save({ ...store, active: p })}>{p}</button>
        ))}
        <input value={name} placeholder="Nuevo perfil" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addProfile()} />
        <button onClick={addProfile}>Crear perfil</button>
        <p>{boards.length ? `Teclados USB: ${boards.join(", ")}` : "No se detectó ningún teclado USB"}</p>
        <button onClick={scan}>Buscar teclados</button>
        <button onClick={() => setScanning(true)}>Escanear mi teclado</button>
        {layout && <button onClick={() => setView3d(!view3d)}>{view3d ? "Ver layout estándar" : "Ver mi teclado"}</button>}
      </nav>

      <section className="stage">
        {view3d && layout ? (
          <Keyboard3D layout={layout} sel={sel} mapped={map} onSelect={(id) => { setSel(id); setMods([]); setSteps([]); }} />
        ) : (
        <div className="board">
          {ROWS.map((row, i) => (
            <div className="row" key={i}>
              {row.map((key) => (
                <button key={key.id} style={{ "--w": key.w }} title={describe(map[key.id])}
                  className={`key${sel === key.id ? " sel" : ""}${map[key.id] ? " mapped" : ""}`}
                  onClick={() => { setSel(key.id); setMods([]); setSteps([]); }}>
                  {key.label}
                </button>
              ))}
            </div>
          ))}
        </div>
        )}
      </section>

      <aside>
        {sel === null ? <p>Elige una tecla para remapearla.</p> : (
          <>
            <h2>{nameOf(sel)}</h2>
            <p>{map[sel] ? `Ahora hace: ${describe(map[sel])}` : "Sin cambios"}</p>
            <div className="mods">
              {MODS.map(([label, code]) => (
                <label key={code}>
                  <input type="checkbox" checked={mods.includes(code)}
                    onChange={(e) => setMods(e.target.checked ? [...mods, code] : mods.filter((m) => m !== code))} />
                  {label}
                </label>
              ))}
            </div>
            <label><input type="checkbox" checked={macro} onChange={(e) => setMacro(e.target.checked)} />Crear macro</label>
            {macro && (
              <>
                <label>Pausa antes del paso (ms) <input type="number" min="0" max="10000" value={delay} onChange={(e) => setDelay(e.target.value)} /></label>
                <ol>{steps.map((s, i) => <li key={i}>{s.codes.map(nameOf).join(" + ")} ({s.delay} ms)</li>)}</ol>
                <button disabled={!steps.length} onClick={() => assign({ type: "macro", steps })}>Guardar macro</button>
                <button onClick={() => setSteps([])}>Vaciar pasos</button>
              </>
            )}
            <select value="" onChange={(e) => pickTarget(e.target.value)}>
              <option value="">Asignar tecla…</option>
              {KEYS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
            <button onClick={() => assign({ type: "disabled" })}>Desactivar tecla</button>
            <button onClick={() => assign(null)}>Restaurar tecla</button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </aside>
    </main>
  );
}
