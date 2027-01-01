import * as THREE from "three";
import {
  geometry,
  flatMat,
  brightenHex,
  mesh,
  contactShadow,
  hpBar,
  slowRing
} from "./shared.js";
import { buildRealisticWeapon } from "./weapons.js";

// Upgraded High-Craft Low-Poly Realistic Tactical Soldier (7.5-Heads-Tall Human Anatomy ~1.42m!)
// Styled after modern tactical character art:
//   - Inverted-triangle athletic torso tapering cleanly into duty belt & hips
//   - Layered JPC Plate Carrier with MOLLE webbing, 3 peeking magazine tops, chest radio PTT & chem-light
//   - Contoured Ops-Core FAST helmet with ARC rails, rear battery counterweight, IR strobe, ComTac headset & boom mic
//   - Sculpted face + tactical balaclava/neck shemagh + reflective angled ballistic goggles
//   - Full 3-segment legs (Hip -> Knee + contoured knee pad -> Ankle + treaded combat boots)
//   - Full 2-joint IK arms (Shoulder -> Elbow + elbow pad -> Tactical Glove + wrist GPS!)
function createSoldierModel(role, team, tint) {
  const group = new THREE.Group();
  group.name = "soldier-" + role;
  const hitFlashMeshes = [];

  // Rich daylight military palette with clear tactical material separation!
  const uniformHex = team === "blue" ? 0x58795d : 0xa97452; // Ranger Olive vs Arid Desert Sand-Tan
  const pantsHex = team === "blue" ? 0x48624d : 0x855a3f;
  const vestHex = team === "blue" ? 0xb09872 : 0x424852; // Coyote Tan JPC vs Charcoal Wolf-Grey JPC
  const helmetHex = role === "medic" ? 0xeef3f8 : (team === "blue" ? 0x4e6c53 : 0x8d5e41);
  const accentHex = brightenHex(tint, 0.14);

  const uniformMat = flatMat(`rsol-uni-${team}`, uniformHex, { roughness: 0.78 });
  const pantsMat = flatMat(`rsol-pan-${team}`, pantsHex, { roughness: 0.8 });
  const vestMat = flatMat(`rsol-vest-${team}`, vestHex, { roughness: 0.66 });
  const vestTrimMat = flatMat(`rsol-vtrm-${team}`, team === "blue" ? 0x8d7756 : 0x2f343c, { roughness: 0.72 });
  const helmetMat = flatMat(`rsol-hlm-${role}-${team}`, helmetHex, { roughness: 0.52 });
  const accentMat = flatMat(`rsol-acc-${team}`, accentHex, { roughness: 0.48 });
  const skinMat = flatMat("rsol-skin", 0xe8ba95, { roughness: 0.68 });
  const bootMat = flatMat("rsol-boot", 0x21252c, { roughness: 0.74 });
  const soleMat = flatMat("rsol-sole", 0x15181d, { roughness: 0.88 });
  const gearDarkMat = flatMat("rsol-dark", 0x242a33, { roughness: 0.58, metalness: 0.18 });
  const pouchMat = flatMat(`rsol-pch-${team}`, team === "blue" ? 0x947e5b : 0x575d68, { roughness: 0.7 });
  const magPeekMat = flatMat("rsol-magp-top", 0x2c323b, { roughness: 0.5, metalness: 0.35 });
  const glassMat = flatMat("rsol-goggle", 0x162b42, { roughness: 0.12, metalness: 0.55, emissive: 0x0c2d4a, emissiveIntensity: 0.32 });
  const lensCyanMat = flatMat("rsol-nvg-l", 0x38bdf8, { roughness: 0.12, emissive: 0x0284c7, emissiveIntensity: 0.55 });
  const chemGlowMat = flatMat(`rsol-chem-${team}`, team === "blue" ? 0x38bdf8 : 0xf97316, { roughness: 0.2, emissive: team === "blue" ? 0x0284c7 : 0xc2410c, emissiveIntensity: 0.6 });

  const isHeavy = role === "support";
  const hipY = 0.71;
  const thighLen = 0.32;
  const shinLen = 0.31;
  const upperArmLen = 0.225;
  const foreArmLen = 0.21;

  // ===========================================================================
  // 1. PELVIS ROOT + TACTICAL DUTY BELT + DROP-LEG HOLSTER / DUMP POUCH
  // ===========================================================================
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = "pelvis-pivot";
  pelvisPivot.position.set(0, hipY, 0);
  pelvisPivot.userData.baseY = hipY;
  group.add(pelvisPivot);

  mesh(pelvisPivot, geometry("rsol-pelv", () => new THREE.BoxGeometry(0.242, 0.118, 0.168)), pantsMat, "pelvis", [0, 0.015, 0], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-belt", () => new THREE.BoxGeometry(0.26, 0.048, 0.184)), gearDarkMat, "duty-belt", [0, 0.058, 0], hitFlashMeshes);
  // Metallic Cobra belt buckle on front!
  mesh(pelvisPivot, geometry("rsol-bkl", () => new THREE.BoxGeometry(0.056, 0.042, 0.022)), vestMat, "cobra-buckle", [0, 0.058, 0.095], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-dump", () => new THREE.BoxGeometry(0.092, 0.092, 0.058)), pouchMat, "dump-pouch", [0.058, 0.008, -0.108], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-ifak-b", () => new THREE.BoxGeometry(0.072, 0.068, 0.052)), vestMat, "belt-ifak", [-0.056, 0.014, -0.106], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-holst", () => new THREE.BoxGeometry(0.044, 0.1, 0.072)), gearDarkMat, "holster", [-0.142, -0.022, 0.012], hitFlashMeshes);

  // ===========================================================================
  // 2. FULL 3-SEGMENT ANATOMICAL LEGS + CONTOURED KNEE PADS + LUGGED BOOTS
  // ===========================================================================
  const legs = [];
  const thighGeo = geometry("rsol-thigh", () => new THREE.CylinderGeometry(0.072, 0.056, thighLen, 9));
  const shinGeo = geometry("rsol-shin", () => new THREE.CylinderGeometry(0.055, 0.042, shinLen, 9));
  const kneePadGeo = geometry("rsol-kpad", () => new THREE.BoxGeometry(0.074, 0.08, 0.044));
  const kneeStrapGeo = geometry("rsol-kstr", () => new THREE.CylinderGeometry(0.058, 0.056, 0.024, 8));
  const bootUpperGeo = geometry("rsol-bup", () => new THREE.CylinderGeometry(0.049, 0.054, 0.074, 8));
  const bootFootGeo = geometry("rsol-bfoot", () => new THREE.BoxGeometry(0.09, 0.05, 0.195));
  const bootSoleGeo = geometry("rsol-bsole", () => new THREE.BoxGeometry(0.096, 0.022, 0.204));

  for (const side of [1, -1]) {
    const legPivot = new THREE.Group();
    legPivot.name = side > 0 ? "leg-left" : "leg-right";
    legPivot.position.set(side * 0.084, -0.01, 0);
    pelvisPivot.add(legPivot);

    mesh(legPivot, thighGeo, pantsMat, "thigh", [0, -thighLen * 0.5, 0], hitFlashMeshes);
    // Sculpted thigh cargo pocket + retention leg strap on right thigh
    mesh(legPivot, geometry("rsol-cargo", () => new THREE.BoxGeometry(0.032, 0.115, 0.084)), pantsMat, "cargo-pocket", [side * 0.06, -0.15, 0.008], hitFlashMeshes);
    if (side < 0) {
      mesh(legPivot, geometry("rsol-hstrap", () => new THREE.CylinderGeometry(0.067, 0.065, 0.022, 8)), gearDarkMat, "holster-strap", [0, -0.125, 0], hitFlashMeshes);
    }

    const kneePivot = new THREE.Group();
    kneePivot.name = "knee-pivot";
    kneePivot.position.set(0, -thighLen, 0);
    legPivot.add(kneePivot);

    mesh(kneePivot, kneePadGeo, gearDarkMat, "knee-pad", [0, 0.006, 0.048], hitFlashMeshes);
    mesh(kneePivot, kneeStrapGeo, vestTrimMat, "knee-strap", [0, 0.004, 0], hitFlashMeshes);
    mesh(kneePivot, shinGeo, pantsMat, "shin", [0, -shinLen * 0.5, 0], hitFlashMeshes);

    const anklePivot = new THREE.Group();
    anklePivot.name = "ankle-pivot";
    anklePivot.position.set(0, -shinLen, 0);
    kneePivot.add(anklePivot);

    mesh(anklePivot, bootUpperGeo, bootMat, "boot-cuff", [0, 0.016, 0], hitFlashMeshes);
    mesh(anklePivot, bootFootGeo, bootMat, "boot-upper", [0, -0.035, 0.036], hitFlashMeshes);
    mesh(anklePivot, bootSoleGeo, soleMat, "boot-sole", [0, -0.062, 0.036], hitFlashMeshes);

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
  // 3. INVERTED-TRIANGLE ATHLETIC TORSO + LAYERED JPC PLATE CARRIER + MOLLE + MAGS
  // ===========================================================================
  const spinePivot = new THREE.Group();
  spinePivot.name = "spine-pivot";
  spinePivot.position.set(0, 0.075, 0);
  pelvisPivot.add(spinePivot);

  mesh(spinePivot, geometry("rsol-waist", () => new THREE.CylinderGeometry(0.128, 0.112, 0.145, 9)), uniformMat, "abdomen", [0, 0.072, 0], hitFlashMeshes);
  const chestW = isHeavy ? 0.355 : 0.322;
  const body = mesh(
    spinePivot,
    geometry(`rsol-chest-${isHeavy ? "h" : "s"}`, () => new THREE.BoxGeometry(chestW, 0.255, 0.19)),
    uniformMat,
    "chest",
    [0, 0.242, 0],
    hitFlashMeshes
  );

  // Layered JPC Plate Carrier: Main front/back SAPI plates + upper beveled chest bib + cummerbund + padded shoulder straps!
  mesh(spinePivot, geometry("rsol-plate-f", () => new THREE.BoxGeometry(0.228, 0.22, 0.048)), vestMat, "sapi-front", [0, 0.215, 0.1], hitFlashMeshes);
  mesh(spinePivot, geometry("rsol-plate-ft", () => new THREE.BoxGeometry(0.168, 0.062, 0.046)), vestMat, "sapi-top", [0, 0.335, 0.098], hitFlashMeshes);
  mesh(spinePivot, geometry("rsol-plate-b", () => new THREE.BoxGeometry(0.228, 0.24, 0.046)), vestMat, "sapi-back", [0, 0.225, -0.1], hitFlashMeshes);
  mesh(spinePivot, geometry("rsol-cumm", () => new THREE.BoxGeometry(chestW + 0.028, 0.118, 0.2)), vestTrimMat, "cummerbund", [0, 0.145, 0], hitFlashMeshes);
  // Crisp horizontal MOLLE webbing straps across upper chest!
  for (const my of [0.255, 0.292]) {
    mesh(spinePivot, geometry("rsol-molle", () => new THREE.BoxGeometry(0.21, 0.014, 0.052)), vestTrimMat, "molle-strip", [0, my, 0.103], hitFlashMeshes);
  }
  for (const s of [-1, 1]) {
    mesh(spinePivot, geometry("rsol-shstrap", () => new THREE.BoxGeometry(0.064, 0.038, 0.22)), vestMat, "vest-strap", [s * 0.118, 0.368, 0], hitFlashMeshes);
    // Bold tactical shoulder patch in team color (instant Blue vs Red readability!)
    mesh(spinePivot, geometry("rsol-patch", () => new THREE.BoxGeometry(0.044, 0.062, 0.1)), accentMat, "team-patch", [s * (chestW * 0.5 + 0.024), 0.312, 0], hitFlashMeshes);
  }
  // Tactical Shemagh / Neck Gaiter Scarf in team accent + dark collar fold
  mesh(spinePivot, geometry("rsol-collar", () => new THREE.CylinderGeometry(0.076, 0.096, 0.068, 9)), accentMat, "neck-shemagh", [0, 0.376, 0.008], hitFlashMeshes);

  // 3 Front Magazine Pouches WITH Visible Peeking Magazine Tops!
  for (let p = -1; p <= 1; p++) {
    mesh(spinePivot, geometry("rsol-magp", () => new THREE.BoxGeometry(0.054, 0.102, 0.048)), pouchMat, "chest-mag-pouch", [p * 0.068, 0.152, 0.135], hitFlashMeshes);
    mesh(spinePivot, geometry("rsol-magpk", () => new THREE.BoxGeometry(0.042, 0.03, 0.032)), magPeekMat, "pouch-mag-top", [p * 0.068, 0.212, 0.136], hitFlashMeshes);
  }
  // Radio PTT + Glowing Tactical Chem-Light clipped on chest rig!
  mesh(spinePivot, geometry("rsol-ptt", () => new THREE.BoxGeometry(0.036, 0.054, 0.03)), gearDarkMat, "radio-ptt", [0.088, 0.295, 0.13], hitFlashMeshes);
  mesh(spinePivot, geometry("rsol-chem", () => new THREE.CylinderGeometry(0.009, 0.009, 0.068, 6)), chemGlowMat, "chem-light", [-0.086, 0.282, 0.132], hitFlashMeshes).rotation.z = 0.22;

  if (isHeavy) {
    // Reinforced IOTV armored shoulder pauldrons + throat protector for M249 Gunner!
    for (const s of [-1, 1]) {
      mesh(spinePivot, geometry("rsol-iotv", () => new THREE.BoxGeometry(0.086, 0.125, 0.15)), vestMat, "iotv-shoulder", [s * 0.215, 0.312, 0], hitFlashMeshes);
    }
    mesh(spinePivot, geometry("rsol-throat", () => new THREE.BoxGeometry(0.14, 0.052, 0.04)), vestMat, "throat-guard", [0, 0.362, 0.1], hitFlashMeshes);
  }

  const pouchAnchor = new THREE.Vector3(0.055, 0.155, 0.165);

  // ===========================================================================
  // 4. SCULPTED ROLE-SPECIFIC TACTICAL BACKPACKS
  // ===========================================================================
  const backpackPivot = new THREE.Group();
  backpackPivot.name = "backpack-pivot";
  backpackPivot.position.set(0, 0.22, -0.128);
  backpackPivot.userData.baseY = 0.22;
  spinePivot.add(backpackPivot);

  if (role === "support") {
    mesh(backpackPivot, geometry("rpack-sup", () => new THREE.BoxGeometry(0.245, 0.31, 0.14)), vestMat, "saw-pack", [0, 0.01, -0.062], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-sup-p", () => new THREE.BoxGeometry(0.19, 0.12, 0.04)), vestTrimMat, "saw-pack-pouch", [0, -0.05, -0.14], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-sup-st", () => new THREE.BoxGeometry(0.252, 0.048, 0.145)), accentMat, "pack-trim", [0, 0.115, -0.062], hitFlashMeshes);
    const spareBar = mesh(backpackPivot, geometry("rpack-sbar", () => new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8)), gearDarkMat, "spare-barrel", [-0.118, 0.045, -0.085], hitFlashMeshes);
    spareBar.rotation.z = 0.08;
  } else if (role === "medic") {
    const medWhite = flatMat("rsol-med-w", 0xf1f5f9, { roughness: 0.52 });
    const crossMat = flatMat("rsol-med-cr", 0x10b981, { roughness: 0.32, emissive: 0x059669, emissiveIntensity: 0.36 });
    mesh(backpackPivot, geometry("rpack-med", () => new THREE.BoxGeometry(0.23, 0.29, 0.13)), medWhite, "medic-pack", [0, 0.01, -0.058], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-med-b", () => new THREE.BoxGeometry(0.238, 0.036, 0.136)), gearDarkMat, "medic-strap", [0, -0.09, -0.058], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-cr-v", () => new THREE.BoxGeometry(0.048, 0.15, 0.024)), crossMat, "cross-v", [0, 0.025, -0.128], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-cr-h", () => new THREE.BoxGeometry(0.15, 0.048, 0.024)), crossMat, "cross-h", [0, 0.025, -0.128], hitFlashMeshes);
  } else if (role === "scout") {
    mesh(backpackPivot, geometry("rpack-sct", () => new THREE.BoxGeometry(0.18, 0.25, 0.092)), vestMat, "recon-pack", [0, 0.01, -0.042], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-rad", () => new THREE.BoxGeometry(0.06, 0.12, 0.044)), gearDarkMat, "prc-radio", [0.072, 0.08, -0.058], hitFlashMeshes);
    const whip = mesh(backpackPivot, geometry("rpack-ant", () => new THREE.CylinderGeometry(0.006, 0.009, 0.58, 6)), gearDarkMat, "radio-whip", [0.076, 0.39, -0.068], hitFlashMeshes);
    whip.rotation.x = -0.12;
    mesh(backpackPivot, geometry("rpack-ant-tip", () => new THREE.SphereGeometry(0.022, 6, 5)), lensCyanMat, "antenna-tip", [0.076, 0.675, -0.102], hitFlashMeshes);
  } else {
    mesh(backpackPivot, geometry("rpack-rif", () => new THREE.BoxGeometry(0.205, 0.27, 0.108)), vestMat, "assault-pack", [0, 0.01, -0.048], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-rif-p", () => new THREE.BoxGeometry(0.165, 0.11, 0.036)), pouchMat, "pack-front-pouch", [0, -0.04, -0.112], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-rif-t", () => new THREE.BoxGeometry(0.212, 0.044, 0.114)), accentMat, "pack-band", [0, 0.095, -0.048], hitFlashMeshes);
  }

  // ===========================================================================
  // 5. ANATOMICAL HEAD + BALACLAVA MASK + REFLECTIVE GOGGLES + OPS-CORE FAST HELMET
  // ===========================================================================
  const headPivot = new THREE.Group();
  headPivot.name = "head-pivot";
  headPivot.position.set(0, 0.388, 0.006);
  spinePivot.add(headPivot);

  mesh(headPivot, geometry("rsol-neck", () => new THREE.CylinderGeometry(0.047, 0.056, 0.072, 9)), skinMat, "neck", [0, 0.034, 0], hitFlashMeshes);
  const skull = mesh(headPivot, geometry("rsol-skull", () => new THREE.SphereGeometry(0.089, 12, 9)), skinMat, "cranium", [0, 0.132, 0.002], hitFlashMeshes);
  skull.scale.set(0.86, 1.04, 0.96);
  // Lower jaw wrapped in sleek dark tactical half-face balaclava mask for gritty operator look!
  mesh(headPivot, geometry("rsol-jaw", () => new THREE.BoxGeometry(0.104, 0.068, 0.11)), gearDarkMat, "tactical-mask", [0, 0.082, 0.018], hitFlashMeshes);
  mesh(headPivot, geometry("rsol-nose", () => new THREE.BoxGeometry(0.022, 0.032, 0.028)), skinMat, "nose", [0, 0.12, 0.084], hitFlashMeshes);

  // Angled Wrap-Around Ballistic Tactical Goggles (Reflective Dark Blue-Slate Visor!)
  mesh(headPivot, geometry("rsol-eyep", () => new THREE.BoxGeometry(0.136, 0.04, 0.048)), glassMat, "ballistic-goggles", [0, 0.134, 0.068], hitFlashMeshes);
  mesh(headPivot, geometry("rsol-gframe", () => new THREE.BoxGeometry(0.144, 0.046, 0.024)), gearDarkMat, "goggle-frame", [0, 0.134, 0.052], hitFlashMeshes);

  // Contoured Ops-Core FAST Tactical Helmet + ARC Side Rails + Rear Counterweight Battery + Top IR Strobe!
  const helmShell = mesh(
    headPivot,
    geometry("rsol-hshell", () => new THREE.SphereGeometry(0.108, 13, 9, 0, Math.PI * 2, 0, Math.PI * 0.56)),
    helmetMat,
    "helmet-shell",
    [0, 0.144, -0.004],
    hitFlashMeshes
  );
  helmShell.scale.set(0.96, 1.02, 1.09);
  mesh(headPivot, geometry("rsol-hrear", () => new THREE.BoxGeometry(0.178, 0.078, 0.074)), helmetMat, "helmet-rear", [0, 0.122, -0.068], hitFlashMeshes);
  mesh(headPivot, geometry("rsol-hcw", () => new THREE.BoxGeometry(0.086, 0.046, 0.034)), gearDarkMat, "nvg-battery-cw", [0, 0.14, -0.114], hitFlashMeshes);
  mesh(headPivot, geometry("rsol-strobe", () => new THREE.BoxGeometry(0.032, 0.02, 0.046)), gearDarkMat, "ir-strobe", [0, 0.252, -0.015], hitFlashMeshes);
  const hBand = mesh(headPivot, geometry("rsol-hband", () => new THREE.CylinderGeometry(0.108, 0.11, 0.028, 12)), accentMat, "helmet-team-band", [0, 0.16, -0.004], hitFlashMeshes);
  hBand.scale.set(0.96, 1, 1.09);
  mesh(headPivot, geometry("rsol-shroud", () => new THREE.BoxGeometry(0.044, 0.046, 0.026)), gearDarkMat, "nvg-shroud", [0, 0.186, 0.104], hitFlashMeshes);
  for (const s of [-1, 1]) {
    // ARC side accessory rails + Peltor ComTac Headset Cups!
    mesh(headPivot, geometry("rsol-arc", () => new THREE.BoxGeometry(0.016, 0.024, 0.105)), vestTrimMat, "arc-rail", [s * 0.104, 0.166, 0.012], hitFlashMeshes);
    mesh(headPivot, geometry("rsol-ear", () => new THREE.BoxGeometry(0.034, 0.068, 0.058)), gearDarkMat, "comtac-cup", [s * 0.1, 0.118, 0], hitFlashMeshes);
  }
  mesh(headPivot, geometry("rsol-mic", () => new THREE.BoxGeometry(0.012, 0.012, 0.078)), gearDarkMat, "comms-mic", [0.074, 0.088, 0.05], hitFlashMeshes);

  if (role === "scout") {
    for (const gx of [-0.034, 0.034]) {
      const tube = mesh(headPivot, geometry("rsol-nvg", () => new THREE.CylinderGeometry(0.021, 0.019, 0.076, 9)), gearDarkMat, "nvg-tube", [gx, 0.218, 0.124], hitFlashMeshes);
      tube.rotation.x = Math.PI / 2 - 0.18;
      mesh(headPivot, geometry("rsol-nvgl", () => new THREE.CylinderGeometry(0.016, 0.016, 0.01, 9)), lensCyanMat, "nvg-lens", [gx, 0.224, 0.161], hitFlashMeshes).rotation.x = Math.PI / 2 - 0.18;
    }
  } else if (role === "medic") {
    const crossMat = flatMat("rsol-med-cr", 0x10b981, { roughness: 0.32, emissive: 0x059669, emissiveIntensity: 0.36 });
    mesh(headPivot, geometry("rsol-hcr-v", () => new THREE.BoxGeometry(0.028, 0.082, 0.02)), crossMat, "helm-cross-v", [0, 0.194, 0.108], hitFlashMeshes);
    mesh(headPivot, geometry("rsol-hcr-h", () => new THREE.BoxGeometry(0.082, 0.028, 0.02)), crossMat, "helm-cross-h", [0, 0.194, 0.108], hitFlashMeshes);
  }

  // ===========================================================================
  // 6. FULL 2-JOINT ARTICULATED ARMS (Shoulder -> Elbow + Pad -> Tactical Glove + Wrist GPS!)
  // ===========================================================================
  const upperArmGeo = geometry("rsol-uarm", () => new THREE.CylinderGeometry(0.05, 0.043, upperArmLen, 8));
  const foreArmGeo = geometry("rsol-farm", () => new THREE.CylinderGeometry(0.042, 0.034, foreArmLen, 8));
  const handGeo = geometry("rsol-hand", () => new THREE.BoxGeometry(0.05, 0.07, 0.058));

  function buildArm(isLeft) {
    const sign = isLeft ? 1 : -1;
    const shoulderPivot = new THREE.Group();
    shoulderPivot.name = isLeft ? "left-arm-pivot" : "right-arm-pivot";
    shoulderPivot.position.set(sign * (chestW * 0.5 + 0.044), 0.338, 0.006);
    spinePivot.add(shoulderPivot);

    mesh(shoulderPivot, geometry("rsol-delt", () => new THREE.SphereGeometry(0.056, 8, 7)), uniformMat, "deltoid", [0, -0.01, 0], hitFlashMeshes);
    mesh(shoulderPivot, upperArmGeo, uniformMat, "upper-arm", [0, -upperArmLen * 0.5, 0], hitFlashMeshes);

    const elbowPivot = new THREE.Group();
    elbowPivot.name = isLeft ? "left-elbow-pivot" : "right-elbow-pivot";
    elbowPivot.position.set(0, -upperArmLen, 0);
    shoulderPivot.add(elbowPivot);

    mesh(elbowPivot, geometry("rsol-elbc", () => new THREE.BoxGeometry(0.056, 0.062, 0.056)), gearDarkMat, "elbow-pad", [0, 0, -0.012], hitFlashMeshes);
    mesh(elbowPivot, foreArmGeo, uniformMat, "forearm", [0, -foreArmLen * 0.5, 0], hitFlashMeshes);
    if (isLeft) {
      // Tactical Forearm GPS / Wrist Watch on left wrist!
      mesh(elbowPivot, geometry("rsol-gps", () => new THREE.BoxGeometry(0.046, 0.036, 0.046)), gearDarkMat, "wrist-gps", [0, -foreArmLen + 0.042, 0.008], hitFlashMeshes);
    }
    mesh(elbowPivot, handGeo, gearDarkMat, "glove-hand", [0, -foreArmLen - 0.02, 0.006], hitFlashMeshes);

    let handMagMesh = null;
    if (isLeft) {
      const magGeo = role === "support"
        ? geometry("rhand-box", () => new THREE.BoxGeometry(0.084, 0.125, 0.108))
        : role === "medic"
          ? geometry("rhand-can", () => new THREE.CylinderGeometry(0.026, 0.026, 0.085, 10))
          : geometry("rhand-mag", () => new THREE.BoxGeometry(0.028, 0.128, 0.054));
      const magMat = role === "support"
        ? flatMat("wep-sawbox", 0x4a5e44, { roughness: 0.62 })
        : role === "medic"
          ? flatMat("wep-foam-can", 0x22d3ee, { roughness: 0.2, emissive: 0x0891b2, emissiveIntensity: 0.42 })
          : flatMat("wep-fde", 0xb39a74, { roughness: 0.56 });
      handMagMesh = mesh(elbowPivot, magGeo, magMat, "hand-reload-mag", [0, -foreArmLen - 0.055, 0.025], null);
      handMagMesh.visible = false;
    }

    shoulderPivot.userData = {
      isLeft,
      upperLen: upperArmLen,
      foreLen: foreArmLen,
      elbowPivot
    };
    return { shoulderPivot, elbowPivot, handMagMesh };
  }

  const leftArm = buildArm(true);
  const rightArm = buildArm(false);

  // ===========================================================================
  // 7. REALISTIC 3D WEAPON RIG ANCHORED TO SPINE
  // ===========================================================================
  const weaponPivot = new THREE.Group();
  weaponPivot.name = "weapon-pivot";
  weaponPivot.position.set(-0.125, 0.275, 0.23);
  spinePivot.add(weaponPivot);

  const builtWeapon = buildRealisticWeapon(role, accentMat, hitFlashMeshes);
  weaponPivot.add(builtWeapon.weaponGroup);

  // ===========================================================================
  // 8. TACTICAL OVERLAYS (Cover Shield Arc + Floating Alert Chevron)
  // ===========================================================================
  const coverArcMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3
  });
  coverArcMat.userData.unitOwnedHighlight = true;
  const coverArc = new THREE.Mesh(
    geometry("sol-cover-arc", () => new THREE.RingGeometry(0.56, 0.72, 18, 1, -Math.PI * 0.36, Math.PI * 0.72)),
    coverArcMat
  );
  coverArc.name = "cover-arc";
  coverArc.rotation.x = -Math.PI / 2;
  coverArc.rotation.z = -Math.PI / 2;
  coverArc.position.y = 0.036;
  coverArc.visible = false;
  coverArc.renderOrder = 3;
  group.add(coverArc);

  const alertMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 });
  alertMat.userData.unitOwnedHighlight = true;
  const alertChevron = new THREE.Group();
  alertChevron.name = "alert-chevron";
  const bar = new THREE.Mesh(geometry("alert-bar", () => new THREE.BoxGeometry(0.068, 0.2, 0.068)), alertMat);
  bar.position.y = 0.14;
  const dot = new THREE.Mesh(geometry("alert-dot", () => new THREE.BoxGeometry(0.068, 0.068, 0.068)), alertMat);
  alertChevron.add(bar, dot);
  alertChevron.position.set(0, 1.56, 0);
  alertChevron.visible = false;
  group.add(alertChevron);

  const shadow = contactShadow(group, isHeavy ? 0.52 : 0.45, isHeavy ? 0.52 : 0.45);
  const { hpBarGroup, hpBarFill } = hpBar(group, 1.64, tint);
  const slowIndicator = slowRing(group, isHeavy ? 0.68 : 0.6);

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
    handMagMesh: leftArm.handMagMesh,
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
    weaponAnchors: builtWeapon.anchors,
    coverArc,
    alertChevron,
    hitFlashMeshes,
    hpBarGroup,
    hpBarFill,
    contactShadow: shadow,
    slowIndicator,
    isHumanModel: true,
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
