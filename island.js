import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Pathfinding } from "three-pathfinding";
import * as TWEEN from "@tweenjs/tween.js";

const host = document.querySelector("#islandCanvasHost");
const loadState = document.querySelector("#islandLoadState");
const world = document.querySelector("#islandWorld");
const bubble = document.querySelector("#islandBuddyBubble");
const labels = [...document.querySelectorAll("[data-island-place]")];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const places = {
  mood: { title: "心情小屋", kind: "mood", x: -5.55, z: -3.05, label: new THREE.Vector3(-5.55, 4.1, -3.05), subtitle: "聊聊此刻的心情", message: "贝贝带你去心情小屋，想说多少都可以。", tint: 0xe9a17f },
  music: { title: "音乐小屋", kind: "music", x: 4.35, z: -3.45, label: new THREE.Vector3(4.35, 4.0, -3.45), subtitle: "听歌 · 找一首喜欢的旋律", message: "音乐小屋到了，来听听海风和旋律。", tint: 0x7db8b5 },
  art: { title: "涂鸦画室", kind: "art", x: -5.35, z: 3.05, label: new THREE.Vector3(-5.35, 4.0, 3.05), subtitle: "把心情画成颜色", message: "涂鸦画室到了，颜色和线条都由你来选。", tint: 0x8ebc9e },
  rhythm: { title: "节奏码头", kind: "rhythm", x: 0.55, z: 5.2, label: new THREE.Vector3(0.55, 3.3, 5.2), subtitle: "敲一段自己的节拍", message: "坐在码头边，试试敲出自己的节奏。", tint: 0x77a8bd },
  lighthouse: { title: "陪伴灯塔", kind: "lighthouse", x: 7.05, z: 0.45, label: new THREE.Vector3(7.05, 7.6, 0.45), subtitle: "找到可信任的大人", message: "灯塔一直亮着，需要时可以找一位可信任的大人。", tint: 0x76aeb1 },
  observatory: { title: "守护者小站", kind: "observatory", x: 4.0, z: 3.4, label: new THREE.Vector3(4.0, 3.6, 3.4), subtitle: "查看脱敏陪伴卡", message: "这里可以一起看看孩子主动分享的陪伴摘要。", tint: 0xe5b86b }
};

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9eaf0, 36, 82);
const camera = new THREE.OrthographicCamera(-15, 15, 15, -15, 0.1, 150);
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.domElement.setAttribute("aria-hidden", "true");
host.append(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.enablePan = false;
controls.minPolarAngle = 0.54;
controls.maxPolarAngle = 1.18;
controls.minAzimuthAngle = -0.75;
controls.maxAzimuthAngle = 0.75;
controls.minZoom = 0.76;
controls.maxZoom = 1.65;
controls.target.set(0, 1.0, 0);

scene.add(new THREE.HemisphereLight(0xe9fbff, 0xa77b5c, 2.0));
const sun = new THREE.DirectionalLight(0xfff0d7, 3.1);
sun.position.set(-11, 24, 17);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -17; sun.shadow.camera.right = 17;
sun.shadow.camera.top = 17; sun.shadow.camera.bottom = -17;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 65;
sun.shadow.bias = -0.00022;
sun.shadow.normalBias = 0.025;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xc6f0ff, 0.95);
fill.position.set(16, 11, -13);
scene.add(fill);

const island = new THREE.Group();
scene.add(island);
const sea = createSea();
scene.add(sea);
const clouds = [];
const sways = [];
const flickers = [];
const clickTargets = [];
const doors = new Map();
const cottageGroups = new Map();
const kayKitModels = new Map();
const gltfLoader = new GLTFLoader();
const labelWorldPositions = new Map();
let activePlace = "";
let isTravelling = false;
let bear;
let pathfinding;
let zoneId = "happy-beibei-island";
let navmeshReady = false;
let cameraFocusTween = null;
let overview = null;

const palette = {
  grass: new THREE.Color("#82be83"),
  grassLight: new THREE.Color("#a4d48e"),
  sand: new THREE.Color("#f4d8a2"),
  wetSand: new THREE.Color("#edd0a0"),
  rock: new THREE.Color("#887e79"),
  coral: new THREE.Color("#e88d72"),
  mint: new THREE.Color("#85b9a7"),
  cream: new THREE.Color("#fff0cc"),
  blue: new THREE.Color("#78aeb8"),
  roof: new THREE.Color("#e88b6d"),
  wood: new THREE.Color("#a66e4d")
};

const mat = (color, roughness = 0.82, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const materials = {
  grass: mat("#78b783", 1), grassLight: mat("#a6d18b", 0.98), sand: mat("#f0d5a1", 0.95),
  rock: mat("#817a76", 0.92), stone: mat("#ddc9a1", 0.92), coral: mat("#e99275", 0.78),
  coralDark: mat("#d87560", 0.82), mint: mat("#83b9aa", 0.76), mintLight: mat("#c4e1d1", 0.64),
  blue: mat("#77aebb", 0.72), blueDark: mat("#528b98", 0.77), cream: mat("#fff0cf", 0.74),
  wood: mat("#a86d4d", 0.87), woodLight: mat("#c38b63", 0.82), leaf: mat("#6eaa78", 0.94),
  leafLight: mat("#9acb85", 0.94), dark: mat("#5b4b42", 0.42), glass: new THREE.MeshPhysicalMaterial({ color: "#d8f6e8", roughness: 0.18, metalness: 0.04, transparent: true, opacity: 0.85, transmission: 0.12 }),
  gold: new THREE.MeshStandardMaterial({ color: "#f4c766", roughness: 0.42, metalness: 0.12 }),
  white: mat("#fff9e9", 0.72)
};

const islandSurface = (x, z) => {
  const radius = Math.sqrt((x * x) / 96 + (z * z) / 48);
  return 1.12 + 0.55 * Math.max(0, 1 - radius * radius) + 0.045 * Math.sin(x * 0.72 + z * 0.38) * Math.cos(z * 0.74);
};

function makeMesh(geometry, material, parent, position = [0, 0, 0], options = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow !== false;
  mesh.receiveShadow = options.receiveShadow !== false;
  if (options.scale) mesh.scale.set(...options.scale);
  if (options.rotation) mesh.rotation.set(...options.rotation);
  parent.add(mesh);
  return mesh;
}

function createSea() {
  const geometry = new THREE.PlaneGeometry(140, 110, 82, 62);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const base = Float32Array.from(positions.array);
  const material = new THREE.MeshPhysicalMaterial({ color: "#5aaabd", roughness: 0.3, metalness: 0.13, clearcoat: 0.84, clearcoatRoughness: 0.2, transparent: true, opacity: 0.88 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = -0.43;
  mesh.receiveShadow = true;
  mesh.userData.waveBase = base;
  mesh.userData.wavePhase = Math.random() * 6;
  return mesh;
}

function buildIslandTerrain() {
  const bodyGeometry = new THREE.SphereGeometry(1, 96, 48);
  const bodyColors = [];
  const bodyPositions = bodyGeometry.attributes.position;
  for (let i = 0; i < bodyPositions.count; i += 1) {
    const py = bodyPositions.getY(i);
    const col = new THREE.Color().setRGB(0.42 + Math.max(0, py) * 0.09, 0.39 + Math.max(0, py) * 0.075, 0.37 + Math.max(0, py) * 0.07);
    bodyColors.push(col.r, col.g, col.b);
  }
  bodyGeometry.setAttribute("color", new THREE.Float32BufferAttribute(bodyColors, 3));
  const body = makeMesh(bodyGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, flatShading: true }), island, [0, 0.08, 0], { scale: [10.25, 1.72, 7.25] });
  body.castShadow = true;

  const rings = 34, segments = 112;
  const positions = [], colors = [], indices = [];
  const grass = palette.grass, bright = palette.grassLight, sand = palette.sand, wet = palette.wetSand;
  for (let ring = 0; ring <= rings; ring += 1) {
    const r = ring / rings;
    for (let step = 0; step < segments; step += 1) {
      const angle = (step / segments) * Math.PI * 2;
      const wave = 1 + 0.027 * Math.sin(angle * 5 + 0.5) + 0.018 * Math.sin(angle * 9 + 1.3) + 0.012 * Math.cos(angle * 13);
      const rr = r * wave;
      const x = Math.cos(angle) * 9.72 * rr;
      const z = Math.sin(angle) * 6.78 * rr;
      const y = 1.13 + 0.56 * (1 - r * r) + 0.04 * Math.sin(x * 0.72 + z * 0.38) * Math.cos(z * 0.74);
      positions.push(x, y, z);
      const color = r > 0.97 ? wet.clone() : r > 0.855 ? sand.clone().lerp(wet, Math.max(0, (r - 0.9) * 10)) : grass.clone().lerp(bright, 0.38 + 0.12 * Math.sin(angle * 4 + r * 9));
      if (r < 0.72) color.lerp(bright, Math.max(0, 0.12 * Math.sin(x * 2.1) * Math.cos(z * 2.4)));
      colors.push(color.r, color.g, color.b);
      if (ring < rings) {
        const a = ring * segments + step;
        const b = ring * segments + ((step + 1) % segments);
        const c = (ring + 1) * segments + ((step + 1) % segments);
        const d = (ring + 1) * segments + step;
        indices.push(a, d, b, b, d, c);
      }
    }
  }
  const topGeometry = new THREE.BufferGeometry();
  topGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  topGeometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  topGeometry.setIndex(indices); topGeometry.computeVertexNormals();
  const top = makeMesh(topGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, side: THREE.DoubleSide }), island);
  top.receiveShadow = true;

  const shore = makeMesh(new THREE.TorusGeometry(1, 0.18, 12, 144), mat("#ffe4b2", 0.9), island, [0, 1.03, 0], { scale: [9.58, 6.72, 1], rotation: [Math.PI / 2, 0, 0] });
  shore.castShadow = false;
  const lowerFoam = makeMesh(new THREE.TorusGeometry(1, 0.055, 8, 144), new THREE.MeshBasicMaterial({ color: "#e8fbef", transparent: true, opacity: 0.72 }), island, [0, -0.18, 0], { scale: [10.15, 7.1, 1], rotation: [Math.PI / 2, 0, 0] });
  lowerFoam.castShadow = false;

  const plaza = makeMesh(new THREE.CylinderGeometry(2.08, 2.22, 0.24, 64), mat("#dac9a4", 0.9), island, [0, islandSurface(0, 0) + 0.08, 0]);
  makeMesh(new THREE.CylinderGeometry(1.72, 1.84, 0.07, 64), mat("#f0dfbe", 0.92), island, [0, islandSurface(0, 0) + 0.22, 0]);
  for (let ring = 0; ring < 22; ring += 1) {
    const angle = (ring / 22) * Math.PI * 2;
    const radius = ring % 2 ? 1.28 : 0.92;
    makeMesh(new RoundedBoxGeometry(0.6, 0.08, 0.42, 2, 0.08), mat(ring % 4 === 0 ? "#e6d3ad" : "#d8c49c", 0.93), island, [Math.cos(angle) * radius, islandSurface(0, 0) + 0.28, Math.sin(angle) * radius], { rotation: [0, -angle, 0] });
  }
  return { top, body, plaza };
}

