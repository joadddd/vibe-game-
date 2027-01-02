import * as THREE from "three";
import {
  getWaterInfo,
  getSurfaceEffect,
  isInTallGrass,
  findBestCoverSlot,
  findWaterAmbushSpot,
  findElephantGrassSpot,
  computeObstacleAvoidSteer,
  hasLineOfSight,
  isUnsafeRetreatPoint,
  computeSafeRetreatDir,
  findFiringPosition
} from "../terrain.js";
import { isAirborneTarget } from "./helpers.js";
import { createSquadDirector } from "./squadDirector.js";

const _muzzleWorld = new THREE.Vector3();
const _ejectWorld = new THREE.Vector3();
const _magWorld = new THREE.Vector3();
const _wpQuat = new THREE.Quaternion();
const _barrelDir = new THREE.Vector3();

// Stances where the firearm is carried high, stowed, slung, or busy -> STRICTLY FORBIDDEN to fire or continue bursts!
const NON_FIRING_STATES = new Set([
  "water_wade",
  "water_submerge",
  "high_crawl",
  "low_crawl",
  "rush_bound",
  "center_peel",
  "drop_roll",
  "evade",
  "reload",
  "tccc_treat",
  "heal_prep",
  "grenade_throw",
  "hit_stagger",
  "check_ally",
  "downed_crawl",
  "bipod_plant",
  "celebrate",
  "alert",
  "cover_look",
  "cover_scan",
  "wounded_retreat",
  "support_heal"
]);

// Per-role magazine capacity & distinctive rapid-fire burst cadence!
const WEAPON_MAG_SPECS = Object.freeze({
  scout: { maxAmmo: 24, reloadDuration: 1.65, ejectKind: "mag", burstSize: 2, burstGap: 0.06 },
  rifle: { maxAmmo: 36, reloadDuration: 1.75, ejectKind: "mag", burstSize: 4, burstGap: 0.052 },
  support: { maxAmmo: 66, reloadDuration: 2.25, ejectKind: "box", burstSize: 6, burstGap: 0.045 },
  medic: { maxAmmo: 40, reloadDuration: 1.45, ejectKind: "smg_mag", burstSize: 5, burstGap: 0.038 }
});

