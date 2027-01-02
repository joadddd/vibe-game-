import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { UNITS } from "./units.js";
import { createInsectModel } from "./models.js";
import { poseSoldierIdle, updateSoldierPose } from "./combat/soldierAnimations.js";

const canvas = document.getElementById("viewer-canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd8eef5);
scene.fog = new THREE.Fog(0xd8eef5, 65, 190);

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.08, 260);
camera.position.set(1.85, 1.55, 2.75);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.92, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.65;
controls.maxDistance = 88;
controls.maxPolarAngle = Math.PI / 2 - 0.03;
controls.update();

// Match exact game daylight lighting rig from src/environment.js!
const hemiLight = new THREE.HemisphereLight(0xd4f0ff, 0x6f844c, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1d4, 2.65);
sunLight.position.set(-16, 28, 16);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -22;
sunLight.shadow.camera.right = 22;
sunLight.shadow.camera.top = 22;
sunLight.shadow.camera.bottom = -22;
sunLight.shadow.near = 2;
sunLight.shadow.far = 90;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 0.025;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0xd6eeff, 0.52);
fillLight.position.set(16, 12, -14);
scene.add(fillLight);

// Ground platform matching exact game arena palettes (grass meadow, rocky yard, bright studio)
const groundGeo = new THREE.CircleGeometry(68, 48);
groundGeo.rotateX(-Math.PI / 2);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x7eb75a, roughness: 0.9, metalness: 0 });
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// Decorative low-poly reference rock & grass tufts to judge contrast next to real props!
const decorGroup = new THREE.Group();
const refRock = new THREE.Mesh(
  new THREE.DodecahedronGeometry(0.65, 0),
  new THREE.MeshStandardMaterial({ color: 0x999286, flatShading: true, roughness: 0.92 })
);
refRock.scale.set(1.2, 0.72, 1.0);
refRock.position.set(-1.65, 0.36, -0.75);
refRock.castShadow = true;
refRock.receiveShadow = true;
decorGroup.add(refRock);
scene.add(decorGroup);

// Translucent river waterline demo plane (auto-shown on Special Forces water poses 24-26 so exact submersion depth is crystal clear!)
const demoWaterGeo = new THREE.CircleGeometry(6.8, 36);
demoWaterGeo.rotateX(-Math.PI / 2);
const demoWaterMat = new THREE.MeshStandardMaterial({
  color: 0x0ea5e9,
  roughness: 0.14,
  metalness: 0.12,
  transparent: true,
  opacity: 0.62,
  side: THREE.DoubleSide
});
const demoWaterMesh = new THREE.Mesh(demoWaterGeo, demoWaterMat);
demoWaterMesh.position.y = 0.92;
demoWaterMesh.visible = false;
scene.add(demoWaterMesh);

const BG_THEMES = {
  grass: { sky: 0xd8eef5, ground: 0x7eb75a, hemiGround: 0x6f844c, showDecor: true },
  rock: { sky: 0xe9e6dc, ground: 0xb5a57a, hemiGround: 0x8b7e62, showDecor: true },
  studio: { sky: 0xe6edf4, ground: 0xcbd5e1, hemiGround: 0x94a3b8, showDecor: false }
};

const CAM_PRESETS = {
  hero: { pos: [2.15, 1.56, 3.35], target: [0, 0.96, 0] },
  heroBoth: { pos: [0.22, 1.64, 5.25], target: [0, 0.96, 0] },
  heroAll4: { pos: [0.1, 1.85, 7.6], target: [0, 0.95, 0] },
  face: { pos: [0.46, 1.58, 1.25], target: [0, 1.48, 0.04] },
  hands: { pos: [-1.12, 1.24, 1.38], target: [-0.08, 1.1, 0.24] },
  joints: { pos: [1.45, 0.72, 1.62], target: [0, 0.54, 0.06] },
  back: { pos: [-1.62, 1.46, -2.55], target: [0, 0.98, 0] },
  wide: { pos: [0, 31, 74], target: [0, 0.5, 0] }
};

const ALL_ROLES = ["soldier_scout", "soldier_rifle", "soldier_support", "soldier_medic"];

