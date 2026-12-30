import { useEffect, useRef } from "react";
import * as THREE from "three";
import { CODES, KEYS, nameOf } from "./layout.js";

const ACCENT = 0x7a3aea;
const KEY_TOP_BASE = 0x201f27;
const KEY_TOP_HOVER = 0x2c2a36;
const KEY_TOP_MAPPED = 0x262135;
const KEY_TOP_SEL = 0x2b2242;
const KEY_SIDE_BASE = 0x15141a;
const KEY_SIDE_SEL = 0x23193b;

function roundedShape(w, h, r) {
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

function roundedFrameShape(outerW, outerH, outerR, thickness) {
  const s = roundedShape(outerW, outerH, outerR);
  const innerW = Math.max(0.05, outerW - thickness * 2);
  const innerH = Math.max(0.05, outerH - thickness * 2);
  const innerR = Math.max(0.01, outerR - thickness * 0.65);
  const hw = innerW / 2;
  const hh = innerH / 2;
  const cr = Math.min(innerR, hw * 0.45, hh * 0.45);
  const hole = new THREE.Path();
  hole.moveTo(-hw + cr, -hh);
  hole.lineTo(-hw, -hh + cr);
  hole.lineTo(-hw, hh - cr);
  hole.lineTo(-hw + cr, hh);
  hole.lineTo(hw - cr, hh);
  hole.lineTo(hw, hh - cr);
  hole.lineTo(hw, -hh + cr);
  hole.lineTo(hw - cr, -hh);
  hole.closePath();
  s.holes.push(hole);
  return s;
}

function makeRoundedBlock(w, h, height, r, bevel = 0.03) {
  const bw = Math.max(0.04, w - bevel * 2);
  const bh = Math.max(0.04, h - bevel * 2);
  const depth = Math.max(0.04, height - bevel * 2);
  const shape = roundedShape(bw, bh, r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(0, -bb.min.y, 0);
  geo.computeVertexNormals();
  return geo;
}

function drawLabelCanvas(canvas, text, w, h, isSelected, isMapped) {
  const aspect = Math.max(0.6, Math.min(6.5, w / h));
  const ch = 160;
  const cw = Math.round(ch * aspect);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, cw, ch);

  const family = '"Figtree", "Segoe UI", sans-serif';
  let fontSize = text.length <= 1 ? 66 : text.length <= 3 ? 52 : text.length <= 6 ? 38 : 31;
  const maxWidth = cw - 36;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${fontSize}px ${family}`;
  while (fontSize > 20 && ctx.measureText(text).width > maxWidth) {
    fontSize -= 2;
    ctx.font = `600 ${fontSize}px ${family}`;
  }

  ctx.fillStyle = isSelected ? "#ffffff" : isMapped ? "#f2eeff" : "#dedbe6";
  ctx.fillText(text, cw / 2, ch / 2 - (isMapped ? 6 : 0), maxWidth);
}

function isEditableElement(el) {
  if (!el || el === document.body || el === document.documentElement) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export default function Keyboard3D({
  layout,
  sel,
  mapped,
  onSelect,
  onFallback,
  profileKey,
  animationsEnabled = true,
}) {
  const hostRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;

  const stateRef = useRef({ sel, mapped, animationsEnabled });
  stateRef.current = { sel, mapped, animationsEnabled };
  const applyVisualsRef = useRef(() => {});
  const triggerAssembleRef = useRef(() => {});

  // Actualiza estados visuales sin reconstruir la escena
  useEffect(() => {
    applyVisualsRef.current();
  }, [sel, mapped, animationsEnabled]);

  // Al cambiar de perfil, arma el teclado tecla por tecla con animación escalonada
  useEffect(() => {
    triggerAssembleRef.current();
  }, [profileKey]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !layout?.boxes?.length) return;
    const bs = layout.boxes.filter((b) => b.id);
    if (!bs.length) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      onFallbackRef.current?.();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    const s = 12 / layout.W;
    const minX = Math.min(...bs.map((b) => b.x));
    const maxX = Math.max(...bs.map((b) => b.x + b.w));
    const minY = Math.min(...bs.map((b) => b.y));
    const maxY = Math.max(...bs.map((b) => b.y + b.h));
    const spanX = (maxX - minX) * s;
    const spanZ = (maxY - minY) * s;
    const cx = (minX + maxX) / 2;
    const cz = (minY + maxY) / 2;

    const padX = Math.max(0.28, spanX * 0.032);
    const padZ = Math.max(0.28, spanZ * 0.065);
    const caseH = 0.34;
    const caseGeo = makeRoundedBlock(spanX + padX * 2, spanZ + padZ * 2, caseH, 0.2, 0.045);
    const caseMat = new THREE.MeshStandardMaterial({
      color: 0x131317,
      roughness: 0.72,
      metalness: 0.14,
    });
    const caseMesh = new THREE.Mesh(caseGeo, caseMat);
    caseMesh.position.y = -caseH;
    caseMesh.castShadow = true;
    caseMesh.receiveShadow = true;
    boardGroup.add(caseMesh);

    const plateGeo = makeRoundedBlock(spanX + padX * 0.55, spanZ + padZ * 0.55, 0.04, 0.08, 0.008);
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x0b0b0e,
      roughness: 0.88,
      metalness: 0.08,
    });
    const plateMesh = new THREE.Mesh(plateGeo, plateMat);
    plateMesh.position.y = -0.02;
    plateMesh.receiveShadow = true;
    boardGroup.add(plateMesh);

    const rimGeo = new THREE.ExtrudeGeometry(
      roundedFrameShape(spanX + padX * 2.02, spanZ + padZ * 2.02, 0.21, 0.025),
      { depth: 0.03, bevelEnabled: false, curveSegments: 8 }
    );
    rimGeo.rotateX(-Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x26262f,
      roughness: 0.55,
      metalness: 0.35,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = -0.015;
    boardGroup.add(rimMesh);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(spanX * 2.4, spanZ * 2.8),
      new THREE.ShadowMaterial({ opacity: 0.45 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -caseH - 0.08;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const hemi = new THREE.HemisphereLight(0xf3f1fa, 0x0a0a0d, 0.9);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(spanX * 0.32, Math.max(8, spanX * 0.9), spanZ * 0.62);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.radius = 4;
    keyLight.shadow.bias = -0.0005;
    const sc = Math.max(spanX, spanZ) * 0.78;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;

    const rimLight = new THREE.DirectionalLight(0xc9beee, 0.62);
    rimLight.position.set(-spanX * 0.6, 5.5, -spanZ * 0.75);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.42);
    fillLight.position.set(-spanX * 0.35, 4, spanZ * 0.85);
    scene.add(hemi, keyLight, rimLight, fillLight);

    const selBorderMat = new THREE.MeshStandardMaterial({
      color: ACCENT,
      emissive: ACCENT,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.1,
    });
    const dotMat = new THREE.MeshStandardMaterial({
      color: ACCENT,
      emissive: ACCENT,
      emissiveIntensity: 0.25,
      roughness: 0.45,
      metalness: 0.1,
    });

    const keyHeight = 0.34;
    const bevel = 0.032;
    const pickables = [];
    const entries = bs.map((b, idx) => {
      const gap = Math.min(b.w, b.h) * s * 0.1;
      const kw = Math.max(0.22, b.w * s - gap);
      const kh = Math.max(0.22, b.h * s - gap);
      const radius = Math.min(0.065, Math.min(kw, kh) * 0.14);

      const group = new THREE.Group();
      const nx = (b.x - minX) / Math.max(0.01, maxX - minX);
      const ny = (b.y - minY) / Math.max(0.01, maxY - minY);
      group.position.set((b.x + b.w / 2 - cx) * s, 0, (b.y + b.h / 2 - cz) * s);

      const bodyGeo = makeRoundedBlock(kw, kh, keyHeight, radius, bevel);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: KEY_SIDE_BASE,
        roughness: 0.62,
        metalness: 0.08,
      });
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      bodyMesh.userData.id = b.id;
      group.add(bodyMesh);
      pickables.push(bodyMesh);

      const topW = Math.max(0.14, kw - bevel * 2.15);
      const topH = Math.max(0.14, kh - bevel * 2.15);
      const topGeo = makeRoundedBlock(topW, topH, 0.03, Math.max(0.02, radius * 0.72), 0.008);
      const topMat = new THREE.MeshStandardMaterial({
        color: KEY_TOP_BASE,
        roughness: 0.54,
        metalness: 0.06,
      });
      const topMesh = new THREE.Mesh(topGeo, topMat);
      topMesh.position.y = keyHeight - 0.012;
      topMesh.receiveShadow = true;
      topMesh.userData.id = b.id;
      group.add(topMesh);
      pickables.push(topMesh);

      const canvas = document.createElement("canvas");
      const text = b.label ?? nameOf(b.id);
      drawLabelCanvas(canvas, text, topW, topH, false, false);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const tagMat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      });
      const tagMesh = new THREE.Mesh(new THREE.PlaneGeometry(topW * 0.92, topH * 0.92), tagMat);
      tagMesh.rotation.x = -Math.PI / 2;
      tagMesh.position.y = keyHeight + 0.021;
      group.add(tagMesh);

      const borderGeo = new THREE.ExtrudeGeometry(
        roundedFrameShape(kw + 0.048, kh + 0.048, radius + 0.022, 0.032),
        { depth: 0.048, bevelEnabled: false, curveSegments: 6 }
      );
      borderGeo.rotateX(-Math.PI / 2);
      const borderMesh = new THREE.Mesh(borderGeo, selBorderMat);
      borderMesh.position.y = keyHeight - 0.044;
      borderMesh.visible = false;
      group.add(borderMesh);

      const barW = Math.min(topW * 0.52, 0.34);
      const barH = 0.032;
      const barGeo = makeRoundedBlock(barW, barH, 0.016, 0.012, 0.003);
      const barMesh = new THREE.Mesh(barGeo, dotMat);
      barMesh.position.set(0, keyHeight + 0.014, topH * 0.36);
      barMesh.visible = false;
      group.add(barMesh);

      boardGroup.add(group);

      return {
        id: b.id,
        text,
        topW,
        topH,
        canvas,
        texture,
        group,
        bodyMat,
        topMat,
        borderMesh,
        barMesh,
        currentY: 0,
        targetY: 0,
        isSel: false,
        isMapped: false,
        assembleDelay: (nx * 0.65 + ny * 0.35) * 280 + (idx % 3) * 14,
      };
    });

    const entryById = new Map();
    for (const e of entries) {
      if (!entryById.has(e.id)) entryById.set(e.id, []);
      entryById.get(e.id).push(e);
    }

    const fov = 32;
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
    const halfW = (spanX + padX * 2) / 2 + 0.75;
    const halfH = (spanZ + padZ * 2) / 2 + 0.75;
    const tan = Math.tan((fov * Math.PI) / 360);

    let hoverId = null;
    let pointerDownId = null;
    let pointerDownPos = { x: 0, y: 0 };
    const pressedPhysical = new Set();
    let targetRotX = 0;
    let targetRotY = 0;
    let currentRotX = 0;
    let currentRotY = 0;
    let assembleStart = -1;
    let rafId = 0;
    let disposed = false;

    const renderFrame = () => {
      if (document.visibilityState === "hidden") return;
      renderer.render(scene, camera);
    };

    const updateKeyTargets = () => {
      const { sel: currentSel, mapped: currentMapped } = stateRef.current;
      for (const e of entries) {
        const isSel = e.id === currentSel;
        const isMapped = Boolean(currentMapped?.[e.id]);
        const isPressed = e.id === pointerDownId || pressedPhysical.has(e.id);
        const isHovered = e.id === hoverId;

        e.targetY = isPressed ? -0.14 : isHovered ? 0.095 : 0;

        e.bodyMat.color.setHex(isSel ? KEY_SIDE_SEL : KEY_SIDE_BASE);
        e.topMat.color.setHex(
          isSel ? KEY_TOP_SEL : isHovered ? KEY_TOP_HOVER : isMapped ? KEY_TOP_MAPPED : KEY_TOP_BASE
        );
        e.borderMesh.visible = isSel;
        e.barMesh.visible = isMapped;

        if (e.isSel !== isSel || e.isMapped !== isMapped) {
          e.isSel = isSel;
          e.isMapped = isMapped;
          drawLabelCanvas(e.canvas, e.text, e.topW, e.topH, isSel, isMapped);
          e.texture.needsUpdate = true;
        }
      }
    };

    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    const tick = (now) => {
      rafId = 0;
      if (disposed || document.visibilityState === "hidden") return;

      const anim = stateRef.current.animationsEnabled;
      let moving = false;
      const rotLerp = anim ? 0.14 : 1;
      const keyLerp = anim ? 0.28 : 1;

      const dRx = targetRotX - currentRotX;
      const dRy = targetRotY - currentRotY;
      if (Math.abs(dRx) > 0.0004 || Math.abs(dRy) > 0.0004) {
        currentRotX += dRx * rotLerp;
        currentRotY += dRy * rotLerp;
        moving = true;
      } else {
        currentRotX = targetRotX;
        currentRotY = targetRotY;
      }
      boardGroup.rotation.x = currentRotX;
      boardGroup.rotation.z = -currentRotY * 0.18;
      boardGroup.rotation.y = currentRotY;

      let stillAssembling = false;
      if (assembleStart >= 0 && anim) {
        const elapsed = now - assembleStart;
        for (const e of entries) {
          const localT = (elapsed - e.assembleDelay) / 260;
          if (localT < 0) {
            e.group.position.y = e.targetY + 0.72;
            e.group.scale.setScalar(0.86);
            stillAssembling = true;
          } else if (localT < 1) {
            const p = easeOutCubic(localT);
            e.group.position.y = e.targetY + (1 - p) * 0.72;
            e.group.scale.setScalar(0.86 + p * 0.14);
            stillAssembling = true;
          } else {
            e.group.position.y = e.targetY;
            e.group.scale.setScalar(1);
          }
          e.currentY = e.group.position.y;
        }
        if (stillAssembling) {
          moving = true;
        } else {
          assembleStart = -1;
        }
      } else {
        assembleStart = -1;
        for (const e of entries) {
          const dy = e.targetY - e.currentY;
          if (Math.abs(dy) > 0.0006) {
            e.currentY += dy * keyLerp;
            moving = true;
          } else {
            e.currentY = e.targetY;
          }
          e.group.position.y = e.currentY;
          e.group.scale.setScalar(1);
        }
      }

      renderFrame();
      if (moving) rafId = requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!disposed && !rafId && document.visibilityState !== "hidden") {
        rafId = requestAnimationFrame(tick);
      }
    };

    applyVisualsRef.current = () => {
      updateKeyTargets();
      schedule();
    };

    triggerAssembleRef.current = () => {
      if (!stateRef.current.animationsEnabled) {
        assembleStart = -1;
        updateKeyTargets();
        schedule();
        return;
      }
      assembleStart = performance.now();
      schedule();
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        schedule();
      }
    };

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const aspect = w / h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();

      const distW = halfW / (tan * aspect);
      const distH = (halfH * 0.86) / tan;
      const dist = Math.max(distW, distH) * 1.12;
      camera.position.set(0, dist * 0.72, dist * 0.7);
      camera.lookAt(0, -0.05, 0.12);
      renderFrame();
    };

    updateKeyTargets();
    resize();
    if (stateRef.current.animationsEnabled) {
      assembleStart = performance.now();
      schedule();
    }

    document.fonts?.ready?.then(() => {
      if (disposed) return;
      for (const e of entries) {
        drawLabelCanvas(e.canvas, e.text, e.topW, e.topH, e.isSel, e.isMapped);
        e.texture.needsUpdate = true;
      }
      renderFrame();
    });

    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const pickKeyAt = (clientX, clientY) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      pointerNdc.set(
        ((clientX - r.left) / r.width) * 2 - 1,
        -((clientY - r.top) / r.height) * 2 + 1
      );
      raycaster.setFromCamera(pointerNdc, camera);
      const hit = raycaster.intersectObjects(pickables, false)[0];
      return hit ? hit.object.userData.id : null;
    };

    const onPointerMove = (e) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
      const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      targetRotY = THREE.MathUtils.clamp(nx, -1, 1) * 0.085;
      targetRotX = THREE.MathUtils.clamp(ny, -1, 1) * 0.065;

      const hitId = pickKeyAt(e.clientX, e.clientY);
      if (hitId !== hoverId) {
        hoverId = hitId;
        el.style.cursor = hitId !== null ? "pointer" : "default";
        updateKeyTargets();
      }
      schedule();
    };

    const onPointerLeave = () => {
      targetRotX = 0;
      targetRotY = 0;
      hoverId = null;
      pointerDownId = null;
      el.style.cursor = "default";
      updateKeyTargets();
      schedule();
    };

    const onPointerDown = (e) => {
      if (e.button !== 0) return;
      const hitId = pickKeyAt(e.clientX, e.clientY);
      pointerDownId = hitId;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      if (hitId !== null) {
        updateKeyTargets();
        schedule();
      }
    };

    const onPointerUp = (e) => {
      const downId = pointerDownId;
      pointerDownId = null;
      if (downId !== null) {
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        const upId = pickKeyAt(e.clientX, e.clientY);
        if (moved < 10 && upId === downId) {
          onSelectRef.current?.(downId);
        }
        updateKeyTargets();
        schedule();
      }
    };

    const onKeyDown = (e) => {
      if (!document.hasFocus()) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      const idx = CODES.indexOf(e.code);
      if (idx < 0) return;
      const id = KEYS[idx].id;
      if (!entryById.has(id) || pressedPhysical.has(id)) return;
      pressedPhysical.add(id);
      updateKeyTargets();
      schedule();
    };

    const onKeyUp = (e) => {
      const idx = CODES.indexOf(e.code);
      if (idx < 0) return;
      const id = KEYS[idx].id;
      if (!pressedPhysical.delete(id)) return;
      updateKeyTargets();
      schedule();
    };

    const onBlur = () => {
      let changed = false;
      if (pressedPhysical.size) {
        pressedPhysical.clear();
        changed = true;
      }
      if (pointerDownId !== null) {
        pointerDownId = null;
        changed = true;
      }
      if (changed) {
        updateKeyTargets();
        schedule();
      }
    };

    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerleave", onPointerLeave);
    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerleave", onPointerLeave);
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      applyVisualsRef.current = () => {};
      triggerAssembleRef.current = () => {};

      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          m?.map?.dispose?.();
          m?.dispose?.();
        });
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [layout]);

  return <div className="three" ref={hostRef} aria-label="Teclado interactivo 3D" />;
}
