import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ARENA, BATTLE_PRESETS, DEFAULT_BUDGET, UNITS } from "./units.js";
import { createInsectModel } from "./models.js";
import { createCombat } from "./combat.js";
import { createEnvironment } from "./environment.js";
import { createAudioController } from "./audio.js";
import { WATER_LEVEL, getTerrainHeight, getWaterInfo, isPlacementBlocked } from "./terrain.js";

const canvas = document.querySelector("#arena");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Canvas #arena is required.");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 480);
camera.position.set(0, 31, 74);
camera.lookAt(0, 0.5, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const environment = createEnvironment(scene, ARENA);
const audio = createAudioController();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.minDistance = 8;
controls.maxDistance = 152;
controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
controls.mouseButtons.RIGHT = null;
controls.update();

const state = {
  mode: "SETUP",
  selectedTeam: "blue",
  selectedUnit: "ant",
  timeScale: 1,
  budgets: { blue: DEFAULT_BUDGET, red: DEFAULT_BUDGET },
  spent: { blue: 0, red: 0 },
  formation: [],
  combat: null,
  uiHidden: false
};

const projectilesGroup = new THREE.Group();
const effectsGroup = new THREE.Group();
scene.add(projectilesGroup, effectsGroup);

const el = (id) => document.getElementById(id);
const resultBanner = document.querySelector("#result-banner");
const notice = document.querySelector("#notice");
const showHpControl = el("show-hp");
const showCalloutsControl = el("show-callouts");
const audioToggleBtn = el("toggle-audio");
const camToggleBtn = el("toggle-cam");
const uiToggleBtn = el("toggle-ui");
const restoreUiBtn = el("restore-ui");

let shakeIntensity = 0;
let noticeTimer = 0;
let closeCamera = false;
let camLerpTargetPos = null;
let camLerpLookTarget = null;
const prevShakeOffset = new THREE.Vector3();

function triggerShake(amount = 0.3) {
  shakeIntensity = Math.min(1.1, Math.max(shakeIntensity, amount));
}

function say(message, duration = 3.2) {
  if (notice) {
    notice.textContent = message;
    notice.classList.add("visible");
    noticeTimer = duration;
  }
}
function clearNotice() {
  noticeTimer = 0;
  if (notice) {
    notice.textContent = "";
    notice.classList.remove("visible");
  }
}

function syncBodyMode() {
  document.body.classList.toggle("mode-setup", state.mode === "SETUP");
  document.body.classList.toggle("mode-fighting", state.mode === "FIGHTING");
  document.body.classList.toggle("mode-ended", state.mode === "ENDED");
  document.body.classList.toggle("ui-hidden", state.uiHidden);
  if (restoreUiBtn) restoreUiBtn.hidden = !state.uiHidden;
}

function updateUnitInfoCard() {
  const def = UNITS[state.selectedUnit];
  if (!def) return;
  const roleEl = el("info-role");
  const nameEl = el("info-name");
  const statsEl = el("info-stats");
  const summaryEl = el("info-summary");
  if (roleEl) {
    roleEl.textContent = def.role || "Côn trùng";
    roleEl.style.background = def.roleColor || "#287a44";
  }
  if (nameEl) nameEl.textContent = def.name;
  if (statsEl) {
    statsEl.textContent = `HP ${def.hp} · ATK ${def.damage} · Giáp ${Math.round(def.armor * 100)}% · Nặng ${def.mass}`;
  }
  if (summaryEl) summaryEl.textContent = def.summary || "";
}

function updateSelectionButtons() {
  for (const button of document.querySelectorAll("[data-team]")) {
    button.classList.toggle("active", button.dataset.team === state.selectedTeam);
  }
  for (const button of document.querySelectorAll("[data-unit]")) {
    button.classList.toggle("active", button.dataset.unit === state.selectedUnit);
  }
  updateUnitInfoCard();
}

function formatTimer(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
}

function updateHud() {
  for (const team of ["blue", "red"]) {
    const budgetInput = el(team + "-budget");
    const money = el(team + "-money");
    const count = el(team + "-count");
    if (budgetInput && document.activeElement !== budgetInput) budgetInput.value = String(state.budgets[team]);
    if (money) money.textContent = String(state.budgets[team] - state.spent[team]);
    const all = state.formation.filter((u) => u.team === team);
    const alive = state.combat ? state.combat.getUnits().filter((u) => u.team === team && u.alive).length : all.length;
    if (count) count.textContent = alive + " / " + all.length;
  }

  // Power balance bar (live HP ratio during battle, army cost ratio during setup)
  let bluePower = 0;
  let redPower = 0;
  if (state.combat) {
    for (const u of state.combat.getUnits()) {
      if (!u.alive) continue;
      if (u.team === "blue") bluePower += Math.max(0, u.hp);
      else redPower += Math.max(0, u.hp);
    }
  } else {
    bluePower = state.spent.blue;
    redPower = state.spent.red;
  }
  const totalPower = bluePower + redPower;
  const bluePct = totalPower > 0 ? Math.max(4, Math.min(96, (bluePower / totalPower) * 100)) : 50;
  const blueFill = el("power-blue-fill");
  const redFill = el("power-red-fill");
  if (blueFill) blueFill.style.width = bluePct.toFixed(1) + "%";
  if (redFill) redFill.style.width = (100 - bluePct).toFixed(1) + "%";

  const blueAliveCount = state.combat
    ? state.combat.getUnits().filter((u) => u.team === "blue" && u.alive).length
    : state.formation.filter((u) => u.team === "blue").length;
  const redAliveCount = state.combat
    ? state.combat.getUnits().filter((u) => u.team === "red" && u.alive).length
    : state.formation.filter((u) => u.team === "red").length;
  const bLbl = el("power-blue-label");
  const rLbl = el("power-red-label");
  if (bLbl) bLbl.textContent = "Xanh " + blueAliveCount;
  if (rLbl) rLbl.textContent = "Đỏ " + redAliveCount;

  const timerEl = el("battle-timer");
  if (timerEl) {
    timerEl.textContent = state.mode === "FIGHTING" && state.combat
      ? formatTimer(state.combat.elapsed)
      : state.mode === "ENDED" ? "KẾT THÚC" : "DÀN TRẬN";
  }

  if (resultBanner) {
    resultBanner.hidden = state.mode !== "ENDED";
    resultBanner.textContent =
      state.combat?.getResult() === "blue" ? "Phe Xanh chiến thắng!" :
      state.combat?.getResult() === "red" ? "Phe Đỏ chiến thắng!" :
      state.mode === "ENDED" ? "Trận đấu hòa!" : "";
  }
  for (const button of document.querySelectorAll("[data-action='fight']")) {
    button.disabled = state.mode === "ENDED" || state.mode === "FIGHTING";
  }
  syncBodyMode();
}

function disposeUnit(entry) {
  if (entry.group.parent) entry.group.parent.remove(entry.group);
  entry.group.traverse((o) => {
    if (o.isMesh && o.userData?.ownedForGhost) {
      if (o.geometry) o.geometry.dispose();
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) m.dispose();
    }
  });
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPoint = new THREE.Vector3();
let pointerStart = null;

const ghost = new THREE.Group();
ghost.name = "placement-ghost";
ghost.visible = false;
scene.add(ghost);

const ghostRingGroup = new THREE.Group();
ghostRingGroup.name = "placement-ghost-ring";
ghostRingGroup.visible = false;
const ghostRingOuterMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.92, depthWrite: false });
const ghostRingOuter = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 28), ghostRingOuterMat);
ghostRingOuter.rotation.x = -Math.PI / 2;
ghostRingOuter.position.y = 0.032;
const ghostRingDiscMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.24, depthWrite: false });
const ghostRingDisc = new THREE.Mesh(new THREE.CircleGeometry(0.84, 28), ghostRingDiscMat);
ghostRingDisc.rotation.x = -Math.PI / 2;
ghostRingDisc.position.y = 0.03;
ghostRingGroup.add(ghostRingDisc, ghostRingOuter);
scene.add(ghostRingGroup);