const viewerState = {
  roleMode: "soldier_rifle",
  teamMode: "blue",
  bgMode: "grass",
  pose: "idle",
  playing: true,
  autoRotate: false,
  scrubProgress: 0,
  fps40Active: false
};

const actorGroup = new THREE.Group();
scene.add(actorGroup);
let actors = [];

function createActor(unitId, team, x, z, phaseOffset = 0) {
  const def = UNITS[unitId];
  const model = createInsectModel(unitId, team);
  model.group.position.set(x, 0, z);
  actorGroup.add(model.group);
  return {
    id: unitId,
    team,
    definition: def,
    model,
    group: model.group,
    alive: true,
    dying: false,
    phase: phaseOffset,
    walkPhase: phaseOffset,
    attackAnimTimer: 0,
    attackAnimDuration: 0.17,
    flipAir: false,
    flipRecoverAir: false,
    flipSide: 1,
    flipTimer: 0,
    rightingTimer: 0,
    rootTimer: 0,
    constrictedBy: null,
    hitStaggerTimer: 0,
    hitTier: 0,
    hitStyle: "heavy_stumble",
    hitDirLocalX: 0.65,
    hitDirLocalZ: 0.75,
    hitTilt: 0,
    hitRecoil: 0,
    isSelected: false,
    isHovered: false,
    targetGlowTimer: 0,
    prevYaw: 0,
    sq: {
      state: "patrol",
      headYaw: 0,
      headTargetYaw: 0,
      crouchAmt: 0,
      signalTimer: 0,
      signalType: "point",
      coverLeanAmt: 0,
      dropRollTimer: 0,
      alertColor: 0xfef08a,
      recoilKick: 0,
      boltCycleTimer: 0,
      dryBoltLocked: false,
      reloadTimer: 0,
      reloadDuration: 1.75,
      bipodDeployed: false,
      healAnimTimer: 0,
      healPrepTimer: 0,
      markPrepTimer: 0,
      grenadeAnimTimer: 0,
      moveBlend: 0,
      aimBlend: 0,
      turnRateSmooth: 0,
      prevBodyYaw: 0,
      inCover: false,
      flankSign: 1,
      celebratePhase: phaseOffset
    }
  };
}

function clearActors() {
  for (const a of actors) {
    if (a.group.parent) a.group.parent.remove(a.group);
  }
  actors = [];
}

function applyHeroCamera() {
  const activeCam = document.querySelector("#cam-btns .btn.active")?.dataset.cam || "hero";
  if (activeCam !== "hero") return;
  const key = viewerState.roleMode === "all4" ? "heroAll4" : viewerState.teamMode === "both" ? "heroBoth" : "hero";
  const p = CAM_PRESETS[key];
  camera.position.set(...p.pos);
  controls.target.set(...p.target);
  controls.update();
}

function rebuildShowcase() {
  clearActors();
  viewerState.fps40Active = false;
  if (viewerState.roleMode === "all4") {
    const team = viewerState.teamMode === "red" ? "red" : "blue";
    ALL_ROLES.forEach((rid, idx) => {
      const x = (idx - 1.5) * 1.18;
      actors.push(createActor(rid, team, x, 0, idx * 0.7));
    });
  } else if (viewerState.teamMode === "both") {
    actors.push(createActor(viewerState.roleMode, "blue", -0.62, 0, 0));
    actors.push(createActor(viewerState.roleMode, "red", 0.62, 0, 1.4));
  } else {
    actors.push(createActor(viewerState.roleMode, viewerState.teamMode, 0, 0, 0));
  }
  applyHeroCamera();
}

function spawn40Soldiers() {
  clearActors();
  viewerState.fps40Active = true;
  // 20 Blue + 20 Red across all 4 roles (10 of each role = 40 animated soldiers!)
  for (let i = 0; i < 40; i++) {
    const isBlue = i < 20;
    const localIdx = isBlue ? i : i - 20;
    const row = Math.floor(localIdx / 5);
    const col = localIdx % 5;
    const x = (isBlue ? -7.5 : 7.5) + (isBlue ? -1 : 1) * row * 2.0;
    const z = (col - 2) * 2.1;
    const rid = ALL_ROLES[localIdx % ALL_ROLES.length];
    const a = createActor(rid, isBlue ? "blue" : "red", x, z, i * 0.45);
    a.group.rotation.y = isBlue ? Math.PI / 2 : -Math.PI / 2;
    actors.push(a);
  }
  camera.position.set(0, 13.5, 23.5);
  controls.target.set(0, 0.8, 0);
  controls.update();
}

