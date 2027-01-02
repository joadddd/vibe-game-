import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const geometries = new Map();
const materials = new Map();
const textures = new Map();

// Smooth beveled rounded-box geometry for painted chunky toy-soldier parts (centered at origin, clean box UVs!)
export function createRoundedBoxGeometry(width, height, depth, radius = 0.02, bevelSegs = 2) {
  const r = Math.min(radius, width * 0.42, height * 0.42, depth * 0.42);
  const iw = Math.max(0.002, width - r * 2);
  const ih = Math.max(0.002, height - r * 2);
  const hw = iw * 0.5;
  const hh = ih * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh - r);
  shape.lineTo(hw, -hh - r);
  shape.quadraticCurveTo(hw + r, -hh - r, hw + r, -hh);
  shape.lineTo(hw + r, hh);
  shape.quadraticCurveTo(hw + r, hh + r, hw, hh + r);
  shape.lineTo(-hw, hh + r);
  shape.quadraticCurveTo(-hw - r, hh + r, -hw - r, hh);
  shape.lineTo(-hw - r, -hh);
  shape.quadraticCurveTo(-hw - r, -hh - r, -hw, -hh - r);

  const coreDepth = Math.max(0.002, depth - r * 2);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelSegments: bevelSegs,
    curveSegments: Math.max(2, bevelSegs + 1)
  });
  raw.translate(0, 0, -coreDepth * 0.5);
  // Strip flat ExtrudeGeometry normals/UVs and weld shared vertices so bevels shade silky-smooth like painted vinyl!
  raw.deleteAttribute("normal");
  raw.deleteAttribute("uv");
  const geo = mergeVertices(raw, 1e-4);
  raw.dispose();
  geo.computeVertexNormals();
  // Clean tri-planar style UVs so camo wraps evenly on front, side, and top faces!
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  const scale = 2.6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ax >= ay && ax >= az) {
      uvs[i * 2] = z * scale + 0.5;
      uvs[i * 2 + 1] = y * scale + 0.5;
    } else if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * scale + 0.5;
      uvs[i * 2 + 1] = z * scale + 0.5;
    } else {
      uvs[i * 2] = x * scale + 0.5;
      uvs[i * 2 + 1] = y * scale + 0.5;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geo;
}

// Smooth welded LatheGeometry builder for military BDU bloused trousers & tapered tucked shins with concentric joint spheres!
export function createBlousedLimbLathe(profilePairs, radialSegs = 12) {
  const pts = profilePairs.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const raw = new THREE.LatheGeometry(pts, radialSegs);
  raw.deleteAttribute("normal");
  raw.deleteAttribute("uv");
  const geo = mergeVertices(raw, 1e-4);
  raw.dispose();
  geo.computeVertexNormals();
  // Clean seam-free tri-planar camo UVs on welded mesh!
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  const scale = 2.6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));
    if (ax >= ay && ax >= az) {
      uvs[i * 2] = z * scale + 0.5;
      uvs[i * 2 + 1] = y * scale + 0.5;
    } else if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * scale + 0.5;
      uvs[i * 2 + 1] = z * scale + 0.5;
    } else {
      uvs[i * 2] = x * scale + 0.5;
      uvs[i * 2 + 1] = y * scale + 0.5;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geo;
}

// Merge multiple transformed sub-geometries of the same material into a SINGLE shared BufferGeometry (drastically cuts draw calls!)
export function mergeNormalizedGeos(entries) {
  const prepared = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const posV = new THREE.Vector3();
  const sclV = new THREE.Vector3();

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const base = e.geo;
    const g = base.index ? base.toNonIndexed() : base.clone();
    // Strip extra attributes and ensure position + normal + uv exist consistently
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== "position" && attr !== "normal" && attr !== "uv") {
        g.deleteAttribute(attr);
      }
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const cnt = g.attributes.position.count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    posV.set(...(e.pos || [0, 0, 0]));
    euler.set(...(e.rot || [0, 0, 0]));
    quat.setFromEuler(euler);
    sclV.set(...(e.scale || [1, 1, 1]));
    mat4.compose(posV, quat, sclV);
    g.applyMatrix4(mat4);
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) throw new Error("Failed to merge soldier sub-geometries.");
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

