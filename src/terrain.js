import * as THREE from "three";

// Shared terrain definition & O(1) queries for the expanded 88x52 Meadow & Deep Lakes diorama map.
// Features 3 vast 3-tier deep lakes:
//   - Shallow crystal turquoise shelf (d2 in [0.54, 0.97], depth ~0.04..0.34m)
//   - Deep navy-teal mid basin (d2 in [0.22, 0.54], depth ~0.34..0.92m)
//   - Abyssal center trench (d2 < 0.22, depth ~0.92..1.35m!)
// Auto-avoidance of lakes has been removed: all insects charge boldly straight into water combat!

export const WATER_LEVEL = -0.055;
export const DEEP_WATER_D2 = 0.54; // r < ~0.735 is deep lake water
export const ABYSS_WATER_D2 = 0.22; // r < ~0.469 is deepest dark trench

// 3 vast organic lakes scaled cleanly for the 88x52 arena (symmetric & fair for Blue vs Red)
export const TERRAIN_PUDDLES = Object.freeze([
  {
    id: "puddle-center-north",
    x: 0,
    z: -9.6,
    rx: 10.6,
    rz: 6.2,
    rot: 0.0,
    lobes: [
      { freq: 2, amp: 0.075, phase: 0.0 },
      { freq: 3, amp: 0.052, phase: Math.PI * 0.5 },
      { freq: 5, amp: 0.028, phase: Math.PI * 0.5 }
    ],
    steppingStones: [
      { angle: 2.72, radial: 0.81, r: 0.68, h: 0.16 },
      { angle: 0.42, radial: 0.81, r: 0.68, h: 0.16 },
      { angle: -1.12, radial: 0.84, r: 0.56, h: 0.14 },
      { angle: -2.02, radial: 0.84, r: 0.56, h: 0.14 },
      { angle: 1.98, radial: 0.85, r: 0.52, h: 0.13 },
      { angle: 1.16, radial: 0.85, r: 0.52, h: 0.13 }
    ]
  },
  {
    id: "puddle-south-west",
    x: -19.6,
    z: 11.4,
    rx: 8.6,
    rz: 5.4,
    rot: -0.2,
    lobes: [
      { freq: 2, amp: 0.082, phase: 0.4 },
      { freq: 3, amp: 0.058, phase: 1.1 },
      { freq: 4, amp: 0.03, phase: 2.3 }
    ],
    steppingStones: [
      { angle: 0.55, radial: 0.81, r: 0.62, h: 0.15 },
      { angle: 2.45, radial: 0.83, r: 0.54, h: 0.13 },
      { angle: -1.35, radial: 0.82, r: 0.58, h: 0.14 },
      { angle: -0.35, radial: 0.84, r: 0.5, h: 0.12 }
    ]
  },
  {
    id: "puddle-south-east",
    x: 19.6,
    z: 11.4,
    rx: 8.6,
    rz: 5.4,
    rot: 0.2,
    lobes: [
      { freq: 2, amp: 0.082, phase: -0.4 },
      { freq: 3, amp: 0.058, phase: Math.PI - 1.1 },
      { freq: 4, amp: 0.03, phase: -2.3 }
    ],
    steppingStones: [
      { angle: Math.PI - 0.55, radial: 0.81, r: 0.62, h: 0.15 },
      { angle: Math.PI - 2.45, radial: 0.83, r: 0.54, h: 0.13 },
      { angle: -Math.PI + 1.35, radial: 0.82, r: 0.58, h: 0.14 },
      { angle: Math.PI + 0.35, radial: 0.84, r: 0.5, h: 0.12 }
    ]
  }
]);

// Gentle rolling grass knolls scaled across 88x52 (symmetric around X, clear of lakes)
const HILLS = Object.freeze([
  { x: -31.0, z: -14.5, h: 1.05, sx: 10.5, sz: 7.5 },
  { x: 31.0, z: -14.5, h: 1.05, sx: 10.5, sz: 7.5 },
  { x: 0, z: 14.5, h: 0.82, sx: 9.8, sz: 6.4 },
  { x: -35.0, z: 15.0, h: 0.78, sx: 8.2, sz: 6.2 },
  { x: 35.0, z: 15.0, h: 0.78, sx: 8.2, sz: 6.2 },
  { x: -15.5, z: -0.8, h: 0.42, sx: 6.8, sz: 5.2 },
  { x: 15.5, z: -0.8, h: 0.42, sx: 6.8, sz: 5.2 }
]);