function applyPoseToActor(actor, poseName, tNow, simDt, manualP = null) {
  const sq = actor.sq;
  const cycle = manualP !== null ? manualP : (tNow * 0.45) % 1;

  // Reset transient flags cleanly
  actor.flipAir = false;
  actor.flipRecoverAir = false;
  actor.hitStaggerTimer = 0;
  actor.hitTier = 0;
  actor.attackAnimTimer = 0;
  sq.reloadTimer = 0;
  sq.grenadeAnimTimer = 0;
  sq.signalTimer = 0;
  sq.signalType = "point";
  sq.coverLeanAmt = 0;
  sq.dropRollTimer = 0;
  sq.highReadyClose = false;
  sq.isTacticalReload = false;
  sq.inCover = false;
  sq.tcccTimer = 0;
  sq.waterSubmerged = false;
  sq.waterPopupTimer = 0;
  sq.fractureLeg = false;
  sq.fractureArm = false;
  sq.severedArm = false;
  sq.severedLeg = false;
  sq.recoilKick = 0;
  sq.boltCycleTimer = 0;
  sq.dryBoltLocked = false;
  sq.headTargetYaw = 0;
  actor.group.position.y = 0;
  actor.group.rotation.x = 0;
  actor.group.rotation.z = 0;
  const mm = actor.model;
  if (mm.leftElbowPivot) mm.leftElbowPivot.visible = true;
  if (mm.rightKneePivot) mm.rightKneePivot.visible = true;
  if (mm.armStumpMesh) mm.armStumpMesh.visible = false;
  if (mm.armBandageMesh) mm.armBandageMesh.visible = false;
  if (mm.armSplintMesh) mm.armSplintMesh.visible = false;
  if (mm.legStumpMesh) mm.legStumpMesh.visible = false;
  if (mm.legBandageMesh) mm.legBandageMesh.visible = false;
  if (mm.legSplintMesh) mm.legSplintMesh.visible = false;

  let isMoving = false;
  let isFlipped = false;
  let isRighting = false;
  let flipProgress = 0;
  let rightProgress = 0;
  let prevX = actor.group.position.x;
  let prevZ = actor.group.position.z;

  if (poseName === "idle") {
    poseSoldierIdle(actor.model, manualP !== null ? manualP * Math.PI * 2 : tNow, actor.phase);
    return;
  } else if (poseName === "highready") {
    sq.state = "patrol";
    sq.highReadyClose = true;
    sq.crouchAmt = 0.14;
  } else if (poseName === "run") {
    sq.state = "patrol";
    sq.crouchAmt = 0.14;
    isMoving = true;
    const step = simDt * 4.8;
    prevX -= step;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "highcrawl") {
    sq.state = "high_crawl";
    sq.crouchAmt = 1.0;
    isMoving = true;
    prevX -= simDt * 2.4;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "lowcrawl") {
    sq.state = "low_crawl";
    sq.crouchAmt = 1.0;
    isMoving = true;
    prevX -= simDt * 1.8;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "glide") {
    // Heel-to-Toe Combat Glide: shooting accurately on the move with flat gimbal upper body!
    sq.state = "counter";
    sq.crouchAmt = 0.24;
    isMoving = true;
    prevX -= simDt * 3.8;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "rush") {
    // IMT 3-5s Tactical Rush (0-78%) -> Drop-Slide into cover (78-100%)!
    if (cycle < 0.78) {
      sq.state = "rush_bound";
      sq.crouchAmt = 0.42;
      isMoving = true;
      prevX -= simDt * 6.4;
      if (manualP !== null) actor.walkPhase = (cycle / 0.78) * Math.PI * 4;
    } else {
      sq.state = "drop_roll";
      sq.dropRollTimer = 0.22;
      sq.crouchAmt = 0.9;
    }
  } else if (poseName === "pie") {
    // ATP 3-06 Slicing the Pie: lean upper body cleanly out around cover edge to fire, then pull back!
    sq.state = "cover_fire";
    sq.inCover = true;
    const leanWave = Math.sin(cycle * Math.PI * 2);
    sq.coverLeanAmt = leanWave > -0.15 ? Math.max(0, Math.sin(cycle * Math.PI)) : 0;
    sq.crouchAmt = sq.coverLeanAmt > 0.3 ? 0.62 : 0.9;
  } else if (poseName === "search") {
    // Post-engagement Search & Assess 120-deg sweep!
    sq.state = "search_assess";
    sq.crouchAmt = 0.2;
  } else if (poseName === "signals") {
    // Cycle all 5 TC 3-21.60 Hand Signals: Freeze (0-20%), Enemy Point (20-40%), Move Out (40-60%), Take a Knee (60-80%), Rally (80-100%)!
    sq.state = "alert";
    sq.signalTimer = 0.5;
    sq.signalType =
      cycle < 0.2 ? "freeze" :
      cycle < 0.4 ? "point" :
      cycle < 0.6 ? "move" :
      cycle < 0.8 ? "kneel" : "rally";
    sq.crouchAmt = cycle < 0.2 || (cycle >= 0.6 && cycle < 0.8) ? 0.65 : 0.16;
  } else if (poseName === "halt360") {
    // 360-degree Security Halt & SLLS Kneel!
    sq.state = "security_halt";
    sq.crouchAmt = 0.88;
    sq.headTargetYaw = Math.sin((manualP !== null ? manualP * Math.PI * 2 : tNow * 2.2) + actor.phase) * 0.55;
  } else if (poseName === "aim") {
    sq.state = "counter";
    sq.crouchAmt = 0.16;
    const shotCycle = (manualP !== null ? manualP : (tNow * 1.9) % 1);
    if (shotCycle < 0.22) {
      sq.recoilKick = (1 - shotCycle / 0.22) * 0.85;
      sq.boltCycleTimer = 0.08;
      actor.attackAnimTimer = 0.12;
    }
  } else if (poseName === "kneel") {
    sq.state = "cover_fire";
    sq.inCover = true;
    sq.crouchAmt = 0.82;
    const shotCycle = (manualP !== null ? manualP : (tNow * 1.4) % 1);
    if (shotCycle < 0.2) {
      sq.recoilKick = (1 - shotCycle / 0.2) * 0.72;
      actor.attackAnimTimer = 0.12;
    }
  } else if (poseName === "reload") {
    sq.state = "reload";
    sq.crouchAmt = 0.76;
    const p = manualP !== null ? manualP : (tNow * 0.56) % 1;
    sq.reloadDuration = 1.75;
    sq.reloadTimer = Math.max(0.01, (1 - p) * sq.reloadDuration);
    sq.dryBoltLocked = p < 0.8;
  } else if (poseName === "grenade") {
    sq.state = "grenade_throw";
    sq.crouchAmt = 0.15;
    const p = manualP !== null ? manualP : (tNow * 1.15) % 1;
    sq.grenadeAnimTimer = Math.max(0.01, (1 - p) * 0.46);
  } else if (poseName === "evade") {
    sq.state = "evade";
    sq.crouchAmt = 0.72;
    isMoving = true;
    prevX -= simDt * 6.5;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "stagger") {
    sq.state = "hit_stagger";
    actor.hitTier = 2;
    actor.hitStyle = "slash_lurch";
    const p = manualP !== null ? manualP : (tNow * 1.1) % 1;
    actor.hitStaggerTimer = Math.max(0.04, (1 - p) * 0.48);
  } else if (poseName === "knockdown") {
    const p = cycle;
    if (p < 0.18) {
      actor.flipAir = true;
      actor.group.rotation.x = -1.35 * (p / 0.18);
      actor.group.rotation.z = 0.22;
    } else if (p < 0.82) {
      isFlipped = true;
      flipProgress = (p - 0.18) / 0.64;
      let pitch = -Math.PI * 0.48;
      let roll = 0.18;
      if (flipProgress >= 0.44 && flipProgress < 0.72) {
        const pt = (flipProgress - 0.44) / 0.28;
        pitch = THREE.MathUtils.lerp(-Math.PI * 0.47, -0.78, pt * pt * (3 - 2 * pt));
        roll = THREE.MathUtils.lerp(0.42, 0.28, pt);
      } else if (flipProgress >= 0.72) {
        const st = (flipProgress - 0.72) / 0.28;
        pitch = THREE.MathUtils.lerp(-0.78, -0.14, st * st * (3 - 2 * st));
        roll = THREE.MathUtils.lerp(0.28, 0.04, st);
      }
      actor.group.rotation.x = pitch;
      actor.group.rotation.z = roll;
    } else {
      isRighting = true;
      rightProgress = (p - 0.82) / 0.18;
      actor.group.rotation.x = -0.14 * (1 - rightProgress);
    }
  } else if (poseName === "celebrate") {
    sq.state = "celebrate";
    sq.crouchAmt = 0;
  } else if (poseName === "tccc") {
    sq.state = "tccc_treat";
    sq.tcccTimer = 0.8;
    sq.crouchAmt = 0.92;
  } else if (poseName === "limp") {
    sq.state = "patrol";
    sq.fractureLeg = true;
    if (mm.legSplintMesh) mm.legSplintMesh.visible = cycle >= 0.5;
    sq.crouchAmt = 0.14;
    isMoving = true;
    prevX -= simDt * 2.6;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "severed_arm") {
    sq.state = "counter";
    sq.severedArm = true;
    if (mm.leftElbowPivot) mm.leftElbowPivot.visible = false;
    if (mm.armStumpMesh) mm.armStumpMesh.visible = cycle < 0.45;
    if (mm.armBandageMesh) mm.armBandageMesh.visible = cycle >= 0.45;
    sq.crouchAmt = 0.18;
    const shotCycle = manualP !== null ? manualP : (tNow * 1.6) % 1;
    if (shotCycle < 0.22) sq.recoilKick = (1 - shotCycle / 0.22) * 1.05;
  } else if (poseName === "severed_leg") {
    sq.state = "seated_fire";
    sq.severedLeg = true;
    if (mm.rightKneePivot) mm.rightKneePivot.visible = false;
    if (mm.legStumpMesh) mm.legStumpMesh.visible = cycle < 0.45;
    if (mm.legBandageMesh) mm.legBandageMesh.visible = cycle >= 0.45;
    sq.crouchAmt = 1.0;
    const shotCycle = manualP !== null ? manualP : (tNow * 1.4) % 1;
    if (shotCycle < 0.2) sq.recoilKick = (1 - shotCycle / 0.2) * 0.78;
  } else if (poseName === "water_wade") {
    sq.state = "water_wade";
    sq.crouchAmt = 0.14;
    isMoving = true;
    prevX -= simDt * 2.4;
    if (manualP !== null) actor.walkPhase = manualP * Math.PI * 2;
  } else if (poseName === "water_submerge") {
    sq.state = "water_submerge";
    sq.waterSubmerged = true;
    sq.crouchAmt = 0.88;
  } else if (poseName === "water_popup") {
    // 0-35% submerged Crocodile Stalk -> 35-100% explosive vertical Water Pop-Up firing surge!
    if (cycle < 0.35) {
      sq.state = "water_submerge";
      sq.waterSubmerged = true;
      sq.crouchAmt = 0.88;
      actor.group.position.y = -0.26;
    } else {
      const riseT = Math.min(1, (cycle - 0.35) / 0.18);
      const sm = riseT * riseT * (3 - 2 * riseT);
      sq.state = "water_popup";
      sq.waterSubmerged = false;
      sq.waterPopupTimer = 1.2;
      sq.crouchAmt = 0.16;
      actor.group.position.y = THREE.MathUtils.lerp(-0.26, 0.24, sm);
      const shotCycle = (cycle - 0.35) * 4.5 % 1;
      if (riseT > 0.7 && shotCycle < 0.25) sq.recoilKick = (1 - shotCycle / 0.25) * 0.75;
    }
  }

  updateSoldierPose(actor, {
    elapsed: manualP !== null ? manualP * 3.0 : tNow,
    simDt: manualP !== null ? 0.35 : simDt,
    groundY: 0,
    floorY: 0,
    isMoving,
    isFlipped,
    isRighting,
    flipProgress,
    rightProgress,
    cameraDist: camera.position.distanceTo(actor.group.position),
    prevX,
    prevZ
  });
}

