import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import appIcon from "./assets/app-icon.png";

const SIZE = 480;
const CX = SIZE / 2;
const CY = SIZE / 2;
const INNER_R = 82;
const OUTER_R = 178;
const OUTER_R_SEL = 204;

function polar(cx, cy, r, angleRad) {
  return [cx + r * Math.cos(angleRad), cy + r * Math.sin(angleRad)];
}

function wedgePath(cx, cy, rIn, rOut, a0, a1) {
  const [x1, y1] = polar(cx, cy, rOut, a0);
  const [x2, y2] = polar(cx, cy, rOut, a1);
  const [x3, y3] = polar(cx, cy, rIn, a1);
  const [x4, y4] = polar(cx, cy, rIn, a0);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${large} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    "Z",
  ].join(" ");
}

export default function RadialOverlay() {
  const [store, setStore] = useState(null);
  const [presetIcons, setPresetIcons] = useState({});
  const [visible, setVisible] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const selectedRef = useRef(0);
  const storeRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.add("is-radial");
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    invoke("get_store").then((s) => {
      storeRef.current = s;
      setStore(s);
    });
    invoke("get_preset_icons").then(setPresetIcons).catch(() => {});
  }, []);

  const profiles = useMemo(() => (store ? Object.keys(store.profiles) : []), [store]);
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;

  useEffect(() => {
    selectedRef.current = selectedIdx;
  }, [selectedIdx]);

  useEffect(() => {
    const offStore = listen("store", (e) => {
      storeRef.current = e.payload;
      setStore(e.payload);
    });

    const offOpen = listen("radial-open", async () => {
      const s = await invoke("get_store").catch(() => storeRef.current);
      if (s) {
        storeRef.current = s;
        setStore(s);
        const list = Object.keys(s.profiles);
        const idx = Math.max(0, list.indexOf(s.active));
        setSelectedIdx(idx);
        selectedRef.current = idx;
      }
      setVisible(true);
    });

    const offCursor = listen("radial-cursor", (e) => {
      const { dx, dy } = e.payload || {};
      const list = profilesRef.current;
      if (!list.length) return;
      const dist = Math.hypot(dx || 0, dy || 0);
      if (dist < 28) return;
      const rawAngle = Math.atan2(dy, dx) + Math.PI / 2;
      const norm = (rawAngle + Math.PI * 2) % (Math.PI * 2);
      const sector = Math.floor((norm / (Math.PI * 2)) * list.length) % list.length;
      if (sector !== selectedRef.current) {
        selectedRef.current = sector;
        setSelectedIdx(sector);
      }
    });

    const offConfirm = listen("radial-confirm", () => {
      const list = profilesRef.current;
      const chosen = list[selectedRef.current];
      setVisible(false);
      if (chosen && chosen !== storeRef.current?.active) {
        invoke("select_profile", { name: chosen, reason: "rueda" }).catch(() => {});
      }
    });

    const offCancel = listen("radial-cancel", () => {
      setVisible(false);
    });

    const onWheel = (e) => {
      const list = profilesRef.current;
      if (!list.length) return;
      e.preventDefault();
      const step = e.deltaY > 0 ? 1 : -1;
      const next = (selectedRef.current + step + list.length) % list.length;
      selectedRef.current = next;
      setSelectedIdx(next);
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", onWheel);
      offStore.then((f) => f());
      offOpen.then((f) => f());
      offCursor.then((f) => f());
      offConfirm.then((f) => f());
      offCancel.then((f) => f());
    };
  }, []);

  if (!store || !profiles.length) {
    return null;
  }

  const animationsOn = store.settings?.animations_enabled !== false;
  const activeName = profiles[selectedIdx] ?? store.active;
  const activeCount = Object.keys(store.profiles[activeName] ?? {}).length;
  const step = (Math.PI * 2) / profiles.length;
  const gap = Math.min(0.048, step * 0.085);

  return (
    <div
      className={`radial-root${visible ? " open" : ""}${animationsOn ? " animated" : ""}`}
      aria-label="Selector circular de perfiles"
    >
      {/* Disco circular de cristal ahumado totalmente transparente fuera del círculo */}
      <div className="radial-glass-disc" aria-hidden="true" />

      <svg className="radial-svg" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <defs>
          <linearGradient id="radialPurpleGlass" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(164, 114, 255, 0.88)" />
            <stop offset="55%" stopColor="rgba(122, 58, 234, 0.80)" />
            <stop offset="100%" stopColor="rgba(78, 30, 168, 0.86)" />
          </linearGradient>
          <linearGradient id="radialDarkGlass" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(46, 46, 62, 0.56)" />
            <stop offset="100%" stopColor="rgba(10, 10, 16, 0.62)" />
          </linearGradient>
          <radialGradient id="radialInnerGlow" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stopColor="rgba(122, 58, 234, 0.16)" />
            <stop offset="100%" stopColor="rgba(8, 8, 12, 0.64)" />
          </radialGradient>
        </defs>

        {profiles.map((name, i) => {
          const isSel = i === selectedIdx;
          const a0 = -Math.PI / 2 + i * step + gap / 2;
          const a1 = -Math.PI / 2 + (i + 1) * step - gap / 2;
          const mid = (a0 + a1) / 2;
          const rOut = isSel ? OUTER_R_SEL : OUTER_R;
          const [ix, iy] = polar(CX, CY, (INNER_R + rOut) / 2, mid);
          const presetId = store.profile_meta?.[name]?.preset_id;
          const iconSrc = (presetId && presetIcons[presetId]) || appIcon;

          return (
            <g key={name} className={`radial-sector${isSel ? " sel" : ""}`}>
              <path
                d={wedgePath(CX, CY, INNER_R, rOut, a0, a1)}
                fill={isSel ? "url(#radialPurpleGlass)" : "url(#radialDarkGlass)"}
                stroke={isSel ? "rgba(220, 198, 255, 0.9)" : "rgba(255, 255, 255, 0.14)"}
                strokeWidth={isSel ? 1.8 : 1}
              />
              <image
                href={iconSrc}
                x={ix - (isSel ? 18 : 14)}
                y={iy - (isSel ? 18 : 14)}
                width={isSel ? 36 : 28}
                height={isSel ? 36 : 28}
                preserveAspectRatio="xMidYMid meet"
              />
            </g>
          );
        })}

        <circle
          cx={CX}
          cy={CY}
          r={INNER_R - 6}
          fill="url(#radialInnerGlow)"
          stroke="rgba(164, 114, 255, 0.58)"
          strokeWidth="1.5"
        />
      </svg>

      <div className="radial-center">
        <span className="radial-eyebrow">Perfil</span>
        <strong className="radial-name">{activeName}</strong>
        <span className="radial-sub">
          {activeCount === 0
            ? "Sin remapeos"
            : activeCount === 1
            ? "1 tecla"
            : `${activeCount} teclas`}
        </span>
      </div>
    </div>
  );
}
