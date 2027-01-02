import * as THREE from "three";

// Shared multi-map terrain system & O(1) queries for the expanded 120x72 Riverine & Elephant-Grass Arena.
// Supports 3 distinct playable themed arenas, each with vast deep lakes (up to 1.65m deep — chest/neck depth
// for Special Forces water ambush!) & towering 2.2m–2.8m elephant-grass concealment thickets:
//   1. rain_garden   — Vườn Sau Mưa (3 vast deep lakes, shoreline reeds/roots, 7 elephant-grass thickets)
//   2. rotten_log    — Khúc Gỗ Mục  (giant elevated log bridge +18% speed / +15% dmg, 2 deep forest lakes, 6 thickets)
//   3. rocky_outcrop — Bãi Đá       (3 stone-canyon choke points, 2 deep oasis lagoons, 5 elephant-grass thickets)

export const WATER_LEVEL = -0.055;
export const DEEP_WATER_D2 = 0.74;
export const ABYSS_WATER_D2 = 0.42;

export const MAP_THEMES = Object.freeze({
  rain_garden: Object.freeze({
    id: "rain_garden",
    name: "Vườn Sau Mưa",
    shortName: "Vườn Mưa",
    badge: "3 Đại Hồ Sâu & Cỏ Voi",
    badgeColor: "#0284c7",
    gameplayHint: "Sân 120×72 với 3 đại hồ sâu tới cổ (đặc nhiệm ngụp phục kích), lau sậy ven bờ & 7 bãi cỏ voi cao quá đầu để rình tập kích.",
    baseSpeedMult: 1.0,
    skyTop: 0x4ea0e0,
    skyMid: 0xa1d8f4,
    skyHorizon: 0xe6f5f6,
    fogColor: 0xd8eef5,
    sunColor: 0xfff1d4,
    sunIntensity: 2.65,
    puddles: [
      {
        id: "puddle-center-north",
        x: 0, z: -12.6, rx: 16.0, rz: 9.6, rot: 0.0,
        lobes: [
          { freq: 2, amp: 0.078, phase: 0.0 },
          { freq: 3, amp: 0.055, phase: Math.PI * 0.5 },
          { freq: 5, amp: 0.028, phase: Math.PI * 0.5 }
        ],
        steppingStones: [
          { angle: 2.72, radial: 0.83, r: 0.82, h: 0.18 },
          { angle: 0.42, radial: 0.83, r: 0.82, h: 0.18 },
          { angle: -1.12, radial: 0.85, r: 0.68, h: 0.16 },
          { angle: -2.02, radial: 0.85, r: 0.68, h: 0.16 },
          { angle: 1.98, radial: 0.86, r: 0.64, h: 0.15 },
          { angle: 1.16, radial: 0.86, r: 0.64, h: 0.15 }
        ]
      },
      {
        id: "puddle-south-west",
        x: -26.5, z: 15.2, rx: 13.4, rz: 8.4, rot: -0.2,
        lobes: [
          { freq: 2, amp: 0.084, phase: 0.4 },
          { freq: 3, amp: 0.058, phase: 1.1 },
          { freq: 4, amp: 0.032, phase: 2.3 }
        ],
        steppingStones: [
          { angle: 0.55, radial: 0.82, r: 0.74, h: 0.16 },
          { angle: 2.45, radial: 0.84, r: 0.66, h: 0.15 },
          { angle: -1.35, radial: 0.83, r: 0.7, h: 0.15 },
          { angle: -0.35, radial: 0.85, r: 0.6, h: 0.14 }
        ]
      },
      {
        id: "puddle-south-east",
        x: 26.5, z: 15.2, rx: 13.4, rz: 8.4, rot: 0.2,
        lobes: [
          { freq: 2, amp: 0.084, phase: -0.4 },
          { freq: 3, amp: 0.058, phase: Math.PI - 1.1 },
          { freq: 4, amp: 0.032, phase: -2.3 }
        ],
        steppingStones: [
          { angle: Math.PI - 0.55, radial: 0.82, r: 0.74, h: 0.16 },
          { angle: Math.PI - 2.45, radial: 0.84, r: 0.66, h: 0.15 },
          { angle: -Math.PI + 1.35, radial: 0.83, r: 0.7, h: 0.15 },
          { angle: Math.PI + 0.35, radial: 0.85, r: 0.6, h: 0.14 }
        ]
      }
    ],
    hills: [
      { x: -43.0, z: -21.0, h: 1.25, sx: 14.0, sz: 10.0 },
      { x: 43.0, z: -21.0, h: 1.25, sx: 14.0, sz: 10.0 },
      { x: 0, z: 21.5, h: 0.96, sx: 13.5, sz: 8.8 },
      { x: -48.0, z: 21.5, h: 0.9, sx: 11.2, sz: 8.4 },
      { x: 48.0, z: 21.5, h: 0.9, sx: 11.2, sz: 8.4 },
      { x: -22.5, z: -1.5, h: 0.48, sx: 9.2, sz: 7.0 },
      { x: 22.5, z: -1.5, h: 0.48, sx: 9.2, sz: 7.0 }
    ],
    obstacles: [
      { id: "rock-north-west", kind: "rock", x: -24.5, z: -22.5, radius: 2.7, height: 2.35, jumpable: false },
      { id: "rock-north-east", kind: "rock", x: 24.5, z: -22.5, radius: 2.7, height: 2.35, jumpable: false },
      { id: "rock-mid-west", kind: "rock", x: -12.8, z: 6.5, radius: 1.9, height: 1.25, jumpable: true },
      { id: "rock-mid-east", kind: "rock", x: 12.8, z: 6.5, radius: 1.9, height: 1.25, jumpable: true },
      { id: "rock-far-west", kind: "rock", x: -44.5, z: -3.2, radius: 2.2, height: 1.45, jumpable: true },
      { id: "rock-far-east", kind: "rock", x: 44.5, z: -3.2, radius: 2.2, height: 1.45, jumpable: true },
      { id: "log-center-south", kind: "log", x: 0, z: 5.8, length: 7.8, angle: 0.25, radius: 1.08, height: 1.08, jumpable: true },
      { id: "log-back-north", kind: "log", x: 0, z: -28.0, length: 7.4, angle: -0.18, radius: 1.05, height: 1.05, jumpable: true }
    ],
    stickyZones: [],
    highGroundZones: [],
    tallGrassZones: [
      { id: "grass-nw", x: -24.0, z: -13.0, r: 5.2, height: 2.55 },
      { id: "grass-ne", x: 24.0, z: -13.0, r: 5.2, height: 2.55 },
      { id: "grass-mid-w", x: -15.8, z: 1.8, r: 4.8, height: 2.45 },
      { id: "grass-mid-e", x: 15.8, z: 1.8, r: 4.8, height: 2.45 },
      { id: "grass-sw", x: -12.0, z: 20.5, r: 5.0, height: 2.6 },
      { id: "grass-se", x: 12.0, z: 20.5, r: 5.0, height: 2.6 },
      { id: "grass-south", x: 0, z: 14.5, r: 4.6, height: 2.4 }
    ]
  }),

  rotten_log: Object.freeze({
    id: "rotten_log",
    name: "Khúc Gỗ Mục",
    shortName: "Gỗ Mục",
    badge: "Đồi Gỗ Cao & Đầm Sâu",
    badgeColor: "#b45309",
    gameplayHint: "Sân 120×72: thân gỗ mục khổng lồ (+18% tốc & +15% DMG), 2 đầm sâu ngập cổ để đặc nhiệm ẩn nấp & 6 bụi cỏ voi cao quá đầu.",
    baseSpeedMult: 1.0,
    skyTop: 0x5d999e,
    skyMid: 0xaed4c4,
    skyHorizon: 0xe6efe0,
    fogColor: 0xdbe9dc,
    sunColor: 0xffe6b8,
    sunIntensity: 2.55,
    puddles: [
      {
        id: "log-pool-north",
        x: 0, z: -22.2, rx: 13.5, rz: 7.4, rot: 0.0,
        lobes: [{ freq: 2, amp: 0.08, phase: 0 }, { freq: 3, amp: 0.05, phase: 1.57 }],
        steppingStones: [
          { angle: 2.5, radial: 0.82, r: 0.68, h: 0.16 },
          { angle: 0.64, radial: 0.82, r: 0.68, h: 0.16 },
          { angle: -1.57, radial: 0.84, r: 0.6, h: 0.14 }
        ]
      },
      {
        id: "log-pool-south",
        x: 0, z: 22.4, rx: 13.5, rz: 7.4, rot: 0.0,
        lobes: [{ freq: 2, amp: 0.08, phase: 0 }, { freq: 3, amp: 0.05, phase: -1.57 }],
        steppingStones: [
          { angle: -2.5, radial: 0.82, r: 0.68, h: 0.16 },
          { angle: -0.64, radial: 0.82, r: 0.68, h: 0.16 },
          { angle: 1.57, radial: 0.84, r: 0.6, h: 0.14 }
        ]
      }
    ],
    hills: [
      { x: -42, z: -22, h: 1.05, sx: 13.0, sz: 9.5 },
      { x: 42, z: -22, h: 1.05, sx: 13.0, sz: 9.5 },
      { x: -42, z: 22, h: 1.0, sx: 13.0, sz: 9.5 },
      { x: 42, z: 22, h: 1.0, sx: 13.0, sz: 9.5 }
    ],
    highGroundZones: [
      { id: "giant-log-bridge", x: 0, z: 0, halfLen: 33.0, halfWidth: 5.8, height: 1.15 }
    ],
    obstacles: [
      { id: "stump-nw", kind: "stump", x: -21.5, z: -13.2, radius: 2.4, height: 1.8, jumpable: false },
      { id: "stump-ne", kind: "stump", x: 21.5, z: -13.2, radius: 2.4, height: 1.8, jumpable: false },
      { id: "stump-sw", kind: "stump", x: -21.5, z: 13.2, radius: 2.3, height: 1.7, jumpable: false },
      { id: "stump-se", kind: "stump", x: 21.5, z: 13.2, radius: 2.3, height: 1.7, jumpable: false },
      { id: "shroom-w", kind: "mushroom_cluster", x: -38.0, z: -0.6, radius: 1.75, height: 1.2, jumpable: true },
      { id: "shroom-e", kind: "mushroom_cluster", x: 38.0, z: -0.6, radius: 1.75, height: 1.2, jumpable: true },
      { id: "root-nw", kind: "log", x: -11.5, z: -13.5, length: 6.2, angle: 0.45, radius: 0.96, height: 0.96, jumpable: true },
      { id: "root-ne", kind: "log", x: 11.5, z: -13.5, length: 6.2, angle: -0.45, radius: 0.96, height: 0.96, jumpable: true }
    ],
    stickyZones: [],
    tallGrassZones: [
      { id: "log-grass-nw", x: -29.5, z: -11.0, r: 5.0, height: 2.55 },
      { id: "log-grass-sw", x: -29.0, z: 11.5, r: 5.0, height: 2.55 },
      { id: "log-grass-ne", x: 29.5, z: -11.0, r: 5.0, height: 2.55 },
      { id: "log-grass-se", x: 29.0, z: 11.5, r: 5.0, height: 2.55 },
      { id: "log-grass-cn", x: -12.0, z: 13.0, r: 4.5, height: 2.4 },
      { id: "log-grass-cs", x: 12.0, z: 13.0, r: 4.5, height: 2.4 }
    ]
  }),

  rocky_outcrop: Object.freeze({
    id: "rocky_outcrop",
    name: "Bãi Đá",
    shortName: "Bãi Đá",
    badge: "Hẻm Đá & 2 Đầm Ốc Đảo",
    badgeColor: "#64748b",
    gameplayHint: "Sân 120×72: 3 hẻm đá hẹp, 2 đầm ốc đảo sâu để đặc nhiệm ngụp phục kích & 5 bãi cỏ voi mọc quanh hẻm đá.",
    baseSpeedMult: 1.02,
    skyTop: 0x3b8ed6,
    skyMid: 0x99d2f2,
    skyHorizon: 0xf4eee0,
    fogColor: 0xe9e6dc,
    sunColor: 0xfff0c8,
    sunIntensity: 2.8,
    puddles: [
      {
        id: "oasis-spring-north",
        x: 0, z: -22.8, rx: 12.4, rz: 6.8, rot: 0.0,
        lobes: [{ freq: 2, amp: 0.075, phase: 0 }, { freq: 3, amp: 0.048, phase: 1.57 }],
        steppingStones: [
          { angle: 2.4, radial: 0.82, r: 0.65, h: 0.16 },
          { angle: 0.74, radial: 0.82, r: 0.65, h: 0.16 }
        ]
      },
      {
        id: "oasis-spring-south",
        x: 0, z: 23.0, rx: 11.2, rz: 6.2, rot: 0.0,
        lobes: [{ freq: 2, amp: 0.075, phase: 0.5 }, { freq: 3, amp: 0.045, phase: -1.2 }],
        steppingStones: [
          { angle: -2.4, radial: 0.82, r: 0.62, h: 0.15 },
          { angle: -0.74, radial: 0.82, r: 0.62, h: 0.15 }
        ]
      }
    ],
    hills: [
      { x: -34, z: -17, h: 1.3, sx: 12.5, sz: 10.2 },
      { x: 34, z: -17, h: 1.3, sx: 12.5, sz: 10.2 },
      { x: -34, z: 17, h: 1.2, sx: 12.5, sz: 10.2 },
      { x: 34, z: 17, h: 1.2, sx: 12.5, sz: 10.2 },
      { x: 0, z: 0, h: 0.5, sx: 14.5, sz: 10.5 }
    ],
    obstacles: [
      { id: "pillar-c-n", kind: "rock", x: 0, z: -8.6, radius: 2.75, height: 2.65, jumpable: false },
      { id: "pillar-c-s", kind: "rock", x: 0, z: 9.0, radius: 2.75, height: 2.65, jumpable: false },
      { id: "pillar-w-n", kind: "rock", x: -23.0, z: -15.5, radius: 2.55, height: 2.4, jumpable: false },
      { id: "pillar-e-n", kind: "rock", x: 23.0, z: -15.5, radius: 2.55, height: 2.4, jumpable: false },
      { id: "pillar-w-s", kind: "rock", x: -23.0, z: 16.0, radius: 2.55, height: 2.4, jumpable: false },
      { id: "pillar-e-s", kind: "rock", x: 23.0, z: 16.0, radius: 2.55, height: 2.4, jumpable: false },
      { id: "low-rock-w1", kind: "rock", x: -13.0, z: 0.4, radius: 1.8, height: 1.12, jumpable: true },
      { id: "low-rock-e1", kind: "rock", x: 13.0, z: 0.4, radius: 1.8, height: 1.12, jumpable: true },
      { id: "low-rock-w2", kind: "rock", x: -38.5, z: -0.6, radius: 1.95, height: 1.18, jumpable: true },
      { id: "low-rock-e2", kind: "rock", x: 38.5, z: -0.6, radius: 1.95, height: 1.18, jumpable: true }
    ],
    stickyZones: [],
    highGroundZones: [],
    tallGrassZones: [
      { id: "rock-grass-w1", x: -29.5, z: -6.5, r: 4.8, height: 2.45 },
      { id: "rock-grass-e1", x: 29.5, z: 6.5, r: 4.8, height: 2.45 },
      { id: "rock-grass-w2", x: -13.5, z: -13.5, r: 4.5, height: 2.35 },
      { id: "rock-grass-e2", x: 13.5, z: 13.5, r: 4.5, height: 2.35 },
      { id: "rock-grass-c", x: 0, z: 0.2, r: 4.4, height: 2.35 }
    ]
  })
});