function createRoad(points, width = 0.32) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, islandSurface(x, z) + 0.045, z)), false, "centripetal", 0.22);
  const road = makeMesh(new THREE.TubeGeometry(curve, Math.max(40, points.length * 22), width, 9, false), mat("#d9c39b", 0.96), island);
  road.castShadow = false;
  const stones = Math.max(9, Math.round(curve.getLength() * 2.5));
  for (let i = 1; i < stones; i += 1) {
    const t = i / stones;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const pebble = makeMesh(new RoundedBoxGeometry(0.44 + (i % 3) * 0.06, 0.075, 0.32, 2, 0.07), mat(i % 4 === 0 ? "#f2dfbb" : "#e8d4ae", 0.93), island, [p.x, p.y + 0.035, p.z], { rotation: [0, Math.atan2(tangent.x, tangent.z), 0] });
    pebble.castShadow = false;
  }
}

function createCloud(x, y, z, scale = 1) {
  const group = new THREE.Group();
  group.position.set(x, y, z); group.scale.setScalar(scale);
  const cloudMat = new THREE.MeshStandardMaterial({ color: "#fffaf0", roughness: 1, transparent: true, opacity: 0.9 });
  const lumps = [[0, 0, 0, 1.1], [-0.88, -0.1, 0.08, 0.78], [0.8, -0.07, -0.06, 0.84], [-0.22, 0.42, 0, 0.76], [0.48, 0.36, 0.05, 0.65]];
  for (const [lx, ly, lz, s] of lumps) makeMesh(new THREE.SphereGeometry(s, 22, 18), cloudMat, group, [lx, ly, lz], { scale: [1.12, 0.9, 0.86], castShadow: false });
  scene.add(group);
  clouds.push({ group, speed: 0.025 + Math.random() * 0.018, startX: x });
  return group;
}

function makeTree(parent, x, z, scale = 1, variant = 0) {
  const y = islandSurface(x, z);
  const group = new THREE.Group();
  group.position.set(x, y, z); group.scale.setScalar(scale);
  makeMesh(new THREE.CylinderGeometry(0.13, 0.2, 1.22, 9), materials.wood, group, [0, 0.61, 0]);
  const leafMats = [materials.leaf, materials.leafLight, mat("#b5d58b", 0.96)];
  const clumps = [[0, 1.38, 0, 0.8], [-0.48, 1.22, 0.06, 0.52], [0.48, 1.22, -0.05, 0.55], [-0.15, 1.78, 0.02, 0.54], [0.25, 1.5, 0.42, 0.48]];
  for (let i = 0; i < clumps.length; i += 1) {
    const [cx, cy, cz, s] = clumps[i];
    const crown = makeMesh(new THREE.SphereGeometry(s, 20, 16), leafMats[(i + variant) % leafMats.length], group, [cx, cy, cz], { scale: [1.08, 0.9, 1] });
    sways.push({ object: crown, axis: "z", amount: 0.035 + (i % 2) * 0.01, phase: Math.random() * 5 });
  }
  island.add(group);
  return group;
}

function makeFlower(parent, x, z, petalColor = "#f5a89a", size = 1) {
  const y = islandSurface(x, z);
  const group = new THREE.Group(); group.position.set(x, y + 0.08, z); group.scale.setScalar(size);
  makeMesh(new THREE.CylinderGeometry(0.035, 0.045, 0.42, 7), mat("#76a577", 0.93), group, [0, 0.2, 0]);
  const centerMat = mat("#f0c65e", 0.76);
  makeMesh(new THREE.SphereGeometry(0.12, 14, 12), centerMat, group, [0, 0.45, 0]);
  const petalMat = mat(petalColor, 0.82);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * Math.PI * 2;
    makeMesh(new THREE.SphereGeometry(0.12, 12, 10), petalMat, group, [Math.cos(angle) * 0.16, 0.45, Math.sin(angle) * 0.16], { scale: [1.22, 0.72, 0.82] });
  }
  sways.push({ object: group, axis: "z", amount: 0.08, phase: Math.random() * 5 });
  island.add(group);
  return group;
}

function addWindow(parent, x, y, z, color = "#a9d8d0") {
  makeMesh(new RoundedBoxGeometry(0.56, 0.69, 0.12, 4, 0.11), mat("#f5d69c", 0.72), parent, [x, y, z]);
  makeMesh(new RoundedBoxGeometry(0.36, 0.49, 0.07, 4, 0.08), mat(color, 0.28, 0.05), parent, [x, y, z + 0.08]);
  makeMesh(new RoundedBoxGeometry(0.045, 0.54, 0.08, 2, 0.018), mat("#fff0d4", 0.8), parent, [x, y, z + 0.13]);
  makeMesh(new RoundedBoxGeometry(0.39, 0.045, 0.08, 2, 0.018), mat("#fff0d4", 0.8), parent, [x, y, z + 0.13]);
}