// Live 40-Soldier FPS Benchmark Runner!
let benchState = null;
const fpsStatsEl = document.getElementById("fps-stats");

function startFps40Benchmark() {
  spawn40Soldiers();
  viewerState.playing = true;
  benchState = {
    warmupFrames: 20,
    targetFrames: 120,
    deltas: [],
    lastTime: performance.now(),
    done: false
  };
  if (fpsStatsEl) fpsStatsEl.innerHTML = "Đang đo <b>40 Lính Cơ Động</b> đang chạy hoạt ảnh (120 frames)...";
}

function finishFps40Benchmark() {
  const ds = benchState.deltas.slice().sort((a, b) => a - b);
  const avgMs = ds.reduce((s, v) => s + v, 0) / Math.max(1, ds.length);
  const p95Ms = ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.95))] || avgMs;
  const avgFps = 1000 / Math.max(0.1, avgMs);
  const low5Fps = 1000 / Math.max(0.1, p95Ms);
  const info = renderer.info;
  const result = {
    soldiers: actors.length,
    frames: ds.length,
    avgFps: Number(avgFps.toFixed(1)),
    low5Fps: Number(low5Fps.toFixed(1)),
    avgFrameMs: Number(avgMs.toFixed(2)),
    drawCalls: info.render.calls,
    triangles: info.render.triangles,
    geometries: info.memory.geometries,
    textures: info.memory.textures
  };
  window.__FPS40_RESULT__ = result;
  if (fpsStatsEl) {
    fpsStatsEl.innerHTML =
      `<div><b>40 Lính (đủ 4 vai):</b> <b>${result.avgFps} FPS</b> (P95: ${result.low5Fps} FPS · ${result.avgFrameMs} ms/frame)</div>` +
      `<div>Draw calls: <b>${result.drawCalls}</b> · Triangles: <b>${result.triangles.toLocaleString()}</b></div>` +
      `<div>Shared GPU Geo: <b>${result.geometries}</b> · Textures: <b>${result.textures}</b></div>`;
  }
  benchState = null;
}

