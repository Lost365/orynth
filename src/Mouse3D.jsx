import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { describeAction, mouseButtonLabel } from "./actions.js";

const ACCENT = 0x7a3aea;

const CALLOUT_DEFS = [
  { id: "left", side: "left", label: "Clic izquierdo", locked: true },
  { id: "x2", side: "left", label: "Lateral adelante" },
  { id: "x1", side: "left", label: "Lateral atrás" },
  { id: "wheel_up", side: "right", label: "Rueda arriba" },
  { id: "middle", side: "right", label: "Clic central" },
  { id: "right", side: "right", label: "Clic derecho" },
  { id: "wheel_down", side: "right", label: "Rueda abajo" },
];

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Ancho medio del mouse según coordenada longitudinal z ∈ [-1.62, +1.62]. */
function halfWidthAt(z) {
  // Nariz z=-1.62, flare delantero z=-0.85, cintura z=0.12, palma z=0.88, cola z=1.62
  const t = (z + 1.62) / 3.24;
  const endCap = Math.sqrt(Math.max(0.0001, 1 - Math.pow(2 * t - 1, 4)));
  const frontFlare = 0.08 * Math.exp(-Math.pow((z + 0.78) / 0.42, 2));
  const waistPinch = -0.095 * Math.exp(-Math.pow((z - 0.08) / 0.44, 2));
  const rearPalm = 0.145 * Math.exp(-Math.pow((z - 0.85) / 0.52, 2));
  return Math.max(0.04, (0.82 + frontFlare + waistPinch + rearPalm) * endCap);
}

/** Altura del lomo central según z ∈ [-1.62, +1.62]. */
function crownHeightAt(z) {
  const t = (z + 1.62) / 3.24;
  const env = Math.sin(Math.pow(Math.max(0, Math.min(1, t)), 0.86) * Math.PI);
  const hump = 0.96 * Math.exp(-Math.pow((z - 0.28) / 1.15, 2));
  const noseLow = 0.22 * smoothstep(-1.62, -0.5, z);
  return Math.max(0.06, env * (0.34 + hump * 0.68) + noseLow * 0.06);
}

/**
 * Construye una superficie lofted paramétrica cerrada/sólida con normales suaves.
 * fn(u, v) devuelve [x, y, z] para u ∈ [0,1], v ∈ [0,1].
 */
