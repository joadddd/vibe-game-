import * as THREE from "three";
import {
  getWaterInfo,
  getSurfaceEffect,
  isInTallGrass,
  findBestCoverSlot,
  computeObstacleAvoidSteer
} from "../terrain.js";

const _muzzleWorld = new THREE.Vector3();
const _ejectWorld = new THREE.Vector3();
const _magWorld = new THREE.Vector3();

// Authentic higher-capacity tactical magazines paired with rapid-fire lower-damage-per-shot cadence!
const WEAPON_MAG_SPECS = Object.freeze({
  scout: { maxAmmo: 20, reloadDuration: 1.65, ejectKind: "mag", burstSize: 2, burstGap: 0.08 },
  rifle: { maxAmmo: 30, reloadDuration: 1.75, ejectKind: "mag", burstSize: 3, burstGap: 0.068 },
  support: { maxAmmo: 48, reloadDuration: 2.25, ejectKind: "box", burstSize: 4, burstGap: 0.062 }, // Rapid 4-rd M249 SAW bursts!
  medic: { maxAmmo: 4, reloadDuration: 1.55, ejectKind: "shell", burstSize: 1, burstGap: 0.1 }
});

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Upgraded Smart Tactical Squad AI:
// - Crossfire & Flank Spreading (Scout & Rifleman actively flank +/-55..75 deg around giant bosses to bypass Rhino frontal shield!)
// - Smart Reload-to-Cover + Bounding Overwatch (when a buddy reloads or gets knocked down, teammates boost suppression fire!)
// - Teammate Rescue Focus-Fire (immediately focus any bug grappling/coiling/knocking down a squadmate!)
// - Role Counter-Tactics (Medic prioritizes knocked/debuffed allies & slows fast melee rushers; Support lays rapid 4-round M249 belts!)
export function createSquadController({ units, effects, sfx, damageFn, applySlowFn }) {
  const dangerZones = [];
  const teamMemory = {
    blue: { spottedTarget: null, spottedAt: -99, counterWaveUntil: -1, overwatchUntil: -1, rescueTarget: null, rescueUntil: -1, lastAlertSfx: -99, lastDangerVfx: -99, lastFlankCallout: -99 },
    red: { spottedTarget: null, spottedAt: -99, counterWaveUntil: -1, overwatchUntil: -1, rescueTarget: null, rescueUntil: -1, lastAlertSfx: -99, lastDangerVfx: -99, lastFlankCallout: -99 }
  };

  function initSoldier(unit, index) {
    const jitter = ((index * 37) % 10) / 10;
    const role = unit.definition.soldierRole || "rifle";
    const magSpec = WEAPON_MAG_SPECS[role] || WEAPON_MAG_SPECS.rifle;
    // Deliberately assign distinct flank sectors so Scout & Rifleman create natural L-shaped crossfire!
    const flankSector = role === "support" ? 0 : (index % 2 === 0 ? 1 : -1);
    unit.sq = {
      state: "patrol",
      reactionDelay: 0.08 + jitter * 0.24,
      flankSign: flankSector || 1,
      flankSector, // -1 = right flank, 0 = center suppression base, +1 = left flank
      headYaw: 0,
      headTargetYaw: 0,
      headScanTimer: 0.5 + jitter * 1.4,
      signalTimer: 0,
      alertDone: false,
      alertPending: 0,
      evadePending: 0,
      evadeTimer: 0,
      evadeCooldown: 0,
      evadeDirX: 0,
      evadeDirZ: 1,
      pendingDangerPos: null,
      coverSlot: null,
      coverCheckTimer: 0.35 + jitter * 0.45,
      inCover: false,
      crouchAmt: 0,
      peekTimer: 0,
      bipodSetup: 0,
      bipodDeployed: false,
      burstRemaining: 0,
      burstGap: 0,
      recoilKick: 0,
      boltCycleTimer: 0,
      dryBoltLocked: false,
      ammo: magSpec.maxAmmo,
      maxAmmo: magSpec.maxAmmo,
      reloadTimer: 0,
      reloadDuration: magSpec.reloadDuration,
      reloadStage: 0,
      healCooldown: 0.6 + jitter * 0.5,
      healAnimTimer: 0,
      markCooldown: 0.35,
      allyDownTimer: 0,
      allyDownPos: null,
      celebratePhase: jitter * Math.PI * 2,
      // Telemetry
      evadeCount: 0,
      coverCount: 0,
      healCount: 0,
      signalCount: 0,
      reloadCount: 0,
      flankShots: 0
    };
  }

  function resetAll() {
    dangerZones.length = 0;
    for (const t of ["blue", "red"]) {
      teamMemory[t].spottedTarget = null;
      teamMemory[t].spottedAt = -99;
      teamMemory[t].counterWaveUntil = -1;
      teamMemory[t].overwatchUntil = -1;
      teamMemory[t].rescueTarget = null;
      teamMemory[t].rescueUntil = -1;
      teamMemory[t].lastAlertSfx = -99;
      teamMemory[t].lastDangerVfx = -99;
      teamMemory[t].lastFlankCallout = -99;
    }
    let idx = 0;
    for (const u of units) {
      if (u.definition.isHuman) initSoldier(u, idx++);
    }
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
    const mem = teamMemory[foeTeam];
    const showVisual = elapsedNow - mem.lastDangerVfx > 0.45;
    if (showVisual) {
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

  function notifyAllyFallen(fallenUnit, elapsedNow) {
    if (!fallenUnit.definition.isHuman) return;
    const fx = fallenUnit.group.position.x;
    const fz = fallenUnit.group.position.z;
    const mem = teamMemory[fallenUnit.team];

    // Find nearest enemy attacking this fallen soldier -> squad immediately focus-fires to rescue them!
    let attacker = null;
    let bestD = 9.5;
    for (const foe of units) {
      if (!foe.alive || foe.team === fallenUnit.team) continue;
      const d = Math.hypot(foe.group.position.x - fx, foe.group.position.z - fz);
      if (d < bestD) { bestD = d; attacker = foe; }
    }
    if (attacker) {
      mem.rescueTarget = attacker;
      mem.rescueUntil = elapsedNow + 4.0;
    }
    mem.overwatchUntil = Math.max(mem.overwatchUntil, elapsedNow + 3.4);
    mem.counterWaveUntil = Math.max(mem.counterWaveUntil, elapsedNow + 3.8);

    for (const ally of units) {
      if (!ally.alive || !ally.definition.isHuman || ally === fallenUnit || ally.team !== fallenUnit.team || !ally.sq) continue;
      const d = Math.hypot(ally.group.position.x - fx, ally.group.position.z - fz);
      if (d <= 15 && ally.sq.evadeTimer <= 0 && ally.sq.allyDownTimer <= 0 && ally.sq.reloadTimer <= 0) {
        ally.sq.allyDownTimer = 0.28 + ally.sq.reactionDelay * 0.45;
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
    }
    return out;
  }

  function getWorldMarker(unit, markerObj, fallbackY = 0.95) {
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
    sq.burstRemaining = 0;
    sq.state = "reload";
    sq.reloadCount++;
    // Notify squadmates to boost Bounding Overwatch fire while buddy reloads!
    const mem = teamMemory[unit.team];
    mem.overwatchUntil = Math.max(mem.overwatchUntil, elapsedNow + spec.reloadDuration + 0.8);
    effects.floatingText(unit.group.position, "NẠP ĐẠN!", "#bae6fd", 0.78);
  }

  function fireSingleShot(unit, target, dmgScale = 1.0, elapsedNow = 0) {
    if (!target || !target.alive) return;
    const sq = unit.sq;
    if (sq.ammo <= 0) {
      sq.dryBoltLocked = true;
      startReload(unit, elapsedNow);
      return;
    }

    const role = unit.definition.soldierRole || "rifle";
    sq.ammo = Math.max(0, sq.ammo - 1);
    if (sq.ammo === 0) sq.dryBoltLocked = true;

    const origin = getWorldMarker(unit, unit.model?.muzzleMarker, 1.02);
    const dest = target.group.position.clone();
    dest.y += 0.45 + (target.model?.hoverHeight || 0);
    dest.x += (Math.random() - 0.5) * 0.24;
    dest.z += (Math.random() - 0.5) * 0.24;

    sq.recoilKick = role === "support" ? 0.95 : role === "medic" ? 0.88 : 0.65;
    sq.boltCycleTimer = role === "medic" ? 0 : 0.085;
    unit.attackAnimDuration = role === "support" ? 0.22 : 0.16;
    unit.attackAnimTimer = unit.attackAnimDuration;

    // Eject spinning brass casing out of right-side ejection port!
    if (role !== "medic" && unit.model?.ejectionPort) {
      unit.group.updateMatrixWorld(true);
      unit.model.ejectionPort.getWorldPosition(_ejectWorld);
      const yaw = unit.group.rotation.y;
      const rightX = -Math.cos(yaw);
      const rightZ = Math.sin(yaw);
      effects.shellCasingVfx(_ejectWorld, rightX, rightZ, role === "support");
    }

    if (role === "medic") {
      sfx.playFoamLauncher();
      effects.launch("soldier_foam", origin, dest, (impact) => {
        effects.foamSplatterVfx(impact, 1.55);
        for (const v of units) {
          if (!v.alive || v.team === unit.team) continue;
          const d = Math.hypot(v.group.position.x - impact.x, v.group.position.z - impact.z);
          if (d <= 2.3) {
            damageFn(unit, v, unit.definition.damage * (d < 1.0 ? 1.0 : 0.65), impact, { silent: true });
            applySlowFn(v, unit.definition.slowMultiplier || 0.45, unit.definition.slowDuration || 3.2);
          }
        }
        if (target.alive) effects.floatingText(target.group.position, "DÍNH BỌT!", "#67e8f9", 0.82);
      });
      if (sq.ammo <= 0) startReload(unit, elapsedNow);
      return;
    }

    effects.gunShotVfx(origin, dest, role);
    if (role === "support") sfx.playHeavySupportShot();
    else if (role === "scout") sfx.playSuppressedShot();
    else sfx.playRifleBurst();

    // Detect tactical flanking hit (hitting giant boss from flank/rear, bypassing frontal shield!)
    let flankBonus = 1.0;
    if (target.definition.mass >= 4.0) {
      const fFwdX = Math.sin(target.group.rotation.y);
      const fFwdZ = Math.cos(target.group.rotation.y);
      const toUX = unit.group.position.x - target.group.position.x;
      const toUZ = unit.group.position.z - target.group.position.z;
      const toUL = Math.hypot(toUX, toUZ) || 1;
      const dotFront = (fFwdX * toUX + fFwdZ * toUZ) / toUL;
      if (dotFront < 0.25) {
        flankBonus = 1.16; // Clean tactical crossfire flank reward!
        sq.flankShots++;
        const mem = teamMemory[unit.team];
        if (elapsedNow - mem.lastFlankCallout > 5.5 && sq.flankShots % 4 === 1) {
          mem.lastFlankCallout = elapsedNow;
          effects.floatingText(target.group.position, "BỌC SƯỜN!", "#fde047", 0.82);
        }
      }
    }

    const dmg = unit.definition.damage * dmgScale * flankBonus;
    damageFn(unit, target, dmg, unit.group.position, { silent: true });

    if (role === "support" && target.alive) {
      applySlowFn(target, unit.definition.slowMultiplier || 0.72, unit.definition.slowDuration || 1.9);
    } else if (role === "scout" && target.alive && sq.markCooldown <= 0) {
      sq.markCooldown = 4.6;
      target.markedTimer = Math.max(target.markedTimer || 0, 5.8);
      effects.squadPingVfx(unit.group.position, target.group.position, 0x38bdf8);
      effects.floatingText(target.group.position, "ĐÁNH DẤU!", "#fde047", 0.84);
    }

    if (sq.ammo <= 0) {
      sq.burstRemaining = 0;
      startReload(unit, elapsedNow);
    }
  }

  function findMedicAllyNeedingHelp(medic) {
    let best = null;
    let bestPriority = 0;
    const mx = medic.group.position.x;
    const mz = medic.group.position.z;
    for (const ally of units) {
      if (!ally.alive || ally === medic || ally.team !== medic.team) continue;
      const d = Math.hypot(ally.group.position.x - mx, ally.group.position.z - mz);
      if (d > 16) continue;
      const isDebuffed = ally.slowTimer > 0 || ally.rootTimer > 0 || ally.poisonTimer > 0 || ally.blindTimer > 0;
      const isDowned = ally.flipTimer > 0 || ally.flipAir;
      const hpRatio = ally.hp / Math.max(1, ally.maxHp);
      let prio = 0;
      if (isDowned) prio += 90; // Top priority: rush to stabilize a teammate knocked flying!
      if (isDebuffed) prio += 68;
      if (hpRatio < 0.84) prio += (1 - hpRatio) * 105;
      if (prio > 0 && ally.definition.isHuman) prio += 22;
      prio -= d * 1.3;
      if (prio > bestPriority) {
        bestPriority = prio;
        best = { ally, dist: d, isDebuffed, isDowned, hpRatio };
      }
    }
    return best;
  }

  function chooseSoldierTarget(unit, fallbackNearest, elapsedNow) {
    const role = unit.definition.soldierRole || "rifle";
    const mem = teamMemory[unit.team];
    let best = null;
    let bestScore = Infinity;
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;

    for (const foe of units) {
      if (!foe.alive || foe.team === unit.team) continue;
      if (unit.ignoreTarget === foe && unit.ignoreTargetTimer > 0) continue;
      const d = Math.hypot(foe.group.position.x - ux, foe.group.position.z - uz);
      let score = d;
      // Rescue priority: focus-fire any enemy currently grabbing/coiling/knocking down a squadmate!
      if (foe.coilTarget?.alive || foe.grappleTarget?.alive) score -= 8.5;
      if (mem.rescueTarget === foe && elapsedNow <= mem.rescueUntil) score -= 6.0;
      // Role-tailored target intelligence!
      if (role === "support" && foe.definition.mass >= 4.0) score -= 5.5;
      if (role === "scout" && foe.definition.mass >= 4.0 && !(foe.markedTimer > 1.0)) score -= 4.5;
      if (role === "medic" && (foe.definition.moveSpeed >= 5.0 || foe.chargeTimer > 0) && !(foe.slowTimer > 0.8)) score -= 4.8;
      if (foe.markedTimer > 0) score -= 4.0;
      if (mem.spottedTarget === foe && d < 22) score -= 2.0;
      if (score < bestScore) {
        bestScore = score;
        best = foe;
      }
    }
    return best || fallbackNearest;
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
    const mem = teamMemory[unit.team];
    const ux = unit.group.position.x;
    const uz = unit.group.position.z;

    // Timers
    if (sq.signalTimer > 0) sq.signalTimer = Math.max(0, sq.signalTimer - simDt);
    if (sq.evadeCooldown > 0) sq.evadeCooldown = Math.max(0, sq.evadeCooldown - simDt);
    if (sq.recoilKick > 0) sq.recoilKick = Math.max(0, sq.recoilKick - simDt * 6.5);
    if (sq.boltCycleTimer > 0) sq.boltCycleTimer = Math.max(0, sq.boltCycleTimer - simDt);
    if (sq.healCooldown > 0) sq.healCooldown = Math.max(0, sq.healCooldown - simDt);
    if (sq.healAnimTimer > 0) sq.healAnimTimer = Math.max(0, sq.healAnimTimer - simDt);
    if (sq.markCooldown > 0) sq.markCooldown = Math.max(0, sq.markCooldown - simDt);
    if (sq.coverCheckTimer > 0) sq.coverCheckTimer = Math.max(0, sq.coverCheckTimer - simDt);
    if (sq.peekTimer > 0) sq.peekTimer = Math.max(0, sq.peekTimer - simDt);

    const surfNow = getSurfaceEffect(ux, uz);
    const inWater = waterNow.inWater && unit.group.position.y <= floorY + 0.18;
    const waterSlow = !inWater ? 1 : waterNow.isDeep ? 0.44 : 0.62;
    const moveMult = unit.speedMultiplier * waterSlow * surfNow.moveMult * endgameSpeedBoost * (unit.hasteTimer > 0 ? unit.hasteMultiplier : 1);
    const isRooted = unit.rootTimer > 0;
    const moveSpeed = unit.definition.moveSpeed * moveMult;

    const target = chooseSoldierTarget(unit, nearestEnemyFn(unit), elapsed);

    function moveToward(dirX, dirZ, speedFactor = 1.0, faceDir = true) {
      if (isRooted) return false;
      const steer = computeObstacleAvoidSteer(unit, dirX, dirZ);
      const sx = dirX - dirZ * steer;
      const sz = dirZ + dirX * steer;
      const sl = Math.hypot(sx, sz) || 1;
      const mx = sx / sl;
      const mz = sz / sl;
      unit.group.position.x += mx * moveSpeed * speedFactor * simDt;
      unit.group.position.z += mz * moveSpeed * speedFactor * simDt;
      if (faceDir) {
        const desiredYaw = Math.atan2(mx, mz);
        unit.group.rotation.y += wrapAngle(desiredYaw - unit.group.rotation.y) * Math.min(1, 11 * simDt);
      }
      return true;
    }

    function faceTargetSmooth(tx, tz, rate = 12) {
      const desired = Math.atan2(tx - ux, tz - uz);
      unit.group.rotation.y += wrapAngle(desired - unit.group.rotation.y) * Math.min(1, rate * simDt);
      const relHead = wrapAngle(desired - unit.group.rotation.y);
      sq.headTargetYaw = THREE.MathUtils.clamp(relHead, -0.78, 0.78);
    }

    if (!target) {
      sq.state = "celebrate";
      sq.inCover = false;
      sq.reloadTimer = 0;
      sq.crouchAmt += (0 - sq.crouchAmt) * Math.min(1, 8 * simDt);
      return { isMoving: false, target: null };
    }

    const dx = target.group.position.x - ux;
    const dz = target.group.position.z - uz;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;
    const edgeDist = dist - unit.definition.radius - target.definition.radius;

    // Rapid multi-round automatic burst continuation (M4A1 3-rd, M249 SAW 4-rd, MK12 2-rd double-tap!)
    if (sq.burstRemaining > 0 && sq.reloadTimer <= 0 && target.alive && !isRooted) {
      sq.burstGap -= simDt;
      if (sq.burstGap <= 0) {
        sq.burstRemaining--;
        sq.burstGap = spec.burstGap;
        const perRoundScale = 1 / Math.max(1, spec.burstSize);
        fireSingleShot(unit, target, perRoundScale, elapsed);
      }
    }

    // 1. CHECK FALLEN ALLY REACTION
    if (sq.allyDownTimer > 0 && sq.reloadTimer <= 0) {
      sq.allyDownTimer = Math.max(0, sq.allyDownTimer - simDt);
      sq.state = "check_ally";
      if (sq.allyDownPos) {
        const toFall = Math.atan2(sq.allyDownPos.x - ux, sq.allyDownPos.z - uz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toFall - unit.group.rotation.y), -0.9, 0.9);
      }
      return { isMoving: false, target };
    }

    // 2. ACTIVE DANGER DETECTION & PRE-IMPACT EVADE
    const danger = isPointInDanger(unit, ux, uz);
    const threatTooClose =
      !target.definition.isHuman &&
      edgeDist < (role === "support" ? 3.2 : 4.2) &&
      (target.definition.mass >= 2.2 || target.chargeTimer > 0 || target.jumpAirActive || target.attackAnimTimer > 0);

    if ((danger || threatTooClose) && sq.evadeTimer <= 0 && sq.evadeCooldown <= 0 && !isRooted) {
      if (sq.evadePending <= 0) {
        sq.evadePending = 0.06 + sq.reactionDelay * 0.28;
        sq.pendingDangerPos = danger ? { x: danger.x, z: danger.z } : { x: target.group.position.x, z: target.group.position.z };
        const toD = Math.atan2(sq.pendingDangerPos.x - ux, sq.pendingDangerPos.z - uz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toD - unit.group.rotation.y), -0.9, 0.9);
        sq.bipodDeployed = false;
        sq.bipodSetup = 0;
      }
    }

    if (sq.evadePending > 0) {
      sq.evadePending -= simDt;
      sq.state = "alert";
      sq.crouchAmt += (0.5 - sq.crouchAmt) * Math.min(1, 14 * simDt);
      if (sq.evadePending <= 0) {
        let ex = -nx * 0.65 + (-nz * sq.flankSign) * 0.84;
        let ez = -nz * 0.65 + (nx * sq.flankSign) * 0.84;
        if (danger && danger.isLane && Math.hypot(danger.dirX, danger.dirZ) > 0.01) {
          const sideDot = (ux - danger.x) * (-danger.dirZ) + (uz - danger.z) * danger.dirX;
          const side = sideDot >= 0 ? 1 : -1;
          ex = -danger.dirZ * side * 0.95 - danger.dirX * 0.3;
          ez = danger.dirX * side * 0.95 - danger.dirZ * 0.3;
        }
        const el = Math.hypot(ex, ez) || 1;
        sq.evadeDirX = ex / el;
        sq.evadeDirZ = ez / el;
        sq.evadeTimer = 0.48 + sq.reactionDelay * 0.25;
        sq.evadeCooldown = role === "scout" ? 1.85 : role === "rifle" ? 2.2 : 2.9;
        sq.inCover = false;
        sq.coverSlot = null;
        sq.evadeCount++;
        sq.flankSign = -sq.flankSign;
        effects.evadeDashVfx(unit.group.position, sq.evadeDirX, sq.evadeDirZ);
        if (sq.evadeCount === 1 || Math.random() < 0.35) {
          effects.floatingText(unit.group.position, "NÉ ĐÒN!", "#fef08a", 0.8);
        }
        mem.counterWaveUntil = Math.max(mem.counterWaveUntil, elapsed + 3.8);
      }
      return { isMoving: false, target };
    }

    if (sq.evadeTimer > 0) {
      sq.evadeTimer = Math.max(0, sq.evadeTimer - simDt);
      sq.state = "evade";
      sq.crouchAmt += (0.68 - sq.crouchAmt) * Math.min(1, 14 * simDt);
      const moved = moveToward(sq.evadeDirX, sq.evadeDirZ, 1.46, true);
      const toT = Math.atan2(dx, dz);
      sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toT - unit.group.rotation.y), -0.9, 0.9);
      if (sq.evadeTimer === 0) {
        unit.cooldown = Math.min(unit.cooldown, 0.12 + sq.reactionDelay * 0.35);
      }
      return { isMoving: moved, target };
    }

    // 3. SMART MULTI-STAGE RELOAD (Backs up slightly if exposed near bug, kneels deeply in cover!)
    if (sq.reloadTimer > 0) {
      sq.reloadTimer = Math.max(0, sq.reloadTimer - simDt);
      sq.state = "reload";
      const p = 1 - sq.reloadTimer / Math.max(0.1, sq.reloadDuration);

      faceTargetSmooth(target.group.position.x, target.group.position.z, 10);
      let moved = false;
      if (!sq.inCover && dist < 7.5 && !isRooted) {
        // Tactical backpedal away from giant monster while working the workspace reload!
        moved = moveToward(-nx * 0.85 - nz * 0.4 * sq.flankSign, -nz * 0.85 + nx * 0.4 * sq.flankSign, 0.52, false);
        sq.crouchAmt += (0.42 - sq.crouchAmt) * Math.min(1, 10 * simDt);
      } else {
        sq.crouchAmt += (0.86 - sq.crouchAmt) * Math.min(1, 11 * simDt);
      }

      if (sq.reloadStage < 1 && p >= 0.18) {
        sq.reloadStage = 1;
        sfx.playMagOut();
        const dropPos = unit.model?.magPivot
          ? (unit.group.updateMatrixWorld(true), unit.model.magPivot.getWorldPosition(_magWorld), _magWorld.clone())
          : getWorldMarker(unit, unit.model?.ejectionPort, 0.78);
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

    // 4. PATROL (LOW READY) -> SPOT -> STAGGERED SQUAD ALERT CASCADE!
    const detectRange = role === "scout" ? 27.5 : 21.5;
    if (!sq.alertDone) {
      const targetStealthed = target.definition.isHuman && isInTallGrass(target.group.position.x, target.group.position.z);
      const effDetect = targetStealthed ? detectRange * 0.65 : detectRange;

      if (sq.alertPending > 0) {
        sq.alertPending -= simDt;
        sq.state = "alert";
        faceTargetSmooth(target.group.position.x, target.group.position.z, 10);
        if (sq.alertPending <= 0) {
          sq.alertDone = true;
          sq.signalTimer = 0.4;
          sq.coverCheckTimer = 0;
        }
        return { isMoving: false, target };
      }

      if (dist <= effDetect) {
        sq.alertDone = true;
        sq.signalTimer = 0.74;
        sq.signalCount++;
        sq.state = "alert";
        unit.group.rotation.y = Math.atan2(dx, dz);
        mem.spottedTarget = target;
        mem.spottedAt = elapsed;
        mem.counterWaveUntil = elapsed + 4.5;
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
            const ad = Math.hypot(ally.group.position.x - ux, ally.group.position.z - uz);
            if (ad <= 18) {
              ally.sq.alertPending = stagger + ally.sq.reactionDelay * 0.45;
              stagger += 0.13;
            }
          }
        }
        if (role === "scout") {
          target.markedTimer = Math.max(target.markedTimer || 0, 5.8);
          sq.markCooldown = 4.6;
        }
        return { isMoving: false, target };
      }

      sq.state = "patrol";
      sq.crouchAmt += (0.14 - sq.crouchAmt) * Math.min(1, 8 * simDt);
      sq.headScanTimer -= simDt;
      if (sq.headScanTimer <= 0) {
        sq.headScanTimer = 1.1 + Math.random() * 1.1;
        sq.headTargetYaw = (Math.random() - 0.5) * 1.05;
      }
      const moved = moveToward(nx, nz, 0.82, true);
      return { isMoving: moved, target };
    }

    if (sq.signalTimer > 0.34) {
      sq.state = "alert";
      faceTargetSmooth(target.group.position.x, target.group.position.z, 13);
      return { isMoving: false, target };
    }

    // 5. MEDIC PRIORITY: RUSH TO STABILIZE KNOCKED-DOWN, DEBUBFFED, OR WOUNDED SQUADMATES!
    if (role === "medic" && sq.healCooldown <= 0) {
      const patient = findMedicAllyNeedingHelp(unit);
      if (patient) {
        sq.state = "support_heal";
        sq.inCover = false;
        const ax = patient.ally.group.position.x;
        const az = patient.ally.group.position.z;
        if (patient.dist <= 7.6) {
          faceTargetSmooth(ax, az, 14);
          sq.healCooldown = 2.4;
          sq.healAnimTimer = 0.52;
          sq.healCount++;
          const healed = Math.min(patient.ally.maxHp - patient.ally.hp, 44);
          patient.ally.hp = Math.min(patient.ally.maxHp, patient.ally.hp + 44);
          if (patient.ally.model?.hpBarFill) {
            patient.ally.model.hpBarFill.scale.x = Math.max(0.01, patient.ally.hp / patient.ally.maxHp);
          }
          const hadDebuff = patient.isDebuffed;
          patient.ally.slowTimer = 0;
          patient.ally.speedMultiplier = 1;
          patient.ally.rootTimer = 0;
          patient.ally.poisonTimer = 0;
          patient.ally.poisonDps = 0;
          patient.ally.blindTimer = 0;
          // Medic adrenaline helps a downed teammate stand back up faster!
          if (patient.ally.flipTimer > 0.45) patient.ally.flipTimer *= 0.65;
          if (patient.ally.model?.slowIndicator) patient.ally.model.slowIndicator.visible = false;
          sfx.playMedicHeal();
          effects.medicHealBeamVfx(unit.group.position, patient.ally.group.position, hadDebuff);
          effects.floatingText(
            patient.ally.group.position,
            patient.isDowned ? "CỨU ĐỒNG ĐỘI!" : hadDebuff ? "GỠ CHẬM!" : `+${Math.max(10, Math.round(healed))} HP`,
            "#4ade80",
            0.86
          );
          return { isMoving: false, target };
        }
        const adx = ax - ux;
        const adz = az - uz;
        const ad = Math.hypot(adx, adz) || 1;
        const moved = moveToward(adx / ad, adz / ad, 1.12, true);
        return { isMoving: moved, target };
      }
    }

    // 6. TACTICAL COVER EVALUATION & SMART CROSSFIRE FLANKING!
    const wantCover =
      matchStale < 4.5 &&
      dist <= unit.definition.range + 4.5 &&
      (role === "rifle" || role === "scout" || role === "medic" || (role === "support" && !sq.bipodDeployed));

    if (wantCover && sq.coverCheckTimer <= 0) {
      sq.coverCheckTimer = 2.2 + sq.reactionDelay;
      if (sq.coverSlot) {
        const threatToObs = Math.hypot(sq.coverSlot.obsX - target.group.position.x, sq.coverSlot.obsZ - target.group.position.z);
        const slotToThreat = Math.hypot(sq.coverSlot.x - target.group.position.x, sq.coverSlot.z - target.group.position.z);
        if (slotToThreat < threatToObs - 0.35 || slotToThreat < 3.8 || slotToThreat > unit.definition.range + 1.4) {
          sq.coverSlot = null;
          sq.inCover = false;
        }
      }
      if (!sq.coverSlot) {
        const occupied = getOccupiedCoverSlots(unit);
        // Offset search anchor slightly into soldier's assigned flank sector so squad fans out into real crossfire!
        const flankTargetX = target.group.position.x + (-nz * sq.flankSector) * 3.4;
        const flankTargetZ = target.group.position.z + (nx * sq.flankSector) * 3.4;
        const slot = findBestCoverSlot(unit, flankTargetX, flankTargetZ, occupied, 13.5);
        if (slot) sq.coverSlot = slot;
      }
    }

    if (sq.coverSlot && matchStale < 4.5) {
      const cdx = sq.coverSlot.x - ux;
      const cdz = sq.coverSlot.z - uz;
      const cdist = Math.hypot(cdx, cdz);
      if (cdist > 0.72) {
        sq.inCover = false;
        sq.state = "cover_move";
        sq.crouchAmt += (0.34 - sq.crouchAmt) * Math.min(1, 10 * simDt);
        const moved = moveToward(cdx / cdist, cdz / cdist, 1.14, true);
        const toT = Math.atan2(dx, dz);
        sq.headTargetYaw = THREE.MathUtils.clamp(wrapAngle(toT - unit.group.rotation.y), -0.85, 0.85);
        return { isMoving: moved, target };
      }
      if (!sq.inCover) {
        sq.inCover = true;
        sq.coverCount++;
      }
      sq.state = "cover_fire";
      faceTargetSmooth(target.group.position.x, target.group.position.z, 13);
      const peeking = sq.peekTimer > 0 || unit.cooldown <= 0.22;
      const targetCrouch = peeking ? 0.56 : 0.88;
      sq.crouchAmt += (targetCrouch - sq.crouchAmt) * Math.min(1, 12 * simDt);
      if (dist <= unit.definition.range && unit.cooldown <= 0) {
        sq.peekTimer = 0.42;
        if (role === "support" && !sq.bipodDeployed) {
          sq.bipodSetup += simDt;
          if (sq.bipodSetup >= 0.4) sq.bipodDeployed = true;
        } else {
          triggerSoldierAttack(unit, target, elapsed);
        }
      }
      return { isMoving: false, target };
    }

    // 7. OPEN-FIELD SMART CROSSFIRE & RUN-AND-GUN KITING!
    sq.inCover = false;
    const idealDist = role === "support" ? 10.6 : role === "scout" ? 10.8 : role === "medic" ? 9.0 : 8.8;

    if (edgeDist > unit.definition.range - 0.8) {
      sq.bipodDeployed = false;
      sq.bipodSetup = 0;
      sq.state = "patrol";
      sq.crouchAmt += (0.24 - sq.crouchAmt) * Math.min(1, 8 * simDt);
      const flank = dist > 6 ? 0.34 * sq.flankSector : 0;
      const ax = nx - nz * flank;
      const az = nz + nx * flank;
      const al = Math.hypot(ax, az) || 1;
      const moved = moveToward(ax / al, az / al, 1.02, true);
      return { isMoving: moved, target };
    }

    if (role === "support" && !sq.bipodDeployed) {
      sq.state = "counter";
      faceTargetSmooth(target.group.position.x, target.group.position.z, 13);
      sq.crouchAmt += (0.72 - sq.crouchAmt) * Math.min(1, 10 * simDt);
      sq.bipodSetup += simDt;
      if (sq.bipodSetup >= 0.42) {
        sq.bipodDeployed = true;
        effects.puff(unit.group.position, 0xe7d8b9, 3, 0.14, 0.26);
      }
      return { isMoving: false, target };
    }

    // Smart Flanking Orbit around Armored Bosses (Scout & Rifleman circle to flank/rear of Rhino!) + Kiting Fast Rushers!
    const isFrontArmoredBoss = target.id === "rhino" || target.id === "stag_beetle";
    let isStrafing = false;
    if (matchStale < 4.0 && !isRooted && role !== "support") {
      if (dist < idealDist * 0.62) {
        // Run-and-gun backpedal + lateral kite while STILL firing!
        sq.state = "evade";
        sq.crouchAmt += (0.34 - sq.crouchAmt) * Math.min(1, 10 * simDt);
        const bx = -nx * 0.78 - nz * 0.56 * sq.flankSign;
        const bz = -nz * 0.78 + nx * 0.56 * sq.flankSign;
        const bl = Math.hypot(bx, bz) || 1;
        isStrafing = moveToward(bx / bl, bz / bl, 0.86, false);
        faceTargetSmooth(target.group.position.x, target.group.position.z, 12);
      } else if (isFrontArmoredBoss && sq.flankSector !== 0 && unit.cooldown > 0.16) {
        // Deliberately orbit laterally into Rhino's unarmored flank/rear crossfire zone!
        const fFwdX = Math.sin(target.group.rotation.y);
        const fFwdZ = Math.cos(target.group.rotation.y);
        const dotFront = -(fFwdX * nx + fFwdZ * nz);
        if (dotFront > 0.32) {
          sq.state = "cover_move";
          sq.crouchAmt += (0.32 - sq.crouchAmt) * Math.min(1, 10 * simDt);
          const ox = -nz * sq.flankSector * 0.92 + nx * 0.12;
          const oz = nx * sq.flankSector * 0.92 + nz * 0.12;
          const ol = Math.hypot(ox, oz) || 1;
          isStrafing = moveToward(ox / ol, oz / ol, 0.88, false);
          faceTargetSmooth(target.group.position.x, target.group.position.z, 12);
        }
      }
    }

    if (!isStrafing) {
      sq.state = "counter";
      const targetCrouch = role === "support" ? 0.72 : isInTallGrass(ux, uz) ? 0.65 : 0.18;
      sq.crouchAmt += (targetCrouch - sq.crouchAmt) * Math.min(1, 10 * simDt);
      faceTargetSmooth(target.group.position.x, target.group.position.z, 13);
    }

    if (unit.cooldown <= 0 && unit.group.position.y <= floorY + 0.22) {
      triggerSoldierAttack(unit, target, elapsed);
    }
    return { isMoving: isStrafing, target };
  }

  function triggerSoldierAttack(unit, target, elapsedNow) {
    const role = unit.definition.soldierRole || "rifle";
    const spec = WEAPON_MAG_SPECS[role] || WEAPON_MAG_SPECS.rifle;
    const sq = unit.sq;
    if (sq.ammo <= 0) {
      startReload(unit, elapsedNow);
      return;
    }
    let cd = 1 / unit.definition.attackSpeed;
    // Bounding Overwatch urgency: boost suppression cadence 15% when covering a reloading or downed buddy!
    const mem = teamMemory[unit.team];
    if (elapsedNow <= mem.overwatchUntil) cd *= 0.86;
    cd *= 0.9 + Math.random() * 0.2;
    if (unit.blindTimer > 0) cd *= 1.25;
    unit.cooldown = cd;
    unit.inCombatRange = true;

    const rounds = Math.min(spec.burstSize, sq.ammo);
    sq.burstRemaining = Math.max(0, rounds - 1);
    sq.burstGap = spec.burstGap;
    const perRoundScale = 1 / Math.max(1, spec.burstSize);
    fireSingleShot(unit, target, perRoundScale, elapsedNow);
  }

  return {
    initSoldier,
    resetAll,
    addDangerZone,
    notifyAllyFallen,
    stepDangerZones,
    stepSoldier
  };
}
