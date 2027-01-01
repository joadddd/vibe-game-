import * as THREE from "three";

const geometries = new Map();
const materials = new Map();
const textures = new Map();

export function geometry(key, create) {
  if (!geometries.has(key)) geometries.set(key, create());
  return geometries.get(key);
}

export function material(key, color, options = {}) {
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, ...options }));
  return materials.get(key);
}

export function flatMat(key, color, options = {}) {
  return material(key, color, { flatShading: true, roughness: 0.72, metalness: 0.08, ...options });
}

export function brightenHex(hex, amount = 0.16) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.05), Math.min(0.92, hsl.l + amount));
  return c.getHex();
}

export function mesh(parent, geom, mat, name, position, flashes) {
  const item = new THREE.Mesh(geom, mat);
  item.name = name;
  item.position.set(...position);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  if (flashes) flashes.push(item);
  return item;
}

export function addGooglyEyes(parent, eyeSpecs) {
  const whiteMat = material("googly-white", 0xffffff, { roughness: 0.38, metalness: 0 });
  const pupilMat = material("googly-pupil", 0x111111, { roughness: 0.15, metalness: 0 });
  const whiteGeo = geometry("googly-ball", () => new THREE.SphereGeometry(1, 10, 8));
  const pupilGeo = geometry("googly-dot", () => new THREE.SphereGeometry(0.52, 8, 6));
  eyeSpecs.forEach(([x, y, z, r, px = 0, py = 0], idx) => {
    const eye = new THREE.Group();
    eye.name = "googly-eye-" + idx;
    eye.position.set(x, y, z);
    const white = new THREE.Mesh(whiteGeo, whiteMat);
    white.scale.setScalar(r);
    white.castShadow = false;
    white.receiveShadow = false;
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.scale.setScalar(r);
    pupil.position.set(px * r, py * r, r * 0.68);
    pupil.castShadow = false;
    pupil.receiveShadow = false;
    eye.add(white, pupil);
    parent.add(eye);
  });
}

export function createLimbBox(parent, start, end, radius, mat, flashes, segs = 5, taperTop = 0.82) {
  const s = new THREE.Vector3(...start);
  const e = new THREE.Vector3(...end);
  const dir = e.clone().sub(s);
  const len = dir.length() || 0.01;
  const key = `limb-${segs}-${taperTop.toFixed(2)}`;
  const geom = geometry(key, () => new THREE.CylinderGeometry(taperTop, 1.0, 1, segs));
  const m = new THREE.Mesh(geom, mat);
  m.position.copy(s).addScaledVector(dir, 0.5);
  m.scale.set(radius, len, radius);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  if (flashes) flashes.push(m);
  return m;
}

export function addVentralBelly(parent, specs, mat, hitFlashMeshes) {
  const bellyGeo = geometry("ventral-sternite", () => new THREE.IcosahedronGeometry(1, 1));
  specs.forEach(([x, y, z, sx, sy, sz, rx = 0], idx) => {
    const plate = mesh(parent, bellyGeo, mat, "sternite-" + idx, [x, y, z], hitFlashMeshes);
    plate.scale.set(sx, sy, sz);
    if (rx) plate.rotation.x = rx;
  });
}

