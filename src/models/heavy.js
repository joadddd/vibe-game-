import * as THREE from "three";
import {
  geometry,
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

export function bombardier(team, tint) {
  // Real Brachinus bombardier beetle: slender amber-orange head/cordate pronotum/legs,
  // glossy metallic navy-blue grooved elytra truncated at rear, glowing exposed pygidium glands
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "bombardier-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const orangeBody = flatMat("bomb-amber-orange", 0xec6d22, { roughness: 0.62 });
  const orangeDark = flatMat("bomb-amber-dark", 0xc45318, { roughness: 0.68 });
  const bellyMat = flatMat("bomb-belly", 0xd47a3f, { roughness: 0.8 });
  const elytraBlue = flatMat("bomb-elytra-blue", 0x1d2e4f, { roughness: 0.34, metalness: 0.32 });
  const elytraRidge = flatMat("bomb-elytra-ridge", 0x2c4470, { roughness: 0.34, metalness: 0.34 });
  const slateMat = flatMat("bomb-slate", 0x202938, { roughness: 0.52, metalness: 0.22 });
  const teamMat = flatMat("bomb-team-" + tint, teamBright, { roughness: 0.48, metalness: 0.14 });
  const pygidiumGlow = flatMat("bomb-pygidium-glow", 0xf97316, {
    roughness: 0.35,
    emissive: 0xc2410c,
    emissiveIntensity: 0.45
  });
  const roundGeo = geometry("bomb-round", () => new THREE.IcosahedronGeometry(1, 1));
  const nozzleGeo = geometry("bomb-nozzle-cone", () => new THREE.ConeGeometry(0.052, 0.22, 5));

  const body = mesh(group, roundGeo, slateMat, "armored-core", [0, 0.4, -0.18], hitFlashMeshes);
  body.scale.set(0.36, 0.19, 0.49);
  for (const side of [-1, 1]) {
    const elytron = mesh(group, roundGeo, elytraBlue, "elytron-" + side, [side * 0.19, 0.51, -0.14], hitFlashMeshes);
    elytron.scale.set(0.22, 0.22, 0.48);
    const ridge1 = mesh(group, geometry("bomb-ridge-lp", () => new THREE.CylinderGeometry(0.022, 0.024, 0.72, 5)), elytraRidge, "elytra-ridge-a-" + side, [side * 0.14, 0.68, -0.14], hitFlashMeshes);
    ridge1.rotation.x = Math.PI / 2;
    const ridge2 = mesh(group, geometry("bomb-ridge-lp", () => new THREE.CylinderGeometry(0.022, 0.024, 0.64, 5)), elytraRidge, "elytra-ridge-b-" + side, [side * 0.27, 0.62, -0.14], hitFlashMeshes);
    ridge2.rotation.x = Math.PI / 2;
    const stripe = mesh(group, roundGeo, teamMat, "team-stripe-" + side, [side * 0.22, 0.65, -0.02], hitFlashMeshes);
    stripe.scale.set(0.11, 0.06, 0.28);
  }
  const seam = mesh(group, geometry("bomb-seam-lp", () => new THREE.CylinderGeometry(0.02, 0.02, 0.76, 5)), slateMat, "elytra-seam", [0, 0.69, -0.14], hitFlashMeshes);
  seam.rotation.x = Math.PI / 2;
  const collar = mesh(group, roundGeo, teamMat, "pronotum-collar", [0, 0.58, 0.28], hitFlashMeshes);
  collar.scale.set(0.22, 0.06, 0.14);

  const pygidium = mesh(group, roundGeo, pygidiumGlow, "pygidium-tip", [0, 0.44, -0.66], hitFlashMeshes);
  pygidium.scale.set(0.24, 0.14, 0.16);
  for (const side of [-1, 1]) {
    const nozzle = mesh(group, nozzleGeo, orangeDark, "spray-nozzle-" + side, [side * 0.09, 0.47, -0.82], hitFlashMeshes);
    nozzle.rotation.x = -Math.PI * 0.42;
    nozzle.rotation.z = side * 0.14;
    const tipGlow = mesh(group, geometry("bomb-tip-ico", () => new THREE.IcosahedronGeometry(0.045, 0)), pygidiumGlow, "spray-glow-" + side, [side * 0.1, 0.5, -0.92], hitFlashMeshes);
    tipGlow.scale.setScalar(0.95);
  }

  addVentralBelly(group, [
    [0, 0.28, -0.24, 0.31, 0.09, 0.38],
    [0, 0.31, 0.34, 0.18, 0.08, 0.18],
    [0, 0.33, 0.62, 0.16, 0.07, 0.14]
  ], bellyMat, hitFlashMeshes);

  const pronotum = mesh(group, geometry("bomb-pronotum-cyl", () => new THREE.CylinderGeometry(0.24, 0.16, 0.24, 7)), orangeBody, "cordate-pronotum", [0, 0.44, 0.38], hitFlashMeshes);
  pronotum.rotation.x = 0.08;
  pronotum.scale.set(1.05, 1, 1.15);

  const head = mesh(group, roundGeo, orangeBody, "head", [0, 0.43, 0.68], hitFlashMeshes);
  head.scale.set(0.19, 0.16, 0.22);
  for (const side of [-1, 1]) {
    const jaw = mesh(group, geometry("bomb-jaw", () => new THREE.ConeGeometry(0.036, 0.16, 4)), orangeDark, "mandible-" + side, [side * 0.08, 0.38, 0.9], hitFlashMeshes);
    jaw.rotation.x = Math.PI * 0.5;
    jaw.rotation.z = side * 0.28;
    createLimbBox(group, [side * 0.1, 0.47, 0.82], [side * 0.28, 0.58, 1.12], 0.015, orangeDark, hitFlashMeshes, 4);
    createLimbBox(group, [side * 0.28, 0.58, 1.12], [side * 0.42, 0.52, 1.38], 0.012, orangeDark, hitFlashMeshes, 4);
  }

  addGooglyEyes(group, [
    [-0.12, 0.49, 0.81, 0.082, 0.15, 0.06],
    [0.12, 0.49, 0.81, 0.082, -0.16, -0.06]
  ]);

  const bombLegs = [
    [-1, 0.3, 0.22, 0.68, 0.62, 0, "front"],
    [1, 0.3, 0.22, 0.68, 0.62, Math.PI, "front"],
    [-1, -0.04, 0.28, 0.78, -0.06, Math.PI, "mid"],
    [1, -0.04, 0.28, 0.78, -0.06, 0, "mid"],
    [-1, -0.38, 0.26, 0.76, -0.72, 0, "hind"],
    [1, -0.38, 0.26, 0.76, -0.72, Math.PI, "hind"]
  ];
  bombLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.34;
    legs.push(buildArticulatedLeg(group, {
      name: "bomb-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.54, 0.16, dz * 0.44],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.032,
      femurMat: orangeBody,
      tibiaMat: orangeDark,
      jointMat: teamMat,
      footMat: slateMat,
      gaitPhase,
      swingAmp: 0.44,
      liftAmp: 0.28,
      kneeFlexAmp: 0.34,
      stanceExtendAmp: 0.07
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes,
    contactShadow: contactShadow(group, 0.74, 0.94),
    ...hpBar(group, 1.24, tint),
    slowIndicator: slowRing(group, 0.9)
  };
}

export function stagBeetle(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [], claws = [];
  group.name = "stag-beetle-" + team;
  const teamBright = brightenHex(tint, 0.12);
  const mahogany = flatMat("stag-mahogany", 0x5c3024, { roughness: 0.42, metalness: 0.22 });
  const darkBrown = flatMat("stag-dark", 0x3b1e18, { roughness: 0.48, metalness: 0.18 });
  const bellyMat = flatMat("stag-belly", 0x875440, { roughness: 0.78 });
  const teamMat = flatMat("stag-team-" + tint, teamBright, { roughness: 0.38, metalness: 0.2 });
  const pincerMat = flatMat("stag-pincer-" + tint, brightenHex(tint, 0.18), { roughness: 0.34, metalness: 0.24 });
  const roundGeo = geometry("stag-round", () => new THREE.IcosahedronGeometry(1, 1));

  const body = mesh(group, roundGeo, darkBrown, "elytra-core", [0, 0.42, -0.44], hitFlashMeshes);
  body.scale.set(0.49, 0.22, 0.56);
  for (const side of [-1, 1]) {
    const elytron = mesh(group, roundGeo, teamMat, "elytron-" + side, [side * 0.24, 0.54, -0.46], hitFlashMeshes);
    elytron.scale.set(0.28, 0.24, 0.54);
  }
  mesh(group, geometry("stag-seam-lp", () => new THREE.CylinderGeometry(0.03, 0.03, 0.94, 5)), darkBrown, "elytra-seam", [0, 0.72, -0.46], hitFlashMeshes).rotation.x = Math.PI / 2;

  addVentralBelly(group, [
    [0, 0.28, -0.66, 0.38, 0.1, 0.22],
    [0, 0.27, -0.34, 0.44, 0.11, 0.24],
    [0, 0.28, 0.18, 0.42, 0.11, 0.24],
    [0, 0.3, 0.58, 0.36, 0.1, 0.2]
  ], bellyMat, hitFlashMeshes);

  const pronotum = mesh(group, geometry("stag-pronotum-cyl", () => new THREE.CylinderGeometry(0.48, 0.52, 0.3, 8)), mahogany, "pronotum", [0, 0.48, 0.2], hitFlashMeshes);
  pronotum.scale.set(1.05, 1, 0.56);
  const pTrim = mesh(group, roundGeo, teamMat, "pronotum-trim", [0, 0.62, 0.2], hitFlashMeshes);
  pTrim.scale.set(0.4, 0.08, 0.16);

  const head = mesh(group, roundGeo, darkBrown, "head", [0, 0.46, 0.6], hitFlashMeshes);
  head.scale.set(0.44, 0.19, 0.25);
  const crest = mesh(group, roundGeo, teamMat, "head-crest", [0, 0.61, 0.58], hitFlashMeshes);
  crest.scale.set(0.32, 0.07, 0.15);

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = "stag-pincer-pivot-" + side;
    pivot.position.set(side * 0.32, 0.48, 0.76);
    pivot.userData.pinchDir = -side;
    group.add(pivot);
    createLimbBox(pivot, [0, 0, 0], [side * 0.24, 0.04, 0.48], 0.075, pincerMat, hitFlashMeshes, 5);
    createLimbBox(pivot, [side * 0.24, 0.04, 0.48], [side * 0.14, 0.08, 0.9], 0.06, pincerMat, hitFlashMeshes, 5);
    const tip = mesh(pivot, geometry("stag-tip", () => new THREE.ConeGeometry(0.055, 0.24, 5)), pincerMat, "pincer-tip", [side * 0.02, 0.09, 1.0], hitFlashMeshes);
    tip.rotation.z = side * Math.PI * 0.42;
    tip.rotation.x = 0.25;
    const tooth1 = mesh(pivot, geometry("stag-tooth", () => new THREE.ConeGeometry(0.04, 0.16, 4)), darkBrown, "pincer-tooth-1", [side * 0.1, 0.05, 0.5], hitFlashMeshes);
    tooth1.rotation.z = side * Math.PI * 0.5;
    const tooth2 = mesh(pivot, geometry("stag-tooth", () => new THREE.ConeGeometry(0.04, 0.16, 4)), darkBrown, "pincer-tooth-2", [side * 0.06, 0.07, 0.74], hitFlashMeshes);
    tooth2.rotation.z = side * Math.PI * 0.5;
    claws.push(pivot);
  }

  const pincerGripPoint = new THREE.Object3D();
  pincerGripPoint.name = "pincer-grip-point";
  pincerGripPoint.position.set(0, 0.54, 1.32);
  group.add(pincerGripPoint);

  for (const side of [-1, 1]) {
    createLimbBox(group, [side * 0.38, 0.44, 0.74], [side * 0.58, 0.38, 0.88], 0.022, mahogany, hitFlashMeshes, 4);
    createLimbBox(group, [side * 0.58, 0.38, 0.88], [side * 0.62, 0.24, 0.96], 0.018, mahogany, hitFlashMeshes, 4);
  }

  addGooglyEyes(group, [
    [-0.27, 0.52, 0.8, 0.088, 0.16, 0.05],
    [0.27, 0.52, 0.8, 0.088, -0.14, -0.06]
  ]);

  const stagLegs = [
    [-1, 0.34, 0.42, 0.88, 0.58, 0, "front"],
    [1, 0.34, 0.42, 0.88, 0.58, Math.PI, "front"],
    [-1, -0.06, 0.44, 0.94, -0.1, Math.PI * 2 / 3, "mid"],
    [1, -0.06, 0.44, 0.94, -0.1, Math.PI * 5 / 3, "mid"],
    [-1, -0.5, 0.4, 0.86, -0.8, Math.PI * 4 / 3, "hind"],
    [1, -0.5, 0.4, 0.86, -0.8, Math.PI / 3, "hind"]
  ];
  stagLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.34;
    legs.push(buildArticulatedLeg(group, {
      name: "stag-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.56, 0.12, dz * 0.45],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.06,
      femurMat: mahogany,
      tibiaMat: darkBrown,
      jointMat: teamMat,
      footMat: darkBrown,
      gaitPhase,
      swingAmp: 0.38,
      liftAmp: 0.26,
      kneeFlexAmp: 0.3,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes, claws, clawAxis: "y", pincerGripPoint,
    contactShadow: contactShadow(group, 0.98, 1.32),
    ...hpBar(group, 1.44, tint),
    slowIndicator: slowRing(group, 1.15)
  };
}

export function centipede(team, tint) {
  // Giant Centipede: 22 seamlessly bridged segments with natural resting S-curve,
  // unmistakable predatory head + venomous forcipules vs tapered rear terminal legs!
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [], segments = [];
  group.name = "centipede-" + team;
  const teamBright = brightenHex(tint, 0.14);
  const terraA = flatMat("centi-terra-a", 0x8c462b, { roughness: 0.56, metalness: 0.14 });
  const terraB = flatMat("centi-terra-b", 0x6b3320, { roughness: 0.6, metalness: 0.12 });
  const jointDark = flatMat("centi-joint-dark", 0x451f14, { roughness: 0.72 });
  const bellyMat = flatMat("centi-belly", 0xb87a56, { roughness: 0.82 });
  const legMat = flatMat("centi-leg", 0xb86a3a, { roughness: 0.68 });
  const venomMat = flatMat("centi-venom", 0x84cc16, { roughness: 0.4, emissive: 0x3f6212, emissiveIntensity: 0.35 });
  const teamMat = flatMat("centi-team-" + tint, teamBright, { roughness: 0.48, metalness: 0.14 });
  const segGeo = geometry("centi-seg-cyl", () => new THREE.CylinderGeometry(0.22, 0.24, 0.13, 6));
  const armorGeo = geometry("centi-armor-ico", () => new THREE.IcosahedronGeometry(1, 0));
  const bridgeGeo = geometry("centi-bridge-ico", () => new THREE.IcosahedronGeometry(1, 1));

  let body = null;
  const count = 22;
  const segSpacing = 0.18;
  for (let i = 0; i < count; i++) {
    const segGroup = new THREE.Group();
    segGroup.name = "centipede-seg-" + i;
    const baseY = 0.22;
    const baseZ = 1.9 - i * segSpacing;
    // Organic gentle resting S-curve so centipede NEVER looks ruler-straight!
    const restX = Math.sin(i * 0.4) * 0.14;
    const restYaw = Math.cos(i * 0.4) * 0.18;
    segGroup.position.set(restX, baseY, baseZ);
    segGroup.rotation.y = restYaw;
    segGroup.userData.basePos = { x: restX, y: baseY, z: baseZ, restYaw };
    segGroup.userData.segSpacing = segSpacing;
    group.add(segGroup);
    segments.push(segGroup);

    const wScale = i === 0 ? 1.24 : i === count - 1 ? 0.62 : i === count - 2 ? 0.76 : 1.02 - Math.abs(i - 9.5) * 0.02;
    const plate = mesh(segGroup, segGeo, i === 0 ? teamMat : i % 2 === 0 ? terraA : terraB, "centi-body-" + i, [0, 0, 0], hitFlashMeshes);
    plate.scale.set(wScale * 1.1, i === 0 ? 1.25 : 1, i === 0 ? 0.92 : 0.68);
    if (i === 10) body = plate;

    if (i < count - 1) {
      const bridge = mesh(segGroup, bridgeGeo, jointDark, "centi-joint-" + i, [0, -0.005, -0.095], hitFlashMeshes);
      bridge.scale.set(wScale * 0.17, 0.082, 0.125);
    }

    const sternite = mesh(segGroup, armorGeo, bellyMat, "centi-belly-" + i, [0, -0.06, 0], hitFlashMeshes);
    sternite.scale.set(wScale * 0.2, 0.055, 0.14);

    const dorsal = mesh(segGroup, armorGeo, i === 0 ? terraA : i % 3 === 0 ? terraA : teamMat, "centi-armor-" + i, [0, 0.085, 0], hitFlashMeshes);
    dorsal.scale.set(wScale * 0.18, 0.058, 0.125);

    if (i === 0) {
      // Unmistakable predatory head with glowing venomous forcipules & sweeping curved antennae
      for (const side of [-1, 1]) {
        createLimbBox(segGroup, [side * 0.2, -0.01, 0.15], [side * 0.28, -0.01, 0.42], 0.044, terraB, hitFlashMeshes, 5);
        createLimbBox(segGroup, [side * 0.28, -0.01, 0.42], [side * 0.09, -0.01, 0.56], 0.032, venomMat, hitFlashMeshes, 5);
        createLimbBox(segGroup, [side * 0.14, 0.06, 0.18], [side * 0.34, 0.18, 0.54], 0.019, legMat, hitFlashMeshes, 4);
        createLimbBox(segGroup, [side * 0.34, 0.18, 0.54], [side * 0.58, 0.14, 0.88], 0.014, legMat, hitFlashMeshes, 4);
      }
      addGooglyEyes(segGroup, [
        [-0.15, 0.15, 0.16, 0.086, 0.16, 0.06],
        [0.15, 0.15, 0.16, 0.086, -0.14, -0.05]
      ]);
    } else if (i < count - 1) {
      for (const side of [-1, 1]) {
        legs.push(buildArticulatedLeg(segGroup, {
          name: "centi-leg-" + i + "-" + side,
          side,
          legRole: i <= 5 ? "front" : i >= 15 ? "hind" : "mid",
          hipPos: [side * 0.2 * wScale, -0.02, 0],
          kneeOffset: [side * 0.19, 0.08, -0.04],
          footOffset: [side * 0.31, -baseY + 0.02 + 0.015, -0.09],
          radius: 0.024,
          femurMat: legMat,
          tibiaMat: terraB,
          jointMat: teamMat,
          footMat: terraB,
          gaitPhase: i * 0.68 + (side < 0 ? 0 : Math.PI),
          swingAmp: 0.46,
          liftAmp: 0.24,
          kneeFlexAmp: 0.28,
          stanceExtendAmp: 0.05
        }, hitFlashMeshes));
      }
    }

    if (i === count - 1) {
      // Tapered tail with long splayed terminal legs (distinct from head!)
      for (const side of [-1, 1]) {
        createLimbBox(segGroup, [side * 0.08, 0.0, -0.1], [side * 0.24, 0.06, -0.44], 0.024, terraB, hitFlashMeshes, 4);
        createLimbBox(segGroup, [side * 0.24, 0.06, -0.44], [side * 0.32, -0.04, -0.74], 0.018, legMat, hitFlashMeshes, 4);
      }
    }
  }

  return {
    group, body, legs, hitFlashMeshes, segments,
    contactShadow: contactShadow(group, 0.56, 2.05),
    ...hpBar(group, 1.08, tint),
    slowIndicator: slowRing(group, 1.2)
  };
}

export function rhino(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "rhino-" + team;
  const teamBright = brightenHex(tint, 0.12);
  const shellMat = flatMat("rhino-shell-warm", 0x4c2b20, { roughness: 0.38, metalness: 0.24 });
  const darkMat = flatMat("rhino-dark-warm", 0x351d16, { roughness: 0.44, metalness: 0.2 });
  const footBronzeMat = flatMat("rhino-foot-bronze", 0x5c3a28, { roughness: 0.58, metalness: 0.18 });
  const bellyMat = flatMat("rhino-belly-bronze", 0x7d533c, { roughness: 0.78 });
  const teamMat = flatMat("rhino-team-" + tint, teamBright, { roughness: 0.36, metalness: 0.22 });
  const hornMat = flatMat("rhino-horn-gold", 0xd99026, { roughness: 0.36, metalness: 0.28 });
  const domeGeo = geometry("rhino-dome", () => new THREE.IcosahedronGeometry(1, 1));

  const body = mesh(group, domeGeo, darkMat, "armored-core", [0, 0.82, -0.3], hitFlashMeshes);
  body.scale.set(0.74, 0.36, 0.84);
  for (const side of [-1, 1]) {
    const elytron = mesh(group, domeGeo, shellMat, "elytron-" + side, [side * 0.36, 1.02, -0.34], hitFlashMeshes);
    elytron.scale.set(0.46, 0.44, 0.82);
    const plate = mesh(group, domeGeo, teamMat, "team-armor-" + side, [side * 0.34, 1.34, -0.3], hitFlashMeshes);
    plate.scale.set(0.28, 0.11, 0.52);
    plate.rotation.z = -side * 0.22;
    plate.rotation.x = -0.06;
  }
  mesh(group, geometry("rhino-seam-lp", () => new THREE.CylinderGeometry(0.04, 0.04, 1.34, 5)), darkMat, "elytra-seam", [0, 1.38, -0.34], hitFlashMeshes).rotation.x = Math.PI / 2;

  addVentralBelly(group, [
    [0, 0.54, -0.82, 0.52, 0.16, 0.26],
    [0, 0.5, -0.42, 0.62, 0.18, 0.3],
    [0, 0.5, 0.02, 0.64, 0.18, 0.3],
    [0, 0.54, 0.52, 0.58, 0.16, 0.32]
  ], bellyMat, hitFlashMeshes);

  const pronotum = mesh(group, domeGeo, teamMat, "pronotum-dome", [0, 1.02, 0.56], hitFlashMeshes);
  pronotum.scale.set(0.64, 0.44, 0.44);
  createLimbBox(group, [0, 1.28, 0.72], [0, 1.48, 1.1], 0.085, darkMat, hitFlashMeshes, 5);
  const tHornTip = mesh(group, geometry("rhino-thorn-tip", () => new THREE.ConeGeometry(0.075, 0.22, 5)), hornMat, "thoracic-horn-tip", [0, 1.52, 1.18], hitFlashMeshes);
  tHornTip.rotation.x = Math.PI * 0.38;

  const head = mesh(group, domeGeo, darkMat, "head", [0, 0.78, 0.98], hitFlashMeshes);
  head.scale.set(0.4, 0.28, 0.32);

  createLimbBox(group, [0, 0.82, 1.14], [0, 1.08, 1.56], 0.12, darkMat, hitFlashMeshes, 6);
  const hornCollar = mesh(group, geometry("rhino-horn-collar", () => new THREE.CylinderGeometry(0.15, 0.16, 0.12, 6)), teamMat, "horn-collar", [0, 0.96, 1.36], hitFlashMeshes);
  hornCollar.rotation.x = 1.0;
  createLimbBox(group, [0, 1.08, 1.56], [0, 1.58, 1.76], 0.095, hornMat, hitFlashMeshes, 6);
  for (const side of [-1, 1]) {
    createLimbBox(group, [0, 1.56, 1.75], [side * 0.24, 1.92, 1.86], 0.056, hornMat, hitFlashMeshes, 5);
    const prong = mesh(group, geometry("rhino-prong-tip", () => new THREE.ConeGeometry(0.05, 0.18, 4)), teamMat, "y-horn-tip", [side * 0.29, 2.01, 1.88], hitFlashMeshes);
    prong.rotation.z = -side * 0.48;
    prong.rotation.x = 0.2;
  }

  for (const side of [-1, 1]) {
    createLimbBox(group, [side * 0.34, 0.76, 1.06], [side * 0.56, 0.7, 1.24], 0.032, darkMat, hitFlashMeshes, 4);
    mesh(group, geometry("rhino-ant-club", () => new THREE.IcosahedronGeometry(0.06, 0)), hornMat, "antenna-club", [side * 0.56, 0.7, 1.24], hitFlashMeshes);
  }

  addGooglyEyes(group, [
    [-0.31, 0.9, 1.18, 0.145, 0.16, 0.08],
    [0.31, 0.9, 1.18, 0.145, -0.18, -0.06]
  ]);

  const rhinoLegs = [
    [-1, 0.48, 0.58, 1.18, 0.8, 0, "front"],
    [1, 0.48, 0.58, 1.18, 0.8, Math.PI, "front"],
    [-1, -0.1, 0.64, 1.26, -0.12, Math.PI * 2 / 3, "mid"],
    [1, -0.1, 0.64, 1.26, -0.12, Math.PI * 5 / 3, "mid"],
    [-1, -0.72, 0.56, 1.16, -1.02, Math.PI * 4 / 3, "hind"],
    [1, -0.72, 0.56, 1.16, -1.02, Math.PI / 3, "hind"]
  ];
  rhinoLegs.forEach(([side, hipZ, hipX, reachX, reachZ, gaitPhase, legRole], i) => {
    const dx = side * (reachX - hipX);
    const dz = reachZ - hipZ;
    const hy = 0.66;
    legs.push(buildArticulatedLeg(group, {
      name: "rhino-leg-" + i,
      side,
      legRole,
      hipPos: [side * hipX, hy, hipZ],
      kneeOffset: [dx * 0.58, 0.18, dz * 0.42],
      footOffset: [dx, -hy + 0.015, dz],
      radius: 0.122,
      femurMat: shellMat,
      tibiaMat: darkMat,
      jointMat: teamMat,
      footMat: footBronzeMat,
      gaitPhase,
      swingAmp: 0.36,
      liftAmp: 0.26,
      kneeFlexAmp: 0.3,
      stanceExtendAmp: 0.06
    }, hitFlashMeshes));
  });

  return {
    group, body, legs, hitFlashMeshes,
    contactShadow: contactShadow(group, 1.32, 1.56),
    ...hpBar(group, 2.34, tint),
    slowIndicator: slowRing(group, 1.48)
  };
}
