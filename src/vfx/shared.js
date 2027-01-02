import * as THREE from "three";

export const MAX_EFFECTS = 560;

// Smooth teardrop water-droplet geometry (+Y rounded nose, -Y tapered trailing tail)
function createWaterDropGeometry() {
  const pts = [
    new THREE.Vector2(0.0, -1.35),
    new THREE.Vector2(0.14, -0.92),
    new THREE.Vector2(0.32, -0.42),
    new THREE.Vector2(0.5, 0.05),
    new THREE.Vector2(0.52, 0.44),
    new THREE.Vector2(0.36, 0.78),
    new THREE.Vector2(0.14, 0.96),
    new THREE.Vector2(0.0, 1.0)
  ];
  return new THREE.LatheGeometry(pts, 10);
}

// Sculpted fluted splash-crown geometry with smooth rounded liquid wave peaks & flared rim!
function createSplashCrownGeometry() {
  const geo = new THREE.CylinderGeometry(0.68, 0.22, 0.9, 24, 5, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + 0.45) / 0.9;
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);
    // Graceful concave splash bell flaring gently outward at upper lip
    const flare = 0.82 + Math.pow(t, 1.65) * 0.52;
    // Soft undulating liquid rim waves (rounded crests, never ice-crystal spikes!)
    const ridge = (Math.sin(ang * 5.0) * 0.16 + Math.cos(ang * 3.0 + 0.8) * 0.09) * Math.pow(t, 1.6);
    const outR = r * (flare + ridge * 0.22);
    pos.setXYZ(i, Math.cos(ang) * outR, y + ridge * 0.34, Math.sin(ang) * outR);
  }
  geo.computeVertexNormals();
  return geo;
}

// Soft curved arcing liquid ribbon sheet (rounded teardrop profile arching naturally with gravity!)
function createWaterJetGeometry() {
  const geo = new THREE.SphereGeometry(0.14, 8, 8);
  geo.scale(0.85, 3.2, 0.48);
  geo.translate(0, 0.42, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, y / 0.9));
    // Gentle outward-arcing liquid curve so ribbons look like flowing water sheets, never rigid spikes!
    const arch = Math.sin(t * Math.PI * 0.85) * 0.14;
    const taper = 0.55 + Math.sin(t * Math.PI) * 0.65;
    pos.setXYZ(i, x * taper, y, z * taper + arch);
  }
  geo.computeVertexNormals();
  return geo;
}

export const SHARED_GEOS = Object.freeze({
  sphere: new THREE.SphereGeometry(1, 10, 8),
  smoothSphere: new THREE.SphereGeometry(1, 12, 10),
  spark: new THREE.OctahedronGeometry(0.072, 0),
  puff: new THREE.IcosahedronGeometry(1, 0),
  debris: new THREE.BoxGeometry(0.068, 0.048, 0.25),
  shard: new THREE.TetrahedronGeometry(0.11, 0),
  silkLine: new THREE.CylinderGeometry(0.026, 0.026, 1, 5),
  webRing: new THREE.TorusGeometry(1, 0.036, 5, 16),
  webGroundRing: new THREE.RingGeometry(0.76, 1.0, 14),
  webSpoke: new THREE.BoxGeometry(2.0, 0.016, 0.04),
  ring: new THREE.RingGeometry(0.84, 1.0, 36),
  thinRing: new THREE.RingGeometry(0.92, 1.0, 32),
  decal: new THREE.CircleGeometry(1, 16),
  slash: new THREE.RingGeometry(0.54, 1.0, 16, 1, -Math.PI * 0.44, Math.PI * 0.88),
  windArc: new THREE.RingGeometry(0.56, 1.0, 18, 1, -Math.PI * 0.4, Math.PI * 0.8),
  pinchArc: new THREE.RingGeometry(0.64, 1.0, 12, 1, -Math.PI * 0.3, Math.PI * 0.6),
  streak: new THREE.PlaneGeometry(0.24, 1.15),
  coneJet: new THREE.ConeGeometry(0.26, 0.9, 7, 1, true),
  splashCrown: createSplashCrownGeometry(),
  waterDrop: createWaterDropGeometry(),
  waterJet: createWaterJetGeometry(),
  wakeBlade: new THREE.PlaneGeometry(0.18, 0.92),
  bubble: new THREE.IcosahedronGeometry(1, 1),
  confetti: new THREE.PlaneGeometry(0.16, 0.24)
});