export function buildArticulatedLeg(parent, spec, hitFlashMeshes) {
  const {
    side,
    hipPos,
    kneeOffset,
    footOffset,
    radius,
    femurMat,
    tibiaMat,
    jointMat,
    footMat,
    gaitPhase = 0,
    swingAmp = 0.22,
    liftAmp = 0.24,
    kneeFlexAmp = 0.3,
    stanceExtendAmp = 0.06,
    name = "leg-pivot"
  } = spec;
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(hipPos[0], hipPos[1], hipPos[2]);
  parent.add(pivot);

  const jointGeo = geometry("leg-joint-ico", () => new THREE.IcosahedronGeometry(1, 0));
  const footGeo = geometry("leg-foot-pad", () => new THREE.CylinderGeometry(0.9, 1.25, 0.03, 5));

  // 1. Coxa (hip socket firmly anchored inside thorax/sternum)
  const coxa = mesh(pivot, jointGeo, jointMat || femurMat, "coxa", [0, 0, 0], hitFlashMeshes);
  coxa.scale.setScalar(radius * 1.42);

  // 2. Femur (chunkier 6-sided faceted segment tapering toward knee)
  createLimbBox(pivot, [0, 0, 0], kneeOffset, radius * 1.08, femurMat, hitFlashMeshes, 6, 0.78);

  // 3. Real hierarchical knee hinge joint (femur-tibia articulation)
  const kneePivot = new THREE.Group();
  kneePivot.name = name + "-knee";
  kneePivot.position.set(kneeOffset[0], kneeOffset[1], kneeOffset[2]);
  pivot.add(kneePivot);

  const knee = mesh(kneePivot, jointGeo, jointMat || femurMat, "knee-cap", [0, 0, 0], hitFlashMeshes);
  knee.scale.setScalar(radius * 1.18);

  const relFoot = [
    footOffset[0] - kneeOffset[0],
    footOffset[1] - kneeOffset[1],
    footOffset[2] - kneeOffset[2]
  ];

  // 4. Tibia (sleeker 5-sided lower leg segment attached to kneePivot)
  createLimbBox(kneePivot, [0, 0, 0], relFoot, radius * 0.78, tibiaMat || femurMat, hitFlashMeshes, 5, 0.62);

  // 5. Flat tarsus / foot pad planted squarely on ground (y = 0.015 for ground units -> bottom face y = 0)
  const foot = mesh(kneePivot, footGeo, footMat || tibiaMat || femurMat, "foot-pad", relFoot, hitFlashMeshes);
  foot.scale.set(radius * 1.15, 1, radius * 1.35);

  const reach = Math.max(0.18, Math.hypot(footOffset[0], footOffset[2]));
  const legRole = spec.legRole || (hipPos[2] > 0.14 ? "front" : hipPos[2] < -0.14 ? "hind" : "mid");

  pivot.userData = {
    side,
    gaitPhase,
    swingAmp,
    liftAmp,
    kneeFlexAmp,
    stanceExtendAmp,
    reach,
    legRole,
    hipZ: hipPos[2],
    kneePivot
  };
  return pivot;
}

function getContactShadowTexture() {
  if (!textures.has("contact-shadow")) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0.0, "rgba(12, 26, 12, 0.58)");
    grad.addColorStop(0.55, "rgba(12, 26, 12, 0.28)");
    grad.addColorStop(1.0, "rgba(12, 26, 12, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    textures.set("contact-shadow", tex);
  }
  return textures.get("contact-shadow");
}

export function contactShadow(group, rx = 0.7, rz = 0.9) {
  const key = "contact-shadow-mat";
  if (!materials.has(key)) {
    materials.set(
      key,
      new THREE.MeshBasicMaterial({
        map: getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      })
    );
  }
  const planeGeo = geometry("contact-shadow-plane", () => new THREE.PlaneGeometry(2, 2));
  const m = new THREE.Mesh(planeGeo, materials.get(key));
  m.name = "contact-shadow";
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.014;
  m.scale.set(rx, rz, 1);
  m.userData.baseScaleX = rx;
  m.userData.baseScaleZ = rz;
  m.renderOrder = 1;
  group.add(m);
  return m;
}

export function hpBar(group, height, tint) {
  const hpBarGroup = new THREE.Group();
  hpBarGroup.name = "hp-bar";
  hpBarGroup.position.y = height + 0.16;
  hpBarGroup.visible = false;

  const borderMatKey = "bar-border-basic";
  if (!materials.has(borderMatKey)) {
    materials.set(borderMatKey, new THREE.MeshBasicMaterial({ color: 0x0f1f17, side: THREE.DoubleSide }));
  }
  const trackMatKey = "bar-track-basic";
  if (!materials.has(trackMatKey)) {
    materials.set(trackMatKey, new THREE.MeshBasicMaterial({ color: 0x243b2f, side: THREE.DoubleSide }));
  }
  const fillMatKey = "bar-fill-basic-" + tint;
  if (!materials.has(fillMatKey)) {
    materials.set(fillMatKey, new THREE.MeshBasicMaterial({ color: brightenHex(tint, 0.1), side: THREE.DoubleSide }));
  }

  const border = new THREE.Mesh(geometry("bar-border", () => new THREE.PlaneGeometry(1.48, 0.19)), materials.get(borderMatKey));
  border.renderOrder = 4;
  const track = new THREE.Mesh(geometry("bar-track", () => new THREE.PlaneGeometry(1.38, 0.11)), materials.get(trackMatKey));
  track.position.z = 0.006;
  track.renderOrder = 5;

  // Left-anchored fill geometry so scaling .scale.x shrinks cleanly right-to-left!
  const fillGeo = geometry("bar-fill-left", () => {
    const g = new THREE.PlaneGeometry(1.36, 0.095);
    g.translate(0.68, 0, 0);
    return g;
  });
  const hpBarFill = new THREE.Mesh(fillGeo, materials.get(fillMatKey));
  hpBarFill.position.set(-0.68, 0, 0.012);
  hpBarFill.renderOrder = 6;

  hpBarGroup.add(border, track, hpBarFill);
  group.add(hpBarGroup);
  return { hpBarGroup, hpBarFill };
}