// Natural blocking boulders & fallen logs spaced harmoniously across the 88x52 arena
export const TERRAIN_OBSTACLES = Object.freeze([
  // Tall mossy corridor boulders framing the northern lake flanks
  { id: "rock-north-west", kind: "rock", x: -16.8, z: -15.6, radius: 2.35, height: 2.1, jumpable: false },
  { id: "rock-north-east", kind: "rock", x: 16.8, z: -15.6, radius: 2.35, height: 2.1, jumpable: false },
  // Jumpable low/medium meadow boulders
  { id: "rock-mid-west", kind: "rock", x: -9.5, z: 4.8, radius: 1.65, height: 1.15, jumpable: true },
  { id: "rock-mid-east", kind: "rock", x: 9.5, z: 4.8, radius: 1.65, height: 1.15, jumpable: true },
  { id: "rock-far-west", kind: "rock", x: -32.5, z: -2.2, radius: 1.85, height: 1.25, jumpable: true },
  { id: "rock-far-east", kind: "rock", x: 32.5, z: -2.2, radius: 1.85, height: 1.25, jumpable: true },
  // 2 mossy fallen logs with toadstools
  {
    id: "log-center-south",
    kind: "log",
    x: 0,
    z: 4.2,
    length: 6.4,
    angle: 0.28,
    radius: 1.0,
    height: 1.0,
    jumpable: true
  },
  {
    id: "log-back-west-east-mirror",
    kind: "log",
    x: 0,
    z: -20.2,
    length: 6.0,
    angle: -0.2,
    radius: 0.96,
    height: 0.98,
    jumpable: true
  }
]);

// Pre-expanded collision circles for ultra-fast O(1) collision, steering & placement checks
export const OBSTACLE_CIRCLES = Object.freeze(
  TERRAIN_OBSTACLES.flatMap((obs) => {
    if (obs.kind === "log") {
      const cos = Math.cos(obs.angle);
      const sin = Math.sin(obs.angle);
      const span = obs.length * 0.36;
      return [-1, 0, 1].map((k, idx) => ({
        id: `${obs.id}-${idx}`,
        parentId: obs.id,
        kind: "log",
        x: obs.x + cos * span * k,
        z: obs.z + sin * span * k,
        radius: obs.radius,
        height: obs.height,
        jumpable: obs.jumpable
      }));
    }
    return [{
      id: obs.id,
      parentId: obs.id,
      kind: obs.kind,
      x: obs.x,
      z: obs.z,
      radius: obs.radius,
      height: obs.height,
      jumpable: obs.jumpable
    }];
  })
);

// Species aquatic behavior inside the expanded deep lakes:
// - "fly": soar above water untouched (Bee, Butterfly)
// - "raft": Spider skims across water surface like a raft spider; Grasshopper kicks & paddles strongly!
// - "wade_deep": tall/heavy titans wade deeply submerged through the lake (Rhino, Stag Beetle, Mantis)
// - "swim": aquatic water-snake swimming across deep lakes (Centipede)
// - "shallow_only": small ground insects charge straight in too, struggling & slowly drowning in deep zones!
const WATER_CAPABILITY = Object.freeze({
  bee: "fly",
  butterfly: "fly",
  grasshopper: "raft",
  spider: "raft",
  rhino: "wade_deep",
  stag_beetle: "wade_deep",
  mantis: "wade_deep",
  centipede: "swim",
  ant: "shallow_only",
  acid_ant: "shallow_only",
  cockroach: "shallow_only",
  bombardier: "shallow_only"
});

export function getWaterCapability(unitId) {
  return WATER_CAPABILITY[unitId] || "shallow_only";
}

export function canCrossDeepWater(unitId) {
  return getWaterCapability(unitId) !== "shallow_only";
}