export const MAP_ORDER = Object.freeze(["rain_garden", "rotten_log", "rocky_outcrop"]);

// Live mutable arrays updated atomically whenever setActiveMap() switches arenas
export const TERRAIN_PUDDLES = [];
export const TERRAIN_OBSTACLES = [];
export const OBSTACLE_CIRCLES = [];
export const STICKY_ZONES = [];
export const HIGH_GROUND_ZONES = [];
export const TALL_GRASS_ZONES = [];

let activeMapId = "rain_garden";
let activeHills = [];

function expandObstacleCircles(obstacles) {
  return obstacles.flatMap((obs) => {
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
  });
}

export function setActiveMap(mapId) {
  const cfg = MAP_THEMES[mapId] || MAP_THEMES.rain_garden;
  activeMapId = cfg.id;
  activeHills = cfg.hills || [];

  TERRAIN_PUDDLES.length = 0;
  for (const p of cfg.puddles || []) TERRAIN_PUDDLES.push(p);

  TERRAIN_OBSTACLES.length = 0;
  for (const o of cfg.obstacles || []) TERRAIN_OBSTACLES.push(o);

  OBSTACLE_CIRCLES.length = 0;
  for (const c of expandObstacleCircles(TERRAIN_OBSTACLES)) OBSTACLE_CIRCLES.push(c);

  STICKY_ZONES.length = 0;
  for (const s of cfg.stickyZones || []) STICKY_ZONES.push(s);

  HIGH_GROUND_ZONES.length = 0;
  for (const h of cfg.highGroundZones || []) HIGH_GROUND_ZONES.push(h);

  TALL_GRASS_ZONES.length = 0;
  for (const g of cfg.tallGrassZones || []) TALL_GRASS_ZONES.push(g);

  return cfg;
}