export function slowRing(group, radius) {
  const matKey = "status-slow-ring-mat";
  if (!materials.has(matKey)) {
    materials.set(
      matKey,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.62,
        depthWrite: false
      })
    );
  }
  const item = new THREE.Mesh(
    geometry("slow-ring-slim", () => new THREE.RingGeometry(0.92, 1.0, 24)),
    materials.get(matKey)
  );
  item.name = "slow-indicator";
  item.rotation.x = -Math.PI / 2;
  item.position.y = 0.038;
  item.scale.setScalar(radius);
  item.visible = false;
  item.renderOrder = 2;
  group.add(item);
  return item;
}

export function teamRing(group, radius, team, tint) {
  const matKey = "team-ring-mat-" + team;
  if (!materials.has(matKey)) {
    materials.set(
      matKey,
      new THREE.MeshBasicMaterial({
        color: brightenHex(tint, 0.16),
        transparent: true,
        opacity: 0.84,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    );
  }
  const ring = new THREE.Mesh(
    geometry("team-ring-geo", () => new THREE.RingGeometry(0.76, 1.0, 26)),
    materials.get(matKey)
  );
  ring.name = "team-ring";
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.024;
  ring.scale.setScalar(radius);
  ring.renderOrder = 2;
  group.add(ring);
  return ring;
}

export function highlightRing(group, radius) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3
  });
  mat.userData.unitOwnedHighlight = true;
  const ring = new THREE.Mesh(
    geometry("highlight-ring-geo", () => new THREE.RingGeometry(1.03, 1.24, 28)),
    mat
  );
  ring.name = "highlight-ring";
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.032;
  ring.scale.setScalar(radius);
  ring.visible = false;
  ring.renderOrder = 3;
  group.add(ring);
  return ring;
}

export function teamCrest(parent, yHeight, size, team, tint) {
  const g = new THREE.Group();
  g.name = "team-crest";
  const rimMatKey = "crest-rim-white";
  if (!materials.has(rimMatKey)) {
    materials.set(rimMatKey, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  }
  const coreMatKey = "crest-core-" + team;
  if (!materials.has(coreMatKey)) {
    materials.set(
      coreMatKey,
      new THREE.MeshStandardMaterial({
        color: brightenHex(tint, 0.14),
        emissive: tint,
        emissiveIntensity: 0.28,
        flatShading: true,
        roughness: 0.35
      })
    );
  }
  const rim = new THREE.Mesh(geometry("crest-octa", () => new THREE.OctahedronGeometry(1, 0)), materials.get(rimMatKey));
  rim.scale.set(size * 1.25, size * 0.42, size * 1.25);
  const core = new THREE.Mesh(geometry("crest-octa", () => new THREE.OctahedronGeometry(1, 0)), materials.get(coreMatKey));
  core.position.y = size * 0.16;
  core.scale.set(size, size * 0.52, size);
  g.add(rim, core);
  g.position.set(0, yHeight, 0);
  parent.add(g);
  return g;
}

export function disposeSharedAssets() {
  for (const item of geometries.values()) item.dispose();
  for (const item of materials.values()) item.dispose();
  for (const item of textures.values()) item.dispose();
  geometries.clear();
  materials.clear();
  textures.clear();
}