function setGhostVisible(visible) {
  const show = Boolean(visible) && state.mode === "SETUP";
  ghost.visible = show;
  ghostRingGroup.visible = show;
}

function ghostTypeSync() {
  const fresh = createInsectModel(state.selectedUnit, state.selectedTeam);
  for (const child of [...ghost.children]) {
    ghost.remove(child);
    child.traverse((o) => {
      if (o.isMesh && o.material?.userData?.ghostMaterial) o.material.dispose();
    });
  }
  fresh.group.traverse((o) => {
    if (o.isMesh) {
      if (o.name === "contact-shadow" || o.name === "slow-indicator") {
        o.visible = false;
        return;
      }
      const m = o.material.clone();
      m.transparent = true;
      m.opacity = 0.48;
      m.depthWrite = false;
      m.userData.ghostMaterial = true;
      m.userData.baseColorHex = o.material.color ? o.material.color.getHex() : null;
      o.material = m;
    }
  });
  while (fresh.group.children.length) ghost.add(fresh.group.children[0]);
  fresh.group.clear();
  ghost.rotation.y = state.selectedTeam === "blue" ? Math.PI / 2 : -Math.PI / 2;
  const radius = Math.max(0.55, UNITS[state.selectedUnit].radius * 1.15);
  ghostRingGroup.scale.setScalar(radius);
  paintGhost(true);
  if (!ghost.parent) scene.add(ghost);
  if (!ghostRingGroup.parent) scene.add(ghostRingGroup);
  if (state.mode !== "SETUP") setGhostVisible(false);
}

