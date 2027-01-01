import * as THREE from "three";
import { geometry, flatMat, mesh } from "./shared.js";

// High-Readability Low-Poly PBR 3D Firearms & Launchers!
// Heroically scaled & distinctly shaped so each weapon reads unmistakably BOTH at wide 88x52 camera AND close-up:
//   - Scout   (MK12 Recon DMR)    : Extra-long sniper silhouette, oversized glowing-cyan LPVO optic, bright desert-tan suppressor + toggleable cyan laser sight
//   - Rifle   (M4A1 Compact)      : Punchy mid-length carbine, bright sand-FDE RIS II quad-rail, chunky EOTech holo sight, curved tan PMAG
//   - Support (M249 SAW LMG)      : Massive wide heavy machine gun, oversized olive/gold 200-rd drum, thick gleaming brass belt, folding steel bipod
//   - Medic   (H&K M320 Launcher) : Short ultra-chunky wide-bore 40mm launcher w/ glowing cyan foam barrel collar & swing-out breech!

const WEAPON_HERO_SCALE = Object.freeze({
  scout: [1.3, 1.32, 1.48],   // Extra-long slender precision sniper silhouette!
  rifle: [1.38, 1.38, 1.28],  // Compact punchy assault carbine!
  support: [1.5, 1.48, 1.44], // Massive thick heavy squad machine gun!
  medic: [1.54, 1.5, 1.28]    // Chunky short wide-bore 40mm foam launcher!
});