export function getPuddleOutlineScale(p, angle) {
  let scale = 1;
  const lobes = p.lobes;
  if (lobes) {
    for (let i = 0; i < lobes.length; i++) {
      const l = lobes[i];
      scale += Math.cos(angle * l.freq + l.phase) * l.amp;
    }
  }
  return scale;
}

export function getPuddleLocalPoint(p, angle, radialFactor = 1) {
  const s = getPuddleOutlineScale(p, angle) * radialFactor;
  return {
    lx: Math.cos(angle) * p.rx * s,
    lz: Math.sin(angle) * p.rz * s
  };
}

export function getPuddleWorldPoint(p, angle, radialFactor = 1) {
  const { lx, lz } = getPuddleLocalPoint(p, angle, radialFactor);
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return {
    x: p.x + lx * c + lz * s,
    z: p.z - lx * s + lz * c
  };
}

export function worldToPuddleLocal(p, x, z) {
  const dx = x - p.x;
  const dz = z - p.z;
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c
  };
}

export function getPuddleSteppingStones(p) {
  const list = p.steppingStones || [];
  return list.map((st) => {
    const { lx, lz } = getPuddleLocalPoint(p, st.angle, st.radial);
    const { x, z } = getPuddleWorldPoint(p, st.angle, st.radial);
    return { lx, lz, x, z, r: st.r, h: st.h, angle: st.angle };
  });
}

function puddleNormalizedDist2(p, x, z) {
  const { lx, lz } = worldToPuddleLocal(p, x, z);
  const nx = lx / p.rx;
  const nz = lz / p.rz;
  const baseR2 = nx * nx + nz * nz;
  if (baseR2 < 1e-8) return 0;
  const ang = Math.atan2(nz, nx);
  const outline = getPuddleOutlineScale(p, ang);
  return baseR2 / (outline * outline);
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function getWaterInfo(x, z) {
  for (let i = 0; i < TERRAIN_PUDDLES.length; i++) {
    const p = TERRAIN_PUDDLES[i];
    const d2 = puddleNormalizedDist2(p, x, z);
    if (d2 < 0.97) {
      const isDeep = d2 < DEEP_WATER_D2;
      const isAbyss = d2 < ABYSS_WATER_D2;
      const bedY = getTerrainHeight(x, z);
      const depth = Math.max(0.02, WATER_LEVEL - bedY);
      let sx = x - p.x;
      let sz = z - p.z;
      const sd = Math.hypot(sx, sz);
      if (sd > 1e-4) { sx /= sd; sz /= sd; } else { sx = 0; sz = 1; }
      return {
        inWater: true,
        isDeep,
        isAbyss,
        puddle: p,
        depth,
        normalizedDist2: d2,
        waterY: WATER_LEVEL,
        shoreNx: sx,
        shoreNz: sz
      };
    }
  }
  return {
    inWater: false,
    isDeep: false,
    isAbyss: false,
    puddle: null,
    depth: 0,
    normalizedDist2: 2,
    waterY: WATER_LEVEL,
    shoreNx: 0,
    shoreNz: 0
  };
}

export function getTerrainHeight(x, z) {
  let h = 0;
  for (let i = 0; i < HILLS.length; i++) {
    const hill = HILLS[i];
    const dx = (x - hill.x) / hill.sx;
    const dz = (z - hill.z) / hill.sz;
    const r2 = dx * dx + dz * dz;
    if (r2 < 5.5) h += hill.h * Math.exp(-r2);
  }
  h += Math.sin(x * 0.095) * Math.cos(z * 0.11) * 0.1;

  // Sculpt dramatic 3-tier deep lake basins:
  //   - Shallow turquoise shore rim (-0.055 -> -0.34)
  //   - Deep navy-teal drop-off shelf (-0.34 -> -0.95)
  //   - Abyssal dark central trench (-0.95 -> -1.35)
  for (let i = 0; i < TERRAIN_PUDDLES.length; i++) {
    const p = TERRAIN_PUDDLES[i];
    const d2 = puddleNormalizedDist2(p, x, z);
    if (d2 < 2.3) {
      const outerBasin = Math.exp(-d2 * 1.48);
      const midDrop = smoothstep(0.64, 0.36, d2) * 0.62;
      const abyssDrop = smoothstep(0.3, 0.06, d2) * 0.42;
      h = h * (1 - Math.min(1, outerBasin * 1.3)) - (0.31 * outerBasin + midDrop + abyssDrop);
    }
  }
  return h;
}

export function getTerrainNormal(x, z, out = new THREE.Vector3()) {
  const eps = 0.25;
  const hx1 = getTerrainHeight(x - eps, z);
  const hx2 = getTerrainHeight(x + eps, z);
  const hz1 = getTerrainHeight(x, z - eps);
  const hz2 = getTerrainHeight(x, z + eps);
  out.set(hx1 - hx2, 2 * eps, hz1 - hz2).normalize();
  return out;
}

// Placement is only blocked by solid rocks & logs (players can freely place units in lakes too!)
export function isPlacementBlocked(x, z, radius = 0.6) {
  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.radius + radius + 0.18) return c;
  }
  return null;
}