export function getActiveMapId() {
  return activeMapId;
}

export function getActiveMap() {
  return MAP_THEMES[activeMapId] || MAP_THEMES.rain_garden;
}

// Initialize default map immediately on module import
setActiveMap("rain_garden");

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
  bombardier: "shallow_only",
  soldier_scout: "wade_slow",
  soldier_rifle: "wade_slow",
  soldier_support: "wade_slow",
  soldier_medic: "wade_slow"
});

export function getWaterCapability(unitId) {
  return WATER_CAPABILITY[unitId] || "shallow_only";
}

export function canCrossDeepWater(unitId) {
  return getWaterCapability(unitId) !== "shallow_only";
}

export function getInitialWaterSpawnY(unitId, x, z) {
  const gy = getTerrainHeight(x, z);
  const w = getWaterInfo(x, z);
  if (!w.inWater || !w.isDeep) return gy;
  const cap = getWaterCapability(unitId);
  if (cap === "fly") return gy;
  if (cap === "wade_slow") {
    // Soldiers in deep water start genuinely chest/shoulder-deep (~1.06m submerged) instead of ankle-deep!
    return Math.max(gy, WATER_LEVEL - 1.06);
  }
  if (cap === "wade_deep") {
    const sub = unitId === "rhino" ? (w.isAbyss ? 0.98 : 0.76) : unitId === "stag_beetle" ? (w.isAbyss ? 0.8 : 0.62) : (w.isAbyss ? 0.66 : 0.5);
    return Math.max(gy, WATER_LEVEL - sub);
  }
  if (cap === "swim") return Math.max(gy, WATER_LEVEL - 0.065);
  if (cap === "raft") return Math.max(gy, WATER_LEVEL - (unitId === "spider" ? 0.11 : 0.2));
  return Math.max(gy, WATER_LEVEL - 0.12);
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

// Map-specific gameplay surface modifiers (high-ground giant log bridge & terrain speed traits!)
export function getSurfaceEffect(x, z) {
  const cfg = getActiveMap();
  let moveMult = cfg.baseSpeedMult || 1.0;
  let damageMult = 1.0;
  let sticky = false;
  let stickyColor = 0xf59e0b;
  let highGround = false;

  for (let i = 0; i < STICKY_ZONES.length; i++) {
    const sz = STICKY_ZONES[i];
    const dx = (x - sz.x) / sz.rx;
    const dz = (z - sz.z) / sz.rz;
    const ang = Math.atan2(dz, dx);
    const wobble = 1 + Math.sin(ang * 3 + i) * 0.09 + Math.cos(ang * 5) * 0.05;
    if ((dx * dx + dz * dz) / (wobble * wobble) < 0.96) {
      sticky = true;
      stickyColor = sz.color;
      moveMult *= sz.slowMult || 0.5;
      break;
    }
  }

  for (let i = 0; i < HIGH_GROUND_ZONES.length; i++) {
    const hg = HIGH_GROUND_ZONES[i];
    const ax = Math.abs(x - hg.x);
    const az = Math.abs(z - hg.z);
    if (ax <= hg.halfLen * 0.92 && az <= hg.halfWidth * 0.88) {
      highGround = true;
      moveMult *= 1.18;
      damageMult *= 1.15;
      break;
    }
  }

  return { moveMult, damageMult, sticky, stickyColor, highGround };
}

export function getTerrainHeight(x, z) {
  let h = 0;
  for (let i = 0; i < activeHills.length; i++) {
    const hill = activeHills[i];
    const dx = (x - hill.x) / hill.sx;
    const dz = (z - hill.z) / hill.sz;
    const r2 = dx * dx + dz * dz;
    if (r2 < 5.5) h += hill.h * Math.exp(-r2);
  }
  h += Math.sin(x * 0.095) * Math.cos(z * 0.11) * 0.1;

  // Walkable raised giant log bridge on Rotten Log map (smooth ramps on all sides!)
  for (let i = 0; i < HIGH_GROUND_ZONES.length; i++) {
    const hg = HIGH_GROUND_ZONES[i];
    const dx = Math.abs(x - hg.x);
    const dz = Math.abs(z - hg.z);
    const rampX = 1 - smoothstep(hg.halfLen * 0.72, hg.halfLen + 3.4, dx);
    const rampZ = 1 - smoothstep(hg.halfWidth * 0.62, hg.halfWidth + 2.4, dz);
    const bridge = rampX * rampZ;
    if (bridge > 0.001) {
      h = h * (1 - bridge * 0.75) + hg.height * bridge;
    }
  }

  // Sculpt truly deep 3-tier riverine lake basins (up to ~2.60m deep: narrow shallow shore dropping swiftly to chest/overhead depth!)
  for (let i = 0; i < TERRAIN_PUDDLES.length; i++) {
    const p = TERRAIN_PUDDLES[i];
    const d2 = puddleNormalizedDist2(p, x, z);
    if (d2 < 2.25) {
      const shoreBlend = Math.exp(-d2 * 1.65);
      const shelfDrop = smoothstep(0.96, 0.7, d2) * 0.96;   // Steep shoreline shelf -> ~1.05m chest-deep rapidly!
      const deepDrop = smoothstep(0.76, 0.36, d2) * 0.98;   // Wide deep basin -> ~2.05m over-head water!
      const abyssDrop = smoothstep(0.42, 0.06, d2) * 0.54;  // Dark abyssal trench -> ~2.60m true deep lake!
      const flatten = Math.min(1, shoreBlend * 1.45 + smoothstep(1.12, 0.88, d2));
      h = h * (1 - flatten) - (0.18 * shoreBlend + shelfDrop + deepDrop + abyssDrop);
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

export function isPlacementBlocked(x, z, radius = 0.6) {
  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.radius + radius + 0.18) return c;
  }
  return null;
}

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

export function computeObstacleAvoidSteer(unit, nx, nz) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const r = unit.definition.radius;
  const lookAhead = 3.0 + r * 1.45;
  let closest = null;
  let bestProj = Infinity;

  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    const dx = c.x - ux;
    const dz = c.z - uz;
    const proj = dx * nx + dz * nz;
    if (proj < -c.radius * 0.45 || proj > lookAhead + c.radius) continue;
    const perpSigned = dx * (-nz) + dz * nx;
    const clearance = c.radius + r + 0.65;
    if (Math.abs(perpSigned) < clearance && proj < bestProj) {
      bestProj = proj;
      closest = { c, perpSigned, clearance, proj };
    }
  }

  if (!closest) {
    if (unit.avoidLockTimer > 0) return unit.avoidSide * 0.55;
    return 0;
  }

  if (!unit.avoidLockTimer || unit.avoidLockTimer <= 0 || unit.avoidObstacleId !== closest.c.parentId) {
    unit.avoidSide = closest.perpSigned >= 0 ? -1 : 1;
    unit.avoidObstacleId = closest.c.parentId;
  }
  unit.avoidLockTimer = Math.max(unit.avoidLockTimer || 0, 0.65);
  const urgency = THREE.MathUtils.clamp(1.38 - closest.proj / (lookAhead + closest.c.radius), 0.55, 1.55);
  return unit.avoidSide * urgency * 1.45;
}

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
    const push = Math.min(overlap, Math.max(overlap * 0.7, 13 * Math.max(0.004, simDt)));
    unit.group.position.x += (dx / dist) * push;
    unit.group.position.z += (dz / dist) * push;
    collided = true;
  }
  return collided;
}