export function buildRealisticWeapon(role, accentMat, hitFlashMeshes) {
  const wg = new THREE.Group();
  wg.name = "realistic-weapon-" + role;

  const receiverMat = flatMat("wep-anodized", 0x2a313c, { roughness: 0.42, metalness: 0.44 });
  const gunmetalMat = flatMat("wep-steel", 0x4c5666, { roughness: 0.32, metalness: 0.6 });
  const chromeSteelMat = flatMat("wep-bolt", 0xcbd5e1, { roughness: 0.2, metalness: 0.8 });
  const fdeMat = flatMat("wep-fde", 0xd6ba8a, { roughness: 0.48, metalness: 0.1 }); // Bright sunlit FDE tan for strong wide-angle contrast!
  const fdeDarkMat = flatMat("wep-fde-d", 0xa98c62, { roughness: 0.58, metalness: 0.08 });
  const polymerMat = flatMat("wep-poly", 0x1d222a, { roughness: 0.68, metalness: 0.06 });
  const brassMat = flatMat("wep-brass", 0xfacc15, { roughness: 0.24, metalness: 0.72, emissive: 0xca8a04, emissiveIntensity: 0.18 });
  const copperMat = flatMat("wep-copper", 0xd97706, { roughness: 0.28, metalness: 0.68 });
  const oliveBoxMat = flatMat("wep-sawbox", 0x4f6d43, { roughness: 0.58, metalness: 0.08 });
  const lensCyanMat = flatMat("wep-lens-c", 0x38bdf8, { roughness: 0.08, metalness: 0.2, emissive: 0x0ea5e9, emissiveIntensity: 0.8 });
  const lensRedMat = flatMat("wep-lens-r", 0xf97316, { roughness: 0.1, metalness: 0.2, emissive: 0xea580c, emissiveIntensity: 0.75 });
  const flashLightMat = flatMat("wep-torch", 0xfef9c3, { roughness: 0.1, emissive: 0xfde047, emissiveIntensity: 0.72 });
  const foamCyanMat = flatMat("wep-foam-can", 0x22d3ee, { roughness: 0.16, metalness: 0.14, emissive: 0x06b6d4, emissiveIntensity: 0.7 });

  const muzzleMarker = new THREE.Object3D();
  muzzleMarker.name = "weapon-muzzle";
  const ejectionPort = new THREE.Object3D();
  ejectionPort.name = "weapon-ejection-port";

  let magPivot = null;
  let boltMesh = null;
  let feedCoverPivot = null;
  let ammoBeltMesh = null;
  let barrelSwingPivot = null;
  let canisterMesh = null;
  let bipodPivot = null;
  let aimLaserMesh = null;

  const anchors = {
    gripPoint: new THREE.Vector3(0, -0.075, -0.01),
    foregripPoint: new THREE.Vector3(0, -0.025, 0.24),
    magwellPoint: new THREE.Vector3(0, -0.095, 0.115),
    boltCatchPoint: new THREE.Vector3(0.036, 0.022, 0.095)
  };

  function addPicatinnyTeeth(parent, y, zStart, zEnd, count, width = 0.022) {
    const step = (zEnd - zStart) / Math.max(1, count - 1);
    const toothGeo = geometry("wep-rail-tooth", () => new THREE.BoxGeometry(1, 0.008, 0.012));
    for (let i = 0; i < count; i++) {
      const t = mesh(parent, toothGeo, gunmetalMat, "rail-tooth", [0, y, zStart + i * step], hitFlashMeshes);
      t.scale.x = width;
    }
  }

  if (role === "rifle") {
    // =========================================================================
    // 1. M4A1 / MK18 Compact Carbine (Bright Sand-FDE RIS II + EOTech + Tan PMAG)
    // =========================================================================
    const buf = mesh(wg, geometry("m4-buf", () => new THREE.CylinderGeometry(0.018, 0.018, 0.175, 10)), gunmetalMat, "buffer-tube", [0, 0.025, -0.145], hitFlashMeshes);
    buf.rotation.x = Math.PI / 2;
    mesh(wg, geometry("m4-stk-body", () => new THREE.BoxGeometry(0.04, 0.094, 0.14)), fdeMat, "sopmod-stock", [0, -0.004, -0.205], hitFlashMeshes);
    for (const s of [-1, 1]) {
      const cheek = mesh(wg, geometry("m4-cheek", () => new THREE.CylinderGeometry(0.017, 0.019, 0.135, 8)), fdeMat, "cheek-tube", [s * 0.024, 0.017, -0.198], hitFlashMeshes);
      cheek.rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("m4-pad", () => new THREE.BoxGeometry(0.048, 0.114, 0.022)), polymerMat, "buttpad", [0, -0.006, -0.276], hitFlashMeshes);

    // Forged Receiver + Flared Magwell
    mesh(wg, geometry("m4-upper", () => new THREE.BoxGeometry(0.046, 0.048, 0.18)), receiverMat, "upper-rec", [0, 0.028, 0.028], hitFlashMeshes);
    mesh(wg, geometry("m4-lower", () => new THREE.BoxGeometry(0.044, 0.046, 0.155)), receiverMat, "lower-rec", [0, -0.01, 0.038], hitFlashMeshes);
    mesh(wg, geometry("m4-magwell", () => new THREE.BoxGeometry(0.052, 0.054, 0.07)), receiverMat, "magwell", [0, -0.034, 0.104], hitFlashMeshes);
    mesh(wg, geometry("m4-rail-base", () => new THREE.BoxGeometry(0.024, 0.01, 0.375)), gunmetalMat, "top-rail", [0, 0.054, 0.132], hitFlashMeshes);
    addPicatinnyTeeth(wg, 0.06, -0.03, 0.3, 9, 0.026);

    mesh(wg, geometry("m4-ch", () => new THREE.BoxGeometry(0.048, 0.014, 0.024)), gunmetalMat, "charging-handle", [0, 0.046, -0.064], hitFlashMeshes);

    const grip = mesh(wg, geometry("m4-grip", () => new THREE.BoxGeometry(0.034, 0.1, 0.044)), polymerMat, "pistol-grip", [0, -0.068, -0.016], hitFlashMeshes);
    grip.rotation.x = 0.28;

    boltMesh = mesh(wg, geometry("m4-bolt", () => new THREE.BoxGeometry(0.011, 0.021, 0.06)), chromeSteelMat, "bolt-carrier", [-0.022, 0.028, 0.058], hitFlashMeshes);
    boltMesh.userData.restZ = 0.058;
    boltMesh.userData.openZ = 0.014;
    ejectionPort.position.set(-0.03, 0.03, 0.055);

    // Bright Sand-FDE Quad-Rail Handguard (huge readability contrast against dark receiver!)
    mesh(wg, geometry("m4-ris", () => new THREE.BoxGeometry(0.056, 0.058, 0.225)), fdeMat, "ris-handguard", [0, 0.024, 0.224], hitFlashMeshes);
    for (const s of [-1, 1]) {
      mesh(wg, geometry("m4-srail", () => new THREE.BoxGeometry(0.011, 0.02, 0.215)), fdeDarkMat, "side-rail", [s * 0.032, 0.024, 0.224], hitFlashMeshes);
    }
    const torch = mesh(wg, geometry("m4-torch", () => new THREE.CylinderGeometry(0.014, 0.012, 0.092, 9)), polymerMat, "scout-light", [-0.042, 0.028, 0.282], hitFlashMeshes);
    torch.rotation.x = Math.PI / 2;
    mesh(wg, geometry("m4-tlens", () => new THREE.CylinderGeometry(0.012, 0.012, 0.01, 9)), flashLightMat, "torch-lens", [-0.042, 0.028, 0.33], hitFlashMeshes).rotation.x = Math.PI / 2;

    const fg = mesh(wg, geometry("m4-fg", () => new THREE.CylinderGeometry(0.016, 0.014, 0.068, 7)), polymerMat, "foregrip", [0, -0.032, 0.245], hitFlashMeshes);
    fg.rotation.x = -0.15;
    mesh(wg, geometry("m4-peq", () => new THREE.BoxGeometry(0.044, 0.024, 0.072)), fdeDarkMat, "peq15", [0, 0.072, 0.285], hitFlashMeshes);

    // Chunky EOTech EXPS3 Holo Sight with glowing amber-orange optics!
    mesh(wg, geometry("m4-eo-base", () => new THREE.BoxGeometry(0.044, 0.02, 0.078)), gunmetalMat, "eotech-base", [0, 0.066, 0.052], hitFlashMeshes);
    mesh(wg, geometry("m4-eo-hood", () => new THREE.BoxGeometry(0.054, 0.048, 0.066)), polymerMat, "eotech-hood", [0, 0.096, 0.052], hitFlashMeshes);
    mesh(wg, geometry("m4-eo-lens", () => new THREE.BoxGeometry(0.038, 0.034, 0.072)), lensRedMat, "eotech-lens", [0, 0.096, 0.052], hitFlashMeshes);

    // Steel Barrel + Slotted Flash Hider
    const barrel = mesh(wg, geometry("m4-bar", () => new THREE.CylinderGeometry(0.014, 0.016, 0.145, 10)), gunmetalMat, "barrel", [0, 0.024, 0.368], hitFlashMeshes);
    barrel.rotation.x = Math.PI / 2;
    const hider = mesh(wg, geometry("m4-hider", () => new THREE.CylinderGeometry(0.02, 0.017, 0.058, 8)), receiverMat, "flash-hider", [0, 0.024, 0.452], hitFlashMeshes);
    hider.rotation.x = Math.PI / 2;
    muzzleMarker.position.set(0, 0.024, 0.486);

    // Curved Bright Tan 30-Round Windowed PMAG
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.052, 0.104);
    const magTop = mesh(magPivot, geometry("m4-mag-t", () => new THREE.BoxGeometry(0.032, 0.07, 0.058)), fdeDarkMat, "mag-top", [0, -0.026, 0.002], hitFlashMeshes);
    magTop.rotation.x = -0.1;
    const magBot = mesh(magPivot, geometry("m4-mag-b", () => new THREE.BoxGeometry(0.032, 0.076, 0.058)), fdeMat, "mag-bot", [0, -0.088, 0.016], hitFlashMeshes);
    magBot.rotation.x = -0.26;
    mesh(magPivot, geometry("m4-mag-win", () => new THREE.BoxGeometry(0.035, 0.04, 0.02)), brassMat, "mag-window", [0, -0.078, 0.016], hitFlashMeshes).rotation.x = -0.26;
    mesh(magPivot, geometry("m4-mag-pad", () => new THREE.BoxGeometry(0.036, 0.016, 0.064)), polymerMat, "mag-floorplate", [0, -0.128, 0.024], hitFlashMeshes).rotation.x = -0.26;
    wg.add(magPivot);

    anchors.gripPoint.set(0, -0.072, -0.014);
    anchors.foregripPoint.set(0, -0.022, 0.245);
    anchors.magwellPoint.set(0, -0.105, 0.108);
    anchors.boltCatchPoint.set(0.028, 0.016, 0.095);
  } else if (role === "scout") {
    // =========================================================================
    // 2. MK12 Mod 1 Recon Sniper DMR (Extra-Long Silhouette + Huge Glowing Cyan
    //    LPVO Scope + Bright Champagne Suppressor + Toggleable Cyan Aim Laser!)
    // =========================================================================
    const buf = mesh(wg, geometry("dmr-buf", () => new THREE.CylinderGeometry(0.018, 0.018, 0.18, 10)), gunmetalMat, "buffer-tube", [0, 0.024, -0.15], hitFlashMeshes);
    buf.rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-stk-t", () => new THREE.BoxGeometry(0.04, 0.042, 0.15)), fdeMat, "stk-top", [0, 0.022, -0.2], hitFlashMeshes);
    mesh(wg, geometry("dmr-stk-b", () => new THREE.BoxGeometry(0.038, 0.084, 0.038)), polymerMat, "stk-butt", [0, -0.014, -0.266], hitFlashMeshes);
    const strut = mesh(wg, geometry("dmr-strut", () => new THREE.BoxGeometry(0.024, 0.024, 0.145)), fdeDarkMat, "stk-strut", [0, -0.032, -0.195], hitFlashMeshes);
    strut.rotation.x = -0.24;

    mesh(wg, geometry("dmr-upper", () => new THREE.BoxGeometry(0.044, 0.046, 0.185)), receiverMat, "upper-rec", [0, 0.026, 0.03], hitFlashMeshes);
    mesh(wg, geometry("dmr-lower", () => new THREE.BoxGeometry(0.042, 0.044, 0.158)), receiverMat, "lower-rec", [0, -0.01, 0.04], hitFlashMeshes);
    mesh(wg, geometry("dmr-magwell", () => new THREE.BoxGeometry(0.05, 0.05, 0.068)), receiverMat, "magwell", [0, -0.032, 0.104], hitFlashMeshes);
    mesh(wg, geometry("dmr-mlok", () => new THREE.CylinderGeometry(0.027, 0.029, 0.28, 8)), receiverMat, "mlok-handguard", [0, 0.025, 0.255], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-rail", () => new THREE.BoxGeometry(0.022, 0.01, 0.43)), gunmetalMat, "top-rail", [0, 0.054, 0.165], hitFlashMeshes);
    addPicatinnyTeeth(wg, 0.06, -0.03, 0.35, 10, 0.024);

    const grip = mesh(wg, geometry("dmr-grip", () => new THREE.BoxGeometry(0.032, 0.098, 0.042)), polymerMat, "pistol-grip", [0, -0.066, -0.016], hitFlashMeshes);
    grip.rotation.x = 0.26;

    boltMesh = mesh(wg, geometry("dmr-bolt", () => new THREE.BoxGeometry(0.011, 0.019, 0.058)), chromeSteelMat, "bolt-carrier", [-0.021, 0.026, 0.056], hitFlashMeshes);
    boltMesh.userData.restZ = 0.056;
    boltMesh.userData.openZ = 0.014;
    ejectionPort.position.set(-0.029, 0.028, 0.054);

    // OVERSIZED High-Readability Sniper Scope w/ Bright Glowing Cyan Objective Lens & FDE Rings!
    const scopeTube = mesh(wg, geometry("dmr-scp-t", () => new THREE.CylinderGeometry(0.022, 0.02, 0.26, 12)), polymerMat, "lpvo-tube", [0, 0.098, 0.082], hitFlashMeshes);
    scopeTube.rotation.x = Math.PI / 2;
    const scopeEye = mesh(wg, geometry("dmr-scp-e", () => new THREE.CylinderGeometry(0.027, 0.023, 0.05, 12)), polymerMat, "lpvo-ocular", [0, 0.098, -0.048], hitFlashMeshes);
    scopeEye.rotation.x = Math.PI / 2;
    const scopeBell = mesh(wg, geometry("dmr-scp-b", () => new THREE.CylinderGeometry(0.034, 0.023, 0.068, 12)), polymerMat, "lpvo-bell", [0, 0.098, 0.215], hitFlashMeshes);
    scopeBell.rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-scp-l", () => new THREE.CylinderGeometry(0.029, 0.029, 0.014, 12)), lensCyanMat, "lpvo-lens", [0, 0.098, 0.251], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-scp-ring", () => new THREE.CylinderGeometry(0.036, 0.036, 0.014, 12)), lensCyanMat, "lpvo-glow-collar", [0, 0.098, 0.236], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-tur-t", () => new THREE.CylinderGeometry(0.012, 0.012, 0.024, 8)), fdeMat, "elev-turret", [0, 0.124, 0.082], hitFlashMeshes);
    mesh(wg, geometry("dmr-mount", () => new THREE.BoxGeometry(0.028, 0.024, 0.125)), fdeMat, "cantilever-base", [0, 0.066, 0.082], hitFlashMeshes);

    // Extra-Long Bright Desert-Tan SOCOM Suppressor (unmistakable sniper silhouette from 75m!)
    const bar = mesh(wg, geometry("dmr-bar", () => new THREE.CylinderGeometry(0.013, 0.015, 0.09, 10)), gunmetalMat, "barrel", [0, 0.025, 0.415], hitFlashMeshes);
    bar.rotation.x = Math.PI / 2;
    const collar = mesh(wg, geometry("dmr-scol", () => new THREE.CylinderGeometry(0.03, 0.027, 0.026, 12)), gunmetalMat, "supp-collar", [0, 0.025, 0.462], hitFlashMeshes);
    collar.rotation.x = Math.PI / 2;
    const supp = mesh(wg, geometry("dmr-supp", () => new THREE.CylinderGeometry(0.028, 0.028, 0.205, 12)), fdeMat, "suppressor", [0, 0.025, 0.57], hitFlashMeshes);
    supp.rotation.x = Math.PI / 2;
    for (const sz of [0.515, 0.625]) {
      mesh(wg, geometry("dmr-sring", () => new THREE.CylinderGeometry(0.031, 0.031, 0.014, 12)), fdeDarkMat, "supp-ring", [0, 0.025, sz], hitFlashMeshes).rotation.x = Math.PI / 2;
    }
    muzzleMarker.position.set(0, 0.025, 0.68);

    // Toggleable Thin Precision Cyan Aim-Telegraph Laser Beam (activates during Scout's mark_prep!)
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    laserMat.userData.unitOwnedHighlight = true;
    aimLaserMesh = new THREE.Mesh(
      geometry("dmr-aim-laser", () => {
        const g = new THREE.CylinderGeometry(0.01, 0.01, 1, 5);
        g.rotateX(Math.PI / 2);
        g.translate(0, 0, 0.5);
        return g;
      }),
      laserMat
    );
    aimLaserMesh.name = "aim-laser-beam";
    aimLaserMesh.position.set(0, 0.03, 0.68);
    aimLaserMesh.scale.set(1, 1, 6.5);
    aimLaserMesh.visible = false;
    wg.add(aimLaserMesh);

    // Straight 20-Round DMR Steel Mag
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.048, 0.104);
    const dmrMag = mesh(magPivot, geometry("dmr-mag", () => new THREE.BoxGeometry(0.03, 0.105, 0.06)), gunmetalMat, "dmr-mag", [0, -0.048, 0.004], hitFlashMeshes);
    dmrMag.rotation.x = -0.08;
    mesh(magPivot, geometry("dmr-mag-p", () => new THREE.BoxGeometry(0.034, 0.016, 0.064)), polymerMat, "dmr-pad", [0, -0.102, 0.008], hitFlashMeshes).rotation.x = -0.08;
    wg.add(magPivot);

    anchors.gripPoint.set(0, -0.07, -0.015);
    anchors.foregripPoint.set(0, -0.005, 0.27);
    anchors.magwellPoint.set(0, -0.095, 0.108);
    anchors.boltCatchPoint.set(0.026, 0.016, 0.095);
  } else if (role === "support") {
    // =========================================================================
    // 3. M249 SAW Heavy Squad Machine Gun (Huge Box Receiver, Gleaming Gold Brass
    //    Linked Belt, Oversized 200-Rd Ammo Drum, Thick Shroud & Heavy Bipod!)
    // =========================================================================
    mesh(wg, geometry("saw-stk-bar", () => new THREE.BoxGeometry(0.052, 0.042, 0.195)), polymerMat, "saw-stock-top", [0, 0.018, -0.175], hitFlashMeshes);
    mesh(wg, geometry("saw-stk-pad", () => new THREE.BoxGeometry(0.058, 0.132, 0.038)), polymerMat, "saw-buttpad", [0, -0.016, -0.272], hitFlashMeshes);
    const rod = mesh(wg, geometry("saw-stk-rod", () => new THREE.CylinderGeometry(0.014, 0.014, 0.175, 8)), gunmetalMat, "saw-rod", [0, -0.048, -0.185], hitFlashMeshes);
    rod.rotation.x = Math.PI / 2 - 0.14;

    // Massive Stamped-Steel Heavy Receiver
    mesh(wg, geometry("saw-rec", () => new THREE.BoxGeometry(0.082, 0.088, 0.27)), receiverMat, "saw-receiver", [0, 0.018, 0.05], hitFlashMeshes);
    for (const s of [-1, 1]) {
      mesh(wg, geometry("saw-rec-rib", () => new THREE.BoxGeometry(0.011, 0.022, 0.235)), gunmetalMat, "rec-rib", [s * 0.044, 0.038, 0.05], hitFlashMeshes);
    }
    const grip = mesh(wg, geometry("saw-grip", () => new THREE.BoxGeometry(0.038, 0.106, 0.048)), polymerMat, "pistol-grip", [0, -0.07, -0.02], hitFlashMeshes);
    grip.rotation.x = 0.24;

    // HINGED TOP FEED TRAY COVER + Prominent ELCAN Optic!
    feedCoverPivot = new THREE.Group();
    feedCoverPivot.name = "saw-feed-cover";
    feedCoverPivot.position.set(0, 0.062, 0.16);
    mesh(feedCoverPivot, geometry("saw-cover", () => new THREE.BoxGeometry(0.08, 0.028, 0.2)), gunmetalMat, "feed-cover-lid", [0, 0.014, -0.098], hitFlashMeshes);
    mesh(feedCoverPivot, geometry("saw-elcan-b", () => new THREE.BoxGeometry(0.042, 0.02, 0.096)), receiverMat, "elcan-mount", [0, 0.036, -0.095], hitFlashMeshes);
    mesh(feedCoverPivot, geometry("saw-elcan-t", () => new THREE.CylinderGeometry(0.026, 0.024, 0.105, 12)), fdeMat, "elcan-tube", [0, 0.062, -0.095], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(feedCoverPivot, geometry("saw-elcan-l", () => new THREE.CylinderGeometry(0.021, 0.021, 0.014, 12)), lensRedMat, "elcan-lens", [0, 0.062, -0.04], hitFlashMeshes).rotation.x = Math.PI / 2;
    wg.add(feedCoverPivot);

    boltMesh = mesh(wg, geometry("saw-ch", () => new THREE.BoxGeometry(0.034, 0.026, 0.038)), chromeSteelMat, "saw-bolt", [-0.052, 0.022, 0.065], hitFlashMeshes);
    boltMesh.userData.restZ = 0.065;
    boltMesh.userData.openZ = -0.018;
    ejectionPort.position.set(-0.052, 0.012, 0.095);

    // Chunky Perforated Heat-Shield Barrel Shroud + Heavy Barrel + Bold Compensator!
    mesh(wg, geometry("saw-shroud", () => new THREE.CylinderGeometry(0.036, 0.038, 0.255, 12)), gunmetalMat, "heat-shield", [0, 0.034, 0.295], hitFlashMeshes).rotation.x = Math.PI / 2;
    for (let k = 0; k < 5; k++) {
      mesh(wg, geometry("saw-hrib", () => new THREE.CylinderGeometry(0.041, 0.041, 0.015, 10)), receiverMat, "shroud-rib", [0, 0.034, 0.195 + k * 0.046], hitFlashMeshes).rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("saw-hand", () => new THREE.BoxGeometry(0.068, 0.04, 0.2)), polymerMat, "saw-handguard", [0, -0.016, 0.28], hitFlashMeshes);
    const bar = mesh(wg, geometry("saw-bar", () => new THREE.CylinderGeometry(0.018, 0.021, 0.23, 10)), gunmetalMat, "saw-barrel", [0, 0.036, 0.495], hitFlashMeshes);
    bar.rotation.x = Math.PI / 2;
    const comp = mesh(wg, geometry("saw-comp", () => new THREE.CylinderGeometry(0.026, 0.022, 0.068, 8)), receiverMat, "saw-hider", [0, 0.036, 0.625], hitFlashMeshes);
    comp.rotation.x = Math.PI / 2;
    mesh(wg, geometry("saw-comp-band", () => new THREE.CylinderGeometry(0.028, 0.028, 0.016, 8)), lensRedMat, "saw-muzzle-ring", [0, 0.036, 0.618], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(wg, geometry("saw-fs", () => new THREE.BoxGeometry(0.026, 0.052, 0.028)), gunmetalMat, "front-sight", [0, 0.072, 0.47], hitFlashMeshes);
    muzzleMarker.position.set(0, 0.036, 0.665);

    // Oversized 200-Round Olive & Gold Box Drum + Gleaming Golden Brass Ammo Belt!
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.028, 0.115);
    mesh(magPivot, geometry("saw-box", () => new THREE.BoxGeometry(0.118, 0.155, 0.135)), oliveBoxMat, "saw-ammo-box", [0.014, -0.076, 0], hitFlashMeshes);
    mesh(magPivot, geometry("saw-box-rib", () => new THREE.BoxGeometry(0.124, 0.036, 0.14)), brassMat, "saw-box-stripe", [0.014, -0.065, 0], hitFlashMeshes);
    mesh(magPivot, geometry("saw-box-cap", () => new THREE.BoxGeometry(0.12, 0.02, 0.138)), polymerMat, "saw-box-lid", [0.014, -0.004, 0], hitFlashMeshes);
    wg.add(magPivot);

    ammoBeltMesh = new THREE.Group();
    ammoBeltMesh.name = "saw-ammo-belt";
    for (let k = 0; k < 6; k++) {
      const rx = 0.064 - k * 0.003;
      const ry = -0.032 + k * 0.016;
      const rz = 0.095 + (k % 2) * 0.005;
      const casing = mesh(ammoBeltMesh, geometry("saw-rnd", () => new THREE.CylinderGeometry(0.01, 0.0105, 0.044, 6)), brassMat, "brass-case", [rx, ry, rz], hitFlashMeshes);
      casing.rotation.x = Math.PI / 2;
      const tip = mesh(ammoBeltMesh, geometry("saw-tip", () => new THREE.ConeGeometry(0.009, 0.022, 6)), copperMat, "copper-tip", [rx, ry, rz + 0.031], hitFlashMeshes);
      tip.rotation.x = Math.PI / 2;
    }
    wg.add(ammoBeltMesh);

    // Bold Folding Heavy Steel Bipod (clearly visible when deployed into firing brace!)
    bipodPivot = new THREE.Group();
    bipodPivot.name = "weapon-bipod";
    bipodPivot.position.set(0, -0.026, 0.39);
    for (const s of [-1, 1]) {
      const leg = mesh(bipodPivot, geometry("saw-bip-leg", () => new THREE.CylinderGeometry(0.014, 0.016, 0.275, 7)), chromeSteelMat, "bipod-leg", [s * 0.074, -0.125, 0], hitFlashMeshes);
      leg.rotation.z = s * 0.36;
      mesh(bipodPivot, geometry("saw-bip-ft", () => new THREE.BoxGeometry(0.038, 0.02, 0.052)), polymerMat, "bipod-foot", [s * 0.125, -0.25, 0.005], hitFlashMeshes);
    }
    bipodPivot.rotation.x = 1.48;
    wg.add(bipodPivot);

    anchors.gripPoint.set(0, -0.072, -0.016);
    anchors.foregripPoint.set(0.01, -0.028, 0.275);
    anchors.magwellPoint.set(0.028, -0.105, 0.115);
    anchors.boltCatchPoint.set(0.024, 0.092, 0.075);
  } else {
    // =========================================================================
    // 4. H&K M320 Heavy Wide-Bore 40mm Foam Control Launcher (Short & Chunky
    //    Glowing Cyan Tube + White-Silver Breech + Swing-Out Canister Barrel!)
    // =========================================================================
    for (const sy of [-0.014, 0.03]) {
      const wire = mesh(wg, geometry("m320-wire", () => new THREE.CylinderGeometry(0.01, 0.01, 0.17, 7)), chromeSteelMat, "stock-wire", [0, sy, -0.135], hitFlashMeshes);
      wire.rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("m320-pad", () => new THREE.BoxGeometry(0.052, 0.118, 0.03)), polymerMat, "m320-buttpad", [0, 0.004, -0.224], hitFlashMeshes);

    mesh(wg, geometry("m320-breech", () => new THREE.BoxGeometry(0.078, 0.09, 0.125)), chromeSteelMat, "m320-receiver", [0, 0.02, 0.008], hitFlashMeshes);
    const grip = mesh(wg, geometry("m320-grip", () => new THREE.BoxGeometry(0.036, 0.102, 0.046)), polymerMat, "pistol-grip", [0, -0.066, -0.014], hitFlashMeshes);
    grip.rotation.x = 0.22;
    mesh(wg, geometry("m320-sight", () => new THREE.BoxGeometry(0.018, 0.078, 0.04)), gunmetalMat, "ladder-sight", [0.048, 0.072, 0.042], hitFlashMeshes);

    // WIDE-BORE SIDE-SWING 40MM BARREL ASSEMBLY w/ Bright Glowing Cyan Jacket!
    barrelSwingPivot = new THREE.Group();
    barrelSwingPivot.name = "m320-barrel-swing";
    barrelSwingPivot.position.set(0.042, 0.026, 0.245);

    const tube = mesh(barrelSwingPivot, geometry("m320-tube", () => new THREE.CylinderGeometry(0.045, 0.047, 0.285, 14)), gunmetalMat, "m320-barrel", [-0.042, 0, -0.045], hitFlashMeshes);
    tube.rotation.x = Math.PI / 2;
    // Wide flared launcher muzzle rim
    mesh(barrelSwingPivot, geometry("m320-crown", () => new THREE.CylinderGeometry(0.054, 0.048, 0.034, 14)), receiverMat, "m320-crown", [-0.042, 0, 0.098], hitFlashMeshes).rotation.x = Math.PI / 2;
    // Prominent Glowing Cyan Pressurized Foam Barrel Collar (reads immediately as Control Launcher!)
    const jacket = mesh(barrelSwingPivot, geometry("m320-jack", () => new THREE.CylinderGeometry(0.052, 0.052, 0.115, 14)), foamCyanMat, "foam-ring", [-0.042, 0, 0.008], hitFlashMeshes);
    jacket.rotation.x = Math.PI / 2;
    mesh(barrelSwingPivot, geometry("m320-fore", () => new THREE.BoxGeometry(0.06, 0.036, 0.165)), polymerMat, "m320-forend", [-0.042, -0.05, -0.055], hitFlashMeshes);
    const fg = mesh(barrelSwingPivot, geometry("m320-fg", () => new THREE.CylinderGeometry(0.018, 0.016, 0.082, 8)), polymerMat, "m320-fgrip", [-0.042, -0.088, -0.02], hitFlashMeshes);
    fg.rotation.x = -0.1;

    canisterMesh = new THREE.Group();
    canisterMesh.name = "foam-canister";
    canisterMesh.position.set(-0.042, 0, -0.155);
    mesh(canisterMesh, geometry("m320-can-b", () => new THREE.CylinderGeometry(0.034, 0.035, 0.054, 10)), chromeSteelMat, "can-base", [0, 0, -0.018], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(canisterMesh, geometry("m320-can-n", () => new THREE.SphereGeometry(0.034, 10, 8)), foamCyanMat, "can-nose", [0, 0, 0.018], hitFlashMeshes);
    barrelSwingPivot.add(canisterMesh);
    wg.add(barrelSwingPivot);

    muzzleMarker.position.set(0, 0.026, 0.365);
    ejectionPort.position.set(-0.048, 0.026, 0.06);

    anchors.gripPoint.set(0, -0.068, -0.014);
    anchors.foregripPoint.set(0, -0.072, 0.22);
    anchors.magwellPoint.set(0.062, 0.015, 0.085);
    anchors.boltCatchPoint.set(0.048, 0.026, 0.16);
  }

  wg.add(muzzleMarker, ejectionPort);

  // Apply Heroic Wide-Camera Scale uniformly to mesh + exact IK hand anchors!
  const [sx, sy, sz] = WEAPON_HERO_SCALE[role] || [1.35, 1.35, 1.35];
  wg.scale.set(sx, sy, sz);
  const scaleAnchor = (v) => v.set(v.x * sx, v.y * sy, v.z * sz);
  scaleAnchor(anchors.gripPoint);
  scaleAnchor(anchors.foregripPoint);
  scaleAnchor(anchors.magwellPoint);
  scaleAnchor(anchors.boltCatchPoint);

  return {
    weaponGroup: wg,
    muzzleMarker,
    ejectionPort,
    magPivot,
    boltMesh,
    feedCoverPivot,
    ammoBeltMesh,
    barrelSwingPivot,
    canisterMesh,
    bipodPivot,
    aimLaserMesh,
    anchors
  };
}
