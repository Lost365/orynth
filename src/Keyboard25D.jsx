import { memo, useEffect, useRef, useState } from "react";
import { CODES, KEYS, nameOf } from "./layout.js";

function isEditableElement(el) {
  if (!el || el === document.body || el === document.documentElement) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

const KeyCap25D = memo(function KeyCap25D({
  id,
  label,
  x,
  y,
  w,
  h,
  isSelected,
  isMapped,
  onSelect,
  registerRef,
}) {
  return (
    <button
      type="button"
      ref={(el) => registerRef(id, el)}
      className={`k25-key${isSelected ? " sel" : ""}${isMapped ? " mapped" : ""}`}
      style={{
        "--kx": x,
        "--ky": y,
        "--kw": w,
        "--kh": h,
      }}
      onClick={() => onSelect(id)}
      title={label}
    >
      <span className="k25-top">{label}</span>
      {isMapped && <span className="k25-bar" aria-hidden="true" />}
    </button>
  );
});

export default function Keyboard25D({ layout, sel, mapped, onSelect }) {
  const boardRef = useRef(null);
  const keyElsRef = useRef(new Map());
  const [tilt, setTilt] = useState({ rx: 8, ry: 0 });

  const registerRef = (id, el) => {
    if (el) {
      keyElsRef.current.set(id, el);
    } else {
      keyElsRef.current.delete(id);
    }
  };

  // Hundir teclas físicas modificando directamente la clase DOM (sin re-renderizar todo el teclado)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!document.hasFocus()) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      const idx = CODES.indexOf(e.code);
      if (idx < 0) return;
      const el = keyElsRef.current.get(KEYS[idx].id);
      if (el) el.classList.add("pressed");
    };
    const onKeyUp = (e) => {
      const idx = CODES.indexOf(e.code);
      if (idx < 0) return;
      const el = keyElsRef.current.get(KEYS[idx].id);
      if (el) el.classList.remove("pressed");
    };
    const onBlur = () => {
      keyElsRef.current.forEach((el) => el.classList.remove("pressed"));
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const onPointerMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    setTilt({ rx: 8 - ny * 4, ry: nx * 5 });
  };

  const onPointerLeave = () => {
    setTilt({ rx: 8, ry: 0 });
  };

  const boxes = (layout?.boxes ?? []).filter((b) => b.id);
  const W = layout?.W || 18.4;
  const H = layout?.H || 6.38;

  return (
    <div
      className="k25-stage"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      aria-label="Teclado interactivo 2.5D"
    >
      <div
        ref={boardRef}
        className="k25-board"
        style={{
          "--cols": W,
          "--rows": H,
          transform: `perspective(1200px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
        }}
      >
        {boxes.map((b, i) => (
          <KeyCap25D
            key={`${b.id}-${i}`}
            id={b.id}
            label={b.label ?? nameOf(b.id)}
            x={b.x}
            y={b.y}
            w={b.w}
            h={b.h}
            isSelected={sel === b.id}
            isMapped={Boolean(mapped?.[b.id])}
            onSelect={onSelect}
            registerRef={registerRef}
          />
        ))}
      </div>
    </div>
  );
}