function buildParametricMeshGeometry(uSegs, vSegs, fn, flipWinding = false) {
  const positions = [];
  const indices = [];
  const cols = uSegs + 1;
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const [x, y, z] = fn(u, v);
      positions.push(x, y, z);
    }
  }
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      if (flipWinding) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRoundedExtrude(w, d, h, r, bevel = 0.02) {
  const hw = Math.max(0.02, w / 2 - bevel);
  const hd = Math.max(0.02, d / 2 - bevel);
  const cr = Math.min(r, hw * 0.5, hd * 0.5);
  const s = new THREE.Shape();
  s.moveTo(-hw + cr, -hd);
  s.lineTo(hw - cr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + cr);
  s.lineTo(hw, hd - cr);
  s.quadraticCurveTo(hw, hd, hw - cr, hd);
  s.lineTo(-hw + cr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - cr);
  s.lineTo(-hw, -hd + cr);
  s.quadraticCurveTo(-hw, -hd, -hw + cr, -hd);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.01, h - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox.min.y, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Construye una carcasa inferior esculpida cerrada (cintura + bisel inferior). */
function buildLowerChassisGeo() {
  return buildParametricMeshGeometry(48, 40, (u, v) => {
    const z = -1.6 + v * 3.2;
    const hw = halfWidthAt(z);
    const theta = u * Math.PI * 2;
    const cx = Math.cos(theta);
    const sy = Math.sin(theta);

    const undercut = sy < 0 ? 0.87 + 0.13 * (1 + sy) : 1.0;
    const thumbScoop =
      cx < -0.35 && sy > -0.35 && sy < 0.7
        ? -0.055 * Math.exp(-Math.pow((z + 0.05) / 0.6, 2)) * (-cx - 0.35)
        : 0;

    const x = cx * hw * undercut - thumbScoop;
    const beltY = 0.25 + 0.14 * Math.exp(-Math.pow((z - 0.3) / 1.1, 2));
    const y =
      sy >= 0
        ? 0.08 + Math.pow(sy, 0.68) * (beltY - 0.08)
        : Math.max(0.028, 0.08 + sy * 0.052);
    return [x, y, z];
  }, true);
}

/** Construye la concha trasera de la palma (z ∈ [-0.26, +1.58]). */
function buildPalmShellGeo() {
  return buildParametricMeshGeometry(44, 34, (u, v) => {
    const z = -0.26 + v * 1.84;
    const hw = halfWidthAt(z) * 0.965;
    const ang = (u - 0.5) * Math.PI; // -π/2 .. +π/2
    const x = Math.sin(ang) * hw;
    const normX = Math.abs(Math.sin(ang));
    const beltY = 0.25 + 0.14 * Math.exp(-Math.pow((z - 0.3) / 1.1, 2));
    const crown = crownHeightAt(z);
    const frontBevel = smoothstep(-0.26, -0.1, z);
    const dome = Math.pow(Math.cos(ang), 0.72);
    const y = beltY * (0.94 + 0.06 * frontBevel) + dome * Math.max(0, crown - beltY) * (1 - 0.06 * normX);
    return [x, y, z];
  }, false);
}

/**
 * Construye una pala independiente para Clic Izquierdo (side = -1) o Clic Derecho (side = +1).
 * El origen local queda en la bisagra trasera (z = -0.25) para que pivote como un interruptor real.
 */
function buildClickPaddleGeo(side) {
  const hingeZ = -0.25;
  return buildParametricMeshGeometry(26, 28, (u, v) => {
    const z = hingeZ - v * 1.32; // -0.25 .. -1.57
    const hw = halfWidthAt(z) * 0.96;
    const innerGap = 0.052;
    const wheelClearance = z > -1.04 && z < -0.34 ? 0.155 : innerGap;
    const innerX = Math.min(hw - 0.04, innerGap + (wheelClearance - innerGap) * smoothstep(-1.08, -0.92, z) * (1 - smoothstep(-0.4, -0.26, z)));
    const span = Math.max(0.05, hw - innerX);
    const frac = u; // 0 = borde interior, 1 = borde exterior
    const absX = innerX + frac * span;
    const x = side * absX;

    const beltY = 0.25 + 0.14 * Math.exp(-Math.pow((z - 0.3) / 1.1, 2));
    const crown = crownHeightAt(z);
    const radialDrop = Math.pow(absX / Math.max(0.1, hw), 1.55);
    const fingerGroove = -0.026 * Math.exp(-Math.pow((frac - 0.45) / 0.22, 2)) * smoothstep(-0.35, -1.1, z);
    const noseRoll = 0.035 * Math.pow(smoothstep(-1.42, -1.57, z), 1.6);
    const thicknessDrop = frac > 0.94 ? (frac - 0.94) * 0.65 : frac < 0.06 ? (0.06 - frac) * 0.4 : 0;

    const y =
      beltY +
      Math.max(0, crown - beltY) * (1 - 0.88 * radialDrop) +
      fingerGroove -
      noseRoll -
      thicknessDrop;

    return [x, y - 0.46, z - hingeZ];
  }, side === 1);
}

export default function Mouse3D({
  sel,
  mapped,
  onSelect,
  animationsEnabled = true,
}) {
  const hostRef = useRef(null);
  const svgRef = useRef(null);
  const lineRefs = useRef({});
  const dotRefs = useRef({});
  const calloutRefs = useRef({});

  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const stateRef = useRef({ sel, mapped, animationsEnabled });
  stateRef.current = { sel, mapped, animationsEnabled };

  const [hoveredId, setHoveredId] = useState(null);
  const hoveredRef = useRef(null);
  hoveredRef.current = hoveredId;

  const applyVisualsRef = useRef(() => {});
  const resetViewRef = useRef(() => {});
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    applyVisualsRef.current();
  }, [sel, mapped, hoveredId, animationsEnabled]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setFallback(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Iluminación de estudio real con PMREMGenerator + RoomEnvironment
    let envRT = null;
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      envRT = pmrem.fromScene(room, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.72;
      room.dispose();
      pmrem.dispose();
    } catch {
      // fallback sin env map
    }

    const hemi = new THREE.HemisphereLight(0xf6f6fa, 0x0c0c10, 0.7);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(3.2, 6.2, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.radius = 4;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.camera.left = -3.2;
    keyLight.shadow.camera.right = 3.2;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;

    const rimLight = new THREE.DirectionalLight(0xeef0ff, 1.05);
    rimLight.position.set(-3.8, 3.4, -3.4);
    const frontFill = new THREE.DirectionalLight(0xffffff, 0.55);
    frontFill.position.set(-1.5, 2.2, 4.2);
    scene.add(hemi, keyLight, rimLight, frontFill);

    // Suelo receptor de sombra suave
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.ShadowMaterial({ opacity: 0.48 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.01;
    floor.receiveShadow = true;
    scene.add(floor);

    const mouseGroup = new THREE.Group();
    scene.add(mouseGroup);

    // Materiales base blanco/negro con acabado realista
    const chassisMat = new THREE.MeshPhysicalMaterial({
      color: 0x101015,
      roughness: 0.58,
      metalness: 0.14,
      clearcoat: 0.08,
      clearcoatRoughness: 0.65,
      side: THREE.DoubleSide,
    });
    const palmMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a1a22,
      roughness: 0.46,
      metalness: 0.08,
      clearcoat: 0.2,
      clearcoatRoughness: 0.42,
      side: THREE.DoubleSide,
    });
    const skateMat = new THREE.MeshStandardMaterial({
      color: 0xe6e6ec,
      roughness: 0.35,
      metalness: 0.02,
    });
    const wheelHubMat = new THREE.MeshStandardMaterial({
      color: 0xd6d6df,
      roughness: 0.26,
      metalness: 0.78,
    });
    const wellMat = new THREE.MeshStandardMaterial({
      color: 0x070709,
      roughness: 0.85,
      metalness: 0.05,
    });

    // 1) Chasis inferior esculpido + patines PTFE + puerto USB-C
    const chassis = new THREE.Mesh(buildLowerChassisGeo(), chassisMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    mouseGroup.add(chassis);

    const palm = new THREE.Mesh(buildPalmShellGeo(), palmMat);
    palm.castShadow = true;
    palm.receiveShadow = true;
    mouseGroup.add(palm);

    // Patines blancos inferiores (bajo la base plana, nunca atraviesan la tapa)
    const skateFront = new THREE.Mesh(createRoundedExtrude(0.84, 0.3, 0.014, 0.12, 0.004), skateMat);
    skateFront.position.set(0, 0.002, -1.12);
    const skateRear = new THREE.Mesh(createRoundedExtrude(0.92, 0.34, 0.014, 0.14, 0.004), skateMat);
    skateRear.position.set(0, 0.002, 1.08);
    const sensorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.14, 24),
      skateMat
    );
    sensorRing.rotation.x = Math.PI / 2;
    sensorRing.position.set(0, 0.01, -0.05);
    mouseGroup.add(skateFront, skateRear, sensorRing);

    // Puerto USB-C frontal
    const usbCollar = new THREE.Mesh(createRoundedExtrude(0.26, 0.08, 0.09, 0.03, 0.01), wheelHubMat);
    usbCollar.position.set(0, 0.12, -1.59);
    const usbHole = new THREE.Mesh(createRoundedExtrude(0.18, 0.09, 0.045, 0.015, 0.004), wellMat);
    usbHole.position.set(0, 0.14, -1.605);
    mouseGroup.add(usbCollar, usbHole);

    // Cavidad oscura bajo la rueda
    const well = new THREE.Mesh(createRoundedExtrude(0.24, 0.72, 0.14, 0.06, 0.01), wellMat);
    well.position.set(0, 0.36, -0.7);
    mouseGroup.add(well);

    // Emblema sutil en la palma (línea/aro blanco sutil)
    const emblem = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.012, 10, 28),
      new THREE.MeshStandardMaterial({ color: 0x3b3a44, roughness: 0.4, metalness: 0.3 })
    );
    emblem.rotation.x = -Math.PI / 2 + 0.34;
    emblem.position.set(0, 0.76, 0.92);
    mouseGroup.add(emblem);

    const pickables = [];
    const anchors = {};
    const zones = {};

    const makeZoneMat = (baseHex) =>
      new THREE.MeshPhysicalMaterial({
        color: baseHex,
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.25,
        clearcoatRoughness: 0.38,
        side: THREE.DoubleSide,
      });

    // 2) Botón Izquierdo y Botón Derecho (con bisagra en z=-0.25)
    const leftGroup = new THREE.Group();
    leftGroup.position.set(0, 0.46, -0.25);
    const leftMat = makeZoneMat(0x21212a);
    const leftMesh = new THREE.Mesh(buildClickPaddleGeo(-1), leftMat);
    leftMesh.castShadow = true;
    leftMesh.receiveShadow = true;
    leftMesh.userData.id = "left";
    const leftAnchor = new THREE.Object3D();
    leftAnchor.position.set(-0.36, 0.02, -0.72);
    leftGroup.add(leftMesh, leftAnchor);
    mouseGroup.add(leftGroup);
    pickables.push(leftMesh);
    anchors.left = leftAnchor;
    zones.left = { group: leftGroup, mat: leftMat, baseHex: 0x21212a, baseY: 0.46 };

    const rightGroup = new THREE.Group();
    rightGroup.position.set(0, 0.46, -0.25);
    const rightMat = makeZoneMat(0x21212a);
    const rightMesh = new THREE.Mesh(buildClickPaddleGeo(1), rightMat);
    rightMesh.castShadow = true;
    rightMesh.receiveShadow = true;
    rightMesh.userData.id = "right";
    const rightAnchor = new THREE.Object3D();
    rightAnchor.position.set(0.36, 0.02, -0.72);
    rightGroup.add(rightMesh, rightAnchor);
    mouseGroup.add(rightGroup);
    pickables.push(rightMesh);
    anchors.right = rightAnchor;
    zones.right = { group: rightGroup, mat: rightMat, baseHex: 0x21212a, baseY: 0.46 };

    // 3) Rueda Central detallada (neumático ranurado + hub metálico + aros de estado)
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 0.56, -0.7);
    const wheelMat = makeZoneMat(0x18181f);
    const wheelCylGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.135, 32);
    wheelCylGeo.rotateZ(Math.PI / 2);
    const wheelDrum = new THREE.Mesh(wheelCylGeo, wheelMat);
    wheelDrum.castShadow = true;
    wheelDrum.userData.id = "middle";
    wheelGroup.add(wheelDrum);
    pickables.push(wheelDrum);

    // 24 ranuras / relieves de goma alrededor de la rueda
    const treadGroup = new THREE.Group();
    const ribGeo = new THREE.BoxGeometry(0.132, 0.018, 0.022);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, wheelMat);
      rib.position.set(0, Math.cos(a) * 0.186, Math.sin(a) * 0.186);
      rib.rotation.x = -a;
      rib.userData.id = "middle";
      treadGroup.add(rib);
    }
    wheelGroup.add(treadGroup);

    // Tapas metálicas y aros laterales
    const hubCapGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.142, 24);
    hubCapGeo.rotateZ(Math.PI / 2);
    const hubCap = new THREE.Mesh(hubCapGeo, wheelHubMat);
    hubCap.userData.id = "middle";
    const wheelAccentMat = new THREE.MeshStandardMaterial({
      color: 0x3b3a44,
      emissive: 0x000000,
      roughness: 0.32,
      metalness: 0.25,
    });
    const ringGeo = new THREE.TorusGeometry(0.172, 0.015, 12, 32);
    ringGeo.rotateY(Math.PI / 2);
    const ringL = new THREE.Mesh(ringGeo, wheelAccentMat);
    ringL.position.x = -0.068;
    const ringR = new THREE.Mesh(ringGeo, wheelAccentMat);
    ringR.position.x = 0.068;
    wheelGroup.add(hubCap, ringL, ringR);

    const midAnchor = new THREE.Object3D();
    midAnchor.position.set(0, 0.2, 0);
    wheelGroup.add(midAnchor);
    mouseGroup.add(wheelGroup);
    anchors.middle = midAnchor;
    zones.middle = { group: wheelGroup, mat: wheelMat, accentMat: wheelAccentMat, baseHex: 0x18181f, baseY: 0.56 };

    // 4) Zonas Rueda Arriba / Rueda Abajo (marcadores esculpidos frente y detrás de la rueda)
    const buildChevronZone = (id, zPos, rotY) => {
      const grp = new THREE.Group();
      grp.position.set(0, 0.54, zPos);
      const mat = makeZoneMat(0xe5e4ec);
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.055);
      shape.lineTo(0.062, 0.03);
      shape.lineTo(0.032, 0.03);
      shape.lineTo(0, -0.015);
      shape.lineTo(-0.032, 0.03);
      shape.lineTo(-0.062, 0.03);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
      });
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.y = rotY;
      mesh.castShadow = true;
      mesh.userData.id = id;

      // Hitbox generoso invisible alrededor del indicador
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.12, 0.18),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hit.userData.id = id;

      const anchor = new THREE.Object3D();
      anchor.position.set(0, 0.04, 0);
      grp.add(mesh, hit, anchor);
      mouseGroup.add(grp);
      pickables.push(mesh, hit);
      anchors[id] = anchor;
      zones[id] = { group: grp, mat, baseHex: 0xe5e4ec, baseY: 0.54 };
    };

    buildChevronZone("wheel_up", -1.04, 0);
    buildChevronZone("wheel_down", -0.37, Math.PI);

    // 5) Botones laterales (X2 adelante / X1 atrás en el flanco izquierdo)
    const buildSideButton = (id, zCenter, rotY) => {
      const grp = new THREE.Group();
      const xSurf = -halfWidthAt(zCenter) * 0.94;
      grp.position.set(xSurf, 0.36, zCenter);
      grp.rotation.y = rotY;
      grp.rotation.z = 0.22;

      const bezel = new THREE.Mesh(createRoundedExtrude(0.11, 0.41, 0.08, 0.03, 0.012), wellMat);
      bezel.rotation.z = Math.PI / 2;
      bezel.position.x = 0.04;
      grp.add(bezel);

      const mat = makeZoneMat(0x282832);
      const btnGeo = createRoundedExtrude(0.095, 0.37, 0.095, 0.03, 0.016);
      btnGeo.rotateZ(Math.PI / 2);
      const mesh = new THREE.Mesh(btnGeo, mat);
      mesh.position.x = -0.008;
      mesh.castShadow = true;
      mesh.userData.id = id;

      const anchor = new THREE.Object3D();
      anchor.position.set(-0.07, 0.02, 0);
      grp.add(mesh, anchor);
      mouseGroup.add(grp);
      pickables.push(mesh);
      anchors[id] = anchor;
      zones[id] = { group: grp, mat, baseHex: 0x282832, baseX: xSurf };
    };

    buildSideButton("x2", -0.32, 0.06);
    buildSideButton("x1", 0.14, -0.08);

    // Cámara frontal-superior para que nariz quede arriba y botones laterales a la izquierda sin cruzar líneas
    const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 40);
    const defaultCamPos = new THREE.Vector3(-0.32, 3.6, 2.7);
    const defaultTarget = new THREE.Vector3(0, 0.34, -0.1);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.enablePan = false;
    controls.minDistance = 2.7;
    controls.maxDistance = 6.2;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.update();

    let hoverNdc = { x: 0, y: 0 };
    let isOrbiting = false;
    let pointerDownBtn = null;
    let pointerDownPos = { x: 0, y: 0 };
    let pressedBtn = null;
    let curTiltX = 0;
    let curTiltY = 0;
    let wheelAngle = 0;
    let rafId = 0;
    let disposed = false;

    const projectCallouts = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const tmp = new THREE.Vector3();
      for (const def of CALLOUT_DEFS) {
        const anchor = anchors[def.id];
        const cardEl = calloutRefs.current[def.id];
        const lineEl = lineRefs.current[def.id];
        const dotEl = dotRefs.current[def.id];
        if (!anchor || !cardEl || !lineEl || !dotEl) continue;

        anchor.getWorldPosition(tmp);
        tmp.project(camera);
        const ax = (tmp.x * 0.5 + 0.5) * w;
        const ay = (-tmp.y * 0.5 + 0.5) * h;

        const hostRect = el.getBoundingClientRect();
        const cardRect = cardEl.getBoundingClientRect();
        const cx =
          def.side === "left"
            ? cardRect.right - hostRect.left
            : cardRect.left - hostRect.left;
        const cy = cardRect.top - hostRect.top + cardRect.height / 2;

        // Codo limpio estilo diagrama técnico
        const elbowX = def.side === "left" ? cx + 22 : cx - 22;
        lineEl.setAttribute("points", `${cx.toFixed(1)},${cy.toFixed(1)} ${elbowX.toFixed(1)},${cy.toFixed(1)} ${ax.toFixed(1)},${ay.toFixed(1)}`);
        dotEl.setAttribute("cx", ax.toFixed(1));
        dotEl.setAttribute("cy", ay.toFixed(1));
      }
    };

    const updateZoneColors = () => {
      const { sel: currentSel, mapped: currentMapped } = stateRef.current;
      const hov = hoveredRef.current;
      for (const [id, z] of Object.entries(zones)) {
        const isSel = id === currentSel;
        const isHov = id === hov;
        const isMapped = id !== "left" && Boolean(currentMapped?.[id]);

        let hex = z.baseHex;
        let emissive = 0x000000;
        let emInt = 0;

        if (isSel) {
          hex = id === "left" ? 0x32303c : ACCENT;
          emissive = id === "left" ? 0x22202a : ACCENT;
          emInt = id === "left" ? 0.16 : 0.28;
        } else if (isHov) {
          hex = id === "left" ? 0x2c2b35 : isMapped ? 0x5c36b0 : 0x343340;
          emissive = id === "left" ? 0 : ACCENT;
          emInt = id === "left" ? 0 : 0.14;
        } else if (isMapped) {
          hex = 0x452b85;
          emissive = ACCENT;
          emInt = 0.12;
        }

        z.mat.color.setHex(hex);
        if (z.mat.emissive) {
          z.mat.emissive.setHex(emissive);
          z.mat.emissiveIntensity = emInt;
        }
        if (z.accentMat) {
          z.accentMat.color.setHex(isSel || isMapped || isHov ? ACCENT : 0x3b3a44);
          z.accentMat.emissive.setHex(isSel || isMapped ? ACCENT : 0x000000);
          z.accentMat.emissiveIntensity = isSel ? 0.35 : isMapped ? 0.18 : 0;
        }
      }
      emblem.material.color.setHex(currentSel && currentSel !== "left" ? ACCENT : 0x3b3a44);
    };

    const renderFrame = () => {
      if (disposed || document.visibilityState === "hidden") return;
      mouseGroup.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      renderer.render(scene, camera);
      projectCallouts();
    };

    const tick = () => {
      rafId = 0;
      if (disposed || document.visibilityState === "hidden") return;

      const anim = stateRef.current.animationsEnabled;
      const lerp = anim ? 0.2 : 1;
      let moving = false;

      // Damping de OrbitControls
      const prevCam = camera.position.clone();
      const damped = controls.update();
      if (damped || prevCam.distanceToSquared(camera.position) > 1e-8) {
        moving = true;
      }

      // Giro sutil al pasar el cursor (sin interferir al arrastrar OrbitControls)
      const tarTiltY = isOrbiting ? 0 : hoverNdc.x * 0.12;
      const tarTiltX = isOrbiting ? 0 : hoverNdc.y * 0.06;
      if (Math.abs(tarTiltX - curTiltX) > 0.0004 || Math.abs(tarTiltY - curTiltY) > 0.0004) {
        curTiltX += (tarTiltX - curTiltX) * (anim ? 0.12 : 1);
        curTiltY += (tarTiltY - curTiltY) * (anim ? 0.12 : 1);
        moving = true;
      } else {
        curTiltX = tarTiltX;
        curTiltY = tarTiltY;
      }
      mouseGroup.rotation.x = curTiltX;
      mouseGroup.rotation.y = curTiltY;

      const hov = hoveredRef.current;

      // Animación suave de cada botón (elevación en hover / hundimiento al pulsar)
      for (const id of ["left", "right"]) {
        const z = zones[id];
        const targetRot = pressedBtn === id ? 0.048 : hov === id ? -0.022 : 0;
        const dr = targetRot - z.group.rotation.x;
        if (Math.abs(dr) > 0.0005) {
          z.group.rotation.x += dr * lerp;
          moving = true;
        } else {
          z.group.rotation.x = targetRot;
        }
      }

      for (const id of ["middle", "wheel_up", "wheel_down"]) {
        const z = zones[id];
        const targetY =
          z.baseY + (pressedBtn === id ? -0.045 : hov === id ? 0.028 : 0);
        const dy = targetY - z.group.position.y;
        if (Math.abs(dy) > 0.0004) {
          z.group.position.y += dy * lerp;
          moving = true;
        } else {
          z.group.position.y = targetY;
        }
      }

      const targetWheelRot =
        hov === "wheel_up" || pressedBtn === "wheel_up"
          ? -0.45
          : hov === "wheel_down" || pressedBtn === "wheel_down"
          ? 0.45
          : 0;
      if (Math.abs(targetWheelRot - wheelAngle) > 0.001) {
        wheelAngle += (targetWheelRot - wheelAngle) * lerp;
        treadGroup.rotation.x = wheelAngle;
        moving = true;
      } else {
        wheelAngle = targetWheelRot;
        treadGroup.rotation.x = wheelAngle;
      }

      for (const id of ["x1", "x2"]) {
        const z = zones[id];
        const targetX =
          z.baseX + (pressedBtn === id ? 0.036 : hov === id ? -0.024 : 0);
        const dx = targetX - z.group.position.x;
        if (Math.abs(dx) > 0.0004) {
          z.group.position.x += dx * lerp;
          moving = true;
        } else {
          z.group.position.x = targetX;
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
      updateZoneColors();
      schedule();
    };

    resetViewRef.current = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
      curTiltX = 0;
      curTiltY = 0;
      mouseGroup.rotation.set(0, 0, 0);
      renderFrame();
    };

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderFrame();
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

    updateZoneColors();
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const pickAt = (clientX, clientY) => {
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

    const onControlsStart = () => {
      isOrbiting = true;
      schedule();
    };
    const onControlsChange = () => {
      schedule();
    };
    const onControlsEnd = () => {
      isOrbiting = false;
      schedule();
    };
    controls.addEventListener("start", onControlsStart);
    controls.addEventListener("change", onControlsChange);
    controls.addEventListener("end", onControlsEnd);

    const canvasEl = renderer.domElement;
    const onPointerMove = (e) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      hoverNdc = {
        x: THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1),
        y: THREE.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1),
      };
      if (!isOrbiting) {
        const hit = pickAt(e.clientX, e.clientY);
        if (hit !== hoveredRef.current) {
          setHoveredId(hit);
          canvasEl.style.cursor = hit ? "pointer" : "grab";
        }
      }
      schedule();
    };

    const onPointerLeave = () => {
      hoverNdc = { x: 0, y: 0 };
      setHoveredId(null);
      pressedBtn = null;
      canvasEl.style.cursor = "grab";
      schedule();
    };

    const onPointerDown = (e) => {
      if (e.button !== 0) return;
      pointerDownBtn = pickAt(e.clientX, e.clientY);
      pointerDownPos = { x: e.clientX, y: e.clientY };
      pressedBtn = pointerDownBtn;
      canvasEl.style.cursor = "grabbing";
      schedule();
    };

    const onPointerUp = (e) => {
      const downId = pointerDownBtn;
      pointerDownBtn = null;
      pressedBtn = null;
      if (downId) {
        const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
        if (moved < 6) {
          onSelectRef.current?.(downId);
        }
      }
      const hit = pickAt(e.clientX, e.clientY);
      canvasEl.style.cursor = hit ? "pointer" : "grab";
      schedule();
    };

    canvasEl.style.cursor = "grab";
    canvasEl.addEventListener("pointermove", onPointerMove);
    canvasEl.addEventListener("pointerleave", onPointerLeave);
    canvasEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    document.addEventListener("visibilitychange", onVisibility);

    // Proyección inicial tras que el DOM calcule tamaños de etiquetas
    requestAnimationFrame(() => {
      if (!disposed) renderFrame();
    });

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener("start", onControlsStart);
      controls.removeEventListener("change", onControlsChange);
      controls.removeEventListener("end", onControlsEnd);
      controls.dispose();
      canvasEl.removeEventListener("pointermove", onPointerMove);
      canvasEl.removeEventListener("pointerleave", onPointerLeave);
      canvasEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("visibilitychange", onVisibility);
      applyVisualsRef.current = () => {};
      resetViewRef.current = () => {};

      if (envRT) envRT.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose?.();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => m?.dispose?.());
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  if (fallback) {
    return (
      <div className="mouse-fallback-list">
        {CALLOUT_DEFS.map((c) => {
          const action = c.id !== "left" ? mapped?.[c.id] : null;
          return (
            <button
              key={c.id}
              className={`mouse-callout-btn${sel === c.id ? " sel" : ""}${action ? " mapped" : ""}`}
              onClick={() => onSelect?.(c.id)}
            >
              <strong>{c.label}</strong>
              <span>{c.locked ? "Protegido" : action ? describeAction(action) : "Predeterminado"}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mouse3d-wrap" ref={hostRef}>
      {/* Líneas guía dinámicas proyectadas hacia cada botón del modelo 3D */}
      <svg className="mouse-callouts-svg" ref={svgRef} aria-hidden="true">
        {CALLOUT_DEFS.map((def) => {
          const isSel = sel === def.id;
          const isHov = hoveredId === def.id;
          const isMapped = def.id !== "left" && Boolean(mapped?.[def.id]);
          return (
            <g key={def.id}>
              <polyline
                ref={(el) => (lineRefs.current[def.id] = el)}
                className={`callout-line${isSel ? " sel" : ""}${isHov ? " hov" : ""}${isMapped ? " mapped" : ""}`}
              />
              <circle
                ref={(el) => (dotRefs.current[def.id] = el)}
                r={isSel || isHov ? 4 : 3}
                className={`callout-dot${isSel ? " sel" : ""}${isHov ? " hov" : ""}${isMapped ? " mapped" : ""}`}
              />
            </g>
          );
        })}
      </svg>

      {/* Tarjetas clicables de los 7 botones alrededor del mouse 3D */}
      {["left", "right"].map((side) => (
        <div key={side} className={`mouse-callout-col ${side}`}>
          {CALLOUT_DEFS.filter((d) => d.side === side).map((def) => {
            const isSel = sel === def.id;
            const isHov = hoveredId === def.id;
            const action = def.id !== "left" ? mapped?.[def.id] : null;
            return (
              <button
                key={def.id}
                ref={(el) => (calloutRefs.current[def.id] = el)}
                className={`mouse-callout-btn${isSel ? " sel" : ""}${isHov ? " hov" : ""}${
                  action ? " mapped" : ""
                }${def.locked ? " locked" : ""}`}
                onMouseEnter={() => setHoveredId(def.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === def.id ? null : cur))}
                onClick={() => onSelect?.(def.id)}
              >
                <span className="callout-title">
                  {mouseButtonLabel(def.id)}
                  {def.locked && <span className="lock-tag">Protegido</span>}
                </span>
                <span className="callout-sub">
                  {def.locked
                    ? "Clic primario fijo"
                    : action
                    ? describeAction(action)
                    : "Predeterminado"}
                </span>
              </button>
            );
          })}
        </div>
      ))}

      <div className="mouse-orbit-tools">
        <span className="mouse-orbit-hint">Arrastra para girar · Clic en botón o etiqueta</span>
        <button className="btn-compact" onClick={() => resetViewRef.current()}>
          Centrar vista
        </button>
      </div>
    </div>
  );
}
