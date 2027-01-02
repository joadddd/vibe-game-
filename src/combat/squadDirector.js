import * as THREE from "three";
import {
  hasLineOfSight,
  isUnsafeRetreatPoint,
  computeSafeRetreatDir,
  findTerrainBarrierPoint,
  isPlacementBlocked,
  getWaterInfo,
  isInTallGrass
} from "../terrain.js";
import { isAirborneTarget } from "./helpers.js";

// Stage 3: Squad-Level Tactical Director (runs per team in Auto mode!)
// Coordinates:
//   3A: 5-Phase Engagement Sequence (RECON -> OCCUPY -> OPEN_FIRE -> MANEUVER -> CONSOLIDATE)
//   3B: Strict Minimum Stand-off (>= 60% weapon range from melee threats; alternating bounding retreat)
//   3C: Force-Ratio Evaluation (HP, DPS, count, ammo/heals -> ADVANCE / HOLD / FALLBACK to lake/chokepoint)
//   3D: March Wedge Formation (Scout/lead front, flanks left/right, Medic center-rear, max 10u tether!)
//   3E: Casualty Adaptation (tighten defensive posture, promote Rifleman to lead if Scout lost)
//   3F: Anti-Stalemate (> 8s no damage -> staged bounding advance!)
//   2B: Alternating Half-Squad Bounding Overwatch (Group 0 vs Group 1)
//   2C: Staggered Reload Cap (<= half squad reloading at once)
//   2E: Dynamic Formation Selection (WEDGE / CLUSTER_BACK / ANVIL_FLANK / SPREAD_SCATTER / ANTI_AIR)
//   2G: Shared Team Limited-Vision Memory (exact coords only with clear LOS; last-known-position when hidden!)

export const STAGE_LABELS = Object.freeze({
  RECON: "1. Trinh sát",
  OCCUPY: "2. Chiếm vị trí",
  OPEN_FIRE: "3. Khai hỏa",
  MANEUVER: "4. Cơ động",
  CONSOLIDATE: "5. Củng cố",
  STAGED_ADVANCE: "Tiến phá bế tắc"
});

export const FORMATION_LABELS = Object.freeze({
  WEDGE: "Hình nêm",
  FILE: "Hàng dọc (khe hẹp)",
  LINE: "Hàng ngang xung phong",
  CLUSTER_BACK: "Cụm chống bầy",
  ANVIL_FLANK: "Ghìm & Bọc sườn",
  SPREAD_SCATTER: "Tản chống nổ",
  ANTI_AIR: "Phòng không"
});

export const MOVE_TECH_LABELS = Object.freeze({
  TRAVELING: "Hành quân đồng loạt",
  TRAVELING_OVERWATCH: "Hành quân cảnh giới",
  BOUNDING_ALTERNATE: "Nhảy cóc vượt mặt",
  BOUNDING_SUCCESSIVE: "Nhảy cóc ngang hàng",
  LDA_CROSSING: "Vượt vùng trống (LDA)"
});

export const POSTURE_LABELS = Object.freeze({
  ADVANCE: "Áp đảo · Tiến công",
  HOLD: "Ngang sức · Giữ trận",
  FALLBACK: "Bất lợi · Lùi địa hình"
});