// Wire UI Buttons
function setActiveIn(containerId, attr, val) {
  for (const btn of document.querySelectorAll(`#${containerId} [data-${attr}]`)) {
    btn.classList.toggle("active", btn.dataset[attr] === val);
  }
}

document.getElementById("role-btns").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-role]");
  if (!btn) return;
  viewerState.roleMode = btn.dataset.role;
  setActiveIn("role-btns", "role", viewerState.roleMode);
  rebuildShowcase();
});

document.getElementById("team-btns").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-team]");
  if (!btn) return;
  viewerState.teamMode = btn.dataset.team;
  setActiveIn("team-btns", "team", viewerState.teamMode);
  rebuildShowcase();
});

document.getElementById("bg-btns").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-bg]");
  if (!btn) return;
  viewerState.bgMode = btn.dataset.bg;
  setActiveIn("bg-btns", "bg", viewerState.bgMode);
  const theme = BG_THEMES[viewerState.bgMode] || BG_THEMES.grass;
  scene.background.setHex(theme.sky);
  scene.fog.color.setHex(theme.sky);
  groundMat.color.setHex(theme.ground);
  hemiLight.groundColor.setHex(theme.hemiGround);
  decorGroup.visible = theme.showDecor;
});

document.getElementById("cam-btns").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cam]");
  if (!btn) return;
  const key =
    btn.dataset.cam === "hero"
      ? (viewerState.roleMode === "all4" ? "heroAll4" : viewerState.teamMode === "both" ? "heroBoth" : "hero")
      : btn.dataset.cam;
  const preset = CAM_PRESETS[key];
  if (!preset) return;
  setActiveIn("cam-btns", "cam", btn.dataset.cam);
  camera.position.set(...preset.pos);
  controls.target.set(...preset.target);
  controls.update();
});