const textTextureCache = new Map();
const glowTextureCache = new Map();
const mistTextureCache = new Map();

export function getTextSpriteTexture(text, colorCss) {
  const key = text + "|" + colorCss;
  if (textTextureCache.has(key)) return textTextureCache.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 256, 72);
  ctx.font = "900 30px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "rgba(15, 28, 22, 0.92)";
  ctx.lineJoin = "round";
  ctx.strokeText(text, 128, 38);
  ctx.fillStyle = colorCss;
  ctx.fillText(text, 128, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textTextureCache.set(key, tex);
  return tex;
}

export function getSoftGlowTexture(hexCss = "#ffffff") {
  if (glowTextureCache.has(hexCss)) return glowTextureCache.get(hexCss);
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, hexCss);
  grad.addColorStop(0.45, hexCss);
  grad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  glowTextureCache.set(hexCss, tex);
  return tex;
}

// Fine airy water-spray mist / translucent foam puff texture (soft cloud of micro-droplets, never blocky!)
export function getWaterMistTexture(tint = "aqua") {
  if (mistTextureCache.has(tint)) return mistTextureCache.get(tint);
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 96, 96);

  const coreRgb = tint === "steam" ? "255,255,255" : tint === "acid" ? "226,252,235" : "234,252,255";
  const midRgb = tint === "steam" ? "226,242,252" : tint === "acid" ? "187,247,208" : "150,232,252";

  // Soft cloudy center mist
  const grad = ctx.createRadialGradient(48, 48, 4, 48, 48, 44);
  grad.addColorStop(0.0, `rgba(${coreRgb}, 0.72)`);
  grad.addColorStop(0.42, `rgba(${midRgb}, 0.36)`);
  grad.addColorStop(0.78, `rgba(${midRgb}, 0.1)`);
  grad.addColorStop(1.0, `rgba(${midRgb}, 0.0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 96, 96);

  // Subtle fine spray micro-specks around edges for authentic water-spray breakup!
  if (tint === "aqua") {
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.4;
      const dist = 14 + ((i * 19) % 24);
      const r = 1.4 + (i % 3) * 1.1;
      ctx.fillStyle = `rgba(240, 253, 255, ${0.42 - dist * 0.008})`;
      ctx.beginPath();
      ctx.arc(48 + Math.cos(ang) * dist, 48 + Math.sin(ang) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  mistTextureCache.set(tint, tex);
  return tex;
}

// Glossy translucent liquid water material (smooth specular highlight, never chalky flat-shaded clay!)
export function ownedWaterMaterial(color = 0xbef3ff, opacity = 0.72, extra = {}) {
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.15,
    roughness: 0.06,
    metalness: 0.18,
    transparent: true,
    opacity,
    flatShading: false,
    depthWrite: false,
    ...extra
  });
  material.userData.combatOwnedMaterial = true;
  return material;
}

export function ownedMaterial(color, opacity = 1, flatShading = false, extra = {}) {
  const material = flatShading
    ? new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, flatShading: true, roughness: 0.78, ...extra })
    : new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, ...extra });
  material.userData.combatOwnedMaterial = true;
  return material;
}

export function disposeObject(object) {
  if (object.parent) object.parent.remove(object);
  object.traverse((node) => {
    if (!node.isMesh && !node.isSprite) return;
    if (node.geometry?.userData.combatOwnedGeometry) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material?.userData.combatOwnedMaterial) material.dispose();
    }
  });
}