// Shared muted tactical woodland/earth camo CanvasTexture for BOTH Blue & Red toy soldiers!
export function getMutedCamoTexture() {
  if (!textures.has("toy-muted-camo")) {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    // Clean muted olive-sage base (low saturation, painted miniature look without crushing into black in shadow)
    ctx.fillStyle = "#6b7a5d";
    ctx.fillRect(0, 0, size, size);

    // Deterministic organic rounded camo blotches tiled seamlessly across edges
    const blotches = [
      // Muted warm khaki patches
      { c: "#8c8569", list: [[36, 42, 46, 28, 0.3], [168, 74, 52, 30, -0.4], [108, 186, 56, 32, 0.2], [228, 210, 44, 26, -0.2]] },
      // Deep muted forest-moss patches
      { c: "#4a5846", list: [[92, 34, 48, 26, -0.3], [218, 128, 50, 30, 0.4], [48, 152, 54, 28, -0.25], [164, 236, 48, 24, 0.15]] },
      // Subtle dark bark accents
      { c: "#363f34", list: [[14, 96, 34, 18, 0.5], [136, 118, 36, 20, -0.35], [202, 24, 32, 18, 0.25], [76, 224, 38, 18, -0.2]] }
    ];
    for (const layer of blotches) {
      ctx.fillStyle = layer.c;
      for (const [cx, cy, rx, ry, rot] of layer.list) {
        // Draw wrapped across 3x3 periodic offsets so texture tiles seamlessly with zero seams!
        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            ctx.save();
            ctx.translate(cx + ox, cy + oy);
            ctx.rotate(rot);
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    textures.set("toy-muted-camo", tex);
  }
  return textures.get("toy-muted-camo");
}

// Smooth satin painted toy-figure material with subtle dark silhouette rim contour (separates muted camo cleanly from green grass with ZERO extra draw calls!)
export function toyMat(key, color, options = {}) {
  if (!materials.has(key)) {
    const rimStrength = options.rimStrength ?? 0.54;
    const matOpts = { ...options };
    delete matOpts.rimStrength;
    const mat = new THREE.MeshStandardMaterial({
      color,
      flatShading: false,
      roughness: 0.5,
      metalness: 0.05,
      ...matOpts
    });
    mat.customProgramCacheKey = () => `toy-rim-${rimStrength.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        `
        vec3 toyViewDir = normalize(vViewPosition);
        vec3 toyN = normalize(normal);
        float toyNdv = clamp(abs(dot(toyN, toyViewDir)), 0.0, 1.0);
        // Thin crisp dark silhouette rim ONLY at grazing edges to cleanly pop muted camo off bright grass!
        float darkRim = smoothstep(0.06, 0.28, toyNdv);
        vec3 rimBase = mix(gl_FragColor.rgb * 0.42, gl_FragColor.rgb, mix(1.0 - ${rimStrength.toFixed(2)}, 1.0, darkRim));
        // Soft painted satin sheen on rounded upper curves
        float topSheen = smoothstep(0.28, 0.88, toyN.y) * smoothstep(0.55, 0.12, toyNdv) * 0.13;
        gl_FragColor.rgb = rimBase + vec3(topSheen);
        #include <dithering_fragment>
        `
      );
    };
    materials.set(key, mat);
  }
  return materials.get(key);
}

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

export function teamRing(group, radius, team, tint, slim = false) {
  const matKey = (slim ? "team-ring-slim-mat-" : "team-ring-mat-") + team;
  if (!materials.has(matKey)) {
    materials.set(
      matKey,
      new THREE.MeshBasicMaterial({
        color: brightenHex(tint, slim ? 0.08 : 0.16),
        transparent: true,
        opacity: slim ? 0.38 : 0.84,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    );
  }
  const geoKey = slim ? "team-ring-slim-geo" : "team-ring-geo";
  const ring = new THREE.Mesh(
    geometry(geoKey, () => new THREE.RingGeometry(slim ? 0.91 : 0.76, slim ? 0.99 : 1.0, 28)),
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