document.getElementById("pose-btns").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-pose]");
  if (!btn) return;
  viewerState.pose = btn.dataset.pose;
  setActiveIn("pose-btns", "pose", viewerState.pose);
  if (viewerState.fps40Active) rebuildShowcase();
});

const playBtn = document.getElementById("play-pause-btn");
const scrub = document.getElementById("phase-scrub");
const phaseVal = document.getElementById("phase-val");
playBtn.addEventListener("click", () => {
  viewerState.playing = !viewerState.playing;
  playBtn.textContent = viewerState.playing ? "Đang chạy (Space)" : "Tạm dừng (Space)";
  playBtn.classList.toggle("active", viewerState.playing);
});

scrub.addEventListener("input", () => {
  viewerState.playing = false;
  playBtn.textContent = "Tạm dừng (Space)";
  playBtn.classList.remove("active");
  viewerState.scrubProgress = Number(scrub.value) / 100;
  phaseVal.textContent = scrub.value + "%";
});

const autoRotBtn = document.getElementById("auto-rotate-btn");
autoRotBtn.addEventListener("click", () => {
  viewerState.autoRotate = !viewerState.autoRotate;
  controls.autoRotate = viewerState.autoRotate;
  controls.autoRotateSpeed = 2.4;
  autoRotBtn.textContent = viewerState.autoRotate ? "Tự xoay: Bật" : "Tự xoay: Tắt";
  autoRotBtn.classList.toggle("active", viewerState.autoRotate);
});

