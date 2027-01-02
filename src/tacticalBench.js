import * as THREE from "three";
import { ARENA, UNITS } from "./units.js";
import { createInsectModel } from "./models.js";
import { createCombat } from "./combat.js";
import {
  WATER_LEVEL,
  MAP_ORDER,
  setActiveMap,
  getActiveMapId,
  getTerrainHeight,
  getWaterInfo,
  getInitialWaterSpawnY
} from "./terrain.js";

// Build the exact 3 tactical benchmark matchups requested (40 matches per matchup = 120 total,
// swapping Blue/Red sides evenly across all 3 arenas with slight deterministic spawn offsets!)
export function buildTacticalScenarios(matchesPerMatchup = 40) {
  const matchups = [
    {
      key: "vs_17_ants",
      label: "4 Lính vs 17 Kiến",
      enemies: (side, jitter) => {
        const list = [];
        // 3 dense wave ranks (6 + 6 + 5 = 17 ants)
        for (let i = 0; i < 17; i++) {
          const row = Math.floor(i / 6);
          const col = i % 6;
          const countInRow = row === 2 ? 5 : 6;
          const z = (col - (countInRow - 1) / 2) * 2.35 + jitter * 0.9;
          const x = side * (11.5 + row * 2.3 + ((i * 7) % 3) * 0.35);
          list.push({ id: "ant", x, z });
        }
        return list;
      }
    },
    {
      key: "vs_rhino",
      label: "4 Lính vs Bọ Hung",
      enemies: (side, jitter) => [
        { id: "rhino", x: side * 12.2, z: jitter * 2.2 }
      ]
    },
    {
      key: "vs_2mantis_3ants",
      label: "4 Lính vs 2 Bọ Ngựa + 3 Kiến",
      enemies: (side, jitter) => [
        { id: "mantis", x: side * 12.5, z: -3.2 + jitter * 1.4 },
        { id: "mantis", x: side * 12.5, z: 3.2 + jitter * 1.4 },
        { id: "ant", x: side * 10.6, z: -2.0 + jitter * 1.1 },
        { id: "ant", x: side * 10.6, z: 0.0 + jitter * 1.1 },
        { id: "ant", x: side * 10.6, z: 2.0 + jitter * 1.1 }
      ]
    }
  ];

  const scenarios = [];
  for (const m of matchups) {
    for (let i = 0; i < matchesPerMatchup; i++) {
      const soldiersOnBlue = i % 2 === 0;
      const soldierTeam = soldiersOnBlue ? "blue" : "red";
      const enemyTeam = soldiersOnBlue ? "red" : "blue";
      const sSign = soldiersOnBlue ? -1 : 1;
      const eSign = -sSign;
      const mapId = MAP_ORDER[i % MAP_ORDER.length];
      // Deterministic gentle lateral variation (-2.2 .. +2.2) across trials
      const jitter = (((i * 17) % 9) - 4) * 0.55;

      const units = [
        { id: "soldier_scout", team: soldierTeam, x: sSign * 14.0, z: -1.8 + jitter },
        { id: "soldier_rifle", team: soldierTeam, x: sSign * 16.4, z: 2.0 + jitter },
        { id: "soldier_support", team: soldierTeam, x: sSign * 18.6, z: -3.2 + jitter },
        { id: "soldier_medic", team: soldierTeam, x: sSign * 19.2, z: 0.4 + jitter },
        ...m.enemies(eSign, jitter).map((e) => ({ id: e.id, team: enemyTeam, x: e.x, z: e.z }))
      ];

      scenarios.push({
        matchupKey: m.key,
        matchupLabel: m.label,
        trial: i + 1,
        soldierTeam,
        mapId,
        units
      });
    }
  }
  return scenarios;
}