// Grasshopper & Spider vault over low rocks and fallen logs (no longer auto-avoiding lakes!)
export function findVaultTargetAhead(unit, nx, nz) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const r = unit.definition.radius;
  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    if (!c.jumpable) continue;
    const dx = c.x - ux;
    const dz = c.z - uz;
    const proj = dx * nx + dz * nz;
    if (proj < 0.6 || proj > 4.2) continue;
    const perp = Math.abs(dx * (-nz) + dz * nx);
    if (perp < c.radius + r * 0.85) {
      return { kind: c.kind, x: c.x, z: c.z, clearDist: proj + c.radius + r + 1.2, height: c.height };
    }
  }
  return null;
}

// Smart tangential avoidance around solid rocks & fallen logs (never avoids lakes!)
export function computeObstacleAvoidSteer(unit, nx, nz) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const r = unit.definition.radius;
  const lookAhead = 2.8 + r * 1.4;
  let closest = null;
  let bestProj = Infinity;

  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    const dx = c.x - ux;
    const dz = c.z - uz;
    const proj = dx * nx + dz * nz;
    if (proj < -c.radius * 0.35 || proj > lookAhead + c.radius) continue;
    const perpSigned = dx * (-nz) + dz * nx;
    const clearance = c.radius + r + 0.55;
    if (Math.abs(perpSigned) < clearance && proj < bestProj) {
      bestProj = proj;
      closest = { c, perpSigned, clearance, proj };
    }
  }

  if (!closest) {
    if (unit.avoidLockTimer > 0) return unit.avoidSide * 0.45;
    return 0;
  }

  if (!unit.avoidLockTimer || unit.avoidLockTimer <= 0 || unit.avoidObstacleId !== closest.c.parentId) {
    unit.avoidSide = closest.perpSigned >= 0 ? -1 : 1;
    unit.avoidObstacleId = closest.c.parentId;
  }
  unit.avoidLockTimer = 0.55;
  const urgency = THREE.MathUtils.clamp(1.25 - closest.proj / (lookAhead + closest.c.radius), 0.45, 1.35);
  return unit.avoidSide * urgency * 1.35;
}

// Smooth collision slide against rocks & logs
export function resolveObstacleCollision(unit, simDt, isAirborne = false) {
  if (isAirborne) return false;
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const uy = unit.group.position.y;
  const r = unit.definition.radius;
  const groundY = getTerrainHeight(ux, uz);
  const relAlt = uy - groundY;
  let collided = false;

  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    if (relAlt > c.height * 0.72) continue;
    let dx = unit.group.position.x - c.x;
    let dz = unit.group.position.z - c.z;
    let dist = Math.hypot(dx, dz);
    const minDist = c.radius + r;
    if (dist >= minDist) continue;
    if (dist < 1e-5) { dx = 1; dz = 0; dist = 1; }
    const overlap = minDist - dist;
    const push = Math.min(overlap, Math.max(overlap * 0.65, 12 * Math.max(0.004, simDt)));
    unit.group.position.x += (dx / dist) * push;
    unit.group.position.z += (dz / dist) * push;
    collided = true;
  }
  return collided;
}