function createCottage(config) {
  const group = new THREE.Group();
  group.position.set(config.x, islandSurface(config.x, config.z), config.z);
  group.rotation.y = Math.atan2(-config.x, -config.z);
  island.add(group);

  const width = config.width || 2.8, depth = config.depth || 2.25, wallHeight = config.wallHeight || 1.72;
  const wallMat = mat(config.wall, 0.83);
  const roofMat = mat(config.roof, 0.7);
  const base = makeMesh(new RoundedBoxGeometry(width + 0.16, 0.22, depth + 0.16, 4, 0.09), mat("#ead5aa", 0.93), group, [0, 0.15, 0]);
  makeMesh(new RoundedBoxGeometry(width, wallHeight, depth, 6, 0.13), wallMat, group, [0, 0.22 + wallHeight / 2, 0]);

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-width * 0.62, 0); roofShape.lineTo(0, 1.25); roofShape.lineTo(width * 0.62, 0); roofShape.lineTo(-width * 0.62, 0);
  const roofGeometry = new THREE.ExtrudeGeometry(roofShape, { depth: depth + 0.42, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: 0.09, bevelThickness: 0.1, curveSegments: 8 });
  const roof = makeMesh(roofGeometry, roofMat, group, [0, 0.22 + wallHeight - 0.08, -(depth + 0.42) / 2]);
  roof.castShadow = true;
  makeMesh(new RoundedBoxGeometry(width * 0.72, 0.18, depth + 0.56, 4, 0.08), roofMat, group, [0, 0.29 + wallHeight + 0.38, 0]);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.02, 0.72, depth / 2 + 0.06);
  group.add(doorPivot);
  makeMesh(new RoundedBoxGeometry(0.78, 1.28, 0.16, 5, 0.11), mat(config.door || "#a96e50", 0.76), doorPivot, [0, 0.63, 0.04]);
  makeMesh(new THREE.SphereGeometry(0.07, 14, 12), materials.gold, doorPivot, [0.25, 0.61, 0.145]);
  const doorFrame = makeMesh(new THREE.TorusGeometry(0.5, 0.08, 10, 28, Math.PI), mat("#f0d39d", 0.72), group, [0, 1.34, depth / 2 + 0.12], { rotation: [0, 0, Math.PI] });
  doorFrame.scale.x = 0.84; doorFrame.scale.y = 1.12;

  addWindow(group, -width * 0.32, 1.05, depth / 2 + 0.055, config.glass || "#bee0d0");
  addWindow(group, width * 0.32, 1.05, depth / 2 + 0.055, config.glass || "#bee0d0");
  makeMesh(new RoundedBoxGeometry(width + 0.44, 0.16, depth + 0.4, 4, 0.08), mat("#f2d9a8", 0.9), group, [0, 0.28 + wallHeight, 0]);

  if (config.type === "mood") {
    makeMesh(new THREE.CylinderGeometry(0.23, 0.29, 0.85, 10), materials.wood, group, [0.92, 0.22 + wallHeight + 0.62, -0.62]);
    makeMesh(new THREE.CylinderGeometry(0.31, 0.28, 0.12, 12), mat("#a66c50", 0.8), group, [0.92, 0.22 + wallHeight + 1.06, -0.62]);
    const thought = makeMesh(new THREE.SphereGeometry(0.12, 16, 12), materials.white, group, [0.92, 0.22 + wallHeight + 1.23, -0.62], { scale: [1.3, 1, 1] });
    flickers.push({ object: thought, baseY: thought.position.y, amplitude: 0.1, phase: 0.8 });
    makeMesh(new RoundedBoxGeometry(0.7, 0.43, 0.15, 4, 0.1), mat("#d7f0e2", 0.4), group, [0, 2.14, depth / 2 + 0.13]);
    for (let i = 0; i < 3; i += 1) makeMesh(new THREE.SphereGeometry(0.06, 12, 10), materials.mint, group, [-0.14 + i * 0.14, 2.14, depth / 2 + 0.22]);
  } else if (config.type === "music") {
    for (let i = 0; i < 4; i += 1) {
      const note = new THREE.Group();
      note.position.set(-0.92 + i * 0.6, 2.8 + (i % 2) * 0.25, -0.18 + (i % 2) * 0.36);
      makeMesh(new THREE.SphereGeometry(0.12, 14, 12), materials.gold, note, [0, 0, 0], { scale: [1.15, 0.72, 0.75] });
      makeMesh(new RoundedBoxGeometry(0.07, 0.54, 0.07, 2, 0.025), materials.gold, note, [0.12, 0.25, 0]);
      island.add(note); sways.push({ object: note, axis: "z", amount: 0.12, phase: i * 0.8 });
    }
    const speaker = makeMesh(new RoundedBoxGeometry(0.46, 0.86, 0.34, 5, 0.08), materials.blue, group, [width * 0.68, 0.56, depth / 2 + 0.12]);
    makeMesh(new THREE.SphereGeometry(0.13, 18, 16), mat("#466b73", 0.48), group, [width * 0.68, 0.7, depth / 2 + 0.31]);
    makeMesh(new THREE.SphereGeometry(0.065, 14, 12), mat("#b8d9d4", 0.42), group, [width * 0.68, 0.3, depth / 2 + 0.31]);
  } else if (config.type === "art") {
    createEasel(group, -1.65, 0, depth / 2 + 0.34);
    const pot = makeMesh(new THREE.CylinderGeometry(0.22, 0.3, 0.42, 16), mat("#e18b70", 0.8), group, [1.72, 0.45, depth / 2 + 0.15]);
    makeMesh(new THREE.SphereGeometry(0.3, 16, 12), materials.leafLight, group, [1.72, 0.81, depth / 2 + 0.15], { scale: [0.9, 0.54, 0.9] });
    for (let i = 0; i < 3; i += 1) makeMesh(new THREE.CylinderGeometry(0.027, 0.027, 0.72, 6), mat(["#d96f58", "#e6bd55", "#779aa9"][i], 0.76), group, [0.55 + i * 0.11, 0.68, depth / 2 + 0.3], { rotation: [0, 0, (i - 1) * 0.14] });
  } else if (config.type === "observatory") {
    const telescope = new THREE.Group(); telescope.position.set(0.95, 0.44, depth / 2 + 0.12); telescope.rotation.z = -0.32; group.add(telescope);
    makeMesh(new THREE.CylinderGeometry(0.11, 0.16, 0.8, 12), mat("#759d9a", 0.55, 0.08), telescope, [0, 0.5, 0], { rotation: [0, 0, Math.PI / 2] });
    makeMesh(new THREE.SphereGeometry(0.12, 12, 10), materials.gold, telescope, [0.38, 0.5, 0]);
    makeMesh(new RoundedBoxGeometry(0.35, 0.75, 0.28, 3, 0.08), mat("#f0dcae", 0.84), group, [-0.95, 0.68, depth / 2 + 0.16], { rotation: [0, 0, -0.12] });
  }
  doors.set(config.kind, doorPivot);
  cottageGroups.set(config.kind, group);
  const hit = makeMesh(new THREE.SphereGeometry(config.type === "lighthouse" ? 1.75 : 1.95, 16, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false }), island, [config.x, islandSurface(config.x, config.z) + 1.55, config.z]);
  hit.userData.place = config.kind; clickTargets.push(hit);
  return group;
}

function loadKayKitModel(name) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(`./assets/models/kaykit/${name}.gltf`, (gltf) => {
      kayKitModels.set(name, gltf.scene);
      resolve(gltf.scene);
    }, undefined, reject);
  });
}

function createKayKitInstance(name, targetHeight) {
  const source = kayKitModels.get(name);
  if (!source) return null;
  const model = source.clone(true);
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    if (node.material) {
      node.material = node.material.clone();
      node.material.roughness = 0.78;
      node.material.metalness = 0.02;
    }
  });
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  model.scale.setScalar(targetHeight / Math.max(size.y, 0.001));
  const scaledBounds = new THREE.Box3().setFromObject(model);
  const center = scaledBounds.getCenter(new THREE.Vector3());
  model.position.sub(center);
  model.position.y -= scaledBounds.min.y;
  return model;
}

function addKayKitDecoration(name, x, z, height, rotation = 0) {
  const model = createKayKitInstance(name, height);
  if (!model) return;
  model.position.x += x;
  model.position.y += islandSurface(x, z) + 0.05;
  model.position.z += z;
  model.rotation.y = rotation;
  island.add(model);
}

async function enhanceIslandWithKayKit() {
  const names = ["building_A", "building_C", "building_D", "building_E", "bench", "bush", "streetlight"];
  const results = await Promise.allSettled(names.map(loadKayKitModel));
  if (results.some((result) => result.status === "rejected")) {
    console.warn("部分 KayKit 模型未加载，保留对应程序化模型。");
  }
  const buildingForPlace = { mood: "building_A", music: "building_E", art: "building_C", observatory: "building_D" };
  for (const [placeId, modelName] of Object.entries(buildingForPlace)) {
    const model = createKayKitInstance(modelName, placeId === "observatory" ? 2.9 : 3.35);
    const cottage = cottageGroups.get(placeId);
    if (!model || !cottage) continue;
    cottage.children.forEach((child) => { child.visible = false; });
    cottage.add(model);
  }
  addKayKitDecoration("bench", -2.25, -0.1, 0.8, Math.PI / 2);
  addKayKitDecoration("bench", 2.05, -0.45, 0.8, -Math.PI / 2);
  addKayKitDecoration("bench", -1.45, 3.3, 0.72, Math.PI);
  for (const [x, z] of [[-2.25, -1.65], [2.1, -1.85], [-2.4, 1.8], [2.25, 1.7], [6.2, 1.25], [-6.5, 1.1]]) {
    addKayKitDecoration("streetlight", x, z, 2.2);
  }
  for (const [x, z] of [[-3.9, -4.6], [-6.9, -2.1], [3.25, -4.7], [6.2, -2.4], [-6.9, 2.8], [5.8, 3.8], [-3.1, 4.6], [2.9, 4.4]]) {
    addKayKitDecoration("bush", x, z, 0.75, Math.random() * Math.PI);
  }
}

