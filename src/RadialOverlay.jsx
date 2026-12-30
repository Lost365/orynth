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

function kindGlyph(kind) {
  if (kind?.type === "media") return "♪";
  if (kind?.type === "program") return "▣";
  return "⌘";
}

function kindSubtitle(item) {
  if (item?.kind?.type === "media") return "Multimedia";
  if (item?.kind?.type === "program") return item.trusted ? "Programa" : "Sin confirmar";
  return "Macro";
}

export default function RadialOverlay() {
  const [store, setStore] = useState(null);
  const [presetIcons, setPresetIcons] = useState({});
  const [visible, setVisible] = useState(false);
  const [wheelMode, setWheelMode] = useState("profiles"); // "profiles" | "actions"
  const [selectedIdx, setSelectedIdx] = useState(0);
  const selectedRef = useRef(0);
  const storeRef = useRef(null);
  const modeRef = useRef("profiles");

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
  const actionItems = useMemo(() => store?.settings?.action_wheel ?? [], [store]);
  const items = wheelMode === "actions" ? actionItems : profiles;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    selectedRef.current = selectedIdx;
  }, [selectedIdx]);

  useEffect(() => {
    const offStore = listen("store", (e) => {
      storeRef.current = e.payload;
      setStore(e.payload);
    });

    const offOpen = listen("radial-open", async (e) => {
      const nextMode = e.payload?.mode === "actions" ? "actions" : "profiles";
      modeRef.current = nextMode;
      setWheelMode(nextMode);
      const s = await invoke("get_store").catch(() => storeRef.current);
      if (s) {
        storeRef.current = s;
        setStore(s);
        if (nextMode === "actions") {
          setSelectedIdx(0);
          selectedRef.current = 0;
        } else {
          const list = Object.keys(s.profiles);
          const idx = Math.max(0, list.indexOf(s.active));
          setSelectedIdx(idx);
          selectedRef.current = idx;
        }
      }
      setVisible(true);
    });

    const offCursor = listen("radial-cursor", (e) => {
      const { dx, dy } = e.payload || {};
      const list = itemsRef.current;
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
      const list = itemsRef.current;
      const chosen = list[selectedRef.current];
      setVisible(false);
      if (!chosen) return;
      if (modeRef.current === "actions") {
        invoke("execute_action_wheel_item", { id: chosen.id }).catch(() => {});
      } else if (chosen !== storeRef.current?.active) {
        invoke("select_profile", { name: chosen, reason: "rueda" }).catch(() => {});
      }
    });

    const offCancel = listen("radial-cancel", () => {
      setVisible(false);
    });

    const onWheel = (e) => {
      const list = itemsRef.current;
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

  if (!store || !items.length) {
    return null;
  }

  const animationsOn = store.settings?.animations_enabled !== false;
  const activeItem = items[selectedIdx] ?? items[0];
  const activeName =
    wheelMode === "actions" ? activeItem?.label ?? "" : activeItem ?? store.active;
  const activeSub =
    wheelMode === "actions"
      ? kindSubtitle(activeItem)
      : (() => {
          const c = Object.keys(store.profiles[activeName] ?? {}).length;
          return c === 0 ? "Sin remapeos" : c === 1 ? "1 tecla" : `${c} teclas`;
        })();
  const step = (Math.PI * 2) / items.length;
  const gap = Math.min(0.048, step * 0.085);

  return (
    <div
      className={`radial-root${visible ? " open" : ""}${animationsOn ? " animated" : ""}`}
      aria-label={wheelMode === "actions" ? "Rueda de acciones" : "Selector circular de perfiles"}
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

        {items.map((item, i) => {
          const isSel = i === selectedIdx;
          const a0 = -Math.PI / 2 + i * step + gap / 2;
          const a1 = -Math.PI / 2 + (i + 1) * step - gap / 2;
          const mid = (a0 + a1) / 2;
          const rOut = isSel ? OUTER_R_SEL : OUTER_R;
          const [ix, iy] = polar(CX, CY, (INNER_R + rOut) / 2, mid);
          const key = wheelMode === "actions" ? item.id : item;
          const presetId = wheelMode === "profiles" ? store.profile_meta?.[item]?.preset_id : null;
          const iconSrc = (presetId && presetIcons[presetId]) || appIcon;

          return (
            <g key={key} className={`radial-sector${isSel ? " sel" : ""}`}>
              <path
                d={wedgePath(CX, CY, INNER_R, rOut, a0, a1)}
                fill={isSel ? "url(#radialPurpleGlass)" : "url(#radialDarkGlass)"}
                stroke={isSel ? "rgba(220, 198, 255, 0.9)" : "rgba(255, 255, 255, 0.14)"}
                strokeWidth={isSel ? 1.8 : 1}
              />
              {wheelMode === "actions" ? (
                <text
                  x={ix}
                  y={iy + 8}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={isSel ? 26 : 21}
                  fontWeight="600"
                >
                  {kindGlyph(item.kind)}
                </text>
              ) : (
                <image
                  href={iconSrc}
                  x={ix - (isSel ? 18 : 14)}
                  y={iy - (isSel ? 18 : 14)}
                  width={isSel ? 36 : 28}
                  height={isSel ? 36 : 28}
                  preserveAspectRatio="xMidYMid meet"
                />
              )}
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
        <span className="radial-eyebrow">
          {wheelMode === "actions" ? "Acción" : "Perfil"}
        </span>
        <strong className="radial-name">{activeName}</strong>
        <span className="radial-sub">{activeSub}</span>
      </div>
    </div>
  );
}
