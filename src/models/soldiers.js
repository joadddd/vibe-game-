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

// High-Readability Low-Poly Tactical Soldier (Athletic 7-Head Human Proportions)
// Engineered to read effortlessly BOTH at wide 88x52 arena overview AND close-up inspection:
//   - Large, unmistakable team color blocks (vivid helmet dome, wide armored shoulder pads,
//     bold neck scarf/mantle, high-contrast backpack shell) contrasted against light neutral
//     combat shirts so neither Blue nor Red blends into green grass, brown logs, or tan rocks!
//   - 4 radically distinct role silhouettes:
//       * Scout   : Slim frame + tall twin-mast cyan radar antenna + oversized glowing cyan NVG visor + recon scarf tail
//       * Rifle   : Balanced heroic trooper + bold angled assault pack + team shoulder pads + crisp carbine
//       * Support : Broad heavy armored juggernaut + wide blast pauldrons + oversized ammo-drum pack w/ brass feed chute
//       * Medic   : Pure-white oversized trauma backpack w/ huge glowing emerald cross on back & sides + white medic helmet
function createSoldierModel(role, team, tint) {
  const group = new THREE.Group();
  group.name = "soldier-" + role;
  const hitFlashMeshes = [];

  const isHeavy = role === "support";
  const isScout = role === "scout";
  const isMedic = role === "medic";

  // High-contrast daylight color blocking that pops cleanly on grass, wood, AND stone!
  const teamPrimaryHex = team === "blue" ? 0x2563eb : 0xef233c;
  const teamBrightHex = team === "blue" ? 0x38bdf8 : 0xff8c42;
  const uniformHex = team === "blue" ? 0xdbe5f0 : 0xfbf4e8; // Light cool arctic-slate vs bright warm ivory (pops sharply on dark rotten wood!)
  const pantsHex = team === "blue" ? 0x2c3e55 : 0x382a2c;   // Deep crisp trousers grounding legs
  const vestHex = team === "blue" ? 0x253244 : 0x2c262d;    // Dark charcoal plate carrier contrasting light sleeves
  const vestTrimHex = team === "blue" ? 0x3a4d66 : 0x453b42;
  const helmetHex = isMedic ? 0xf8fafc : teamPrimaryHex;    // Bold team helmet; Medic keeps pure-white beacon helmet!

  const uniformMat = flatMat(`rsol-uni-${team}`, uniformHex, { roughness: 0.72 });
  const pantsMat = flatMat(`rsol-pan-${team}`, pantsHex, { roughness: 0.78 });
  const vestMat = flatMat(`rsol-vest-${team}`, vestHex, { roughness: 0.62 });
  const vestTrimMat = flatMat(`rsol-vtrm-${team}`, vestTrimHex, { roughness: 0.68 });
  const helmetMat = flatMat(`rsol-hlm-${role}-${team}`, helmetHex, { roughness: 0.44 });
  const teamBlockMat = flatMat(`rsol-tblock-${team}`, teamPrimaryHex, { roughness: 0.42 });
  const accentMat = flatMat(`rsol-acc-${team}`, brightenHex(teamBrightHex, 0.04), {
    roughness: 0.38,
    emissive: teamPrimaryHex,
    emissiveIntensity: 0.14
  });
  const skinMat = flatMat("rsol-skin", 0xebb993, { roughness: 0.66 });
  const bootMat = flatMat("rsol-boot", 0x1d2229, { roughness: 0.74 });
  const soleMat = flatMat("rsol-sole", 0x111418, { roughness: 0.88 });
  const gearDarkMat = flatMat("rsol-dark", 0x232933, { roughness: 0.56, metalness: 0.2 });
  const pouchMat = flatMat(`rsol-pch-${team}`, team === "blue" ? 0x334761 : 0x4c3f3d, { roughness: 0.68 });
  const glassMat = flatMat("rsol-goggle", 0x0f2744, {
    roughness: 0.12,
    metalness: 0.55,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35
  });
  const lensCyanMat = flatMat("rsol-nvg-l", 0x38bdf8, {
    roughness: 0.1,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.75
  });
  const brassMat = flatMat("rsol-brass", 0xeab308, { roughness: 0.28, metalness: 0.7 });
  const medWhiteMat = flatMat("rsol-med-w", 0xf8fafc, { roughness: 0.46 });
  const medCrossMat = flatMat("rsol-med-cr", 0x10b981, {
    roughness: 0.24,
    emissive: 0x059669,
    emissiveIntensity: 0.55
  });

  const hipY = 0.71;
  const thighLen = 0.32;
  const shinLen = 0.31;
  const upperArmLen = 0.23;
  const foreArmLen = 0.215;

  const chestW = isHeavy ? 0.44 : isScout ? 0.335 : 0.375;
  const legScale = isHeavy ? 1.15 : isScout ? 0.94 : 1.03;

  // ===========================================================================
  // 1. PELVIS ROOT + TACTICAL DUTY BELT + HOLSTER / DUMP POUCH
  // ===========================================================================
  const pelvisPivot = new THREE.Group();
  pelvisPivot.name = "pelvis-pivot";
  pelvisPivot.position.set(0, hipY, 0);
  pelvisPivot.userData.baseY = hipY;
  group.add(pelvisPivot);

  const pelvW = isHeavy ? 0.295 : 0.258;
  mesh(pelvisPivot, geometry(`rsol-pelv-${isHeavy ? "h" : "s"}`, () => new THREE.BoxGeometry(pelvW, 0.125, 0.18)), pantsMat, "pelvis", [0, 0.015, 0], hitFlashMeshes);
  mesh(pelvisPivot, geometry(`rsol-belt-${isHeavy ? "h" : "s"}`, () => new THREE.BoxGeometry(pelvW + 0.022, 0.052, 0.198)), gearDarkMat, "duty-belt", [0, 0.058, 0], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-bkl", () => new THREE.BoxGeometry(0.068, 0.046, 0.024)), teamBlockMat, "cobra-buckle", [0, 0.058, 0.104], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-dump", () => new THREE.BoxGeometry(0.1, 0.098, 0.064)), pouchMat, "dump-pouch", [0.068, 0.008, -0.115], hitFlashMeshes);
  mesh(pelvisPivot, geometry("rsol-holst", () => new THREE.BoxGeometry(0.048, 0.108, 0.078)), gearDarkMat, "holster", [-(pelvW * 0.5 + 0.024), -0.022, 0.012], hitFlashMeshes);

  // ===========================================================================
  // 2. FULL 3-SEGMENT ANATOMICAL LEGS + KNEE PADS + LUGGED COMBAT BOOTS
  // ===========================================================================
  const legs = [];
  const thighGeo = geometry("rsol-thigh", () => new THREE.CylinderGeometry(0.076, 0.06, thighLen, 9));
  const shinGeo = geometry("rsol-shin", () => new THREE.CylinderGeometry(0.058, 0.046, shinLen, 9));
  const kneePadGeo = geometry("rsol-kpad", () => new THREE.BoxGeometry(0.082, 0.088, 0.05));
  const bootUpperGeo = geometry("rsol-bup", () => new THREE.CylinderGeometry(0.054, 0.06, 0.078, 8));
  const bootFootGeo = geometry("rsol-bfoot", () => new THREE.BoxGeometry(0.102, 0.054, 0.205));
  const bootSoleGeo = geometry("rsol-bsole", () => new THREE.BoxGeometry(0.108, 0.024, 0.214));

  for (const side of [1, -1]) {
    const legPivot = new THREE.Group();
    legPivot.name = side > 0 ? "leg-left" : "leg-right";
    legPivot.position.set(side * (isHeavy ? 0.102 : 0.088), -0.01, 0);
    pelvisPivot.add(legPivot);

    const thigh = mesh(legPivot, thighGeo, pantsMat, "thigh", [0, -thighLen * 0.5, 0], hitFlashMeshes);
    thigh.scale.set(legScale, 1, legScale);
    mesh(legPivot, geometry("rsol-cargo", () => new THREE.BoxGeometry(0.036, 0.12, 0.088)), pantsMat, "cargo-pocket", [side * 0.068 * legScale, -0.15, 0.008], hitFlashMeshes);

    const kneePivot = new THREE.Group();
    kneePivot.name = "knee-pivot";
    kneePivot.position.set(0, -thighLen, 0);
    legPivot.add(kneePivot);

    mesh(kneePivot, kneePadGeo, teamBlockMat, "knee-pad", [0, 0.006, 0.052 * legScale], hitFlashMeshes);
    const shin = mesh(kneePivot, shinGeo, pantsMat, "shin", [0, -shinLen * 0.5, 0], hitFlashMeshes);
    shin.scale.set(legScale, 1, legScale);

    const anklePivot = new THREE.Group();
    anklePivot.name = "ankle-pivot";
    anklePivot.position.set(0, -shinLen, 0);
    kneePivot.add(anklePivot);

    mesh(anklePivot, bootUpperGeo, bootMat, "boot-cuff", [0, 0.016, 0], hitFlashMeshes);
    mesh(anklePivot, bootFootGeo, bootMat, "boot-upper", [0, -0.035, 0.038], hitFlashMeshes);
    mesh(anklePivot, bootSoleGeo, soleMat, "boot-sole", [0, -0.062, 0.038], hitFlashMeshes);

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
  // 3. BROAD ATHLETIC TORSO + BOLD TEAM SHOULDER MANTLE / SCARF + PLATE CARRIER
  // ===========================================================================
  const spinePivot = new THREE.Group();
  spinePivot.name = "spine-pivot";
  spinePivot.position.set(0, 0.075, 0);
  pelvisPivot.add(spinePivot);

  mesh(spinePivot, geometry(`rsol-waist-${isHeavy ? "h" : "s"}`, () => new THREE.CylinderGeometry(isHeavy ? 0.16 : 0.136, isHeavy ? 0.14 : 0.118, 0.145, 9)), uniformMat, "abdomen", [0, 0.072, 0], hitFlashMeshes);
  const body = mesh(
    spinePivot,
    geometry(`rsol-chest-${role}`, () => new THREE.BoxGeometry(chestW, 0.268, isHeavy ? 0.228 : 0.2)),
    uniformMat,
    "chest",
    [0, 0.245, 0],
    hitFlashMeshes
  );

  // Dark Plate Carrier contrasted sharply against bright team shoulder armor & light shirt!
  const plateW = isHeavy ? 0.295 : 0.248;
  const plateZ = isHeavy ? 0.122 : 0.106;
  mesh(spinePivot, geometry(`rsol-plate-f-${isHeavy ? "h" : "s"}`, () => new THREE.BoxGeometry(plateW, 0.23, 0.052)), vestMat, "sapi-front", [0, 0.215, plateZ], hitFlashMeshes);
  mesh(spinePivot, geometry(`rsol-plate-b-${isHeavy ? "h" : "s"}`, () => new THREE.BoxGeometry(plateW, 0.248, 0.048)), vestMat, "sapi-back", [0, 0.225, -plateZ], hitFlashMeshes);
  mesh(spinePivot, geometry(`rsol-cumm-${role}`, () => new THREE.BoxGeometry(chestW + 0.032, 0.12, isHeavy ? 0.238 : 0.21)), vestTrimMat, "cummerbund", [0, 0.145, 0], hitFlashMeshes);

  // LARGE READABLE TEAM COLOR BLOCKS ON SHOULDERS + CHEST BAND + NECK SCARF!
  // Instantly readable at 75m overview camera even on grass, stone, or wood!
  mesh(spinePivot, geometry(`rsol-yoke-${role}`, () => new THREE.BoxGeometry(chestW + 0.04, 0.064, isHeavy ? 0.252 : 0.224)), teamBlockMat, "team-shoulder-yoke", [0, 0.365, 0], hitFlashMeshes);
  for (const s of [-1, 1]) {
    const padW = isHeavy ? 0.122 : isScout ? 0.072 : 0.092;
    const padH = isHeavy ? 0.155 : isScout ? 0.095 : 0.122;
    const padD = isHeavy ? 0.188 : 0.152;
    mesh(
      spinePivot,
      geometry(`rsol-shpad-${role}`, () => new THREE.BoxGeometry(padW, padH, padD)),
      teamBlockMat,
      "team-shoulder-pad",
      [s * (chestW * 0.5 + padW * 0.42), 0.322, 0],
      hitFlashMeshes
    );
    // Crisp high-visibility trim strip on outer shoulder for overhead silhouette contrast
    mesh(
      spinePivot,
      geometry(`rsol-shtrim-${role}`, () => new THREE.BoxGeometry(0.022, padH * 0.65, padD + 0.012)),
      isMedic ? medCrossMat : isHeavy ? brassMat : accentMat,
      "shoulder-role-trim",
      [s * (chestW * 0.5 + padW * 0.88), 0.322, 0],
      hitFlashMeshes
    );
  }

  // Bold Team Tactical Shemagh / Scarf wrapping neck & upper chest
  mesh(spinePivot, geometry("rsol-collar", () => new THREE.CylinderGeometry(0.104, 0.128, 0.078, 10)), accentMat, "neck-shemagh", [0, 0.386, 0.008], hitFlashMeshes);
  if (isScout) {
    // Flowing angled Recon Scarf Tail behind neck for unmistakable fast-moving Scout silhouette!
    const scarfTail = mesh(spinePivot, geometry("rsol-scftail", () => new THREE.BoxGeometry(0.16, 0.28, 0.036)), accentMat, "recon-scarf-tail", [0.04, 0.25, -0.14], hitFlashMeshes);
    scarfTail.rotation.x = 0.22;
    scarfTail.rotation.z = -0.14;
  }

  // Front Magazine Pouches + Chest Emblem
  for (let p = -1; p <= 1; p++) {
    mesh(spinePivot, geometry("rsol-magp", () => new THREE.BoxGeometry(0.058, 0.105, 0.052)), pouchMat, "chest-mag-pouch", [p * 0.072, 0.152, plateZ + 0.036], hitFlashMeshes);
  }
  if (isMedic) {
    // Bright chest emerald medical patch on front plate carrier!
    mesh(spinePivot, geometry("rsol-ch-crv", () => new THREE.BoxGeometry(0.036, 0.11, 0.02)), medCrossMat, "chest-cross-v", [0, 0.285, plateZ + 0.03], hitFlashMeshes);
    mesh(spinePivot, geometry("rsol-ch-crh", () => new THREE.BoxGeometry(0.11, 0.036, 0.02)), medCrossMat, "chest-cross-h", [0, 0.285, plateZ + 0.03], hitFlashMeshes);
  } else if (isHeavy) {
    // Reinforced high throat blast collar + bright brass ammo chest band for Support Gunner!
    mesh(spinePivot, geometry("rsol-throat", () => new THREE.BoxGeometry(0.22, 0.074, 0.052)), teamBlockMat, "throat-guard", [0, 0.382, plateZ + 0.008], hitFlashMeshes);
    mesh(spinePivot, geometry("rsol-sup-band", () => new THREE.BoxGeometry(0.26, 0.036, 0.058)), brassMat, "brass-chest-band", [0, 0.275, plateZ + 0.025], hitFlashMeshes);
  } else {
    // Crisp glowing team chest ID stripe
    mesh(spinePivot, geometry("rsol-id-bar", () => new THREE.BoxGeometry(0.16, 0.032, 0.022)), accentMat, "chest-team-bar", [0, 0.29, plateZ + 0.026], hitFlashMeshes);
  }

  const pouchAnchor = new THREE.Vector3(0.06, 0.155, plateZ + 0.068);
  const medChargePips = [];

  // ===========================================================================
  // 4. OVERSIZED ROLE-DEFINING BACKPACKS (Instant Role Read at 75m Overview!)
  // ===========================================================================
  const backpackPivot = new THREE.Group();
  backpackPivot.name = "backpack-pivot";
  backpackPivot.position.set(0, 0.22, -(isHeavy ? 0.145 : 0.128));
  backpackPivot.userData.baseY = 0.22;
  spinePivot.add(backpackPivot);

  if (isHeavy) {
    // SUPPORT: Massive wide armored ammo-crate backpack + gleaming brass ammo chute + tall spare barrel!
    mesh(backpackPivot, geometry("rpack-sup-main", () => new THREE.BoxGeometry(0.355, 0.39, 0.205)), teamBlockMat, "saw-pack-shell", [0, 0.03, -0.098], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-sup-lid", () => new THREE.BoxGeometry(0.37, 0.088, 0.22)), vestMat, "saw-pack-top", [0, 0.21, -0.098], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-sup-p", () => new THREE.BoxGeometry(0.28, 0.165, 0.056)), brassMat, "saw-ammo-drum-plate", [0, -0.04, -0.21], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-sup-st", () => new THREE.BoxGeometry(0.365, 0.058, 0.215)), accentMat, "pack-team-stripe", [0, 0.105, -0.098], hitFlashMeshes);
    // Gleaming brass belt feed chute curving over right shoulder
    const chute = mesh(backpackPivot, geometry("rpack-chute", () => new THREE.BoxGeometry(0.068, 0.24, 0.062)), brassMat, "ammo-chute", [-0.175, 0.12, -0.03], hitFlashMeshes);
    chute.rotation.z = 0.22;
    const spareBar = mesh(backpackPivot, geometry("rpack-sbar", () => new THREE.CylinderGeometry(0.028, 0.028, 0.48, 8)), gearDarkMat, "spare-barrel", [0.165, 0.12, -0.11], hitFlashMeshes);
    spareBar.rotation.z = -0.08;
  } else if (isMedic) {
    // MEDIC: Bright pure-white oversized Trauma Med-Pack with HUGE glowing emerald crosses on back & sides + green top beacon!
    mesh(backpackPivot, geometry("rpack-med-main", () => new THREE.BoxGeometry(0.31, 0.375, 0.185)), medWhiteMat, "medic-pack", [0, 0.03, -0.088], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-med-top", () => new THREE.BoxGeometry(0.32, 0.068, 0.195)), teamBlockMat, "medic-pack-team-cap", [0, 0.2, -0.088], hitFlashMeshes);
    // Huge Back Cross
    mesh(backpackPivot, geometry("rpack-cr-v", () => new THREE.BoxGeometry(0.068, 0.22, 0.03)), medCrossMat, "cross-v", [0, 0.02, -0.186], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-cr-h", () => new THREE.BoxGeometry(0.22, 0.068, 0.03)), medCrossMat, "cross-h", [0, 0.02, -0.186], hitFlashMeshes);
    // Side Crosses (so Medic reads instantly from profile / 3/4 view too!)
    for (const s of [-1, 1]) {
      mesh(backpackPivot, geometry("rpack-scr-v", () => new THREE.BoxGeometry(0.024, 0.135, 0.044)), medCrossMat, "side-cross-v", [s * 0.16, 0.02, -0.088], hitFlashMeshes);
      mesh(backpackPivot, geometry("rpack-scr-h", () => new THREE.BoxGeometry(0.024, 0.044, 0.135)), medCrossMat, "side-cross-h", [s * 0.16, 0.02, -0.088], hitFlashMeshes);
    }
    // Glowing emerald top status beacon + 4 visible Medic Heal-Charge Pips (Stage 1C: max 4 heals/match!)
    mesh(backpackPivot, geometry("rpack-med-lamp", () => new THREE.SphereGeometry(0.048, 8, 6)), medCrossMat, "medic-beacon-lamp", [0, 0.268, -0.088], hitFlashMeshes);
    for (let c = 0; c < 4; c++) {
      const pipMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
      pipMat.userData.unitOwnedHighlight = true;
      const pip = new THREE.Mesh(geometry("rpack-med-pip", () => new THREE.BoxGeometry(0.052, 0.042, 0.032)), pipMat);
      pip.name = "med-charge-pip-" + c;
      pip.position.set((c - 1.5) * 0.072, 0.248, -0.186);
      backpackPivot.add(pip);
      medChargePips.push(pip);
    }
  } else if (isScout) {
    // SCOUT: Sleek compact Recon Radio Pack + TALL dual-antenna mast + bright glowing cyan rangefinder dish!
    mesh(backpackPivot, geometry("rpack-sct-main", () => new THREE.BoxGeometry(0.23, 0.285, 0.12)), teamBlockMat, "recon-pack", [0, 0.02, -0.056], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-rad", () => new THREE.BoxGeometry(0.088, 0.165, 0.068)), gearDarkMat, "prc-radio", [0.085, 0.1, -0.075], hitFlashMeshes);
    // Tall main whip antenna + bright glowing cyan recon dish/beacon tip (unmistakable tall Scout silhouette!)
    const whip = mesh(backpackPivot, geometry("rpack-ant", () => new THREE.CylinderGeometry(0.011, 0.016, 0.78, 6)), gearDarkMat, "radio-whip", [0.095, 0.48, -0.085], hitFlashMeshes);
    whip.rotation.x = -0.1;
    mesh(backpackPivot, geometry("rpack-ant-tip", () => new THREE.OctahedronGeometry(0.062, 0)), lensCyanMat, "antenna-beacon", [0.095, 0.87, -0.125], hitFlashMeshes);
    // Secondary short angled GPS mast on left side of pack
    const whip2 = mesh(backpackPivot, geometry("rpack-ant2", () => new THREE.CylinderGeometry(0.009, 0.012, 0.42, 6)), accentMat, "gps-mast", [-0.085, 0.32, -0.078], hitFlashMeshes);
    whip2.rotation.z = 0.14;
  } else {
    // RIFLE: Crisp broad Team-Colored Assault Pack with bright top chevron band!
    mesh(backpackPivot, geometry("rpack-rif-main", () => new THREE.BoxGeometry(0.275, 0.325, 0.15)), teamBlockMat, "assault-pack", [0, 0.02, -0.072], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-rif-p", () => new THREE.BoxGeometry(0.215, 0.135, 0.048)), vestMat, "pack-front-pouch", [0, -0.04, -0.158], hitFlashMeshes);
    mesh(backpackPivot, geometry("rpack-rif-t", () => new THREE.BoxGeometry(0.285, 0.062, 0.16)), accentMat, "pack-band", [0, 0.125, -0.072], hitFlashMeshes);
  }

  // ===========================================================================
  // 5. BROADENED READABLE HELMET & HEAD + ROLE OPTIC / VISOR SIGNATURE
  // ===========================================================================
  const headPivot = new THREE.Group();
  headPivot.name = "head-pivot";
  headPivot.position.set(0, 0.398, 0.006);
  spinePivot.add(headPivot);

  mesh(headPivot, geometry("rsol-neck", () => new THREE.CylinderGeometry(0.052, 0.062, 0.076, 9)), skinMat, "neck", [0, 0.036, 0], hitFlashMeshes);
  const skull = mesh(headPivot, geometry("rsol-skull", () => new THREE.SphereGeometry(0.102, 12, 9)), skinMat, "cranium", [0, 0.144, 0.002], hitFlashMeshes);
  skull.scale.set(0.9, 1.04, 0.98);
  mesh(headPivot, geometry("rsol-jaw", () => new THREE.BoxGeometry(0.118, 0.074, 0.118)), gearDarkMat, "tactical-mask", [0, 0.09, 0.018], hitFlashMeshes);

  // Angled Reflective Ballistic Goggles
  mesh(headPivot, geometry("rsol-eyep", () => new THREE.BoxGeometry(0.158, 0.048, 0.056)), isScout ? lensCyanMat : glassMat, "ballistic-goggles", [0, 0.146, 0.078], hitFlashMeshes);
  mesh(headPivot, geometry("rsol-gframe", () => new THREE.BoxGeometry(0.166, 0.056, 0.028)), gearDarkMat, "goggle-frame", [0, 0.146, 0.058], hitFlashMeshes);

  // Broadened High-Readability Ops-Core Helmet Dome (Vivid Team Color; Pure White for Medic!)
  const helmR = isHeavy ? 0.142 : 0.132;
  const helmShell = mesh(
    headPivot,
    geometry(`rsol-hshell-${isHeavy ? "h" : "s"}`, () => new THREE.SphereGeometry(helmR, 13, 9, 0, Math.PI * 2, 0, Math.PI * 0.58)),
    helmetMat,
    "helmet-shell",
    [0, 0.158, -0.004],
    hitFlashMeshes
  );
  helmShell.scale.set(1.02, 1.02, 1.1);
  mesh(headPivot, geometry(`rsol-hrear-${isHeavy ? "h" : "s"}`, () => new THREE.BoxGeometry(helmR * 1.65, 0.088, 0.088)), helmetMat, "helmet-rear", [0, 0.132, -0.076], hitFlashMeshes);

  // Bold high-contrast helmet brim band (team accent for standard, bright team color for Medic!)
  const hBand = mesh(
    headPivot,
    geometry(`rsol-hband-${isHeavy ? "h" : "s"}`, () => new THREE.CylinderGeometry(helmR * 1.02, helmR * 1.05, 0.042, 12)),
    isMedic ? teamBlockMat : accentMat,
    "helmet-team-band",
    [0, 0.172, -0.004],
    hitFlashMeshes
  );
  hBand.scale.set(1.02, 1, 1.1);

  for (const s of [-1, 1]) {
    mesh(headPivot, geometry("rsol-ear", () => new THREE.BoxGeometry(0.042, 0.078, 0.068)), gearDarkMat, "comtac-cup", [s * (helmR * 0.94), 0.128, 0], hitFlashMeshes);
  }

  if (isScout) {
    // SCOUT: Oversized Panoramic Dual-Tube Glowing Cyan NVG Optics mounted forward on helmet!
    for (const gx of [-0.046, 0.046]) {
      const tube = mesh(headPivot, geometry("rsol-nvg", () => new THREE.CylinderGeometry(0.032, 0.028, 0.105, 9)), gearDarkMat, "nvg-tube", [gx, 0.242, 0.138], hitFlashMeshes);
      tube.rotation.x = Math.PI / 2 - 0.15;
      mesh(headPivot, geometry("rsol-nvgl", () => new THREE.CylinderGeometry(0.026, 0.026, 0.016, 9)), lensCyanMat, "nvg-lens", [gx, 0.248, 0.192], hitFlashMeshes).rotation.x = Math.PI / 2 - 0.15;
    }
  } else if (isMedic) {
    // MEDIC: Large bright glowing emerald cross on front of pure-white helmet!
    mesh(headPivot, geometry("rsol-hcr-v", () => new THREE.BoxGeometry(0.038, 0.108, 0.028)), medCrossMat, "helm-cross-v", [0, 0.214, 0.138], hitFlashMeshes);
    mesh(headPivot, geometry("rsol-hcr-h", () => new THREE.BoxGeometry(0.108, 0.038, 0.028)), medCrossMat, "helm-cross-h", [0, 0.214, 0.138], hitFlashMeshes);
  } else if (isHeavy) {
    // SUPPORT: Heavy armored brow visor plate + golden brass stripe across helmet!
    mesh(headPivot, geometry("rsol-hvisor", () => new THREE.BoxGeometry(0.24, 0.048, 0.068)), gearDarkMat, "heavy-brow-visor", [0, 0.218, 0.13], hitFlashMeshes);
    mesh(headPivot, geometry("rsol-hcrest", () => new THREE.BoxGeometry(0.056, 0.04, 0.24)), brassMat, "heavy-helm-ridge", [0, 0.296, -0.005], hitFlashMeshes);
  }

  // ===========================================================================
  // 6. FULL 2-JOINT ARTICULATED ARMS (Shoulder -> Elbow -> Tactical Glove!)
  // ===========================================================================
  const armR = isHeavy ? 1.18 : 1.04;
  const upperArmGeo = geometry("rsol-uarm", () => new THREE.CylinderGeometry(0.054, 0.046, upperArmLen, 8));
  const foreArmGeo = geometry("rsol-farm", () => new THREE.CylinderGeometry(0.045, 0.038, foreArmLen, 8));
  const handGeo = geometry("rsol-hand", () => new THREE.BoxGeometry(0.056, 0.074, 0.064));

  let medBeaconMesh = null;
  let handGrenadeMesh = null;

  function buildArm(isLeft) {
    const sign = isLeft ? 1 : -1;
    const shoulderPivot = new THREE.Group();
    shoulderPivot.name = isLeft ? "left-arm-pivot" : "right-arm-pivot";
    shoulderPivot.position.set(sign * (chestW * 0.5 + 0.048), 0.34, 0.006);
    spinePivot.add(shoulderPivot);

    const delt = mesh(shoulderPivot, geometry("rsol-delt", () => new THREE.SphereGeometry(0.064, 8, 7)), teamBlockMat, "deltoid", [0, -0.01, 0], hitFlashMeshes);
    delt.scale.setScalar(armR);
    const ua = mesh(shoulderPivot, upperArmGeo, uniformMat, "upper-arm", [0, -upperArmLen * 0.5, 0], hitFlashMeshes);
    ua.scale.set(armR, 1, armR);

    const elbowPivot = new THREE.Group();
    elbowPivot.name = isLeft ? "left-elbow-pivot" : "right-elbow-pivot";
    elbowPivot.position.set(0, -upperArmLen, 0);
    shoulderPivot.add(elbowPivot);

    mesh(elbowPivot, geometry("rsol-elbc", () => new THREE.BoxGeometry(0.064, 0.068, 0.064)), gearDarkMat, "elbow-pad", [0, 0, -0.012], hitFlashMeshes);
    const fa = mesh(elbowPivot, foreArmGeo, uniformMat, "forearm", [0, -foreArmLen * 0.5, 0], hitFlashMeshes);
    fa.scale.set(armR, 1, armR);
    mesh(elbowPivot, handGeo, gearDarkMat, "glove-hand", [0, -foreArmLen - 0.02, 0.006], hitFlashMeshes);

    let handMagMesh = null;
    if (isLeft) {
      const magGeo = isHeavy
        ? geometry("rhand-box", () => new THREE.BoxGeometry(0.11, 0.16, 0.135))
        : isMedic
          ? geometry("rhand-can", () => new THREE.CylinderGeometry(0.036, 0.036, 0.11, 10))
          : geometry("rhand-mag", () => new THREE.BoxGeometry(0.036, 0.155, 0.068));
      const magMat = isHeavy
        ? flatMat("wep-sawbox", 0x4f6d43, { roughness: 0.58 })
        : isMedic
          ? flatMat("wep-foam-can", 0x22d3ee, { roughness: 0.18, emissive: 0x0891b2, emissiveIntensity: 0.52 })
          : flatMat("wep-fde", 0xd2b484, { roughness: 0.5 });
      handMagMesh = mesh(elbowPivot, magGeo, magMat, "hand-reload-mag", [0, -foreArmLen - 0.055, 0.028], null);
      handMagMesh.visible = false;

      if (isMedic) {
        // Handheld bright glowing emerald Med-Kit Beacon raised during heal_prep!
        medBeaconMesh = new THREE.Group();
        medBeaconMesh.name = "hand-med-beacon";
        medBeaconMesh.position.set(0, -foreArmLen - 0.04, 0.04);
        mesh(medBeaconMesh, geometry("rmed-kit-box", () => new THREE.BoxGeometry(0.13, 0.105, 0.078)), medWhiteMat, "med-kit-case", [0, 0, 0], null);
        mesh(medBeaconMesh, geometry("rmed-kit-crv", () => new THREE.BoxGeometry(0.032, 0.088, 0.09)), medCrossMat, "med-kit-cv", [0, 0, 0], null);
        mesh(medBeaconMesh, geometry("rmed-kit-crh", () => new THREE.BoxGeometry(0.088, 0.032, 0.09)), medCrossMat, "med-kit-ch", [0, 0, 0], null);
        medBeaconMesh.visible = false;
        elbowPivot.add(medBeaconMesh);
      }
      if (role === "rifle") {
        // Rifleman 1/match Frag Grenade shown in left hand during overhand throw animation (Stage 1F)!
        handGrenadeMesh = new THREE.Group();
        handGrenadeMesh.name = "hand-frag-grenade";
        handGrenadeMesh.position.set(0, -foreArmLen - 0.04, 0.035);
        mesh(handGrenadeMesh, geometry("rfrag-body", () => new THREE.IcosahedronGeometry(0.052, 0)), flatMat("wep-frag-g", 0x4b633c, { roughness: 0.55 }), "frag-body", [0, 0, 0], null);
        mesh(handGrenadeMesh, geometry("rfrag-band", () => new THREE.CylinderGeometry(0.055, 0.055, 0.022, 8)), brassMat, "frag-band", [0, 0.01, 0], null);
        handGrenadeMesh.visible = false;
        elbowPivot.add(handGrenadeMesh);
      }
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
  // 7. BOLD READABLE 3D WEAPON RIG ANCHORED TO SPINE
  // ===========================================================================
  const weaponPivot = new THREE.Group();
  weaponPivot.name = "weapon-pivot";
  weaponPivot.position.set(-0.125, 0.275, 0.245);
  spinePivot.add(weaponPivot);

  const builtWeapon = buildRealisticWeapon(role, accentMat, hitFlashMeshes);
  weaponPivot.add(builtWeapon.weaponGroup);

  // ===========================================================================
  // 8. TACTICAL OVERLAYS (Cover Shield Arc + Floating Tactical Signal Chevron)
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
    geometry("sol-cover-arc", () => new THREE.RingGeometry(0.58, 0.78, 18, 1, -Math.PI * 0.38, Math.PI * 0.76)),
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