function createEasel(parent, x, y, z) {
  const frame = mat("#a97851", 0.88);
  makeMesh(new RoundedBoxGeometry(0.09, 1.55, 0.09, 2, 0.025), frame, parent, [x - 0.42, y + 0.72, z], { rotation: [0, 0, -0.08] });
  makeMesh(new RoundedBoxGeometry(0.09, 1.55, 0.09, 2, 0.025), frame, parent, [x + 0.42, y + 0.72, z], { rotation: [0, 0, 0.08] });
  makeMesh(new RoundedBoxGeometry(0.09, 1.5, 0.09, 2, 0.025), frame, parent, [x, y + 0.65, z - 0.25], { rotation: [0.16, 0, 0] });
  makeMesh(new RoundedBoxGeometry(1.05, 0.84, 0.1, 4, 0.07), mat("#fff3d8", 0.88), parent, [x, y + 1.06, z + 0.05], { rotation: [-0.08, 0, 0] });
  const brush = makeMesh(new THREE.SphereGeometry(0.23, 18, 14), mat("#e89578", 0.9), parent, [x - 0.15, y + 1.04, z + 0.11], { scale: [1.25, 0.72, 0.18] });
  brush.castShadow = false;
}

function createLighthouse(config) {
  const group = new THREE.Group();
  const baseY = islandSurface(config.x, config.z);
  group.position.set(config.x, baseY, config.z); island.add(group);
  makeMesh(new THREE.CylinderGeometry(1.04, 1.36, 0.36, 32), mat("#d8c7a6", 0.94), group, [0, 0.2, 0]);
  const tower = makeMesh(new THREE.CylinderGeometry(0.65, 1.0, 3.6, 32), materials.blue, group, [0, 2.08, 0]);
  makeMesh(new THREE.CylinderGeometry(0.79, 0.98, 0.45, 32), materials.coral, group, [0, 1.37, 0]);
  makeMesh(new THREE.CylinderGeometry(0.69, 0.83, 0.26, 32), materials.cream, group, [0, 2.48, 0]);
  for (const [y, radius] of [[3.48, 0.79], [4.23, 0.68]]) makeMesh(new THREE.CylinderGeometry(radius, radius + 0.08, 0.14, 32), materials.blueDark, group, [0, y, 0]);
  makeMesh(new THREE.CylinderGeometry(0.63, 0.63, 0.83, 24), new THREE.MeshPhysicalMaterial({ color: "#eaf6e4", roughness: 0.12, transparent: true, opacity: 0.45, transmission: 0.38 }), group, [0, 3.86, 0]);
  const lantern = new THREE.PointLight(0xffd989, 3, 9, 2);
  lantern.position.set(0, 3.84, 0.02); group.add(lantern); flickers.push({ object: lantern, baseIntensity: 3, amplitude: 0.7, phase: 1.4 });
  makeMesh(new THREE.SphereGeometry(0.43, 20, 16), new THREE.MeshStandardMaterial({ color: "#ffe39a", emissive: "#efb950", emissiveIntensity: 1.1, roughness: 0.32 }), group, [0, 3.86, 0]);
  const roof = makeMesh(new THREE.ConeGeometry(0.78, 0.72, 32), materials.gold, group, [0, 4.64, 0]); roof.rotation.y = Math.PI / 8;
  for (let i = 0; i < 3; i += 1) addWindow(group, i === 0 ? -0.38 : i === 1 ? 0.38 : 0, 1.82 + (i === 2 ? 0.62 : 0), i === 2 ? 0.79 : 0.62, "#d7eee4");
  const doorPivot = new THREE.Group(); doorPivot.position.set(0, 0.25, 0.95); group.add(doorPivot);
  makeMesh(new RoundedBoxGeometry(0.68, 1.28, 0.16, 5, 0.1), mat("#9b6850", 0.78), doorPivot, [0, 0.65, 0.05]);
  doors.set(config.kind, doorPivot);
  const hit = makeMesh(new THREE.CylinderGeometry(1.5, 1.5, 5.4, 18), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false }), island, [config.x, baseY + 2.3, config.z]);
  hit.userData.place = config.kind; clickTargets.push(hit);
}

function createPier(config) {
  const group = new THREE.Group();
  group.position.set(config.x, islandSurface(config.x, config.z), config.z); group.rotation.y = -0.08; island.add(group);
  makeMesh(new THREE.CylinderGeometry(1.65, 1.72, 0.22, 32), mat("#d7c29e", 0.92), group, [0, 0.04, 0]);
  for (let i = 0; i < 8; i += 1) {
    const plank = makeMesh(new RoundedBoxGeometry(3.4, 0.16, 0.45, 3, 0.06), materials.woodLight, group, [0, 0.34, -1.34 + i * 0.39]);
    plank.rotation.y = i % 2 ? 0.012 : -0.01;
  }
  for (const x of [-1.52, 1.52]) for (const z of [-1.14, 1.15]) {
    makeMesh(new RoundedBoxGeometry(0.25, 1.1, 0.25, 3, 0.06), materials.wood, group, [x, 0.73, z]);
    makeMesh(new RoundedBoxGeometry(0.38, 0.18, 0.38, 3, 0.06), materials.woodLight, group, [x, 1.32, z]);
  }
  makeMesh(new THREE.TorusGeometry(0.38, 0.12, 10, 24), mat("#fff0d0", 0.76), group, [1.35, 0.92, 0.36], { rotation: [0, Math.PI / 2, 0] });
  makeMesh(new THREE.TorusGeometry(0.27, 0.07, 8, 24), materials.coral, group, [1.35, 0.92, 0.36], { rotation: [0, Math.PI / 2, 0] });

  const boat = new THREE.Group(); boat.position.set(-0.1, 0.08, 3.0); group.add(boat);
  makeMesh(new THREE.CapsuleGeometry(0.68, 2.0, 5, 12), materials.blue, boat, [0, 0.05, 0], { scale: [0.8, 0.25, 1], rotation: [0, Math.PI / 2, 0] });
  makeMesh(new RoundedBoxGeometry(1.05, 0.08, 1.4, 4, 0.05), mat("#e7c77f", 0.86), boat, [0, 0.14, 0]);
  sways.push({ object: boat, axis: "y", amount: 0.05, phase: 1.6 });

  const mailbox = makeMesh(new RoundedBoxGeometry(0.58, 0.48, 0.48, 5, 0.1), materials.mint, group, [-1.85, 0.96, -0.55]);
  makeMesh(new RoundedBoxGeometry(0.09, 0.75, 0.09, 2, 0.03), materials.wood, group, [-1.85, 0.48, -0.55]);
  const hit = makeMesh(new THREE.BoxGeometry(4.8, 2.5, 5.8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false }), island, [config.x, islandSurface(config.x, config.z) + 1.3, config.z + 0.55]);
  hit.userData.place = config.kind; clickTargets.push(hit);
  doors.set(config.kind, null);
}

function createHammockGrove() {
  const x = -0.15, z = 2.15, y = islandSurface(x, z);
  makeTree(island, x - 1.2, z, 0.88, 1); makeTree(island, x + 1.25, z + 0.05, 0.9, 0);
  const points = [new THREE.Vector3(x - 1.18, y + 1.62, z + 0.16), new THREE.Vector3(x - 0.65, y + 1.36, z + 0.18), new THREE.Vector3(x, y + 1.32, z + 0.2), new THREE.Vector3(x + 0.65, y + 1.38, z + 0.2), new THREE.Vector3(x + 1.2, y + 1.64, z + 0.14)];
  makeMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, 0.09, 8, false), mat("#cf9b70", 0.9), island);
  const sling = new THREE.Shape(); sling.moveTo(-1.0, 0); sling.quadraticCurveTo(0, -0.62, 1.0, 0); sling.lineTo(0.88, -0.38); sling.quadraticCurveTo(0, -0.82, -0.88, -0.38); sling.closePath();
  const hammock = makeMesh(new THREE.ShapeGeometry(sling, 20), mat("#b6d3b0", 0.92, 0, true), island, [x, y + 1.52, z + 0.17], { rotation: [-0.08, 0, 0] });
  hammock.material.side = THREE.DoubleSide;
  makeMesh(new THREE.CapsuleGeometry(0.36, 0.65, 5, 10), mat("#f1d49f", 0.9), island, [x, y + 1.24, z + 0.17], { scale: [0.75, 0.24, 1.1], rotation: [0, 0, -0.12] });
  makeFlower(island, x - 2.1, z - 1.15, "#f3a89a", 0.78);
  makeFlower(island, x + 2.05, z - 0.8, "#f5d077", 0.72);
}

