import { useEffect, useRef } from "react";
import * as THREE from "three";
import { nameOf } from "./layout.js";

function label(text) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.font = "26px Segoe UI"; x.textAlign = "center";
  x.fillText(text, 64, 72, 120);
  return new THREE.CanvasTexture(c);
}

export default function Keyboard3D({ layout, sel, mapped, onSelect }) {
  const host = useRef();
  useEffect(() => {
    const el = host.current;
    const bs = layout.boxes.filter((b) => b.id);
    if (!bs.length) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(devicePixelRatio);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const s = 10 / layout.W;
    const minX = Math.min(...bs.map((b) => b.x)), maxX = Math.max(...bs.map((b) => b.x + b.w));
    const minY = Math.min(...bs.map((b) => b.y)), maxY = Math.max(...bs.map((b) => b.y + b.h));
    const keys = bs.map((b) => {
      const geo = new THREE.BoxGeometry(b.w * s * 0.94, 0.25, b.h * s * 0.94);
      const color = b.id === sel ? 0x7a3aea : mapped[b.id] ? 0x4c3489 : 0x24212c;
      const side = new THREE.MeshLambertMaterial({ color });
      const top = new THREE.MeshLambertMaterial({ color });
      const mesh = new THREE.Mesh(geo, [side, side, top, side, side, side]);
      mesh.position.set((b.x + b.w / 2 - (minX + maxX) / 2) * s, 0, (b.y + b.h / 2 - (minY + maxY) / 2) * s);
      const tex = label(nameOf(b.id));
      const size = Math.min(b.w, b.h) * s * 0.9;
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      tag.rotation.x = -Math.PI / 2; tag.position.y = 0.13;
      mesh.add(tag);
      mesh.userData.id = b.id;
      scene.add(mesh);
      return mesh;
    });
    const light = new THREE.DirectionalLight(0xffffff, 1.5);
    light.position.set(2, 8, 4);
    scene.add(light, new THREE.AmbientLight(0xffffff, 1));
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    const halfW = ((maxX - minX) * s) / 2 + 0.5;
    const halfH = ((maxY - minY) * s) / 2 + 0.5;
    const tan = Math.tan((35 * Math.PI) / 360);
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      const aspect = w / h;
      renderer.setPixelRatio(devicePixelRatio);
      renderer.setSize(w, h);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const dist = Math.max(halfW / (tan * aspect), halfH / tan);
      camera.position.set(0, dist * 0.85, dist * 0.55);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    const click = (e) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(keys, false)[0];
      if (hit) onSelect(hit.object.userData.id);
    };
    el.addEventListener("click", click);
    return () => {
      ro.disconnect();
      el.removeEventListener("click", click);
      scene.traverse((o) => { o.geometry?.dispose(); [o.material].flat().forEach((m) => { m?.map?.dispose(); m?.dispose(); }); });
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, [layout, sel, mapped]);
  return <div className="three" ref={host} />;
}
