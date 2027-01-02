import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ARENA, BATTLE_PRESETS, DEFAULT_BUDGET, UNITS } from "./units.js";
import { createInsectModel } from "./models.js";
import { createCombat } from "./combat.js";
import { createEnvironment } from "./environment.js";
import { createAudioController } from "./audio.js";
import { createCameraController } from "./camera.js";
import { poseSoldierIdle } from "./combat/soldierAnimations.js";
import { buildTacticalScenarios, runTacticalBenchmark } from "./tacticalBench.js";
import {
  WATER_LEVEL,
  MAP_THEMES,
  setActiveMap,
  getActiveMap,
  getActiveMapId,
  getTerrainHeight,
  getWaterInfo,
  getInitialWaterSpawnY,
  getSurfaceEffect,
  isPlacementBlocked
} from "./terrain.js";

const canvas = document.querySelector("#arena");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Canvas #arena is required.");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 650);
camera.position.set(0, 42, 98);
camera.lookAt(0, 0.5, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

let environment = createEnvironment(scene, ARENA);
const audio = createAudioController();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.minDistance = 8;
controls.maxDistance = 210;
controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
controls.mouseButtons.RIGHT = null;
controls.update();

const state = {
  mode: "SETUP", // SETUP | FIGHTING | PAUSED | ENDED
  selectedTeam: "blue",
  selectedUnit: "ant",
  selectedRoster: "insects", // insects | soldiers
  timeScale: 1,
  budgets: { blue: DEFAULT_BUDGET, red: DEFAULT_BUDGET },
  spent: { blue: 0, red: 0 },
  formation: [],
  combat: null,
  uiHidden: false,
  autoTactics: true,
  inspectedUnit: null,
  hoveredUnit: null
};

const projectilesGroup = new THREE.Group();
const effectsGroup = new THREE.Group();
scene.add(projectilesGroup, effectsGroup);

const el = (id) => document.getElementById(id);
const resultBanner = el("result-banner");
const resultTitle = el("result-title");
const resultReason = el("result-reason");
const resultStats = el("result-stats");
const notice = el("notice");
const mapHintEl = el("map-hint");
const matchStateBadge = el("match-state-badge");
const camStatusChip = el("cam-status-chip");
const pauseBtn = el("pause-btn");
const showHpControl = el("show-hp");
const showCalloutsControl = el("show-callouts");
const debugAiControl = el("debug-ai");
const squadDebugHud = el("squad-debug-hud");
const debugBlueRow = el("debug-blue-row");
const debugRedRow = el("debug-red-row");
const autoTacticsBtn = el("toggle-auto-tactics");
const audioToggleBtn = el("toggle-audio");
const audioVolumeSlider = el("audio-volume");
const uiToggleBtn = el("toggle-ui");
const restoreUiBtn = el("restore-ui");
const inspectCard = el("unit-inspect-card");
const inspectTeamEl = el("inspect-team");
const inspectNameEl = el("inspect-name");
const inspectRoleEl = el("inspect-role");
const inspectHpFill = el("inspect-hp-fill");
const inspectHpText = el("inspect-hp-text");
const inspectStatusEl = el("inspect-status");
const inspectFollowBtn = el("inspect-follow-btn");
const inspectClearBtn = el("inspect-clear-btn");
const offscreenContainer = el("offscreen-markers");

let shakeIntensity = 0;
let noticeTimer = 0;
let offscreenTick = 0;
const prevShakeOffset = new THREE.Vector3();

const CAM_LABELS = Object.freeze({
  overview: "Toàn sân",
  action: "Theo trận",
  closeup: "Cận cảnh",
  follow: "Theo đơn vị"
});

const camCtrl = createCameraController(camera, controls, {
  onModeChange: (camMode, unit) => {
    for (const btn of document.querySelectorAll("[data-cam-mode]")) {
      btn.classList.toggle("active", btn.dataset.camMode === camMode);
    }
    if (camStatusChip) {
      camStatusChip.textContent =
        camMode === "follow" && unit
          ? `Cam: Theo ${unit.definition.shortName}`
          : `Cam: ${CAM_LABELS[camMode] || "Toàn sân"}`;
    }
  }
});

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
  document.body.classList.toggle("mode-paused", state.mode === "PAUSED");
  document.body.classList.toggle("mode-ended", state.mode === "ENDED");
  document.body.classList.toggle("ui-hidden", state.uiHidden);
  if (restoreUiBtn) restoreUiBtn.hidden = !state.uiHidden;
  if (pauseBtn) {
    pauseBtn.hidden = state.mode !== "FIGHTING" && state.mode !== "PAUSED";
    pauseBtn.textContent = state.mode === "PAUSED" ? "Tiếp tục (P)" : "Tạm dừng (P)";
  }
}

function updateMapButtons() {
  const cfg = getActiveMap();
  for (const btn of document.querySelectorAll("[data-map]")) {
    btn.classList.toggle("active", btn.dataset.map === cfg.id);
  }
  if (mapHintEl) mapHintEl.textContent = `${cfg.badge}: ${cfg.gameplayHint}`;
}