export function isInTallGrass(x, z) {
  for (let i = 0; i < TALL_GRASS_ZONES.length; i++) {
    const g = TALL_GRASS_ZONES[i];
    const dx = x - g.x;
    const dz = z - g.z;
    if (dx * dx + dz * dz <= g.r * g.r) return g;
  }
  return null;
}

// Find the best non-overlapping tactical cover slot behind a nearby rock, log, or stump!
// Optionally enforces minThreatDist (Stage 3B: >= 60% weapon range from melee threats) & avoids corners/deep water!
export function findBestCoverSlot(unit, threatX, threatZ, occupiedSlots = [], maxSearchDist = 14.5, minThreatDist = 3.8) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const ur = unit.definition.radius || 0.5;
  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    if (c.height < 0.55) continue;
    const distToUnit = Math.hypot(c.x - ux, c.z - uz);
    if (distToUnit > maxSearchDist) continue;
    const distThreatToObs = Math.hypot(c.x - threatX, c.z - threatZ);
    if (distThreatToObs < c.radius + 2.2 || distThreatToObs > 28) continue;

    const awayX = (c.x - threatX) / distThreatToObs;
    const awayZ = (c.z - threatZ) / distThreatToObs;
    const perpX = -awayZ;
    const perpZ = awayX;
    const standDist = c.radius + ur + 0.78; // ATP 3-06 Standoff Distance: stay ~1 arm's length back so barrel never flags cover!

    // Prefer flank/corner peeking positions (0.68 / -0.68 rad) so soldier gets cover AND clean Slicing-the-Pie edge!
    const angles = [0.68, -0.68, 0.42, -0.42, 0];
    for (let k = 0; k < angles.length; k++) {
      const a = angles[k];
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const dirX = awayX * ca + perpX * sa;
      const dirZ = awayZ * ca + perpZ * sa;
      const sx = c.x + dirX * standDist;
      const sz = c.z + dirZ * standDist;
      if (isUnsafeRetreatPoint(sx, sz, ur * 0.65)) continue;

      const rangeDist = Math.hypot(sx - threatX, sz - threatZ);
      if (rangeDist < minThreatDist) continue;

      let taken = false;
      for (let o = 0; o < occupiedSlots.length; o++) {
        const slot = occupiedSlots[o];
        if (Math.hypot(slot.x - sx, slot.z - sz) < 1.35) {
          taken = true;
          break;
        }
      }
      if (taken) continue;

      const travel = Math.hypot(sx - ux, sz - uz);
      const idealRange = Math.max(minThreatDist + 1.2, (unit.definition.range || 11) * 0.78);
      const rangePenalty = Math.abs(rangeDist - idealRange) * 0.55;
      const waterPenalty = getWaterInfo(sx, sz).inWater ? 5.0 : 0;
      const tallBonus = isInTallGrass(sx, sz) ? -1.4 : 0;
      const losClear = hasLineOfSight(sx, sz, threatX, threatZ).clear ? -2.2 : 2.6;
      const score = travel + rangePenalty + waterPenalty + tallBonus + losClear;
      if (score < bestScore) {
        bestScore = score;
        best = {
          x: sx,
          z: sz,
          obsId: c.parentId || c.id,
          obsX: c.x,
          obsZ: c.z,
          obsRadius: c.radius,
          obsKind: c.kind,
          leanSide: a === 0 ? 1 : (a > 0 ? 1 : -1)
        };
      }
    }
  }
  return best;
}