function getPoint(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1));
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(environment.groundMesh, false);
  if (hits.length > 0) return hits[0].point.clone();
  return raycaster.ray.intersectPlane(groundPlane, hitPoint) ? hitPoint.clone() : null;
}

function validPlacement(point) {
  const def = UNITS[state.selectedUnit], team = state.selectedTeam;
  const minX = team === "blue" ? -ARENA.halfWidth + ARENA.edgePadding : ARENA.midlineBuffer;
  const maxX = team === "blue" ? -ARENA.midlineBuffer : ARENA.halfWidth - ARENA.edgePadding;
  if (point.x < minX || point.x > maxX || point.z < -ARENA.halfDepth + ARENA.edgePadding || point.z > ARENA.halfDepth - ARENA.edgePadding) return false;
  if (state.formation.length >= ARENA.maxUnits || state.budgets[team] - state.spent[team] < def.cost) return false;
  if (isPlacementBlocked(point.x, point.z, def.radius)) return false;
  return state.formation.every((other) => Math.hypot(point.x - other.x, point.z - other.z) >= def.radius + UNITS[other.id].radius * 0.85);
}

function paintGhost(ok) {
  const teamColor = state.selectedTeam === "blue" ? 0x3b82f6 : 0xef4444;
  const ringColor = ok ? teamColor : 0xf43f5e;
  ghostRingOuterMat.color.setHex(ringColor);
  ghostRingDiscMat.color.setHex(ringColor);
  ghostRingOuterMat.opacity = ok ? 0.92 : 0.95;
  ghostRingDiscMat.opacity = ok ? 0.24 : 0.34;
  ghost.traverse((o) => {
    if (o.isMesh && o.material?.color) {
      if (ok && typeof o.material.userData.baseColorHex === "number") {
        o.material.color.setHex(o.material.userData.baseColorHex);
      } else {
        o.material.color.setHex(ringColor);
      }
      o.material.opacity = ok ? 0.56 : 0.42;
    }
  });
}

function place(point) {
  if (state.mode !== "SETUP") return;
  const def = UNITS[state.selectedUnit];
  if (isPlacementBlocked(point.x, point.z, def.radius)) {
    say("Không thể đặt quân chồng lên tảng đá hoặc khúc gỗ.");
    return;
  }
  if (!validPlacement(point)) {
    say("Vị trí không hợp lệ hoặc không đủ Mật hoa.");
    return;
  }
  const model = createInsectModel(state.selectedUnit, state.selectedTeam);
  const gy = getTerrainHeight(point.x, point.z);
  const w = getWaterInfo(point.x, point.z);
  const placeY = w.isDeep ? Math.max(gy, WATER_LEVEL - 0.16) : gy;
  model.group.position.set(point.x, placeY, point.z);
  model.group.rotation.y = state.selectedTeam === "blue" ? Math.PI / 2 : -Math.PI / 2;
  scene.add(model.group);
  state.formation.push({ id: state.selectedUnit, team: state.selectedTeam, x: point.x, z: point.z, model, group: model.group });
  state.spent[state.selectedTeam] += def.cost;
  audio.playUiPlace(false);
  updateHud();
  clearNotice();
}

function removeNearest(point) {
  if (state.mode !== "SETUP") return;
  let best = null, bestD = Infinity;
  for (const entry of state.formation) {
    const d = Math.hypot(point.x - entry.x, point.z - entry.z);
    const radius = Math.max(UNITS[entry.id].radius + 0.5, 1.2);
    if (d <= radius && d < bestD) { best = entry; bestD = d; }
  }
  if (!best) return;
  state.formation.splice(state.formation.indexOf(best), 1);
  state.spent[best.team] -= UNITS[best.id].cost;
  disposeUnit(best);
  audio.playUiPlace(true);
  updateHud();
}

