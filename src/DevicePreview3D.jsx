import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

let shared = null;

function roundedRectShape(w, h, r) {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function makeRoundedBox(w, h, height, r, bevel = 0.025) {
  const bw = Math.max(0.04, w - bevel * 2);
  const bh = Math.max(0.04, h - bevel * 2);
  const depth = Math.max(0.03, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(roundedRectShape(bw, bh, r), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox.min.y, 0);
  geo.computeVertexNormals();
  return geo;
}

function createStudioScene() {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);

  const hemi = new THREE.HemisphereLight(0xf7f7fa, 0x0b0b0e, 0.95);
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(2.4, 5.2, 3.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0005;
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 4;
  key.shadow.camera.bottom = -4;

  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  rim.position.set(-3, 3.2, -3.5);
  scene.add(hemi, key, rim);

  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.ShadowMaterial({ opacity: 0.42 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = -0.26;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  return { scene, root };
}

function buildMiniKeyboard() {
  const { scene, root } = createStudioScene();

  const caseMat = new THREE.MeshStandardMaterial({
    color: 0x16161b,
    roughness: 0.62,
    metalness: 0.16,
  });
  const keyMat = new THREE.MeshStandardMaterial({
    color: 0x26262e,
    roughness: 0.5,
    metalness: 0.08,
  });
  const lightKeyMat = new THREE.MeshStandardMaterial({
    color: 0xeae8f0,
    roughness: 0.45,
    metalness: 0.05,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x7a3aea,
    roughness: 0.42,
    metalness: 0.1,
  });

  const base = new THREE.Mesh(makeRoundedBox(3.8, 1.52, 0.2, 0.1, 0.03), caseMat);
  base.position.y = -0.2;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  const rows = [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.4],
    [1.3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.1],
    [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1.9],
    [1.2, 1.2, 1.2, 4.4, 1.2, 1.2, 1.2, 1.2],
  ];

  const unit = 0.255;
  const startZ = -0.56;
  rows.forEach((row, rIdx) => {
    const totalW = row.reduce((a, b) => a + b, 0) * unit;
    let cursor = -totalW / 2;
    row.forEach((w, cIdx) => {
      const kw = w * unit - 0.028;
      const kd = unit - 0.032;
      const isEsc = rIdx === 0 && cIdx === 0;
      const isEnter = rIdx === 2 && cIdx === row.length - 1;
      const isSpace = rIdx === 4 && cIdx === 3;
      const mat = isEsc ? accentMat : isEnter || isSpace ? lightKeyMat : keyMat;
      const cap = new THREE.Mesh(makeRoundedBox(kw, kd, 0.13, 0.028, 0.015), mat);
      cap.position.set(cursor + (w * unit) / 2, 0, startZ + rIdx * (unit + 0.015));
      cap.castShadow = true;
      cap.receiveShadow = true;
      root.add(cap);
      cursor += w * unit;
    });
  });

  return { scene, root, accentMat };
}

function buildMiniMouse() {
  const { scene, root } = createStudioScene();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x16161b,
    roughness: 0.56,
    metalness: 0.15,
  });
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xebebef,
    roughness: 0.42,
    metalness: 0.06,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x222229,
    roughness: 0.6,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x7a3aea,
    roughness: 0.38,
    metalness: 0.12,
  });

  const base = new THREE.Mesh(makeRoundedBox(1.24, 2.24, 0.28, 0.54, 0.08), bodyMat);
  base.position.set(0, -0.22, 0.04);
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  const hump = new THREE.Mesh(makeRoundedBox(1.16, 1.38, 0.42, 0.5, 0.14), bodyMat);
  hump.position.set(0, -0.02, 0.44);
  hump.rotation.x = 0.08;
  hump.castShadow = true;
  hump.receiveShadow = true;
  root.add(hump);

  const leftBtn = new THREE.Mesh(makeRoundedBox(0.52, 0.96, 0.16, 0.2, 0.04), shellMat);
  leftBtn.position.set(-0.29, 0.24, -0.52);
  leftBtn.rotation.x = -0.14;
  leftBtn.castShadow = true;
  leftBtn.receiveShadow = true;

  const rightBtn = new THREE.Mesh(makeRoundedBox(0.52, 0.96, 0.16, 0.2, 0.04), shellMat);
  rightBtn.position.set(0.29, 0.24, -0.52);
  rightBtn.rotation.x = -0.14;
  rightBtn.castShadow = true;
  rightBtn.receiveShadow = true;
  root.add(leftBtn, rightBtn);

  const wheelGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 24);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheel = new THREE.Mesh(wheelGeo, darkMat);
  wheel.position.set(0, 0.34, -0.58);
  wheel.castShadow = true;

  const ringGeo = new THREE.TorusGeometry(0.145, 0.018, 12, 24);
  ringGeo.rotateY(Math.PI / 2);
  const ringL = new THREE.Mesh(ringGeo, accentMat);
  ringL.position.set(-0.055, 0.34, -0.58);
  const ringR = new THREE.Mesh(ringGeo, accentMat);
  ringR.position.set(0.055, 0.34, -0.58);
  root.add(wheel, ringL, ringR);

  const side1 = new THREE.Mesh(makeRoundedBox(0.08, 0.34, 0.12, 0.03, 0.015), accentMat);
  side1.position.set(-0.62, 0.08, -0.16);
  const side2 = new THREE.Mesh(makeRoundedBox(0.08, 0.34, 0.12, 0.03, 0.015), darkMat);
  side2.position.set(-0.62, 0.08, 0.22);
  root.add(side1, side2);

  return { scene, root, accentMat };
}

