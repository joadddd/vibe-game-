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

export function bee(team, tint) {
  const hoverHeight = 1.05;
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [], wings = [];
  group.name = "bee-" + team;
  const hoverGroup = new THREE.Group();
  hoverGroup.name = "bee-hover";
  hoverGroup.position.y = hoverHeight;
  group.add(hoverGroup);

  const teamBright = brightenHex(tint, 0.14);
  const yellowMat = flatMat("bee-yellow", 0xf7c234, { roughness: 0.68 });
  const pollenMat = flatMat("bee-pollen-basket", 0xfacc15, { roughness: 0.52, emissive: 0xca8a04, emissiveIntensity: 0.18 });
  const darkMat = flatMat("bee-dark", 0x26201e, { roughness: 0.7 });
  const bellyMat = flatMat("bee-belly", 0x9b742c, { roughness: 0.82 });
  const teamMat = flatMat("bee-team-" + tint, teamBright, { roughness: 0.56 });
  const wingMat = material("bee-wing-mat", 0xeefaff, {
    transparent: true,
    opacity: 0.72,
    roughness: 0.22,
    metalness: 0.06,
    side: THREE.DoubleSide,
    flatShading: true
  });
  const puffGeo = geometry("bee-puff", () => new THREE.IcosahedronGeometry(1, 1));

  const abdSpecs = [
    [-0.18, 0.25, 0.2, yellowMat],
    [-0.34, 0.3, 0.18, darkMat],
    [-0.5, 0.26, 0.17, yellowMat],
    [-0.64, 0.2, 0.15, darkMat],
    [-0.75, 0.13, 0.11, yellowMat]
  ];
  let body = null;
  abdSpecs.forEach(([z, rx, rz, mat], i) => {
    const seg = mesh(hoverGroup, puffGeo, mat, "bee-abd-" + i, [0, -0.04 - i * 0.02, z], hitFlashMeshes);
    seg.scale.set(rx, rx * 0.92, rz);
    if (i === 1) body = seg;
  });
  const stinger = mesh(hoverGroup, geometry("bee-stinger", () => new THREE.ConeGeometry(0.056, 0.25, 5)), darkMat, "stinger", [0, -0.12, -0.94], hitFlashMeshes);
  stinger.rotation.x = -Math.PI / 2;

  const thorax = mesh(hoverGroup, puffGeo, teamMat, "bee-thorax", [0, 0.04, 0.12], hitFlashMeshes);
  thorax.scale.set(0.29, 0.27, 0.27);
  const fluff = mesh(hoverGroup, geometry("bee-fluff", () => new THREE.IcosahedronGeometry(0.24, 0)), yellowMat, "bee-fuzz", [0, 0.07, 0.0], hitFlashMeshes);
  fluff.scale.set(1.15, 0.95, 0.74);
  addVentralBelly(hoverGroup, [
    [0, -0.16, 0.08, 0.2, 0.09, 0.22]
  ], bellyMat, hitFlashMeshes);

  const head = mesh(hoverGroup, puffGeo, darkMat, "bee-head", [0, 0.0, 0.43], hitFlashMeshes);
  head.scale.set(0.23, 0.22, 0.19);

  for (const side of [-1, 1]) {
    createLimbBox(hoverGroup, [side * 0.08, 0.14, 0.53], [side * 0.16, 0.29, 0.65], 0.018, darkMat, hitFlashMeshes, 4);
    createLimbBox(hoverGroup, [side * 0.16, 0.29, 0.65], [side * 0.29, 0.21, 0.84], 0.014, darkMat, hitFlashMeshes, 4);
  }

  addGooglyEyes(hoverGroup, [
    [-0.14, 0.05, 0.56, 0.098, 0.14, 0.04],
    [0.14, 0.05, 0.56, 0.098, -0.16, -0.04]
  ]);

  // Distinct forewing + smaller hindwing pair per side for vivid silhouette at all angles
  const foreWingShape = new THREE.Shape();
  foreWingShape.moveTo(0, 0);
  foreWingShape.quadraticCurveTo(0.32, 0.16, 0.62, -0.16);
  foreWingShape.quadraticCurveTo(0.7, -0.54, 0.26, -0.74);
  foreWingShape.quadraticCurveTo(0.02, -0.42, 0, 0);
  const beeForeWingGeo = geometry("bee-forewing-shape", () => new THREE.ShapeGeometry(foreWingShape, 6));
  const hindWingShape = new THREE.Shape();
  hindWingShape.moveTo(0, 0);
  hindWingShape.quadraticCurveTo(0.22, 0.06, 0.42, -0.18);
  hindWingShape.quadraticCurveTo(0.42, -0.48, 0.14, -0.56);
  hindWingShape.quadraticCurveTo(0.0, -0.32, 0, 0);
  const beeHindWingGeo = geometry("bee-hindwing-shape", () => new THREE.ShapeGeometry(hindWingShape, 5));

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = "bee-wing-pivot-" + side;
    pivot.position.set(side * 0.15, 0.25, 0.11);
    pivot.userData.side = side;
    pivot.userData.baseZ = side * 0.28;
    const fore = new THREE.Mesh(beeForeWingGeo, wingMat);
    fore.rotation.x = Math.PI / 2;
    fore.scale.x = side;
    fore.rotation.z = side * 0.24;
    fore.castShadow = true;
    const hind = new THREE.Mesh(beeHindWingGeo, wingMat);
    hind.position.set(side * 0.02, -0.02, -0.14);
    hind.rotation.x = Math.PI / 2;
    hind.scale.x = side;
    hind.rotation.z = side * 0.42;
    pivot.add(fore, hind);
    hoverGroup.add(pivot);
    wings.push(pivot);
  }

  for (const side of [-1, 1]) {
    [0.22, 0.06, -0.12].forEach((z, idx) => {
      const leg = buildArticulatedLeg(hoverGroup, {
        name: "bee-leg-" + side + "-" + idx,
        side,
        legRole: idx === 0 ? "front" : idx === 2 ? "hind" : "mid",
        hipPos: [side * 0.15, -0.13, z],
        kneeOffset: [side * 0.14, -0.18, -0.04],
        footOffset: [side * 0.08, -0.4, -0.12],
        radius: 0.024,
        femurMat: darkMat,
        tibiaMat: darkMat,
        jointMat: yellowMat,
        footMat: darkMat,
        gaitPhase: idx * 1.1 + (side < 0 ? 0 : Math.PI),
        swingAmp: 0.1,
        liftAmp: 0.06,
        kneeFlexAmp: 0.12,
        stanceExtendAmp: 0.03
      }, hitFlashMeshes);
      // Golden pollen basket on hind legs!
      if (idx === 2) {
        const basket = mesh(leg.userData.kneePivot, geometry("bee-pollen-ico", () => new THREE.IcosahedronGeometry(0.055, 0)), pollenMat, "pollen-basket", [side * 0.02, -0.08, -0.02], hitFlashMeshes);
        basket.scale.set(0.9, 1.25, 0.9);
      }
      legs.push(leg);
    });
  }

  return {
    group, body, legs, hitFlashMeshes, wings, hoverHeight, hoverGroup,
    contactShadow: contactShadow(group, 0.56, 0.68),
    ...hpBar(group, 1.92, tint),
    slowIndicator: slowRing(group, 0.62)
  };
}