function loadPreset(presetId) {
  const preset = BATTLE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return;
  clearAll();
  state.budgets.blue = preset.budget;
  state.budgets.red = preset.budget;
  for (const item of preset.units) {
    const def = UNITS[item.id];
    if (!def) continue;
    const model = createInsectModel(item.id, item.team);
    const gy = getTerrainHeight(item.x, item.z);
    model.group.position.set(item.x, gy, item.z);
    model.group.rotation.y = item.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
    scene.add(model.group);
    state.formation.push({ id: item.id, team: item.team, x: item.x, z: item.z, model, group: model.group });
    state.spent[item.team] += def.cost;
  }
  setGhostVisible(false);
  audio.playUiPlace(false);
  say(`Đã nạp trận mẫu: ${preset.label} — nhấn Bắt đầu (Space) để giao chiến!`);
  updateHud();
}

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId, button: e.button, shift: e.shiftKey };
});
canvas.addEventListener("pointermove", (e) => {
  const p = getPoint(e);
  if (!p) return;
  if (state.mode === "SETUP") {
    const gy = getTerrainHeight(p.x, p.z);
    const w = getWaterInfo(p.x, p.z);
    const py = w.isDeep ? Math.max(gy, WATER_LEVEL - 0.08) : gy;
    ghost.position.set(p.x, py, p.z);
    ghostRingGroup.position.set(p.x, w.inWater ? WATER_LEVEL + 0.015 : gy, p.z);
    setGhostVisible(true);
    paintGhost(validPlacement(p));
  } else {
    setGhostVisible(false);
  }
});
canvas.addEventListener("pointerup", (e) => {
  if (!pointerStart) return;
  const clickDistance = Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y);
  const click = clickDistance < 5;
  const button = pointerStart.button;
  pointerStart = null;
  if (!click || state.mode !== "SETUP") return;
  const p = getPoint(e);
  if (!p) return;
  if (button === 0) place(p);
  else if (button === 2) removeNearest(p);
});
canvas.addEventListener("pointercancel", () => { pointerStart = null; });
canvas.addEventListener("pointerleave", () => { setGhostVisible(false); });

function makeCombat() {
  state.combat = createCombat({
    scene,
    projectilesGroup,
    effectsGroup,
    setupFormation: state.formation,
    audio,
    onShake: triggerShake,
    onWaterRipple: (x, z, strength) => environment.triggerWaterRipple(x, z, strength),
    onEnd: () => {
      state.mode = "ENDED";
      setGhostVisible(false);
      environment.setMode(state.mode);
      updateHud();
    }
  });
  state.combat.setTimeScale(state.timeScale);
  if (showHpControl) state.combat.setShowAllHp(showHpControl.checked);
  if (showCalloutsControl) state.combat.setShowCallouts(showCalloutsControl.checked);
}

function startFight() {
  if (state.mode === "ENDED" || state.mode === "FIGHTING") return;
  if (!state.formation.some((u) => u.team === "blue") || !state.formation.some((u) => u.team === "red")) {
    say("Cần có quân ở cả hai phe để bắt đầu.");
    return;
  }
  clearNotice();
  makeCombat();
  state.mode = "FIGHTING";
  setGhostVisible(false);
  environment.setMode(state.mode);
  state.combat.startBattle();
  updateHud();
}

function reset() {
  if (state.combat) state.combat.clearAll();
  state.combat = null;
  state.formation = state.formation.map((entry) => {
    const model = createInsectModel(entry.id, entry.team);
    const gy = getTerrainHeight(entry.x, entry.z);
    model.group.position.set(entry.x, gy, entry.z);
    model.group.rotation.y = entry.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
    scene.add(model.group);
    return { ...entry, model, group: model.group };
  });
  state.mode = "SETUP";
  setGhostVisible(false);
  environment.setMode(state.mode);
  clearNotice();
  updateHud();
}

function clearAll() {
  if (state.combat) state.combat.clearAll();
  state.combat = null;
  for (const entry of state.formation) disposeUnit(entry);
  state.formation = [];
  state.spent = { blue: 0, red: 0 };
  state.mode = "SETUP";
  setGhostVisible(false);
  environment.setMode(state.mode);
  clearNotice();
  updateHud();
}