function getSharedRenderer() {
  if (shared === false) return null;
  if (shared) return shared;
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(480, 280, false);
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const camera = new THREE.PerspectiveCamera(30, 480 / 280, 0.1, 40);
    shared = {
      renderer,
      camera,
      keyboard: buildMiniKeyboard(),
      mouse: buildMiniMouse(),
    };
    return shared;
  } catch {
    shared = false;
    return null;
  }
}

export default function DevicePreview3D({
  kind,
  hovered = false,
  active = false,
  pointer = null,
  animationsEnabled = true,
}) {
  const canvasRef = useRef(null);
  const [fallback, setFallback] = useState(false);
  const stateRef = useRef({ curX: 0, curY: 0, tarX: 0, tarY: 0 });
  const propsRef = useRef({ kind, hovered, active, animationsEnabled });
  propsRef.current = { kind, hovered, active, animationsEnabled };
  const scheduleRef = useRef(() => {});

  useEffect(() => {
    const st = stateRef.current;
    if (hovered) {
      if (pointer) {
        st.tarY = pointer.x * 0.42;
        st.tarX = pointer.y * 0.24;
      } else {
        st.tarY = 0.28;
        st.tarX = 0.08;
      }
    } else {
      st.tarX = 0;
      st.tarY = 0;
    }
    scheduleRef.current();
  }, [kind, hovered, active, pointer, animationsEnabled]);

  useEffect(() => {
    const ctx = getSharedRenderer();
    const outCanvas = canvasRef.current;
    if (!ctx || !outCanvas) {
      setFallback(true);
      return;
    }

    let rafId = 0;
    let disposed = false;

    const drawOnce = () => {
      if (disposed || document.visibilityState === "hidden") return;
      const { kind: k, hovered: hov, active: act } = propsRef.current;
      const model = k === "mouse" ? ctx.mouse : ctx.keyboard;
      const { renderer, camera } = ctx;

      if (k === "mouse") {
        camera.position.set(1.65, 2.15, 2.55);
        camera.lookAt(0, 0.06, 0);
      } else {
        camera.position.set(0.3, 2.65, 2.95);
        camera.lookAt(0, -0.02, 0.05);
      }

      model.root.rotation.x = stateRef.current.curX;
      model.root.rotation.y =
        (k === "mouse" ? -0.32 : 0.16) + stateRef.current.curY;
      model.accentMat.color.setHex(hov || act ? 0x7a3aea : 0x3b3a44);

      renderer.render(model.scene, camera);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, Math.round((outCanvas.clientWidth || 260) * dpr));
      const h = Math.max(140, Math.round((outCanvas.clientHeight || 152) * dpr));
      if (outCanvas.width !== w || outCanvas.height !== h) {
        outCanvas.width = w;
        outCanvas.height = h;
      }
      const c2d = outCanvas.getContext("2d");
      if (c2d) {
        c2d.clearRect(0, 0, w, h);
        c2d.drawImage(renderer.domElement, 0, 0, w, h);
      }
    };

    const tick = () => {
      rafId = 0;
      if (disposed || document.visibilityState === "hidden") return;
      const st = stateRef.current;
      const anim = propsRef.current.animationsEnabled;
      const lerp = anim ? 0.16 : 1;

      const dx = st.tarX - st.curX;
      const dy = st.tarY - st.curY;
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        st.curX += dx * lerp;
        st.curY += dy * lerp;
        drawOnce();
        rafId = requestAnimationFrame(tick);
      } else {
        st.curX = st.tarX;
        st.curY = st.tarY;
        drawOnce();
      }
    };

    const schedule = () => {
      if (disposed || document.visibilityState === "hidden") return;
      if (!rafId) rafId = requestAnimationFrame(tick);
    };
    scheduleRef.current = schedule;

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        drawOnce();
      }
    };

    drawOnce();
    const ro = new ResizeObserver(drawOnce);
    ro.observe(outCanvas);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      scheduleRef.current = () => {};
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [kind]);

  if (fallback) {
    return (
      <div className="device-preview-fallback" aria-hidden="true">
        {kind === "mouse" ? "MOUSE 3D" : "TECLADO 3D"}
      </div>
    );
  }

  return <canvas ref={canvasRef} className="device-preview-canvas" aria-hidden="true" />;
}
