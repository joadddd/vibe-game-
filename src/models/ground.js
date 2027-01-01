import * as THREE from "three";
import {
  geometry,
  material,
  flatMat,
  brightenHex,
  mesh,
  addGooglyEyes,
  createLimbBox,
  addVentralBelly,
  buildArticulatedLeg,
  contactShadow,
  hpBar,
  slowRing
} from "./shared.js";

export function ant(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [], claws = [];
  group.name = "ant-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const amberA = flatMat("ant-amber-a", 0x8f4e2a, { roughness: 0.56, metalness: 0.12 });
  const amberB = flatMat("ant-amber-b", 0x6b361a, { roughness: 0.62, metalness: 0.1 });
  const bellyMat = flatMat("ant-belly", 0xc28e60, { roughness: 0.8 });
  const teamMat = flatMat("ant-team-" + tint, teamBright, { roughness: 0.5, metalness: 0.12 });
  const jawMat = flatMat("ant-jaw", 0x3b1f14, { roughness: 0.48, metalness: 0.18 });
  const polyGeo = geometry("ant-poly", () => new THREE.IcosahedronGeometry(1, 0));
  const roundGeo = geometry("ant-round", () => new THREE.IcosahedronGeometry(1, 1));

  // Teardrop gaster + warm sternites underside (slightly bolder 1.15x visual presence)
  const body = mesh(group, roundGeo, amberA, "abdomen", [0, 0.4, -0.4], hitFlashMeshes);
  body.scale.set(0.3, 0.24, 0.39);
  const gasterBand = mesh(group, geometry("ant-gaster-band", () => new THREE.CylinderGeometry(0.27, 0.26, 0.18, 7)), teamMat, "gaster-armor", [0, 0.42, -0.37], hitFlashMeshes);
  gasterBand.rotation.x = Math.PI / 2;
  addVentralBelly(group, [
    [0, 0.25, -0.39, 0.24, 0.09, 0.3],
    [0, 0.27, 0.05, 0.19, 0.08, 0.22],
    [0, 0.32, 0.34, 0.24, 0.09, 0.2]
  ], bellyMat, hitFlashMeshes);

  const petiole = mesh(group, polyGeo, amberB, "petiole", [0, 0.33, -0.12], hitFlashMeshes);
  petiole.scale.set(0.09, 0.09, 0.1);
  const thorax = mesh(group, roundGeo, teamMat, "thorax", [0, 0.38, 0.05], hitFlashMeshes);
  thorax.scale.set(0.24, 0.19, 0.27);

  for (const side of [-1, 1]) {
    const lobe = mesh(group, roundGeo, amberA, "head-lobe-" + side, [side * 0.13, 0.42, 0.32], hitFlashMeshes);
    lobe.scale.set(0.21, 0.18, 0.22);
  }
  const crest = mesh(group, roundGeo, teamMat, "head-crest", [0, 0.54, 0.32], hitFlashMeshes);
  crest.scale.set(0.25, 0.1, 0.2);

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = "ant-mandible-pivot-" + side;
    pivot.position.set(side * 0.16, 0.36, 0.5);
    pivot.userData.pinchDir = -side;
    group.add(pivot);
    createLimbBox(pivot, [0, 0, 0], [side * 0.08, 0, 0.21], 0.05, jawMat, hitFlashMeshes, 5);
    const tip = mesh(pivot, geometry("ant-jaw-tip", () => new THREE.ConeGeometry(0.048, 0.18, 4)), jawMat, "mandible-tip", [side * 0.01, 0, 0.28], hitFlashMeshes);
    tip.rotation.z = side * Math.PI * 0.38;
    tip.rotation.x = 0.28;
    claws.push(pivot);
  }

  for (const side of [-1, 1]) {
    createLimbBox(group, [side * 0.14, 0.5, 0.5], [side * 0.25, 0.65, 0.66], 0.018, amberB, hitFlashMeshes, 4);
    createLimbBox(group, [side * 0.25, 0.65, 0.66], [side * 0.34, 0.54, 0.82], 0.015, amberB, hitFlashMeshes, 4);
  }

  addGooglyEyes(group, [
    [-0.16, 0.49, 0.53, 0.088, 0.16, 0.05],
    [0.16, 0.49, 0.53, 0.088, -0.15, -0.05]
  ]);

  const antLegs = [
    [-1, 0.17, 0.18, 0.52, 0.38, 0, "front"],
    [1, 0.17, 0.18, 0.52, 0.38, Math.PI, "front"],
    [-1, 0.02, 0.2, 0.56, 0.02, Math.PI, "mid"],
    [1, 0.02, 0.2, 0.56, 0.02, 0, "mid"],
    [-1, -0.13, 0.18, 0.52, -0.4, 0, "hind"],
    [1, -0.13, 0.18, 0.52, -0.4, Math.PI, "hind"]
  ];
  antLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.3;
    legs.push(buildArticulatedLeg(group, {
      name: "ant-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.56, 0.13, dz * 0.44],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.036,
      femurMat: amberA,
      tibiaMat: amberB,
      jointMat: teamMat,
      footMat: jawMat,
      gaitPhase,
      swingAmp: 0.44,
      liftAmp: 0.28,
      kneeFlexAmp: 0.32,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes, claws, clawAxis: "y",
    contactShadow: contactShadow(group, 0.52, 0.65),
    ...hpBar(group, 1.05, tint),
    slowIndicator: slowRing(group, 0.58)
  };
}

export function acidAnt(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "acid-ant-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const mossMat = flatMat("acid-moss", 0x3b5938, { roughness: 0.64 });
  const darkMoss = flatMat("acid-dark-moss", 0x2b4229, { roughness: 0.7 });
  const bellyMat = flatMat("acid-belly", 0x76966d, { roughness: 0.82 });
  const teamMat = flatMat("acid-team-" + tint, teamBright, { roughness: 0.54 });
  const acidMat = flatMat("acid-sac-glow", 0x3be86b, {
    roughness: 0.32,
    emissive: 0x16a34a,
    emissiveIntensity: 0.46
  });
  const polyGeo = geometry("acid-poly", () => new THREE.IcosahedronGeometry(1, 0));
  const roundGeo = geometry("acid-round", () => new THREE.IcosahedronGeometry(1, 1));

  const body = mesh(group, roundGeo, acidMat, "bulbous-acid-abdomen", [0, 0.53, -0.4], hitFlashMeshes);
  body.scale.set(0.4, 0.35, 0.49);
  body.rotation.x = 0.24;
  const belt = mesh(group, geometry("acid-belt", () => new THREE.CylinderGeometry(0.39, 0.38, 0.17, 7)), teamMat, "team-harness", [0, 0.53, -0.38], hitFlashMeshes);
  belt.rotation.x = Math.PI / 2 + 0.24;
  const saddle = mesh(group, roundGeo, teamMat, "team-saddle", [0, 0.8, -0.38], hitFlashMeshes);
  saddle.scale.set(0.24, 0.09, 0.28);
  saddle.rotation.x = 0.24;
  const nozzle = mesh(group, geometry("acid-nozzle", () => new THREE.CylinderGeometry(0.06, 0.105, 0.25, 6)), darkMoss, "acidopore-nozzle", [0, 0.72, -0.82], hitFlashMeshes);
  nozzle.rotation.x = -Math.PI * 0.34;
  const drop = mesh(group, polyGeo, acidMat, "acid-tip-glow", [0, 0.79, -0.92], hitFlashMeshes);
  drop.scale.setScalar(0.072);

  addVentralBelly(group, [
    [0, 0.28, -0.34, 0.28, 0.1, 0.29, 0.16],
    [0, 0.29, 0.09, 0.18, 0.08, 0.23],
    [0, 0.33, 0.4, 0.17, 0.08, 0.18]
  ], bellyMat, hitFlashMeshes);

  const petiole = mesh(group, polyGeo, darkMoss, "petiole", [0, 0.37, -0.07], hitFlashMeshes);
  petiole.scale.setScalar(0.095);
  const thorax = mesh(group, roundGeo, mossMat, "thorax", [0, 0.4, 0.09], hitFlashMeshes);
  thorax.scale.set(0.22, 0.18, 0.28);
  const head = mesh(group, roundGeo, mossMat, "head", [0, 0.42, 0.41], hitFlashMeshes);
  head.scale.set(0.22, 0.19, 0.22);

  for (const side of [-1, 1]) {
    const m = mesh(group, geometry("acid-jaw", () => new THREE.ConeGeometry(0.036, 0.14, 4)), darkMoss, "mandible", [side * 0.08, 0.36, 0.6], hitFlashMeshes);
    m.rotation.x = Math.PI / 2;
    m.rotation.z = side * 0.25;
    createLimbBox(group, [side * 0.09, 0.5, 0.52], [side * 0.18, 0.64, 0.66], 0.017, darkMoss, hitFlashMeshes, 4);
    createLimbBox(group, [side * 0.18, 0.64, 0.66], [side * 0.27, 0.53, 0.84], 0.014, darkMoss, hitFlashMeshes, 4);
  }

  addGooglyEyes(group, [
    [-0.12, 0.49, 0.56, 0.082, 0.14, 0.08],
    [0.12, 0.49, 0.56, 0.082, -0.16, -0.06]
  ]);

  const acidLegs = [
    [-1, 0.2, 0.17, 0.5, 0.38, 0, "front"],
    [1, 0.2, 0.17, 0.5, 0.38, Math.PI, "front"],
    [-1, 0.04, 0.18, 0.54, 0.02, Math.PI, "mid"],
    [1, 0.04, 0.18, 0.54, 0.02, 0, "mid"],
    [-1, -0.1, 0.17, 0.52, -0.36, 0, "hind"],
    [1, -0.1, 0.17, 0.52, -0.36, Math.PI, "hind"]
  ];
  acidLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.32;
    legs.push(buildArticulatedLeg(group, {
      name: "acid-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.56, 0.13, dz * 0.42],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.034,
      femurMat: mossMat,
      tibiaMat: darkMoss,
      jointMat: acidMat,
      footMat: darkMoss,
      gaitPhase,
      swingAmp: 0.44,
      liftAmp: 0.28,
      kneeFlexAmp: 0.32,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes,
    contactShadow: contactShadow(group, 0.56, 0.72),
    ...hpBar(group, 1.18, tint),
    slowIndicator: slowRing(group, 0.64)
  };
}

export function cockroach(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "cockroach-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const brownA = flatMat("roach-brown-a", 0x76482f, { roughness: 0.5, metalness: 0.16 });
  const brownB = flatMat("roach-brown-b", 0x5c3420, { roughness: 0.54, metalness: 0.14 });
  const bellyMat = flatMat("roach-belly-warm", 0xa6734e, { roughness: 0.8 });
  const legMat = flatMat("roach-leg", 0x87543a, { roughness: 0.7 });
  const teamMat = flatMat("roach-team-" + tint, teamBright, { roughness: 0.52 });
  const segGeo = geometry("roach-plate", () => new THREE.IcosahedronGeometry(1, 1));

  let body = null;
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const width = 0.32 + Math.sin(t * Math.PI * 0.85) * 0.09 - (i === 5 ? 0.09 : 0);
    const seg = mesh(group, segGeo, i % 2 === 0 ? brownA : brownB, "roach-seg-" + i, [0, 0.31 - t * 0.025, 0.09 - i * 0.125], hitFlashMeshes);
    seg.scale.set(width, 0.13, 0.18);
    if (i === 2) body = seg;
  }
  addVentralBelly(group, [
    [0, 0.2, -0.2, 0.29, 0.085, 0.48],
    [0, 0.21, 0.25, 0.26, 0.085, 0.25]
  ], bellyMat, hitFlashMeshes);

  const stripe = mesh(group, geometry("roach-stripe-lp", () => new THREE.IcosahedronGeometry(1, 0)), teamMat, "team-stripe", [0, 0.41, -0.22], hitFlashMeshes);
  stripe.scale.set(0.13, 0.045, 0.38);

  const pronotum = mesh(group, segGeo, teamMat, "pronotum-shield", [0, 0.34, 0.3], hitFlashMeshes);
  pronotum.scale.set(0.36, 0.14, 0.27);
  const head = mesh(group, segGeo, brownB, "head", [0, 0.28, 0.5], hitFlashMeshes);
  head.scale.set(0.2, 0.13, 0.17);

  for (const side of [-1, 1]) {
    createLimbBox(group, [side * 0.09, 0.3, 0.57], [side * 0.52, 0.44, 1.2], 0.018, legMat, hitFlashMeshes, 4);
    createLimbBox(group, [side * 0.11, 0.25, -0.6], [side * 0.22, 0.29, -0.82], 0.024, brownB, hitFlashMeshes, 4);
  }

  addGooglyEyes(group, [
    [-0.12, 0.33, 0.59, 0.078, 0.18, 0.06],
    [0.12, 0.33, 0.59, 0.078, -0.16, -0.08]
  ]);

  const roachLegs = [
    [-1, 0.25, 0.24, 0.62, 0.48, 0, "front"],
    [1, 0.25, 0.24, 0.62, 0.48, Math.PI, "front"],
    [-1, -0.02, 0.29, 0.68, -0.02, Math.PI, "mid"],
    [1, -0.02, 0.29, 0.68, -0.02, 0, "mid"],
    [-1, -0.32, 0.27, 0.64, -0.62, 0, "hind"],
    [1, -0.32, 0.27, 0.64, -0.62, Math.PI, "hind"]
  ];
  roachLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.24;
    legs.push(buildArticulatedLeg(group, {
      name: "roach-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.56, 0.1, dz * 0.4],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.036,
      femurMat: legMat,
      tibiaMat: brownB,
      jointMat: teamMat,
      footMat: brownB,
      gaitPhase,
      swingAmp: 0.48,
      liftAmp: 0.28,
      kneeFlexAmp: 0.34,
      stanceExtendAmp: 0.07
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes,
    contactShadow: contactShadow(group, 0.6, 0.78),
    ...hpBar(group, 0.98, tint),
    slowIndicator: slowRing(group, 0.68)
  };
}

export function spider(team, tint) {
  // Trapdoor Spider: crouched natural predatory stance with wide splayed high-arched legs (no vertical pillar legs!)
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "spider-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const abdomenMat = flatMat("spider-abd-base", 0x453548, { roughness: 0.74 });
  const thoraxMat = flatMat("spider-thx-base", 0x352938, { roughness: 0.68, metalness: 0.1 });
  const bellyMat = flatMat("spider-belly-warm", 0x6b5668, { roughness: 0.84 });
  const legMat = flatMat("spider-leg-base", 0x564352, { roughness: 0.72 });
  const tibiaMat = flatMat("spider-tibia-base", 0x3b2d3a, { roughness: 0.74 });
  const teamMat = flatMat("spider-team-" + tint, teamBright, { roughness: 0.58 });
  const fangMat = flatMat("spider-fang", 0x1e161d, { roughness: 0.36, metalness: 0.28 });
  const silkTipMat = flatMat("spider-spinneret", 0xede9f2, { roughness: 0.68 });
  const abdGeo = geometry("spider-abd-lp", () => new THREE.IcosahedronGeometry(1, 1));
  const thxGeo = geometry("spider-thx-lp", () => new THREE.IcosahedronGeometry(1, 1));

  // Lower, sleeker crouched predator body closer to the grass
  const body = mesh(group, abdGeo, abdomenMat, "round-abdomen", [0, 0.48, -0.46], hitFlashMeshes);
  body.scale.set(0.46, 0.35, 0.52);
  const shield = mesh(group, geometry("spider-shield", () => new THREE.OctahedronGeometry(1, 0)), teamMat, "team-shield", [0, 0.73, -0.44], hitFlashMeshes);
  shield.scale.set(0.32, 0.14, 0.38);
  const backStripe = mesh(group, abdGeo, teamMat, "team-chevron", [0, 0.77, -0.22], hitFlashMeshes);
  backStripe.scale.set(0.22, 0.08, 0.13);

  // Twin rear silk spinnerets
  for (const side of [-1, 1]) {
    const sp = mesh(group, geometry("spider-spin-cone", () => new THREE.ConeGeometry(0.055, 0.24, 5)), silkTipMat, "spinneret-" + side, [side * 0.12, 0.37, -0.96], hitFlashMeshes);
    sp.rotation.x = -Math.PI * 0.52;
    sp.rotation.z = side * 0.18;
  }

  const thorax = mesh(group, thxGeo, thoraxMat, "cephalothorax", [0, 0.4, 0.16], hitFlashMeshes);
  thorax.scale.set(0.35, 0.23, 0.39);
  const collar = mesh(group, geometry("spider-collar", () => new THREE.CylinderGeometry(0.29, 0.34, 0.09, 7)), teamMat, "team-collar", [0, 0.57, 0.12], hitFlashMeshes);
  collar.rotation.x = 0.08;
  addVentralBelly(group, [
    [0, 0.24, -0.44, 0.35, 0.12, 0.39],
    [0, 0.26, -0.1, 0.14, 0.09, 0.12],
    [0, 0.24, 0.15, 0.29, 0.1, 0.32]
  ], bellyMat, hitFlashMeshes);

  // Articulated chunky pedipalps & glossy curved fangs
  for (const side of [-1, 1]) {
    createLimbBox(group, [side * 0.19, 0.37, 0.42], [side * 0.3, 0.34, 0.74], 0.064, legMat, hitFlashMeshes, 5);
    createLimbBox(group, [side * 0.3, 0.34, 0.74], [side * 0.25, 0.12, 0.9], 0.048, teamMat, hitFlashMeshes, 5);
    const fang = mesh(group, geometry("spider-fang-cone", () => new THREE.ConeGeometry(0.056, 0.23, 5)), fangMat, "fang", [side * 0.09, 0.24, 0.56], hitFlashMeshes);
    fang.rotation.x = Math.PI - 0.18;
    fang.rotation.z = side * 0.12;
  }

  // 8 wide-splayed natural spider legs (knees arch out & up, tibiae sweep outward gracefully!)
  const legLayouts = [
    [-1, 0.34, 0.25, 1.08, 0.88, 0, "front"],
    [-1, 0.14, 0.3, 1.18, 0.36, Math.PI, "mid"],
    [-1, -0.06, 0.29, 1.14, -0.26, 0, "mid"],
    [-1, -0.26, 0.25, 1.04, -0.92, Math.PI, "hind"],
    [1, 0.34, 0.25, 1.08, 0.88, Math.PI, "front"],
    [1, 0.14, 0.3, 1.18, 0.36, 0, "mid"],
    [1, -0.06, 0.29, 1.14, -0.26, Math.PI, "mid"],
    [1, -0.26, 0.25, 1.04, -0.92, 0, "hind"]
  ];
  legLayouts.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.37;
    legs.push(buildArticulatedLeg(group, {
      name: "spider-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.52, 0.44, dz * 0.5],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.056,
      femurMat: legMat,
      tibiaMat,
      jointMat: teamMat,
      footMat: fangMat,
      gaitPhase,
      swingAmp: 0.36,
      liftAmp: 0.3,
      kneeFlexAmp: 0.38,
      stanceExtendAmp: 0.07
    }, hitFlashMeshes));
  });

  addGooglyEyes(group, [
    [-0.1, 0.49, 0.49, 0.095, 0.15, 0.08],
    [0.1, 0.49, 0.49, 0.095, -0.18, -0.06],
    [-0.22, 0.46, 0.44, 0.056, -0.2, 0.1],
    [0.22, 0.46, 0.44, 0.056, 0.16, -0.1],
    [-0.17, 0.56, 0.45, 0.048, 0.12, 0.16],
    [0.17, 0.56, 0.45, 0.048, -0.12, 0.1]
  ]);

  return {
    group, body, legs, hitFlashMeshes,
    contactShadow: contactShadow(group, 0.92, 0.96),
    ...hpBar(group, 1.28, tint),
    slowIndicator: slowRing(group, 0.96)
  };
}

export function mantis(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [], claws = [];
  group.name = "mantis-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const greenMat = flatMat("mantis-green", 0x5ca63c, { roughness: 0.66 });
  const lightGreenMat = flatMat("mantis-light-green", 0x7bc752, { roughness: 0.68 });
  const bellyMat = flatMat("mantis-belly", 0x9ad470, { roughness: 0.82 });
  const spineMat = flatMat("mantis-spine", 0xfefce8, { roughness: 0.55 });
  const teamMat = flatMat("mantis-team-" + tint, teamBright, { roughness: 0.54, metalness: 0.1 });
  const bladeMat = flatMat("mantis-blade-" + tint, teamBright, { roughness: 0.4, metalness: 0.22 });
  const roundGeo = geometry("mantis-round", () => new THREE.IcosahedronGeometry(1, 1));
  const spineGeo = geometry("mantis-claw-spine", () => new THREE.ConeGeometry(0.02, 0.09, 4));

  const body = mesh(group, roundGeo, greenMat, "slender-abdomen", [0, 0.76, -0.34], hitFlashMeshes);
  body.scale.set(0.26, 0.19, 0.6);
  const wingTrim = mesh(group, roundGeo, teamMat, "wing-trim", [0, 0.9, -0.32], hitFlashMeshes);
  wingTrim.scale.set(0.21, 0.065, 0.48);
  addVentralBelly(group, [
    [0, 0.62, -0.38, 0.2, 0.09, 0.44],
    [0, 0.64, -0.02, 0.17, 0.09, 0.22]
  ], bellyMat, hitFlashMeshes);

  createLimbBox(group, [0, 0.78, 0.06], [0, 1.28, 0.48], 0.105, greenMat, hitFlashMeshes, 6);
  const chestArmor = mesh(group, roundGeo, teamMat, "chest-armor", [0, 1.07, 0.3], hitFlashMeshes);
  chestArmor.scale.set(0.15, 0.21, 0.1);
  chestArmor.rotation.x = 0.68;

  const head = mesh(group, geometry("mantis-head-tri", () => new THREE.ConeGeometry(0.24, 0.25, 3)), lightGreenMat, "triangle-head", [0, 1.32, 0.58], hitFlashMeshes);
  head.rotation.x = Math.PI;
  head.rotation.y = Math.PI / 6;
  head.scale.set(1.18, 1.02, 0.8);

  for (const side of [-1, 1]) {
    createLimbBox(group, [side * 0.07, 1.42, 0.6], [side * 0.27, 1.7, 0.98], 0.018, greenMat, hitFlashMeshes, 4);
  }

  addGooglyEyes(group, [
    [-0.18, 1.4, 0.64, 0.094, 0.14, 0.06],
    [0.18, 1.4, 0.64, 0.094, -0.18, -0.08]
  ]);

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = "mantis-claw-pivot-" + side;
    pivot.position.set(side * 0.15, 1.22, 0.44);
    pivot.userData.side = side;
    group.add(pivot);
    createLimbBox(pivot, [0, 0, 0], [side * 0.19, -0.34, 0.3], 0.064, lightGreenMat, hitFlashMeshes, 5);
    const femur = mesh(pivot, geometry("mantis-femur", () => new THREE.IcosahedronGeometry(1, 0)), teamMat, "raptorial-femur", [side * 0.21, -0.22, 0.46], hitFlashMeshes);
    femur.scale.set(0.08, 0.12, 0.3);
    femur.rotation.x = -0.58;
    // Predatory grasping spines along underside of raptorial femur
    for (let sp = 0; sp < 3; sp++) {
      const tooth = mesh(pivot, spineGeo, spineMat, "claw-spine-" + sp, [side * 0.21, -0.31 + sp * 0.05, 0.34 + sp * 0.11], hitFlashMeshes);
      tooth.rotation.x = Math.PI;
    }
    const blade = mesh(pivot, geometry("mantis-blade-cone", () => new THREE.ConeGeometry(0.062, 0.48, 4)), bladeMat, "scythe-blade", [side * 0.21, -0.45, 0.65], hitFlashMeshes);
    blade.rotation.x = Math.PI - 0.35;
    claws.push(pivot);
  }

  const stiltLegs = [
    [-1, 0.04, 0.16, 0.78, 0.28, 0, "mid"],
    [1, 0.04, 0.16, 0.78, 0.28, Math.PI, "mid"],
    [-1, -0.28, 0.17, 0.74, -0.78, Math.PI * 0.5, "hind"],
    [1, -0.28, 0.17, 0.74, -0.78, Math.PI * 1.5, "hind"]
  ];
  stiltLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.72;
    legs.push(buildArticulatedLeg(group, {
      name: "mantis-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.62, 0.18, dz * 0.45],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.044,
      femurMat: greenMat,
      tibiaMat: lightGreenMat,
      jointMat: teamMat,
      footMat: teamMat,
      gaitPhase,
      swingAmp: 0.42,
      liftAmp: 0.3,
      kneeFlexAmp: 0.38,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes, claws, clawAxis: "x",
    contactShadow: contactShadow(group, 0.74, 0.92),
    ...hpBar(group, 1.9, tint),
    slowIndicator: slowRing(group, 0.88)
  };
}

export function grasshopper(team, tint) {
  const group = new THREE.Group(), legs = [], hindLegs = [], wings = [], hitFlashMeshes = [];
  group.name = "grasshopper-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const greenMain = flatMat("gh-green-main", 0x62b034, { roughness: 0.68 });
  const greenOlive = flatMat("gh-green-olive", 0x4c8d27, { roughness: 0.7 });
  const limeMat = flatMat("gh-lime", 0x9ad452, { roughness: 0.72 });
  const bellyMat = flatMat("gh-belly-cream", 0xc7dc78, { roughness: 0.82 });
  const spineMat = flatMat("gh-spine-dark", 0x3b2c1a, { roughness: 0.66 });
  const teamMat = flatMat("gh-team-" + tint, teamBright, { roughness: 0.56 });
  const hindWingMat = material("gh-hindwing-mat", 0xfef9c3, {
    transparent: true,
    opacity: 0.74,
    roughness: 0.34,
    side: THREE.DoubleSide,
    flatShading: true
  });
  const roundGeo = geometry("gh-round", () => new THREE.IcosahedronGeometry(1, 1));
  const polyGeo = geometry("gh-poly", () => new THREE.IcosahedronGeometry(1, 0));

  let body = null;
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const z = 0.05 - i * 0.21;
    const rX = 0.22 - t * 0.08;
    const rY = 0.18 - t * 0.06;
    const seg = mesh(group, roundGeo, i % 2 === 0 ? greenMain : greenOlive, "gh-abd-" + i, [0, 0.56 - t * 0.05, z], hitFlashMeshes);
    seg.scale.set(rX, rY, 0.19);
    if (i === 1) body = seg;
  }
  const abdStripe = mesh(group, roundGeo, limeMat, "gh-abd-stripe", [0, 0.68, -0.28], hitFlashMeshes);
  abdStripe.scale.set(0.11, 0.05, 0.44);
  addVentralBelly(group, [
    [0, 0.4, -0.18, 0.18, 0.08, 0.38],
    [0, 0.42, 0.28, 0.19, 0.09, 0.24]
  ], bellyMat, hitFlashMeshes);

  // Saddle-shaped pronotum with team V-ridge crest
  const pronotum = mesh(group, roundGeo, greenOlive, "gh-pronotum", [0, 0.64, 0.32], hitFlashMeshes);
  pronotum.scale.set(0.26, 0.24, 0.28);
  for (const side of [-1, 1]) {
    const vRidge = mesh(group, geometry("gh-v-ridge", () => new THREE.BoxGeometry(0.06, 0.05, 0.34)), teamMat, "pronotum-v-" + side, [side * 0.1, 0.85, 0.32], hitFlashMeshes);
    vRidge.rotation.y = side * 0.34;
    vRidge.rotation.z = -side * 0.2;
  }

  // Vertical hypognathous head + big googly eyes + short antennae
  const head = mesh(group, roundGeo, greenMain, "gh-head", [0, 0.64, 0.66], hitFlashMeshes);
  head.scale.set(0.24, 0.3, 0.22);
  const faceShield = mesh(group, polyGeo, limeMat, "gh-face", [0, 0.56, 0.84], hitFlashMeshes);
  faceShield.scale.set(0.14, 0.17, 0.08);
  for (const side of [-1, 1]) {
    const jaw = mesh(group, geometry("gh-jaw", () => new THREE.ConeGeometry(0.04, 0.14, 4)), spineMat, "gh-mandible-" + side, [side * 0.07, 0.35, 0.72], hitFlashMeshes);
    jaw.rotation.x = Math.PI - 0.18;
    createLimbBox(group, [side * 0.08, 0.84, 0.76], [side * 0.17, 1.0, 0.96], 0.019, spineMat, hitFlashMeshes, 4);
    createLimbBox(group, [side * 0.17, 1.0, 0.96], [side * 0.22, 1.04, 1.12], 0.014, spineMat, hitFlashMeshes, 4);
  }
  addGooglyEyes(group, [
    [-0.14, 0.75, 0.78, 0.095, 0.14, 0.06],
    [0.14, 0.75, 0.78, 0.095, -0.14, -0.05]
  ]);

  // Folded tegmina forewings + pale yellow membranous hindwings (open only when jumping!)
  const tegminaGeo = geometry("gh-tegmina", () => new THREE.BoxGeometry(0.08, 0.16, 1.18));
  const hindWingGeo = geometry("gh-hindwing", () => new THREE.PlaneGeometry(0.32, 0.98));
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = "gh-wing-pivot-" + side;
    pivot.position.set(side * 0.14, 0.73, 0.24);
    pivot.userData.side = side;
    pivot.userData.baseZ = side * 0.12;
    pivot.userData.foldedWing = true;
    const tegmina = new THREE.Mesh(tegminaGeo, side < 0 ? greenOlive : greenMain);
    tegmina.position.set(side * 0.02, -0.03, -0.56);
    tegmina.rotation.x = -0.06;
    tegmina.castShadow = true;
    tegmina.receiveShadow = true;
    const teamBand = new THREE.Mesh(geometry("gh-wing-band", () => new THREE.BoxGeometry(0.095, 0.06, 0.52)), teamMat);
    teamBand.position.set(side * 0.02, 0.02, -0.36);
    teamBand.rotation.x = -0.06;
    const innerWing = new THREE.Mesh(hindWingGeo, hindWingMat);
    innerWing.position.set(side * 0.06, -0.04, -0.5);
    innerWing.rotation.x = -Math.PI / 2 - 0.06;
    innerWing.rotation.y = side * 0.12;
    pivot.add(tegmina, teamBand, innerWing);
    pivot.rotation.y = side * 0.04;
    pivot.rotation.z = side * 0.06;
    hitFlashMeshes.push(tegmina, teamBand);
    group.add(pivot);
    wings.push(pivot);
  }

  // 4 slender front & middle walking legs
  const walkLegs = [
    [-1, 0.38, 0.19, 0.54, 0.58, 0, "front"],
    [1, 0.38, 0.19, 0.54, 0.58, Math.PI, "front"],
    [-1, 0.12, 0.2, 0.58, 0.14, Math.PI, "mid"],
    [1, 0.12, 0.2, 0.58, 0.14, 0, "mid"]
  ];
  walkLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.44;
    legs.push(buildArticulatedLeg(group, {
      name: "gh-walk-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.58, 0.1, dz * 0.45],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.034,
      femurMat: greenMain,
      tibiaMat: greenOlive,
      jointMat: limeMat,
      footMat: spineMat,
      gaitPhase,
      swingAmp: 0.42,
      liftAmp: 0.28,
      kneeFlexAmp: 0.34,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes));
  });

  // 2 massive V-shaped jumping/kicking hind legs with bulging femur muscles & spiny tibiae
  const spineGeo = geometry("gh-tibia-spine", () => new THREE.ConeGeometry(0.022, 0.12, 4));
  for (const side of [-1, 1]) {
    const hipPos = [side * 0.22, 0.48, -0.08];
    const kneeOffset = [side * 0.24, 0.54, -0.52];
    const footOffset = [side * 0.3, -0.48 + 0.015, -0.96];
    const pivot = buildArticulatedLeg(group, {
      name: "gh-hind-leg-" + side,
      side,
      legRole: "hind",
      hipPos,
      kneeOffset,
      footOffset,
      radius: 0.052,
      femurMat: greenOlive,
      tibiaMat: greenMain,
      jointMat: teamMat,
      footMat: spineMat,
      gaitPhase: side < 0 ? 0 : Math.PI,
      swingAmp: 0.24,
      liftAmp: 0.22,
      kneeFlexAmp: 0.28,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes);

    const kVec = new THREE.Vector3(...kneeOffset);
    const kLen = kVec.length();
    const kDir = kVec.clone().normalize();
    const muscle = new THREE.Mesh(roundGeo, greenMain);
    muscle.name = "hind-femur-muscle";
    muscle.position.copy(kVec).multiplyScalar(0.5);
    muscle.scale.set(0.115, kLen * 0.52, 0.145);
    muscle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), kDir);
    muscle.castShadow = true;
    muscle.receiveShadow = true;
    pivot.add(muscle);
    hitFlashMeshes.push(muscle);

    const stripe = new THREE.Mesh(roundGeo, teamMat);
    stripe.name = "hind-femur-stripe";
    stripe.position.copy(kVec).multiplyScalar(0.46).add(new THREE.Vector3(side * 0.052, 0.02, 0));
    stripe.scale.set(0.055, kLen * 0.34, 0.075);
    stripe.quaternion.copy(muscle.quaternion);
    stripe.castShadow = true;
    pivot.add(stripe);
    hitFlashMeshes.push(stripe);

    const kneePivot = pivot.userData.kneePivot;
    const relFoot = [
      footOffset[0] - kneeOffset[0],
      footOffset[1] - kneeOffset[1],
      footOffset[2] - kneeOffset[2]
    ];
    [0.25, 0.43, 0.61, 0.79].forEach((frac, sIdx) => {
      for (const sSide of [-1, 1]) {
        const sp = new THREE.Mesh(spineGeo, spineMat);
        sp.name = "tibia-spine-" + sIdx + "-" + sSide;
        sp.position.set(
          relFoot[0] * frac + sSide * 0.032,
          relFoot[1] * frac,
          relFoot[2] * frac - 0.048
        );
        sp.rotation.x = -Math.PI * 0.62;
        sp.rotation.z = -sSide * 0.35;
        sp.castShadow = true;
        kneePivot.add(sp);
        hitFlashMeshes.push(sp);
      }
    });

    pivot.userData.isGrasshopperHind = true;
    pivot.userData.reach = 0.92;
    legs.push(pivot);
    hindLegs.push(pivot);
  }

  return {
    group, body, legs, hindLegs, wings, foldedWings: true, hitFlashMeshes,
    contactShadow: contactShadow(group, 0.72, 1.0),
    ...hpBar(group, 1.56, tint),
    slowIndicator: slowRing(group, 0.86)
  };
}
