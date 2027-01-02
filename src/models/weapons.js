import * as THREE from "three";
import { geometry, flatMat, mesh } from "./shared.js";

// High-Readability Low-Poly PBR 3D Firearms & Launchers (Exact Original Designs, Uniformly -15% Smaller!)
//   - Scout   (MK12 Recon DMR)    : Long precision DMR, glowing-cyan LPVO optic, desert-tan suppressor + cyan laser
//   - Rifle   (M4A1 Compact)      : Mid-length carbine, sand-FDE RIS II quad-rail, EOTech holo sight, curved tan PMAG
//   - Support (M249 SAW LMG)      : Heavy squad machine gun, olive/gold 200-rd drum, gleaming brass belt, folding bipod
//   - Medic   (H&K MP7A1 Compact SMG/PDW): Compact small submachine gun, collapsible stock, micro red-dot, 32-rd stick mag

const WEAPON_HERO_SCALE = Object.freeze({
  scout: [1.105, 1.122, 1.258],   // Original [1.30, 1.32, 1.48] x 0.85
  rifle: [1.173, 1.173, 1.088],   // Original [1.38, 1.38, 1.28] x 0.85
  support: [1.275, 1.258, 1.224], // Original [1.50, 1.48, 1.44] x 0.85
  medic: [1.04, 1.04, 0.94]       // Sleek compact small SMG / PDW for 68W Combat Medic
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
    anchors.foregripPoint.set(0, -0.018, 0.175);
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
    anchors.foregripPoint.set(0, -0.005, 0.175);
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
    anchors.foregripPoint.set(0.01, -0.024, 0.170);
    anchors.magwellPoint.set(0.028, -0.105, 0.115);
    anchors.boltCatchPoint.set(0.024, 0.092, 0.075);
  } else {
    // =========================================================================
    // 4. H&K MP7A1 Compact Submachine Gun / PDW (Realistic Small Self-Defense SMG
    //    for 68W Combat Medic: Twin-Rod Retractable Stock, Micro Red-Dot Reflex Sight,
    //    Short Fluted Barrel, Folding Stubby Foregrip & 32-Rd Extended Stick Mag!)
    // =========================================================================
    // Twin retractable steel stock rods + slim compact rubber buttpad
    for (const sx of [-0.02, 0.02]) {
      const railRod = mesh(wg, geometry("mp7-rod", () => new THREE.CylinderGeometry(0.0065, 0.0065, 0.145, 7)), gunmetalMat, "mp7-stock-rod", [sx, 0.012, -0.118], hitFlashMeshes);
      railRod.rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("mp7-pad", () => new THREE.BoxGeometry(0.044, 0.096, 0.022)), polymerMat, "mp7-buttpad", [0, -0.004, -0.194], hitFlashMeshes);

    // Compact Polymer-Steel MP7 PDW Receiver + Full Top Picatinny Rail
    mesh(wg, geometry("mp7-rec", () => new THREE.BoxGeometry(0.046, 0.068, 0.245)), receiverMat, "mp7-receiver", [0, 0.018, 0.065], hitFlashMeshes);
    mesh(wg, geometry("mp7-rec-side", () => new THREE.BoxGeometry(0.052, 0.028, 0.165)), polymerMat, "mp7-shroud", [0, 0.002, 0.088], hitFlashMeshes);
    mesh(wg, geometry("mp7-rail", () => new THREE.BoxGeometry(0.022, 0.01, 0.235)), gunmetalMat, "mp7-top-rail", [0, 0.056, 0.068], hitFlashMeshes);
    addPicatinnyTeeth(wg, 0.062, -0.04, 0.175, 7, 0.024);

    // Crisp Micro Red-Dot Reflex Optic (Aimpoint T2 / Micro style) + Flip-up Irons
    mesh(wg, geometry("mp7-opt-m", () => new THREE.BoxGeometry(0.026, 0.018, 0.046)), polymerMat, "mp7-optic-mount", [0, 0.069, 0.048], hitFlashMeshes);
    const optTube = mesh(wg, geometry("mp7-opt-t", () => new THREE.CylinderGeometry(0.016, 0.016, 0.052, 10)), receiverMat, "mp7-optic-tube", [0, 0.088, 0.048], hitFlashMeshes);
    optTube.rotation.x = Math.PI / 2;
    const optLens = mesh(wg, geometry("mp7-opt-l", () => new THREE.CylinderGeometry(0.012, 0.012, 0.01, 10)), lensRedMat, "mp7-optic-lens", [0, 0.088, 0.072], hitFlashMeshes);
    optLens.rotation.x = Math.PI / 2;
    mesh(wg, geometry("mp7-fs", () => new THREE.BoxGeometry(0.016, 0.022, 0.016)), gunmetalMat, "mp7-front-sight", [0, 0.068, 0.175], hitFlashMeshes);

    // Rear T-Handle Charging Latch & Working Side Bolt Carrier
    boltMesh = mesh(wg, geometry("mp7-bolt", () => new THREE.BoxGeometry(0.01, 0.018, 0.046)), chromeSteelMat, "mp7-bolt", [-0.024, 0.028, 0.055], hitFlashMeshes);
    boltMesh.userData.restZ = 0.055;
    boltMesh.userData.openZ = 0.015;
    ejectionPort.position.set(-0.028, 0.028, 0.052);

    // Compact Barrel + Short 4-Prong Flash Hider
    const smgBar = mesh(wg, geometry("mp7-bar", () => new THREE.CylinderGeometry(0.011, 0.012, 0.095, 10)), gunmetalMat, "mp7-barrel", [0, 0.02, 0.222], hitFlashMeshes);
    smgBar.rotation.x = Math.PI / 2;
    const smgFh = mesh(wg, geometry("mp7-fh", () => new THREE.CylinderGeometry(0.0145, 0.013, 0.036, 8)), receiverMat, "mp7-flashhider", [0, 0.02, 0.278], hitFlashMeshes);
    smgFh.rotation.x = Math.PI / 2;

    // Ergonomic Pistol Grip + Folding Stubby Vertical Foregrip (signature MP7 silhouette!)
    const grip = mesh(wg, geometry("mp7-grip", () => new THREE.BoxGeometry(0.032, 0.096, 0.044)), polymerMat, "mp7-pistol-grip", [0, -0.056, 0.018], hitFlashMeshes);
    grip.rotation.x = 0.14;
    mesh(wg, geometry("mp7-tguard", () => new THREE.BoxGeometry(0.014, 0.028, 0.052)), polymerMat, "mp7-triggerguard", [0, -0.028, 0.068], hitFlashMeshes);
    const vfg = mesh(wg, geometry("mp7-vfg", () => new THREE.CylinderGeometry(0.0135, 0.015, 0.088, 8)), polymerMat, "mp7-foregrip", [0, -0.054, 0.156], hitFlashMeshes);
    vfg.rotation.x = -0.08;

    // Extended 32-Round Slim SMG Stick Magazine seated through pistol grip!
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.092, 0.026);
    const smgMag = mesh(magPivot, geometry("mp7-mag", () => new THREE.BoxGeometry(0.022, 0.118, 0.032)), gunmetalMat, "mp7-stick-mag", [0, -0.052, 0.008], hitFlashMeshes);
    smgMag.rotation.x = 0.14;
    mesh(magPivot, geometry("mp7-mag-pad", () => new THREE.BoxGeometry(0.026, 0.014, 0.036)), polymerMat, "mp7-mag-pad", [0, -0.11, 0.016], hitFlashMeshes).rotation.x = 0.14;
    wg.add(magPivot);

    muzzleMarker.position.set(0, 0.02, 0.30);

    anchors.gripPoint.set(0, -0.062, 0.016);
    anchors.foregripPoint.set(0, -0.054, 0.156);
    anchors.magwellPoint.set(0, -0.11, 0.032);
    anchors.boltCatchPoint.set(0.026, 0.028, 0.055);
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
