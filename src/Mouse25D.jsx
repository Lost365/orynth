import { useState } from "react";
import { describeAction, mouseButtonLabel } from "./actions.js";

const CALLOUTS = [
  { id: "left", side: "left", y: 74, ax: 168, ay: 112 },
  { id: "x2", side: "left", y: 170, ax: 132, ay: 170 },
  { id: "x1", side: "left", y: 248, ax: 132, ay: 222 },
  { id: "wheel_up", side: "right", y: 58, ax: 210, ay: 86 },
  { id: "middle", side: "right", y: 128, ax: 210, ay: 114 },
  { id: "right", side: "right", y: 198, ax: 252, ay: 112 },
  { id: "wheel_down", side: "right", y: 268, ax: 210, ay: 142 },
];

export default function Mouse25D({ sel, mapped, onSelect }) {
  const [tilt, setTilt] = useState({ rx: 6, ry: 0 });

  const onPointerMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    setTilt({ rx: 6 - ny * 4, ry: nx * 6 });
  };

  const onPointerLeave = () => setTilt({ rx: 6, ry: 0 });

  const cls = (id) =>
    `m25-part${sel === id ? " sel" : ""}${mapped?.[id] ? " mapped" : ""}`;

  return (
    <div
      className="m25-stage"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      aria-label="Mouse interactivo 2.5D"
    >
      <div
        className="m25-wrap"
        style={{
          transform: `perspective(1000px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
        }}
      >
        <svg viewBox="0 0 420 340" className="m25-svg">
          <defs>
            <linearGradient id="m25Body" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2c2b35" />
              <stop offset="55%" stopColor="#1b1a22" />
              <stop offset="100%" stopColor="#111016" />
            </linearGradient>
            <linearGradient id="m25Sel" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#9c66ff" />
              <stop offset="100%" stopColor="#6528cf" />
            </linearGradient>
            <filter id="m25Shadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#000" floodOpacity="0.65" />
            </filter>
          </defs>

          {/* Líneas guía */}
          {CALLOUTS.map((c) => {
            const xEnd = c.side === "left" ? 104 : 316;
            const active = sel === c.id;
            return (
              <g key={`line-${c.id}`}>
                <polyline
                  points={`${c.ax},${c.ay} ${c.side === "left" ? 120 : 300},${c.y} ${xEnd},${c.y}`}
                  fill="none"
                  stroke={active ? "#9c66ff" : "rgba(255,255,255,0.2)"}
                  strokeWidth={active ? 1.8 : 1}
                />
                <circle
                  cx={c.ax}
                  cy={c.ay}
                  r={active ? 3.5 : 2.5}
                  fill={active ? "#b794ff" : "rgba(255,255,255,0.65)"}
                />
              </g>
            );
          })}

          {/* Chasis principal */}
          <g filter="url(#m25Shadow)">
            <path
              d="M 142 150 C 142 62, 168 38, 210 38 C 252 38, 278 62, 278 150 L 284 226 C 284 282, 254 308, 210 308 C 166 308, 136 282, 136 226 Z"
              fill="url(#m25Body)"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="1.5"
            />

            {/* Botón izquierdo (protegido) */}
            <path
              className={cls("left")}
              d="M 145 148 C 145 68, 168 44, 206 42 L 206 146 L 145 148 Z"
              fill={sel === "left" ? "url(#m25Sel)" : "#24232d"}
              stroke="rgba(255,255,255,0.16)"
              onClick={() => onSelect("left")}
            />

            {/* Botón derecho */}
            <path
              className={cls("right")}
              d="M 275 148 C 275 68, 252 44, 214 42 L 214 146 L 275 148 Z"
              fill={sel === "right" ? "url(#m25Sel)" : mapped?.right ? "#32274a" : "#24232d"}
              stroke="rgba(255,255,255,0.16)"
              onClick={() => onSelect("right")}
            />

            {/* Rueda arriba */}
            <rect
              className={cls("wheel_up")}
              x="202"
              y="72"
              width="16"
              height="24"
              rx="4"
              fill={sel === "wheel_up" ? "#9c66ff" : "#3a3846"}
              onClick={() => onSelect("wheel_up")}
            />

            {/* Clic central */}
            <rect
              className={cls("middle")}
              x="201"
              y="98"
              width="18"
              height="32"
              rx="5"
              fill={sel === "middle" ? "url(#m25Sel)" : mapped?.middle ? "#4b2e83" : "#444252"}
              stroke="rgba(255,255,255,0.28)"
              onClick={() => onSelect("middle")}
            />

            {/* Rueda abajo */}
            <rect
              className={cls("wheel_down")}
              x="202"
              y="132"
              width="16"
              height="24"
              rx="4"
              fill={sel === "wheel_down" ? "#9c66ff" : "#3a3846"}
              onClick={() => onSelect("wheel_down")}
            />

            {/* Laterales X2 y X1 */}
            <rect
              className={cls("x2")}
              x="128"
              y="150"
              width="9"
              height="38"
              rx="3"
              fill={sel === "x2" ? "#9c66ff" : mapped?.x2 ? "#59359c" : "#34323f"}
              stroke="rgba(255,255,255,0.2)"
              onClick={() => onSelect("x2")}
            />
            <rect
              className={cls("x1")}
              x="128"
              y="200"
              width="9"
              height="42"
              rx="3"
              fill={sel === "x1" ? "#9c66ff" : mapped?.x1 ? "#59359c" : "#34323f"}
              stroke="rgba(255,255,255,0.2)"
              onClick={() => onSelect("x1")}
            />

            {/* Detalle de marca */}
            <circle cx="210" cy="240" r="10" fill="none" stroke="rgba(122,58,234,0.85)" strokeWidth="2.5" />
          </g>
        </svg>

        {/* Etiquetas laterales clicables */}
        <div className="m25-labels left">
          {CALLOUTS.filter((c) => c.side === "left").map((c) => (
            <button
              key={c.id}
              type="button"
              className={`m25-label${sel === c.id ? " sel" : ""}${mapped?.[c.id] ? " mapped" : ""}`}
              style={{ top: `${(c.y / 340) * 100}%` }}
              onClick={() => onSelect(c.id)}
            >
              <strong>{mouseButtonLabel(c.id)}</strong>
              <span>{mapped?.[c.id] ? describeAction(mapped[c.id]) : c.id === "left" ? "Protegido" : "Predeterminado"}</span>
            </button>
          ))}
        </div>

        <div className="m25-labels right">
          {CALLOUTS.filter((c) => c.side === "right").map((c) => (
            <button
              key={c.id}
              type="button"
              className={`m25-label${sel === c.id ? " sel" : ""}${mapped?.[c.id] ? " mapped" : ""}`}
              style={{ top: `${(c.y / 340) * 100}%` }}
              onClick={() => onSelect(c.id)}
            >
              <strong>{mouseButtonLabel(c.id)}</strong>
              <span>{mapped?.[c.id] ? describeAction(mapped[c.id]) : "Predeterminado"}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