function createDecor() {
  for (const [x, z, s, v] of [[-8.1, -0.7, 1.06, 0], [-7.3, 3.95, 0.8, 1], [-3.1, 5.25, 0.7, 2], [1.65, -5.1, 0.86, 0], [6.8, -2.35, 0.74, 1], [6.2, 4.55, 0.83, 2], [-1.5, -4.65, 0.7, 0], [-8.0, 1.8, 0.72, 1]]) makeTree(island, x, z, s, v);
  const flowerColors = ["#ef9b8a", "#f7d27a", "#b59bc9", "#fff0d2", "#e98bab"];
  const coords = [[-7.7, -4.7], [-6.9, -4.4], [-7.5, -3.8], [-7.4, 4.8], [-6.8, 4.6], [-3.5, 4.8], [-2.7, 4.95], [1.5, 4.7], [2.4, 4.9], [6.0, 3.65], [6.8, 3.7], [5.9, -4.6], [6.7, -4.5], [-2.0, -5.35], [0.4, -5.6]];
  coords.forEach(([x, z], i) => makeFlower(island, x, z, flowerColors[i % flowerColors.length], 0.55 + (i % 3) * 0.1));
  createHammockGrove();
  createCloud(-13, 8.3, -5.5, 1.35); createCloud(12.5, 10.1, 3.5, 1.2); createCloud(-4, 12.5, -12, 1.1); createCloud(6, 13, -9, 0.8);
  createWaterRipples();
}

function createWaterRipples() {
  for (const [x, z, scale] of [[-11.2, -2.5, 1], [10.3, -4.6, 0.75], [0.8, 8.7, 0.9], [11.4, 3.7, 0.68], [-8.6, 6.8, 0.65]]) {
    const group = new THREE.Group(); group.position.set(x, -0.32, z); group.scale.set(scale, scale * 0.62, scale); scene.add(group);
    for (let i = 0; i < 3; i += 1) {
      const ring = makeMesh(new THREE.TorusGeometry(0.5 + i * 0.24, 0.022, 6, 40), new THREE.MeshBasicMaterial({ color: "#d6f5ee", transparent: true, opacity: 0.36 - i * 0.07 }), group, [0, 0.01 + i * 0.002, 0], { rotation: [Math.PI / 2, 0, 0], scale: [1.45, 1, 1] });
      sways.push({ object: ring, axis: "y", amount: 0.018, phase: i * 0.9 });
    }
  }
}

function buildVillage() {
  const roads = [
    [[0, 0], [-0.9, -0.45], [-2.1, -1.05], [-3.3, -1.7], [-4.25, -2.2]],
    [[0, 0], [0.85, -0.55], [1.9, -1.15], [2.8, -1.85], [3.1, -2.35]],
    [[0, 0], [-0.85, 0.65], [-1.9, 1.35], [-2.65, 2.0], [-3.5, 2.28]],
    [[0, 0], [0.4, 0.95], [0.7, 1.8], [0.5, 2.8], [0.5, 3.9]],
    [[0, 0], [1.0, 0.4], [2.15, 0.55], [3.3, 0.5], [5.2, 0.4]],
    [[0, 0], [0.85, 0.9], [1.75, 1.65], [2.55, 2.25]]
  ];
  for (const road of roads) createRoad(road, 0.28);

  const mood = places.mood;
  createCottage({ ...mood, type: "mood", width: 3.1, depth: 2.35, wallHeight: 1.72, wall: "#ec9a78", roof: "#e97c62", door: "#a96548", glass: "#bfe4d5" });
  const music = places.music;
  createCottage({ ...music, type: "music", width: 3.0, depth: 2.38, wallHeight: 1.7, wall: "#76aeb7", roof: "#e8bf65", door: "#e48b6e", glass: "#c5e7d9" });
  const art = places.art;
  createCottage({ ...art, type: "art", width: 3.05, depth: 2.32, wallHeight: 1.68, wall: "#8ab8a7", roof: "#edcf83", door: "#d68a68", glass: "#d3eadc" });

  const guard = places.observatory;
  createCottage({ ...guard, type: "observatory", width: 2.45, depth: 2.05, wallHeight: 1.56, wall: "#e9c98b", roof: "#91bda5", door: "#aa7652", glass: "#d3eadc" });
  createLighthouse(places.lighthouse);
  createPier(places.rhythm);

  for (const [x, z] of [[-4.1, -4.45], [-6.7, -1.75], [2.8, -4.7], [5.6, -2.0], [-4.1, 3.9], [-6.65, 2.0], [3.2, 4.2], [5.3, 4.6]]) {
    const pot = makeMesh(new THREE.CylinderGeometry(0.2, 0.26, 0.38, 14), mat("#d9886c", 0.82), island, [x, islandSurface(x, z) + 0.22, z]);
    makeMesh(new THREE.SphereGeometry(0.27, 16, 12), materials.leafLight, island, [x, islandSurface(x, z) + 0.6, z], { scale: [0.86, 0.65, 0.86] });
    pot.castShadow = true;
  }
}

function createBearFur(parent, radius, length, count, color) {
  const geometry = new THREE.ConeGeometry(radius, length, 3, 1);
  geometry.translate(0, length * 0.42, 0);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true });
  const strands = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const seed = Math.random() * Math.PI * 2;
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / (count - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const theta = Math.PI * (3 - Math.sqrt(5)) * i + seed;
    const normal = new THREE.Vector3(Math.cos(theta) * ring, y, Math.sin(theta) * ring);
    dummy.position.copy(normal).multiplyScalar(0.99);
    dummy.quaternion.setFromUnitVectors(up, normal);
    const s = 0.62 + (i % 7) * 0.075;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix(); strands.setMatrixAt(i, dummy.matrix);
  }
  strands.instanceMatrix.needsUpdate = true;
  strands.frustumCulled = false;
  strands.castShadow = true;
  parent.add(strands);
  return strands;
}

function makeBear() {
  const root = new THREE.Group();
  root.position.set(0, islandSurface(0, 0) + 0.03, 0.03);
  root.scale.setScalar(1.1);
  island.add(root);
  const body = new THREE.Group(); body.position.y = 0.96; root.add(body);
  const furTexture = createFurTexture();
  const fur = new THREE.MeshStandardMaterial({ color: "#d97735", roughness: 0.93, metalness: 0, bumpMap: furTexture, bumpScale: 0.035 });
  const lightFur = new THREE.MeshStandardMaterial({ color: "#ef984f", roughness: 0.93, bumpMap: furTexture, bumpScale: 0.03 });
  const muzzleMat = mat("#ffe0b0", 0.92);
  const noseMat = mat("#55372f", 0.34);
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: "#2d211f", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 });
  const bodyMesh = makeMesh(new THREE.SphereGeometry(0.67, 42, 34), fur, body, [0, 0.03, 0], { scale: [0.82, 1.05, 0.72] });
  createBearFur(bodyMesh, 0.018, 0.042, 920, "#e18643");
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.83, 0.06); body.add(headPivot);
  const head = makeMesh(new THREE.SphereGeometry(0.67, 48, 36), lightFur, headPivot, [0, 0.18, 0], { scale: [1.03, 0.96, 0.88] });
  createBearFur(head, 0.016, 0.04, 1120, "#ef9c55");
  for (const x of [-0.48, 0.48]) {
    const ear = makeMesh(new THREE.SphereGeometry(0.27, 30, 22), fur, headPivot, [x, 0.7, 0.04], { scale: [0.82, 0.9, 0.62] });
    makeMesh(new THREE.SphereGeometry(0.14, 22, 16), mat("#e8a08a", 0.94), headPivot, [x, 0.71, 0.195], { scale: [0.82, 0.92, 0.35] });
    createBearFur(ear, 0.012, 0.032, 130, "#e88e47");
  }
  for (const x of [-0.25, 0.25]) {
    makeMesh(new THREE.SphereGeometry(0.064, 24, 18), mat("#fff9e9", 0.18), headPivot, [x, 0.22, 0.575], { scale: [1.05, 1.12, 0.46] });
    makeMesh(new THREE.SphereGeometry(0.037, 20, 16), eyeMat, headPivot, [x + (x < 0 ? 0.01 : -0.01), 0.22, 0.615], { scale: [0.92, 1.08, 0.55] });
    makeMesh(new THREE.SphereGeometry(0.012, 12, 10), mat("#ffffff", 0.08), headPivot, [x + 0.018, 0.244, 0.639]);
    makeMesh(new RoundedBoxGeometry(0.16, 0.035, 0.035, 2, 0.015), mat("#9b542f", 0.9), headPivot, [x, 0.37, 0.56], { rotation: [0, 0, x < 0 ? -0.12 : 0.12] });
  }
  for (const x of [-0.39, 0.39]) makeMesh(new THREE.SphereGeometry(0.13, 20, 16), mat("#e78975", 0.9), headPivot, [x, -0.04, 0.52], { scale: [1.15, 0.56, 0.3] });
  makeMesh(new THREE.SphereGeometry(0.29, 28, 22), muzzleMat, headPivot, [0, -0.09, 0.57], { scale: [1, 0.8, 0.62] });
  makeMesh(new THREE.SphereGeometry(0.104, 24, 18), noseMat, headPivot, [0, 0.02, 0.789], { scale: [1.18, 0.76, 0.58] });
  const mouth = new THREE.Group(); mouth.position.set(0, -0.22, 0.72); headPivot.add(mouth);
  makeMesh(new THREE.TorusGeometry(0.1, 0.018, 6, 18, Math.PI), mat("#754b3a", 0.88), mouth, [0, 0, 0], { rotation: [0, 0, Math.PI] });

  const leftArm = makeBearLimb(body, -0.48, 0.35, true, fur, "#e38a48");
  const rightArm = makeBearLimb(body, 0.48, 0.35, true, fur, "#e38a48");
  const leftLeg = makeBearLimb(root, -0.26, 0.48, false, fur, "#e38a48");
  const rightLeg = makeBearLimb(root, 0.26, 0.48, false, fur, "#e38a48");

  const scarf = new THREE.Group(); scarf.position.set(0, 0.24, 0); body.add(scarf);
  makeMesh(new THREE.TorusGeometry(0.4, 0.13, 12, 38), mat("#f4c545", 0.84), scarf, [0, 0, 0], { rotation: [Math.PI / 2, 0, 0], scale: [1.02, 1, 0.92] });
  const scarfTail = makeMesh(new RoundedBoxGeometry(0.25, 0.64, 0.14, 4, 0.08), mat("#f0bd3d", 0.85), scarf, [0.23, -0.33, 0.28], { rotation: [0.04, 0, -0.18] });
  scarfTail.castShadow = true;
  makeMesh(new THREE.SphereGeometry(0.16, 22, 16), mat("#f6ca4e", 0.82), scarf, [0.19, -0.12, 0.36], { scale: [0.85, 1.05, 0.7] });
  for (let stitch = 0; stitch < 4; stitch += 1) {
    makeMesh(new RoundedBoxGeometry(0.14, 0.015, 0.012, 1, 0.005), mat("#ffe184", 0.85), scarf, [0.23, -0.23 - stitch * 0.1, 0.36]);
  }
  const badge = new THREE.Group(); badge.position.set(0.3, -0.16, 0.39); scarf.add(badge);
  makeMesh(new THREE.SphereGeometry(0.19, 28, 22), new THREE.MeshPhysicalMaterial({ color: "#f8cb58", roughness: 0.34, metalness: 0.1, clearcoat: 0.8 }), badge, [0, 0, 0.04]);
  makeMesh(new THREE.SphereGeometry(0.105, 20, 16), mat("#ffeaa0", 0.48), badge, [0, 0, 0.147]);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const ray = makeMesh(new THREE.ConeGeometry(0.045, 0.115, 8), materials.gold, badge, [Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.04]);
    ray.rotation.z = -a;
  }

  const tail = makeMesh(new THREE.SphereGeometry(0.22, 20, 16), lightFur, body, [0, -0.05, -0.62], { scale: [0.84, 0.9, 0.8] });
  createBearFur(tail, 0.012, 0.03, 100, "#ed9850");
  root.userData = { body, headPivot, leftArm, rightArm, leftLeg, rightLeg, idleY: root.position.y, walking: false, gesture: "idle" };
  return root;
}