// Pure 2D segment-vs-obstacle raycast for Stage 1A (rocks, logs & stumps block bullets & vision!).
export function hasLineOfSight(x1, z1, x2, z2, ignoreParentId = null) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-5) return { clear: true, blocker: null, hitX: x2, hitZ: z2, hitT: 1 };

  let bestT = 2;
  let blocker = null;

  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    if (c.height < 0.65) continue;
    if (ignoreParentId && (c.parentId === ignoreParentId || c.id === ignoreParentId)) continue;
    const r = Math.max(0.42, c.radius * 0.86);
    const fx = x1 - c.x;
    const fz = z1 - c.z;
    // If endpoint is inside or touching the obstacle's outer skirt, skip false self-block only at very tip
    const b = 2 * (fx * dx + fz * dz);
    const cc = fx * fx + fz * fz - r * r;
    let disc = b * b - 4 * lenSq * cc;
    if (disc < 0) continue;
    disc = Math.sqrt(disc);
    const t1 = (-b - disc) / (2 * lenSq);
    const t2 = (-b + disc) / (2 * lenSq);
    const tHit = t1 > 0.03 && t1 < 0.96 ? t1 : (t2 > 0.03 && t2 < 0.96 ? t2 : -1);
    if (tHit > 0 && tHit < bestT) {
      bestT = tHit;
      blocker = c;
    }
  }

  if (blocker) {
    return {
      clear: false,
      blocker,
      hitX: x1 + dx * bestT,
      hitZ: z1 + dz * bestT,
      hitT: bestT
    };
  }
  return { clear: true, blocker: null, hitX: x2, hitZ: z2, hitT: 1 };
}