for (const button of document.querySelectorAll("[data-action]")) {
  button.addEventListener("click", () => {
    const action = button.dataset.action;
    if (action === "fight") startFight();
    if (action === "reset") reset();
    if (action === "clear") clearAll();
  });
}
for (const button of document.querySelectorAll("[data-preset]")) {
  button.addEventListener("click", () => loadPreset(button.dataset.preset));
}
for (const button of document.querySelectorAll("[data-team]")) {
  button.addEventListener("click", () => {
    state.selectedTeam = button.dataset.team;
    ghostTypeSync();
    updateSelectionButtons();
  });
}
for (const button of document.querySelectorAll("[data-unit]")) {
  button.addEventListener("click", () => {
    if (button.disabled) return;
    state.selectedUnit = button.dataset.unit;
    ghostTypeSync();
    updateSelectionButtons();
  });
}
if (showHpControl) showHpControl.addEventListener("change", () => state.combat?.setShowAllHp(showHpControl.checked));
if (showCalloutsControl) showCalloutsControl.addEventListener("change", () => state.combat?.setShowCallouts(showCalloutsControl.checked));

function setSpeed(val) {
  state.timeScale = Number(val) || 1;
  audio.setTimeScale(state.timeScale);
  if (state.combat) state.combat.setTimeScale(state.timeScale);
  for (const b of document.querySelectorAll("[data-speed]")) {
    b.classList.toggle("active", Number(b.dataset.speed) === state.timeScale);
  }
}
for (const button of document.querySelectorAll("[data-speed]")) {
  button.addEventListener("click", () => setSpeed(button.dataset.speed));
}

function toggleAudio() {
  const nextMuted = !audio.isMuted();
  audio.setMuted(nextMuted);
  if (audioToggleBtn) {
    audioToggleBtn.textContent = nextMuted ? "Âm: Tắt" : "Âm: Bật";
    audioToggleBtn.classList.toggle("active", !nextMuted);
  }
}
function toggleCameraView() {
  closeCamera = !closeCamera;
  camLerpTargetPos = closeCamera ? new THREE.Vector3(0, 11.5, 30.5) : new THREE.Vector3(0, 31, 74);
  camLerpLookTarget = closeCamera ? new THREE.Vector3(0, 0.6, -2.5) : new THREE.Vector3(0, 0.5, 0);
  if (camToggleBtn) {
    camToggleBtn.textContent = closeCamera ? "Cam: Cận" : "Cam: Rộng";
    camToggleBtn.classList.toggle("active", closeCamera);
  }
}
function toggleUi() {
  state.uiHidden = !state.uiHidden;
  syncBodyMode();
}
if (audioToggleBtn) audioToggleBtn.addEventListener("click", toggleAudio);
if (camToggleBtn) camToggleBtn.addEventListener("click", toggleCameraView);
if (uiToggleBtn) uiToggleBtn.addEventListener("click", toggleUi);
if (restoreUiBtn) restoreUiBtn.addEventListener("click", toggleUi);
controls.addEventListener("start", () => {
  camLerpTargetPos = null;
  camLerpLookTarget = null;
});

for (const team of ["blue", "red"]) {
  const input = el(team + "-budget");
  if (input) {
    input.addEventListener("change", () => {
      const n = Number(input.value);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
        input.value = String(state.budgets[team]);
        say("Ngân sách phải là số nguyên từ 0 trở lên.");
        return;
      }
      state.budgets[team] = Math.max(n, state.spent[team]);
      if (n < state.spent[team]) say("Đã giữ ngân sách bằng số Mật hoa đã tiêu.");
      updateHud();
    });
  }
}

addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
  if (e.code === "Space") {
    e.preventDefault();
    if (state.mode === "SETUP") startFight();
    else reset();
  } else if (e.key === "h" || e.key === "H") {
    toggleUi();
  } else if (e.key === "c" || e.key === "C") {
    toggleCameraView();
  } else if (e.key === "m" || e.key === "M") {
    toggleAudio();
  } else if (e.key === "1") setSpeed(0.2);
  else if (e.key === "2") setSpeed(0.5);
  else if (e.key === "3") setSpeed(1);
  else if (e.key === "4") setSpeed(2);
});

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize, { passive: true });
resize();
ghostTypeSync();
environment.setMode(state.mode);
updateSelectionButtons();
updateHud();

