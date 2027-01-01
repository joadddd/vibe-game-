import * as THREE from "three";
import { geometry, flatMat, mesh } from "./shared.js";

// High-Detail Low-Poly PBR Real-World 3D Firearms & Launchers!
// Built from real-world 3D modeling specs:
//   - Anodized dark charcoal aluminum receivers (roughness 0.44, metalness 0.42)
//   - Machined steel barrels/bolts (roughness 0.28, metalness 0.68)
//   - Stippled matte composite polymer furniture (roughness 0.68, metalness 0.06)
//   - Desert FDE anodized handguards/suppressors (0xb39a74)
//   - 12-14 sided optics with concave anti-reflective lenses, Picatinny rail teeth, M-LOK vents,
//     brass bullet tips on M249 linked belt, flashlight lenses, laser PEQ-15 & working moving parts!

export function buildRealisticWeapon(role, accentMat, hitFlashMeshes) {
  const wg = new THREE.Group();
  wg.name = "realistic-weapon-" + role;

  const receiverMat = flatMat("wep-anodized", 0x2b313a, { roughness: 0.45, metalness: 0.4 });
  const gunmetalMat = flatMat("wep-steel", 0x454e5c, { roughness: 0.34, metalness: 0.58 });
  const chromeSteelMat = flatMat("wep-bolt", 0xa8b5c4, { roughness: 0.22, metalness: 0.78 });
  const fdeMat = flatMat("wep-fde", 0xb39a74, { roughness: 0.56, metalness: 0.12 });
  const fdeDarkMat = flatMat("wep-fde-d", 0x8c7453, { roughness: 0.64, metalness: 0.08 });
  const polymerMat = flatMat("wep-poly", 0x1e2228, { roughness: 0.7, metalness: 0.05 });
  const brassMat = flatMat("wep-brass", 0xe0b341, { roughness: 0.26, metalness: 0.72 });
  const copperMat = flatMat("wep-copper", 0xc96c35, { roughness: 0.28, metalness: 0.68 });
  const oliveBoxMat = flatMat("wep-sawbox", 0x4a5e44, { roughness: 0.62, metalness: 0.08 });
  const lensCyanMat = flatMat("wep-lens-c", 0x38bdf8, { roughness: 0.1, metalness: 0.2, emissive: 0x0284c7, emissiveIntensity: 0.55 });
  const lensRedMat = flatMat("wep-lens-r", 0xf43f5e, { roughness: 0.12, metalness: 0.2, emissive: 0xbe123c, emissiveIntensity: 0.45 });
  const flashLightMat = flatMat("wep-torch", 0xfef9c3, { roughness: 0.1, emissive: 0xfde047, emissiveIntensity: 0.65 });
  const foamCyanMat = flatMat("wep-foam-can", 0x22d3ee, { roughness: 0.2, metalness: 0.15, emissive: 0x0891b2, emissiveIntensity: 0.42 });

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
    // 1. M4A1 / MK18 Mod 1 SOPMOD Block II (RIS II FDE, Crane Stock, EOTech EXPS3,
    //    AN/PEQ-15 Laser, SureFire Scout Light, Ribbed Windowed PMAG!)
    // =========================================================================
    // Buffer tube + Castle Nut + Crane SOPMOD Stock (dual waterproof battery cheek tubes!)
    const buf = mesh(wg, geometry("m4-buf", () => new THREE.CylinderGeometry(0.017, 0.017, 0.175, 10)), gunmetalMat, "buffer-tube", [0, 0.025, -0.145], hitFlashMeshes);
    buf.rotation.x = Math.PI / 2;
    mesh(wg, geometry("m4-cnut", () => new THREE.CylinderGeometry(0.023, 0.023, 0.018, 8)), polymerMat, "castle-nut", [0, 0.025, -0.068], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(wg, geometry("m4-stk-body", () => new THREE.BoxGeometry(0.034, 0.088, 0.135)), fdeMat, "sopmod-stock", [0, -0.004, -0.205], hitFlashMeshes);
    for (const s of [-1, 1]) {
      const cheek = mesh(wg, geometry("m4-cheek", () => new THREE.CylinderGeometry(0.0155, 0.0175, 0.13, 8)), fdeMat, "cheek-tube", [s * 0.022, 0.017, -0.198], hitFlashMeshes);
      cheek.rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("m4-pad", () => new THREE.BoxGeometry(0.044, 0.108, 0.02)), polymerMat, "buttpad", [0, -0.006, -0.276], hitFlashMeshes);
    // Sling QD swivel loop on stock
    mesh(wg, geometry("m4-qd", () => new THREE.BoxGeometry(0.052, 0.016, 0.018)), gunmetalMat, "sling-qd", [0, -0.035, -0.235], hitFlashMeshes);

    // Forged Upper & Lower Receivers + Flared Magwell + Brass Deflector + Forward Assist!
    mesh(wg, geometry("m4-upper", () => new THREE.BoxGeometry(0.042, 0.044, 0.178)), receiverMat, "upper-rec", [0, 0.028, 0.028], hitFlashMeshes);
    mesh(wg, geometry("m4-lower", () => new THREE.BoxGeometry(0.04, 0.042, 0.155)), receiverMat, "lower-rec", [0, -0.01, 0.038], hitFlashMeshes);
    mesh(wg, geometry("m4-magwell", () => new THREE.BoxGeometry(0.048, 0.05, 0.068)), receiverMat, "magwell", [0, -0.034, 0.104], hitFlashMeshes);
    mesh(wg, geometry("m4-rail-base", () => new THREE.BoxGeometry(0.022, 0.009, 0.375)), gunmetalMat, "top-rail", [0, 0.052, 0.132], hitFlashMeshes);
    addPicatinnyTeeth(wg, 0.058, -0.035, 0.305, 11, 0.024);

    // Charging handle + Brass Deflector wedge + Forward Assist cylinder on right side (-X)
    mesh(wg, geometry("m4-ch", () => new THREE.BoxGeometry(0.046, 0.012, 0.022)), gunmetalMat, "charging-handle", [0, 0.044, -0.064], hitFlashMeshes);
    mesh(wg, geometry("m4-deflect", () => new THREE.BoxGeometry(0.016, 0.02, 0.022)), receiverMat, "brass-deflector", [-0.025, 0.03, 0.012], hitFlashMeshes);
    const fa = mesh(wg, geometry("m4-fa", () => new THREE.CylinderGeometry(0.008, 0.01, 0.034, 6)), gunmetalMat, "forward-assist", [-0.026, 0.018, -0.022], hitFlashMeshes);
    fa.rotation.z = Math.PI / 2;
    fa.rotation.y = 0.45;

    // Ergonomic BCM Pistol Grip + Enhanced Trigger Guard + Curved Trigger
    const grip = mesh(wg, geometry("m4-grip", () => new THREE.BoxGeometry(0.032, 0.098, 0.042)), polymerMat, "pistol-grip", [0, -0.068, -0.016], hitFlashMeshes);
    grip.rotation.x = 0.28;
    mesh(wg, geometry("m4-tguard", () => new THREE.BoxGeometry(0.018, 0.008, 0.058)), receiverMat, "trigger-guard", [0, -0.056, 0.042], hitFlashMeshes);
    mesh(wg, geometry("m4-trig", () => new THREE.BoxGeometry(0.008, 0.024, 0.008)), chromeSteelMat, "trigger", [0, -0.038, 0.038], hitFlashMeshes).rotation.x = 0.25;

    // Reciprocating Chrome-Steel Bolt Carrier inside right-side ejection port!
    boltMesh = mesh(wg, geometry("m4-bolt", () => new THREE.BoxGeometry(0.009, 0.019, 0.058)), chromeSteelMat, "bolt-carrier", [-0.02, 0.028, 0.058], hitFlashMeshes);
    boltMesh.userData.restZ = 0.058;
    boltMesh.userData.openZ = 0.014;
    ejectionPort.position.set(-0.028, 0.03, 0.055);

    // Daniel Defense RIS II Quad-Rail Handguard (Layered FDE bronze-tan + recessed rail grooves!)
    mesh(wg, geometry("m4-ris", () => new THREE.BoxGeometry(0.048, 0.05, 0.22)), fdeMat, "ris-handguard", [0, 0.024, 0.224], hitFlashMeshes);
    for (const s of [-1, 1]) {
      mesh(wg, geometry("m4-srail", () => new THREE.BoxGeometry(0.009, 0.018, 0.21)), fdeDarkMat, "side-rail", [s * 0.027, 0.024, 0.224], hitFlashMeshes);
    }
    // SureFire M600 Scout Flashlight mounted on right side rail (-X) with glowing glass lens!
    const torch = mesh(wg, geometry("m4-torch", () => new THREE.CylinderGeometry(0.012, 0.01, 0.088, 9)), polymerMat, "scout-light", [-0.036, 0.028, 0.282], hitFlashMeshes);
    torch.rotation.x = Math.PI / 2;
    mesh(wg, geometry("m4-tlens", () => new THREE.CylinderGeometry(0.01, 0.01, 0.008, 9)), flashLightMat, "torch-lens", [-0.036, 0.028, 0.328], hitFlashMeshes).rotation.x = Math.PI / 2;

    // Angled Foregrip + AN/PEQ-15 Tactical Laser Box on front top rail
    const fg = mesh(wg, geometry("m4-fg", () => new THREE.CylinderGeometry(0.014, 0.012, 0.064, 7)), polymerMat, "foregrip", [0, -0.03, 0.245], hitFlashMeshes);
    fg.rotation.x = -0.15;
    mesh(wg, geometry("m4-peq", () => new THREE.BoxGeometry(0.04, 0.02, 0.068)), fdeDarkMat, "peq15", [0, 0.068, 0.285], hitFlashMeshes);
    mesh(wg, geometry("m4-peq-l", () => new THREE.CylinderGeometry(0.006, 0.006, 0.01, 6)), lensRedMat, "peq-emitter", [0.01, 0.068, 0.321], hitFlashMeshes).rotation.x = Math.PI / 2;

    // Detailed EOTech EXPS3 Holographic Sight (Outer protective hood + recessed glowing reticle lens + QD base!)
    mesh(wg, geometry("m4-eo-base", () => new THREE.BoxGeometry(0.038, 0.018, 0.072)), gunmetalMat, "eotech-base", [0, 0.062, 0.052], hitFlashMeshes);
    mesh(wg, geometry("m4-eo-hood", () => new THREE.BoxGeometry(0.046, 0.042, 0.058)), polymerMat, "eotech-hood", [0, 0.088, 0.052], hitFlashMeshes);
    mesh(wg, geometry("m4-eo-lens", () => new THREE.BoxGeometry(0.032, 0.028, 0.062)), lensRedMat, "eotech-lens", [0, 0.088, 0.052], hitFlashMeshes);
    // Flip-up Iron Sights (Rear + Front backup sights!)
    mesh(wg, geometry("m4-buis-r", () => new THREE.BoxGeometry(0.024, 0.018, 0.022)), gunmetalMat, "rear-buis", [0, 0.064, -0.03], hitFlashMeshes);
    mesh(wg, geometry("m4-buis-f", () => new THREE.BoxGeometry(0.02, 0.026, 0.018)), gunmetalMat, "front-buis", [0, 0.068, 0.328], hitFlashMeshes);

    // 10.3"-14.5" Stepped Steel Barrel + Gas Block + Slotted A2 Birdcage Flash Hider
    const barrel = mesh(wg, geometry("m4-bar", () => new THREE.CylinderGeometry(0.011, 0.013, 0.14, 10)), gunmetalMat, "barrel", [0, 0.024, 0.368], hitFlashMeshes);
    barrel.rotation.x = Math.PI / 2;
    const hider = mesh(wg, geometry("m4-hider", () => new THREE.CylinderGeometry(0.0155, 0.014, 0.052, 8)), receiverMat, "flash-hider", [0, 0.024, 0.45], hitFlashMeshes);
    hider.rotation.x = Math.PI / 2;
    muzzleMarker.position.set(0, 0.024, 0.482);

    // Removable Curved 30-Round Windowed PMAG (angled 6 deg forward, showing gleaming brass cartridges inside window!)
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.052, 0.104);
    const magTop = mesh(magPivot, geometry("m4-mag-t", () => new THREE.BoxGeometry(0.027, 0.065, 0.054)), fdeDarkMat, "mag-top", [0, -0.026, 0.002], hitFlashMeshes);
    magTop.rotation.x = -0.1;
    const magBot = mesh(magPivot, geometry("m4-mag-b", () => new THREE.BoxGeometry(0.027, 0.068, 0.054)), fdeMat, "mag-bot", [0, -0.084, 0.014], hitFlashMeshes);
    magBot.rotation.x = -0.24;
    // Brass cartridge peek window on side of PMAG + rubberized baseplate!
    mesh(magPivot, geometry("m4-mag-win", () => new THREE.BoxGeometry(0.029, 0.036, 0.016)), brassMat, "mag-window", [0, -0.075, 0.014], hitFlashMeshes).rotation.x = -0.24;
    mesh(magPivot, geometry("m4-mag-pad", () => new THREE.BoxGeometry(0.031, 0.014, 0.058)), polymerMat, "mag-floorplate", [0, -0.12, 0.022], hitFlashMeshes).rotation.x = -0.24;
    wg.add(magPivot);

    anchors.gripPoint.set(0, -0.072, -0.014);
    anchors.foregripPoint.set(0, -0.022, 0.245);
    anchors.magwellPoint.set(0, -0.105, 0.108);
    anchors.boltCatchPoint.set(0.028, 0.016, 0.095);
  } else if (role === "scout") {
    // =========================================================================
    // 2. MK12 Mod 1 Recon DMR (12-Sided LPVO Scope w/ Turrets & Sunshade,
    //    Ventilated M-LOK Rail, Canted Red-Dot, Ribbed SureFire SOCOM Suppressor!)
    // =========================================================================
    const buf = mesh(wg, geometry("dmr-buf", () => new THREE.CylinderGeometry(0.017, 0.017, 0.18, 10)), gunmetalMat, "buffer-tube", [0, 0.024, -0.15], hitFlashMeshes);
    buf.rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-stk-t", () => new THREE.BoxGeometry(0.036, 0.038, 0.148)), fdeDarkMat, "stk-top", [0, 0.022, -0.2], hitFlashMeshes);
    mesh(wg, geometry("dmr-stk-b", () => new THREE.BoxGeometry(0.034, 0.076, 0.034)), polymerMat, "stk-butt", [0, -0.014, -0.264], hitFlashMeshes);
    const strut = mesh(wg, geometry("dmr-strut", () => new THREE.BoxGeometry(0.022, 0.022, 0.142)), fdeDarkMat, "stk-strut", [0, -0.032, -0.195], hitFlashMeshes);
    strut.rotation.x = -0.24;

    // Forged Receiver + Octagonal Ventilated M-LOK Free-Float Handguard
    mesh(wg, geometry("dmr-upper", () => new THREE.BoxGeometry(0.04, 0.042, 0.18)), receiverMat, "upper-rec", [0, 0.026, 0.03], hitFlashMeshes);
    mesh(wg, geometry("dmr-lower", () => new THREE.BoxGeometry(0.038, 0.04, 0.155)), receiverMat, "lower-rec", [0, -0.01, 0.04], hitFlashMeshes);
    mesh(wg, geometry("dmr-magwell", () => new THREE.BoxGeometry(0.046, 0.046, 0.064)), receiverMat, "magwell", [0, -0.032, 0.104], hitFlashMeshes);
    mesh(wg, geometry("dmr-mlok", () => new THREE.CylinderGeometry(0.024, 0.026, 0.26, 8)), receiverMat, "mlok-handguard", [0, 0.025, 0.245], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-rail", () => new THREE.BoxGeometry(0.02, 0.008, 0.41)), gunmetalMat, "top-rail", [0, 0.05, 0.158], hitFlashMeshes);
    addPicatinnyTeeth(wg, 0.056, -0.03, 0.34, 12, 0.022);

    // M-LOK side vent contrast strips + low-profile handstop
    for (const s of [-1, 1]) {
      for (let v = 0; v < 4; v++) {
        mesh(wg, geometry("dmr-vent", () => new THREE.BoxGeometry(0.006, 0.009, 0.032)), gunmetalMat, "mlok-slot", [s * 0.024, 0.025, 0.155 + v * 0.052], hitFlashMeshes);
      }
    }
    mesh(wg, geometry("dmr-hstop", () => new THREE.BoxGeometry(0.024, 0.026, 0.048)), polymerMat, "handstop", [0, -0.008, 0.275], hitFlashMeshes);

    const grip = mesh(wg, geometry("dmr-grip", () => new THREE.BoxGeometry(0.03, 0.095, 0.04)), polymerMat, "pistol-grip", [0, -0.066, -0.016], hitFlashMeshes);
    grip.rotation.x = 0.26;

    // Reciprocating Chrome-Steel Bolt
    boltMesh = mesh(wg, geometry("dmr-bolt", () => new THREE.BoxGeometry(0.009, 0.017, 0.056)), chromeSteelMat, "bolt-carrier", [-0.019, 0.026, 0.056], hitFlashMeshes);
    boltMesh.userData.restZ = 0.056;
    boltMesh.userData.openZ = 0.014;
    ejectionPort.position.set(-0.027, 0.028, 0.054);

    // 12-Sided Precision LPVO 1-6x Recon Scope w/ Cantilever Mount, Windage/Elevation Turrets & Glowing Objective Lens!
    const scopeTube = mesh(wg, geometry("dmr-scp-t", () => new THREE.CylinderGeometry(0.017, 0.0155, 0.22, 12)), polymerMat, "lpvo-tube", [0, 0.086, 0.068], hitFlashMeshes);
    scopeTube.rotation.x = Math.PI / 2;
    const scopeEye = mesh(wg, geometry("dmr-scp-e", () => new THREE.CylinderGeometry(0.021, 0.018, 0.042, 12)), polymerMat, "lpvo-ocular", [0, 0.086, -0.042], hitFlashMeshes);
    scopeEye.rotation.x = Math.PI / 2;
    const scopeBell = mesh(wg, geometry("dmr-scp-b", () => new THREE.CylinderGeometry(0.024, 0.018, 0.052, 12)), polymerMat, "lpvo-bell", [0, 0.086, 0.186], hitFlashMeshes);
    scopeBell.rotation.x = Math.PI / 2;
    mesh(wg, geometry("dmr-scp-l", () => new THREE.CylinderGeometry(0.02, 0.02, 0.01, 12)), lensCyanMat, "lpvo-lens", [0, 0.086, 0.213], hitFlashMeshes).rotation.x = Math.PI / 2;
    // Elevation & windage adjustment turrets!
    mesh(wg, geometry("dmr-tur-t", () => new THREE.CylinderGeometry(0.009, 0.009, 0.018, 8)), fdeMat, "elev-turret", [0, 0.106, 0.072], hitFlashMeshes);
    mesh(wg, geometry("dmr-tur-s", () => new THREE.CylinderGeometry(0.008, 0.008, 0.018, 8)), fdeMat, "wind-turret", [-0.022, 0.086, 0.072], hitFlashMeshes).rotation.z = Math.PI / 2;
    // Cantilever scope mount + 45-deg offset backup red-dot!
    mesh(wg, geometry("dmr-mount", () => new THREE.BoxGeometry(0.024, 0.018, 0.115)), fdeDarkMat, "cantilever-base", [0, 0.06, 0.068], hitFlashMeshes);
    for (const rz of [0.022, 0.115]) {
      mesh(wg, geometry("dmr-ring", () => new THREE.CylinderGeometry(0.021, 0.021, 0.018, 10)), fdeDarkMat, "scope-ring", [0, 0.086, rz], hitFlashMeshes).rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("dmr-peq", () => new THREE.BoxGeometry(0.036, 0.018, 0.062)), fdeMat, "peq-laser", [0, 0.064, 0.315], hitFlashMeshes);

    // Fluted Steel Barrel + Ribbed SureFire SOCOM FDE Suppressor w/ Locking Collar!
    const bar = mesh(wg, geometry("dmr-bar", () => new THREE.CylinderGeometry(0.01, 0.011, 0.07, 10)), gunmetalMat, "barrel", [0, 0.025, 0.388], hitFlashMeshes);
    bar.rotation.x = Math.PI / 2;
    const collar = mesh(wg, geometry("dmr-scol", () => new THREE.CylinderGeometry(0.024, 0.022, 0.022, 12)), gunmetalMat, "supp-collar", [0, 0.025, 0.422], hitFlashMeshes);
    collar.rotation.x = Math.PI / 2;
    const supp = mesh(wg, geometry("dmr-supp", () => new THREE.CylinderGeometry(0.0215, 0.0215, 0.155, 12)), fdeMat, "suppressor", [0, 0.025, 0.505], hitFlashMeshes);
    supp.rotation.x = Math.PI / 2;
    // Heat-dissipation band rings on suppressor
    for (const sz of [0.46, 0.545]) {
      mesh(wg, geometry("dmr-sring", () => new THREE.CylinderGeometry(0.023, 0.023, 0.01, 12)), fdeDarkMat, "supp-ring", [0, 0.025, sz], hitFlashMeshes).rotation.x = Math.PI / 2;
    }
    muzzleMarker.position.set(0, 0.025, 0.588);

    // Straight 20-Round Steel DMR Magazine
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.048, 0.104);
    const dmrMag = mesh(magPivot, geometry("dmr-mag", () => new THREE.BoxGeometry(0.026, 0.098, 0.056)), gunmetalMat, "dmr-mag", [0, -0.046, 0.004], hitFlashMeshes);
    dmrMag.rotation.x = -0.08;
    mesh(magPivot, geometry("dmr-mag-p", () => new THREE.BoxGeometry(0.03, 0.014, 0.06)), polymerMat, "dmr-pad", [0, -0.096, 0.008], hitFlashMeshes).rotation.x = -0.08;
    wg.add(magPivot);

    anchors.gripPoint.set(0, -0.07, -0.015);
    anchors.foregripPoint.set(0, -0.005, 0.265);
    anchors.magwellPoint.set(0, -0.095, 0.108);
    anchors.boltCatchPoint.set(0.026, 0.016, 0.095);
  } else if (role === "support") {
    // =========================================================================
    // 3. M249 SAW Squad Automatic Weapon LMG (Hinged Top Feed Cover + ELCAN Optic,
    //    Perforated Heat Shield, Carry Handle, 200-Rd Box + Linked Brass & Copper Belt,
    //    Gas Regulator Block & Folding Notched Steel Bipod!)
    // =========================================================================
    mesh(wg, geometry("saw-stk-bar", () => new THREE.BoxGeometry(0.044, 0.036, 0.195)), polymerMat, "saw-stock-top", [0, 0.018, -0.175], hitFlashMeshes);
    mesh(wg, geometry("saw-stk-pad", () => new THREE.BoxGeometry(0.05, 0.12, 0.034)), polymerMat, "saw-buttpad", [0, -0.016, -0.272], hitFlashMeshes);
    const rod = mesh(wg, geometry("saw-stk-rod", () => new THREE.CylinderGeometry(0.012, 0.012, 0.175, 8)), gunmetalMat, "saw-rod", [0, -0.046, -0.185], hitFlashMeshes);
    rod.rotation.x = Math.PI / 2 - 0.14;
    // Shoulder rest wire loop on top of stock
    mesh(wg, geometry("saw-shrest", () => new THREE.BoxGeometry(0.044, 0.008, 0.08)), gunmetalMat, "shoulder-rest", [0, 0.04, -0.225], hitFlashMeshes);

    // Boxy Stamped-Steel M249 Receiver + Side Reinforcement Ribs
    mesh(wg, geometry("saw-rec", () => new THREE.BoxGeometry(0.068, 0.076, 0.255)), receiverMat, "saw-receiver", [0, 0.018, 0.048], hitFlashMeshes);
    for (const s of [-1, 1]) {
      mesh(wg, geometry("saw-rec-rib", () => new THREE.BoxGeometry(0.008, 0.018, 0.22)), gunmetalMat, "rec-rib", [s * 0.036, 0.035, 0.048], hitFlashMeshes);
    }
    const grip = mesh(wg, geometry("saw-grip", () => new THREE.BoxGeometry(0.034, 0.102, 0.044)), polymerMat, "pistol-grip", [0, -0.068, -0.02], hitFlashMeshes);
    grip.rotation.x = 0.24;

    // HINGED TOP FEED TRAY COVER + 12-Sided ELCAN SpecterDR Optic!
    feedCoverPivot = new THREE.Group();
    feedCoverPivot.name = "saw-feed-cover";
    feedCoverPivot.position.set(0, 0.056, 0.155);
    mesh(feedCoverPivot, geometry("saw-cover", () => new THREE.BoxGeometry(0.066, 0.024, 0.19)), gunmetalMat, "feed-cover-lid", [0, 0.012, -0.095], hitFlashMeshes);
    mesh(feedCoverPivot, geometry("saw-latch", () => new THREE.BoxGeometry(0.072, 0.016, 0.022)), receiverMat, "cover-latch", [0, 0.012, -0.184], hitFlashMeshes);
    // 12-Sided ELCAN SpecterDR Barrel Optic!
    mesh(feedCoverPivot, geometry("saw-elcan-b", () => new THREE.BoxGeometry(0.034, 0.018, 0.088)), receiverMat, "elcan-mount", [0, 0.03, -0.095], hitFlashMeshes);
    mesh(feedCoverPivot, geometry("saw-elcan-t", () => new THREE.CylinderGeometry(0.021, 0.019, 0.095, 12)), fdeDarkMat, "elcan-tube", [0, 0.052, -0.095], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(feedCoverPivot, geometry("saw-elcan-l", () => new THREE.CylinderGeometry(0.017, 0.017, 0.01, 12)), lensRedMat, "elcan-lens", [0, 0.052, -0.045], hitFlashMeshes).rotation.x = Math.PI / 2;
    wg.add(feedCoverPivot);

    // Side Charging Handle / Reciprocating Bolt (right side -X)
    boltMesh = mesh(wg, geometry("saw-ch", () => new THREE.BoxGeometry(0.028, 0.022, 0.034)), chromeSteelMat, "saw-bolt", [-0.044, 0.022, 0.065], hitFlashMeshes);
    boltMesh.userData.restZ = 0.065;
    boltMesh.userData.openZ = -0.015;
    ejectionPort.position.set(-0.044, 0.012, 0.095);

    // Perforated Heat-Shield Barrel Shroud + Ribbed Polymer Handguard + Gas Regulator Block + Heavy Fluted Barrel!
    mesh(wg, geometry("saw-shroud", () => new THREE.CylinderGeometry(0.028, 0.03, 0.24, 12)), gunmetalMat, "heat-shield", [0, 0.032, 0.285], hitFlashMeshes).rotation.x = Math.PI / 2;
    for (let k = 0; k < 5; k++) {
      mesh(wg, geometry("saw-hrib", () => new THREE.CylinderGeometry(0.0315, 0.0315, 0.012, 10)), receiverMat, "shroud-rib", [0, 0.032, 0.19 + k * 0.044], hitFlashMeshes).rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("saw-hand", () => new THREE.BoxGeometry(0.056, 0.034, 0.19)), polymerMat, "saw-handguard", [0, -0.014, 0.275], hitFlashMeshes);
    const gasTube = mesh(wg, geometry("saw-gas", () => new THREE.CylinderGeometry(0.014, 0.014, 0.22, 8)), gunmetalMat, "gas-tube", [0, -0.008, 0.315], hitFlashMeshes);
    gasTube.rotation.x = Math.PI / 2;
    mesh(wg, geometry("saw-gblk", () => new THREE.BoxGeometry(0.032, 0.052, 0.036)), receiverMat, "gas-block", [0, 0.016, 0.425], hitFlashMeshes);
    const bar = mesh(wg, geometry("saw-bar", () => new THREE.CylinderGeometry(0.014, 0.0165, 0.22, 10)), gunmetalMat, "saw-barrel", [0, 0.034, 0.485], hitFlashMeshes);
    bar.rotation.x = Math.PI / 2;
    const comp = mesh(wg, geometry("saw-comp", () => new THREE.CylinderGeometry(0.0185, 0.016, 0.06, 8)), receiverMat, "saw-hider", [0, 0.034, 0.605], hitFlashMeshes);
    comp.rotation.x = Math.PI / 2;
    // Front sight hood + angled quick-change barrel carry handle!
    mesh(wg, geometry("saw-fs", () => new THREE.BoxGeometry(0.022, 0.044, 0.024)), gunmetalMat, "front-sight", [0, 0.064, 0.465], hitFlashMeshes);
    const carry = mesh(wg, geometry("saw-carry", () => new THREE.CylinderGeometry(0.013, 0.013, 0.105, 8)), polymerMat, "carry-handle", [-0.044, 0.064, 0.235], hitFlashMeshes);
    carry.rotation.x = Math.PI / 2;
    muzzleMarker.position.set(0, 0.034, 0.642);

    // 200-Round Ribbed SAW Box Magazine + Detailed Linked 5.56mm Brass & Copper-Tipped Ammo Belt!
    magPivot = new THREE.Group();
    magPivot.name = "weapon-mag-pivot";
    magPivot.position.set(0, -0.025, 0.11);
    mesh(magPivot, geometry("saw-box", () => new THREE.BoxGeometry(0.09, 0.135, 0.118)), oliveBoxMat, "saw-ammo-box", [0.008, -0.068, 0], hitFlashMeshes);
    mesh(magPivot, geometry("saw-box-rib", () => new THREE.BoxGeometry(0.094, 0.024, 0.122)), accentMat, "saw-box-stripe", [0.008, -0.055, 0], hitFlashMeshes);
    mesh(magPivot, geometry("saw-box-cap", () => new THREE.BoxGeometry(0.092, 0.016, 0.12)), polymerMat, "saw-box-lid", [0.008, -0.004, 0], hitFlashMeshes);
    wg.add(magPivot);

    ammoBeltMesh = new THREE.Group();
    ammoBeltMesh.name = "saw-ammo-belt";
    for (let k = 0; k < 6; k++) {
      const rx = 0.048 - k * 0.0025;
      const ry = -0.026 + k * 0.0135;
      const rz = 0.092 + (k % 2) * 0.004;
      const casing = mesh(ammoBeltMesh, geometry("saw-rnd", () => new THREE.CylinderGeometry(0.0068, 0.0072, 0.034, 6)), brassMat, "brass-case", [rx, ry, rz], hitFlashMeshes);
      casing.rotation.x = Math.PI / 2;
      const tip = mesh(ammoBeltMesh, geometry("saw-tip", () => new THREE.ConeGeometry(0.0064, 0.018, 6)), copperMat, "copper-tip", [rx, ry, rz + 0.025], hitFlashMeshes);
      tip.rotation.x = Math.PI / 2;
      mesh(ammoBeltMesh, geometry("saw-link", () => new THREE.BoxGeometry(0.012, 0.008, 0.012)), polymerMat, "belt-link", [rx, ry, rz + 0.002], hitFlashMeshes);
    }
    wg.add(ammoBeltMesh);

    // Folding Notched Steel Bipod (folded sleekly BACKWARD +1.48 under handguard while moving, snaps down 0.0 when deployed!)
    bipodPivot = new THREE.Group();
    bipodPivot.name = "weapon-bipod";
    bipodPivot.position.set(0, -0.024, 0.375);
    for (const s of [-1, 1]) {
      const leg = mesh(bipodPivot, geometry("saw-bip-leg", () => new THREE.CylinderGeometry(0.0095, 0.011, 0.24, 7)), gunmetalMat, "bipod-leg", [s * 0.062, -0.11, 0], hitFlashMeshes);
      leg.rotation.z = s * 0.34;
      mesh(bipodPivot, geometry("saw-bip-col", () => new THREE.CylinderGeometry(0.0135, 0.0135, 0.026, 7)), receiverMat, "bipod-collar", [s * 0.048, -0.072, 0], hitFlashMeshes).rotation.z = s * 0.34;
      mesh(bipodPivot, geometry("saw-bip-ft", () => new THREE.BoxGeometry(0.028, 0.015, 0.04)), polymerMat, "bipod-foot", [s * 0.105, -0.22, 0.005], hitFlashMeshes);
    }
    bipodPivot.rotation.x = 1.48;
    wg.add(bipodPivot);

    anchors.gripPoint.set(0, -0.072, -0.016);
    anchors.foregripPoint.set(0.01, -0.026, 0.265);
    anchors.magwellPoint.set(0.025, -0.095, 0.11);
    anchors.boltCatchPoint.set(0.02, 0.088, 0.075);
  } else {
    // =========================================================================
    // 4. H&K M320 Side-Swing 40mm Tactical Foam Launcher (14-Sided Rifled Barrel,
    //    Curved Breech Frame, Ladder Sight, Glowing Pressurized Foam Collar & Two-Tone 40mm Round!)
    // =========================================================================
    for (const sy of [-0.014, 0.028]) {
      const wire = mesh(wg, geometry("m320-wire", () => new THREE.CylinderGeometry(0.008, 0.008, 0.175, 7)), gunmetalMat, "stock-wire", [0, sy, -0.138], hitFlashMeshes);
      wire.rotation.x = Math.PI / 2;
    }
    mesh(wg, geometry("m320-pad", () => new THREE.BoxGeometry(0.044, 0.108, 0.026)), polymerMat, "m320-buttpad", [0, 0.004, -0.228], hitFlashMeshes);

    // Sculpted H&K Breech Receiver Housing + Locking Latch + Ergonomic Double-Action Grip + Stepped Ladder Sight
    mesh(wg, geometry("m320-breech", () => new THREE.BoxGeometry(0.064, 0.076, 0.112)), receiverMat, "m320-receiver", [0, 0.018, 0.006], hitFlashMeshes);
    mesh(wg, geometry("m320-latch", () => new THREE.BoxGeometry(0.016, 0.024, 0.036)), chromeSteelMat, "breech-latch", [0.036, 0.02, 0.036], hitFlashMeshes);
    const grip = mesh(wg, geometry("m320-grip", () => new THREE.BoxGeometry(0.032, 0.098, 0.042)), polymerMat, "pistol-grip", [0, -0.066, -0.014], hitFlashMeshes);
    grip.rotation.x = 0.22;
    mesh(wg, geometry("m320-tguard", () => new THREE.BoxGeometry(0.02, 0.009, 0.056)), polymerMat, "m320-tguard", [0, -0.052, 0.036], hitFlashMeshes);
    mesh(wg, geometry("m320-sight", () => new THREE.BoxGeometry(0.014, 0.068, 0.034)), gunmetalMat, "ladder-sight", [0.04, 0.062, 0.042], hitFlashMeshes);
    mesh(wg, geometry("m320-rail", () => new THREE.BoxGeometry(0.026, 0.012, 0.098)), gunmetalMat, "m320-rail", [0, 0.062, 0.01], hitFlashMeshes);
    addPicatinnyTeeth(wg, 0.069, -0.03, 0.05, 5, 0.026);

    // SIDE-SWING 14-SIDED RIFLED BARREL ASSEMBLY!
    barrelSwingPivot = new THREE.Group();
    barrelSwingPivot.name = "m320-barrel-swing";
    barrelSwingPivot.position.set(0.034, 0.024, 0.245);

    const tube = mesh(barrelSwingPivot, geometry("m320-tube", () => new THREE.CylinderGeometry(0.033, 0.035, 0.295, 14)), gunmetalMat, "m320-barrel", [-0.034, 0, -0.045], hitFlashMeshes);
    tube.rotation.x = Math.PI / 2;
    // Barrel muzzle crown & reinforcement bands
    mesh(barrelSwingPivot, geometry("m320-crown", () => new THREE.CylinderGeometry(0.0365, 0.035, 0.024, 14)), receiverMat, "m320-crown", [-0.034, 0, 0.095], hitFlashMeshes).rotation.x = Math.PI / 2;
    const jacket = mesh(barrelSwingPivot, geometry("m320-jack", () => new THREE.CylinderGeometry(0.037, 0.037, 0.072, 14)), foamCyanMat, "foam-ring", [-0.034, 0, 0.02], hitFlashMeshes);
    jacket.rotation.x = Math.PI / 2;
    // Ribbed polymer under-forend + folding front pistol grip
    mesh(barrelSwingPivot, geometry("m320-fore", () => new THREE.BoxGeometry(0.05, 0.03, 0.165)), polymerMat, "m320-forend", [-0.034, -0.04, -0.055], hitFlashMeshes);
    const fg = mesh(barrelSwingPivot, geometry("m320-fg", () => new THREE.CylinderGeometry(0.015, 0.014, 0.078, 8)), polymerMat, "m320-fgrip", [-0.034, -0.078, -0.02], hitFlashMeshes);
    fg.rotation.x = -0.1;

    // Two-Tone 40mm Aluminum-Base + Cyan-Nose Foam Canister visible inside swung-open breech!
    canisterMesh = new THREE.Group();
    canisterMesh.name = "foam-canister";
    canisterMesh.position.set(-0.034, 0, -0.155);
    mesh(canisterMesh, geometry("m320-can-b", () => new THREE.CylinderGeometry(0.026, 0.027, 0.048, 10)), chromeSteelMat, "can-base", [0, 0, -0.016], hitFlashMeshes).rotation.x = Math.PI / 2;
    mesh(canisterMesh, geometry("m320-can-n", () => new THREE.SphereGeometry(0.0255, 10, 8)), foamCyanMat, "can-nose", [0, 0, 0.016], hitFlashMeshes);
    barrelSwingPivot.add(canisterMesh);
    wg.add(barrelSwingPivot);

    muzzleMarker.position.set(0, 0.024, 0.358);
    ejectionPort.position.set(-0.04, 0.024, 0.06);

    anchors.gripPoint.set(0, -0.068, -0.014);
    anchors.foregripPoint.set(0, -0.066, 0.22);
    anchors.magwellPoint.set(0.055, 0.015, 0.085);
    anchors.boltCatchPoint.set(0.042, 0.024, 0.16);
  }

  wg.add(muzzleMarker, ejectionPort);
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
    anchors
  };
}