// Stage 2F safety guard: never back into solid obstacles, arena edges, or dead-end corners!
// When allowDeepWater = true (Special Forces riverine ambush / lake flank), deep water is permitted!
export function isUnsafeRetreatPoint(x, z, radius = 0.45, allowDeepWater = false) {
  if (Math.abs(x) > 55.5 || Math.abs(z) > 32.0) return true;
  // Dead-end corner exclusion zones
  if (Math.abs(x) > 49.0 && Math.abs(z) > 26.5) return true;
  if (!allowDeepWater && getWaterInfo(x, z).isDeep) return true;
  if (isPlacementBlocked(x, z, radius)) return true;
  return false;
}

// Compute a smooth, corner-safe retreat direction away from threat (Stage 2F & 3B)!
export function computeSafeRetreatDir(ux, uz, awayX, awayZ, radius = 0.5, allowDeepWater = false) {
  let bx = awayX;
  let bz = awayZ;
  const bl = Math.hypot(bx, bz) || 1;
  bx /= bl;
  bz /= bl;

  // Test fan of retreat headings strictly in the away hemisphere (cos(a) > 0.12 so soldier NEVER steps toward melee!)
  const testAngles = [0, 0.42, -0.42, 0.84, -0.84, 1.2, -1.2, 1.44, -1.44];
  let bestScore = -Infinity;
  let bestX = bx;
  let bestZ = bz;

  for (let i = 0; i < testAngles.length; i++) {
    const a = testAngles[i];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const dx = bx * ca - bz * sa;
    const dz = bx * sa + bz * ca;
    const px = ux + dx * 3.2;
    const pz = uz + dz * 3.2;
    const pxFar = ux + dx * 6.0;
    const pzFar = uz + dz * 6.0;

    let score = Math.cos(a) * 4.5; // Prefer directly away from threat
    if (Math.abs(px) > 56.5 || Math.abs(pz) > 32.8) score -= 24;
    if (Math.abs(pxFar) > 57.5 || Math.abs(pzFar) > 33.4) score -= 10;
    if (Math.abs(px) > 48.5 && Math.abs(pz) > 25.8) score -= 14;
    if (Math.abs(pxFar) > 49.5 && Math.abs(pzFar) > 26.5) score -= 9;
    if (!allowDeepWater) {
      if (getWaterInfo(px, pz).isDeep) score -= 14;
      else if (getWaterInfo(px, pz).inWater) score -= 2.5;
      if (getWaterInfo(pxFar, pzFar).isDeep) score -= 6;
    } else if (getWaterInfo(px, pz).isDeep) {
      score += 3.5; // Reward sliding along deep water channel when executing riverine maneuver!
    }
    if (isPlacementBlocked(px, pz, radius)) score -= 18;
    const distFromCenterNow = Math.hypot(ux / 56, uz / 33);
    const distFromCenterNext = Math.hypot(px / 56, pz / 33);
    if (distFromCenterNow > 0.72) {
      score += (distFromCenterNow - distFromCenterNext) * 8.0;
    }

    if (score > bestScore) {
      bestScore = score;
      bestX = dx;
      bestZ = dz;
    }
  }
  return { x: bestX, z: bestZ };
}