document.getElementById("fps40-btn").addEventListener("click", startFps40Benchmark);

const uiToggleBtn = document.getElementById("ui-toggle-btn");
if (uiToggleBtn) {
  uiToggleBtn.addEventListener("click", () => {
    const hidden = document.body.classList.toggle("ui-hidden");
    uiToggleBtn.textContent = hidden ? "Hiện bảng điều khiển (H)" : "Ẩn bảng điều khiển (H)";
  });
}

addEventListener("keydown", (e) => {
  if (e.code === "Space") {
    e.preventDefault();
    playBtn.click();
  } else if (e.code === "KeyH" && uiToggleBtn) {
    uiToggleBtn.click();
  }
});

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize, { passive: true });
resize();

// Init default showcase or automatic ?fps40=1 benchmark!
const params = new URLSearchParams(location.search);
if (params.get("fps40") === "1") {
  startFps40Benchmark();
} else {
  rebuildShowcase();
}

const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min(clock.getDelta(), 0.05);
  if (viewerState.playing) {
    elapsed += dt;
    const pct = Math.round(((elapsed * 0.45) % 1) * 100);
    if (document.activeElement !== scrub) {
      scrub.value = String(pct);
      phaseVal.textContent = pct + "%";
    }
  }

  const manualP = viewerState.playing ? null : viewerState.scrubProgress;
  const poseList = ["run", "aim", "kneel", "reload"];
  const isWaterPose = !viewerState.fps40Active && (viewerState.pose === "water_wade" || viewerState.pose === "water_submerge" || viewerState.pose === "water_popup");
  demoWaterMesh.visible = isWaterPose;
  if (isWaterPose) {
    demoWaterMesh.position.y =
      viewerState.pose === "water_submerge" ? 1.22 + Math.sin(elapsed * 2.5) * 0.015 :
      viewerState.pose === "water_popup" ? 0.96 + Math.sin(elapsed * 4.0) * 0.018 :
      0.92 + Math.sin(elapsed * 3.0) * 0.015;
  }
  for (let i = 0; i < actors.length; i++) {
    const pose = viewerState.fps40Active ? poseList[i % poseList.length] : viewerState.pose;
    applyPoseToActor(actors[i], pose, elapsed + (viewerState.fps40Active ? i * 0.3 : 0), dt, manualP);
  }

  controls.update();
  renderer.render(scene, camera);

  if (benchState) {
    const frameMs = now - benchState.lastTime;
    benchState.lastTime = now;
    if (benchState.warmupFrames > 0) {
      benchState.warmupFrames--;
    } else {
      benchState.deltas.push(frameMs);
      if (benchState.deltas.length >= benchState.targetFrames) {
        finishFps40Benchmark();
      }
    }
  }
}
animate();
