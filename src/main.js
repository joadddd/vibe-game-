import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ARENA } from "./units.js";
import { createInsectModel } from "./models.js";

const canvas = document.querySelector("#arena");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Canvas #arena is required.");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdce9e3);
scene.fog = new THREE.Fog(0xdce9e3, 55, 110);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 150);
camera.position.set(0, 18, 26);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

scene.add(new THREE.HemisphereLight(0xf3fbff, 0x829078, 2));
const sunlight = new THREE.DirectionalLight(0xfff3dc, 3);
sunlight.position.set(-8, 18, 10);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
sunlight.shadow.camera.left = -24;
sunlight.shadow.camera.right = 24;
sunlight.shadow.camera.top = 16;
sunlight.shadow.camera.bottom = -16;
sunlight.shadow.bias = -0.0002;
sunlight.shadow.radius = 5;
scene.add(sunlight);

// Ground's top is exactly y=0; the thin box extends down from that plane.
const ground = new THREE.Mesh(
  new THREE.BoxGeometry(ARENA.width, 0.12, ARENA.depth),
  new THREE.MeshStandardMaterial({ color: 0x91b980, roughness: 0.92 })
);
ground.position.y = -0.06;
ground.receiveShadow = true;
ground.name = "arena-ground";
scene.add(ground);

function addTeamTint(x, color) {
  const zone = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA.halfWidth, ARENA.depth),
    new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: 0.22, depthWrite: false })
  );
  zone.rotation.x = -Math.PI / 2;
  zone.position.set(x, 0.002, 0);
  scene.add(zone);
}
addTeamTint(-ARENA.width / 4, 0x8bb7ec);
addTeamTint(ARENA.width / 4, 0xe9a08b);

const boundary = new THREE.Group();
boundary.name = "arena-boundary";
const borderMaterial = new THREE.MeshStandardMaterial({ color: 0xe6eee2, roughness: 0.6 });
for (const [x, z, width, depth] of [
  [0, -ARENA.halfDepth, ARENA.width + 0.18, 0.14],
  [0, ARENA.halfDepth, ARENA.width + 0.18, 0.14],
  [-ARENA.halfWidth, 0, 0.14, ARENA.depth],
  [ARENA.halfWidth, 0, 0.14, ARENA.depth]
]) {
  const edge = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, depth), borderMaterial);
  edge.position.set(x, 0.04, z);
  edge.castShadow = true;
  boundary.add(edge);
}
scene.add(boundary);

const centerLine = new THREE.Mesh(
  new THREE.BoxGeometry(0.12, 0.025, ARENA.depth),
  new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.06 })
);
centerLine.position.set(0, 0.015, 0);
centerLine.name = "center-line";
scene.add(centerLine);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.minDistance = 18;
controls.maxDistance = 58;
controls.update();

const showcase = [];
function spawn(id, team, x, z, phase) {
  const model = createInsectModel(id, team);
  model.group.position.set(x, 0, z);
  model.group.rotation.y = team === "blue" ? Math.PI / 2 : -Math.PI / 2;
  model.group.userData.phase = phase;
  model.group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  scene.add(model.group);
  showcase.push(model);
}
for (const [team, side] of [["blue", -1], ["red", 1]]) {
  spawn("ant", team, side * 5.5, -2.7, 0);
  spawn("ant", team, side * 8.4, 0, 0.9);
  spawn("ant", team, side * 5.5, 2.7, 1.8);
  spawn("rhino", team, side * 13, 0, 0.45);
}

function resize() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize, { passive: true });
resize();

const clock = new THREE.Clock();
let elapsed = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  for (const model of showcase) {
    const phase = model.group.userData.phase;
    for (let i = 0; i < model.legs.length; i++) {
      const leg = model.legs[i];
      leg.rotation.z = Math.sin(elapsed * 3.2 + phase + i * 0.65) * 0.12;
      leg.rotation.x = Math.sin(elapsed * 2.1 + phase + i * 0.48) * 0.055;
    }
    model.body.rotation.x = Math.sin(elapsed * 1.7 + phase) * 0.02;
  }
  controls.update();
  renderer.render(scene, camera);
}
animate();