export function createSquadDirector({ units, flags }) {
  const makeState = () => ({
    initialCount: 0,
    aliveCount: 0,
    stage: "RECON",
    formation: "WEDGE",
    moveTech: "TRAVELING",
    posture: "HOLD",
    forceRatio: 1.0,
    lastThinkAt: -99,
    stageEnteredAt: 0,
    boundGroup: 0,
    boundSwitchAt: 0,
    boundWaveIndex: 0,
    ldaCrossingActive: false,
    shiftFireCalloutAt: -99,
    lastBoundCalloutAt: -99,
    leadUnit: null,
    anvilUnit: null,
    anchorX: 0,
    anchorZ: 0,
    centroidX: 0,
    centroidZ: 0,
    enemyCentroidX: 0,
    enemyCentroidZ: 0,
    hasVisibleEnemy: false,
    hasKnownEnemy: false,
    nearestEnemyDist: Infinity,
    ambushReady: false,
    fireOpen: false,
    barrierPoint: null,
    stagedLegUntil: -1,
    stagedWayX: 0,
    stagedWayZ: 0,
    // 2G: Shared team visual memory (enemyUnit -> { unit, lastX, lastZ, prevX, prevZ, vx, vz, seenAt, visibleNow, hp, mass, isRanged, isFlying, aoeRadius, speed })
    knownEnemies: new Map(),
    // 2A: Per-frame/think target claim counters (enemyUnit -> number of allied soldiers targeting it)
    targetClaims: new Map(),
    // Slot assignment map (unit -> { x, z, watchYaw, roleInPlan })
    formationSlots: new Map(),
    // Staggered alert & coordination memory
    spottedTarget: null,
    spottedAt: -99,
    counterWaveUntil: -1,
    overwatchUntil: -1,
    moverUnit: null,
    moverUntil: -1,
    rescueTarget: null,
    rescueUntil: -1,
    lastAlertSfx: -99,
    lastDangerVfx: -99,
    lastFlankCallout: -99,
    lastCounterCallout: -99,
    lastKillAt: -99
  });

  const teams = { blue: makeState(), red: makeState() };

  function reset() {
    teams.blue = makeState();
    teams.red = makeState();
    for (const t of ["blue", "red"]) {
      const soldiers = units.filter((u) => u.alive && u.definition.isHuman && u.team === t);
      teams[t].initialCount = soldiers.length;
      teams[t].aliveCount = soldiers.length;
      if (soldiers.length > 0) {
        let cx = 0, cz = 0;
        for (const s of soldiers) { cx += s.group.position.x; cz += s.group.position.z; }
        teams[t].anchorX = cx / soldiers.length;
        teams[t].anchorZ = cz / soldiers.length;
        teams[t].centroidX = teams[t].anchorX;
        teams[t].centroidZ = teams[t].anchorZ;
      }
    }
  }

  function getTeam(team) {
    return teams[team] || teams.blue;
  }

  // 2G: Refresh shared team visual memory ONLY from real clear-LOS observations!
  function updateTeamVision(team, soldiers, elapsed) {
    const st = teams[team];
    const useLimitedVision = Boolean(flags.memoryVision2G);

    for (const rec of st.knownEnemies.values()) {
      rec.visibleNow = false;
    }

    for (const foe of units) {
      if (!foe.alive || foe.team === team) {
        st.knownEnemies.delete(foe);
        continue;
      }
      const fx = foe.group.position.x;
      const fz = foe.group.position.z;
      const airborne = isAirborneTarget(foe);
      let seen = !useLimitedVision;

      if (useLimitedVision) {
        const foeConcealedGrass = !airborne && Boolean(isInTallGrass(fx, fz)) && (foe.revealTimer || 0) <= 0;
        const foeSubmergedWater = !airborne && Boolean(foe.sq?.waterSubmerged) && (foe.revealTimer || 0) <= 0;
        for (let i = 0; i < soldiers.length; i++) {
          const s = soldiers[i];
          const sx = s.group.position.x;
          const sz = s.group.position.z;
          const isScout = s.definition.soldierRole === "scout";
          const d = Math.hypot(fx - sx, fz - sz);
          // Tall elephant-grass & submerged deep-water concealment strictly hide enemies from distant view!
          if (foeConcealedGrass) {
            const spotD = isScout ? 7.2 : 5.2;
            if (d <= spotD) { seen = true; break; }
            continue;
          }
          if (foeSubmergedWater) {
            const spotD = isScout ? 8.0 : 5.8;
            if (d <= spotD) { seen = true; break; }
            continue;
          }
          // Enhanced Tactical Observation: Scout LPVO optics 56m; Rifle/Support/Medic 42m + 6.5m peripheral hearing!
          const sightRange = isScout ? 56.0 : 42.0;
          if (d > sightRange) continue;
          // Airborne units, peripheral awareness (< 6.5m), or clear LOS across terrain!
          if (airborne || d < 6.5 || hasLineOfSight(sx, sz, fx, fz).clear) {
            seen = true;
            break;
          }
        }
      }

      if (seen) {
        const prev = st.knownEnemies.get(foe);
        const dt = prev ? Math.max(0.05, elapsed - prev.seenAt) : 0.25;
        const vx = prev ? THREE.MathUtils.clamp((fx - prev.lastX) / dt, -14, 14) : 0;
        const vz = prev ? THREE.MathUtils.clamp((fz - prev.lastZ) / dt, -14, 14) : 0;
        st.knownEnemies.set(foe, {
          unit: foe,
          lastX: fx,
          lastZ: fz,
          vx,
          vz,
          seenAt: elapsed,
          visibleNow: true,
          hp: foe.hp,
          maxHp: foe.maxHp,
          mass: foe.definition.mass,
          damage: foe.definition.damage,
          attackSpeed: foe.definition.attackSpeed,
          isRanged: foe.definition.isRanged,
          isFlying: airborne,
          aoeRadius: foe.definition.aoeRadius || 0,
          moveSpeed: foe.definition.moveSpeed
        });
      }
    }

    // Expire stale memories (> 13s unseen)
    for (const [foe, rec] of st.knownEnemies.entries()) {
      if (!foe.alive || (!rec.visibleNow && elapsed - rec.seenAt > 13.0)) {
        st.knownEnemies.delete(foe);
      }
    }
  }

  // 3C: Evaluate force ratio comparing HP, DPS, count, and remaining ammo/med charges!
  function evaluateForceRatio(soldiers, knownList) {
    let ourScore = 0;
    for (const s of soldiers) {
      const sq = s.sq;
      const hpRatio = s.hp / Math.max(1, s.maxHp);
      const ammoFactor = sq ? 0.68 + 0.32 * (sq.ammo / Math.max(1, sq.maxAmmo)) : 1;
      const medBonus = s.definition.soldierRole === "medic" && sq ? (sq.healCharges || 0) * 14 : 0;
      const grenBonus = s.definition.soldierRole === "rifle" && sq && sq.grenades > 0 ? 22 : 0;
      ourScore += (s.hp * 0.55 + s.definition.damage * s.definition.attackSpeed * 3.4) * ammoFactor * (0.65 + 0.35 * hpRatio) + medBonus + grenBonus;
    }

    let enemyScore = 0;
    for (const rec of knownList) {
      const foe = rec.unit;
      enemyScore += foe.hp * 0.42 + foe.definition.damage * foe.definition.attackSpeed * 3.1 + foe.definition.mass * 6.0;
    }
    if (enemyScore <= 1) return 2.0;
    return ourScore / enemyScore;
  }

  // Assign clean non-overlapping formation positions & watch sectors (Stage 2E + 3D!)
  function assignFormationSlots(st, soldiers, fwdX, fwdZ) {
    st.formationSlots.clear();
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const baseYaw = Math.atan2(fwdX, fwdZ);
    const n = soldiers.length;
    if (n === 0) return;

    // Sort soldiers deterministically by tactical role: Scout/Lead -> Rifle -> Support -> Medic
    const roleOrder = { scout: 0, rifle: 1, support: 2, medic: 3 };
    const ordered = [...soldiers].sort((a, b) => (roleOrder[a.definition.soldierRole] ?? 2) - (roleOrder[b.definition.soldierRole] ?? 2));
    const maxTether = st.aliveCount < st.initialCount ? 7.6 : 9.4; // Stage 3D & 3E: never > 10u from squad!

    const clampSlot = (rawX, rawZ) => {
      let x = THREE.MathUtils.clamp(rawX, -54.0, 54.0);
      let z = THREE.MathUtils.clamp(rawZ, -31.0, 31.0);
      const dx = x - st.anchorX;
      const dz = z - st.anchorZ;
      const d = Math.hypot(dx, dz);
      if (d > maxTether) {
        x = st.anchorX + (dx / d) * maxTether;
        z = st.anchorZ + (dz / d) * maxTether;
      }
      if (isUnsafeRetreatPoint(x, z, 0.45, false)) {
        const safe = computeSafeRetreatDir(st.anchorX, st.anchorZ, x - st.anchorX, z - st.anchorZ, 0.5, false);
        x = THREE.MathUtils.clamp(st.anchorX + safe.x * Math.min(d, 4.5), -54.0, 54.0);
        z = THREE.MathUtils.clamp(st.anchorZ + safe.z * Math.min(d, 4.5), -31.0, 31.0);
      }
      return { x, z };
    };

    if (st.formation === "FILE") {
      // ATP 3-21.8 File Formation (narrow obstacle/shore corridor): alternating Left-Right-Left-Rear sectors!
      const lead = st.leadUnit || ordered[0];
      const medic = ordered.find((s) => s.definition.soldierRole === "medic" && s !== lead);
      const rest = ordered.filter((s) => s !== lead && s !== medic);
      const fileOrder = [lead, ...rest, ...(medic ? [medic] : [])];
      for (let i = 0; i < fileOrder.length; i++) {
        const depth = 2.4 - i * 1.85;
        const microLat = (i % 2 === 0 ? 1 : -1) * 0.25;
        const pt = clampSlot(st.anchorX + fwdX * depth + rightX * microLat, st.anchorZ + fwdZ * depth + rightZ * microLat);
        const watchYaw =
          i === 0 ? baseYaw :
          i === fileOrder.length - 1 ? baseYaw + Math.PI :
          baseYaw + (i % 2 === 1 ? 1.15 : -1.15);
        st.formationSlots.set(fileOrder[i], { x: pt.x, z: pt.z, watchYaw, roleInPlan: i === 0 ? "point_lead" : "file_guard" });
      }
    } else if (st.formation === "LINE") {
      // ATP 3-21.8 Skirmish Line (max unobstructed frontal firepower during strong ADVANCE!)
      const spacing = 2.8;
      for (let i = 0; i < ordered.length; i++) {
        const lat = (i - (ordered.length - 1) / 2) * spacing;
        const isMed = ordered[i].definition.soldierRole === "medic";
        const depth = isMed ? -1.1 : 0.4;
        const pt = clampSlot(st.anchorX + rightX * lat + fwdX * depth, st.anchorZ + rightZ * lat + fwdZ * depth);
        st.formationSlots.set(ordered[i], { x: pt.x, z: pt.z, watchYaw: baseYaw, roleInPlan: isMed ? "rear_medic" : "skirmish_line" });
      }
    } else if (st.formation === "CLUSTER_BACK") {
      // Stage 2E (Swarm): Tight defensive back-to-back cluster, Medic in center, outward sectors!
      const medic = ordered.find((s) => s.definition.soldierRole === "medic");
      const outer = ordered.filter((s) => s !== medic);
      if (medic) {
        const pt = clampSlot(st.anchorX - fwdX * 0.45, st.anchorZ - fwdZ * 0.45);
        st.formationSlots.set(medic, { x: pt.x, z: pt.z, watchYaw: baseYaw + Math.PI, roleInPlan: "center_medic" });
      }
      const r = 1.9;
      for (let i = 0; i < outer.length; i++) {
        const ang = (i / Math.max(1, outer.length)) * Math.PI * 2 + baseYaw;
        const pt = clampSlot(st.anchorX + Math.sin(ang) * r, st.anchorZ + Math.cos(ang) * r);
        st.formationSlots.set(outer[i], { x: pt.x, z: pt.z, watchYaw: ang, roleInPlan: "cluster_guard" });
      }
    } else if (st.formation === "SPREAD_SCATTER") {
      // Stage 2E (Ranged / AOE): Spread out >= 3.6 units apart!
      const spacing = 3.8;
      for (let i = 0; i < ordered.length; i++) {
        const lat = (i - (ordered.length - 1) / 2) * spacing;
        const depth = (i % 2 === 0 ? 0.6 : -1.2);
        const pt = clampSlot(st.anchorX + rightX * lat + fwdX * depth, st.anchorZ + rightZ * lat + fwdZ * depth);
        st.formationSlots.set(ordered[i], { x: pt.x, z: pt.z, watchYaw: baseYaw, roleInPlan: "spread" });
      }
    } else if (st.formation === "ANVIL_FLANK") {
      // Stage 2E (Heavy Armor): 1 Anvil (Support/front) draws frontal attention; others swing wide to flanks/rear!
      const anvil = ordered.find((s) => s.definition.soldierRole === "support") || ordered[0];
      st.anvilUnit = anvil;
      const flankers = ordered.filter((s) => s !== anvil);
      const anvilPt = clampSlot(st.anchorX + fwdX * 1.0, st.anchorZ + fwdZ * 1.0);
      st.formationSlots.set(anvil, { x: anvilPt.x, z: anvilPt.z, watchYaw: baseYaw, roleInPlan: "anvil" });

      for (let i = 0; i < flankers.length; i++) {
        const s = flankers[i];
        const isMed = s.definition.soldierRole === "medic";
        const side = i % 2 === 0 ? 1 : -1;
        const lat = isMed ? -side * 2.8 : side * 5.6;
        const depth = isMed ? -2.2 : 1.6;
        const pt = clampSlot(st.anchorX + rightX * lat + fwdX * depth, st.anchorZ + rightZ * lat + fwdZ * depth);
        st.formationSlots.set(s, { x: pt.x, z: pt.z, watchYaw: baseYaw - side * 0.45, roleInPlan: isMed ? "rear_medic" : "flanker" });
      }
    } else {
      // Stage 3D Default: March Wedge (Scout/Lead front point, wings left & right, Medic center-rear!)
      const lead = st.leadUnit || ordered[0];
      const medic = ordered.find((s) => s.definition.soldierRole === "medic" && s !== lead);
      const wings = ordered.filter((s) => s !== lead && s !== medic);

      const leadPt = clampSlot(st.anchorX + fwdX * (st.stage === "RECON" ? 3.4 : 2.1), st.anchorZ + fwdZ * (st.stage === "RECON" ? 3.4 : 2.1));
      st.formationSlots.set(lead, { x: leadPt.x, z: leadPt.z, watchYaw: baseYaw, roleInPlan: "point_lead" });

      if (medic) {
        const medPt = clampSlot(st.anchorX - fwdX * 2.1, st.anchorZ - fwdZ * 2.1);
        st.formationSlots.set(medic, { x: medPt.x, z: medPt.z, watchYaw: baseYaw + Math.PI, roleInPlan: "rear_medic" });
      }

      for (let i = 0; i < wings.length; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const tier = Math.floor(i / 2);
        const lat = side * (2.6 + tier * 1.4);
        const back = -(0.6 + tier * 1.6);
        const pt = clampSlot(st.anchorX + rightX * lat + fwdX * back, st.anchorZ + rightZ * lat + fwdZ * back);
        st.formationSlots.set(wings[i], {
          x: pt.x,
          z: pt.z,
          watchYaw: baseYaw + side * 0.62,
          roleInPlan: side > 0 ? "left_wing" : "right_wing"
        });
      }
    }
  }

  // Main per-team tactical coordinator update (called every frame; deep re-plan runs staggered every ~0.28s!)
  function updateTeam(team, elapsed, matchStale) {
    const st = teams[team];
    const soldiers = [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.alive && u.definition.isHuman && u.team === team) soldiers.push(u);
    }
    st.aliveCount = soldiers.length;
    if (soldiers.length === 0) return st;

    // Only re-evaluate full squad plan every 0.26s (staggered between blue & red)
    const offset = team === "blue" ? 0 : 0.13;
    if (elapsed - st.lastThinkAt < 0.24 && st.lastThinkAt > -50) {
      return st;
    }
    st.lastThinkAt = elapsed + offset * 0.01;

    // 1. Update centroid & assign lead unit (Stage 3E: Rifleman replaces Scout if Scout dies!)
    let cx = 0, cz = 0;
    for (let i = 0; i < soldiers.length; i++) {
      cx += soldiers[i].group.position.x;
      cz += soldiers[i].group.position.z;
      // Split into alternating bounding groups (0 vs 1) deterministically
      if (soldiers[i].sq) soldiers[i].sq.boundGroup = i % 2;
    }
    st.centroidX = cx / soldiers.length;
    st.centroidZ = cz / soldiers.length;

    st.leadUnit =
      soldiers.find((s) => s.definition.soldierRole === "scout") ||
      soldiers.find((s) => s.definition.soldierRole === "rifle") ||
      soldiers.find((s) => s.definition.soldierRole === "support") ||
      soldiers[0];

    // 2. Refresh 2G shared vision memory
    updateTeamVision(team, soldiers, elapsed);

    const knownList = Array.from(st.knownEnemies.values());
    const visibleList = knownList.filter((r) => r.visibleNow);
    st.hasKnownEnemy = knownList.length > 0;
    st.hasVisibleEnemy = visibleList.length > 0;

    // Refresh target claim counts (Stage 2A anti-overkill)
    st.targetClaims.clear();
    for (const s of soldiers) {
      const lt = s.sq?.lockedTarget;
      if (lt && lt.alive) {
        st.targetClaims.set(lt, (st.targetClaims.get(lt) || 0) + 1);
      }
    }

    // 3. Compute enemy centroid & nearest distance from KNOWN enemies (never peeking unseen enemies when 2G is ON!)
    let ecx = 0, ecz = 0;
    let nearestD = Infinity;
    let meleeCount = 0;
    let armorHeavyCount = 0;
    let rangedOrAoeCount = 0;
    let flyingCount = 0;
    const activeSet = visibleList.length > 0 ? visibleList : knownList;

    for (const rec of activeSet) {
      ecx += rec.lastX;
      ecz += rec.lastZ;
      const d = Math.hypot(rec.lastX - st.centroidX, rec.lastZ - st.centroidZ);
      if (d < nearestD) nearestD = d;
      if (!rec.isRanged && !rec.isFlying) meleeCount++;
      if (rec.mass >= 4.0 && (rec.unit.definition.armor >= 0.3 || rec.unit.id === "rhino" || rec.unit.id === "stag_beetle")) armorHeavyCount++;
      if (rec.isRanged || rec.aoeRadius > 0) rangedOrAoeCount++;
      if (rec.isFlying) flyingCount++;
    }
    if (activeSet.length > 0) {
      st.enemyCentroidX = ecx / activeSet.length;
      st.enemyCentroidZ = ecz / activeSet.length;
      st.nearestEnemyDist = nearestD;
    } else {
      // No known enemy at all -> orient cautiously toward enemy half of the arena!
      st.enemyCentroidX = team === "blue" ? 14 : -14;
      st.enemyCentroidZ = 0;
      st.nearestEnemyDist = 42;
    }

    const toEX = st.enemyCentroidX - st.centroidX;
    const toEZ = st.enemyCentroidZ - st.centroidZ;
    const toEL = Math.hypot(toEX, toEZ) || 1;
    const fwdX = toEX / toEL;
    const fwdZ = toEZ / toEL;

    // 4. Stage 2E + ATP 3-21.8: Dynamic Formation Adaptation (WEDGE / FILE / LINE / CLUSTER / ANVIL / SPREAD / ANTI_AIR)
    const rightX = -fwdZ;
    const rightZ = fwdX;
    const corridorTight =
      isPlacementBlocked(st.centroidX + rightX * 3.0, st.centroidZ + rightZ * 3.0, 0.55) ||
      isPlacementBlocked(st.centroidX - rightX * 3.0, st.centroidZ - rightZ * 3.0, 0.55) ||
      getWaterInfo(st.centroidX + rightX * 3.2, st.centroidZ + rightZ * 3.2).isDeep ||
      getWaterInfo(st.centroidX - rightX * 3.2, st.centroidZ - rightZ * 3.2).isDeep;

    // 5. Stage 3C + 3E: Force-Ratio Evaluation & Casualty Defensive Shift
    let ratio = evaluateForceRatio(soldiers, activeSet);
    if (st.aliveCount < st.initialCount) {
      // Stage 3E: Losing squadmates shifts squad more cautious & defensive!
      ratio *= 0.85;
    }
    st.forceRatio = ratio;
    if (ratio >= 1.22) st.posture = "ADVANCE";
    else if (ratio >= 0.78) st.posture = "HOLD";
    else st.posture = "FALLBACK";

    if (flags.dynamicForm2E) {
      if (flyingCount > 0 && meleeCount < 5) {
        st.formation = "ANTI_AIR";
      } else if (rangedOrAoeCount > 0 && meleeCount < 5) {
        st.formation = "SPREAD_SCATTER";
      } else if (meleeCount >= 5) {
        st.formation = "CLUSTER_BACK";
      } else if (armorHeavyCount > 0 && soldiers.length >= 2) {
        st.formation = "ANVIL_FLANK";
      } else if (corridorTight && (!st.hasVisibleEnemy || st.nearestEnemyDist > 12)) {
        // ATP 3-21.8 File Formation when squeezing through narrow obstacle/shore corridors!
        st.formation = "FILE";
      } else if (st.posture === "ADVANCE" && ratio >= 1.5 && st.hasVisibleEnemy && st.nearestEnemyDist <= 22.0) {
        // ATP 3-21.8 Line Formation for maximum unobstructed frontal firepower on assault!
        st.formation = "LINE";
      } else {
        st.formation = "WEDGE";
      }
    } else {
      st.formation = "WEDGE";
    }

    // ATP 3-21.8 Movement Technique Selection: Traveling / Traveling Overwatch / Bounding (Alternate vs Successive) / LDA Crossing!
    const aheadX = st.centroidX + fwdX * 3.6;
    const aheadZ = st.centroidZ + fwdZ * 3.6;
    const crossingShallowLda = getWaterInfo(aheadX, aheadZ).inWater && !getWaterInfo(aheadX, aheadZ).isDeep;
    if (crossingShallowLda && st.nearestEnemyDist > 12.0) {
      st.moveTech = "LDA_CROSSING";
      st.ldaCrossingActive = true;
    } else {
      st.ldaCrossingActive = false;
      if (!st.hasVisibleEnemy && st.nearestEnemyDist > 36) {
        st.moveTech = "TRAVELING";
      } else if (!st.hasVisibleEnemy && st.nearestEnemyDist > 24) {
        st.moveTech = "TRAVELING_OVERWATCH";
      } else if (st.posture === "ADVANCE") {
        st.moveTech = "BOUNDING_ALTERNATE";
      } else {
        st.moveTech = "BOUNDING_SUCCESSIVE";
      }
    }

    // 6. Stage 2B: Alternating Bounding Overwatch clock
    if (flags.bounding2B && elapsed >= st.boundSwitchAt) {
      st.boundGroup = st.boundGroup === 0 ? 1 : 0;
      st.boundWaveIndex++;
      st.boundSwitchAt = elapsed + 1.25;
    }

    // 7. Stage 3A & 3F: Squad Engagement Phase State Machine (only active when Director + Auto mode ON!)
    if (!flags.squadDirector3 || !flags.autoTactics) {
      st.stage = "MANEUVER";
      st.fireOpen = true;
      st.anchorX = st.centroidX;
      st.anchorZ = st.centroidZ;
      assignFormationSlots(st, soldiers, fwdX, fwdZ);
      return st;
    }

    const avgRange = soldiers.reduce((acc, s) => acc + s.definition.range, 0) / soldiers.length;
    const anyWoundedOrLowAmmo = soldiers.some(
      (s) => s.hp < s.maxHp * 0.65 || (s.sq && s.sq.ammo < s.sq.maxAmmo * 0.35)
    );
    const anyInCombatClose = st.nearestEnemyDist < avgRange * 0.78;
    const anyUnderFire = soldiers.some((s) => (s.hitStaggerTimer || 0) > 0 || (s.sq && s.sq.evadeTimer > 0) || s.hp < s.maxHp);

    // Stage 3F: Anti-stalemate override after 8 seconds with zero match damage!
    if (matchStale >= 8.0) {
      st.stage = "STAGED_ADVANCE";
      st.fireOpen = true;
      // Advance squad anchor in 6-unit staged legs toward enemy sector while maintaining safe distance!
      const stepDist = Math.min(6.0, Math.max(0, st.nearestEnemyDist - avgRange * 0.75));
      st.anchorX = st.centroidX + fwdX * stepDist;
      st.anchorZ = st.centroidZ + fwdZ * stepDist;
    } else if (!st.hasVisibleEnemy && !st.hasKnownEnemy) {
      st.stage = "RECON";
      st.fireOpen = false;
      st.anchorX = st.centroidX + fwdX * 4.5;
      st.anchorZ = st.centroidZ + fwdZ * 4.5;
    } else if (!st.hasVisibleEnemy && st.hasKnownEnemy) {
      // Stage 2G + 3A: Investigate last-known enemy location cautiously!
      st.stage = "RECON";
      st.fireOpen = true;
      const moveLen = Math.min(5.0, Math.max(0, st.nearestEnemyDist - avgRange * 0.78));
      st.anchorX = st.centroidX + fwdX * moveLen;
      st.anchorZ = st.centroidZ + fwdZ * moveLen;
    } else if (st.stage === "RECON" && st.hasVisibleEnemy) {
      st.stage = st.nearestEnemyDist <= avgRange * 0.92 || anyUnderFire ? "OPEN_FIRE" : "OCCUPY";
      st.stageEnteredAt = elapsed;
    } else if (st.stage === "OCCUPY") {
      // Phase 2 -> Phase 3: Wait for enemy to enter range OR fire immediately if detected/closed in!
      const waited = elapsed - st.stageEnteredAt;
      if (st.nearestEnemyDist <= avgRange * 0.96 || anyUnderFire || waited >= 1.35) {
        st.stage = "OPEN_FIRE";
        st.stageEnteredAt = elapsed;
        st.fireOpen = true;
      } else {
        st.fireOpen = false;
      }
    } else if (st.stage === "OPEN_FIRE") {
      st.fireOpen = true;
      if (elapsed - st.stageEnteredAt >= 2.2) {
        st.stage = "MANEUVER";
        st.stageEnteredAt = elapsed;
      }
    } else if (st.stage === "CONSOLIDATE") {
      st.fireOpen = true;
      if (anyInCombatClose || elapsed - st.stageEnteredAt >= 1.4 || !anyWoundedOrLowAmmo) {
        st.stage = "MANEUVER";
        st.stageEnteredAt = elapsed;
      }
    } else {
      // Phase 4: MANEUVER -> check if safe window for Phase 5: CONSOLIDATE (reload/heal/reform!)
      st.fireOpen = true;
      if (anyWoundedOrLowAmmo && !anyInCombatClose && elapsed - st.lastKillAt < 2.2 && elapsed - st.stageEnteredAt > 2.5) {
        st.stage = "CONSOLIDATE";
        st.stageEnteredAt = elapsed;
      }
    }

    // Compute squad anchor based on Stage 3C Posture & Stage 2F Terrain Barrier!
    if (st.stage !== "STAGED_ADVANCE" && st.stage !== "RECON") {
      const safeMinDist = avgRange * 0.72;
      if (st.posture === "FALLBACK" || st.nearestEnemyDist < avgRange * 0.68) {
        // Seek lake/chokepoint barrier behind us (Stage 2F + 3C) OR safe bounded fallback!
        const barrier = flags.terrainBarrier2F
          ? findTerrainBarrierPoint(st.leadUnit, st.enemyCentroidX, st.enemyCentroidZ, safeMinDist, avgRange * 1.1)
          : null;
        if (barrier) {
          st.barrierPoint = barrier;
          st.anchorX = barrier.x;
          st.anchorZ = barrier.z;
        } else {
          const safeDir = computeSafeRetreatDir(st.centroidX, st.centroidZ, -fwdX, -fwdZ, 0.6);
          st.anchorX = st.centroidX + safeDir.x * 5.2;
          st.anchorZ = st.centroidZ + safeDir.z * 5.2;
        }
      } else if (st.posture === "ADVANCE" && st.nearestEnemyDist > avgRange * 0.88) {
        // Advance only up to optimal stand-off (never inside 60% range!)
        const step = Math.min(4.2, st.nearestEnemyDist - avgRange * 0.78);
        st.anchorX = st.centroidX + fwdX * step;
        st.anchorZ = st.centroidZ + fwdZ * step;
      } else {
        // HOLD: anchor at strong terrain barrier if nearby, else hold current centroid!
        const barrier = flags.terrainBarrier2F && st.nearestEnemyDist < avgRange * 1.15
          ? findTerrainBarrierPoint(st.leadUnit, st.enemyCentroidX, st.enemyCentroidZ, safeMinDist, avgRange * 1.08)
          : null;
        if (barrier && Math.hypot(barrier.x - st.centroidX, barrier.z - st.centroidZ) < 8.5) {
          st.barrierPoint = barrier;
          st.anchorX = barrier.x;
          st.anchorZ = barrier.z;
        } else {
          st.anchorX = st.centroidX;
          st.anchorZ = st.centroidZ;
        }
      }
    }

    assignFormationSlots(st, soldiers, fwdX, fwdZ);
    return st;
  }

  function getDebugState(team) {
    const st = teams[team];
    if (!st) return null;
    return {
      aliveCount: st.aliveCount,
      stage: st.stage,
      stageVi: STAGE_LABELS[st.stage] || st.stage,
      formation: st.formation,
      formationVi: FORMATION_LABELS[st.formation] || st.formation,
      moveTech: st.moveTech,
      moveTechVi: MOVE_TECH_LABELS[st.moveTech] || st.moveTech,
      posture: st.posture,
      postureVi: POSTURE_LABELS[st.posture] || st.posture,
      forceRatio: Number(st.forceRatio.toFixed(2)),
      boundGroup: st.boundGroup,
      knownEnemies: st.knownEnemies.size,
      autoTactics: Boolean(flags.autoTactics && flags.squadDirector3)
    };
  }

  return {
    reset,
    getTeam,
    updateTeam,
    getDebugState
  };
}