function switchMap(mapId) {
  if (state.mode !== "SETUP") {
    reset();
  }
  setActiveMap(mapId);
  environment.dispose();
  environment = createEnvironment(scene, ARENA);
  environment.setMode(state.mode);
  updateMapButtons();

  // Re-seat existing setup units cleanly onto the new terrain (remove any colliding with new solid obstacles)
  let removedCount = 0;
  const kept = [];
  for (const entry of state.formation) {
    const def = UNITS[entry.id];
    if (isPlacementBlocked(entry.x, entry.z, def.radius)) {
      state.spent[entry.team] -= def.cost;
      disposeUnit(entry);
      removedCount++;
    } else {
      const gy = getTerrainHeight(entry.x, entry.z);
      const w = getWaterInfo(entry.x, entry.z);
      entry.group.position.y = w.isDeep ? Math.max(gy, WATER_LEVEL - 0.16) : gy;
      kept.push(entry);
    }
  }
  state.formation = kept;
  const cfg = getActiveMap();
  say(
    removedCount > 0
      ? `Đã chuyển sân ${cfg.name} (đã gỡ ${removedCount} quân trùng vật cản mới).`
      : `Đã chuyển sang sân: ${cfg.name} — ${cfg.badge}!`
  );
  audio.playUiPlace(false);
  updateHud();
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

function describeUnitStatus(u) {
  if (!u) return "";
  if (state.mode === "SETUP") return "Đang dàn trận";
  if (!u.alive) return "Đã bị hạ gục";
  if (u.definition?.isHuman && u.sq) {
    const extraRes =
      u.definition.soldierRole === "medic" ? ` · Hồi ${u.sq.healCharges}/${u.sq.maxHealCharges}` :
      u.definition.soldierRole === "rifle" ? ` · Lựu đạn ${u.sq.grenades}/1` : "";
    const traumaParts = [];
    if (u.sq.severedLeg) traumaParts.push(u.sq.isBleeding ? "ĐỨT CHÂN (CHẢY MÁU!)" : "ĐỨT CHÂN (Đã garô)");
    if (u.sq.severedArm) traumaParts.push(u.sq.isBleeding ? "ĐỨT TAY (CHẢY MÁU!)" : "ĐỨT TAY (Đã garô)");
    if (u.sq.fractureLeg) traumaParts.push("GÃY CHÂN (-48% tốc độ)");
    if (u.sq.fractureArm) traumaParts.push("GÃY TAY (-20% CX)");
    if (u.sq.treatedLegSplint && !u.sq.fractureLeg && !u.sq.severedLeg) traumaParts.push("Đã nẹp chân");
    if (u.sq.treatedArmSplint && !u.sq.fractureArm && !u.sq.severedArm) traumaParts.push("Đã nẹp tay");
    const traumaTag = traumaParts.length ? ` · [${traumaParts.join(", ")}]` : "";
    const moraleTag = u.sq.moralePenaltyTimer > 0 ? " · Tinh thần -10% ROF" : "";
    const ammoTag = ` · Đạn ${u.sq.ammo}/${u.sq.maxAmmo}${extraRes}${traumaTag}${moraleTag}`;
    if (u.flipAir || u.flipRecoverAir) return "Bị hất văng ngửa trên không!" + ammoTag;
    if (u.flipTimer > 0) {
      const fp = 1 - u.flipTimer / Math.max(0.4, u.flipDuration || 1.85);
      if (fp < 0.44) return "Bị hất ngã ngửa tiếp đất!" + ammoTag;
      return "Đang chống tay kỹ thuật đứng dậy!" + ammoTag;
    }
    if (u.rightingTimer > 0) return "Đang bật đứng dậy vào tư thế bắn!" + ammoTag;
    if (u.hitStaggerTimer > 0 && u.hitTier >= 2) return "Bị đánh loạng choạng — mất nhịp bắn!" + ammoTag;
    if (u.rootTimer > 0) return "Bị trói tơ — cần Hỗ Trợ gỡ!" + ammoTag;
    const st = u.sq.state;
    if (st === "celebrate") return "Đang ăn mừng chiến thắng!";
    if (st === "grenade_throw") return "Đang ném lựu đạn vào cụm địch!" + ammoTag;
    if (st === "wounded_retreat") return "Dưới 30% HP — đang lùi về phía Hỗ Trợ!" + ammoTag;
    if (st === "center_peel") return "Rút lui cuốn chiếu (Center Peel) xuyên qua đội hình!" + ammoTag;
    if (st === "retreat_bound") return "Đang lùi luân phiên (Combat Glide) giữ khoảng cách!" + ammoTag;
    if (st === "rush_bound") return "Chạy nước rút 3–5 giây (IMT Rush) chiếm vị trí!" + ammoTag;
    if (st === "high_crawl") return "Bò cao (IMT High Crawl · -30% DMG) xuyên cỏ cao!" + ammoTag;
    if (st === "low_crawl") return "Bò thấp (IMT Low Crawl · -30% DMG) tránh hỏa lực!" + ammoTag;
    if (st === "drop_roll") return "Đổ người lăn gọn sau vật chắn!" + ammoTag;
    if (st === "search_assess") return "Quét & đánh giá khu vực (Search & Assess)!" + ammoTag;
    if (st === "security_halt") return "Dừng cảnh giới 360° (SLLS)!" + ammoTag;
    if (st === "investigate") return "Mất tầm nhìn — tiến tới vị trí cuối cùng thấy địch!" + ammoTag;
    if (st === "retreat_panic") return "Đang vừa lùi (Combat Glide) vừa bắn cầm cự!" + ammoTag;
    if (st === "reload") {
      if (u.definition.soldierRole === "support") return "Đang mở nắp M249 thay dây đạn!";
      if (u.definition.soldierRole === "medic") return "Đang thay băng tiểu liên MP7!";
      return u.sq.isTacticalReload
        ? "Thay băng chiến thuật (cất băng thừa vào túi xả)!"
        : "Nạp đạn khẩn cấp (Workspace Reload & đập khóa nòng)!";
    }
    if (st === "tccc_treat") return "Quân Y đang quỳ áp sát garô cầm máu / nẹp xương TCCC!" + ammoTag;
    if (st === "seated_fire") return "Bị đứt chân — đang ngồi tại chỗ bắn tự vệ!" + ammoTag;
    if (st === "downed_crawl") return "Bị đứt chân — đang trườn chậm về phía Quân Y / góc bắn!" + ammoTag;
    if (st === "water_submerge") return "Ngụp phục kích dưới hồ sâu (Crocodile Stalk — tàng hình tầm xa)!" + ammoTag;
    if (st === "water_popup") return "TRỒI DẬY PHỤC KÍCH TỪ HỒ NƯỚC (+30% tốc bắn & sát thương)!" + ammoTag;
    if (st === "water_wade") return "Lội nước sâu kiểu đặc nhiệm (High Port giữ súng khô ráo)" + ammoTag;
    if (st === "grass_stalk") return "Đang ẩn mình trong bãi cỏ voi cao (sẵn sàng phục kích +25% DMG)!" + ammoTag;
    if (st === "check_ally") return "Đang quay nhìn kiểm tra đồng đội!" + ammoTag;
    if (st === "alert") return "Phát hiện mục tiêu — báo cáo 3D & tín hiệu tay TC 3-21.60!" + ammoTag;
    if (st === "evade") return "Đang nhào lộn né đòn báo trước!" + ammoTag;
    if (st === "heal_prep") return "Đang mở túi sơ cứu IFAK!" + ammoTag;
    if (st === "support_heal") return "Quân Y đang chạy áp sát tới đồng đội bị thương!" + ammoTag;
    if (st === "mark_prep") return "Đang bật tia laser ngắm đánh dấu mục tiêu!" + ammoTag;
    if (st === "bipod_plant") return "Đang hạ chân chống M249 giữ vị trí!" + ammoTag;
    if (st === "cover_scan") return "Vật chắn lộ góc — đang quan sát tìm chỗ nấp mới" + ammoTag;
    if (st === "cover_look") return "Đang nhìn xác định vật chắn để chạy tới" + ammoTag;
    if (st === "cover_move") return (u.sq.highReadyClose ? "Nâng nòng an toàn (High Ready) · " : "") + "Đang di chuyển chiến thuật tới vật chắn" + ammoTag;
    if (st === "cover_fire") return "Tì ốp lót tay ló bắn (Slicing the Pie · +10% CX · -35% DMG)" + ammoTag;
    if (st === "overwatch_hold") return "Đang giữ mục tiêu yểm trợ đồng đội đổi vị trí" + ammoTag;
    if (st === "regroup") return "Nhịp nghỉ ngắn — kiểm tra đồng đội & đổi mục tiêu" + ammoTag;
    if (st === "counter") return "Đang phối hợp phản công" + ammoTag;
    return "Đang tuần tra đội hình Low-Ready" + ammoTag;
  }
  if (u.isDrowning) return "Đang đuối nước!";
  if (u.coilTimer > 0) return "Đang quấn siết tiêm độc";
  if (u.constrictedBy) return "Bị Rết quấn siết";
  if (u.grappleTimer > 0) return "Đang kẹp nâng đối thủ";
  if (u.grappledBy) return "Bị Bọ Kẹp kìm chặt";
  if (u.flipTimer > 0 || u.flipAir) return "Bị hất lật ngửa";
  if (u.rootTimer > 0) return "Bị trói tơ";
  if (u.ambushBonusTimer > 0) return "Đang tập kích bất ngờ từ bụi cỏ voi (+25% DMG)!";
  if (u.isConcealedGrass) return "Đang rình rập ẩn mình trong bãi cỏ voi cao!";
  if (u.isSwimming) return "Đang bơi xuyên hồ";
  const w = getWaterInfo(u.group.position.x, u.group.position.z);
  const surf = getSurfaceEffect(u.group.position.x, u.group.position.z);
  if (w.inWater) return w.isDeep ? "Đang lội hồ sâu" : "Đang lội bờ nông";
  if (surf.highGround) return "Vị trí cao (+15% sát thương)";
  if (u.poisonTimer > 0) return "Đang trúng độc";
  if (u.inCombatRange) return "Đang giao tranh trực diện";
  return "Đang tiến công";
}

function updateInspectCard() {
  if (!inspectCard) return;
  const active = state.inspectedUnit || state.hoveredUnit;
  if (!active || (state.combat && !active.alive && !active.dying)) {
    inspectCard.hidden = true;
    return;
  }
  const def = active.definition || UNITS[active.id];
  if (!def) {
    inspectCard.hidden = true;
    return;
  }
  inspectCard.hidden = false;
  const hp = typeof active.hp === "number" ? Math.max(0, Math.ceil(active.hp)) : def.hp;
  const maxHp = active.maxHp || def.hp;
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  if (inspectTeamEl) {
    inspectTeamEl.textContent = active.team === "blue" ? "Phe Xanh" : "Phe Đỏ";
    inspectTeamEl.className = "inspect-team " + active.team;
  }
  if (inspectNameEl) inspectNameEl.textContent = def.name;
  if (inspectRoleEl) inspectRoleEl.textContent = def.role || "";
  if (inspectHpFill) {
    inspectHpFill.style.width = pct.toFixed(1) + "%";
    inspectHpFill.style.background =
      pct > 50 ? "linear-gradient(90deg, #16a34a, #4ade80)" :
      pct > 25 ? "linear-gradient(90deg, #d97706, #fbbf24)" :
      "linear-gradient(90deg, #dc2626, #f87171)";
  }
  if (inspectHpText) inspectHpText.textContent = `${hp} / ${maxHp}`;
  if (inspectStatusEl) inspectStatusEl.textContent = describeUnitStatus(active);
  if (inspectFollowBtn) {
    const canFollow = Boolean(state.combat && active.alive);
    inspectFollowBtn.disabled = !canFollow;
    inspectFollowBtn.textContent =
      camCtrl.getMode() === "follow" && camCtrl.getFollowUnit() === active
        ? "Đang theo dõi"
        : "Theo dõi quân này";
  }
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

  if (matchStateBadge) {
    matchStateBadge.className = "state-badge state-" + state.mode.toLowerCase();
    matchStateBadge.textContent =
      state.mode === "FIGHTING" ? "ĐANG GIAO TRANH" :
      state.mode === "PAUSED" ? "TẠM DỪNG" :
      state.mode === "ENDED" ? "KẾT THÚC" : "DÀN TRẬN";
  }

  const timerEl = el("battle-timer");
  if (timerEl) {
    timerEl.textContent = state.combat ? formatTimer(state.combat.elapsed) : "00:00";
  }

  if (resultBanner) {
    resultBanner.hidden = state.mode !== "ENDED";
    if (state.mode === "ENDED" && state.combat) {
      const st = state.combat.getStats();
      if (resultTitle) {
        resultTitle.textContent =
          st.result === "blue" ? "Phe Xanh chiến thắng!" :
          st.result === "red" ? "Phe Đỏ chiến thắng!" : "Trận đấu hòa!";
      }
      if (resultReason) resultReason.textContent = st.endReason || "";
      if (resultStats) {
        resultStats.textContent =
          `Thời gian ${formatTimer(st.elapsed)} · Xanh còn ${st.blueAlive}/${st.blueTotal} (DMG ${st.damage.blue}) · Đỏ còn ${st.redAlive}/${st.redTotal} (DMG ${st.damage.red})`;
      }
    }
  }
  for (const button of document.querySelectorAll("[data-action='fight']")) {
    button.disabled = state.mode !== "SETUP";
  }
  updateSquadDebugHud();
  updateInspectCard();
  syncBodyMode();
}

function updateSquadDebugHud() {
  if (!squadDebugHud) return;
  const show = Boolean(debugAiControl?.checked && state.combat && state.mode !== "SETUP");
  squadDebugHud.hidden = !show;
  if (!show) return;
  const dirs = state.combat.getStats().directors;
  const fmt = (label, d) =>
    d && d.aliveCount > 0
      ? `${label}: [${d.stageVi}] · ${d.formationVi} · ${d.moveTechVi || ""} · ${d.postureVi} (x${d.forceRatio})`
      : "";
  if (debugBlueRow) debugBlueRow.textContent = fmt("Tiểu đội Xanh", dirs?.blue);
  if (debugRedRow) debugRedRow.textContent = fmt("Tiểu đội Đỏ", dirs?.red);
  if (autoTacticsBtn) {
    autoTacticsBtn.textContent = state.autoTactics ? "Chiến thuật tự động: Bật" : "Chiến thuật tự động: Tắt";
    autoTacticsBtn.classList.toggle("active", state.autoTactics);
  }
}

function disposeUnit(entry) {
  if (entry.group.parent) entry.group.parent.remove(entry.group);
  entry.group.traverse((o) => {
    if (o.isMesh && (o.userData?.ownedForGhost || o.material?.userData?.unitOwnedHighlight)) {
      if (o.userData?.ownedForGhost && o.geometry) o.geometry.dispose();
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (m && (o.userData?.ownedForGhost || m.userData?.unitOwnedHighlight)) m.dispose();
      }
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
  if (fresh.isHumanModel) poseSoldierIdle(fresh, 0, 0);
  for (const child of [...ghost.children]) {
    ghost.remove(child);
    child.traverse((o) => {
      if (o.isMesh && o.material?.userData?.ghostMaterial) o.material.dispose();
    });
  }
  fresh.group.traverse((o) => {
    if (o.isMesh) {
      if (
        o.name === "contact-shadow" ||
        o.name === "slow-indicator" ||
        o.name === "team-ring" ||
        o.name === "highlight-ring" ||
        o.name === "cover-arc" ||
        o.name === "hand-reload-mag" ||
        o.name === "aim-laser-beam" ||
        o.name.startsWith("med-charge-pip-") ||
        o.parent?.name === "hand-med-beacon" ||
        o.parent?.name === "hand-frag-grenade" ||
        o.parent?.name === "alert-chevron"
      ) {
        o.visible = false;
        if (o.material?.userData?.unitOwnedHighlight) o.material.dispose();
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
  ghost.scale.copy(fresh.group.scale);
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

// Pick nearest insect under the cursor for hover/click inspection & follow camera!
function pickUnitAtPoint(point) {
  if (!point) return null;
  const list = state.combat ? state.combat.getUnits() : state.formation;
  let best = null;
  let bestD = Infinity;
  for (const u of list) {
    if (state.combat && !u.alive) continue;
    const ux = u.group.position.x;
    const uz = u.group.position.z;
    const def = u.definition || UNITS[u.id];
    const pickR = Math.max(1.15, (def?.radius || 0.7) * 1.65);
    const d = Math.hypot(point.x - ux, point.z - uz);
    if (d <= pickR && d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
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
    if (o.isMesh && o.material?.userData?.ghostMaterial && o.material?.color) {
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
    say("Không thể đặt quân chồng lên vật cản.");
    return;
  }
  if (!validPlacement(point)) {
    say("Vị trí không hợp lệ hoặc không đủ Mật hoa.");
    return;
  }
  const model = createInsectModel(state.selectedUnit, state.selectedTeam);
  const placeY = getInitialWaterSpawnY(state.selectedUnit, point.x, point.z);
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
  if (state.inspectedUnit === best) state.inspectedUnit = null;
  disposeUnit(best);
  audio.playUiPlace(true);
  updateHud();
}

// Automatically nudge any preset unit that overlaps an obstacle on the currently active map!
function findSafeSpawnCoords(x, z, radius, team) {
  const minX = team === "blue" ? -ARENA.halfWidth + 2 : 1.5;
  const maxX = team === "blue" ? -1.5 : ARENA.halfWidth - 2;
  if (!isPlacementBlocked(x, z, radius)) return { x, z };
  for (let r = 1.6; r <= 7.5; r += 1.5) {
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      const cx = THREE.MathUtils.clamp(x + Math.cos(a) * r, minX, maxX);
      const cz = THREE.MathUtils.clamp(z + Math.sin(a) * r, -ARENA.halfDepth + 2, ARENA.halfDepth - 2);
      if (!isPlacementBlocked(cx, cz, radius)) return { x: cx, z: cz };
    }
  }
  return { x, z };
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
    const pos = findSafeSpawnCoords(item.x, item.z, def.radius, item.team);
    const model = createInsectModel(item.id, item.team);
    const placeY = getInitialWaterSpawnY(item.id, pos.x, pos.z);
    model.group.position.set(pos.x, placeY, pos.z);
    model.group.rotation.y = item.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
    scene.add(model.group);
    state.formation.push({ id: item.id, team: item.team, x: pos.x, z: pos.z, model, group: model.group });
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
  const hovered = pickUnitAtPoint(p);
  if (hovered !== state.hoveredUnit) {
    if (state.hoveredUnit && !state.combat && state.hoveredUnit.model?.highlightRing) {
      state.hoveredUnit.model.highlightRing.visible = state.inspectedUnit === state.hoveredUnit;
    }
    state.hoveredUnit = hovered;
    if (state.combat) state.combat.setHoveredUnit(hovered);
    else if (hovered?.model?.highlightRing) hovered.model.highlightRing.visible = true;
    updateInspectCard();
  }

  if (state.mode === "SETUP") {
    const gy = getTerrainHeight(p.x, p.z);
    const w = getWaterInfo(p.x, p.z);
    const py = getInitialWaterSpawnY(state.selectedUnit, p.x, p.z);
    ghost.position.set(p.x, py, p.z);
    ghostRingGroup.position.set(p.x, w.inWater ? WATER_LEVEL + 0.015 : gy, p.z);
    setGhostVisible(!hovered);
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
  if (!click) return;
  const p = getPoint(e);
  if (!p) return;

  if (state.mode === "SETUP") {
    if (button === 0) place(p);
    else if (button === 2) removeNearest(p);
  } else if (button === 0) {
    // Click any fighter during FIGHTING / PAUSED / ENDED to inspect & highlight it!
    const picked = pickUnitAtPoint(p);
    state.inspectedUnit = picked;
    if (state.combat) state.combat.setSelectedUnit(picked);
    updateInspectCard();
  }
});
canvas.addEventListener("pointercancel", () => { pointerStart = null; });
canvas.addEventListener("pointerleave", () => {
  setGhostVisible(false);
  state.hoveredUnit = null;
  if (state.combat) state.combat.setHoveredUnit(null);
  updateInspectCard();
});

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
  state.combat.setAutoTactics(state.autoTactics);
  if (showHpControl) state.combat.setShowAllHp(showHpControl.checked);
  if (showCalloutsControl) state.combat.setShowCallouts(showCalloutsControl.checked);
  if (debugAiControl) state.combat.setDebugAI(debugAiControl.checked);
}

function startFight() {
  if (state.mode !== "SETUP") return;
  if (!state.formation.some((u) => u.team === "blue") || !state.formation.some((u) => u.team === "red")) {
    say("Cần có quân ở cả hai phe để bắt đầu.");
    return;
  }
  clearNotice();
  state.inspectedUnit = null;
  state.hoveredUnit = null;
  makeCombat();
  state.mode = "FIGHTING";
  setGhostVisible(false);
  environment.setMode(state.mode);
  state.combat.startBattle();
  updateHud();
}

function togglePause() {
  if (state.mode === "FIGHTING") {
    state.mode = "PAUSED";
    say("Đã tạm dừng trận đấu — bấm Tiếp tục (P) để chạy tiếp.", 2.2);
    updateHud();
  } else if (state.mode === "PAUSED") {
    state.mode = "FIGHTING";
    clearNotice();
    updateHud();
  }
}

function reset() {
  if (state.combat) state.combat.clearAll();
  state.combat = null;
  state.inspectedUnit = null;
  state.hoveredUnit = null;
  if (camCtrl.getMode() === "follow") camCtrl.setMode("overview");
  state.formation = state.formation.map((entry) => {
    const model = createInsectModel(entry.id, entry.team);
    const placeY = getInitialWaterSpawnY(entry.id, entry.x, entry.z);
    model.group.position.set(entry.x, placeY, entry.z);
    model.group.rotation.y = entry.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
    scene.add(model.group);
    return { ...entry, model, group: model.group };
  });
  state.mode = "SETUP";
  setGhostVisible(false);
  environment.setMode(state.mode);
  clearOffscreenMarkers();
  clearNotice();
  updateHud();
}

function rematchNow() {
  reset();
  startFight();
}

function clearAll() {
  if (state.combat) state.combat.clearAll();
  state.combat = null;
  state.inspectedUnit = null;
  state.hoveredUnit = null;
  if (camCtrl.getMode() === "follow") camCtrl.setMode("overview");
  for (const entry of state.formation) disposeUnit(entry);
  state.formation = [];
  state.spent = { blue: 0, red: 0 };
  state.mode = "SETUP";
  setGhostVisible(false);
  environment.setMode(state.mode);
  clearOffscreenMarkers();
  clearNotice();
  updateHud();
}

function clearOffscreenMarkers() {
  if (offscreenContainer) offscreenContainer.innerHTML = "";
}

function renderOffscreenMarkers() {
  if (!offscreenContainer) return;
  if ((state.mode !== "FIGHTING" && state.mode !== "PAUSED") || !state.combat || state.uiHidden) {
    if (offscreenContainer.childElementCount > 0) offscreenContainer.innerHTML = "";
    return;
  }
  const markers = camCtrl.computeOffscreenMarkers(state.combat, innerWidth, innerHeight);
  offscreenContainer.innerHTML = "";
  for (const m of markers) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "offscreen-marker";
    btn.style.left = m.xPx + "px";
    btn.style.top = m.yPx + "px";
    btn.title = "Nhấn để đưa camera tới điểm giao tranh này";
    btn.innerHTML = `<span class="offscreen-arrow" style="transform:rotate(${m.angleDeg}deg)">➤</span><span>Giao tranh</span>`;
    btn.addEventListener("click", () => camCtrl.focusWorldPoint(m.worldX, m.worldZ, 26));
    offscreenContainer.appendChild(btn);
  }
}

for (const button of document.querySelectorAll("[data-action]")) {
  button.addEventListener("click", () => {
    const action = button.dataset.action;
    if (action === "fight") startFight();
    if (action === "pause") togglePause();
    if (action === "reset") reset();
    if (action === "rematch") rematchNow();
    if (action === "clear") clearAll();
  });
}
for (const button of document.querySelectorAll("[data-map]")) {
  button.addEventListener("click", () => switchMap(button.dataset.map));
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
function setRosterTab(roster) {
  state.selectedRoster = roster === "soldiers" ? "soldiers" : "insects";
  const insGrid = el("unit-grid-insects");
  const solGrid = el("unit-grid-soldiers");
  if (insGrid) insGrid.hidden = state.selectedRoster !== "insects";
  if (solGrid) solGrid.hidden = state.selectedRoster !== "soldiers";
  for (const btn of document.querySelectorAll("[data-roster]")) {
    btn.classList.toggle("active", btn.dataset.roster === state.selectedRoster);
  }
  const curIsHuman = Boolean(UNITS[state.selectedUnit]?.isHuman);
  if (state.selectedRoster === "soldiers" && !curIsHuman) state.selectedUnit = "soldier_scout";
  if (state.selectedRoster === "insects" && curIsHuman) state.selectedUnit = "ant";
  ghostTypeSync();
  updateSelectionButtons();
}
for (const button of document.querySelectorAll("[data-roster]")) {
  button.addEventListener("click", () => setRosterTab(button.dataset.roster));
}
for (const button of document.querySelectorAll("[data-unit]")) {
  button.addEventListener("click", () => {
    if (button.disabled) return;
    state.selectedUnit = button.dataset.unit;
    ghostTypeSync();
    updateSelectionButtons();
  });
}
for (const button of document.querySelectorAll("[data-cam-mode]")) {
  button.addEventListener("click", () => camCtrl.setMode(button.dataset.camMode));
}
if (inspectFollowBtn) {
  inspectFollowBtn.addEventListener("click", () => {
    const target = state.inspectedUnit || state.hoveredUnit;
    if (state.combat && target && target.alive) {
      state.inspectedUnit = target;
      state.combat.setSelectedUnit(target);
      camCtrl.setMode("follow", target);
      updateInspectCard();
    }
  });
}
if (inspectClearBtn) {
  inspectClearBtn.addEventListener("click", () => {
    state.inspectedUnit = null;
    state.hoveredUnit = null;
    if (state.combat) {
      state.combat.setSelectedUnit(null);
      state.combat.setHoveredUnit(null);
    }
    if (camCtrl.getMode() === "follow") camCtrl.setMode("overview");
    updateInspectCard();
  });
}
if (showHpControl) showHpControl.addEventListener("change", () => state.combat?.setShowAllHp(showHpControl.checked));
if (showCalloutsControl) showCalloutsControl.addEventListener("change", () => state.combat?.setShowCallouts(showCalloutsControl.checked));
if (debugAiControl) {
  debugAiControl.addEventListener("change", () => {
    state.combat?.setDebugAI(debugAiControl.checked);
    updateSquadDebugHud();
  });
}
if (autoTacticsBtn) {
  autoTacticsBtn.addEventListener("click", () => {
    state.autoTactics = !state.autoTactics;
    state.combat?.setAutoTactics(state.autoTactics);
    updateSquadDebugHud();
  });
}

function setSpeed(val) {
  state.timeScale = Math.min(1, Math.max(0.1, Number(val) || 1));
  audio.setTimeScale(state.timeScale);
  if (state.combat) state.combat.setTimeScale(state.timeScale);
  for (const b of document.querySelectorAll("[data-speed]")) {
    b.classList.toggle("active", Number(b.dataset.speed) === state.timeScale);
  }
}
for (const button of document.querySelectorAll("[data-speed]")) {
  button.addEventListener("click", () => setSpeed(button.dataset.speed));
}

function syncAudioUi() {
  const muted = audio.isMuted() || audio.getVolume() <= 0.001;
  if (audioToggleBtn) {
    audioToggleBtn.textContent = muted ? "Âm: Tắt" : "Âm: Bật";
    audioToggleBtn.classList.toggle("active", !muted);
  }
  if (audioVolumeSlider && document.activeElement !== audioVolumeSlider) {
    audioVolumeSlider.value = String(Math.round((muted ? 0 : audio.getVolume()) * 100));
  }
}
function toggleAudio() {
  audio.setMuted(!audio.isMuted());
  syncAudioUi();
}
if (audioToggleBtn) audioToggleBtn.addEventListener("click", toggleAudio);
if (audioVolumeSlider) {
  audioVolumeSlider.addEventListener("input", () => {
    const v = Number(audioVolumeSlider.value) / 100;
    audio.setVolume(v);
    if (v <= 0.001) audio.setMuted(true);
    syncAudioUi();
  });
}

function cycleCameraMode() {
  const order = ["overview", "action", "closeup"];
  const cur = camCtrl.getMode();
  const idx = order.indexOf(cur);
  camCtrl.setMode(order[(idx + 1) % order.length]);
}
function toggleUi() {
  state.uiHidden = !state.uiHidden;
  syncBodyMode();
}
if (uiToggleBtn) uiToggleBtn.addEventListener("click", toggleUi);
if (restoreUiBtn) restoreUiBtn.addEventListener("click", toggleUi);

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
    else if (state.mode === "ENDED") rematchNow();
    else reset();
  } else if (e.key === "p" || e.key === "P") {
    togglePause();
  } else if (e.key === "d" || e.key === "D") {
    if (debugAiControl) {
      debugAiControl.checked = !debugAiControl.checked;
      state.combat?.setDebugAI(debugAiControl.checked);
      updateSquadDebugHud();
    }
  } else if (e.key === "h" || e.key === "H") {
    toggleUi();
  } else if (e.key === "c" || e.key === "C") {
    cycleCameraMode();
  } else if (e.key === "r" || e.key === "R") {
    camCtrl.setMode("overview");
  } else if (e.key === "m" || e.key === "M") {
    toggleAudio();
  } else if (e.key === "1") setSpeed(0.2);
  else if (e.key === "2") setSpeed(0.5);
  else if (e.key === "3") setSpeed(1);
  else if (e.key === "4") setSpeed(2);
});

// Automated multi-battle audit helper (runs full real engine headless steps cleanly for QA metrics!)
window.__INSECT_BENCH__ = {
  runSuite(scenarios) {
    const savedMap = getActiveMapId();
    const prevMuted = audio.isMuted();
    audio.setMuted(true);
    const reports = [];
    for (const sc of scenarios) {
      setActiveMap(sc.mapId || "rain_garden");
      const tempScene = new THREE.Scene();
      const pGroup = new THREE.Group();
      const eGroup = new THREE.Group();
      tempScene.add(pGroup, eGroup);
      const formation = [];
      for (const u of sc.units) {
        const def = UNITS[u.id];
        if (!def) continue;
        const pos = findSafeSpawnCoords(u.x, u.z, def.radius, u.team);
        const model = createInsectModel(u.id, u.team);
        const gy = getTerrainHeight(pos.x, pos.z);
        const w = getWaterInfo(pos.x, pos.z);
        model.group.position.set(pos.x, w.isDeep ? Math.max(gy, WATER_LEVEL - 0.16) : gy, pos.z);
        model.group.rotation.y = u.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
        tempScene.add(model.group);
        formation.push({ id: u.id, team: u.team, x: pos.x, z: pos.z, model, group: model.group });
      }
      const sim = createCombat({
        scene: tempScene,
        projectilesGroup: pGroup,
        effectsGroup: eGroup,
        setupFormation: formation
      });
      sim.setShowCallouts(false);
      sim.startBattle();
      let steps = 0;
      const dt = 0.05;
      while (!sim.getResult() && steps < 2100) {
        sim.stepCombat(dt, null);
        steps++;
      }
      const st = sim.getStats();
      const unsticks = sim.getUnits().reduce((s, u) => s + (u.unstickCount || 0), 0);
      reports.push({
        name: sc.name,
        mapId: sc.mapId || "rain_garden",
        result: st.result || "timeout",
        endReason: st.endReason,
        duration: Number(st.elapsed.toFixed(1)),
        blueAlive: st.blueAlive,
        redAlive: st.redAlive,
        unsticks,
        squad: st.squadTelemetry || { evades: 0, covers: 0, heals: 0, signals: 0 },
        stalled: !st.result || st.endReason.includes("bế tắc") || st.endReason.includes("Hết giờ")
      });
      sim.clearAll();
    }
    setActiveMap(savedMap);
    audio.setMuted(prevMuted);
    return reports;
  },
  getPresets: () => BATTLE_PRESETS,
  getMaps: () => Object.keys(MAP_THEMES),
  runTacticalSuite(matchesPerMatchup = 40, tacticalFlags = null) {
    const scenarios = buildTacticalScenarios(matchesPerMatchup);
    return runTacticalBenchmark({ scenarios, findSafeSpawnCoords, audio, tacticalFlags });
  }
};

function runBuiltInBenchIfRequested() {
  const params = new URLSearchParams(location.search);
  const mode = params.get("bench");
  if (mode === "ablation") {
    const n = Math.max(8, Math.min(40, Number(params.get("n")) || 40));
    const baseOff = {
      stage1Combat: true,
      targetScoring2A: false,
      bounding2B: false,
      staggeredReload2C: false,
      noFriendlyFire2D: false,
      dynamicForm2E: false,
      terrainBarrier2F: false,
      memoryVision2G: false,
      squadDirector3: false,
      autoTactics: true
    };
    const stepsCfg = [
      { id: "stage1_only", label: "GĐ1 (chưa GĐ2/3)", flags: { ...baseOff } },
      { id: "+2A", label: "+2A Chia mục tiêu & khóa 1s", flags: { ...baseOff, targetScoring2A: true } },
      { id: "+2B", label: "+2B Yểm hộ luân phiên", flags: { ...baseOff, targetScoring2A: true, bounding2B: true } },
      { id: "+2C", label: "+2C Nạp đạn so le", flags: { ...baseOff, targetScoring2A: true, bounding2B: true, staggeredReload2C: true } },
      { id: "+2D", label: "+2D Tránh bắn đồng đội", flags: { ...baseOff, targetScoring2A: true, bounding2B: true, staggeredReload2C: true, noFriendlyFire2D: true } },
      { id: "+2E", label: "+2E Đổi đội hình theo địch", flags: { ...baseOff, targetScoring2A: true, bounding2B: true, staggeredReload2C: true, noFriendlyFire2D: true, dynamicForm2E: true } },
      { id: "+2F", label: "+2F Lợi dụng hồ/gỗ & tránh góc", flags: { ...baseOff, targetScoring2A: true, bounding2B: true, staggeredReload2C: true, noFriendlyFire2D: true, dynamicForm2E: true, terrainBarrier2F: true } },
      { id: "+2G", label: "+2G Trí nhớ & tầm nhìn thật", flags: { ...baseOff, targetScoring2A: true, bounding2B: true, staggeredReload2C: true, noFriendlyFire2D: true, dynamicForm2E: true, terrainBarrier2F: true, memoryVision2G: true } },
      { id: "full_1_2_3", label: "FULL GĐ1 + GĐ2(A-G) + GĐ3", flags: { ...baseOff, targetScoring2A: true, bounding2B: true, staggeredReload2C: true, noFriendlyFire2D: true, dynamicForm2E: true, terrainBarrier2F: true, memoryVision2G: true, squadDirector3: true } }
    ];
    const results = stepsCfg.map((st) => ({
      id: st.id,
      label: st.label,
      summary: window.__INSECT_BENCH__.runTacticalSuite(n, st.flags)
    }));
    window.__ABLATION_BENCH_RESULT__ = results;
    const overlay = document.createElement("div");
    overlay.id = "bench-report";
    overlay.style.cssText =
      "position:fixed;inset:16px;z-index:9999;background:rgba(15,23,42,0.96);color:#f8fafc;padding:18px;border-radius:14px;overflow:auto;font-family:system-ui,sans-serif;font-size:12px;line-height:1.45;border:1px solid #334155;";
    overlay.innerHTML = `
      <h2 style="margin:0 0 10px;font-size:17px;color:#38bdf8">SO SÁNH TỪNG MỤC A-G &amp; GĐ3 (${n} TRẬN/KÈO)</h2>
      <pre id="ablation-bench-json" style="background:#0f172a;padding:10px;border-radius:8px;font-size:11px;overflow:auto">${JSON.stringify(results, null, 2)}</pre>`;
    document.body.appendChild(overlay);
    return;
  }
  if (mode === "tactical") {
    const n = Math.max(4, Math.min(80, Number(params.get("n")) || 40));
    const summary = window.__INSECT_BENCH__.runTacticalSuite(n, null);
    window.__TACTICAL_BENCH_RESULT__ = summary;
    const overlay = document.createElement("div");
    overlay.id = "bench-report";
    overlay.style.cssText =
      "position:fixed;inset:16px;z-index:9999;background:rgba(15,23,42,0.96);color:#f8fafc;padding:18px;border-radius:14px;overflow:auto;font-family:system-ui,sans-serif;font-size:13px;line-height:1.45;border:1px solid #334155;";
    const rows = summary
      .map(
        (r) =>
          `<tr style="border-bottom:1px solid #1e293b">
            <td style="padding:6px 8px;font-weight:700">${r.label}</td>
            <td style="padding:6px 8px">${r.total}</td>
            <td style="padding:6px 8px;font-weight:700;color:#4ade80">${r.winRate}% (X:${r.blueWinRate}% / Đ:${r.redWinRate}%)</td>
            <td style="padding:6px 8px;color:${r.stalls === 0 ? "#4ade80" : "#f87171"}">${r.stalls}</td>
            <td style="padding:6px 8px">${r.avgDuration}s</td>
            <td style="padding:6px 8px">${r.avgSurvivors}/4</td>
            <td style="padding:6px 8px">${r.avgMeleeCloseTime}s (${r.meleeReachedPct}%)</td>
            <td style="padding:6px 8px">${r.standoffBreachMatches} trận (${r.avgBreachSteps} bước/trận)</td>
          </tr>`
      )
      .join("");
    overlay.innerHTML = `
      <h2 style="margin:0 0 10px;font-size:18px;color:#38bdf8">BENCH CHIẾN THUẬT (${n} TRẬN/KÈO · TỔNG ${n * 3} TRẬN · ĐỔI 2 BÊN SÂN)</h2>
      <table style="width:100%;border-collapse:collapse;text-align:left">
        <thead><tr style="border-bottom:2px solid #334155;color:#94a3b8">
          <th style="padding:6px 8px">Kèo</th><th style="padding:6px 8px">Trận</th><th style="padding:6px 8px">Tỉ lệ thắng lính</th>
          <th style="padding:6px 8px">Kẹt</th><th style="padding:6px 8px">TB thời gian</th><th style="padding:6px 8px">Lính sống TB</th>
          <th style="padding:6px 8px">TB địch áp sát</th><th style="padding:6px 8px">Vi phạm &lt;60% tầm</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <pre id="tactical-bench-json" style="margin-top:12px;background:#0f172a;padding:10px;border-radius:8px;font-size:11px;overflow:auto">${JSON.stringify(summary, null, 2)}</pre>`;
    document.body.appendChild(overlay);
    return;
  }
  if (mode !== "1" && mode !== "soldiers") return;
  const mapIds = Object.keys(MAP_THEMES);
  const scenarios = [];
  if (mode === "soldiers") {
    const soldierPresets = BATTLE_PRESETS.filter((p) => p.id === "squad_vs_rhino" || p.id === "platoon_vs_swarm");
    for (const mapId of mapIds) {
      for (const preset of soldierPresets) {
        scenarios.push({ name: preset.label, mapId, units: preset.units });
      }
    }
    scenarios.push(
      {
        name: "Tiểu Đội 4 Lính vs Bọ Ngựa + Nhện",
        mapId: "rocky_outcrop",
        units: [
          { id: "soldier_scout", team: "blue", x: -14, z: -2 },
          { id: "soldier_rifle", team: "blue", x: -16, z: 2 },
          { id: "soldier_support", team: "blue", x: -19, z: -4 },
          { id: "soldier_medic", team: "blue", x: -19, z: 1 },
          { id: "mantis", team: "red", x: 12, z: -3 },
          { id: "spider", team: "red", x: 13, z: 3 },
          { id: "grasshopper", team: "red", x: 15, z: 0 }
        ]
      },
      {
        name: "Tiểu Đội 4 Lính vs Bọ Kẹp + Kiến",
        mapId: "rotten_log",
        units: [
          { id: "soldier_scout", team: "blue", x: -14, z: -1 },
          { id: "soldier_rifle", team: "blue", x: -16, z: 2 },
          { id: "soldier_support", team: "blue", x: -18, z: -3 },
          { id: "soldier_medic", team: "blue", x: -19, z: 1 },
          { id: "stag_beetle", team: "red", x: 12, z: 0 },
          { id: "ant", team: "red", x: 10, z: -3 },
          { id: "ant", team: "red", x: 10, z: 3 }
        ]
      }
    );
  } else {
    for (const mapId of mapIds) {
      for (const preset of BATTLE_PRESETS) {
        scenarios.push({
          name: preset.label,
          mapId,
          units: preset.units
        });
      }
    }
    scenarios.push(
      {
        name: "Stress: Hẻm Đá (Bọ Hung+Nhện vs Bướm+Ong)",
        mapId: "rocky_outcrop",
        units: [
          { id: "rhino", team: "blue", x: -16, z: -8 },
          { id: "spider", team: "blue", x: -18, z: 0 },
          { id: "grasshopper", team: "blue", x: -16, z: 7 },
          { id: "ant", team: "blue", x: -13, z: -2 },
          { id: "bee", team: "red", x: 18, z: -7 },
          { id: "bee", team: "red", x: 18, z: 6 },
          { id: "butterfly", team: "red", x: 20, z: 0 },
          { id: "bombardier", team: "red", x: 22, z: -2 }
        ]
      },
      {
        name: "Stress: 1 Bướm vs 1 Bọ Hung (Chống kẹt bay/đất)",
        mapId: "rain_garden",
        units: [
          { id: "butterfly", team: "blue", x: -16, z: 0 },
          { id: "rhino", team: "red", x: 16, z: 0 }
        ]
      }
    );
  }
  const reports = window.__INSECT_BENCH__.runSuite(scenarios);
  const stalled = reports.filter((r) => r.stalled).length;
  const avgDur = reports.reduce((s, r) => s + r.duration, 0) / Math.max(1, reports.length);
  const maxDur = Math.max(...reports.map((r) => r.duration));
  const minDur = Math.min(...reports.map((r) => r.duration));
  const totalUnsticks = reports.reduce((s, r) => s + r.unsticks, 0);
  const totalEvades = reports.reduce((s, r) => s + (r.squad?.evades || 0), 0);
  const totalCovers = reports.reduce((s, r) => s + (r.squad?.covers || 0), 0);
  const totalHeals = reports.reduce((s, r) => s + (r.squad?.heals || 0), 0);
  const totalSignals = reports.reduce((s, r) => s + (r.squad?.signals || 0), 0);
  const totalReloads = reports.reduce((s, r) => s + (r.squad?.reloads || 0), 0);
  const overlay = document.createElement("div");
  overlay.id = "bench-report";
  overlay.style.cssText =
    "position:fixed;inset:16px;z-index:9999;background:rgba(15,23,42,0.95);color:#f8fafc;padding:18px;border-radius:14px;overflow:auto;font-family:system-ui,sans-serif;font-size:13px;line-height:1.45;border:1px solid #334155;";
  const rows = reports
    .map(
      (r, idx) =>
        `<tr style="border-bottom:1px solid #1e293b;background:${r.stalled ? "rgba(220,38,38,0.22)" : "transparent"}">
          <td style="padding:4px 8px">${idx + 1}</td>
          <td style="padding:4px 8px">${r.name}</td>
          <td style="padding:4px 8px">${r.mapId}</td>
          <td style="padding:4px 8px;font-weight:700;color:${r.result === "blue" ? "#60a5fa" : r.result === "red" ? "#f87171" : "#fbbf24"}">${r.result.toUpperCase()}</td>
          <td style="padding:4px 8px">${r.duration}s</td>
          <td style="padding:4px 8px">${r.blueAlive}/${r.redAlive}</td>
          <td style="padding:4px 8px">${r.squad ? `${r.squad.signals}/${r.squad.evades}/${r.squad.covers}/${r.squad.heals}/${r.squad.reloads || 0}` : "-"}</td>
          <td style="padding:4px 8px">${r.endReason}</td>
        </tr>`
    )
    .join("");
  overlay.innerHTML = `
    <h2 style="margin:0 0 8px;font-size:18px;color:#4ade80">KIỂM TOÁN TỰ ĐỘNG ${reports.length} TRẬN ĐẤU (${mode === "soldiers" ? "LÍNH TÍ HON vs CÔN TRÙNG" : "4 BẢN ĐỒ + LÍNH TÍ HON"})</h2>
    <div id="bench-summary" style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px;padding:10px 12px;background:#1e293b;border-radius:10px;font-weight:700">
      <span>Tổng trận: ${reports.length}</span>
      <span style="color:${stalled === 0 ? "#4ade80" : "#f87171"}">Bị kẹt/Hết giờ: ${stalled}</span>
      <span>Thời lượng TB: ${avgDur.toFixed(1)}s (Min ${minDur.toFixed(1)}s · Max ${maxDur.toFixed(1)}s)</span>
      <span>Báo/Né/Nấp/Hồi/Nạp: ${totalSignals}/${totalEvades}/${totalCovers}/${totalHeals}/${totalReloads}</span>
      <span>Gỡ kẹt: ${totalUnsticks} · Can thiệp: 0</span>
    </div>
    <table style="width:100%;border-collapse:collapse;text-align:left">
      <thead><tr style="border-bottom:2px solid #334155;color:#94a3b8">
        <th style="padding:4px 8px">#</th><th style="padding:4px 8px">Đội hình</th><th style="padding:4px 8px">Sân</th>
        <th style="padding:4px 8px">Kết quả</th><th style="padding:4px 8px">Thời gian</th>
        <th style="padding:4px 8px">Còn X/Đ</th><th style="padding:4px 8px">Báo/Né/Nấp/Hồi/Nạp</th><th style="padding:4px 8px">Lý do kết thúc</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  document.body.appendChild(overlay);
  window.__INSECT_BENCH_RESULT__ = { total: reports.length, stalled, avgDur, minDur, maxDur, totalUnsticks, totalSignals, totalEvades, totalCovers, totalHeals, reports };
}
runBuiltInBenchIfRequested();

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize, { passive: true });
resize();
ghostTypeSync();
environment.setMode(state.mode);
updateMapButtons();
updateSelectionButtons();
syncAudioUi();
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
  if (state.mode !== "PAUSED") {
    environment.update(clampedDt);
  }

  if ((state.mode === "FIGHTING" || state.mode === "ENDED") && state.combat) {
    state.combat.stepCombat(rawDt, camera);
    environment.updateWaterActors(state.combat.getUnits());
    if (state.mode === "FIGHTING") updateHud();
  } else if (state.mode === "PAUSED" && state.combat) {
    environment.updateWaterActors(state.combat.getUnits());
  } else {
    environment.updateWaterActors([]);
  }

  if (state.mode === "SETUP") {
    for (const entry of state.formation) {
      const m = entry.model;
      if (m.isHumanModel) {
        poseSoldierIdle(m, elapsed, entry.x * 0.7 + entry.z * 0.5);
        continue;
      }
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

  // Smooth camera tracking + micro shake!
  camera.position.sub(prevShakeOffset);
  camCtrl.update(clampedDt, { gameMode: state.mode, combat: state.combat });
  controls.update();
  if (shakeIntensity > 0.004 && state.mode !== "PAUSED") {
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

  offscreenTick += clampedDt;
  if (offscreenTick >= 0.14) {
    offscreenTick = 0;
    renderOffscreenMarkers();
  }

  renderer.render(scene, camera);
}
animate();