function makeBearLimb(parent, x, y, arm, fur, fiberColor) {
  const pivot = new THREE.Group(); pivot.position.set(x, y, arm ? 0.04 : 0);
  const pivotParent = arm ? parent : parent;
  pivotParent.add(pivot);
  const length = arm ? 0.69 : 0.58;
  const capsule = makeMesh(new THREE.CapsuleGeometry(arm ? 0.2 : 0.23, arm ? 0.29 : 0.24, 7, 16), fur, pivot, [0, -length * 0.43, 0], { scale: [1, 1, 0.9] });
  createBearFur(capsule, 0.012, 0.032, arm ? 210 : 190, fiberColor);
  makeMesh(new THREE.SphereGeometry(arm ? 0.205 : 0.25, 22, 16), fur, pivot, [0, -length * 0.82, arm ? 0.055 : 0.1], { scale: [1.03, 0.9, 1.12] });
  if (!arm) {
    makeMesh(new THREE.SphereGeometry(0.037, 12, 10), mat("#a95d39", 0.9), pivot, [-0.08, -length * 0.84, 0.28], { scale: [1, 0.64, 0.4] });
    makeMesh(new THREE.SphereGeometry(0.037, 12, 10), mat("#a95d39", 0.9), pivot, [0.08, -length * 0.84, 0.28], { scale: [1, 0.64, 0.4] });
  }
  return pivot;
}

function createFurTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(128, 128);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const value = 100 + Math.floor(Math.random() * 90);
    pixels.data[index] = value;
    pixels.data[index + 1] = value;
    pixels.data[index + 2] = value;
    pixels.data[index + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 5);
  return texture;
}