// Run a suite of tactical scenarios headlessly & collect rich per-matchup analytics
export function runTacticalBenchmark({
  scenarios,
  findSafeSpawnCoords,
  audio,
  tacticalFlags = null
}) {
  const savedMap = getActiveMapId();
  const prevMuted = audio ? audio.isMuted() : true;
  if (audio) audio.setMuted(true);

  const byMatchup = new Map();
  const ensureBucket = (key, label) => {
    if (!byMatchup.has(key)) {
      byMatchup.set(key, {
        key,
        label,
        total: 0,
        wins: 0,
        blueTotal: 0,
        blueWins: 0,
        redTotal: 0,
        redWins: 0,
        draws: 0,
        stalls: 0,
        durationSum: 0,
        survivorsSum: 0,
        meleeCloseTimeSum: 0,
        meleeCloseCount: 0,
        standoffBreachMatches: 0,
        standoffBreachSteps: 0,
        grenades: 0,
        grenadeFF: 0,
        suppressions: 0,
        heals: 0,
        reloads: 0,
        evades: 0,
        covers: 0,
        losRepositions: 0,
        ffHolds: 0,
        fractures: 0,
        limbsSevered: 0,
        tcccTreatments: 0,
        grassAmbushes: 0,
        waterPopups: 0
      });
    }
    return byMatchup.get(key);
  };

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
      const placeY = getInitialWaterSpawnY(u.id, pos.x, pos.z);
      model.group.position.set(pos.x, placeY, pos.z);
      model.group.rotation.y = u.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
      tempScene.add(model.group);
      formation.push({ id: u.id, team: u.team, x: pos.x, z: pos.z, model, group: model.group });
    }

    const sim = createCombat({
      scene: tempScene,
      projectilesGroup: pGroup,
      effectsGroup: eGroup,
      setupFormation: formation,
      tacticalFlags,
      livePace: false
    });
    sim.setShowCallouts(false);
    sim.startBattle();

    const simUnits = sim.getUnits();
    const prevPos = new Map();
    let firstMeleeCloseTime = null;
    let breachSteps = 0;

    let steps = 0;
    const dt = 0.05;
    while (!sim.getResult() && steps < 2100) {
      for (const u of simUnits) {
        if (u.alive && u.definition.isHuman) {
          prevPos.set(u, { x: u.group.position.x, z: u.group.position.z });
        }
      }
      sim.stepCombat(dt, null);
      steps++;

      // Measure first melee close-in time & voluntary standoff breaches (< 60% weapon range!)
      const nowT = sim.elapsed;
      for (const u of simUnits) {
        if (!u.alive || !u.definition.isHuman) continue;
        let nearestMelee = null;
        let nearestD = Infinity;
        for (const foe of simUnits) {
          if (!foe.alive || foe.team === u.team || foe.definition.isRanged) continue;
          const d = Math.hypot(foe.group.position.x - u.group.position.x, foe.group.position.z - u.group.position.z);
          const ed = d - u.definition.radius - foe.definition.radius;
          if (ed < nearestD) {
            nearestD = ed;
            nearestMelee = foe;
          }
        }
        if (nearestMelee) {
          if (firstMeleeCloseTime === null && nearestD <= 1.8) {
            firstMeleeCloseTime = nowT;
          }
          // Check voluntary advance inside 60% range when not knocked/staggered/evading
          const minStandOff = u.definition.range * 0.6;
          const prev = prevPos.get(u);
          const incapacitated = u.flipAir || u.flipTimer > 0 || u.rightingTimer > 0 || u.constrictedBy || u.grappledBy || u.hitStaggerTimer > 0;
          const kbSpeed = Math.hypot(u.group.userData?.kbx || 0, u.group.userData?.kbz || 0);
          if (prev && !incapacitated && kbSpeed < 0.8 && nearestD < minStandOff - 0.35) {
            const prevD = Math.hypot(nearestMelee.group.position.x - prev.x, nearestMelee.group.position.z - prev.z) - u.definition.radius - nearestMelee.definition.radius;
            const movedDist = Math.hypot(u.group.position.x - prev.x, u.group.position.z - prev.z);
            // Soldier voluntarily stepped significantly closer to melee bug while already inside minimum standoff!
            if (movedDist > 0.08 && nearestD < prevD - 0.06 && u.sq?.state !== "support_heal") {
              breachSteps++;
            }
          }
        }
      }
    }

    const st = sim.getStats();
    const b = ensureBucket(sc.matchupKey, sc.matchupLabel);
    b.total++;
    const won = st.result === sc.soldierTeam;
    if (won) b.wins++;
    if (st.result === "draw") b.draws++;
    if (sc.soldierTeam === "blue") {
      b.blueTotal++;
      if (won) b.blueWins++;
    } else {
      b.redTotal++;
      if (won) b.redWins++;
    }
    const stalled = !st.result || (st.endReason && (st.endReason.includes("bế tắc") || st.endReason.includes("Hết giờ")));
    if (stalled) b.stalls++;
    b.durationSum += st.elapsed;
    b.survivorsSum += sc.soldierTeam === "blue" ? st.blueAlive : st.redAlive;
    b.meleeCloseTimeSum += firstMeleeCloseTime !== null ? firstMeleeCloseTime : st.elapsed;
    if (firstMeleeCloseTime !== null) b.meleeCloseCount++;
    if (breachSteps > 0) b.standoffBreachMatches++;
    b.standoffBreachSteps += breachSteps;

    const sq = st.squadTelemetry || {};
    b.grenades += sq.grenades || 0;
    b.grenadeFF += sq.grenadeFF || 0;
    b.suppressions += sq.suppressions || 0;
    b.heals += sq.heals || 0;
    b.reloads += sq.reloads || 0;
    b.evades += sq.evades || 0;
    b.covers += sq.covers || 0;
    b.losRepositions += sq.losRepositions || 0;
    b.ffHolds += sq.ffHolds || 0;
    b.fractures += sq.fractures || 0;
    b.limbsSevered += sq.limbsSevered || 0;
    b.tcccTreatments += sq.tcccTreatments || 0;
    b.grassAmbushes += sq.grassAmbushes || 0;
    b.waterPopups += sq.waterPopups || 0;

    sim.clearAll();
  }

  setActiveMap(savedMap);
  if (audio) audio.setMuted(prevMuted);

  const summary = [];
  for (const b of byMatchup.values()) {
    summary.push({
      key: b.key,
      label: b.label,
      total: b.total,
      winRate: Number(((b.wins / Math.max(1, b.total)) * 100).toFixed(1)),
      blueWinRate: Number(((b.blueWins / Math.max(1, b.blueTotal)) * 100).toFixed(1)),
      redWinRate: Number(((b.redWins / Math.max(1, b.redTotal)) * 100).toFixed(1)),
      wins: b.wins,
      draws: b.draws,
      stalls: b.stalls,
      avgDuration: Number((b.durationSum / Math.max(1, b.total)).toFixed(1)),
      avgSurvivors: Number((b.survivorsSum / Math.max(1, b.total)).toFixed(2)),
      avgMeleeCloseTime: Number((b.meleeCloseTimeSum / Math.max(1, b.total)).toFixed(2)),
      meleeReachedPct: Number(((b.meleeCloseCount / Math.max(1, b.total)) * 100).toFixed(1)),
      standoffBreachMatches: b.standoffBreachMatches,
      avgBreachSteps: Number((b.standoffBreachSteps / Math.max(1, b.total)).toFixed(1)),
      telemetry: {
        grenades: b.grenades,
        grenadeFF: b.grenadeFF,
        suppressions: b.suppressions,
        heals: b.heals,
        reloads: b.reloads,
        evades: b.evades,
        covers: b.covers,
        losRepositions: b.losRepositions,
        ffHolds: b.ffHolds,
        fractures: b.fractures,
        limbsSevered: b.limbsSevered,
        tcccTreatments: b.tcccTreatments,
        grassAmbushes: b.grassAmbushes,
        waterPopups: b.waterPopups
      }
    });
  }
  return summary;
}
