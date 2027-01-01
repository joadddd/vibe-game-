import * as THREE from "three";
import {
  getWaterInfo,
  getSurfaceEffect,
  isInTallGrass,
  findBestCoverSlot,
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

// Per-role magazine capacity & distinctive rapid-fire burst cadence!
const WEAPON_MAG_SPECS = Object.freeze({
  scout: { maxAmmo: 20, reloadDuration: 1.65, ejectKind: "mag", burstSize: 2, burstGap: 0.085 },
  rifle: { maxAmmo: 30, reloadDuration: 1.75, ejectKind: "mag", burstSize: 3, burstGap: 0.07 },
  support: { maxAmmo: 48, reloadDuration: 2.25, ejectKind: "box", burstSize: 4, burstGap: 0.064 },
  medic: { maxAmmo: 4, reloadDuration: 1.55, ejectKind: "shell", burstSize: 1, burstGap: 0.1 }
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
      alertColor: 0xfef08a,
      alertDone: false,
      alertPending: 0,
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
      shotsHit: 0
    };
    syncMedicPips(unit);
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
    sq.reloadDuration = spec.reloadDuration;
    sq.reloadTimer = spec.reloadDuration;
    sq.reloadStage = 0;
    sq.reloadWaitTimer = 0;
    sq.burstRemaining = 0;
    sq.markPrepTimer = 0;
    sq.healPrepTimer = 0;
    sq.state = "reload";
    sq.reloadCount++;
    const mem = director.getTeam(unit.team);
    mem.overwatchUntil = Math.max(mem.overwatchUntil, elapsedNow + spec.reloadDuration + 0.8);
    mem.moverUnit = unit;
    mem.moverUntil = Math.max(mem.moverUntil, elapsedNow + 1.4);
    effects.floatingText(unit.group.position, "NẠP ĐẠN!", "#bae6fd", 0.78);
  }

  // Stage 1F: Rifleman Frag Grenade Cluster & Friendly-Fire Safety Evaluator!
  function tryThrowGrenade(unit, elapsedNow) {
    if (!flags.stage1Combat) return false;
    const sq = unit.sq;
    if (unit.definition.soldierRole !== "rifle" || (sq.grenades || 0) <= 0) return false;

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

  function fireSingleShot(unit, target, dmgScale = 1.0, elapsedNow = 0, burstId = 0) {
    if (!target || !target.alive) return;
    const sq = unit.sq;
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
    if (role !== "medic" && hasAllyInLineOfFire(unit, tx, tz)) {
      sq.ffHoldCount++;
      sq.burstRemaining = 0;
      return;
    }

    const origin = getWorldMarker(unit, unit.model?.muzzleMarker, 1.15);

    // Stage 1A: Rocks, logs & stumps strictly block bullets!
    if (flags.stage1Combat && role !== "medic" && !isAirborneTarget(target)) {
      const los = hasLineOfSight(ux, uz, tx, tz);
      if (!los.clear) {
        sq.ammo = Math.max(0, sq.ammo - 1);
        sq.recoilKick = role === "support" ? 0.9 : 0.6;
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

    sq.recoilKick = role === "support" ? 1.0 : role === "medic" ? 0.92 : role === "scout" ? 0.78 : 0.68;
    sq.boltCycleTimer = role === "medic" ? 0 : 0.085;
    unit.attackAnimDuration = role === "support" ? 0.24 : 0.17;
    unit.attackAnimTimer = unit.attackAnimDuration;

    if (role !== "medic" && unit.model?.ejectionPort) {
      unit.group.updateMatrixWorld(true);
      unit.model.ejectionPort.getWorldPosition(_ejectWorld);
      const yaw = unit.group.rotation.y;
      effects.shellCasingVfx(_ejectWorld, -Math.cos(yaw), Math.sin(yaw), role === "support");
    }

    if (role === "medic") {
      sfx.playFoamLauncher();
      effects.launch("soldier_foam", origin, dest, (impact) => {
        effects.foamSplatterVfx(impact, 1.6);
        for (const v of units) {
          if (!v.alive || v.team === unit.team) continue;
          const d = Math.hypot(v.group.position.x - impact.x, v.group.position.z - impact.z);
          if (d <= 2.35) {
            damageFn(unit, v, unit.definition.damage * (d < 1.0 ? 1.0 : 0.65), impact, { silent: true });
            applySlowFn(v, unit.definition.slowMultiplier || 0.45, unit.definition.slowDuration || 3.2);
          }
        }
        if (target.alive) effects.floatingText(target.group.position, "DÍNH BỌT!", "#67e8f9", 0.82);
      });
      if (sq.ammo <= 0 && canStartReload(unit, true)) startReload(unit, elapsedNow);
      return;
    }

    // Stage 1A Accuracy: 95% close, 70% at max range, -15% while running!
    let hit = true;
    if (flags.stage1Combat) {
      const distRatio = THREE.MathUtils.clamp(dist / Math.max(1, unit.definition.range), 0, 1);
      let acc = 0.95 - 0.25 * distRatio;
      if (sq.isMovingNow || (sq.moveBlend || 0) > 0.35) acc -= 0.15;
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
    const dmg = unit.definition.damage * dmgScale * flankBonus;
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

  function findMedicAllyNeedingHelp(medic) {
    if (flags.stage1Combat && (medic.sq?.healCharges || 0) <= 0) return null;
    let best = null;
    let bestPriority = 0;
    const mx = medic.group.position.x;
    const mz = medic.group.position.z;
    for (const ally of units) {
      if (!ally.alive || ally === medic || ally.team !== medic.team) continue;
      const d = Math.hypot(ally.group.position.x - mx, ally.group.position.z - mz);
      if (d > 17.0) continue;
      const isDebuffed = ally.slowTimer > 0 || ally.rootTimer > 0 || ally.poisonTimer > 0 || ally.blindTimer > 0;
      const isDowned = ally.flipTimer > 0 || ally.flipAir;
      const hpRatio = ally.hp / Math.max(1, ally.maxHp);
      let prio = 0;
      if (isDowned) prio += 92;
      if (isDebuffed) prio += 68;
      if (hpRatio < 0.32) prio += 110; // Priority boost for Stage 1D wounded retreating allies!
      else if (hpRatio < 0.82) prio += (1 - hpRatio) * 95;
      if (prio > 0 && ally.definition.isHuman) prio += 22;
      prio -= d * 1.2;
      if (prio > bestPriority) {
        bestPriority = prio;
        best = { ally, dist: d, isDebuffed, isDowned, hpRatio };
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

      let score = Math.max(0, 26 - d) * 1.45;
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
    const maxCheck = unit.definition.range * 0.72;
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
      // Under 2G, only react to melee within direct clear LOS or close proximity hearing (< 4.0m)!
      if (flags.memoryVision2G && d > 4.0 && ed > maxCheck && !hasLineOfSight(ux, uz, fx, fz).clear) continue;
      if (flags.memoryVision2G && d > 4.0 && !hasLineOfSight(ux, uz, fx, fz).clear) continue;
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

    // Tick fast per-frame timers
    if (sq.signalTimer > 0) sq.signalTimer = Math.max(0, sq.signalTimer - simDt);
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
    if (sq.ammo <= 0 && sq.reloadTimer <= 0) sq.reloadWaitTimer += simDt;
    else sq.reloadWaitTimer = 0;

    const surfNow = getSurfaceEffect(ux, uz);
    const inWater = waterNow.inWater && unit.group.position.y <= floorY + 0.18;
    const waterSlow = !inWater ? 1 : waterNow.isDeep ? 0.44 : 0.62;
    const moveMult = unit.speedMultiplier * waterSlow * surfNow.moveMult * endgameSpeedBoost * (unit.hasteTimer > 0 ? unit.hasteMultiplier : 1);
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

    // Safe terrain-aware movement that enforces Stage 2F (no corners/deep water) & Stage 3B (never step inside < 60% melee standoff!)
    function moveToward(dirX, dirZ, speedFactor = 1.0, faceDir = true, allowCloseToMelee = false) {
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
          const safe = computeSafeRetreatDir(ux, uz, -mnx, -mnz, unit.definition.radius);
          mx = safe.x;
          mz = safe.z;
        }
      }

      // Stage 2F: Prevent stepping into deep water or arena corner traps voluntarily!
      if (flags.terrainBarrier2F) {
        const nextX = ux + mx * 1.4;
        const nextZ = uz + mz * 1.4;
        if (isUnsafeRetreatPoint(nextX, nextZ, unit.definition.radius * 0.6)) {
          const safe = computeSafeRetreatDir(ux, uz, mx, mz, unit.definition.radius);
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

    // Rapid multi-round automatic burst continuation
    if (sq.burstRemaining > 0 && sq.reloadTimer <= 0 && target && target.alive && !isRooted) {
      sq.burstGap -= simDt;
      if (sq.burstGap <= 0) {
        sq.burstRemaining--;
        sq.burstGap = spec.burstGap;
        const perRoundScale = 1 / Math.max(1, spec.burstSize);
        fireSingleShot(unit, target, perRoundScale, elapsed, sq.activeBurstId);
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

    // 2. ACTIVE DANGER DETECTION & 3-BEAT PRE-IMPACT EVADE
    const danger = isPointInDanger(unit, ux, uz);
    const threatTooClose =
      nearestMelee &&
      nearestMelee.edgeDist < (role === "support" ? 3.5 : 4.2) &&
      (nearestMelee.unit.definition.mass >= 2.2 || nearestMelee.unit.chargeTimer > 0 || nearestMelee.unit.jumpAirActive || nearestMelee.unit.attackAnimTimer > 0);

    if ((danger || threatTooClose) && sq.evadeTimer <= 0 && sq.evadeCooldown <= 0 && !isRooted) {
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
      let moved = false;
      if (!isRooted && nearestMelee && nearestMelee.edgeDist < minStandOff) {
        const awayX = ux - nearestMelee.unit.group.position.x;
        const awayZ = uz - nearestMelee.unit.group.position.z;
        const safe = computeSafeRetreatDir(ux, uz, awayX, awayZ, unit.definition.radius);
        moved = moveToward(safe.x, safe.z, 0.68, false, false);
        sq.crouchAmt += (0.38 - sq.crouchAmt) * Math.min(1, 10 * simDt);
      } else {
        sq.crouchAmt += (0.86 - sq.crouchAmt) * Math.min(1, 11 * simDt);
      }
      sq.isMovingNow = moved;

      if (sq.reloadStage < 1 && p >= 0.18) {
        sq.reloadStage = 1;
        sfx.playMagOut();
        const dropPos = unit.model?.magPivot
          ? (unit.group.updateMatrixWorld(true), unit.model.magPivot.getWorldPosition(_magWorld), _magWorld.clone())
          : getWorldMarker(unit, unit.model?.ejectionPort, 0.88);
        effects.ejectMagVfx(dropPos, spec.ejectKind);
      }
      if (sq.reloadStage < 2 && p >= 0.62) {
        sq.reloadStage = 2;
        sfx.playMagIn();
      }
      if (sq.reloadStage < 3 && p >= 0.8) {
        sq.reloadStage = 3;
        sq.dryBoltLocked = false;
        sq.boltCycleTimer = 0.12;
        sfx.playBoltRack();
      }
      if (sq.reloadTimer === 0) {
        sq.ammo = sq.maxAmmo;
        sq.reloadStage = 0;
        sq.dryBoltLocked = false;
        unit.cooldown = Math.min(unit.cooldown, 0.14);
      }
      return { isMoving: moved, target };
    }

    // 4. MEDIC PRE-SKILL TELEGRAPH (heal_prep) & 4-CHARGE HEAL EXECUTION (Stage 1C!)
    if (role === "medic" && sq.healPrepTimer > 0) {
      sq.healPrepTimer = Math.max(0, sq.healPrepTimer - simDt);
      sq.state = "heal_prep";
      sq.isMovingNow = false;
      const pat = sq.healPrepPatient;
      if (!pat || !pat.ally.alive || (flags.stage1Combat && sq.healCharges <= 0)) {
        sq.healPrepTimer = 0;
        sq.healPrepPatient = null;
      } else {
        faceTargetSmooth(pat.ally.group.position.x, pat.ally.group.position.z, 15);
        sq.crouchAmt += (0.34 - sq.crouchAmt) * Math.min(1, 10 * simDt);
        if (sq.healPrepTimer <= 0) {
          sq.healCooldown = 2.4;
          sq.healAnimTimer = 0.5;
          sq.healCount++;
          if (flags.stage1Combat) {
            sq.healCharges = Math.max(0, sq.healCharges - 1);
            syncMedicPips(unit);
          }
          const healed = Math.min(pat.ally.maxHp - pat.ally.hp, 48);
          pat.ally.hp = Math.min(pat.ally.maxHp, pat.ally.hp + 48);
          if (pat.ally.model?.hpBarFill) {
            pat.ally.model.hpBarFill.scale.x = Math.max(0.01, pat.ally.hp / pat.ally.maxHp);
          }
          const hadDebuff = pat.isDebuffed;
          pat.ally.slowTimer = 0;
          pat.ally.speedMultiplier = 1;
          pat.ally.rootTimer = 0;
          pat.ally.poisonTimer = 0;
          pat.ally.poisonDps = 0;
          pat.ally.blindTimer = 0;
          if (pat.ally.flipTimer > 0.45) pat.ally.flipTimer *= 0.65;
          if (pat.ally.model?.slowIndicator) pat.ally.model.slowIndicator.visible = false;
          sfx.playMedicHeal();
          effects.medicHealBeamVfx(unit.group.position, pat.ally.group.position, hadDebuff);
          const chargeTag = flags.stage1Combat ? ` (${sq.healCharges}/${sq.maxHealCharges})` : "";
          effects.floatingText(
            pat.ally.group.position,
            (pat.isDowned ? "CỨU ĐỒNG ĐỘI!" : hadDebuff ? "GỠ CHẬM!" : `+${Math.max(10, Math.round(healed))} HP`) + chargeTag,
            "#4ade80",
            0.86
          );
          sq.healPrepPatient = null;
        }
        return { isMoving: false, target };
      }
    }

    // 5. SCOUT PRE-SKILL TELEGRAPH (mark_prep)
    if (role === "scout" && sq.markPrepTimer > 0) {
      sq.markPrepTimer = Math.max(0, sq.markPrepTimer - simDt);
      sq.state = "mark_prep";
      sq.isMovingNow = false;
      const mt = sq.markPrepTarget && sq.markPrepTarget.alive ? sq.markPrepTarget : target;
      if (mt) faceTargetSmooth(mt.group.position.x, mt.group.position.z, 16);
      sq.crouchAmt += ((sq.inCover ? 0.62 : 0.42) - sq.crouchAmt) * Math.min(1, 12 * simDt);
      if (sq.markPrepTimer <= 0 && mt) {
        sq.markPrepTarget = null;
        triggerSoldierAttack(unit, mt, elapsed);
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

      // Stage 2B Bounding advance during Recon / Staged Advance!
      const isMover = !flags.bounding2B || mem.aliveCount <= 1 || sq.boundGroup === mem.boundGroup || mem.stage === "RECON";
      if (!isMover) {
        sq.state = "overwatch_hold";
        sq.isMovingNow = false;
        faceTargetSmooth(goalX, goalZ, 10);
        sq.crouchAmt += (0.36 - sq.crouchAmt) * Math.min(1, 9 * simDt);
        return { isMoving: false, target: null };
      }

      sq.state = freshRec ? "investigate" : "patrol";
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
      sq.isMovingNow = false;
      sq.headTargetYaw = Math.sin(elapsed * 4.5 + unit.phase) * 0.85;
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
          sq.signalTimer = 0.34;
        }
        return { isMoving: false, target };
      }
      sq.alertDone = true;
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
        effects.floatingText(unit.group.position, role === "scout" ? "PHÁT HIỆN!" : "CẢNH BÁO!", "#fde047", 0.88);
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

    // =========================================================================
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

      // 9c. Stage 1C: Medic Heal Priority (only when healCharges > 0!)
      if (role === "medic" && sq.healCooldown <= 0) {
        const patient = findMedicAllyNeedingHelp(unit);
        if (patient) {
          if (patient.dist <= 8.2) {
            sq.state = "heal_prep";
            sq.healPrepTimer = 0.3;
            sq.healPrepPatient = patient;
            sq.alertColor = 0x10b981;
            sfx.playMedicPrep();
            effects.medicPrepVfx(unit.group.position);
            return { isMoving: false, target };
          }
          sq.intent = {
            mode: "support_heal",
            destX: patient.ally.group.position.x,
            destZ: patient.ally.group.position.z,
            speedFactor: 1.1,
            faceTarget: false
          };
        }
      }

      // 9d. Stage 1D: Wounded Retreat (< 30% HP -> back toward available Medic; else KEEP FIGHTING!)
      const woundedMedic =
        flags.stage1Combat && role !== "medic" && unit.hp < unit.maxHp * 0.3 ? findAvailableMedic(unit) : null;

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
        // Keep moving to heal
      } else if (woundedMedic && Math.hypot(woundedMedic.group.position.x - ux, woundedMedic.group.position.z - uz) > 3.4) {
        // Stage 1D: Retreat smoothly toward Medic!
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
      } else if (directorActive && meleeBreaching) {
        // STAGE 3B + 2B: Melee enemy breached < 60% range -> NEVER stand and tank, NEVER step forward!
        // Alternating half-squad bounding retreat (unless enemy is critically close < 0.45*range -> immediate kite!)
        const criticalClose = nearestMelee.edgeDist < unit.definition.range * 0.46;
        const myTurnToBound = !flags.bounding2B || mem.aliveCount <= 1 || sq.boundGroup === mem.boundGroup;
        if (criticalClose || myTurnToBound) {
          sq.bipodDeployed = false;
          sq.bipodSetup = 0;
          sq.coverSlot = null;
          sq.inCover = false;
          const awayX = ux - nearestMelee.unit.group.position.x;
          const awayZ = uz - nearestMelee.unit.group.position.z;
          // Slightly bias toward squad's terrain barrier (lake/chokepoint) if one lies in the safe retreat half-space!
          let wantX = awayX;
          let wantZ = awayZ;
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
          sq.intent = {
            mode: "retreat_bound",
            destX: ux + safe.x * 5.2,
            destZ: uz + safe.z * 5.2,
            speedFactor: criticalClose ? 1.12 : 1.02,
            faceTarget: true
          };
        } else {
          // Covering half holds momentarily while firing suppressing bursts to cover retreating buddies!
          sq.intent = { mode: "cover_fire_bound", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      } else if ((!losNow.clear || allyBlockingFire) && edgeDist <= unit.definition.range + 1.5) {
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
          const stopDist = !target.definition.isRanged ? Math.max(minStandOff + 1.4, unit.definition.range * 0.78) : unit.definition.range * 0.74;
          const advanceLen = Math.max(0, Math.min(5.0, dist - stopDist));
          const gx = formSlot && mem.stage === "RECON" ? formSlot.x : ux + nx * advanceLen - nz * sq.flankSector * 1.4;
          const gz = formSlot && mem.stage === "RECON" ? formSlot.z : uz + nz * advanceLen + nx * sq.flankSector * 1.4;
          sq.intent = { mode: "advance_bound", destX: gx, destZ: gz, speedFactor: role === "support" ? 0.88 : 1.02, faceTarget: false };
        } else {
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
          const slot = findBestCoverSlot(unit, tx, tz, occupied, 11.5, minCoverDist);
          if (slot) {
            sq.pendingCoverSlot = slot;
            sq.coverLookTimer = 0.2;
            sq.alertColor = 0x34d399;
          }
        }
        if (sq.coverSlot) {
          sq.intent = { mode: "cover_hold", destX: sq.coverSlot.x, destZ: sq.coverSlot.z, speedFactor: 1.1, faceTarget: true };
        } else {
          sq.intent = { mode: "hold_fire", destX: ux, destZ: uz, speedFactor: 0, faceTarget: true };
        }
      }
    }

    // =========================================================================
    // 10. CONTINUOUS SMOOTH EXECUTION OF CACHED INTENT + FIRE CONTROL
    // =========================================================================
    let isMoving = false;
    const intent = sq.intent;
    const allowClose = intent.mode === "support_heal";

    if (intent.mode === "cover_hold" && sq.coverSlot) {
      const cdx = sq.coverSlot.x - ux;
      const cdz = sq.coverSlot.z - uz;
      const cdist = Math.hypot(cdx, cdz);
      if (cdist > 0.72) {
        sq.inCover = false;
        sq.state = "cover_move";
        sq.crouchAmt += (0.34 - sq.crouchAmt) * Math.min(1, 10 * simDt);
        isMoving = moveToward(cdx / cdist, cdz / cdist, 1.1, true, false);
        const toT = Math.atan2(dx, dz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toT - unit.group.rotation.y), -0.88, 0.88);
      } else {
        if (!sq.inCover) { sq.inCover = true; sq.coverCount++; }
        sq.state = "cover_fire";
        faceTargetSmooth(tx, tz, 14);
        const peeking = sq.peekTimer > 0 || unit.cooldown <= 0.24 || sq.burstRemaining > 0;
        sq.crouchAmt += ((peeking ? 0.54 : 0.88) - sq.crouchAmt) * Math.min(1, 12 * simDt);
      }
    } else if (
      intent.mode === "retreat_bound" ||
      intent.mode === "wounded_retreat" ||
      intent.mode === "support_heal" ||
      intent.mode === "reposition_los" ||
      intent.mode === "reposition_ff" ||
      intent.mode === "advance_bound" ||
      intent.mode === "flank_orbit" ||
      intent.mode === "reposition_form"
    ) {
      sq.inCover = false;
      const mdx = intent.destX - ux;
      const mdz = intent.destZ - uz;
      const md = Math.hypot(mdx, mdz);
      if (md > 0.75) {
        sq.state =
          intent.mode === "wounded_retreat" ? "wounded_retreat" :
          intent.mode === "retreat_bound" ? "retreat_bound" :
          intent.mode === "support_heal" ? "support_heal" :
          intent.mode === "advance_bound" ? "patrol" : "cover_move";
        isMoving = moveToward(mdx / md, mdz / md, intent.speedFactor || 1.0, !intent.faceTarget, allowClose);
        if (intent.faceTarget) faceTargetSmooth(tx, tz, 12);
        sq.crouchAmt += (0.28 - sq.crouchAmt) * Math.min(1, 10 * simDt);
      } else {
        sq.state = "counter";
        faceTargetSmooth(tx, tz, 13);
      }
    } else {
      // Holding / Covering / Overwatch / Bipod Fire!
      sq.inCover = false;
      if (role === "support" && !sq.bipodDeployed && !meleeBreaching && edgeDist <= unit.definition.range) {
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
      sq.state = intent.mode === "cover_fire_bound" ? "overwatch_hold" : "counter";
      const targetCrouch = role === "support" ? 0.76 : isInTallGrass(ux, uz) ? 0.65 : role === "scout" ? 0.32 : 0.2;
      sq.crouchAmt += (targetCrouch - sq.crouchAmt) * Math.min(1, 10 * simDt);
      faceTargetSmooth(tx, tz, 13);
    }

    sq.isMovingNow = isMoving;

    // 11. FIRE CONTROL (respects Stage 3A OPEN_FIRE ambush discipline, Stage 1A LOS, Stage 2D No-FF!)
    const canFireByDirector = !directorActive || mem.fireOpen || meleeBreaching || edgeDist <= unit.definition.range * 0.92;
    const readyToShoot =
      canFireByDirector &&
      intent.mode !== "support_heal" &&
      intent.mode !== "wounded_retreat" &&
      edgeDist <= unit.definition.range &&
      unit.cooldown <= 0 &&
      unit.group.position.y <= floorY + 0.22;

    if (readyToShoot) {
      const losOk = !flags.stage1Combat || role === "medic" || isAirborneTarget(target) || hasLineOfSight(ux, uz, tx, tz).clear;
      const ffClear = role === "medic" || !hasAllyInLineOfFire(unit, tx, tz);
      if (losOk && ffClear) {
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

    return { isMoving, target };
  }

  return {
    initSoldier,
    resetAll,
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