function buildNavmesh() {
  const step = 0.55, minX = -9.1, maxX = 9.1, minZ = -6.1, maxZ = 6.1;
  const nx = Math.round((maxX - minX) / step), nz = Math.round((maxZ - minZ) / step);
  const vertexIndices = new Map(), positions = [], indices = [];
  const blocked = Object.values(places).map((p) => ({ x: p.x, z: p.z, r: p.kind === "lighthouse" ? 1.4 : 1.32 }));
  const key = (ix, iz) => `${ix}:${iz}`;
  const addVertex = (ix, iz) => {
    const id = key(ix, iz);
    if (vertexIndices.has(id)) return vertexIndices.get(id);
    const x = minX + ix * step, z = minZ + iz * step;
    const index = positions.length / 3;
    positions.push(x, islandSurface(x, z) + 0.1, z); vertexIndices.set(id, index); return index;
  };
  for (let iz = 0; iz < nz; iz += 1) for (let ix = 0; ix < nx; ix += 1) {
    const x = minX + (ix + 0.5) * step, z = minZ + (iz + 0.5) * step;
    const ellipse = (x * x) / 90 + (z * z) / 42;
    if (ellipse > 0.88 || blocked.some((b) => (x - b.x) ** 2 + (z - b.z) ** 2 < b.r ** 2)) continue;
    const a = addVertex(ix, iz), b = addVertex(ix + 1, iz), c = addVertex(ix + 1, iz + 1), d = addVertex(ix, iz + 1);
    indices.push(a, d, b, b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  pathfinding = new Pathfinding();
  try { pathfinding.setZoneData(zoneId, Pathfinding.createZone(geometry)); navmeshReady = true; }
  catch { navmeshReady = false; }
}

function closestWalkPoint(x, z) {
  const point = new THREE.Vector3(x, islandSurface(x, z) + 0.1, z);
  if (!navmeshReady) return point;
  try {
    const group = pathfinding.getGroup(zoneId, point);
    return pathfinding.getClosestNode(point, zoneId, group, true)?.centroid?.clone() || point;
  } catch { return point; }
}

function getPath(target) {
  const from = bear.position.clone();
  from.y = islandSurface(from.x, from.z) + 0.1;
  const approach = closestWalkPoint(target.x - Math.sign(target.x || 1) * 1.42, target.z - Math.sign(target.z || 1) * 0.92);
  if (navmeshReady) {
    try {
      const group = pathfinding.getGroup(zoneId, from);
      const path = pathfinding.findPath(from, approach, zoneId, group);
      if (path?.length) return [from, ...path.map((point) => point.clone())];
    } catch { /* use the mapped stone path below */ }
  }
  const midX = target.x * 0.48, midZ = target.z * 0.48;
  return [from, new THREE.Vector3(midX, islandSurface(midX, midZ) + 0.1, midZ), approach];
}

function simplifyPath(points) {
  if (points.length <= 3) return points;
  const result = [points[0]];
  let lastDirection = null;
  for (let i = 1; i < points.length - 1; i += 1) {
    const direction = points[i].clone().sub(points[i - 1]).normalize();
    if (!lastDirection || direction.dot(lastDirection) < 0.985 || i % 5 === 0) result.push(points[i]);
    lastDirection = direction;
  }
  result.push(points[points.length - 1]);
  return result;
}

function walkPath(points, durationScale = 1) {
  const route = simplifyPath(points);
  const curve = new THREE.CatmullRomCurve3(route, false, "centripetal", 0.12);
  const duration = Math.max(reducedMotion ? 500 : 1050, curve.getLength() * (reducedMotion ? 190 : 315) * durationScale);
  const state = { t: 0 };
  bear.userData.walking = true;
  return new Promise((resolve) => {
    new TWEEN.Tween(state, true).to({ t: 1 }, duration).easing(TWEEN.Easing.Quadratic.InOut).onUpdate(() => {
      const p = curve.getPointAt(state.t), direction = curve.getTangentAt(state.t);
      bear.position.set(p.x, islandSurface(p.x, p.z) + 0.03 + Math.abs(Math.sin(state.t * Math.PI * 18)) * 0.045, p.z);
      bear.rotation.y = Math.atan2(direction.x, direction.z);
      animateBearWalk(state.t * curve.getLength());
    }).onComplete(() => { bear.userData.walking = false; animateBearWalk(0); resolve(); }).start();
  });
}

function animateBearWalk(distance) {
  const phase = distance * 5.4;
  bear.userData.leftArm.rotation.x = Math.sin(phase) * 0.24;
  bear.userData.rightArm.rotation.x = -Math.sin(phase) * 0.24;
  bear.userData.leftLeg.rotation.x = -Math.sin(phase) * 0.44;
  bear.userData.rightLeg.rotation.x = Math.sin(phase) * 0.44;
}

function focusCamera(point, zoom = 1.5, duration = 850) {
  if (cameraFocusTween) cameraFocusTween.stop();
  const targetState = { x: controls.target.x, y: controls.target.y, z: controls.target.z, zoom: camera.zoom };
  const start = { ...targetState };
  const offset = camera.position.clone().sub(controls.target);
  const cameraTarget = new THREE.Vector3(point.x, point.y + 0.7, point.z);
  const goal = { x: cameraTarget.x, y: cameraTarget.y, z: cameraTarget.z, zoom };
  controls.enabled = false;
  return new Promise((resolve) => {
    cameraFocusTween = new TWEEN.Tween(start, true).to(goal, reducedMotion ? 160 : duration).easing(TWEEN.Easing.Cubic.InOut).onUpdate(() => {
      controls.target.set(start.x, start.y, start.z);
      camera.position.set(start.x + offset.x, start.y + offset.y, start.z + offset.z);
      camera.zoom = start.zoom; camera.updateProjectionMatrix();
    }).onComplete(() => { controls.target.set(goal.x, goal.y, goal.z); camera.position.set(goal.x + offset.x, goal.y + offset.y, goal.z + offset.z); camera.zoom = goal.zoom; camera.updateProjectionMatrix(); cameraFocusTween = null; resolve(); }).start();
  });
}

function returnCamera(duration = 850) {
  if (!overview) return Promise.resolve();
  if (cameraFocusTween) cameraFocusTween.stop();
  const state = { x: controls.target.x, y: controls.target.y, z: controls.target.z, zoom: camera.zoom, t: 0 };
  const startOffset = camera.position.clone().sub(controls.target);
  const targetOffset = overview.position.clone().sub(overview.target);
  const goal = { x: overview.target.x, y: overview.target.y, z: overview.target.z, zoom: overview.zoom, t: 1 };
  controls.enabled = false;
  return new Promise((resolve) => {
    cameraFocusTween = new TWEEN.Tween(state, true).to(goal, reducedMotion ? 160 : duration).easing(TWEEN.Easing.Cubic.InOut).onUpdate(() => {
      controls.target.set(state.x, state.y, state.z);
      const offset = startOffset.clone().lerp(targetOffset, state.t ?? 0);
      camera.position.set(state.x + offset.x, state.y + offset.y, state.z + offset.z);
      camera.zoom = state.zoom; camera.updateProjectionMatrix();
    }).onComplete(() => {
      controls.target.copy(overview.target); camera.position.copy(overview.position); camera.zoom = overview.zoom; camera.updateProjectionMatrix(); controls.enabled = true; cameraFocusTween = null; resolve();
    }).start();
  });
}

function tweenDoor(place, open) {
  const door = doors.get(place);
  if (!door) return Promise.resolve();
  const state = { angle: door.rotation.y };
  const angle = open ? -1.02 : 0;
  return new Promise((resolve) => new TWEEN.Tween(state, true).to({ angle }, reducedMotion ? 100 : 380).easing(TWEEN.Easing.Cubic.Out).onUpdate(() => { door.rotation.y = state.angle; }).onComplete(resolve).start());
}

function setBubble(text, visible = true) {
  bubble.textContent = text;
  bubble.classList.toggle("is-hidden", !visible);
}

async function travelTo(placeId) {
  if (isTravelling || !places[placeId]) return;
  if (activePlace) {
    if (hasOpenFeature()) return;
    await returnToIsland();
  }
  isTravelling = true; activePlace = placeId; world.classList.add("is-travelling");
  labels.forEach((label) => { label.disabled = true; label.classList.toggle("is-active", label.dataset.islandPlace === placeId); });
  const place = places[placeId]; setBubble(`贝贝正沿着小路前往${place.title}…`);
  const path = getPath(place);
  await walkPath(path);
  await tweenDoor(placeId, true);
  const entrance = bear.position.clone();
  const inside = new THREE.Vector3(place.x, islandSurface(place.x, place.z) + 0.03, place.z).lerp(entrance, 0.42);
  await walkPath([entrance, inside], 0.55);
  const previous = overview || { position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
  if (!overview) overview = { position: previous.position.clone(), target: previous.target.clone(), zoom: previous.zoom };
  await focusCamera(new THREE.Vector3(place.x, islandSurface(place.x, place.z) + 1, place.z), Math.min(1.55, overview.zoom * 1.55), 760);
  isTravelling = false; world.classList.remove("is-travelling"); labels.forEach((label) => { label.disabled = false; });
  setBubble(place.message);
  enterFeature(placeId);
}

function hasOpenFeature() {
  return [...document.querySelectorAll("dialog")].some((dialog) => dialog.open && dialog.id !== "accessDialog");
}

function enterFeature(placeId) {
  const place = places[placeId];
  if (!place) return;
  if (place.kind === "mood") {
    if (window.openShare) window.openShare("write");
    return;
  }
  if (place.kind === "music") {
    openFeaturePanel(placeId);
    return;
  }
  if (place.kind === "art") {
    openFeaturePanel(placeId);
    return;
  }
  if (place.kind === "rhythm") {
    if (!window.openIslandRhythm) window.dispatchEvent(new CustomEvent("island:open-rhythm"));
    else window.openIslandRhythm();
    return;
  }
  if (place.kind === "lighthouse") {
    document.querySelector("#appointmentOpen")?.click();
    return;
  }
  if (place.kind === "observatory") openFeaturePanel(placeId);
}

const originalLocations = new Map();
function moveNode(node, parent) {
  if (!node || !parent) return;
  if (!originalLocations.has(node)) originalLocations.set(node, { parent: node.parentElement, next: node.nextElementSibling });
  parent.append(node);
  node.hidden = false;
}
function restoreNodes() {
  for (const [node, original] of [...originalLocations.entries()].reverse()) {
    if (!original.parent) continue;
    if (original.next?.parentElement === original.parent) original.parent.insertBefore(node, original.next);
    else original.parent.append(node);
    if (node.id === "grownupsView") node.hidden = true;
    originalLocations.delete(node);
  }
}

function openFeaturePanel(placeId) {
  const place = places[placeId];
  const panel = document.querySelector("#islandFeatureDialog");
  const body = document.querySelector("#islandFeatureBody");
  body.replaceChildren();
  document.querySelector("#islandFeatureTitle").textContent = place.title;
  document.querySelector("#islandFeatureKicker").textContent = placeId === "observatory" ? "只看主动分享的线索" : "贝贝带你来看看";

  if (placeId === "art") {
    const tools = document.createElement("div"); tools.className = "island-art-tools";
    const images = document.querySelector("#imageOpen"); const videos = document.querySelector("#videoOpen");
    if (images) { images.textContent = "看看本机图片"; moveNode(images, tools); }
    if (videos) { videos.textContent = "从视频留下一格画面"; moveNode(videos, tools); }
    const hum = document.createElement("button");
    hum.type = "button";
    hum.textContent = "哼一段，让声音变成线";
    hum.addEventListener("click", () => document.querySelector("#humDialog").showModal());
    tools.append(hum);
    const generative = document.createElement("button");
    generative.type = "button";
    generative.textContent = "生成一幅心情动态画";
    generative.addEventListener("click", () => window.openGenerativeArt?.());
    tools.append(generative);
    body.append(tools);
    const zone = document.querySelector("#createZone");
    moveNode(zone, body);
    requestAnimationFrame(() => window.resizeCanvas?.());
  } else if (placeId === "music") {
    const panelNode = document.querySelector("#musicHousePanel");
    const form = document.querySelector("#musicSearchForm");
    moveNode(panelNode, body); panelNode.hidden = false;
    moveNode(form, body); form.hidden = false;

    requestAnimationFrame(() => document.querySelector("#musicSearchInput")?.focus({ preventScroll: true }));
  } else if (placeId === "observatory") {
    const grownups = document.querySelector("#grownupsView");
    moveNode(grownups, body); grownups.hidden = false;
    window.renderDashboard?.();
  }
  if (!panel.open) panel.showModal();
}

async function returnToIsland() {
  if (!activePlace || isTravelling) return;
  isTravelling = true;
  const placeId = activePlace;
  const place = places[placeId];
  const center = new THREE.Vector3(0, islandSurface(0, 0) + 0.03, 0.03);
  const entrance = bear.position.clone();
  const outside = new THREE.Vector3(place.x - Math.sign(place.x || 1) * 1.25, islandSurface(place.x, place.z) + 0.03, place.z - Math.sign(place.z || 1) * 0.75);
  await tweenDoor(placeId, false);
  await walkPath([entrance, outside], 0.55);
  const home = closestWalkPoint(0, 0);
  await walkPath([bear.position.clone(), home, center]);
  await returnCamera();
  bear.position.copy(center); bear.rotation.y = 0;
  activePlace = ""; isTravelling = false;
  labels.forEach((label) => { label.classList.remove("is-active"); label.disabled = false; });
  world.classList.remove("is-travelling");
  setBubble("贝贝回来啦。你可以再去岛上的其他地方看看。");
  restoreNodes();
}

function scheduleIslandReturn() {
  queueMicrotask(() => {
    if (!activePlace || isTravelling || hasOpenFeature()) return;
    returnToIsland();
  });
}

function setupFeatureIntegration() {
  document.querySelector("#islandBack").addEventListener("click", () => {
    const dialog = document.querySelector("#islandFeatureDialog");
    if (dialog.open) dialog.close();
  });
  document.querySelector("#islandFeatureDialog").addEventListener("close", scheduleIslandReturn);
  for (const dialog of document.querySelectorAll("dialog")) {
    if (dialog.id === "accessDialog" || dialog.id === "islandFeatureDialog") continue;
    dialog.addEventListener("close", scheduleIslandReturn);
  }
  document.querySelector("#musicSearchForm").addEventListener("submit", () => setBubble("正在找找这首歌…", false));
  document.querySelector("#musicResults").addEventListener("click", () => setBubble("希望这首歌陪你一会儿。", true));
  document.querySelector("#islandWorld .island-brand").addEventListener("click", (event) => { event.preventDefault(); if (activePlace) returnToIsland(); });
  window.openIslandFeature = (name) => {
    const placeId = name === "draw" || name === "canvas" ? "art" : name;
    travelTo(placeId);
  };
  window.returnToIsland = returnToIsland;
  window.openIslandRhythm = () => window.openRhythm();
  document.querySelector("#rhythmDialog").addEventListener("close", scheduleIslandReturn);
  document.querySelector("#musicTunePlay").addEventListener("click", () => window.playTune?.());
  document.querySelector("#islandFeatureDialog").addEventListener("cancel", (event) => { event.preventDefault(); document.querySelector("#islandFeatureDialog").close(); });
  document.querySelector("#humDialog").addEventListener("close", scheduleIslandReturn);
  for (const dialog of document.querySelectorAll("dialog.share-dialog")) {
    if (dialog.id === "accessDialog") continue;
    const back = document.createElement("button");
    back.type = "button";
    back.className = "island-return-control";
    back.textContent = "↶ 回到小岛";
    back.addEventListener("click", () => dialog.close());
    dialog.prepend(back);
  }
}

function createNavAndBuildings() {
  buildIslandTerrain();
  buildVillage();
  createDecor();
  buildNavmesh();
  bear = makeBear();
  for (const [key, place] of Object.entries(places)) labelWorldPositions.set(key, place.label);
}

function updateLabels() {
  for (const label of labels) {
    const point = labelWorldPositions.get(label.dataset.islandPlace);
    if (!point) continue;
    const projected = point.clone().project(camera);
    let x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    let y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
    if (label.dataset.islandPlace === "lighthouse") y -= window.innerWidth < 760 ? 44 : 24;
    if (label.dataset.islandPlace === "observatory" && window.innerWidth < 760) x += 30;
    const visible = projected.z < 1 && x > 12 && x < window.innerWidth - 12 && y > 45 && y < window.innerHeight - 46;
    label.style.left = `${x}px`; label.style.top = `${y}px`;
    label.classList.toggle("is-visible", visible);
  }
}

function addPointerInteraction() {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down = null;
  const cast = (event) => {
    pointer.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(clickTargets, false)[0]?.object?.userData.place || "";
  };
  renderer.domElement.addEventListener("pointerdown", (event) => { down = { x: event.clientX, y: event.clientY, id: event.pointerId }; });
  renderer.domElement.addEventListener("pointerup", (event) => {
    if (!down || down.id !== event.pointerId) return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y); down = null;
    if (moved > 7 || isTravelling || hasOpenFeature()) return;
    const placeId = cast(event); if (placeId) travelTo(placeId);
  });
  renderer.domElement.addEventListener("pointermove", (event) => {
    if (down || isTravelling || hasOpenFeature()) return;
    const placeId = cast(event);
    renderer.domElement.style.cursor = placeId ? "pointer" : "grab";
    labels.forEach((label) => label.classList.toggle("is-active", Boolean(placeId) && label.dataset.islandPlace === placeId));
  });
  labels.forEach((label) => label.addEventListener("click", () => travelTo(label.dataset.islandPlace)));
}

function resize() {
  const width = Math.max(1, window.innerWidth), height = Math.max(1, window.innerHeight), aspect = width / height;
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, aspect < 0.72 ? 1.25 : 1.65));
  const viewHeight = aspect < 0.72 ? 23 / aspect : aspect < 1.05 ? 27 : 19.8;
  camera.left = -viewHeight * aspect / 2; camera.right = viewHeight * aspect / 2;
  camera.top = viewHeight / 2; camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
  if (aspect < 0.72) {
    controls.minAzimuthAngle = -0.32; controls.maxAzimuthAngle = 0.32;
    if (!activePlace) { camera.position.set(0.1, 23.5, 27); controls.target.set(0, 1.1, 0); camera.zoom = 1; }
  } else {
    controls.minAzimuthAngle = -0.75; controls.maxAzimuthAngle = 0.75;
    if (!activePlace) { camera.position.set(21, 21, 27); controls.target.set(0, 1.05, 0); camera.zoom = 1; }
  }
  camera.updateProjectionMatrix(); controls.update();
  if (!activePlace) overview = { position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
  updateLabels();
}

function animate(time) {
  requestAnimationFrame(animate);
  TWEEN.update(time);
  controls.update();
  const seconds = time * 0.001;
  const wave = sea.geometry.attributes.position;
  const base = sea.userData.waveBase;
  for (let i = 0; i < wave.count; i += 1) {
    const x = base[i * 3], z = base[i * 3 + 1];
    wave.setY(i, Math.sin(x * 0.15 + seconds * 0.74) * 0.035 + Math.cos(z * 0.19 - seconds * 0.62) * 0.026);
  }
  wave.needsUpdate = true; sea.geometry.computeVertexNormals();
  for (const cloud of clouds) {
    cloud.group.position.x += cloud.speed * (reducedMotion ? 0.25 : 1);
    if (cloud.group.position.x > 18) cloud.group.position.x = -18;
  }
  for (const sway of sways) sway.object.rotation[sway.axis] = Math.sin(seconds * 0.8 + sway.phase) * sway.amount;
  for (const light of flickers) {
    if (light.object.isLight) light.object.intensity = light.baseIntensity + Math.sin(seconds * 2.2 + light.phase) * light.amplitude;
    else light.object.position.y = light.baseY + Math.sin(seconds * 1.7 + light.phase) * light.amplitude;
  }
  if (bear) {
    const idle = Math.sin(seconds * 1.6);
    if (!bear.userData.walking) {
      bear.position.y = bear.userData.idleY + Math.sin(seconds * 1.9) * 0.035;
      bear.userData.body.rotation.z = Math.sin(seconds * 1.1) * 0.018;
      bear.userData.headPivot.rotation.x = Math.sin(seconds * 1.3) * 0.025;
      bear.userData.leftArm.rotation.z = Math.max(0, idle) * 0.035;
      bear.userData.rightArm.rotation.z = Math.max(0, -idle) * 0.035;
    }
  }
  updateLabels();
  renderer.render(scene, camera);
}

function init() {
  try {
    createNavAndBuildings();
    setupFeatureIntegration();
    addPointerInteraction();
    resize();
    window.addEventListener("resize", resize, { passive: true });
    requestAnimationFrame(animate);
    enhanceIslandWithKayKit().finally(() => loadState.classList.add("is-ready"));
  } catch (error) {
    console.error("心情小岛启动失败。", error);
    loadState.textContent = "小岛加载遇到问题，请刷新页面或换用支持 WebGL 的浏览器。";
    loadState.classList.add("is-error");
    labels.forEach((label, index) => {
      label.style.left = `${18 + (index % 3) * 32}%`;
      label.style.top = `${42 + Math.floor(index / 3) * 14}%`;
      label.classList.add("is-visible");
      label.addEventListener("click", () => enterFeature(label.dataset.islandPlace));
    });
  }
}

init();
