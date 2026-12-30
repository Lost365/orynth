/** Miniatura 2.5D ligera en SVG/CSS (cero WebGL) para las tarjetas de Dispositivos. */
export default function DevicePreview25D({ kind, hovered, active, pointer }) {
  const rx = hovered ? 10 - (pointer?.y ?? 0) * 6 : 10;
  const ry = hovered ? (pointer?.x ?? 0) * 9 : -4;
  const scale = hovered ? 1.04 : 1;

  return (
    <div className={`dev25-wrap${active ? " active" : ""}`}>
      <div
        className="dev25-model"
        style={{
          transform: `perspective(600px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) scale(${scale})`,
        }}
      >
        {kind === "mouse" ? (
          <svg viewBox="0 0 120 120" className="dev25-svg">
            <defs>
              <linearGradient id="dmBody" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#353442" />
                <stop offset="100%" stopColor="#14131a" />
              </linearGradient>
            </defs>
            <path
              d="M 38 48 C 38 22, 46 14, 60 14 C 74 14, 82 22, 82 48 L 84 78 C 84 96, 74 106, 60 106 C 46 106, 36 96, 36 78 Z"
              fill="url(#dmBody)"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="1.5"
            />
            <line x1="60" y1="15" x2="60" y2="50" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
            <rect x="56" y="28" width="8" height="16" rx="4" fill="#7a3aea" />
            <circle cx="60" cy="80" r="6" fill="none" stroke="rgba(164,114,255,0.85)" strokeWidth="2" />
          </svg>
        ) : (
          <svg viewBox="0 0 220 100" className="dev25-svg">
            <defs>
              <linearGradient id="dkBody" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#282732" />
                <stop offset="100%" stopColor="#121118" />
              </linearGradient>
            </defs>
            <rect
              x="10"
              y="18"
              width="200"
              height="68"
              rx="9"
              fill="url(#dkBody)"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.5"
            />
            {[0, 1, 2, 3].map((row) =>
              Array.from({ length: row === 3 ? 9 : 13 }).map((_, col) => {
                const isSpace = row === 3 && col === 4;
                const x = isSpace ? 72 : 18 + col * 14.2 + (row === 3 && col > 4 ? 36 : 0);
                const w = isSpace ? 48 : 11;
                const isAccent = (row === 0 && col === 0) || (row === 1 && col === 1);
                return (
                  <rect
                    key={`${row}-${col}`}
                    x={x}
                    y={26 + row * 13}
                    width={w}
                    height="9.5"
                    rx="2"
                    fill={isAccent ? "#7a3aea" : "#2e2c38"}
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="0.6"
                  />
                );
              })
            )}
          </svg>
        )}
      </div>
    </div>
  );
}
