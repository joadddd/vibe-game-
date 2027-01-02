import * as THREE from "three";
import {
  geometry,
  flatMat,
  toyMat,
  getMutedCamoTexture,
  createRoundedBoxGeometry,
  createBlousedLimbLathe,
  mergeNormalizedGeos,
  mesh,
  contactShadow,
  hpBar,
  slowRing
} from "./shared.js";
import { buildRealisticWeapon } from "./weapons.js";

// =============================================================================
// REFINED SMOOTH-BEVELED ATHLETIC TACTICAL SOLDIER BUILDER (ALL 4 ROLES)
// Combines:
//   1. Exact original athletic human proportions (hipY=0.71, thigh=0.32, shin=0.31,
//      original head & torso scale — NO oversized head or squat legs!)
//   2. Smooth welded rounded geometry (beveled boxes, capsules, concentric lathes)
//      + satin painted toyMat with thin silhouette contour rim
//   3. +38% wider military BDU cargo trousers: bloused thighs w/ cargo thigh pockets,
//      tapered bloused cuffs tucked cleanly into tall combat boots, rounded knee pads,
//      and concentric knee/elbow spheres (ZERO gaps or protruding corners at any bend!)
//   4. Shared muted woodland camo for both teams; team color ONLY on helmet, shoulder
//      pads & armbands, while preserving clear role silhouettes across all 4 roles
//   5. Rounded assault/role backpacks fitted flush against the athletic torso back
//   6. Exact original weapons (-15% uniform scale) rigged for clean right-shoulder-pocket
//      cheek-weld with ZERO stock penetration into torso, arms, or backpack!
// =============================================================================
function createSoldierModel(role, team, tint) {
  const group = new THREE.Group();
  group.name = "soldier-" + role;
  const hitFlashMeshes = [];

  const isHeavy = role === "support";
  const isScout = role === "scout";
  const isMedic = role === "medic";

  // Shared muted woodland camo & satin painted materials (100% shared across instances!)
  const camoTex = getMutedCamoTexture();
  const camoMat = toyMat("sol-camo-shared", 0xffffff, { map: camoTex, roughness: 0.52, metalness: 0.03, rimStrength: 0.5 });
  const vestMat = toyMat("sol-vest-muted", 0x434d45, { roughness: 0.5, metalness: 0.05, rimStrength: 0.46 });
  const packMat = toyMat("sol-pack-muted", 0x58634d, { roughness: 0.5, metalness: 0.04, rimStrength: 0.46 });
  const darkGearMat = toyMat("sol-gear-dark", 0x2d343c, { roughness: 0.48, metalness: 0.12, rimStrength: 0.42 });
  const bootMat = toyMat("sol-boot-dark", 0x272d35, { roughness: 0.52, metalness: 0.08, rimStrength: 0.44 });
  const skinMat = toyMat("sol-skin", 0xf0be96, { roughness: 0.46, metalness: 0.02, rimStrength: 0.28 });
  const hairMat = toyMat("sol-hair-dark", 0x4a3423, { roughness: 0.58, metalness: 0.02, rimStrength: 0.26 });
  const pupilMat = toyMat("sol-eye-pupil", 0x1c2229, { roughness: 0.24, metalness: 0.04, rimStrength: 0.08 });
  const eyeWhiteMat = toyMat("sol-eye-white", 0xffffff, { roughness: 0.22, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.16, rimStrength: 0.08 });
  const goggleGlassMat = toyMat("sol-goggle-glass", 0x214975, { roughness: 0.14, metalness: 0.42, emissive: 0x143d66, emissiveIntensity: 0.32, rimStrength: 0.22 });
  const lensCyanMat = toyMat("sol-nvg-cyan", 0x38bdf8, { roughness: 0.12, metalness: 0.2, emissive: 0x0ea5e9, emissiveIntensity: 0.72, rimStrength: 0.16 });
  const brassMat = toyMat("sol-brass", 0xeab308, { roughness: 0.28, metalness: 0.68, rimStrength: 0.3 });
  const medWhiteMat = toyMat("sol-med-white", 0xf5f8fa, { roughness: 0.42, metalness: 0.03, rimStrength: 0.36 });
  const medCrossMat = toyMat("sol-med-cross", 0x10b981, { roughness: 0.22, metalness: 0.05, emissive: 0x059669, emissiveIntensity: 0.52, rimStrength: 0.2 });
  // Realistic TCCC trauma & medical field-dressing materials (shared across all soldiers!)
  const stumpMat = toyMat("sol-trauma-stump", 0x991b1b, { roughness: 0.58, metalness: 0.02, rimStrength: 0.24 });
  const gauzeMat = toyMat("sol-tccc-gauze", 0xf8fafc, { roughness: 0.72, metalness: 0.01, rimStrength: 0.32 });
  const tqBlackMat = toyMat("sol-tccc-tq", 0x18181b, { roughness: 0.5, metalness: 0.08, rimStrength: 0.28 });
  const tqRedMat = toyMat("sol-tccc-tq-red", 0xef4444, { roughness: 0.4, metalness: 0.05, rimStrength: 0.25 });
  const splintTanMat = toyMat("sol-tccc-splint", 0xd6b47c, { roughness: 0.56, metalness: 0.04, rimStrength: 0.34 });

  // Team color ONLY on helmet, shoulder pads, and upper-arm armbands!
  const teamHex = team === "blue" ? 0x2563eb : 0xdc2626;
  const teamMat = toyMat(`sol-team-${team}`, teamHex, { roughness: 0.4, metalness: 0.05, rimStrength: 0.44 });

  // Exact original athletic human proportions!
  const hipY = 0.71;
  const thighLen = 0.32;
  const shinLen = 0.31;
  const upperArmLen = isHeavy ? 0.238 : 0.23;
  const foreArmLen = isHeavy ? 0.222 : 0.215;
  const palmOffset = 0.022;

  const chestW = isHeavy ? 0.44 : isScout ? 0.335 : 0.375;
  const chestD = isHeavy ? 0.228 : 0.2;
  const plateW = isHeavy ? 0.295 : 0.248;
  const plateZ = isHeavy ? 0.122 : 0.106;
  const legScale = isHeavy ? 1.12 : isScout ? 0.94 : 1.0;
  const armR = isHeavy ? 1.14 : isScout ? 0.96 : 1.02;

  // ===========================================================================
  // 1. ROUNDED PELVIS + DUTY BELT + DUMP POUCH + HOLSTER (2 merged meshes!)
  // ===========================================================================
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = "pelvis-pivot";
  pelvisPivot.position.set(0, hipY, 0);
  pelvisPivot.userData.baseY = hipY;
  group.add(pelvisPivot);

  const pelvKey = isHeavy ? "h" : isScout ? "sc" : "std";
  const pelvW = isHeavy ? 0.345 : isScout ? 0.285 : 0.315;
  const pelvD = isHeavy ? 0.236 : 0.212;
  const pelvisCamoGeo = geometry(`sol-pelv-c-${pelvKey}`, () =>
    createRoundedBoxGeometry(pelvW, 0.138, pelvD, 0.044, 1)
  );
  mesh(pelvisPivot, pelvisCamoGeo, camoMat, "pelvis", [0, 0.014, 0], hitFlashMeshes);

  const pelvisGearGeo = geometry(`sol-pelv-g-${pelvKey}`, () => {
    const belt = createRoundedBoxGeometry(pelvW + 0.024, 0.052, pelvD + 0.022, 0.016, 1);
    const buckle = createRoundedBoxGeometry(0.068, 0.044, 0.026, 0.009, 1);
    const dump = createRoundedBoxGeometry(0.1, 0.098, 0.064, 0.018, 1);
    const holster = createRoundedBoxGeometry(0.052, 0.112, 0.082, 0.016, 1);
    const merged = mergeNormalizedGeos([
      { geo: belt, pos: [0, 0.058, 0] },
      { geo: buckle, pos: [0, 0.058, pelvD * 0.5 + 0.014] },
      { geo: dump, pos: [0.072, 0.008, -(pelvD * 0.5 + 0.024)] },
      { geo: holster, pos: [-(pelvW * 0.5 + 0.022), -0.022, 0.01] }
    ]);
    belt.dispose(); buckle.dispose(); dump.dispose(); holster.dispose();
    return merged;
  });
  mesh(pelvisPivot, pelvisGearGeo, darkGearMat, "pelvis-gear", [0, 0, 0], hitFlashMeshes);

  // ===========================================================================
  // 2. +38% WIDER MILITARY BDU CARGO PANTS + SEAMLESS CONCENTRIC KNEE + TALL BOOTS
  // ===========================================================================
  const legs = [];
  // Concentric knee radius R_knee = 0.082 shared by BOTH thigh bottom cap AND shin top cap!
  // -> Guaranteed 0-gap, 0-protrusion smooth sphere joint at ANY bend angle (0..150 deg)!
  const buildThighGeo = (side) => {
    const baseThigh = createBlousedLimbLathe([
      // Concentric knee hemisphere centered at y = -0.32 (R = 0.082)
      [0.001, -0.402],
      [0.041, -0.391],
      [0.071, -0.361],
      [0.082, -0.320],
      // Bloused military cargo thigh (+38% wider than old 0.076 -> 0.106!)
      [0.095, -0.255],
      [0.106, -0.175],
      [0.108, -0.090],
      // Hip socket concentric sphere centered at y = 0 (R = 0.098)
      [0.098, 0.000],
      [0.084, 0.048],
      [0.049, 0.084],
      [0.001, 0.096]
    ], 12);
    // Beveled military cargo pocket + top flap on outer side of thigh!
    const pocket = createRoundedBoxGeometry(0.044, 0.126, 0.106, 0.015, 1);
    const flap = createRoundedBoxGeometry(0.048, 0.032, 0.11, 0.01, 1);
    const merged = mergeNormalizedGeos([
      { geo: baseThigh, pos: [0, 0, 0] },
      { geo: pocket, pos: [side * 0.098, -0.162, 0.006] },
      { geo: flap, pos: [side * 0.1, -0.106, 0.006] }
    ]);
    baseThigh.dispose(); pocket.dispose(); flap.dispose();
    return merged;
  };
  const thighGeoL = geometry("sol-bdu-thigh-L", () => buildThighGeo(1));
  const thighGeoR = geometry("sol-bdu-thigh-R", () => buildThighGeo(-1));

  const shinGeo = geometry("sol-bdu-shin", () =>
    createBlousedLimbLathe([
      // Tucked trouser hem nested cleanly INSIDE tall combat boot top collar (y = -0.238)!
      [0.001, -0.272],
      [0.054, -0.268],
      [0.066, -0.238],
      // Bloused trouser fold hovering softly over boot collar
      [0.082, -0.214],
      // Gentle taper down lower leg from full calf
      [0.079, -0.165],
      [0.086, -0.085],
      // Concentric knee hemisphere centered at y = 0 (R = 0.082 — matches thigh exactly!)
      [0.082, 0.000],
      [0.071, 0.041],
      [0.041, 0.071],
      [0.001, 0.082]
    ], 12)
  );

  const kneePadGeo = geometry("sol-bdu-kpad", () => createRoundedBoxGeometry(0.102, 0.106, 0.048, 0.022, 1));

  // Tall Lace-Up Combat Boot (shaft rises to y = +0.086 above ankle, wrapping tucked trouser cuff!)
  const bootGeo = geometry("sol-tall-boot", () => {
    const shaft = new THREE.CylinderGeometry(0.07, 0.068, 0.122, 12);
    const collar = new THREE.TorusGeometry(0.069, 0.011, 6, 14);
    const upper = createRoundedBoxGeometry(0.114, 0.06, 0.215, 0.022, 1);
    const sole = createRoundedBoxGeometry(0.122, 0.028, 0.226, 0.01, 1);
    const merged = mergeNormalizedGeos([
      { geo: shaft, pos: [0, 0.026, 0] },
      { geo: collar, pos: [0, 0.085, 0], rot: [Math.PI / 2, 0, 0] },
      { geo: upper, pos: [0, -0.036, 0.038] },
      { geo: sole, pos: [0, -0.064, 0.038] }
    ]);
    shaft.dispose(); collar.dispose(); upper.dispose(); sole.dispose();
    return merged;
  });

  for (const side of [1, -1]) {
    const legPivot = new THREE.Group();
    legPivot.name = side > 0 ? "leg-left" : "leg-right";
    legPivot.position.set(side * (isHeavy ? 0.114 : isScout ? 0.092 : 0.102), -0.01, 0);
    pelvisPivot.add(legPivot);

    const thigh = mesh(legPivot, side > 0 ? thighGeoL : thighGeoR, camoMat, "thigh", [0, 0, 0], hitFlashMeshes);
    thigh.scale.set(legScale, 1, legScale);

    const kneePivot = new THREE.Group();
    kneePivot.name = "knee-pivot";
    kneePivot.position.set(0, -thighLen, 0);
    legPivot.add(kneePivot);

    const shin = mesh(kneePivot, shinGeo, camoMat, "shin", [0, 0, 0], hitFlashMeshes);
    shin.scale.set(legScale, 1, legScale);

    const kpad = mesh(kneePivot, kneePadGeo, darkGearMat, "knee-pad", [0, 0.004, 0.072 * legScale], hitFlashMeshes);
    kpad.scale.set(legScale, 1, 1);

    const anklePivot = new THREE.Group();
    anklePivot.name = "ankle-pivot";
    anklePivot.position.set(0, -shinLen, 0);
    kneePivot.add(anklePivot);

    const boot = mesh(anklePivot, bootGeo, bootMat, "boot", [0, 0, 0], hitFlashMeshes);
    boot.scale.set(Math.min(1.08, legScale), 1, 1);

    legPivot.userData = {
      side,
      isHumanLeg: true,
      gaitPhase: side > 0 ? 0 : Math.PI,
      reach: 0.52,
      swingAmp: 0.62,
      kneePivot,
      anklePivot
    };
    legs.push(legPivot);
  }

  // ===========================================================================
  // 3. ORIGINAL-PROPORTION SMOOTH ROUNDED TORSO + PLATE CARRIER + TEAM SHOULDER PADS
  // ===========================================================================
  const spinePivot = new THREE.Group();
  spinePivot.name = "spine-pivot";
  spinePivot.position.set(0, 0.075, 0);
  pelvisPivot.add(spinePivot);

  const torsoCamoGeo = geometry(`sol-torso-c-${role}`, () => {
    const abdomen = new THREE.CylinderGeometry(isHeavy ? 0.162 : isScout ? 0.132 : 0.142, isHeavy ? 0.145 : 0.124, 0.15, 12);
    const chest = createRoundedBoxGeometry(chestW, 0.268, chestD, 0.048, 1);
    const collar = new THREE.CylinderGeometry(0.092, 0.116, 0.074, 12);
    const merged = mergeNormalizedGeos([
      { geo: abdomen, pos: [0, 0.074, 0] },
      { geo: chest, pos: [0, 0.244, 0] },
      { geo: collar, pos: [0, 0.386, 0.006] }
    ]);
    abdomen.dispose(); chest.dispose(); collar.dispose();
    return merged;
  });
  const body = mesh(spinePivot, torsoCamoGeo, camoMat, "chest", [0, 0, 0], hitFlashMeshes);

  // Smooth Rounded Muted Plate Carrier + Cummerbund + Straps + 3 Front Mag Pouches!
  const vestMergedGeo = geometry(`sol-vest-m-${role}`, () => {
    const fPlate = createRoundedBoxGeometry(plateW, 0.232, 0.052, 0.018, 1);
    const bPlate = createRoundedBoxGeometry(plateW, 0.246, 0.048, 0.018, 1);
    const cumm = createRoundedBoxGeometry(chestW + 0.028, 0.118, chestD + 0.014, 0.026, 1);
    const strap = createRoundedBoxGeometry(0.068, 0.042, chestD + 0.018, 0.014, 1);
    const pouch = createRoundedBoxGeometry(0.058, 0.104, 0.048, 0.014, 1);
    const radio = createRoundedBoxGeometry(0.044, 0.064, 0.034, 0.01, 1);
    const entries = [
      { geo: fPlate, pos: [0, 0.218, plateZ] },
      { geo: bPlate, pos: [0, 0.226, -plateZ] },
      { geo: cumm, pos: [0, 0.146, 0] },
      { geo: strap, pos: [-(plateW * 0.44), 0.372, 0] },
      { geo: strap, pos: [+(plateW * 0.44), 0.372, 0] },
      { geo: pouch, pos: [-0.072, 0.152, plateZ + 0.032] },
      { geo: pouch, pos: [0, 0.152, plateZ + 0.034] },
      { geo: pouch, pos: [0.072, 0.152, plateZ + 0.032] },
      { geo: radio, pos: [0.088, 0.296, plateZ + 0.028] }
    ];
    let throat = null;
    if (isHeavy) {
      throat = createRoundedBoxGeometry(0.21, 0.064, 0.046, 0.016, 1);
      entries.push({ geo: throat, pos: [0, 0.372, plateZ + 0.008] });
    }
    const merged = mergeNormalizedGeos(entries);
    fPlate.dispose(); bPlate.dispose(); cumm.dispose(); strap.dispose(); pouch.dispose(); radio.dispose();
    if (throat) throat.dispose();
    return merged;
  });
  mesh(spinePivot, vestMergedGeo, vestMat, "plate-carrier", [0, 0, 0], hitFlashMeshes);

  // Subtle Role Chest Emblems (Medic emerald cross, Support brass band)
  if (isMedic) {
    const chestCrossGeo = geometry("sol-ch-cross", () => {
      const v = createRoundedBoxGeometry(0.034, 0.104, 0.02, 0.006, 1);
      const h = createRoundedBoxGeometry(0.104, 0.034, 0.02, 0.006, 1);
      const m = mergeNormalizedGeos([
        { geo: v, pos: [0, 0.278, plateZ + 0.026] },
        { geo: h, pos: [0, 0.278, plateZ + 0.026] }
      ]);
      v.dispose(); h.dispose();
      return m;
    });
    mesh(spinePivot, chestCrossGeo, medCrossMat, "chest-medic-cross", [0, 0, 0], hitFlashMeshes);
  } else if (isHeavy) {
    mesh(
      spinePivot,
      geometry("sol-sup-band", () => createRoundedBoxGeometry(0.245, 0.032, 0.052, 0.01, 1)),
      brassMat,
      "brass-chest-band",
      [0, 0.272, plateZ + 0.022],
      hitFlashMeshes
    );
  }

  // TEAM COLOR SPOT #1: Smooth Rounded Contoured Shoulder Pads (both shoulders!)
  const shoulderPadsGeo = geometry(`sol-sh-pads-${role}`, () => {
    const padW = isHeavy ? 0.112 : isScout ? 0.072 : 0.088;
    const padH = isHeavy ? 0.146 : isScout ? 0.1 : 0.124;
    const padD = isHeavy ? 0.184 : 0.156;
    const pad = createRoundedBoxGeometry(padW, padH, padD, 0.03, 2);
    const ox = chestW * 0.5 + padW * 0.34;
    const merged = mergeNormalizedGeos([
      { geo: pad, pos: [-ox, 0.33, 0.004], rot: [0, 0, 0.18] },
      { geo: pad, pos: [+ox, 0.33, 0.004], rot: [0, 0, -0.18] }
    ]);
    pad.dispose();
    return merged;
  });
  mesh(spinePivot, shoulderPadsGeo, teamMat, "team-shoulder-pads", [0, 0, 0], hitFlashMeshes);

  const pouchAnchor = new THREE.Vector3(0.06, 0.155, plateZ + 0.068);
  const medChargePips = [];

  // ===========================================================================
  // 4. ROUNDED NEW-STYLE BACKPACKS FITTED FLUSH AGAINST ATHLETIC TORSO BACK!
  // ===========================================================================
  const backpackPivot = new THREE.Group();
  backpackPivot.name = "backpack-pivot";
  // Seated flush against back of rear SAPI plate (zero gap, zero torso clipping!)
  backpackPivot.position.set(0, 0.226, -(isHeavy ? 0.14 : 0.124));
  backpackPivot.userData.baseY = 0.226;
  spinePivot.add(backpackPivot);

  if (isHeavy) {
    // SUPPORT: Chunky rounded ammo backpack + brass drum face + brass belt chute + spare barrel!
    const supPackGeo = geometry("sol-pack-sup", () => {
      const main = createRoundedBoxGeometry(0.32, 0.35, 0.175, 0.04, 1);
      const top = createRoundedBoxGeometry(0.305, 0.08, 0.165, 0.028, 1);
      const m = mergeNormalizedGeos([
        { geo: main, pos: [0, 0.02, -0.078] },
        { geo: top, pos: [0, 0.175, -0.074] }
      ]);
      main.dispose(); top.dispose();
      return m;
    });
    mesh(backpackPivot, supPackGeo, packMat, "saw-pack-body", [0, 0, 0], hitFlashMeshes);

    const supTrimGeo = geometry("sol-pack-sup-trim", () => {
      const strap = createRoundedBoxGeometry(0.33, 0.036, 0.184, 0.012, 1);
      const barrel = new THREE.CylinderGeometry(0.025, 0.025, 0.44, 10);
      const m = mergeNormalizedGeos([
        { geo: strap, pos: [0, 0.095, -0.078] },
        { geo: barrel, pos: [0.15, 0.12, -0.09], rot: [0, 0, -0.08] }
      ]);
      strap.dispose(); barrel.dispose();
      return m;
    });
    mesh(backpackPivot, supTrimGeo, darkGearMat, "saw-pack-trim", [0, 0, 0], hitFlashMeshes);

    const supBrassGeo = geometry("sol-pack-sup-brass", () => {
      const drum = createRoundedBoxGeometry(0.24, 0.145, 0.05, 0.018, 1);
      const chute = createRoundedBoxGeometry(0.06, 0.22, 0.052, 0.016, 1);
      const m = mergeNormalizedGeos([
        { geo: drum, pos: [0, -0.04, -0.174] },
        { geo: chute, pos: [-0.155, 0.11, -0.025], rot: [0, 0, 0.22] }
      ]);
      drum.dispose(); chute.dispose();
      return m;
    });
    mesh(backpackPivot, supBrassGeo, brassMat, "saw-pack-brass", [0, 0, 0], hitFlashMeshes);
  } else if (isMedic) {
    // MEDIC: Rounded white trauma med-pack flush on back + huge glowing emerald crosses + 4 heal charge pips!
    const medPackGeo = geometry("sol-pack-med", () => {
      const main = createRoundedBoxGeometry(0.282, 0.34, 0.155, 0.04, 1);
      const flap = createRoundedBoxGeometry(0.266, 0.076, 0.148, 0.028, 1);
      const m = mergeNormalizedGeos([
        { geo: main, pos: [0, 0.02, -0.068] },
        { geo: flap, pos: [0, 0.168, -0.065] }
      ]);
      main.dispose(); flap.dispose();
      return m;
    });
    mesh(backpackPivot, medPackGeo, medWhiteMat, "medic-pack", [0, 0, 0], hitFlashMeshes);

    const medTrimGeo = geometry("sol-pack-med-trim", () => createRoundedBoxGeometry(0.292, 0.034, 0.164, 0.012, 1));
    mesh(backpackPivot, medTrimGeo, darkGearMat, "medic-pack-strap", [0, 0.105, -0.068], hitFlashMeshes);

    const medCrossPackGeo = geometry("sol-pack-med-cross", () => {
      const bv = createRoundedBoxGeometry(0.062, 0.2, 0.028, 0.01, 1);
      const bh = createRoundedBoxGeometry(0.2, 0.062, 0.028, 0.01, 1);
      const sv = createRoundedBoxGeometry(0.022, 0.125, 0.04, 0.008, 1);
      const sh = createRoundedBoxGeometry(0.022, 0.04, 0.125, 0.008, 1);
      const lamp = new THREE.SphereGeometry(0.042, 10, 8);
      const m = mergeNormalizedGeos([
        { geo: bv, pos: [0, 0.01, -0.15] },
        { geo: bh, pos: [0, 0.01, -0.15] },
        { geo: sv, pos: [-0.144, 0.01, -0.068] },
        { geo: sh, pos: [-0.144, 0.01, -0.068] },
        { geo: sv, pos: [0.144, 0.01, -0.068] },
        { geo: sh, pos: [0.144, 0.01, -0.068] },
        { geo: lamp, pos: [0, 0.228, -0.068] }
      ]);
      bv.dispose(); bh.dispose(); sv.dispose(); sh.dispose(); lamp.dispose();
      return m;
    });
    mesh(backpackPivot, medCrossPackGeo, medCrossMat, "medic-pack-cross", [0, 0, 0], hitFlashMeshes);

    // 4 visible Medic Heal-Charge Pips (Stage 1C)
    for (let c = 0; c < 4; c++) {
      const pipMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
      pipMat.userData.unitOwnedHighlight = true;
      const pip = new THREE.Mesh(geometry("rpack-med-pip", () => new THREE.BoxGeometry(0.048, 0.038, 0.028)), pipMat);
      pip.name = "med-charge-pip-" + c;
      pip.position.set((c - 1.5) * 0.066, 0.212, -0.15);
      backpackPivot.add(pip);
      medChargePips.push(pip);
    }
  } else if (isScout) {
    // SCOUT: Sleek compact rounded recon pack + PRC radio + tall dual antenna w/ glowing cyan beacon!
    const sctPackGeo = geometry("sol-pack-sct", () => {
      const main = createRoundedBoxGeometry(0.22, 0.275, 0.115, 0.036, 1);
      const flap = createRoundedBoxGeometry(0.205, 0.068, 0.108, 0.024, 1);
      const m = mergeNormalizedGeos([
        { geo: main, pos: [0, 0.012, -0.05] },
        { geo: flap, pos: [0, 0.132, -0.048] }
      ]);
      main.dispose(); flap.dispose();
      return m;
    });
    mesh(backpackPivot, sctPackGeo, packMat, "recon-pack", [0, 0, 0], hitFlashMeshes);

    const sctRadioGeo = geometry("sol-pack-sct-hw", () => {
      const radio = createRoundedBoxGeometry(0.082, 0.15, 0.058, 0.016, 1);
      const whip1 = new THREE.CylinderGeometry(0.01, 0.014, 0.72, 6);
      const whip2 = new THREE.CylinderGeometry(0.008, 0.011, 0.38, 6);
      const m = mergeNormalizedGeos([
        { geo: radio, pos: [0.072, 0.09, -0.07] },
        { geo: whip1, pos: [0.082, 0.44, -0.075], rot: [-0.1, 0, 0] },
        { geo: whip2, pos: [-0.075, 0.29, -0.068], rot: [0, 0, 0.14] }
      ]);
      radio.dispose(); whip1.dispose(); whip2.dispose();
      return m;
    });
    mesh(backpackPivot, sctRadioGeo, darkGearMat, "recon-radio-whips", [0, 0, 0], hitFlashMeshes);

    mesh(
      backpackPivot,
      geometry("sol-sct-beacon", () => new THREE.SphereGeometry(0.044, 10, 8)),
      lensCyanMat,
      "antenna-beacon",
      [0.082, 0.8, -0.112],
      hitFlashMeshes
    );
  } else {
    // RIFLE: Smooth rounded tactical assault pack scaled snugly to athletic torso back!
    const rifPackGeo = geometry("sol-pack-rif", () => {
      const main = createRoundedBoxGeometry(0.256, 0.305, 0.138, 0.04, 1);
      const flap = createRoundedBoxGeometry(0.24, 0.078, 0.13, 0.028, 1);
      const m = mergeNormalizedGeos([
        { geo: main, pos: [0, 0.012, -0.06] },
        { geo: flap, pos: [0, 0.142, -0.056] }
      ]);
      main.dispose(); flap.dispose();
      return m;
    });
    mesh(backpackPivot, rifPackGeo, packMat, "assault-pack", [0, 0, 0], hitFlashMeshes);

    const rifTrimGeo = geometry("sol-pack-rif-trim", () => {
      const pouch = createRoundedBoxGeometry(0.195, 0.122, 0.05, 0.018, 1);
      const strap = createRoundedBoxGeometry(0.264, 0.032, 0.145, 0.01, 1);
      const m = mergeNormalizedGeos([
        { geo: pouch, pos: [0, -0.042, -0.134] },
        { geo: strap, pos: [0, 0.088, -0.06] }
      ]);
      pouch.dispose(); strap.dispose();
      return m;
    });
    mesh(backpackPivot, rifTrimGeo, darkGearMat, "pack-trim", [0, 0, 0], hitFlashMeshes);
  }

  // ===========================================================================
  // 5. ORIGINAL-PROPORTION SMOOTH ROUNDED HEAD + CLEAR FACE + ROLE HELMET
  //    (Athletic skull r = 0.102, helmR = 0.128 / 0.138 — NO bobblehead!)
  // ===========================================================================
  const headPivot = new THREE.Group();
  headPivot.name = "head-pivot";
  headPivot.rotation.order = "YXZ";
  headPivot.position.set(0, 0.398, 0.006);
  headPivot.userData.basePos = [0, 0.398, 0.006];
  spinePivot.add(headPivot);

  const headSkinGeo = geometry("sol-head-skin", () => {
    const neck = new THREE.CylinderGeometry(0.052, 0.062, 0.078, 12);
    const skull = new THREE.SphereGeometry(0.102, 16, 12);
    const jaw = new THREE.SphereGeometry(0.08, 14, 10);
    const chin = new THREE.SphereGeometry(0.042, 10, 8);
    const nose = new THREE.SphereGeometry(0.0155, 8, 6);
    const merged = mergeNormalizedGeos([
      { geo: neck, pos: [0, 0.036, 0] },
      { geo: skull, pos: [0, 0.148, 0.002], scale: [0.94, 1.02, 0.98] },
      { geo: jaw, pos: [0, 0.1, 0.02], scale: [0.9, 0.86, 0.96] },
      { geo: chin, pos: [0, 0.07, 0.056], scale: [1.04, 0.82, 0.92] },
      { geo: nose, pos: [0, 0.116, 0.102], scale: [0.85, 1.05, 1.0] }
    ]);
    neck.dispose(); skull.dispose(); jaw.dispose(); chin.dispose(); nose.dispose();
    return merged;
  });
  mesh(headPivot, headSkinGeo, skinMat, "head-face", [0, 0, 0], hitFlashMeshes);

  // Expressive Eyes (for Rifle, Support, Medic; Scout wears sleek glowing cyan recon shades!)
  if (!isScout) {
    const eyesWhiteGeo = geometry("sol-eyes-white", () => {
      const sclera = new THREE.SphereGeometry(0.021, 10, 8);
      const glint = new THREE.SphereGeometry(0.0055, 6, 5);
      const m = mergeNormalizedGeos([
        { geo: sclera, pos: [-0.036, 0.136, 0.087], scale: [1.05, 0.92, 0.62] },
        { geo: sclera, pos: [0.036, 0.136, 0.087], scale: [1.05, 0.92, 0.62] },
        { geo: glint, pos: [-0.031, 0.141, 0.106] },
        { geo: glint, pos: [0.041, 0.141, 0.106] }
      ]);
      sclera.dispose(); glint.dispose();
      return m;
    });
    mesh(headPivot, eyesWhiteGeo, eyeWhiteMat, "eyes-sclera", [0, 0, 0], null);

    const pupilsGeo = geometry("sol-eyes-pupils", () => {
      const pupil = new THREE.SphereGeometry(0.013, 10, 8);
      const m = mergeNormalizedGeos([
        { geo: pupil, pos: [-0.036, 0.136, 0.095], scale: [1, 1, 0.68] },
        { geo: pupil, pos: [0.036, 0.136, 0.095], scale: [1, 1, 0.68] }
      ]);
      pupil.dispose();
      return m;
    });
    mesh(headPivot, pupilsGeo, pupilMat, "eyes-pupils", [0, 0, 0], null);
  }

  // Role-specific facial detail (glasses / neat mustache / veteran beard / lower-face scarf)!
  if (isScout) {
    const scoutShadesGeo = geometry("sol-sct-shades", () =>
      createRoundedBoxGeometry(0.148, 0.044, 0.046, 0.014, 1)
    );
    mesh(headPivot, scoutShadesGeo, lensCyanMat, "recon-shades", [0, 0.138, 0.086], null);
    const scoutFrameGeo = geometry("sol-sct-sframe", () =>
      createRoundedBoxGeometry(0.158, 0.052, 0.026, 0.012, 1)
    );
    mesh(headPivot, scoutFrameGeo, darkGearMat, "recon-shades-frame", [0, 0.138, 0.072], hitFlashMeshes);
  } else if (isMedic) {
    // Medic: crisp eyebrows + sleek rounded lower-face tactical mask/scarf!
    const medBrowsGeo = geometry("sol-med-brows", () => {
      const eb = new THREE.CapsuleGeometry(0.0068, 0.026, 3, 6);
      const m = mergeNormalizedGeos([
        { geo: eb, pos: [-0.036, 0.162, 0.094], rot: [0, 0, Math.PI / 2 - 0.1] },
        { geo: eb, pos: [0.036, 0.162, 0.094], rot: [0, 0, Math.PI / 2 + 0.1] }
      ]);
      eb.dispose();
      return m;
    });
    mesh(headPivot, medBrowsGeo, hairMat, "med-brows", [0, 0, 0], hitFlashMeshes);

    const medScarfGeo = geometry("sol-med-scarf", () =>
      createRoundedBoxGeometry(0.146, 0.068, 0.118, 0.026, 1)
    );
    mesh(headPivot, medScarfGeo, darkGearMat, "med-face-scarf", [0, 0.084, 0.036], hitFlashMeshes);
  } else if (isHeavy) {
    // Support: strong brows + rugged trimmed veteran beard framing lower jaw!
    const supHairGeo = geometry("sol-sup-beard", () => {
      const eb = new THREE.CapsuleGeometry(0.0075, 0.028, 3, 6);
      const beard = new THREE.SphereGeometry(0.058, 12, 8);
      const stache = new THREE.CapsuleGeometry(0.009, 0.038, 3, 6);
      const m = mergeNormalizedGeos([
        { geo: eb, pos: [-0.036, 0.162, 0.094], rot: [0, 0, Math.PI / 2 - 0.16] },
        { geo: eb, pos: [0.036, 0.162, 0.094], rot: [0, 0, Math.PI / 2 + 0.16] },
        { geo: beard, pos: [0, 0.072, 0.05], scale: [1.22, 0.78, 0.96] },
        { geo: stache, pos: [0, 0.098, 0.096], rot: [0, 0, Math.PI / 2] }
      ]);
      eb.dispose(); beard.dispose(); stache.dispose();
      return m;
    });
    mesh(headPivot, supHairGeo, hairMat, "sup-beard-brows", [0, 0, 0], hitFlashMeshes);
  } else {
    // Rifleman: eyebrows + neat curved mustache + under-chin goatee leaving strong chin clearly visible!
    const rifHairGeo = geometry("sol-rif-beard", () => {
      const eb = new THREE.CapsuleGeometry(0.0068, 0.026, 3, 6);
      const st = new THREE.CapsuleGeometry(0.0085, 0.018, 3, 6);
      const under = new THREE.SphereGeometry(0.036, 10, 8);
      const soul = new THREE.SphereGeometry(0.011, 8, 6);
      const m = mergeNormalizedGeos([
        { geo: eb, pos: [-0.036, 0.162, 0.094], rot: [0, 0, Math.PI / 2 - 0.14] },
        { geo: eb, pos: [0.036, 0.162, 0.094], rot: [0, 0, Math.PI / 2 + 0.14] },
        { geo: st, pos: [-0.014, 0.098, 0.096], rot: [0, 0.15, Math.PI / 2 + 0.2] },
        { geo: st, pos: [0.014, 0.098, 0.096], rot: [0, -0.15, Math.PI / 2 - 0.2] },
        { geo: under, pos: [0, 0.056, 0.05], scale: [1.14, 0.72, 0.9] },
        { geo: soul, pos: [0, 0.08, 0.092], scale: [1.12, 0.76, 0.7] }
      ]);
      eb.dispose(); st.dispose(); under.dispose(); soul.dispose();
      return m;
    });
    mesh(headPivot, rifHairGeo, hairMat, "rif-beard-brows", [0, 0, 0], hitFlashMeshes);
  }

  // TEAM COLOR SPOT #2: Smooth Lifted Rounded Ops-Core Helmet (old athletic helmR = 0.128 / 0.138!)
  const helmR = isHeavy ? 0.138 : 0.128;
  const helmKey = isHeavy ? "h" : "s";
  const helmetGeo = geometry(`sol-helmet-${helmKey}`, () => {
    const dome = new THREE.SphereGeometry(helmR, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const rearSkirt = createRoundedBoxGeometry(helmR * 1.56, 0.072, 0.082, 0.032, 1);
    const rim = new THREE.TorusGeometry(helmR * 0.965, 0.011, 8, 22);
    const merged = mergeNormalizedGeos([
      { geo: dome, pos: [0, 0.178, -0.006], rot: [-0.14, 0, 0], scale: [1.01, 1.0, 1.07] },
      { geo: rearSkirt, pos: [0, 0.156, -(helmR * 0.62)], rot: [-0.12, 0, 0] },
      { geo: rim, pos: [0, 0.178, -0.006], rot: [Math.PI / 2 - 0.14, 0, 0], scale: [1.01, 1.07, 1.0] }
    ]);
    dome.dispose(); rearSkirt.dispose(); rim.dispose();
    return merged;
  });
  mesh(headPivot, helmetGeo, teamMat, "helmet-shell", [0, 0, 0], hitFlashMeshes);

  // Helmet Hardware (ComTac Ear Cups + Role-Specific Smooth Hardware!)
  const helmHwGeo = geometry(`sol-helm-hw-${role}`, () => {
    const ear = createRoundedBoxGeometry(0.038, 0.072, 0.064, 0.016, 1);
    const cw = createRoundedBoxGeometry(0.082, 0.044, 0.036, 0.012, 1);
    const entries = [
      { geo: ear, pos: [-(helmR * 0.93), 0.138, -0.004] },
      { geo: ear, pos: [+(helmR * 0.93), 0.138, -0.004] },
      { geo: cw, pos: [0, 0.156, -(helmR * 1.05)] }
    ];
    const disposables = [ear, cw];
    if (isScout) {
      const nvg = new THREE.CylinderGeometry(0.026, 0.024, 0.088, 10);
      const mount = createRoundedBoxGeometry(0.052, 0.042, 0.032, 0.01, 1);
      entries.push(
        { geo: mount, pos: [0, 0.228, 0.11], rot: [-0.28, 0, 0] },
        { geo: nvg, pos: [-0.038, 0.232, 0.138], rot: [Math.PI / 2 - 0.15, 0, 0] },
        { geo: nvg, pos: [0.038, 0.232, 0.138], rot: [Math.PI / 2 - 0.15, 0, 0] }
      );
      disposables.push(nvg, mount);
    } else if (isHeavy) {
      const visor = createRoundedBoxGeometry(0.215, 0.046, 0.062, 0.016, 1);
      entries.push({ geo: visor, pos: [0, 0.216, 0.114], rot: [-0.18, 0, 0] });
      disposables.push(visor);
    } else if (role === "rifle") {
      const gFrame = createRoundedBoxGeometry(0.158, 0.054, 0.044, 0.018, 1);
      const strap = new THREE.TorusGeometry(helmR * 0.94, 0.009, 6, 16, Math.PI * 1.06);
      entries.push(
        { geo: gFrame, pos: [0, 0.222, 0.104], rot: [-0.26, 0, 0] },
        { geo: strap, pos: [0, 0.204, -0.01], rot: [-Math.PI / 2 - 0.14, -0.03 * Math.PI, 0], scale: [1.0, 1.04, 1] }
      );
      disposables.push(gFrame, strap);
    }
    const merged = mergeNormalizedGeos(entries);
    for (const d of disposables) d.dispose();
    return merged;
  });
  mesh(headPivot, helmHwGeo, darkGearMat, "helmet-hardware", [0, 0, 0], hitFlashMeshes);

  if (isScout) {
    const nvgLensGeo = geometry("sol-sct-nvgl", () => {
      const l = new THREE.CylinderGeometry(0.022, 0.022, 0.014, 10);
      const m = mergeNormalizedGeos([
        { geo: l, pos: [-0.038, 0.238, 0.182], rot: [Math.PI / 2 - 0.15, 0, 0] },
        { geo: l, pos: [0.038, 0.238, 0.182], rot: [Math.PI / 2 - 0.15, 0, 0] }
      ]);
      l.dispose();
      return m;
    });
    mesh(headPivot, nvgLensGeo, lensCyanMat, "nvg-lenses", [0, 0, 0], null);
  } else if (isHeavy) {
    mesh(
      headPivot,
      geometry("sol-sup-ridge", () => createRoundedBoxGeometry(0.048, 0.034, 0.21, 0.012, 1)),
      brassMat,
      "heavy-helm-ridge",
      [0, 0.308, -0.008],
      hitFlashMeshes
    );
  } else if (isMedic) {
    // Crisp white badge + glowing emerald cross on front of team-colored Medic helmet!
    mesh(
      headPivot,
      geometry("sol-med-hbadge", () => createRoundedBoxGeometry(0.114, 0.104, 0.024, 0.012, 1)),
      medWhiteMat,
      "helm-med-badge",
      [0, 0.222, 0.114],
      hitFlashMeshes
    ).rotation.x = -0.22;
    const hCrossGeo = geometry("sol-med-hcross", () => {
      const v = createRoundedBoxGeometry(0.03, 0.084, 0.022, 0.006, 1);
      const h = createRoundedBoxGeometry(0.084, 0.03, 0.022, 0.006, 1);
      const m = mergeNormalizedGeos([
        { geo: v, pos: [0, 0.222, 0.122], rot: [-0.22, 0, 0] },
        { geo: h, pos: [0, 0.222, 0.122], rot: [-0.22, 0, 0] }
      ]);
      v.dispose(); h.dispose();
      return m;
    });
    mesh(headPivot, hCrossGeo, medCrossMat, "helm-med-cross", [0, 0, 0], hitFlashMeshes);
  } else {
    const gLens = mesh(
      headPivot,
      geometry("sol-rif-glens", () => createRoundedBoxGeometry(0.136, 0.036, 0.02, 0.011, 1)),
      goggleGlassMat,
      "helmet-goggle-lens",
      [0, 0.222, 0.122],
      null
    );
    gLens.rotation.x = -0.26;
  }

  // ===========================================================================
  // 6. SEAMLESS CONCENTRIC-CAPSULE ARMS (EXACT OLD LENGTHS) + TEAM ARMBANDS
  // ===========================================================================
  const armKey = isHeavy ? "h" : "s";
  const upperArmGeo = geometry(`sol-uarm-${armKey}`, () => new THREE.CapsuleGeometry(0.052, upperArmLen, 4, 10));
  const armbandGeo = geometry(`sol-armband-${armKey}`, () => new THREE.CylinderGeometry(0.058, 0.058, 0.068, 12));
  const elbowPadGeo = geometry("sol-elb-pad", () => createRoundedBoxGeometry(0.066, 0.072, 0.044, 0.018, 1));
  const foreArmGeo = geometry(`sol-farm-${armKey}`, () => new THREE.CapsuleGeometry(0.044, foreArmLen, 4, 10));
  const gloveGeo = geometry(`sol-glove-${armKey}`, () => {
    const palm = new THREE.SphereGeometry(0.042, 10, 8);
    const thumb = new THREE.CapsuleGeometry(0.015, 0.028, 3, 6);
    const merged = mergeNormalizedGeos([
      { geo: palm, pos: [0, -(foreArmLen + palmOffset), 0], scale: [1.04, 1.06, 1.04] },
      { geo: thumb, pos: [0, -(foreArmLen + palmOffset) + 0.012, 0.028], rot: [0.65, 0, 0] }
    ]);
    palm.dispose(); thumb.dispose();
    return merged;
  });

  let medBeaconMesh = null;
  let handGrenadeMesh = null;

  function buildArm(isLeft) {
    const sign = isLeft ? 1 : -1;
    const shoulderPivot = new THREE.Group();
    shoulderPivot.name = isLeft ? "left-arm-pivot" : "right-arm-pivot";
    // Subtle natural forward protraction on left support shoulder for effortless handguard reach!
    shoulderPivot.position.set(sign * (chestW * 0.5 + 0.044), 0.34, isLeft ? 0.026 : 0.012);
    spinePivot.add(shoulderPivot);

    const ua = mesh(shoulderPivot, upperArmGeo, camoMat, "upper-arm", [0, -upperArmLen * 0.5, 0], hitFlashMeshes);
    ua.scale.set(armR, 1, armR);
    // TEAM COLOR SPOT #3: Rounded upper-arm armband on BOTH arms!
    const ab = mesh(shoulderPivot, armbandGeo, teamMat, "team-armband", [0, -0.095, 0], hitFlashMeshes);
    ab.scale.set(armR, 1, armR);
    // Outer elbow pad sits on shoulderPivot +Z (+_bend direction from solveArmIK!) so it ALWAYS faces OUTWARD!
    mesh(shoulderPivot, elbowPadGeo, darkGearMat, "elbow-pad", [0, -upperArmLen, 0.042 * armR], hitFlashMeshes);

    const elbowPivot = new THREE.Group();
    elbowPivot.name = isLeft ? "left-elbow-pivot" : "right-elbow-pivot";
    elbowPivot.position.set(0, -upperArmLen, 0);
    shoulderPivot.add(elbowPivot);

    const fa = mesh(elbowPivot, foreArmGeo, camoMat, "forearm", [0, -foreArmLen * 0.5, 0], hitFlashMeshes);
    fa.scale.set(armR, 1, armR);
    mesh(elbowPivot, gloveGeo, darkGearMat, "forearm-glove", [0, 0, 0], hitFlashMeshes);

    let handMagMesh = null;
    if (isLeft) {
      const magGeo = isHeavy
        ? geometry("rhand-box", () => new THREE.BoxGeometry(0.095, 0.135, 0.115))
        : isMedic
          ? geometry("rhand-smg-mag", () => new THREE.BoxGeometry(0.026, 0.125, 0.036))
          : geometry("rhand-mag", () => new THREE.BoxGeometry(0.032, 0.135, 0.058));
      const magMat = isHeavy
        ? flatMat("wep-sawbox", 0x4f6d43, { roughness: 0.58 })
        : isMedic
          ? flatMat("wep-steel", 0x4c5666, { roughness: 0.35 })
          : flatMat("wep-fde", 0xd2b484, { roughness: 0.5 });
      handMagMesh = mesh(elbowPivot, magGeo, magMat, "hand-reload-mag", [0, -(foreArmLen + palmOffset) - 0.024, 0.022], null);
      handMagMesh.visible = false;

      if (isMedic) {
        // Realistic TCCC Field Dressing Roll + CAT Tourniquet held in Medic's hands during kneeling care!
        medBeaconMesh = new THREE.Group();
        medBeaconMesh.name = "hand-tccc-bandage";
        medBeaconMesh.position.set(0, -(foreArmLen + palmOffset) - 0.01, 0.056);
        const gauzeRoll = mesh(medBeaconMesh, geometry("rtccc-gauze-roll", () => new THREE.CylinderGeometry(0.044, 0.044, 0.125, 10)), gauzeMat, "tccc-gauze-roll", [0, 0, 0], null);
        gauzeRoll.rotation.z = Math.PI / 2;
        mesh(medBeaconMesh, geometry("rtccc-tq-bar", () => createRoundedBoxGeometry(0.115, 0.026, 0.032, 0.008, 1)), tqBlackMat, "tccc-tq-band", [0, 0.044, 0.01], null);
        mesh(medBeaconMesh, geometry("rtccc-tq-tab", () => createRoundedBoxGeometry(0.032, 0.018, 0.038, 0.005, 1)), tqRedMat, "tccc-tq-tab", [0.035, 0.044, 0.014], null);
        medBeaconMesh.visible = false;
        elbowPivot.add(medBeaconMesh);
      }
      if (role === "rifle") {
        handGrenadeMesh = new THREE.Group();
        handGrenadeMesh.name = "hand-frag-grenade";
        handGrenadeMesh.position.set(0, -(foreArmLen + palmOffset), 0.024);
        mesh(
          handGrenadeMesh,
          geometry("sol-frag-body", () => new THREE.SphereGeometry(0.046, 10, 8)),
          toyMat("sol-frag-green", 0x4b633c, { roughness: 0.5, rimStrength: 0.36 }),
          "frag-body",
          [0, 0, 0],
          null
        );
        handGrenadeMesh.visible = false;
        elbowPivot.add(handGrenadeMesh);
      }
    }

    shoulderPivot.userData = {
      isLeft,
      upperLen: upperArmLen,
      foreLen: foreArmLen + palmOffset,
      elbowPivot
    };
    return { shoulderPivot, elbowPivot, handMagMesh };
  }

  const leftArm = buildArm(true);
  const rightArm = buildArm(false);

  // ===========================================================================
  // 6B. BATTLEFIELD TRAUMA & TCCC FIELD-CARE ATTACHMENTS (Hidden by default,
  //     100% shared geometry -> ZERO runtime allocation when limbs sever or get
  //     tourniqueted / splinted by the 68W Combat Medic!)
  // ===========================================================================
  // 1) Left Arm Severance Stump Cap + White Gauze / Black CAT Tourniquet Wrap
  const armStumpMesh = mesh(
    leftArm.shoulderPivot,
    geometry("sol-arm-stump", () => new THREE.SphereGeometry(0.056, 10, 8)),
    stumpMat,
    "arm-severed-stump",
    [0, -upperArmLen + 0.015, 0],
    null
  );
  armStumpMesh.scale.set(armR, 0.72, armR);
  armStumpMesh.visible = false;

  const armBandageMesh = new THREE.Group();
  armBandageMesh.name = "arm-tccc-bandage";
  armBandageMesh.position.set(0, -upperArmLen + 0.052, 0);
  const armGauze = mesh(armBandageMesh, geometry("sol-arm-gauze", () => new THREE.CylinderGeometry(0.064, 0.06, 0.092, 12)), gauzeMat, "arm-gauze", [0, -0.012, 0], null);
  armGauze.scale.set(armR, 1, armR);
  const armTq = mesh(armBandageMesh, geometry("sol-arm-tq", () => new THREE.CylinderGeometry(0.069, 0.069, 0.026, 12)), tqBlackMat, "arm-tq-band", [0, 0.044, 0], null);
  armTq.scale.set(armR, 1, armR);
  mesh(armBandageMesh, geometry("sol-arm-tq-clip", () => new THREE.BoxGeometry(0.022, 0.042, 0.024)), tqRedMat, "arm-tq-rod", [0.068 * armR, 0.044, 0.016], null);
  armBandageMesh.visible = false;
  leftArm.shoulderPivot.add(armBandageMesh);

  // 2) Left Forearm SAM Splint + Bandage Straps (shown after Medic splints a fractured arm!)
  const armSplintMesh = new THREE.Group();
  armSplintMesh.name = "arm-tccc-splint";
  armSplintMesh.position.set(0, -foreArmLen * 0.48, 0);
  mesh(armSplintMesh, geometry("sol-arm-splint-bar", () => createRoundedBoxGeometry(0.036, foreArmLen * 0.78, 0.088, 0.01, 1)), splintTanMat, "arm-splint", [0.038 * armR, 0, 0], null);
  for (const sy of [-0.045, 0.045]) {
    const strap = mesh(armSplintMesh, geometry("sol-arm-splint-str", () => new THREE.CylinderGeometry(0.056, 0.056, 0.022, 10)), gauzeMat, "arm-splint-wrap", [0, sy, 0], null);
    strap.scale.set(armR, 1, armR);
  }
  armSplintMesh.visible = false;
  leftArm.elbowPivot.add(armSplintMesh);

  // 3) Right Leg Severance Stump Cap + Thigh CAT Tourniquet & Gauze Wrap
  const rightLegPivot = legs[1];
  const rightKneePivot = rightLegPivot?.userData?.kneePivot || null;
  const legStumpMesh = mesh(
    rightLegPivot,
    geometry("sol-leg-stump", () => new THREE.SphereGeometry(0.088, 12, 8)),
    stumpMat,
    "leg-severed-stump",
    [0, -thighLen + 0.015, 0],
    null
  );
  legStumpMesh.scale.set(legScale, 0.65, legScale);
  legStumpMesh.visible = false;

  const legBandageMesh = new THREE.Group();
  legBandageMesh.name = "leg-tccc-bandage";
  legBandageMesh.position.set(0, -thighLen + 0.072, 0);
  const legGauze = mesh(legBandageMesh, geometry("sol-leg-gauze", () => new THREE.CylinderGeometry(0.104, 0.094, 0.115, 12)), gauzeMat, "leg-gauze", [0, -0.02, 0], null);
  legGauze.scale.set(legScale, 1, legScale);
  const legTq = mesh(legBandageMesh, geometry("sol-leg-tq", () => new THREE.CylinderGeometry(0.114, 0.114, 0.032, 12)), tqBlackMat, "leg-tq-band", [0, 0.062, 0], null);
  legTq.scale.set(legScale, 1, legScale);
  mesh(legBandageMesh, geometry("sol-leg-tq-clip", () => new THREE.BoxGeometry(0.026, 0.052, 0.03)), tqRedMat, "leg-tq-rod", [-0.112 * legScale, 0.062, 0.022], null);
  legBandageMesh.visible = false;
  rightLegPivot.add(legBandageMesh);

  // 4) Right Shin SAM Splint + Bandage Straps (shown after Medic splints a fractured leg!)
  const legSplintMesh = new THREE.Group();
  legSplintMesh.name = "leg-tccc-splint";
  legSplintMesh.position.set(0, -shinLen * 0.48, 0);
  mesh(legSplintMesh, geometry("sol-leg-splint-bar", () => createRoundedBoxGeometry(0.044, shinLen * 0.72, 0.132, 0.012, 1)), splintTanMat, "leg-splint", [-0.078 * legScale, 0, 0], null);
  for (const sy of [-0.06, 0.052]) {
    const strap = mesh(legSplintMesh, geometry("sol-leg-splint-str", () => new THREE.CylinderGeometry(0.096, 0.096, 0.026, 12)), gauzeMat, "leg-splint-wrap", [0, sy, 0], null);
    strap.scale.set(legScale, 1, legScale);
  }
  legSplintMesh.visible = false;
  if (rightKneePivot) rightKneePivot.add(legSplintMesh);

  // ===========================================================================
  // 7. EXACT ORIGINAL 3D WEAPON (-15% UNIFORM SCALE) ANCHORED TO SPINE
  // ===========================================================================
  const weaponPivot = new THREE.Group();
  weaponPivot.name = "weapon-pivot";
  weaponPivot.rotation.order = "YXZ";
  weaponPivot.position.set(0.035, 0.25, 0.295);
  spinePivot.add(weaponPivot);

  const builtWeapon = buildRealisticWeapon(role, teamMat, hitFlashMeshes);
  weaponPivot.add(builtWeapon.weaponGroup);

  // ===========================================================================
  // 8. TACTICAL OVERLAYS (Cover Shield Arc + Floating Tactical Signal Chevron)
  // ===========================================================================
  const coverArcMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3
  });
  coverArcMat.userData.unitOwnedHighlight = true;
  const coverArc = new THREE.Mesh(
    geometry("sol-cover-arc", () => new THREE.RingGeometry(0.58, 0.76, 18, 1, -Math.PI * 0.38, Math.PI * 0.76)),
    coverArcMat
  );
  coverArc.name = "cover-arc";
  coverArc.rotation.x = -Math.PI / 2;
  coverArc.rotation.z = -Math.PI / 2;
  coverArc.position.y = 0.036;
  coverArc.visible = false;
  coverArc.renderOrder = 3;
  group.add(coverArc);

  const alertMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.96 });
  alertMat.userData.unitOwnedHighlight = true;
  const alertChevron = new THREE.Group();
  alertChevron.name = "alert-chevron";
  const bar = new THREE.Mesh(geometry("alert-bar", () => new THREE.BoxGeometry(0.088, 0.26, 0.088)), alertMat);
  bar.position.y = 0.16;
  const dot = new THREE.Mesh(geometry("alert-dot", () => new THREE.BoxGeometry(0.088, 0.088, 0.088)), alertMat);
  alertChevron.add(bar, dot);
  alertChevron.position.set(0, 1.66, 0);
  alertChevron.visible = false;
  alertChevron.userData.mat = alertMat;
  group.add(alertChevron);

  const shadow = contactShadow(group, isHeavy ? 0.62 : 0.52, isHeavy ? 0.62 : 0.52);
  const { hpBarGroup, hpBarFill } = hpBar(group, 1.72, tint);
  const slowIndicator = slowRing(group, isHeavy ? 0.74 : 0.64);

  return {
    group,
    body,
    legs,
    pelvisPivot,
    torsoPivot: spinePivot,
    spinePivot,
    headPivot,
    backpackPivot,
    leftArmPivot: leftArm.shoulderPivot,
    leftElbowPivot: leftArm.elbowPivot,
    rightArmPivot: rightArm.shoulderPivot,
    rightElbowPivot: rightArm.elbowPivot,
    rightLegPivot,
    rightKneePivot,
    armStumpMesh,
    armBandageMesh,
    armSplintMesh,
    legStumpMesh,
    legBandageMesh,
    legSplintMesh,
    handMagMesh: leftArm.handMagMesh,
    medBeaconMesh,
    handGrenadeMesh,
    medChargePips,
    pouchAnchor,
    weaponPivot,
    weaponGroup: builtWeapon.weaponGroup,
    muzzleMarker: builtWeapon.muzzleMarker,
    ejectionPort: builtWeapon.ejectionPort,
    magPivot: builtWeapon.magPivot,
    boltMesh: builtWeapon.boltMesh,
    feedCoverPivot: builtWeapon.feedCoverPivot,
    ammoBeltMesh: builtWeapon.ammoBeltMesh,
    barrelSwingPivot: builtWeapon.barrelSwingPivot,
    canisterMesh: builtWeapon.canisterMesh,
    bipodPivot: builtWeapon.bipodPivot,
    aimLaserMesh: builtWeapon.aimLaserMesh,
    weaponAnchors: builtWeapon.anchors,
    coverArc,
    alertChevron,
    hitFlashMeshes,
    hpBarGroup,
    hpBarFill,
    contactShadow: shadow,
    slowIndicator,
    isHumanModel: true,
    usesSlimRing: true,
    soldierRole: role
  };
}

export function soldierScout(team, tint) {
  return createSoldierModel("scout", team, tint);
}
export function soldierRifle(team, tint) {
  return createSoldierModel("rifle", team, tint);
}
export function soldierSupport(team, tint) {
  return createSoldierModel("support", team, tint);
}
export function soldierMedic(team, tint) {
  return createSoldierModel("medic", team, tint);
}