// Find an ideal Special Forces submerged water ambush position inside a nearby deep lake!
export function findWaterAmbushSpot(unit, threatX, threatZ, minDist = 7.5, maxDist = 20.0) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < TERRAIN_PUDDLES.length; i++) {
    const p = TERRAIN_PUDDLES[i];
    const dToPuddle = Math.hypot(p.x - ux, p.z - uz);
    if (dToPuddle > 24.0) continue;
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const pt = getPuddleWorldPoint(p, ang, 0.58); // Genuinely deep chest/neck water zone!
      if (isPlacementBlocked(pt.x, pt.z, 0.5)) continue;
      const wi = getWaterInfo(pt.x, pt.z);
      if (!wi.isDeep || wi.depth < 1.15) continue;
      const tDist = Math.hypot(pt.x - threatX, pt.z - threatZ);
      if (tDist < minDist || tDist > maxDist) continue;
      if (!hasLineOfSight(pt.x, pt.z, threatX, threatZ).clear) continue;
      const travel = Math.hypot(pt.x - ux, pt.z - uz);
      if (travel > 18.0) continue;
      const score = travel + Math.abs(tDist - (minDist + 4.0)) * 0.45;
      if (score < bestScore) {
        bestScore = score;
        best = { x: pt.x, z: pt.z, puddleId: p.id };
      }
    }
  }
  return best;
}

// Find a nearby towering elephant-grass thicket for concealed ambush or flanking!
export function findElephantGrassSpot(unit, threatX, threatZ, minDist = 7.0, maxDist = 21.0) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < TALL_GRASS_ZONES.length; i++) {
    const gz = TALL_GRASS_ZONES[i];
    const travel = Math.hypot(gz.x - ux, gz.z - uz);
    if (travel > 22.0) continue;
    const tDist = Math.hypot(gz.x - threatX, gz.z - threatZ);
    if (tDist < minDist || tDist > maxDist) continue;
    const score = travel + Math.abs(tDist - (minDist + 4.5)) * 0.4;
    if (score < bestScore) {
      bestScore = score;
      best = { x: gz.x, z: gz.z, r: gz.r, id: gz.id };
    }
  }
  return best;
}

// Stage 1A & 2D helper: find nearest safe lateral firing angle with unobstructed LOS (and >= minDist from threat)!
export function findFiringPosition(unit, targetX, targetZ, minDist = 6.0, maxDist = 13.5, allies = []) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const ur = unit.definition.radius || 0.5;
  const dx = targetX - ux;
  const dz = targetZ - uz;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;
  const px = -nz;
  const pz = nx;

  let best = null;
  let bestScore = Infinity;

  const offsets = [
    [2.6, 0], [-2.6, 0], [4.2, -0.6], [-4.2, -0.6],
    [3.0, -2.2], [-3.0, -2.2], [5.4, -1.2], [-5.4, -1.2],
    [2.4, 1.4], [-2.4, 1.4]
  ];

  for (let i = 0; i < offsets.length; i++) {
    const [lat, fwd] = offsets[i];
    const cx = ux + px * lat + nx * fwd;
    const cz = uz + pz * lat + nz * fwd;
    if (isUnsafeRetreatPoint(cx, cz, ur * 0.7)) continue;
    const tDist = Math.hypot(targetX - cx, targetZ - cz);
    if (tDist < minDist || tDist > maxDist) continue;
    if (!hasLineOfSight(cx, cz, targetX, targetZ).clear) continue;

    // Check friendly-fire corridor clearance from candidate position too!
    let allyBlocked = false;
    const sdx = targetX - cx;
    const sdz = targetZ - cz;
    const sLenSq = sdx * sdx + sdz * sdz || 1;
    for (let a = 0; a < allies.length; a++) {
      const al = allies[a];
      if (!al.alive || al === unit) continue;
      const ax = al.group.position.x - cx;
      const az = al.group.position.z - cz;
      const t = (ax * sdx + az * sdz) / sLenSq;
      if (t > 0.08 && t < 0.94) {
        const perp = Math.hypot(ax - sdx * t, az - sdz * t);
        if (perp < 0.85) { allyBlocked = true; break; }
      }
    }
    if (allyBlocked) continue;

    const travel = Math.hypot(cx - ux, cz - uz);
    const waterPen = getWaterInfo(cx, cz).inWater ? 4.0 : 0;
    const score = travel + waterPen;
    if (score < bestScore) {
      bestScore = score;
      best = { x: cx, z: cz };
    }
  }
  return best;
}