export function butterfly(team, tint) {
  const hoverHeight = 1.25;
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [], wings = [];
  group.name = "butterfly-" + team;
  const hoverGroup = new THREE.Group();
  hoverGroup.name = "butterfly-hover";
  hoverGroup.position.y = hoverHeight;
  group.add(hoverGroup);

  const teamBright = brightenHex(tint, 0.16);
  const bodyMat = flatMat("bfly-body", 0x342c33, { roughness: 0.78 });
  const bellyMat = flatMat("bfly-belly", 0x62555f, { roughness: 0.84 });
  const rimMat = flatMat("bfly-rim", 0x261f28, { roughness: 0.76, side: THREE.DoubleSide });
  const wingTeamMat = flatMat("bfly-wing-" + tint, teamBright, { roughness: 0.56, side: THREE.DoubleSide });
  const spotColor = team === "blue" ? 0xe0f2fe : 0xfef08a;
  const spotMat = flatMat("bfly-spot-" + team, spotColor, { roughness: 0.45, emissive: spotColor, emissiveIntensity: 0.22, side: THREE.DoubleSide });
  const pearlMat = flatMat("bfly-pearl", 0xffffff, { roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0.12, side: THREE.DoubleSide });

  const body = mesh(hoverGroup, geometry("bfly-abd", () => new THREE.CylinderGeometry(0.055, 0.075, 0.84, 6)), bodyMat, "bfly-abdomen", [0, 0, -0.22], hitFlashMeshes);
  body.rotation.x = Math.PI / 2;
  const thorax = mesh(hoverGroup, geometry("bfly-thx", () => new THREE.IcosahedronGeometry(0.115, 1)), bodyMat, "bfly-thorax", [0, 0.03, 0.18], hitFlashMeshes);
  thorax.scale.set(0.92, 1.0, 1.38);
  addVentralBelly(hoverGroup, [
    [0, -0.07, 0.16, 0.085, 0.055, 0.16]
  ], bellyMat, hitFlashMeshes);
  mesh(hoverGroup, geometry("bfly-head", () => new THREE.IcosahedronGeometry(0.098, 1)), bodyMat, "bfly-head", [0, 0.06, 0.37], hitFlashMeshes);

  for (const side of [-1, 1]) {
    createLimbBox(hoverGroup, [side * 0.03, 0.12, 0.43], [side * 0.23, 0.4, 0.74], 0.014, bodyMat, hitFlashMeshes, 4);
    mesh(hoverGroup, geometry("bfly-knob", () => new THREE.IcosahedronGeometry(0.038, 0)), spotMat, "antenna-knob", [side * 0.23, 0.4, 0.74], hitFlashMeshes);
  }
  addGooglyEyes(hoverGroup, [
    [-0.078, 0.09, 0.44, 0.06, 0.14, 0.08],
    [0.078, 0.09, 0.44, 0.06, -0.14, -0.06]
  ]);

  const outerShape = new THREE.Shape();
  outerShape.moveTo(0, 0.14);
  outerShape.lineTo(0.45, 0.58);
  outerShape.lineTo(1.1, 0.48);
  outerShape.lineTo(1.16, 0.08);
  outerShape.lineTo(0.82, -0.14);
  outerShape.lineTo(0.96, -0.52);
  outerShape.lineTo(0.56, -0.82);
  outerShape.lineTo(0.14, -0.6);
  outerShape.lineTo(0, -0.22);
  outerShape.closePath();

  const innerShape = new THREE.Shape();
  innerShape.moveTo(0.04, 0.1);
  innerShape.lineTo(0.42, 0.48);
  innerShape.lineTo(0.96, 0.39);
  innerShape.lineTo(1.01, 0.09);
  innerShape.lineTo(0.74, -0.1);
  innerShape.lineTo(0.83, -0.45);
  innerShape.lineTo(0.49, -0.69);
  innerShape.lineTo(0.16, -0.5);
  innerShape.lineTo(0.04, -0.18);
  innerShape.closePath();

  const outerGeo = geometry("bfly-wing-outer", () => new THREE.ShapeGeometry(outerShape));
  const innerGeo = geometry("bfly-wing-inner", () => new THREE.ShapeGeometry(innerShape));
  const spotGeo = geometry("bfly-wing-spot", () => new THREE.CircleGeometry(0.125, 6));
  const pearlGeo = geometry("bfly-wing-pearl", () => new THREE.CircleGeometry(0.042, 5));

  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = "bfly-wing-pivot-" + side;
    pivot.position.set(side * 0.06, 0.08, 0.12);
    pivot.userData.side = side;
    pivot.userData.baseZ = side * 0.28;
    const holder = new THREE.Group();
    holder.scale.x = side;
    holder.rotation.x = Math.PI / 2;

    const rim = new THREE.Mesh(outerGeo, rimMat);
    rim.castShadow = true;
    const fill = new THREE.Mesh(innerGeo, wingTeamMat);
    fill.position.z = 0.008;
    const fillBack = new THREE.Mesh(innerGeo, wingTeamMat);
    fillBack.position.z = -0.008;

    const s1 = new THREE.Mesh(spotGeo, spotMat);
    s1.position.set(0.64, 0.23, 0.014);
    const s2 = new THREE.Mesh(spotGeo, spotMat);
    s2.position.set(0.46, -0.35, 0.014);
    s2.scale.setScalar(0.82);

    const s1b = new THREE.Mesh(spotGeo, spotMat);
    s1b.position.set(0.64, 0.23, -0.014);
    const s2b = new THREE.Mesh(spotGeo, spotMat);
    s2b.position.set(0.46, -0.35, -0.014);
    s2b.scale.setScalar(0.82);

    holder.add(rim, fill, fillBack, s1, s2, s1b, s2b);
    // Delicate white pearl dots along outer wing margin
    [[1.02, 0.36], [1.06, 0.16], [0.86, -0.42], [0.58, -0.68]].forEach(([px, py]) => {
      const pFront = new THREE.Mesh(pearlGeo, pearlMat);
      pFront.position.set(px, py, 0.014);
      const pBack = new THREE.Mesh(pearlGeo, pearlMat);
      pBack.position.set(px, py, -0.014);
      holder.add(pFront, pBack);
    });

    pivot.add(holder);
    hoverGroup.add(pivot);
    wings.push(pivot);
  }

  for (const side of [-1, 1]) {
    [0.18, 0.02].forEach((z, idx) => {
      legs.push(buildArticulatedLeg(hoverGroup, {
        name: "bfly-leg-" + side + "-" + idx,
        side,
        legRole: idx === 0 ? "front" : "mid",
        hipPos: [side * 0.06, -0.07, z],
        kneeOffset: [side * 0.09, -0.14, -0.04],
        footOffset: [side * 0.06, -0.3, -0.1],
        radius: 0.016,
        femurMat: bodyMat,
        tibiaMat: bellyMat,
        jointMat: spotMat,
        footMat: bodyMat,
        gaitPhase: idx * 1.4 + (side < 0 ? 0 : Math.PI),
        swingAmp: 0.09,
        liftAmp: 0.05,
        kneeFlexAmp: 0.1,
        stanceExtendAmp: 0.02
      }, hitFlashMeshes));
    });
  }

  return {
    group, body, legs, hitFlashMeshes, wings, hoverHeight, hoverGroup,
    contactShadow: contactShadow(group, 0.72, 0.68),
    ...hpBar(group, 2.2, tint),
    slowIndicator: slowRing(group, 0.8)
  };
}