const clock = new THREE.Clock();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const clampedDt = Math.min(rawDt, 0.05);
  elapsed += clampedDt;
  if (noticeTimer > 0) {
    noticeTimer = Math.max(0, noticeTimer - clampedDt);
    if (noticeTimer === 0 && notice) notice.classList.remove("visible");
  }
  environment.update(clampedDt);

  if ((state.mode === "FIGHTING" || state.mode === "ENDED") && state.combat) {
    state.combat.stepCombat(rawDt, camera);
    environment.updateWaterActors(state.combat.getUnits());
    if (state.mode === "FIGHTING") updateHud();
  } else {
    environment.updateWaterActors([]);
  }

  if (state.mode === "SETUP") {
    for (const entry of state.formation) {
      const m = entry.model;
      for (let i = 0; i < m.legs.length; i++) {
        const leg = m.legs[i];
        const side = leg.userData?.side ?? (i % 2 === 0 ? -1 : 1);
        const p = elapsed * 2.4 + (leg.userData?.gaitPhase ?? i * 0.8);
        if (leg.userData?.isGrasshopperHind) {
          const sway = Math.sin(p) * 0.015;
          leg.rotation.y = -side * sway;
          leg.rotation.z = side * Math.max(0, sway) * 0.5;
          if (leg.userData?.kneePivot) leg.userData.kneePivot.rotation.z = -side * Math.max(0, sway) * 0.5;
          continue;
        }
        const lift = Math.max(0, Math.sin(p));
        leg.rotation.y = -side * Math.cos(p) * 0.03;
        leg.rotation.z = side * lift * 0.04;
        if (leg.userData?.kneePivot) leg.userData.kneePivot.rotation.z = -side * lift * 0.05;
      }
      if (m.body) {
        if (m.body.userData.baseScaleY === undefined) m.body.userData.baseScaleY = m.body.scale.y;
        const breathe = 1 + Math.sin(elapsed * 2.6 + entry.x + entry.z) * 0.025;
        m.body.scale.y = m.body.userData.baseScaleY * breathe;
      }
      if (Array.isArray(m.segments)) {
        for (let idx = 0; idx < m.segments.length; idx++) {
          const seg = m.segments[idx];
          const base = seg.userData?.basePos;
          if (base) {
            seg.position.x = base.x + Math.sin(elapsed * 2.2 + entry.x - idx * 0.35) * 0.025;
            seg.rotation.y = (base.restYaw || 0) + Math.cos(elapsed * 2.2 + entry.x - idx * 0.35) * 0.03;
          }
        }
      }
      if (entry.id === "mantis") {
        entry.group.rotation.z = Math.sin(elapsed * 2.8 + entry.x) * 0.05;
      }
      if (Array.isArray(m.wings)) {
        if (m.foldedWings) {
          for (const w of m.wings) {
            const side = w.userData?.side || 1;
            w.rotation.y = side * 0.04;
            w.rotation.z = side * 0.06;
          }
        } else {
          const isBee = entry.id === "bee";
          const freq = isBee ? 36 : 7;
          const amp = isBee ? 0.4 : 0.68;
          for (const w of m.wings) {
            const side = w.userData?.side || 1;
            const baseZ = w.userData?.baseZ || 0;
            w.rotation.z = baseZ + side * Math.sin(elapsed * freq) * amp;
          }
        }
      }
      if (m.hoverGroup && typeof m.hoverHeight === "number") {
        if (entry.id === "butterfly") m.hoverGroup.position.y = m.hoverHeight - Math.sin(elapsed * 7) * 0.11;
        else m.hoverGroup.position.y = m.hoverHeight + Math.sin(elapsed * 3.2 + entry.x) * 0.07;
      }
    }
  }

  // Undo previous frame's micro camera shake cleanly before OrbitControls update
  camera.position.sub(prevShakeOffset);
  if (camLerpTargetPos && camLerpLookTarget) {
    const t = Math.min(1, 7.5 * clampedDt);
    camera.position.lerp(camLerpTargetPos, t);
    controls.target.lerp(camLerpLookTarget, t);
    if (camera.position.distanceTo(camLerpTargetPos) < 0.08) {
      camera.position.copy(camLerpTargetPos);
      controls.target.copy(camLerpLookTarget);
      camLerpTargetPos = null;
      camLerpLookTarget = null;
    }
  }
  controls.update();
  if (shakeIntensity > 0.004) {
    prevShakeOffset.set(
      (Math.random() - 0.5) * shakeIntensity * 0.8,
      (Math.random() - 0.5) * shakeIntensity * 0.6,
      (Math.random() - 0.5) * shakeIntensity * 0.8
    );
    camera.position.add(prevShakeOffset);
    shakeIntensity *= Math.exp(-12 * clampedDt);
  } else {
    prevShakeOffset.set(0, 0, 0);
    shakeIntensity = 0;
  }

  renderer.render(scene, camera);
}
animate();