// Modular feature flags allowing full gameplay AND exact A-G ablation benchmarking!
export const DEFAULT_TACTICAL_FLAGS = Object.freeze({
  stage1Combat: true,     // 1A-1F (LOS, accuracy, M249 3-burst suppress, 4-charge medic, <30% retreat, morale, grenade)
  targetScoring2A: true,  // 2A: Threat scoring + anti-overkill + >=1s target lock
  bounding2B: true,       // 2B: Alternating half-squad bounding overwatch
  staggeredReload2C: true,// 2C: Max half-squad reloading + calm <30% early reload
  noFriendlyFire2D: true, // 2D: Hold fire & sidestep if ally is on line of fire
  dynamicForm2E: true,    // 2E: Swarm cluster / Armor anvil-flank / AOE spread >=3u / Anti-air priority
  terrainBarrier2F: true, // 2F: Lake/log barrier + never back into corners or deep water
  memoryVision2G: true,   // 2G: Limited LOS vision + last-known-position memory
  squadDirector3: true,   // 3A-3F: Squad Director phases, >=60% standoff, force ratio, wedge, casualties, 8s anti-stall
  autoTactics: true       // Stage 3 player-command gate: plan only runs in Auto mode!
});

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createSquadController({
  units,
  effects,
  sfx,
  damageFn,
  applySlowFn,
  onWaterRipple = () => {},
  onShake = () => {},
  tacticalFlags = null
}) {
  const flags = { ...DEFAULT_TACTICAL_FLAGS, ...(tacticalFlags || {}) };
  const director = createSquadDirector({ units, flags });
  const dangerZones = [];
  let nextBurstId = 1;

  function setAutoTactics(enabled) {
    flags.autoTactics = Boolean(enabled);
  }

  function syncMedicPips(unit) {
    const pips = unit.model?.medChargePips;
    if (!Array.isArray(pips) || !unit.sq) return;
    const rem = unit.sq.healCharges ?? 0;
    for (let i = 0; i < pips.length; i++) {
      if (pips[i]?.material?.color) {
        pips[i].material.color.setHex(i < rem ? 0x34d399 : 0x334155);
      }
    }
  }

  function syncTraumaVisuals(unit) {
    const m = unit?.model;
    const sq = unit?.sq;
    if (!m || !sq) return;
    if (m.leftElbowPivot) m.leftElbowPivot.visible = !sq.severedArm;
    if (m.armStumpMesh) m.armStumpMesh.visible = Boolean(sq.severedArm && !sq.treatedArmTourniquet);
    if (m.armBandageMesh) m.armBandageMesh.visible = Boolean(sq.severedArm && sq.treatedArmTourniquet);
    if (m.armSplintMesh) m.armSplintMesh.visible = Boolean(!sq.severedArm && sq.treatedArmSplint);
    if (m.rightKneePivot) m.rightKneePivot.visible = !sq.severedLeg;
    if (m.legStumpMesh) m.legStumpMesh.visible = Boolean(sq.severedLeg && !sq.treatedLegTourniquet);
    if (m.legBandageMesh) m.legBandageMesh.visible = Boolean(sq.severedLeg && sq.treatedLegTourniquet);
    if (m.legSplintMesh) m.legSplintMesh.visible = Boolean(!sq.severedLeg && sq.treatedLegSplint);
  }

  function initSoldier(unit, index) {
    const jitter = ((index * 37) % 10) / 10;
    const role = unit.definition.soldierRole || "rifle";
    const magSpec = WEAPON_MAG_SPECS[role] || WEAPON_MAG_SPECS.rifle;
    const flankSector = role === "support" ? 0 : (index % 2 === 0 ? 1 : -1);
    unit.sq = {
      state: "patrol",
      reactionDelay: 0.08 + jitter * 0.24,
      // Stage 2: Staggered 0.20s - 0.40s cognitive think interval per soldier!
      thinkInterval: 0.20 + jitter * 0.20,
      thinkTimer: jitter * 0.3,
      intent: { mode: "hold", destX: unit.group.position.x, destZ: unit.group.position.z, speedFactor: 1.0, faceTarget: true },
      boundGroup: index % 2,
      flankSign: flankSector || 1,
      flankSector,
      headYaw: 0,
      headTargetYaw: 0,
      headScanTimer: 0.5 + jitter * 1.4,
      signalTimer: 0,
      signalType: "point", // TC 3-21.60 Visual Signals: "point" | "freeze" | "move" | "kneel" | "rally"
      alertColor: 0xfef08a,
      alertDone: false,
      alertPending: 0,
      // US Army Tactical Micro-Drills (Search & Assess, Slicing the Pie, 3-5s Rush Drop-Slide, Center Peel, High Ready, Tactical Reload)
      searchAssessTimer: 0,
      coverLeanAmt: 0,
      dropRollTimer: 0,
      aimRequestTimer: 0,
      wasRushing: false,
      peelCalloutAt: -99,
      highReadyClose: false,
      isTacticalReload: false,
      moveTech: "TRAVELING",
      // Stage 2A Target Lock Hysteresis (>= 1.0s)
      lockedTarget: null,
      targetLockTimer: 0,
      investigatePos: null,
      // Evade 3-beat
      evadePending: 0,
      evadeTimer: 0,
      evadeRecoverTimer: 0,
      evadeCooldown: 0,
      evadeDirX: 0,
      evadeDirZ: 1,
      pendingDangerPos: null,
      // Cover Choreography
      coverSlot: null,
      pendingCoverSlot: null,
      coverLookTimer: 0,
      coverScanTimer: 0,
      coverCheckTimer: 0.35 + jitter * 0.45,
      inCover: false,
      crouchAmt: 0,
      peekTimer: 0,
      // Role Pre-Skill Telegraphs & Stage 1 Resources!
      bipodSetup: 0,
      bipodDeployed: false,
      markPrepTimer: 0,
      markPrepTarget: null,
      healPrepTimer: 0,
      healPrepPatient: null,
      healCharges: role === "medic" ? 4 : 0,      // Stage 1C: max 4 heals/match!
      maxHealCharges: role === "medic" ? 4 : 0,
      grenades: role === "rifle" ? 1 : 0,         // Stage 1F: 1 frag grenade/match for Rifleman!
      grenadeAnimTimer: 0,
      moralePenaltyTimer: 0,                      // Stage 1E: -10% ROF for 4s on ally death (non-stacking!)
      medicBuddyScanTimer: 0.8 + jitter * 1.1,
      // Squad Rhythm & Transitions
      regroupTimer: 0,
      regroupCooldown: 3.5 + jitter * 2.0,
      waveBurstCount: 0,
      glanceBuddyTimer: 0,
      glanceBuddyPos: null,
      moveBlend: 0,
      aimBlend: 0,
      turnRateSmooth: 0,
      prevBodyYaw: unit.group.rotation.y,
      isMovingNow: false,
      // Weapon Mechanical State
      burstRemaining: 0,
      burstGap: 0,
      activeBurstId: 0,
      recoilKick: 0,
      boltCycleTimer: 0,
      dryBoltLocked: false,
      ammo: magSpec.maxAmmo,
      maxAmmo: magSpec.maxAmmo,
      reloadTimer: 0,
      reloadDuration: magSpec.reloadDuration,
      reloadStage: 0,
      reloadWaitTimer: 0,
      healCooldown: 0.5 + jitter * 0.45,
      healAnimTimer: 0,
      markCooldown: 0.35,
      allyDownTimer: 0,
      allyDownPos: null,
      celebratePhase: jitter * Math.PI * 2,
      // Battlefield Trauma & Real-Life 68W TCCC Field Care State
      fractureLeg: false,
      fractureArm: false,
      severedArm: false,
      severedLeg: false,
      isBleeding: false,
      bleedDps: 0,
      bleedVfxTick: 0,
      treatedLegSplint: false,
      treatedArmSplint: false,
      treatedArmTourniquet: false,
      treatedLegTourniquet: false,
      tcccTimer: 0,
      tcccPatient: null,
      tcccVfxTick: 0,
      beingTreatedUntil: 0,
      // Special Forces Riverine Water Ambush & Tall Elephant Grass Stealth State
      waterSubmerged: false,
      waterAmbushHoldTimer: 0,
      waterPopupTimer: 0,
      waterBreathTick: 0,
      waterAmbushCooldown: 0,
      grassAmbushReady: false,
      // Rich Telemetry
      evadeCount: 0,
      coverCount: 0,
      healCount: 0,
      signalCount: 0,
      reloadCount: 0,
      flankShots: 0,
      grenadeCount: 0,
      grenadeFFCount: 0,
      suppressionCount: 0,
      losRepositionCount: 0,
      ffHoldCount: 0,
      shotsFired: 0,
      shotsHit: 0,
      fracturesReceived: 0,
      limbsSevered: 0,
      tcccTreatments: 0,
      grassAmbushes: 0,
      waterPopups: 0
    };
    syncMedicPips(unit);
    syncTraumaVisuals(unit);
  }

  function resetAll() {
    dangerZones.length = 0;
    let idx = 0;
    for (const u of units) {
      if (u.definition.isHuman) initSoldier(u, idx++);
    }
    director.reset();
  }

  function addDangerZone(sourceUnit, point, radius, dirX = 0, dirZ = 0, isLane = false, duration = 0.72, elapsedNow = 0) {
    const hasNearbySoldiers = units.some(
      (u) =>
        u.alive &&
        u.definition.isHuman &&
        u.team !== sourceUnit.team &&
        Math.hypot(u.group.position.x - point.x, u.group.position.z - point.z) <= radius + 13
    );
    if (!hasNearbySoldiers) return;

    const foeTeam = sourceUnit.team === "blue" ? "red" : "blue";
    const mem = director.getTeam(foeTeam);
    if (elapsedNow - mem.lastDangerVfx > 0.42) {
      mem.lastDangerVfx = elapsedNow;
      effects.dangerTelegraphVfx(point, radius, dirX, dirZ, isLane, duration);
    }
    dangerZones.push({
      teamThreat: sourceUnit.team,
      x: point.x,
      z: point.z,
      radius,
      dirX,
      dirZ,
      isLane,
      remaining: duration,
      sourceUnit
    });
  }

  function triggerCounterWave(team, leaderUnit, elapsedNow, showCallout = true) {
    const mem = director.getTeam(team);
    mem.counterWaveUntil = Math.max(mem.counterWaveUntil, elapsedNow + 3.8);
    if (showCallout && elapsedNow - mem.lastCounterCallout > 4.8 && leaderUnit) {
      mem.lastCounterCallout = elapsedNow;
      if (leaderUnit.sq) {
        leaderUnit.sq.signalTimer = Math.max(leaderUnit.sq.signalTimer, 0.42);
        leaderUnit.sq.alertColor = 0xf97316;
      }
      effects.floatingText(leaderUnit.group.position, "PHẢN CÔNG!", "#fdba74", 0.84);
    }
    let offset = 0.08;
    for (const ally of units) {
      if (!ally.alive || !ally.definition.isHuman || ally.team !== team || !ally.sq || ally === leaderUnit) continue;
      if (ally.cooldown < offset) ally.cooldown = offset + ally.sq.reactionDelay * 0.25;
      offset += 0.085;
    }
  }

  function notifyEnemyKilled(killerTeam, elapsedNow) {
    const mem = director.getTeam(killerTeam);
    if (!mem) return;
    mem.lastKillAt = elapsedNow;
    for (const ally of units) {
      if (!ally.alive || !ally.definition.isHuman || ally.team !== killerTeam || !ally.sq) continue;
      if (ally.sq.evadeTimer <= 0 && ally.sq.reloadTimer <= 0 && ally.sq.searchAssessTimer <= 0) {
        // US Army Post-Engagement Protocol: Search & Assess (120-deg head + muzzle scan before relaxing!)
        ally.sq.searchAssessTimer = 0.46 + ally.sq.reactionDelay * 0.45;
      }
      if (ally.sq.evadeTimer <= 0 && ally.sq.reloadTimer <= 0 && ally.sq.regroupTimer <= 0 && ally.sq.regroupCooldown <= 0) {
        ally.sq.regroupTimer = 0.34 + ally.sq.reactionDelay * 0.45;
        ally.sq.regroupCooldown = 4.5;
      }
    }
  }

  // Called on knockdown OR death (with isDeath = true on permanent KO to trigger Stage 1E Morale!)
  function notifyAllyFallen(fallenUnit, elapsedNow, isDeath = false) {
    if (!fallenUnit.definition.isHuman) return;
    const fx = fallenUnit.group.position.x;
    const fz = fallenUnit.group.position.z;
    const mem = director.getTeam(fallenUnit.team);

    let attacker = null;
    let bestD = 9.5;
    for (const foe of units) {
      if (!foe.alive || foe.team === fallenUnit.team) continue;
      const d = Math.hypot(foe.group.position.x - fx, foe.group.position.z - fz);
      if (d < bestD) { bestD = d; attacker = foe; }
    }
    if (attacker) {
      mem.rescueTarget = attacker;
      mem.rescueUntil = elapsedNow + 4.2;
    }
    mem.overwatchUntil = Math.max(mem.overwatchUntil, elapsedNow + 3.6);
    mem.counterWaveUntil = Math.max(mem.counterWaveUntil, elapsedNow + 3.8);

    for (const ally of units) {
      if (!ally.alive || !ally.definition.isHuman || ally === fallenUnit || ally.team !== fallenUnit.team || !ally.sq) continue;
      // Stage 1E: Ally death reduces fire rate by 10% for 4s (NON-STACKING: refreshes timer only!)
      if (isDeath && flags.stage1Combat) {
        ally.sq.moralePenaltyTimer = 4.0;
      }
      const d = Math.hypot(ally.group.position.x - fx, ally.group.position.z - fz);
      if (d <= 16 && ally.sq.evadeTimer <= 0 && ally.sq.allyDownTimer <= 0 && ally.sq.reloadTimer <= 0) {
        ally.sq.allyDownTimer = 0.24 + ally.sq.reactionDelay * 0.4;
        ally.sq.allyDownPos = { x: fx, z: fz };
        ally.sq.state = "check_ally";
      }
    }
  }

  function stepDangerZones(simDt) {
    for (let i = dangerZones.length - 1; i >= 0; i--) {
      dangerZones[i].remaining -= simDt;
      if (dangerZones[i].remaining <= 0) dangerZones.splice(i, 1);
    }
  }

  function stepDirectors(elapsed, matchStale) {
    director.updateTeam("blue", elapsed, matchStale);
    director.updateTeam("red", elapsed, matchStale);
  }

  function isPointInDanger(unit, x, z) {
    for (let i = 0; i < dangerZones.length; i++) {
      const dz = dangerZones[i];
      if (dz.teamThreat === unit.team) continue;
      if (dz.isLane && Math.hypot(dz.dirX, dz.dirZ) > 0.01) {
        const rx = x - dz.x;
        const rz = z - dz.z;
        const proj = rx * dz.dirX + rz * dz.dirZ;
        const len = Math.max(5.8, dz.radius * 2.6);
        if (proj >= -1.2 && proj <= len) {
          const perp = Math.abs(rx * (-dz.dirZ) + rz * dz.dirX);
          if (perp <= Math.max(1.9, dz.radius * 0.9)) return dz;
        }
      }
      if (Math.hypot(x - dz.x, z - dz.z) <= dz.radius + 1.2) return dz;
    }
    return null;
  }

  function getOccupiedCoverSlots(excludeUnit) {
    const out = [];
    for (const u of units) {
      if (!u.alive || !u.sq || u === excludeUnit || u.team !== excludeUnit.team) continue;
      if (u.sq.coverSlot) out.push(u.sq.coverSlot);
      if (u.sq.pendingCoverSlot) out.push(u.sq.pendingCoverSlot);
    }
    return out;
  }

  function getTeamAllies(unit) {
    const list = [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.alive && u !== unit && u.team === unit.team) list.push(u);
    }
    return list;
  }

  function findNearestAliveAlly(unit) {
    let best = null;
    let bestD = Infinity;
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    for (const ally of units) {
      if (!ally.alive || ally === unit || ally.team !== unit.team || !ally.definition.isHuman) continue;
      const d = Math.hypot(ally.group.position.x - ux, ally.group.position.z - uz);
      if (d < bestD) { bestD = d; best = ally; }
    }
    return best;
  }

  // Stage 1D helper: find nearest alive allied Medic WITH remaining heal charges > 0!
  function findAvailableMedic(unit) {
    let best = null;
    let bestD = Infinity;
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    for (const ally of units) {
      if (!ally.alive || ally === unit || ally.team !== unit.team) continue;
      if (ally.definition.soldierRole !== "medic" || !ally.sq) continue;
      if (flags.stage1Combat && (ally.sq.healCharges || 0) <= 0) continue;
      const d = Math.hypot(ally.group.position.x - ux, ally.group.position.z - uz);
      if (d < bestD) { bestD = d; best = ally; }
    }
    return best;
  }

  // Stage 2D helper: check if ANY alive allied unit sits on the firing line segment (ux,uz) -> (tx,tz)!
  function hasAllyInLineOfFire(unit, tx, tz) {
    if (!flags.noFriendlyFire2D) return null;
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    const dx = tx - ux;
    const dz = tz - uz;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1.0) return null;
    for (let i = 0; i < units.length; i++) {
      const ally = units[i];
      if (!ally.alive || ally === unit || ally.team !== unit.team) continue;
      const ax = ally.group.position.x - ux;
      const az = ally.group.position.z - uz;
      const t = (ax * dx + az * dz) / lenSq;
      if (t <= 0.06 || t >= 0.94) continue;
      const perp = Math.hypot(ax - dx * t, az - dz * t);
      if (perp < 0.72 + (ally.definition.radius || 0.45) * 0.35) {
        return ally;
      }
    }
    return null;
  }

  // Stage 2C helper: enforce max half-squad reloading simultaneously!
  function canStartReload(unit, emptyUrgent = false) {
    if (!flags.staggeredReload2C) return true;
    let aliveSoldiers = 0;
    let reloadingNow = 0;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive || !u.definition.isHuman || u.team !== unit.team || !u.sq) continue;
      aliveSoldiers++;
      if (u !== unit && u.sq.reloadTimer > 0) reloadingNow++;
    }
    const maxConcurrent = Math.max(1, Math.floor(aliveSoldiers / 2));
    if (reloadingNow < maxConcurrent) return true;
    // If magazine hit 0 and waited briefly, allow after 0.55s so nobody ever deadlocks at 0 ammo!
    if (emptyUrgent && (unit.sq?.reloadWaitTimer || 0) >= 0.55) return true;
    return false;
  }

  function getWorldMarker(unit, markerObj, fallbackY = 1.05) {
    if (markerObj) {
      unit.group.updateMatrixWorld(true);
      markerObj.getWorldPosition(_muzzleWorld);
      return _muzzleWorld.clone();
    }
    const p = unit.group.position.clone();
    p.y += fallbackY;
    return p;
  }

  function startReload(unit, elapsedNow = 0) {
    const role = unit.definition.soldierRole || "rifle";
    const spec = WEAPON_MAG_SPECS[role] || WEAPON_MAG_SPECS.rifle;
    const sq = unit.sq;
    // US Army Tactical Reload (round in chamber, retain partial mag in Dump Pouch, 15% faster!) vs Emergency Speed Reload (0 ammo, drop empty mag + Bolt Slap!)
    const isTactical = sq.ammo > 0 && role !== "support" && !sq.severedArm;
    sq.isTacticalReload = isTactical;
    let dur = isTactical ? spec.reloadDuration * 0.85 : spec.reloadDuration;
    if (sq.severedArm) dur *= 1.45;
    else if (sq.fractureArm) dur *= 1.32;
    sq.reloadDuration = dur;
    sq.reloadTimer = dur;
    sq.reloadStage = 0;
    sq.reloadWaitTimer = 0;
    sq.burstRemaining = 0;
    sq.markPrepTimer = 0;
    sq.healPrepTimer = 0;
    sq.tcccTimer = 0;
    sq.tcccPatient = null;
    sq.state = "reload";
    sq.reloadCount++;
    const mem = director.getTeam(unit.team);
    mem.overwatchUntil = Math.max(mem.overwatchUntil, elapsedNow + dur + 0.8);
    mem.moverUnit = unit;
    mem.moverUntil = Math.max(mem.moverUntil, elapsedNow + 1.4);
    effects.floatingText(unit.group.position, isTactical ? "THAY BĂNG CHIẾN THUẬT!" : "NẠP ĐẠN!", "#bae6fd", 0.76);
  }

  // Battle Drill 1A: Compute realistic 3D Contact Callout (Clock Direction + Distance + Enemy Name!)
  function format3DContactReport(unit, target) {
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    const tx = target.group.position.x;
    const tz = target.group.position.z;
    const d = Math.round(Math.hypot(tx - ux, tz - uz));
    const toAngle = Math.atan2(tx - ux, tz - uz);
    const rel = wrapAngle(toAngle - unit.group.rotation.y);
    // Clock: 0 -> 12h, +PI/2 (left in Three.js) -> 9h, -PI/2 (right) -> 3h!
    const clockIdx = ((Math.round((-rel / (Math.PI * 2)) * 12) % 12) + 12) % 12;
    const clockH = clockIdx === 0 ? 12 : clockIdx;
    const foeName = (target.definition.name || "ĐỊCH").toUpperCase();
    return `ĐỊCH ${clockH}H · ${d}M · ${foeName}!`;
  }

  // Stage 1F: Rifleman Frag Grenade Cluster & Friendly-Fire Safety Evaluator!
  function tryThrowGrenade(unit, elapsedNow) {
    if (!flags.stage1Combat) return false;
    const sq = unit.sq;
    if (unit.definition.soldierRole !== "rifle" || (sq.grenades || 0) <= 0) return false;
    if (sq.severedArm || sq.fractureArm) return false;

    const mem = director.getTeam(unit.team);
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    const visibleFoes = [];
    for (const rec of mem.knownEnemies.values()) {
      if (rec.visibleNow && rec.unit.alive && !rec.isFlying) visibleFoes.push(rec);
    }
    if (visibleFoes.length < 3) return false;

    const allies = getTeamAllies(unit);
    allies.push(unit);

    let bestSpot = null;
    let bestCount = 2; // Strictly requires >= 3 bugs clustered within 2.5u!

    for (let i = 0; i < visibleFoes.length; i++) {
      const base = visibleFoes[i];
      // Lead slightly along cluster velocity (~0.45s grenade flight)
      const cx = base.lastX + base.vx * 0.42;
      const cz = base.lastZ + base.vz * 0.42;
      const throwDist = Math.hypot(cx - ux, cz - uz);
      if (throwDist < 4.5 || throwDist > 12.6) continue;

      let clusterCount = 0;
      let sumX = 0, sumZ = 0;
      for (let j = 0; j < visibleFoes.length; j++) {
        const f = visibleFoes[j];
        const fx = f.lastX + f.vx * 0.42;
        const fz = f.lastZ + f.vz * 0.42;
        if (Math.hypot(fx - cx, fz - cz) <= 2.45) {
          clusterCount++;
          sumX += fx;
          sumZ += fz;
        }
      }
      if (clusterCount < 3 || clusterCount <= bestCount) continue;

      const gx = sumX / clusterCount;
      const gz = sumZ / clusterCount;
      if (Math.hypot(gx - ux, gz - uz) < 4.2) continue;

      // STRICT AI FRIENDLY-FIRE SAFETY CHECK: never throw if ANY ally is within 3.8u of blast center!
      let allyTooClose = false;
      for (let a = 0; a < allies.length; a++) {
        const al = allies[a];
        if (!al.alive) continue;
        const dNow = Math.hypot(al.group.position.x - gx, al.group.position.z - gz);
        if (dNow < 3.85) { allyTooClose = true; break; }
      }
      if (allyTooClose) continue;

      bestCount = clusterCount;
      bestSpot = { x: gx, z: gz };
    }

    if (!bestSpot) return false;

    sq.grenades = 0;
    sq.grenadeCount++;
    sq.grenadeAnimTimer = 0.46;
    sq.state = "grenade_throw";
    unit.cooldown = Math.max(unit.cooldown, 0.52);

    const origin = getWorldMarker(unit, unit.model?.muzzleMarker, 1.25);
    const dest = new THREE.Vector3(bestSpot.x, 0.15, bestSpot.z);
    sfx.playGrenadeThrow();
    effects.floatingText(unit.group.position, "NÉM LỰU ĐẠN!", "#fbbf24", 0.88);
    // Warn nearby allies with a danger zone so nobody accidentally walks into the grenade!
    addDangerZone({ team: unit.team === "blue" ? "red" : "blue" }, dest, 2.75, 0, 0, false, 0.72, elapsedNow);

    effects.launch("soldier_grenade", origin, dest, (impact) => {
      const blastR = 2.5;
      effects.grenadeBlastVfx(impact, blastR);
      sfx.playGrenadeBlast();
      onShake(0.38);
      for (const v of units) {
        if (!v.alive) continue;
        const d = Math.hypot(v.group.position.x - impact.x, v.group.position.z - impact.z);
        if (d <= blastR) {
          const falloff = 1 - 0.45 * (d / blastR);
          const dmg = 70 * falloff;
          if (v.team === unit.team) sq.grenadeFFCount++;
          const wasAlive = v.alive;
          damageFn(unit, v, dmg, impact, { silent: true });
          if (wasAlive && !v.alive && v.team !== unit.team) {
            notifyEnemyKilled(unit.team, elapsedNow);
          }
        }
      }
    });
    return true;
  }

  // Ironclad Gun-Safety & Muzzle-Direction Gate:
  // 1) NEVER fire from High Port (water_wade), submerged (water_submerge), crawling, sprinting, evading, bandaging, reloading, or knocked down!
  // 2) NEVER fire unless torso yaw faces the target AND the actual 3D gun barrel is leveled at target (NEVER pointed upward at sky or down at feet!).
  function isStanceAllowedToFire(unit) {
    if (!unit || !unit.alive || unit.dying) return false;
    if (unit.flipAir || unit.flipRecoverAir || unit.flipTimer > 0 || unit.rightingTimer > 0 || unit.stunTimer > 0) return false;
    if (unit.constrictedBy || unit.grappledBy) return false;
    const sq = unit.sq;
    if (!sq) return false;
    if (NON_FIRING_STATES.has(sq.state)) return false;
    if (sq.waterSubmerged || sq.highReadyClose) return false;
    if (sq.reloadTimer > 0 || (sq.tcccTimer || 0) > 0 || sq.evadeTimer > 0 || sq.evadePending > 0 || (sq.dropRollTimer || 0) > 0 || (sq.grenadeAnimTimer || 0) > 0) {
      return false;
    }
    return true;
  }

  function isWeaponAlignedToTarget(unit, target) {
    if (!isStanceAllowedToFire(unit) || !target || !target.alive) return false;
    const dx = target.group.position.x - unit.group.position.x;
    const dz = target.group.position.z - unit.group.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-4) return true;
    const nx = dx / dist;
    const nz = dz / dist;
    // Torso must physically face within ~30 deg of target before trigger pull
    const desiredYaw = Math.atan2(dx, dz);
    if (Math.abs(wrapAngle(desiredYaw - unit.group.rotation.y)) > 0.54) return false;
    // Real 3D weapon barrel world-axis check (prevents shooting while muzzle is lifted upward or pointing away!)
    const wp = unit.model?.weaponPivot;
    if (wp) {
      unit.group.updateMatrixWorld(true);
      wp.getWorldQuaternion(_wpQuat);
      _barrelDir.set(0, 0, 1).applyQuaternion(_wpQuat).normalize();
      const targetAir = isAirborneTarget(target);
      // Strictly forbid upward-pointed barrel (High Port / High Ready ~ +0.55..+0.72) or ground-pointed barrel!
      if (!targetAir && _barrelDir.y > 0.24) return false;
      if (targetAir && _barrelDir.y > 0.5) return false;
      if (_barrelDir.y < -0.42) return false;
      const horizLen = Math.hypot(_barrelDir.x, _barrelDir.z);
      if (horizLen < 0.45) return false;
      const horizAlign = (_barrelDir.x * nx + _barrelDir.z * nz) / horizLen;
      if (horizAlign < 0.72) return false;
    }
    return true;
  }

  function fireSingleShot(unit, target, dmgScale = 1.0, elapsedNow = 0, burstId = 0) {
    if (!target || !target.alive) return;
    const sq = unit.sq;
    if (!isWeaponAlignedToTarget(unit, target)) {
      sq.burstRemaining = 0;
      return;
    }
    if (sq.ammo <= 0) {
      sq.dryBoltLocked = true;
      if (canStartReload(unit, true)) startReload(unit, elapsedNow);
      return;
    }

    const role = unit.definition.soldierRole || "rifle";
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    const tx = target.group.position.x;
    const tz = target.group.position.z;
    const dist = Math.hypot(tx - ux, tz - uz);

    // Stage 2D: Hold fire if an ally stepped into the line of fire mid-burst!
    if (hasAllyInLineOfFire(unit, tx, tz)) {
      sq.ffHoldCount++;
      sq.burstRemaining = 0;
      return;
    }

    const origin = getWorldMarker(unit, unit.model?.muzzleMarker, 1.15);

    // Stage 1A: Rocks, logs & stumps strictly block bullets!
    if (flags.stage1Combat && !isAirborneTarget(target)) {
      const los = hasLineOfSight(ux, uz, tx, tz);
      if (!los.clear) {
        sq.ammo = Math.max(0, sq.ammo - 1);
        sq.recoilKick = role === "support" ? 0.9 : role === "medic" ? 0.45 : 0.6;
        sq.boltCycleTimer = 0.085;
        const blockPt = new THREE.Vector3(los.hitX, 0.72, los.hitZ);
        effects.gunShotVfx(origin, blockPt, role, false);
        sq.burstRemaining = 0;
        return;
      }
    }

    sq.ammo = Math.max(0, sq.ammo - 1);
    sq.shotsFired++;
    if (sq.ammo === 0) sq.dryBoltLocked = true;

    const dest = target.group.position.clone();
    dest.y += 0.48 + (target.model?.hoverHeight || 0);

    const supportedRest = Boolean(sq.inCover && sq.state === "cover_fire");
    const injuryRecoilMult = sq.severedArm ? 1.52 : sq.fractureArm ? 1.3 : 1.0;
    sq.recoilKick = (role === "support" ? 1.0 : role === "medic" ? 0.5 : role === "scout" ? 0.78 : 0.68) * (supportedRest ? 0.75 : 1.0) * injuryRecoilMult;
    sq.boltCycleTimer = 0.085;
    unit.attackAnimDuration = role === "support" ? 0.24 : role === "medic" ? 0.14 : 0.17;
    unit.attackAnimTimer = unit.attackAnimDuration;

    if (unit.model?.ejectionPort) {
      unit.group.updateMatrixWorld(true);
      unit.model.ejectionPort.getWorldPosition(_ejectWorld);
      const yaw = unit.group.rotation.y;
      effects.shellCasingVfx(_ejectWorld, -Math.cos(yaw), Math.sin(yaw), role === "support");
    }

    // Stage 1A + TC 3-22.9 Supported Rest + Battlefield Trauma Accuracy!
    let hit = true;
    if (flags.stage1Combat) {
      const distRatio = THREE.MathUtils.clamp(dist / Math.max(1, unit.definition.range), 0, 1);
      let acc = 0.95 - 0.25 * distRatio;
      if (sq.isMovingNow || (sq.moveBlend || 0) > 0.35) acc -= 0.15;
      if (supportedRest) acc = Math.min(0.98, acc + 0.1);
      if (sq.severedArm) acc -= 0.26;
      else if (sq.fractureArm) acc -= 0.18;
      if (sq.severedLeg) acc -= 0.14;
      else if (sq.fractureLeg) acc -= 0.12;
      acc = Math.max(0.28, acc);
      hit = Math.random() <= acc;
    }

    if (!hit) {
      // Visually zip slightly wide into dirt/rock puff!
      const side = Math.random() < 0.5 ? 1 : -1;
      const spread = 0.75 + Math.random() * 0.55;
      const perpX = -(tz - uz) / Math.max(0.1, dist);
      const perpZ = (tx - ux) / Math.max(0.1, dist);
      dest.x += perpX * side * spread;
      dest.z += perpZ * side * spread;
      dest.y = Math.max(0.15, dest.y - 0.25);
      effects.gunShotVfx(origin, dest, role, false);
      if (role === "support") sfx.playHeavySupportShot();
      else if (role === "scout") sfx.playSuppressedShot();
      else if (role === "medic") sfx.playSmgBurst();
      else sfx.playRifleBurst();
      if (sq.ammo <= 0 && canStartReload(unit, true)) {
        sq.burstRemaining = 0;
        startReload(unit, elapsedNow);
      }
      return;
    }

    sq.shotsHit++;
    dest.x += (Math.random() - 0.5) * 0.2;
    dest.z += (Math.random() - 0.5) * 0.2;
    effects.gunShotVfx(origin, dest, role, true);
    if (role === "support") sfx.playHeavySupportShot();
    else if (role === "scout") sfx.playSuppressedShot();
    else if (role === "medic") sfx.playSmgBurst();
    else sfx.playRifleBurst();

    let flankBonus = 1.0;
    if (target.definition.mass >= 4.0) {
      const fFwdX = Math.sin(target.group.rotation.y);
      const fFwdZ = Math.cos(target.group.rotation.y);
      const toUX = ux - tx;
      const toUZ = uz - tz;
      const toUL = Math.hypot(toUX, toUZ) || 1;
      const dotFront = (fFwdX * toUX + fFwdZ * toUZ) / toUL;
      if (dotFront < 0.25) {
        flankBonus = 1.16;
        sq.flankShots++;
        const mem = director.getTeam(unit.team);
        if (elapsedNow - mem.lastFlankCallout > 5.5 && sq.flankShots % 4 === 1) {
          mem.lastFlankCallout = elapsedNow;
          effects.floatingText(target.group.position, "BỌC SƯỜN!", "#fde047", 0.82);
        }
      }
    }

    const wasAlive = target.alive;
    let ambushMult = 1.0;
    if ((sq.waterPopupTimer || 0) > 0) ambushMult = 1.3;
    else if (sq.grassAmbushReady) {
      ambushMult = 1.25;
      sq.grassAmbushReady = false;
      sq.grassAmbushes = (sq.grassAmbushes || 0) + 1;
      const ddx = tx - ux, ddz = tz - uz, ddl = Math.hypot(ddx, ddz) || 1;
      effects.grassAmbushBurstVfx(unit.group.position, ddx / ddl, ddz / ddl);
      sfx.playGrassRustle();
      effects.floatingText(unit.group.position, "PHỤC KÍCH CỎ VOI! +25%", "#86efac", 0.88);
    }
    unit.revealTimer = Math.max(unit.revealTimer || 0, 2.4);
    const dmg = unit.definition.damage * dmgScale * flankBonus * ambushMult;
    damageFn(unit, target, dmg, unit.group.position, { silent: true });
    if (wasAlive && !target.alive) {
      notifyEnemyKilled(unit.team, elapsedNow);
    }

    // Stage 1B: M249 SAW Suppression — 3 distinct bursts landing within 2.0s -> -30% slow (heavy mass >= 4 takes half = -15%)!
    if (role === "support" && target.alive) {
      if (flags.stage1Combat) {
        if (!Array.isArray(target.suppressionBursts)) target.suppressionBursts = [];
        // Prune bursts older than 2.0s
        while (target.suppressionBursts.length > 0 && elapsedNow - target.suppressionBursts[0].t > 2.0) {
          target.suppressionBursts.shift();
        }
        const alreadyCounted = target.suppressionBursts.some((b) => b.id === burstId);
        if (!alreadyCounted) {
          target.suppressionBursts.push({ id: burstId, t: elapsedNow });
        }
        if (target.suppressionBursts.length >= 3) {
          const isHeavyBug = target.definition.mass >= 4.0;
          const slowMult = isHeavyBug ? 0.85 : 0.70;
          applySlowFn(target, slowMult, 2.5);
          target.suppressionBursts.length = 0;
          sq.suppressionCount++;
          effects.suppressionRingVfx(target.group.position);
          effects.floatingText(target.group.position, isHeavyBug ? "ÁP CHẾ -15%!" : "ÁP CHẾ -30%!", "#fbbf24", 0.86);
        }
      } else {
        applySlowFn(target, unit.definition.slowMultiplier || 0.72, unit.definition.slowDuration || 1.9);
      }
    } else if (role === "scout" && target.alive && sq.markCooldown <= 0) {
      sq.markCooldown = 4.6;
      target.markedTimer = Math.max(target.markedTimer || 0, 5.8);
      effects.squadPingVfx(unit.group.position, target.group.position, 0x38bdf8);
      effects.floatingText(target.group.position, "ĐÁNH DẤU!", "#fde047", 0.86);
    }

    if (sq.ammo <= 0) {
      sq.burstRemaining = 0;
      if (canStartReload(unit, true)) startReload(unit, elapsedNow);
    }
  }

  // Real-Life 68W TCCC Triage Priority:
  //   1. Active arterial bleeding / untreated severed limb (immediate CAT Tourniquet!)
  //   2. Fractured leg or arm bone (SAM Splint to restore mobility & aim!)
  //   3. Downed / webbed / poisoned ally
  //   4. Wounded < 74% HP (plus self-aid if Medic himself is critically bleeding or fractured!)
  function findMedicAllyNeedingHelp(medic) {
    if (flags.stage1Combat && (medic.sq?.healCharges || 0) <= 0) return null;
    let best = null;
    let bestPriority = 0;
    const mx = medic.group.position.x;
    const mz = medic.group.position.z;
    for (const ally of units) {
      if (!ally.alive || ally.team !== medic.team) continue;
      const isSelf = ally === medic;
      const asq = ally.sq;
      const d = isSelf ? 0 : Math.hypot(ally.group.position.x - mx, ally.group.position.z - mz);
      if (d > 32.0) continue;

      const isBleeding = Boolean(asq?.isBleeding);
      const needsTq = Boolean((asq?.severedArm && !asq?.treatedArmTourniquet) || (asq?.severedLeg && !asq?.treatedLegTourniquet));
      const hasFracture = Boolean(asq?.fractureLeg || asq?.fractureArm);
      const isDebuffed = ally.slowTimer > 0 || ally.rootTimer > 0 || ally.poisonTimer > 0 || ally.blindTimer > 0;
      const isDowned = ally.flipTimer > 0 || ally.flipAir;
      const hpRatio = ally.hp / Math.max(1, ally.maxHp);

      if (isSelf && !isBleeding && !needsTq && !hasFracture && hpRatio >= 0.38) continue;

      let prio = 0;
      if (isBleeding) prio += 175;
      if (needsTq) prio += 150;
      if (hasFracture) prio += 118;
      if (isDowned) prio += 92;
      if (isDebuffed) prio += 68;
      if (hpRatio < 0.35) prio += 105;
      else if (hpRatio < 0.85) prio += (1 - hpRatio) * 95;
      if (prio > 0 && ally.definition.isHuman) prio += 22;
      if (isSelf) prio -= 14;
      prio -= d * 1.1;
      if (prio > bestPriority) {
        bestPriority = prio;
        best = { ally, dist: d, isDebuffed, isDowned, isBleeding, needsTq, hasFracture, hpRatio };
      }
    }
    return best;
  }

  // Stage 2A + 2E + 2G: Smart Target Threat Scoring + Anti-Overkill + >= 1.0s Target Lock!
  function selectTargetSmart(unit, elapsedNow, fallbackNearest) {
    const sq = unit.sq;
    const mem = director.getTeam(unit.team);
    const role = unit.definition.soldierRole || "rifle";
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;

    // Gather perceived enemies (ONLY visible/known when 2G is active!)
    const candidates = [];
    if (flags.memoryVision2G) {
      for (const rec of mem.knownEnemies.values()) {
        if (rec.visibleNow && rec.unit.alive) candidates.push(rec);
      }
    } else {
      for (const foe of units) {
        if (!foe.alive || foe.team === unit.team) continue;
        candidates.push({
          unit: foe,
          lastX: foe.group.position.x,
          lastZ: foe.group.position.z,
          vx: 0,
          vz: 0,
          visibleNow: true,
          hp: foe.hp,
          mass: foe.definition.mass,
          damage: foe.definition.damage,
          attackSpeed: foe.definition.attackSpeed,
          isRanged: foe.definition.isRanged,
          isFlying: isAirborneTarget(foe)
        });
      }
    }

    if (candidates.length === 0) {
      sq.lockedTarget = null;
      sq.targetLockTimer = 0;
      return null;
    }

    if (!flags.targetScoring2A) {
      // Legacy proximity fallback when 2A is explicitly toggled OFF for ablation testing
      let best = candidates[0].unit;
      let bestD = Infinity;
      for (const c of candidates) {
        const d = Math.hypot(c.lastX - ux, c.lastZ - uz);
        if (d < bestD) { bestD = d; best = c.unit; }
      }
      sq.lockedTarget = best;
      return best || fallbackNearest;
    }

    // Check urgent emergency break-out of target lock (enemy lunging < 4.5m or coiling/grappling an ally!)
    let emergencyTarget = null;
    let bestEmD = Infinity;
    for (const c of candidates) {
      const f = c.unit;
      const d = Math.hypot(c.lastX - ux, c.lastZ - uz);
      if (f.coilTarget?.alive || f.grappleTarget?.alive) {
        emergencyTarget = f;
        break;
      }
      if (!f.definition.isRanged && d < 4.4 && d < bestEmD) {
        bestEmD = d;
        emergencyTarget = f;
      }
    }
    if (emergencyTarget) {
      sq.lockedTarget = emergencyTarget;
      sq.targetLockTimer = Math.max(sq.targetLockTimer, 1.0);
      return emergencyTarget;
    }

    // Stage 2A Hysteresis: keep locked target for >= 1.0s if still alive & visible!
    if (sq.lockedTarget && sq.lockedTarget.alive && sq.targetLockTimer > 0) {
      const stillVisible = candidates.some((c) => c.unit === sq.lockedTarget);
      if (stillVisible) return sq.lockedTarget;
    }

    // Score all visible candidates by distance, closing speed, damage, who it is attacking, anti-air & anti-overkill!
    let bestFoe = null;
    let bestScore = -Infinity;
    const allies = getTeamAllies(unit);

    for (const c of candidates) {
      const foe = c.unit;
      const dx = c.lastX - ux;
      const dz = c.lastZ - uz;
      const d = Math.hypot(dx, dz) || 1;
      const toUsX = -dx / d;
      const toUsZ = -dz / d;
      const closingSpeed = Math.max(0, c.vx * toUsX + c.vz * toUsZ);

      let score = Math.max(0, 48 - d) * 1.2;
      score += closingSpeed * 3.8;
      score += foe.definition.damage * foe.definition.attackSpeed * 0.42;
      if (foe.markedTimer > 0) score += 9.5;
      if (mem.rescueTarget === foe && elapsedNow <= mem.rescueUntil) score += 20;

      // Who is it attacking? Bonus if threatening Medic or a wounded ally!
      for (let a = 0; a < allies.length; a++) {
        const al = allies[a];
        const ad = Math.hypot(c.lastX - al.group.position.x, c.lastZ - al.group.position.z);
        if (ad < 4.5) {
          if (al.definition.soldierRole === "medic") score += 18;
          else if (al.hp < al.maxHp * 0.45) score += 14;
        }
      }

      // Role specialization + Stage 2E Anti-Air priority!
      if (flags.dynamicForm2E && c.isFlying && (role === "scout" || role === "rifle")) score += 28;
      if (role === "support" && c.mass >= 4.0) score += 12;
      if (role === "scout" && c.mass >= 4.0 && !(foe.markedTimer > 1.0)) score += 11;
      if (role === "medic" && foe.definition.moveSpeed >= 4.6 && !(foe.slowTimer > 0.8)) score += 12;

      // LOS preference: prefer targets we ALREADY have clear sightline to!
      if (flags.stage1Combat && !c.isFlying && !hasLineOfSight(ux, uz, c.lastX, c.lastZ).clear) {
        score -= 10;
      }

      // Stage 2A Anti-Overkill: don't pile the whole squad onto a nearly-dead swarm bug already claimed!
      const existingClaims = (mem.targetClaims.get(foe) || 0) - (sq.lockedTarget === foe ? 1 : 0);
      if (candidates.length > 1 && foe.hp <= 22 && foe.definition.mass < 2.0 && existingClaims >= 1) {
        score -= 26;
      } else if (candidates.length > 2 && foe.definition.mass < 2.0 && existingClaims >= 2) {
        score -= 8 * existingClaims;
      }
      if (foe.definition.damage >= 35 && foe.definition.moveSpeed >= 5.2) score += 14;

      if (score > bestScore) {
        bestScore = score;
        bestFoe = foe;
      }
    }

    if (bestFoe && bestFoe !== sq.lockedTarget) {
      sq.lockedTarget = bestFoe;
      sq.targetLockTimer = 1.05; // Hold target for at least 1.0 second!
    }
    return sq.lockedTarget || candidates[0].unit;
  }

  function triggerSoldierAttack(unit, target, elapsedNow) {
    const role = unit.definition.soldierRole || "rifle";
    const spec = WEAPON_MAG_SPECS[role] || WEAPON_MAG_SPECS.rifle;
    const sq = unit.sq;
    if (sq.ammo <= 0) {
      if (canStartReload(unit, true)) startReload(unit, elapsedNow);
      return;
    }
    let cd = 1 / unit.definition.attackSpeed;
    const mem = director.getTeam(unit.team);
    if (elapsedNow <= mem.overwatchUntil) cd *= 0.86;
    // Stage 1E: Morale penalty (-10% ROF for 4s on ally death, non-stacking!)
    if (flags.stage1Combat && (sq.moralePenaltyTimer || 0) > 0) {
      cd /= 0.9;
    }
    // Battlefield Trauma: fractured or severed arm slows fire cadence; Water Pop-Up Ambush boosts ROF +30%!
    if (sq.severedArm) cd *= 1.32;
    else if (sq.fractureArm) cd *= 1.25;
    if ((sq.waterPopupTimer || 0) > 0) cd *= 0.77;
    cd *= 0.92 + Math.random() * 0.16;
    if (unit.blindTimer > 0) cd *= 1.25;
    unit.cooldown = cd;
    unit.inCombatRange = true;

    sq.waveBurstCount = (sq.waveBurstCount || 0) + 1;
    if (sq.waveBurstCount >= 5 && sq.regroupCooldown <= 0 && !isMeleeTooClose(unit, target)) {
      sq.waveBurstCount = 0;
      sq.regroupTimer = 0.35 + sq.reactionDelay * 0.35;
      sq.regroupCooldown = 5.2;
    }

    const burstId = nextBurstId++;
    sq.activeBurstId = burstId;
    const rounds = Math.min(spec.burstSize, sq.ammo);
    sq.burstRemaining = Math.max(0, rounds - 1);
    sq.burstGap = spec.burstGap;
    const perRoundScale = 1 / Math.max(1, spec.burstSize);
    fireSingleShot(unit, target, perRoundScale, elapsedNow, burstId);
  }

  function isMeleeTooClose(unit, foe) {
    if (!foe || !foe.alive || foe.definition.isRanged) return false;
    const d = Math.hypot(foe.group.position.x - unit.group.position.x, foe.group.position.z - unit.group.position.z);
    const ed = d - unit.definition.radius - foe.definition.radius;
    return ed < unit.definition.range * 0.6;
  }

  function findNearestVisibleMelee(unit) {
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    const maxCheck = unit.definition.range * 0.78;
    let best = null;
    let bestEd = Infinity;
    for (let i = 0; i < units.length; i++) {
      const f = units[i];
      if (!f.alive || f.team === unit.team || f.definition.isRanged) continue;
      const fx = f.group.position.x;
      const fz = f.group.position.z;
      const d = Math.hypot(fx - ux, fz - uz);
      const ed = d - unit.definition.radius - f.definition.radius;
      if (ed >= bestEd) continue;
      // Under 2G, only react to melee within direct clear LOS or enhanced peripheral hearing (< 6.5m)!
      if (flags.memoryVision2G && d > 6.5 && ed > maxCheck && !hasLineOfSight(ux, uz, fx, fz).clear) continue;
      if (flags.memoryVision2G && d > 6.5 && !hasLineOfSight(ux, uz, fx, fz).clear) continue;
      bestEd = ed;
      best = f;
    }
    return best ? { unit: best, edgeDist: bestEd } : null;
  }

  function stepSoldier(unit, ctx) {
    const {
      simDt,
      elapsed,
      floorY,
      waterNow,
      endgameSpeedBoost,
      matchStale,
      nearestEnemyFn
    } = ctx;

    if (!unit.sq) initSoldier(unit, units.indexOf(unit));
    const sq = unit.sq;
    const role = unit.definition.soldierRole || "rifle";
    const spec = WEAPON_MAG_SPECS[role] || WEAPON_MAG_SPECS.rifle;
    const mem = director.getTeam(unit.team);
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;
    const directorActive = Boolean(flags.squadDirector3 && flags.autoTactics);
    const minStandOff = unit.definition.range * 0.6;
    sq.moveTech = mem.moveTech || "TRAVELING";

    // Muzzle Discipline (High Ready): ONLY lift muzzle 45° up during peaceful non-combat patrol/march when an ally is directly < 1.65m ahead!
    // NEVER lift barrel upward during active gunfights, shallow-water combat, or while aiming!
    const peacefulMarch = sq.state === "patrol" || sq.state === "investigate";
    let allyCloseInFront = false;
    if (peacefulMarch && (sq.aimRequestTimer || 0) <= 0 && unit.attackAnimTimer <= 0) {
      const myFwdX = Math.sin(unit.group.rotation.y);
      const myFwdZ = Math.cos(unit.group.rotation.y);
      for (let ai = 0; ai < units.length; ai++) {
        const al = units[ai];
        if (!al.alive || al === unit || al.team !== unit.team || !al.definition.isHuman) continue;
        const adx = al.group.position.x - ux;
        const adz = al.group.position.z - uz;
        const ad = Math.hypot(adx, adz);
        if (ad > 0.2 && ad < 1.65 && (adx * myFwdX + adz * myFwdZ) / ad > 0.9) {
          allyCloseInFront = true;
          break;
        }
      }
    }
    sq.highReadyClose = allyCloseInFront;

    // Tick fast per-frame timers
    if (sq.signalTimer > 0) sq.signalTimer = Math.max(0, sq.signalTimer - simDt);
    if (sq.searchAssessTimer > 0) sq.searchAssessTimer = Math.max(0, sq.searchAssessTimer - simDt);
    if (sq.dropRollTimer > 0) sq.dropRollTimer = Math.max(0, sq.dropRollTimer - simDt);
    if (sq.aimRequestTimer > 0) sq.aimRequestTimer = Math.max(0, sq.aimRequestTimer - simDt);
    if (sq.evadeCooldown > 0) sq.evadeCooldown = Math.max(0, sq.evadeCooldown - simDt);
    if (sq.evadeRecoverTimer > 0) sq.evadeRecoverTimer = Math.max(0, sq.evadeRecoverTimer - simDt);
    if (sq.recoilKick > 0) sq.recoilKick = Math.max(0, sq.recoilKick - simDt * 6.5);
    if (sq.boltCycleTimer > 0) sq.boltCycleTimer = Math.max(0, sq.boltCycleTimer - simDt);
    if (sq.healCooldown > 0) sq.healCooldown = Math.max(0, sq.healCooldown - simDt);
    if (sq.healAnimTimer > 0) sq.healAnimTimer = Math.max(0, sq.healAnimTimer - simDt);
    if (sq.grenadeAnimTimer > 0) sq.grenadeAnimTimer = Math.max(0, sq.grenadeAnimTimer - simDt);
    if (sq.markCooldown > 0) sq.markCooldown = Math.max(0, sq.markCooldown - simDt);
    if (sq.coverCheckTimer > 0) sq.coverCheckTimer = Math.max(0, sq.coverCheckTimer - simDt);
    if (sq.peekTimer > 0) sq.peekTimer = Math.max(0, sq.peekTimer - simDt);
    if (sq.regroupCooldown > 0) sq.regroupCooldown = Math.max(0, sq.regroupCooldown - simDt);
    if (sq.glanceBuddyTimer > 0) sq.glanceBuddyTimer = Math.max(0, sq.glanceBuddyTimer - simDt);
    if (sq.targetLockTimer > 0) sq.targetLockTimer = Math.max(0, sq.targetLockTimer - simDt);
    if (sq.moralePenaltyTimer > 0) sq.moralePenaltyTimer = Math.max(0, sq.moralePenaltyTimer - simDt);
    if (sq.waterPopupTimer > 0) sq.waterPopupTimer = Math.max(0, sq.waterPopupTimer - simDt);
    if (sq.waterAmbushCooldown > 0) sq.waterAmbushCooldown = Math.max(0, sq.waterAmbushCooldown - simDt);
    if (!waterNow.isDeep || waterNow.depth < 1.05) {
      sq.waterSubmerged = false;
      sq.waterAmbushHoldTimer = 0;
    }
    if (isInTallGrass(ux, uz) && (unit.revealTimer || 0) <= 0) {
      sq.grassAmbushReady = true;
    } else if (!isInTallGrass(ux, uz)) {
      sq.grassAmbushReady = false;
    }
    if (sq.ammo <= 0 && sq.reloadTimer <= 0) sq.reloadWaitTimer += simDt;
    else sq.reloadWaitTimer = 0;

    // Active Arterial Bleeding Tick (drains HP & drips crimson droplets until 68W Medic applies CAT Tourniquet!)
    if (sq.isBleeding && sq.bleedDps > 0) {
      damageFn(null, unit, sq.bleedDps * simDt, unit.group.position, { isDot: true });
      if (!unit.alive) return { isMoving: false, target: null };
      sq.bleedVfxTick = (sq.bleedVfxTick || 0) + simDt;
      if (sq.bleedVfxTick >= 0.48) {
        sq.bleedVfxTick = 0;
        effects.bloodDropVfx(unit.group.position, Boolean(sq.severedLeg));
      }
    }

    const surfNow = getSurfaceEffect(ux, uz);
    const inWater = waterNow.inWater && unit.group.position.y <= floorY + 0.18;
    const waterSlow = !inWater ? 1 : waterNow.isDeep ? 0.44 : 0.62;
    const traumaSpeedMult = sq.severedLeg ? 0.34 : sq.fractureLeg ? 0.52 : 1.0;
    const moveMult = unit.speedMultiplier * waterSlow * surfNow.moveMult * endgameSpeedBoost * traumaSpeedMult * (unit.hasteTimer > 0 ? unit.hasteMultiplier : 1);
    const isRooted = unit.rootTimer > 0;
    const moveSpeed = unit.definition.moveSpeed * moveMult;

    const nearestMelee = findNearestVisibleMelee(unit);

    function faceTargetSmooth(tx, tz, rate = 11.5) {
      const desired = Math.atan2(tx - ux, tz - uz);
      const diff = wrapAngle(desired - unit.group.rotation.y);
      sq.headTargetYaw = THREE.MathUtils.clamp(diff, -0.88, 0.88);
      const bodyRate = role === "support" ? rate * 0.78 : rate;
      unit.group.rotation.y += diff * Math.min(1, bodyRate * simDt);
    }

    // Safe terrain-aware movement that enforces Stage 2F & Stage 3B (supports Special Forces deep-water riverine ambush!)
    function moveToward(dirX, dirZ, speedFactor = 1.0, faceDir = true, allowCloseToMelee = false, allowDeepWater = false) {
      if (isRooted) return false;
      let mx = dirX;
      let mz = dirZ;
      const ml0 = Math.hypot(mx, mz);
      if (ml0 < 1e-4) return false;
      mx /= ml0;
      mz /= ml0;

      // Stage 3B strict stand-off guard: NEVER voluntarily move closer to a melee enemy when already inside < 60% range!
      if (directorActive && !allowCloseToMelee && nearestMelee && nearestMelee.edgeDist < minStandOff + 0.35) {
        const toMX = nearestMelee.unit.group.position.x - ux;
        const toMZ = nearestMelee.unit.group.position.z - uz;
        const toML = Math.hypot(toMX, toMZ) || 1;
        const mnx = toMX / toML;
        const mnz = toMZ / toML;
        if (mx * mnx + mz * mnz > -0.15) {
          const safe = computeSafeRetreatDir(ux, uz, -mnx, -mnz, unit.definition.radius, allowDeepWater);
          mx = safe.x;
          mz = safe.z;
        }
      }

      // Stage 2F: Prevent stepping into corners or unintended deep water (unless executing riverine water ambush!)
      if (flags.terrainBarrier2F) {
        const nextX = ux + mx * 1.4;
        const nextZ = uz + mz * 1.4;
        if (isUnsafeRetreatPoint(nextX, nextZ, unit.definition.radius * 0.6, allowDeepWater)) {
          const safe = computeSafeRetreatDir(ux, uz, mx, mz, unit.definition.radius, allowDeepWater);
          mx = safe.x;
          mz = safe.z;
        }
      }

      const steer = computeObstacleAvoidSteer(unit, mx, mz);
      const sx = mx - mz * steer;
      const sz = mz + mx * steer;
      const sl = Math.hypot(sx, sz) || 1;
      let fx = sx / sl;
      let fz = sz / sl;

      // Final post-steer stand-off clamp: strictly guarantee dot(move, toMelee) <= -0.08!
      if (directorActive && !allowCloseToMelee && nearestMelee && nearestMelee.edgeDist < minStandOff + 0.35) {
        const toMX = nearestMelee.unit.group.position.x - ux;
        const toMZ = nearestMelee.unit.group.position.z - uz;
        const toML = Math.hypot(toMX, toMZ) || 1;
        const mnx = toMX / toML;
        const mnz = toMZ / toML;
        if (fx * mnx + fz * mnz > -0.08) {
          // Project onto pure tangent/away vector guaranteed strictly moving away!
          const perpDot = fx * (-mnz) + fz * mnx;
          const side = perpDot >= 0 ? 1 : -1;
          fx = -mnx * 0.55 + (-mnz * side) * 0.83;
          fz = -mnz * 0.55 + (mnx * side) * 0.83;
        }
      }

      const ramp = 0.56 + 0.44 * THREE.MathUtils.clamp(sq.moveBlend || 0, 0, 1);
      unit.group.position.x += fx * moveSpeed * speedFactor * ramp * simDt;
      unit.group.position.z += fz * moveSpeed * speedFactor * ramp * simDt;
      if (faceDir) {
        const desiredYaw = Math.atan2(fx, fz);
        const turnRate = role === "support" ? 8.2 : role === "scout" ? 13 : 10.5;
        unit.group.rotation.y += wrapAngle(desiredYaw - unit.group.rotation.y) * Math.min(1, turnRate * simDt);
      }
      return true;
    }

    // 0. HEAVY HIT STAGGER (Tier 2)
    if (unit.hitStaggerTimer > 0 && unit.hitTier >= 2) {
      sq.state = "hit_stagger";
      sq.isMovingNow = false;
      sq.burstRemaining = 0;
      sq.markPrepTimer = 0;
      sq.healPrepTimer = 0;
      sq.bipodDeployed = false;
      sq.bipodSetup = 0;
      sq.crouchAmt += (0.28 - sq.crouchAmt) * Math.min(1, 10 * simDt);
      return { isMoving: false, target: sq.lockedTarget };
    }

    // Check if ANY enemy is alive at all on the field
    const anyEnemyAlive = units.some((f) => f.alive && f.team !== unit.team);
    if (!anyEnemyAlive) {
      sq.state = "celebrate";
      sq.isMovingNow = false;
      sq.inCover = false;
      sq.reloadTimer = 0;
      sq.markPrepTimer = 0;
      sq.healPrepTimer = 0;
      sq.crouchAmt += (0 - sq.crouchAmt) * Math.min(1, 8 * simDt);
      return { isMoving: false, target: null };
    }

    // Select target via Stage 2A + 2G (returns null if no enemy is currently visible under 2G!)
    const target = selectTargetSmart(unit, elapsed, nearestEnemyFn(unit));

    // Rapid multi-round automatic burst continuation (STRICTLY gated by stance & real 3D muzzle alignment!)
    if (sq.burstRemaining > 0) {
      if (sq.reloadTimer > 0 || !target || !target.alive || isRooted || !isStanceAllowedToFire(unit)) {
        sq.burstRemaining = 0;
      } else {
        sq.aimRequestTimer = Math.max(sq.aimRequestTimer || 0, 0.22);
        faceTargetSmooth(target.group.position.x, target.group.position.z, 15);
        sq.burstGap -= simDt;
        if (sq.burstGap <= 0) {
          if (isWeaponAlignedToTarget(unit, target)) {
            sq.burstRemaining--;
            sq.burstGap = spec.burstGap;
            const perRoundScale = 1 / Math.max(1, spec.burstSize);
            fireSingleShot(unit, target, perRoundScale, elapsed, sq.activeBurstId);
          } else {
            // Cancel burst cleanly if soldier lost sightline / turned away / lifted barrel
            sq.burstRemaining = 0;
          }
        }
      }
    }

    // Grenade throw recovery animation hold
    if (sq.grenadeAnimTimer > 0) {
      sq.state = "grenade_throw";
      sq.isMovingNow = false;
      if (target) faceTargetSmooth(target.group.position.x, target.group.position.z, 13);
      return { isMoving: false, target };
    }

    // 1. CHECK FALLEN ALLY REACTION
    if (sq.allyDownTimer > 0 && sq.reloadTimer <= 0) {
      sq.allyDownTimer = Math.max(0, sq.allyDownTimer - simDt);
      sq.state = "check_ally";
      sq.isMovingNow = false;
      if (sq.allyDownPos) {
        const toFall = Math.atan2(sq.allyDownPos.x - ux, sq.allyDownPos.z - uz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toFall - unit.group.rotation.y), -0.95, 0.95);
      }
      return { isMoving: false, target };
    }

    // 2. ACTIVE DANGER DETECTION & 3-BEAT PRE-IMPACT EVADE (disabled when leg is severed; 68W Medic finishes TCCC under cover unless direct AOE danger!)
    const danger = isPointInDanger(unit, ux, uz);
    const medicBusyTccc = role === "medic" && (sq.tcccTimer > 0 || sq.intent?.mode === "support_heal");
    const threatTooClose =
      !medicBusyTccc &&
      nearestMelee &&
      nearestMelee.edgeDist < (role === "support" ? 3.5 : 4.2) &&
      (nearestMelee.unit.definition.mass >= 2.2 || nearestMelee.unit.chargeTimer > 0 || nearestMelee.unit.jumpAirActive || nearestMelee.unit.attackAnimTimer > 0);

    if ((danger || threatTooClose) && !sq.severedLeg && sq.evadeTimer <= 0 && sq.evadeCooldown <= 0 && !isRooted) {
      if (sq.evadePending <= 0) {
        sq.evadePending = 0.08 + sq.reactionDelay * 0.22;
        sq.pendingDangerPos = danger ? { x: danger.x, z: danger.z } : { x: nearestMelee.unit.group.position.x, z: nearestMelee.unit.group.position.z };
        const toD = Math.atan2(sq.pendingDangerPos.x - ux, sq.pendingDangerPos.z - uz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toD - unit.group.rotation.y), -0.95, 0.95);
        sq.alertColor = 0xf97316;
        sq.bipodDeployed = false;
        sq.bipodSetup = 0;
        sq.markPrepTimer = 0;
        sq.healPrepTimer = 0;
        sq.coverLookTimer = 0;
        sq.pendingCoverSlot = null;
      }
    }

    if (sq.evadePending > 0) {
      sq.evadePending -= simDt;
      sq.state = "alert";
      sq.isMovingNow = false;
      sq.crouchAmt += (0.58 - sq.crouchAmt) * Math.min(1, 15 * simDt);
      if (sq.evadePending <= 0) {
        const refX = sq.pendingDangerPos ? sq.pendingDangerPos.x : (target ? target.group.position.x : ux);
        const refZ = sq.pendingDangerPos ? sq.pendingDangerPos.z : (target ? target.group.position.z : uz + 1);
        const rdx = ux - refX;
        const rdz = uz - refZ;
        const rl = Math.hypot(rdx, rdz) || 1;
        let ex = (rdx / rl) * 0.72 + (-(rdz / rl) * sq.flankSign) * 0.78;
        let ez = (rdz / rl) * 0.72 + ((rdx / rl) * sq.flankSign) * 0.78;
        if (danger && danger.isLane && Math.hypot(danger.dirX, danger.dirZ) > 0.01) {
          const sideDot = (ux - danger.x) * (-danger.dirZ) + (uz - danger.z) * danger.dirX;
          const side = sideDot >= 0 ? 1 : -1;
          ex = -danger.dirZ * side * 0.95 - danger.dirX * 0.3;
          ez = danger.dirX * side * 0.95 - danger.dirZ * 0.3;
        }
        const safe = flags.terrainBarrier2F ? computeSafeRetreatDir(ux, uz, ex, ez, unit.definition.radius) : { x: ex, z: ez };
        const el = Math.hypot(safe.x, safe.z) || 1;
        sq.evadeDirX = safe.x / el;
        sq.evadeDirZ = safe.z / el;
        sq.evadeTimer = 0.46 + sq.reactionDelay * 0.2;
        sq.evadeCooldown = role === "scout" ? 1.8 : role === "rifle" ? 2.1 : 2.7;
        sq.inCover = false;
        sq.coverSlot = null;
        sq.evadeCount++;
        sq.flankSign = -sq.flankSign;
        effects.evadeDashVfx(unit.group.position, sq.evadeDirX, sq.evadeDirZ);
        if (sq.evadeCount === 1 || Math.random() < 0.32) {
          effects.floatingText(unit.group.position, "NÉ ĐÒN!", "#fef08a", 0.82);
        }
        triggerCounterWave(unit.team, unit, elapsed, sq.evadeCount === 1);
      }
      return { isMoving: false, target };
    }

    if (sq.evadeTimer > 0) {
      sq.evadeTimer = Math.max(0, sq.evadeTimer - simDt);
      sq.state = "evade";
      sq.burstRemaining = 0;
      sq.waterSubmerged = false;
      sq.crouchAmt += (0.74 - sq.crouchAmt) * Math.min(1, 15 * simDt);
      const moved = moveToward(sq.evadeDirX, sq.evadeDirZ, 1.48, true, false);
      sq.isMovingNow = moved;
      if (target) {
        const toT = Math.atan2(target.group.position.x - ux, target.group.position.z - uz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toT - unit.group.rotation.y), -0.92, 0.92);
      }
      if (sq.evadeTimer === 0) {
        sq.evadeRecoverTimer = 0.14;
        unit.cooldown = Math.min(unit.cooldown, 0.14 + sq.reactionDelay * 0.3);
      }
      return { isMoving: moved, target };
    }

    if (sq.evadeRecoverTimer > 0) {
      sq.state = "overwatch_hold";
      sq.isMovingNow = false;
      if (target) faceTargetSmooth(target.group.position.x, target.group.position.z, 15);
      sq.crouchAmt += (0.48 - sq.crouchAmt) * Math.min(1, 14 * simDt);
      return { isMoving: false, target };
    }

    // 3. SMART MULTI-STAGE RELOAD (with safe backpedal if melee is close!)
    if (sq.reloadTimer > 0) {
      sq.reloadTimer = Math.max(0, sq.reloadTimer - simDt);
      sq.state = "reload";
      const p = 1 - sq.reloadTimer / Math.max(0.1, sq.reloadDuration);

      if (target) faceTargetSmooth(target.group.position.x, target.group.position.z, 10);
      // ATP 3-06 Cover Discipline: pull completely back behind cover (lean -> 0) while reloading!
      sq.coverLeanAmt += (0 - (sq.coverLeanAmt || 0)) * Math.min(1, 14 * simDt);
      let moved = false;
      if (!isRooted && nearestMelee && nearestMelee.edgeDist < minStandOff) {
        const awayX = ux - nearestMelee.unit.group.position.x;
        const awayZ = uz - nearestMelee.unit.group.position.z;
        const safe = computeSafeRetreatDir(ux, uz, awayX, awayZ, unit.definition.radius);
        moved = moveToward(safe.x, safe.z, 0.68, false, false);
        sq.crouchAmt += ((waterNow.depth >= 0.85 ? 0.14 : 0.38) - sq.crouchAmt) * Math.min(1, 10 * simDt);
      } else {
        sq.crouchAmt += ((waterNow.depth >= 0.85 ? 0.14 : 0.86) - sq.crouchAmt) * Math.min(1, 11 * simDt);
      }
      sq.isMovingNow = moved;

      if (sq.reloadStage < 1 && p >= 0.18) {
        sq.reloadStage = 1;
        sfx.playMagOut();
        // Emergency Reload drops empty mag on ground; Tactical Reload retains partial mag safely in Dump Pouch!
        if (!sq.isTacticalReload) {
          const dropPos = unit.model?.magPivot
            ? (unit.group.updateMatrixWorld(true), unit.model.magPivot.getWorldPosition(_magWorld), _magWorld.clone())
            : getWorldMarker(unit, unit.model?.ejectionPort, 0.88);
          effects.ejectMagVfx(dropPos, spec.ejectKind);
        }
      }
      if (sq.reloadStage < 2 && p >= 0.62) {
        sq.reloadStage = 2;
        sfx.playMagIn();
      }
      if (sq.reloadStage < 3 && p >= 0.8) {
        sq.reloadStage = 3;
        sq.dryBoltLocked = false;
        if (!sq.isTacticalReload) {
          sq.boltCycleTimer = 0.12;
          sfx.playBoltRack();
        }
      }
      if (sq.reloadTimer === 0) {
        sq.ammo = sq.maxAmmo;
        sq.reloadStage = 0;
        sq.isTacticalReload = false;
        sq.dryBoltLocked = false;
        unit.cooldown = Math.min(unit.cooldown, 0.14);
      }
      return { isMoving: moved, target };
    }

    // 4. REAL-LIFE 68W COMBAT MEDIC HANDS-ON KNEELING TCCC TREATMENT (NO magic laser beam!)
    //    Medic kneels right beside casualty (<= 1.75m), applies CAT Tourniquet / SAM Splint / Pressure Dressing!
    if (role === "medic" && (sq.tcccTimer || 0) > 0) {
      sq.tcccTimer = Math.max(0, sq.tcccTimer - simDt);
      sq.state = "tccc_treat";
      sq.isMovingNow = false;
      const pat = sq.tcccPatient;
      const pDist = pat && pat.alive ? (pat === unit ? 0 : Math.hypot(pat.group.position.x - ux, pat.group.position.z - uz)) : Infinity;
      if (!pat || !pat.alive || pDist > 2.95 || (flags.stage1Combat && sq.healCharges <= 0)) {
        sq.tcccTimer = 0;
        sq.tcccPatient = null;
      } else {
        if (pat !== unit) faceTargetSmooth(pat.group.position.x, pat.group.position.z, 15);
        sq.crouchAmt += (0.92 - sq.crouchAmt) * Math.min(1, 14 * simDt);
        if (pat.sq) pat.sq.beingTreatedUntil = Math.max(pat.sq.beingTreatedUntil || 0, elapsed + 0.35);
        sq.tcccVfxTick = (sq.tcccVfxTick || 0) + simDt;
        if (sq.tcccVfxTick >= 0.36) {
          sq.tcccVfxTick = 0;
          effects.tcccWorkVfx(pat.group.position);
        }
        if (sq.tcccTimer <= 0) {
          sq.healCooldown = 1.8;
          sq.healAnimTimer = 0.35;
          sq.healCount++;
          sq.tcccTreatments = (sq.tcccTreatments || 0) + 1;
          if (flags.stage1Combat) {
            sq.healCharges = Math.max(0, sq.healCharges - 1);
            syncMedicPips(unit);
          }

          const psq = pat.sq;
          let treatmentKind = "bandage";
          let label = "";
          if (psq) {
            if (psq.isBleeding) {
              psq.isBleeding = false;
              psq.bleedDps = 0;
            }
            if (psq.severedArm && !psq.treatedArmTourniquet) {
              psq.treatedArmTourniquet = true;
              treatmentKind = "tourniquet";
              label = "GARÔ CẦM MÁU TAY!";
            } else if (psq.severedLeg && !psq.treatedLegTourniquet) {
              psq.treatedLegTourniquet = true;
              treatmentKind = "tourniquet";
              label = "GARÔ CẦM MÁU CHÂN!";
            }
            if (psq.fractureLeg) {
              psq.fractureLeg = false;
              psq.treatedLegSplint = true;
              if (!label) {
                treatmentKind = "splint";
                label = "NẸP XƯƠNG CHÂN!";
              }
            }
            if (psq.fractureArm) {
              psq.fractureArm = false;
              psq.treatedArmSplint = true;
              if (!label) {
                treatmentKind = "splint";
                label = "NẸP XƯƠNG TAY!";
              }
            }
            syncTraumaVisuals(pat);
          }

          const healed = Math.min(pat.maxHp - pat.hp, 54);
          pat.hp = Math.min(pat.maxHp, pat.hp + 54);
          if (pat.model?.hpBarFill) {
            pat.model.hpBarFill.scale.x = Math.max(0.01, pat.hp / pat.maxHp);
          }
          const hadDebuff = pat.slowTimer > 0 || pat.rootTimer > 0 || pat.poisonTimer > 0 || pat.blindTimer > 0;
          pat.slowTimer = 0;
          pat.speedMultiplier = 1;
          pat.rootTimer = 0;
          pat.poisonTimer = 0;
          pat.poisonDps = 0;
          pat.blindTimer = 0;
          if (pat.flipTimer > 0.45) pat.flipTimer *= 0.6;
          if (pat.model?.slowIndicator) pat.model.slowIndicator.visible = false;
          sfx.playMedicHeal();
          effects.tcccFinishVfx(pat.group.position, treatmentKind);
          const chargeTag = flags.stage1Combat ? ` (${sq.healCharges}/${sq.maxHealCharges})` : "";
          const finalText = label || (pat.flipTimer > 0 ? "ĐỠ ĐỒNG ĐỘI!" : hadDebuff ? "GỠ KHỐNG CHẾ!" : `BĂNG BÓ +${Math.max(10, Math.round(healed))} HP`);
          effects.floatingText(pat.group.position, finalText + chargeTag, "#4ade80", 0.86);
          sq.tcccPatient = null;
        }
        return { isMoving: false, target };
      }
    }

    // 5. SCOUT PRE-SKILL TELEGRAPH (mark_prep)
    if (role === "scout" && sq.markPrepTimer > 0) {
      sq.markPrepTimer = Math.max(0, sq.markPrepTimer - simDt);
      sq.state = "mark_prep";
      sq.isMovingNow = false;
      sq.aimRequestTimer = Math.max(sq.aimRequestTimer || 0, 0.28);
      const mt = sq.markPrepTarget && sq.markPrepTarget.alive ? sq.markPrepTarget : target;
      if (mt) faceTargetSmooth(mt.group.position.x, mt.group.position.z, 16);
      sq.crouchAmt += ((sq.inCover ? 0.62 : 0.42) - sq.crouchAmt) * Math.min(1, 12 * simDt);
      if (sq.markPrepTimer <= 0 && mt) {
        sq.markPrepTarget = null;
        if (isWeaponAlignedToTarget(unit, mt) && !hasAllyInLineOfFire(unit, mt.group.position.x, mt.group.position.z)) {
          triggerSoldierAttack(unit, mt, elapsed);
        }
      }
      return { isMoving: false, target: mt };
    }

    // 6. STAGE 2G + 3A: NO VISIBLE ENEMY RIGHT NOW -> INVESTIGATE LAST KNOWN POSITION OR WEDGE MARCH!
    if (!target) {
      // Stage 2C: Calm window proactive reload if below 30% ammo!
      if (flags.staggeredReload2C && sq.ammo / sq.maxAmmo < 0.3 && canStartReload(unit, false)) {
        startReload(unit, elapsed);
        return { isMoving: false, target: null };
      }

      // Find freshest remembered enemy coordinate (Stage 2G: NEVER reads hidden true coords!)
      let freshRec = null;
      for (const rec of mem.knownEnemies.values()) {
        if (!freshRec || rec.seenAt > freshRec.seenAt) freshRec = rec;
      }

      const slot = mem.formationSlots.get(unit);
      const goalX = freshRec ? freshRec.lastX : (slot ? slot.x : mem.enemyCentroidX);
      const goalZ = freshRec ? freshRec.lastZ : (slot ? slot.z : mem.enemyCentroidZ);
      sq.investigatePos = freshRec ? { x: freshRec.lastX, z: freshRec.lastZ } : null;

      // Stage 2B + ATP 3-21.8 Movement Techniques: TRAVELING / TRAVELING_OVERWATCH / LDA_CROSSING / BOUNDING!
      const isLead = unit === mem.leadUnit;
      const isMover =
        mem.moveTech === "TRAVELING" ||
        !flags.bounding2B ||
        mem.aliveCount <= 1 ||
        (mem.moveTech === "LDA_CROSSING" ? isLead || sq.boundGroup === mem.boundGroup : sq.boundGroup === mem.boundGroup || mem.stage === "RECON");
      if (!isMover) {
        if (sq.state !== "security_halt" && sq.signalTimer <= 0 && (isLead || role === "scout")) {
          sq.signalType = mem.stage === "CONSOLIDATE" ? "rally" : "kneel"; // TC 3-21.60 Take a Knee / Rally!
          sq.signalTimer = 0.44;
        }
        const deepStand = waterNow.inWater && waterNow.depth >= 0.85;
        sq.state = deepStand ? "overwatch_hold" : "security_halt";
        sq.isMovingNow = false;
        sq.coverLeanAmt += (0 - (sq.coverLeanAmt || 0)) * Math.min(1, 12 * simDt);
        // 360-degree Security Halt: face assigned outward perimeter sector and perform calm SLLS scan!
        const watchYaw = slot && typeof slot.watchYaw === "number" ? slot.watchYaw : Math.atan2(goalX - ux, goalZ - uz);
        unit.group.rotation.y += wrapAngle(watchYaw - unit.group.rotation.y) * Math.min(1, 9 * simDt);
        sq.headTargetYaw = Math.sin(elapsed * 2.4 + unit.phase) * 0.45;
        sq.crouchAmt += ((deepStand ? 0.14 : 0.86) - sq.crouchAmt) * Math.min(1, 10 * simDt);
        return { isMoving: false, target: null };
      }

      const wadingDeepMarch = waterNow.inWater && waterNow.depth >= 0.9 && !sq.severedLeg;
      sq.state = wadingDeepMarch ? "water_wade" : freshRec ? "investigate" : "patrol";
      sq.coverLeanAmt += (0 - (sq.coverLeanAmt || 0)) * Math.min(1, 12 * simDt);
      sq.crouchAmt += (0.14 - sq.crouchAmt) * Math.min(1, 8 * simDt);
      const gdx = goalX - ux;
      const gdz = goalZ - uz;
      const gd = Math.hypot(gdx, gdz);
      if (gd > 1.2) {
        const moved = moveToward(gdx / gd, gdz / gd, role === "support" ? 0.8 : 0.94, true, true);
        sq.isMovingNow = moved;
        // Wedge sector watch angle while marching (Stage 3D)!
        if (slot && typeof slot.watchYaw === "number") {
          sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(slot.watchYaw - unit.group.rotation.y), -0.9, 0.9);
        }
        return { isMoving: moved, target: null };
      }
      // Reached destination with no enemy visible -> Drop to a knee into 360-degree SLLS Security Halt (or stay upright chest-deep in deep lakes!)
      const deepStandEnd = waterNow.inWater && waterNow.depth >= 0.85;
      sq.state = deepStandEnd ? "overwatch_hold" : "security_halt";
      sq.isMovingNow = false;
      sq.crouchAmt += ((deepStandEnd ? 0.14 : 0.86) - sq.crouchAmt) * Math.min(1, 10 * simDt);
      sq.headTargetYaw = Math.sin(elapsed * 2.8 + unit.phase) * 0.58;
      return { isMoving: false, target: null };
    }

    sq.investigatePos = null;
    const tx = target.group.position.x;
    const tz = target.group.position.z;
    const dx = tx - ux;
    const dz = tz - uz;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;
    const edgeDist = dist - unit.definition.radius - target.definition.radius;

    // 7. INITIAL SPOT CALLOUT CASCADE (first time seeing an enemy!)
    if (!sq.alertDone) {
      if (sq.alertPending > 0) {
        sq.alertPending -= simDt;
        sq.state = "alert";
        sq.isMovingNow = false;
        sq.alertColor = 0xfef08a;
        faceTargetSmooth(tx, tz, 8);
        if (sq.alertPending <= 0) {
          sq.alertDone = true;
          sq.signalType = "point";
          sq.signalTimer = 0.34;
        }
        return { isMoving: false, target };
      }
      sq.alertDone = true;
      sq.signalType = "point"; // TC 3-21.60 Enemy Spotted hand point!
      sq.signalTimer = 0.65;
      sq.alertColor = role === "scout" ? 0x38bdf8 : 0xfef08a;
      sq.signalCount++;
      sq.state = "alert";
      sq.isMovingNow = false;
      faceTargetSmooth(tx, tz, 14);
      mem.spottedTarget = target;
      mem.spottedAt = elapsed;
      mem.counterWaveUntil = elapsed + 4.4;
      if (elapsed - mem.lastAlertSfx > 2.5) {
        mem.lastAlertSfx = elapsed;
        sfx.playSquadWhistle();
        effects.squadPingVfx(unit.group.position, target.group.position, unit.team === "blue" ? 0x38bdf8 : 0xf97316);
        // Battle Drill 1A: Exact 3D Contact Report (Direction Clock + Distance + Enemy Type)!
        effects.floatingText(unit.group.position, format3DContactReport(unit, target), "#fde047", 0.84);
      }
      let stagger = 0.12;
      for (const ally of units) {
        if (!ally.alive || !ally.definition.isHuman || ally === unit || ally.team !== unit.team || !ally.sq) continue;
        if (!ally.sq.alertDone && ally.sq.alertPending <= 0) {
          ally.sq.alertPending = stagger + ally.sq.reactionDelay * 0.4;
          stagger += 0.12;
        }
      }
      if (role === "scout") {
        target.markedTimer = Math.max(target.markedTimer || 0, 5.8);
        sq.markCooldown = 4.6;
      }
      return { isMoving: false, target };
    }

    // 8. COVER LOOK / SCAN SHORT CHOREOGRAPHY (only if melee isn't breaching standoff!)
    const meleeBreaching = Boolean(nearestMelee && nearestMelee.edgeDist < minStandOff);

    if (!meleeBreaching && sq.coverScanTimer > 0) {
      sq.coverScanTimer = Math.max(0, sq.coverScanTimer - simDt);
      sq.state = "cover_scan";
      sq.isMovingNow = false;
      sq.headTargetYaw = Math.sin(elapsed * 14 + unit.phase) * 0.85;
      sq.crouchAmt += (0.52 - sq.crouchAmt) * Math.min(1, 10 * simDt);
      return { isMoving: false, target };
    }
    if (!meleeBreaching && sq.coverLookTimer > 0 && sq.pendingCoverSlot) {
      sq.coverLookTimer = Math.max(0, sq.coverLookTimer - simDt);
      sq.state = "cover_look";
      sq.isMovingNow = false;
      const toObs = Math.atan2(sq.pendingCoverSlot.obsX - ux, sq.pendingCoverSlot.obsZ - uz);
      sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toObs - unit.group.rotation.y), -0.95, 0.95);
      unit.group.rotation.y += wrapAngle(toObs - unit.group.rotation.y) * Math.min(1, 7.5 * simDt);
      if (sq.coverLookTimer <= 0) {
        sq.coverSlot = sq.pendingCoverSlot;
        sq.pendingCoverSlot = null;
      }
      return { isMoving: false, target };
    }

      // 5B. SPECIAL FORCES SUBMERGED DEEP-WATER AMBUSH ("CROCODILE STALK" -> "WATER POP-UP AMBUSH!")
      //     STRICTLY requires genuinely deep chest/neck water (>= 1.12m) — NEVER triggers in shallow water!
      if (waterNow.isDeep && waterNow.depth >= 1.12 && !sq.severedLeg && sq.tcccTimer <= 0 && sq.reloadTimer <= 0) {
        const canHoldSubmerge =
          (unit.revealTimer || 0) <= 0 &&
          (sq.waterAmbushCooldown || 0) <= 0 &&
          sq.waterAmbushHoldTimer < 2.8 &&
          matchStale < 4.5 &&
          edgeDist > 7.2 &&
          edgeDist <= unit.definition.range * 1.25;

        if (canHoldSubmerge) {
          sq.waterSubmerged = true;
          sq.burstRemaining = 0;
          sq.waterAmbushHoldTimer += simDt;
          sq.state = "water_submerge";
          sq.isMovingNow = false;
          sq.crouchAmt += (0.88 - sq.crouchAmt) * Math.min(1, 10 * simDt);
          faceTargetSmooth(tx, tz, 9);
          sq.waterBreathTick = (sq.waterBreathTick || 0) + simDt;
          if (sq.waterBreathTick >= 0.62) {
            sq.waterBreathTick = 0;
            effects.waterBreathBubbleVfx(unit.group.position, waterNow.waterY);
            onWaterRipple(ux, uz, 0.45);
          }
          // Spring explosive Water Pop-Up Ambush when prey enters kill zone: surge up & level barrel BEFORE shooting!
          if (edgeDist <= unit.definition.range * 0.84 || sq.waterAmbushHoldTimer >= 2.2) {
            sq.waterSubmerged = false;
            sq.waterAmbushHoldTimer = 0;
            sq.waterPopupTimer = 1.85;
            sq.waterAmbushCooldown = 8.5;
            sq.waterPopups = (sq.waterPopups || 0) + 1;
            unit.revealTimer = 3.0;
            sq.state = "water_popup";
            sq.aimRequestTimer = 0.35;
            effects.waterPopupBurstVfx(unit.group.position, waterNow.waterY);
            onWaterRipple(ux, uz, 1.55);
            sfx.playWaterSplash(true);
            effects.floatingText(unit.group.position, "TRỒI DẬY PHỤC KÍCH! +30%", "#38bdf8", 0.94);
          }
          return { isMoving: false, target };
        } else if (sq.waterSubmerged) {
          // Prey closed in fast or ambush sprung -> instant Water Pop-Up Ambush!
          sq.waterSubmerged = false;
          sq.waterAmbushHoldTimer = 0;
          sq.waterPopupTimer = 1.85;
          sq.waterAmbushCooldown = 8.5;
          sq.waterPopups = (sq.waterPopups || 0) + 1;
          unit.revealTimer = 3.0;
          sq.state = "water_popup";
          sq.aimRequestTimer = 0.35;
          effects.waterPopupBurstVfx(unit.group.position, waterNow.waterY);
          onWaterRipple(ux, uz, 1.55);
          sfx.playWaterSplash(true);
          effects.floatingText(unit.group.position, "TRỒI DẬY PHỤC KÍCH! +30%", "#38bdf8", 0.94);
        }
      }

      // 9. STAGGERED COGNITIVE THINK TICK (0.20s - 0.40s per soldier — Stage 2!)
    //    Decides high-level tactical intent without per-frame jitter or CPU waste!
    // =========================================================================
    sq.thinkTimer -= simDt;
    const urgentRethink =
      meleeBreaching && sq.intent.mode !== "retreat_bound" && sq.intent.mode !== "cover_fire_bound" && sq.intent.mode !== "wounded_retreat";

    if (sq.thinkTimer <= 0 || urgentRethink) {
      sq.thinkTimer = sq.thinkInterval;

      // 9a. Stage 2C: Calm proactive reload (< 30% ammo when safe & consolidating!)
      const isCalm = mem.stage === "CONSOLIDATE" || (!meleeBreaching && edgeDist > unit.definition.range * 0.9);
      if (flags.staggeredReload2C && isCalm && sq.ammo / sq.maxAmmo < 0.3 && canStartReload(unit, false)) {
        startReload(unit, elapsed);
        return { isMoving: false, target };
      }

      // 9b. Stage 1F: Rifleman Frag Grenade opportunity check!
      if (tryThrowGrenade(unit, elapsed)) {
        return { isMoving: false, target };
      }

      // 9c. Real-Life 68W Medic Hands-On TCCC Triage (must physically sprint to <= 2.05m beside casualty!)
      if (role === "medic" && sq.healCooldown <= 0) {
        const patient = findMedicAllyNeedingHelp(unit);
        if (patient) {
          if (patient.dist <= 2.05) {
            sq.state = "tccc_treat";
            sq.tcccTimer = 0.92;
            sq.tcccPatient = patient.ally;
            sq.tcccVfxTick = 0.16;
            sq.burstRemaining = 0;
            sq.inCover = false;
            sq.alertColor = 0x10b981;
            sfx.playTcccBandage();
            effects.tcccWorkVfx(patient.ally.group.position);
            effects.floatingText(
              unit.group.position,
              patient.isBleeding || patient.needsTq ? "ÁP SÁT GARÔ!" : patient.hasFracture ? "ÁP SÁT NẸP XƯƠNG!" : "SƠ CỨU TCCC!",
              "#6ee7b7",
              0.8
            );
            return { isMoving: false, target };
          }
          sq.intent = {
            mode: "support_heal",
            destX: patient.ally.group.position.x,
            destZ: patient.ally.group.position.z,
            speedFactor: patient.isBleeding || patient.needsTq ? 1.32 : 1.24,
            faceTarget: false
          };
        }
      }

      // 9d. Stage 1D + Trauma: Wounded (< 30% HP) OR Bleeding / Fractured -> move toward available Medic!
      const needsFieldMedic = unit.hp < unit.maxHp * 0.3 || sq.isBleeding || sq.fractureLeg || sq.fractureArm;
      const woundedMedic =
        flags.stage1Combat && role !== "medic" && needsFieldMedic ? findAvailableMedic(unit) : null;

      const losNow = flags.stage1Combat && !isAirborneTarget(target) ? hasLineOfSight(ux, uz, tx, tz) : { clear: true };
      const allyBlockingFire = hasAllyInLineOfFire(unit, tx, tz);
      const formSlot = mem.formationSlots.get(unit);

      // Compute minimum safe separation check for Stage 2E SPREAD_SCATTER (>= 3.2u apart!)
      let scatterAwayX = 0, scatterAwayZ = 0, needScatter = false;
      if (flags.dynamicForm2E && mem.formation === "SPREAD_SCATTER") {
        const allies = getTeamAllies(unit);
        for (const al of allies) {
          if (!al.definition.isHuman) continue;
          const sdx = ux - al.group.position.x;
          const sdz = uz - al.group.position.z;
          const sd = Math.hypot(sdx, sdz);
          if (sd > 0.05 && sd < 3.2) {
            scatterAwayX += sdx / sd;
            scatterAwayZ += sdz / sd;
            needScatter = true;
          }
        }
      }

      // Compute Stage 3D max tether (no soldier > 10u away from squad center!)
      const distFromSquad = Math.hypot(ux - mem.centroidX, uz - mem.centroidZ);
      const tetherLimit = mem.aliveCount < mem.initialCount ? 7.8 : 9.8;

      if (sq.intent.mode === "support_heal" && role === "medic" && sq.healCooldown <= 0 && findMedicAllyNeedingHelp(unit)) {
        // Keep sprinting right up beside casualty for hands-on TCCC!
      } else if (elapsed < (sq.beingTreatedUntil || 0) && !meleeBreaching) {
        // Hold steady while 68W Medic kneels right beside us wrapping tourniquet / splint!
        sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
      } else if (woundedMedic && Math.hypot(woundedMedic.group.position.x - ux, woundedMedic.group.position.z - uz) > 1.8) {
        // Stage 1D + Trauma: Retreat smoothly toward available Medic so Medic can apply hands-on TCCC!
        sq.bipodDeployed = false;
        sq.bipodSetup = 0;
        sq.coverSlot = null;
        sq.inCover = false;
        sq.intent = {
          mode: "wounded_retreat",
          destX: woundedMedic.group.position.x,
          destZ: woundedMedic.group.position.z,
          speedFactor: 1.05,
          faceTarget: false
        };
      } else if (sq.severedLeg) {
        // Severed Right Leg: hold seated defensive firing position if enemy is in range with clear LOS; else drag slowly!
        if (edgeDist <= unit.definition.range && losNow.clear && !allyBlockingFire) {
          sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        } else {
          sq.intent = { mode: "advance_bound", destX: tx, destZ: tz, speedFactor: 1.0, faceTarget: true };
        }
      } else if (directorActive && meleeBreaching) {
        // STAGE 3B + 2B: Melee enemy breached < 60% range -> NEVER stand and tank, NEVER step forward!
        // Alternating half-squad bounding retreat (unless enemy is critically close < 0.45*range -> immediate kite!)
        const criticalClose = nearestMelee.edgeDist < unit.definition.range * 0.46;
        // Australian / Center Peel (Battle Drill 3): soldier closest to charging enemy peels back through covering squadmates!
        const alliesNow = getTeamAllies(unit).filter((a) => a.definition.isHuman);
        let isPointClosest = true;
        for (let ai = 0; ai < alliesNow.length; ai++) {
          const ad = Math.hypot(alliesNow[ai].group.position.x - nearestMelee.unit.group.position.x, alliesNow[ai].group.position.z - nearestMelee.unit.group.position.z);
          if (ad < nearestMelee.dist - 0.6) { isPointClosest = false; break; }
        }
        const myTurnToBound = !flags.bounding2B || mem.aliveCount <= 1 || sq.boundGroup === mem.boundGroup || isPointClosest;
        if (criticalClose || myTurnToBound) {
          sq.bipodDeployed = false;
          sq.bipodSetup = 0;
          sq.coverSlot = null;
          sq.inCover = false;
          const awayX = ux - nearestMelee.unit.group.position.x;
          const awayZ = uz - nearestMelee.unit.group.position.z;
          // Center Peel vector: peel back slightly THROUGH the center of rear covering teammates if safe!
          let wantX = awayX;
          let wantZ = awayZ;
          if (isPointClosest && alliesNow.length > 0) {
            const toCenterX = mem.centroidX - ux;
            const toCenterZ = mem.centroidZ - uz;
            const tcLen = Math.hypot(toCenterX, toCenterZ) || 1;
            const aLen0 = Math.hypot(awayX, awayZ) || 1;
            if ((toCenterX / tcLen) * (awayX / aLen0) + (toCenterZ / tcLen) * (awayZ / aLen0) > 0.25) {
              wantX = awayX / aLen0 + (toCenterX / tcLen) * 0.45;
              wantZ = awayZ / aLen0 + (toCenterZ / tcLen) * 0.45;
            }
          }
          if (flags.terrainBarrier2F && mem.barrierPoint) {
            const bx = mem.barrierPoint.x - ux;
            const bz = mem.barrierPoint.z - uz;
            const bLen = Math.hypot(bx, bz) || 1;
            const aLen = Math.hypot(awayX, awayZ) || 1;
            if ((bx / bLen) * (awayX / aLen) + (bz / bLen) * (awayZ / aLen) > 0.2) {
              wantX = awayX / aLen + (bx / bLen) * 0.55;
              wantZ = awayZ / aLen + (bz / bLen) * 0.55;
            }
          }
          const safe = computeSafeRetreatDir(ux, uz, wantX, wantZ, unit.definition.radius);
          const useCenterPeel = isPointClosest && alliesNow.length > 0 && !criticalClose;
          if (useCenterPeel && sq.intent.mode !== "center_peel") {
            sq.signalType = "move";
            sq.signalTimer = 0.34;
            if (elapsed - (sq.peelCalloutAt || -99) > 5.0) {
              sq.peelCalloutAt = elapsed;
              effects.floatingText(unit.group.position, "RÚT CUỐN CHIẾU!", "#7dd3fc", 0.78);
            }
          }
          sq.intent = {
            mode: useCenterPeel ? "center_peel" : "retreat_bound",
            destX: ux + safe.x * (useCenterPeel ? 5.8 : 5.2),
            destZ: uz + safe.z * (useCenterPeel ? 5.8 : 5.2),
            speedFactor: criticalClose ? 1.14 : useCenterPeel ? 1.16 : 1.02,
            faceTarget: !useCenterPeel
          };
        } else {
          // Covering teammates drop to a knee and pour heavy covering bursts while buddy peels through!
          sq.intent = { mode: "cover_fire_bound", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      } else if ((!losNow.clear || allyBlockingFire) && edgeDist <= unit.definition.range + 1.5) {
        // Battle Drill 2 Shift Fire / Lift Fire: when Anvil's lane is crossed by a flanking teammate, announce Shift Fire & sidestep cleanly!
        if (allyBlockingFire && mem.formation === "ANVIL_FLANK" && unit === mem.anvilUnit && elapsed - (mem.shiftFireCalloutAt || -99) > 4.5) {
          mem.shiftFireCalloutAt = elapsed;
          sq.signalType = "point";
          sq.signalTimer = 0.36;
          effects.floatingText(unit.group.position, "DỊCH HỎA LỰC!", "#fbbf24", 0.8);
        }
        // Stage 1A (LOS blocked by rock/log) or Stage 2D (ally on line of fire): find clean firing angle!
        const allies = getTeamAllies(unit);
        const minSafe = directorActive && !target.definition.isRanged ? minStandOff + 0.5 : 4.5;
        const pos = findFiringPosition(unit, tx, tz, minSafe, unit.definition.range - 0.5, allies);
        if (pos) {
          if (!losNow.clear) sq.losRepositionCount++;
          else sq.ffHoldCount++;
          sq.bipodDeployed = false;
          sq.bipodSetup = 0;
          sq.coverSlot = null;
          sq.inCover = false;
          sq.intent = { mode: !losNow.clear ? "reposition_los" : "reposition_ff", destX: pos.x, destZ: pos.z, speedFactor: 1.08, faceTarget: true };
        } else {
          sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      } else if (needScatter) {
        // Stage 2E: Spread apart >= 3.2u vs Bombardier / Acid Ant / AOE!
        const safe = computeSafeRetreatDir(ux, uz, scatterAwayX, scatterAwayZ, unit.definition.radius);
        sq.bipodDeployed = false;
        sq.intent = { mode: "reposition_form", destX: ux + safe.x * 3.0, destZ: uz + safe.z * 3.0, speedFactor: 1.0, faceTarget: true };
      } else if (edgeDist > unit.definition.range - 0.9) {
        // Out of weapon range -> Bounding Advance (Stage 2B + 3D) stopping strictly outside 60% melee standoff!
        const myTurn = !flags.bounding2B || mem.aliveCount <= 1 || sq.boundGroup === mem.boundGroup || matchStale >= 8.0;
        if (myTurn) {
          sq.bipodDeployed = false;
          sq.bipodSetup = 0;
          if (sq.intent.mode !== "advance_bound") {
            sq.signalType = "move"; // TC 3-21.60 Move Out / Bounding signal!
            sq.signalTimer = 0.34;
          }
          const stopDist = !target.definition.isRanged ? Math.max(minStandOff + 1.4, unit.definition.range * 0.78) : unit.definition.range * 0.74;
          // Alternate Bounds (ADVANCE) leapfrog slightly farther past overwatching buddies than Successive Bounds (HOLD)!
          const boundStepMax = mem.moveTech === "BOUNDING_ALTERNATE" ? 5.6 : 3.8;
          const advanceLen = Math.max(0, Math.min(boundStepMax, dist - stopDist));
          const gx = formSlot && (mem.stage === "RECON" || mem.formation === "LINE" || mem.formation === "FILE") ? formSlot.x : ux + nx * advanceLen - nz * sq.flankSector * 1.4;
          const gz = formSlot && (mem.stage === "RECON" || mem.formation === "LINE" || mem.formation === "FILE") ? formSlot.z : uz + nz * advanceLen + nx * sq.flankSector * 1.4;
          sq.intent = { mode: "advance_bound", destX: gx, destZ: gz, speedFactor: role === "support" ? 0.94 : 1.14, faceTarget: false };
        } else {
          if (sq.intent.mode !== "cover_fire_bound") {
            sq.signalType = mem.stage === "CONSOLIDATE" ? "rally" : "kneel"; // TC 3-21.60 Take a Knee / Set Overwatch!
            sq.signalTimer = 0.38;
          }
          sq.intent = { mode: "cover_fire_bound", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      } else if (directorActive && distFromSquad > tetherLimit && mem.aliveCount > 1) {
        // Stage 3D & 3E: Rejoin squad cohesion tether (<= 10u!)
        const rx = formSlot ? formSlot.x : mem.centroidX;
        const rz = formSlot ? formSlot.z : mem.centroidZ;
        sq.bipodDeployed = false;
        sq.intent = { mode: "reposition_form", destX: rx, destZ: rz, speedFactor: 1.0, faceTarget: true };
      } else if (
        flags.dynamicForm2E &&
        mem.formation === "ANVIL_FLANK" &&
        formSlot?.roleInPlan === "flanker" &&
        target.definition.mass >= 4.0
      ) {
        // Stage 2E Heavy Armor Anvil & Flank: swing around to unarmored flank/rear while staying >= 65% range!
        const fFwdX = Math.sin(target.group.rotation.y);
        const fFwdZ = Math.cos(target.group.rotation.y);
        const dotFront = -(fFwdX * nx + fFwdZ * nz);
        if (dotFront > 0.25) {
          const orbitR = Math.max(minStandOff + 1.4, unit.definition.range * 0.76);
          const ox = tx + (-nz * sq.flankSector * 0.88 - nx * 0.45) * orbitR;
          const oz = tz + (nx * sq.flankSector * 0.88 - nz * 0.45) * orbitR;
          if (!isUnsafeRetreatPoint(ox, oz, unit.definition.radius)) {
            sq.intent = { mode: "flank_orbit", destX: ox, destZ: oz, speedFactor: 0.96, faceTarget: true };
          } else {
            sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
          }
        } else {
          sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      } else if (flags.dynamicForm2E && mem.formation === "CLUSTER_BACK" && formSlot && Math.hypot(formSlot.x - ux, formSlot.z - uz) > 2.2) {
        // Stage 2E Swarm Defense: tighten into back-to-back protective cluster!
        sq.intent = { mode: "reposition_form", destX: formSlot.x, destZ: formSlot.z, speedFactor: 0.98, faceTarget: true };
      } else if (
        flags.terrainBarrier2F &&
        mem.posture === "FALLBACK" &&
        mem.barrierPoint &&
        Math.hypot(mem.barrierPoint.x - ux, mem.barrierPoint.z - uz) > 2.6 &&
        Math.hypot(mem.barrierPoint.x - tx, mem.barrierPoint.z - tz) >= minStandOff
      ) {
        // Stage 2F + 3C: Fall back cleanly behind deep lake / log barrier!
        sq.bipodDeployed = false;
        sq.intent = { mode: "retreat_bound", destX: mem.barrierPoint.x, destZ: mem.barrierPoint.z, speedFactor: 0.98, faceTarget: true };
      } else {
        // Seek safe tactical cover (respecting >= 60% melee standoff!) or hold firing stance!
        const minCoverDist = !target.definition.isRanged ? Math.max(minStandOff + 0.6, 5.2) : 4.5;
        if (sq.coverSlot) {
          const slotToThreat = Math.hypot(sq.coverSlot.x - tx, sq.coverSlot.z - tz);
          const slotLos = flags.stage1Combat ? hasLineOfSight(sq.coverSlot.x, sq.coverSlot.z, tx, tz).clear : true;
          if (slotToThreat < minCoverDist || slotToThreat > unit.definition.range + 0.8 || !slotLos) {
            sq.coverSlot = null;
            sq.inCover = false;
            sq.coverScanTimer = 0.24;
          }
        }
        if (!sq.coverSlot && !sq.pendingCoverSlot && sq.coverCheckTimer <= 0 && matchStale < 4.5) {
          sq.coverCheckTimer = 2.0 + sq.reactionDelay;
          const occupied = getOccupiedCoverSlots(unit);
          const slot = findBestCoverSlot(unit, tx, tz, occupied, 14.5, minCoverDist);
          if (slot) {
            sq.pendingCoverSlot = slot;
            sq.coverLookTimer = 0.2;
            sq.alertColor = 0x34d399;
          }
        }
        // Special Forces Riverine Water Ambush OR Tall Elephant-Grass Concealment when no hard cover is claimed!
        if (!sq.coverSlot && !sq.pendingCoverSlot && !sq.severedLeg && !isInTallGrass(ux, uz) && !waterNow.isDeep && (role === "scout" || role === "rifle")) {
          const waterSpot = (sq.waterAmbushCooldown || 0) <= 0
            ? findWaterAmbushSpot(unit, tx, tz, minCoverDist, unit.definition.range * 0.95)
            : null;
          const grassSpot = findElephantGrassSpot(unit, tx, tz, minCoverDist, unit.definition.range * 0.95);
          if (waterSpot && (!grassSpot || Math.hypot(waterSpot.x - ux, waterSpot.z - uz) < Math.hypot(grassSpot.x - ux, grassSpot.z - uz) + 2.0)) {
            sq.intent = { mode: "water_ambush_move", destX: waterSpot.x, destZ: waterSpot.z, speedFactor: 1.08, faceTarget: false, allowDeepWater: true };
          } else if (grassSpot) {
            sq.intent = { mode: "grass_ambush_move", destX: grassSpot.x, destZ: grassSpot.z, speedFactor: 1.06, faceTarget: false };
          } else {
            sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
          }
        } else if (sq.coverSlot) {
          sq.intent = { mode: "cover_hold", destX: sq.coverSlot.x, destZ: sq.coverSlot.z, speedFactor: 1.1, faceTarget: true };
        } else {
          sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      }
    }

    // =========================================================================
    // 10. CONTINUOUS SMOOTH EXECUTION OF CACHED INTENT + FIRE CONTROL
    // =========================================================================
    const intent = sq.intent;
    // Instant proximity arrival check so Medic starts kneeling TCCC the exact frame reaching casualty (no 0.3s delay!)
    if (role === "medic" && intent.mode === "support_heal" && sq.healCooldown <= 0) {
      const pNow = findMedicAllyNeedingHelp(unit);
      if (pNow && pNow.dist <= 2.05) {
        sq.state = "tccc_treat";
        sq.tcccTimer = 0.92;
        sq.tcccPatient = pNow.ally;
        sq.tcccVfxTick = 0.16;
        sq.burstRemaining = 0;
        sq.inCover = false;
        sq.alertColor = 0x10b981;
        sfx.playTcccBandage();
        effects.tcccWorkVfx(pNow.ally.group.position);
        effects.floatingText(
          unit.group.position,
          pNow.isBleeding || pNow.needsTq ? "ÁP SÁT GARÔ!" : pNow.hasFracture ? "ÁP SÁT NẸP XƯƠNG!" : "SƠ CỨU TCCC!",
          "#6ee7b7",
          0.8
        );
        sq.isMovingNow = false;
        return { isMoving: false, target };
      }
    }

    let isMoving = false;
    const allowClose = intent.mode === "support_heal";

    if (intent.mode === "cover_hold" && sq.coverSlot) {
      const cdx = sq.coverSlot.x - ux;
      const cdz = sq.coverSlot.z - uz;
      const cdist = Math.hypot(cdx, cdz);
      if (cdist > 0.72) {
        sq.inCover = false;
        // IMT ATP 3-21.8: Execute low-profile 3-5 Second Rush when sprinting > 2.0m to new cover (disabled if leg fractured!)
        const rushing = cdist > 2.0 && role !== "support" && !sq.fractureLeg && !sq.severedLeg;
        sq.state = rushing ? "rush_bound" : "cover_move";
        if (rushing) sq.wasRushing = true;
        sq.coverLeanAmt += (0 - (sq.coverLeanAmt || 0)) * Math.min(1, 14 * simDt);
        sq.crouchAmt += ((rushing ? 0.42 : 0.34) - sq.crouchAmt) * Math.min(1, 10 * simDt);
        isMoving = moveToward(cdx / cdist, cdz / cdist, rushing ? 1.2 : 1.1, true, false);
        const toT = Math.atan2(dx, dz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toT - unit.group.rotation.y), -0.88, 0.88);
      } else {
        if (!sq.inCover) {
          sq.inCover = true;
          sq.coverCount++;
          // IMT Drop-Slide arrival behind cover after a 3-5s Rush!
          if (sq.wasRushing) {
            sq.dropRollTimer = 0.28;
            sq.wasRushing = false;
          }
        }
        sq.state = sq.dropRollTimer > 0 ? "drop_roll" : "cover_fire";
        faceTargetSmooth(tx, tz, 14);
        const peeking = sq.dropRollTimer <= 0 && (sq.peekTimer > 0 || unit.cooldown <= 0.24 || sq.burstRemaining > 0);
        // ATP 3-06 Slicing the Pie (Lean, Not Step!): lean upper body + weapon cleanly out around rock edge while firing, pull back when pausing!
        const leanGoal = peeking ? (sq.coverSlot.leanSide || 1) : 0;
        sq.coverLeanAmt += (leanGoal - (sq.coverLeanAmt || 0)) * Math.min(1, 12 * simDt);
        sq.crouchAmt += ((peeking ? 0.62 : 0.9) - sq.crouchAmt) * Math.min(1, 12 * simDt);
      }
    } else if (
      intent.mode === "retreat_bound" ||
      intent.mode === "center_peel" ||
      intent.mode === "wounded_retreat" ||
      intent.mode === "support_heal" ||
      intent.mode === "reposition_los" ||
      intent.mode === "reposition_ff" ||
      intent.mode === "advance_bound" ||
      intent.mode === "flank_orbit" ||
      intent.mode === "reposition_form" ||
      intent.mode === "water_ambush_move" ||
      intent.mode === "grass_ambush_move"
    ) {
      sq.inCover = false;
      sq.coverLeanAmt += (0 - (sq.coverLeanAmt || 0)) * Math.min(1, 12 * simDt);
      const mdx = intent.destX - ux;
      const mdz = intent.destZ - uz;
      const md = Math.hypot(mdx, mdz);
      const allowLake = Boolean(intent.allowDeepWater || waterNow.isDeep || (meleeBreaching && nearestMelee && !["centipede", "rhino", "stag_beetle", "mantis"].includes(nearestMelee.unit.id)));
      if (md > 0.75) {
        // High Port Carry ONLY activates in genuinely waist/chest-deep water (>= 0.90m) — NEVER in shallow ankle/knee water!
        const wadingDeep = waterNow.inWater && waterNow.depth >= 0.9 && !sq.severedLeg;
        const canStopAndShootInDeepWater =
          wadingDeep &&
          intent.mode !== "water_ambush_move" &&
          intent.mode !== "retreat_bound" &&
          intent.mode !== "center_peel" &&
          intent.mode !== "wounded_retreat" &&
          intent.mode !== "support_heal" &&
          edgeDist <= unit.definition.range * 0.96 &&
          unit.cooldown <= 0.16 &&
          (!flags.stage1Combat || isAirborneTarget(target) || hasLineOfSight(ux, uz, tx, tz).clear) &&
          !hasAllyInLineOfFire(unit, tx, tz);

        if (canStopAndShootInDeepWater) {
          // Halt briefly in chest-deep water & lower rifle from High Port onto target BEFORE firing!
          sq.state = (sq.waterPopupTimer || 0) > 0 ? "water_popup" : "counter";
          sq.aimRequestTimer = Math.max(sq.aimRequestTimer || 0, 0.28);
          faceTargetSmooth(tx, tz, 14);
          sq.crouchAmt += (0.14 - sq.crouchAmt) * Math.min(1, 10 * simDt);
        } else {
          const underRangedPressure = Boolean(target && (target.definition.isRanged || (target.definition.aoeRadius || 0) > 0));
          const safeFromMelee = !nearestMelee || nearestMelee.edgeDist > 5.4;
          const useLowCrawl =
            !wadingDeep &&
            !waterNow.inWater &&
            !sq.severedLeg &&
            safeFromMelee &&
            underRangedPressure &&
            unit.hp < unit.maxHp * 0.48 &&
            (intent.mode === "wounded_retreat" || intent.mode === "reposition_los" || intent.mode === "reposition_form");
          const useHighCrawl =
            !wadingDeep &&
            !waterNow.inWater &&
            !sq.severedLeg &&
            !useLowCrawl &&
            safeFromMelee &&
            Boolean(isInTallGrass(ux, uz)) &&
            (intent.mode === "flank_orbit" || intent.mode === "advance_bound" || intent.mode === "grass_ambush_move" || intent.mode === "reposition_los" || intent.mode === "reposition_form");
          const isRush = !wadingDeep && !sq.severedLeg && !sq.fractureLeg && !useLowCrawl && !useHighCrawl && intent.mode === "advance_bound" && md > 2.2 && !meleeBreaching;
          if (isRush) sq.wasRushing = true;
          sq.state =
            sq.severedLeg ? "downed_crawl" :
            wadingDeep ? "water_wade" :
            useLowCrawl ? "low_crawl" :
            useHighCrawl ? "high_crawl" :
            intent.mode === "grass_ambush_move" && isInTallGrass(ux, uz) ? "grass_stalk" :
            intent.mode === "wounded_retreat" ? "wounded_retreat" :
            intent.mode === "center_peel" ? "center_peel" :
            intent.mode === "retreat_bound" ? "retreat_bound" :
            intent.mode === "support_heal" ? "support_heal" :
            isRush ? "rush_bound" :
            intent.mode === "advance_bound" ? "patrol" : "cover_move";
          if (NON_FIRING_STATES.has(sq.state)) sq.burstRemaining = 0;
          const crawlSpeed = sq.severedLeg ? 1.0 : useLowCrawl ? 0.56 : useHighCrawl ? 0.72 : (intent.speedFactor || 1.0);
          isMoving = moveToward(mdx / md, mdz / md, crawlSpeed, !intent.faceTarget || useLowCrawl || useHighCrawl || wadingDeep, allowClose, allowLake);
          if (intent.faceTarget && !useLowCrawl && !useHighCrawl && !wadingDeep) faceTargetSmooth(tx, tz, 12);
          sq.crouchAmt += ((sq.severedLeg || useLowCrawl || useHighCrawl ? 1.0 : wadingDeep ? 0.14 : isRush || intent.mode === "center_peel" ? 0.42 : 0.28) - sq.crouchAmt) * Math.min(1, 10 * simDt);
        }
      } else {
        if (sq.wasRushing) {
          sq.dropRollTimer = 0.24;
          sq.wasRushing = false;
        }
        sq.state =
          sq.severedLeg ? "seated_fire" :
          (sq.waterPopupTimer || 0) > 0 ? "water_popup" :
          isInTallGrass(ux, uz) && (unit.revealTimer || 0) <= 0 ? "grass_stalk" :
          sq.dropRollTimer > 0 ? "drop_roll" : "counter";
        faceTargetSmooth(tx, tz, 13);
      }
    } else {
      // Holding / Covering / Overwatch / Search & Assess / Security Halt / Bipod Fire / Water Pop-Up / Elephant-Grass Stalk!
      sq.inCover = false;
      sq.coverLeanAmt += (0 - (sq.coverLeanAmt || 0)) * Math.min(1, 12 * simDt);
      if (sq.severedLeg) {
        sq.state = "seated_fire";
        sq.crouchAmt += (1.0 - sq.crouchAmt) * Math.min(1, 12 * simDt);
        faceTargetSmooth(tx, tz, 11);
      } else {
        if (role === "support" && !sq.bipodDeployed && !meleeBreaching && !waterNow.isDeep && edgeDist <= unit.definition.range) {
          sq.state = "bipod_plant";
          faceTargetSmooth(tx, tz, 13);
          sq.crouchAmt += (0.78 - sq.crouchAmt) * Math.min(1, 11 * simDt);
          sq.bipodSetup += simDt;
          if (sq.bipodSetup >= 0.44) {
            sq.bipodDeployed = true;
            sfx.playBipodDeploy();
            effects.bipodPlantVfx(unit.group.position, unit.group.rotation.y);
          }
          sq.isMovingNow = false;
          return { isMoving: false, target };
        }
        const isSecurityHold = intent.mode === "cover_fire_bound" || (directorActive && !mem.fireOpen && !meleeBreaching);
        const isSearchAssess = !meleeBreaching && sq.searchAssessTimer > 0 && unit.cooldown > 0.16 && sq.burstRemaining <= 0;
        sq.state =
          (sq.waterPopupTimer || 0) > 0 ? "water_popup" :
          isInTallGrass(ux, uz) && (unit.revealTimer || 0) <= 0 ? "grass_stalk" :
          isSearchAssess ? "search_assess" :
          isSecurityHold ? "overwatch_hold" : "counter";
        // Covering teammates kneel cleanly ("SET!") while buddies bound/peel; keep upright chest-deep in deep water!
        const targetCrouch = waterNow.isDeep ? 0.16 : isSecurityHold ? 0.84 : role === "support" ? 0.78 : isInTallGrass(ux, uz) ? 0.65 : role === "scout" ? 0.3 : 0.18;
        sq.crouchAmt += (targetCrouch - sq.crouchAmt) * Math.min(1, 10 * simDt);
        faceTargetSmooth(tx, tz, 13);
      }
    }

    sq.isMovingNow = isMoving;

    // 11. FIRE CONTROL (respects Stage 3A OPEN_FIRE, Stage 1A LOS, Stage 2D No-FF, AND ironclad 3D muzzle-alignment gate!)
    const canFireByDirector = !directorActive || mem.fireOpen || meleeBreaching || edgeDist <= unit.definition.range * 0.92;
    const stanceAllowsFire = isStanceAllowedToFire(unit);
    const readyToShoot =
      canFireByDirector &&
      stanceAllowsFire &&
      intent.mode !== "support_heal" &&
      intent.mode !== "wounded_retreat" &&
      edgeDist <= unit.definition.range &&
      unit.cooldown <= 0 &&
      unit.group.position.y <= floorY + 0.22;

    if (readyToShoot) {
      const losOk = !flags.stage1Combat || isAirborneTarget(target) || hasLineOfSight(ux, uz, tx, tz).clear;
      const ffClear = !hasAllyInLineOfFire(unit, tx, tz);
      if (losOk && ffClear) {
        // Request shoulder-level aim FIRST so barrel visibly lowers & aligns onto target before firing!
        sq.aimRequestTimer = Math.max(sq.aimRequestTimer || 0, 0.28);
        faceTargetSmooth(tx, tz, 16);
        if (isWeaponAlignedToTarget(unit, target)) {
          sq.peekTimer = 0.42;
          if (role === "scout" && sq.markCooldown <= 0 && !(target.markedTimer > 1.2)) {
            sq.markPrepTimer = 0.24;
            sq.markPrepTarget = target;
            const mPos = getWorldMarker(unit, unit.model?.muzzleMarker, 1.15);
            const tPos = target.group.position.clone();
            tPos.y += 0.55;
            effects.scoutAimGlintVfx(mPos, tPos);
          } else {
            triggerSoldierAttack(unit, target, elapsed);
          }
        }
      }
    }

    return { isMoving, target };
  }

  return {
    initSoldier,
    resetAll,
    syncTraumaVisuals,
    addDangerZone,
    notifyAllyFallen,
    notifyEnemyKilled,
    stepDangerZones,
    stepDirectors,
    stepSoldier,
    setAutoTactics,
    getDirectorState: (team) => director.getDebugState(team),
    getFlags: () => ({ ...flags })
  };
}