// Stage 2F & 3C helper: find a safe stand-off position putting a DEEP LAKE or LOG/ROCK barrier between unit and melee threat!
export function findTerrainBarrierPoint(unit, threatX, threatZ, minDist = 7.5, maxDist = 14.0) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const ur = unit.definition.radius || 0.5;
  let best = null;
  let bestScore = Infinity;

  // 1. Deep Lakes are GOLD barriers: bullets fly right over them while melee bugs drown or detour!
  for (let i = 0; i < TERRAIN_PUDDLES.length; i++) {
    const p = TERRAIN_PUDDLES[i];
    const pd = Math.hypot(p.x - threatX, p.z - threatZ);
    if (pd < 2.0 || pd > 24) continue;
    const ax = (p.x - threatX) / pd;
    const az = (p.z - threatZ) / pd;
    const standR = Math.max(p.rx, p.rz) + 1.35;
    for (const ang of [0, 0.35, -0.35]) {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const dirX = ax * ca - az * sa;
      const dirZ = ax * sa + az * ca;
      const cx = p.x + dirX * standR;
      const cz = p.z + dirZ * standR;
      if (isUnsafeRetreatPoint(cx, cz, ur * 0.7)) continue;
      const tDist = Math.hypot(cx - threatX, cz - threatZ);
      if (tDist < minDist || tDist > maxDist + 3.5) continue;
      if (!hasLineOfSight(cx, cz, threatX, threatZ).clear) continue;
      const travel = Math.hypot(cx - ux, cz - uz);
      if (travel > 16) continue;
      const score = travel - 5.5 + Math.abs(tDist - (minDist + 2.5)) * 0.4;
      if (score < bestScore) {
        bestScore = score;
        best = { x: cx, z: cz, barrierKind: "lake" };
      }
    }
  }

  // 2. Fallen logs / narrow stone chokepoints (peek cleanly beside rock/log while forcing melee bugs to detour!)
  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    if (c.height < 0.75) continue;
    const od = Math.hypot(c.x - threatX, c.z - threatZ);
    if (od < c.radius + 2.0 || od > 22) continue;
    const ax = (c.x - threatX) / od;
    const az = (c.z - threatZ) / od;
    const standR = c.radius + 2.4;
    for (const ang of [0.52, -0.52]) {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const dirX = ax * ca - az * sa;
      const dirZ = ax * sa + az * ca;
      const cx = c.x + dirX * standR;
      const cz = c.z + dirZ * standR;
      if (isUnsafeRetreatPoint(cx, cz, ur * 0.7)) continue;
      const tDist = Math.hypot(cx - threatX, cz - threatZ);
      if (tDist < minDist || tDist > maxDist) continue;
      if (!hasLineOfSight(cx, cz, threatX, threatZ).clear) continue;
      const travel = Math.hypot(cx - ux, cz - uz);
      if (travel > 14) continue;
      const score = travel - 2.0 + Math.abs(tDist - (minDist + 1.8)) * 0.45;
      if (score < bestScore) {
        bestScore = score;
        best = { x: cx, z: cz, barrierKind: c.kind };
      }
    }
  }

  return best;
}

// Returns true when an obstacle stands roughly between unit and attacker within cover range (grants 35% damage mitigation!)
export function hasCoverProtection(unit, attackerX, attackerZ) {
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  const dx = attackerX - ux;
  const dz = attackerZ - uz;
  const dist = Math.hypot(dx, dz);
  if (dist < 1.5) return false;
  const nx = dx / dist;
  const nz = dz / dist;

  for (let i = 0; i < OBSTACLE_CIRCLES.length; i++) {
    const c = OBSTACLE_CIRCLES[i];
    if (c.height < 0.55) continue;
    const ox = c.x - ux;
    const oz = c.z - uz;
    const dObs = Math.hypot(ox, oz);
    if (dObs > c.radius + (unit.definition.radius || 0.5) + 1.45) continue;
    const proj = ox * nx + oz * nz;
    if (proj > 0.15 && proj < dist - 0.5) {
      const perp = Math.abs(ox * (-nz) + oz * nx);
      if (perp < c.radius + 0.65) return true;
    }
  }
  return false;
}
