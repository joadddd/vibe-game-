import * as THREE from "three";
import { ARENA, UNITS } from "./units.js";
import { createProjectilesAndEffectsController } from "./effects.js";
import {
  WATER_LEVEL,
  getTerrainHeight,
  getWaterInfo,
  getSurfaceEffect,
  getWaterCapability,
  isInTallGrass,
  findVaultTargetAhead,
  computeObstacleAvoidSteer,
  resolveObstacleCollision,
  hasCoverProtection
} from "./terrain.js";
import {
  computeLocalCorners,
  computeFloorOffset,
  isFlyingUnit,
  isAirborneTarget,
  canHitAirborne,
  canMeleeHitTarget,
  separateUnits,
  computeFlankSteer
} from "./combat/helpers.js";
import { updateWingsAndHover, updateLegsAndBodyPose } from "./combat/animations.js";
import { createSquadController } from "./combat/squadAI.js";
import { updateSoldierPose } from "./combat/soldierAnimations.js";

const GRAVITY = 24;
const MATCH_LIMIT = 95;
const STALEMATE_LIMIT = 18;
const DEATH_TIME = 0.6;
const FLASH_TIME = 0.12;
const LIVE_BATTLE_PACE = 0.52; // Cinematic readable live combat speed at 1x (~48% slower than frantic old pace!)
const _tmpVec = new THREE.Vector3();

const NOOP_AUDIO = Object.freeze({
  playHit() {},
  playBite() {},
  playWingFlap() {},
  playKO() {},
  playSlash() {},
  playRhinoLaunch() {},
  playBombardierPop() {},
  playAcidSizzle() {},
  playWebZip() {},
  playSpringJump() {},
  playKick() {},
  playBuzzSting() {},
  playPinchClamp() {},
  playWindGust() {},
  playArmorClang() {},
  playWaterSplash() {},
  playWaterWade() {},
  playDrowningGurgle() {},
  playSteamSizzle() {},
  playRifleBurst() {},
  playHeavySupportShot() {},
  playSuppressedShot() {},
  playSmgBurst() {},
  playFoamLauncher() {},
  playTcccBandage() {},
  playGrassRustle() {},
  playTraumaInjury() {},
  playBipodDeploy() {},
  playMedicPrep() {},
  playSoldierStagger() {},
  playGrenadeThrow() {},
  playGrenadeBlast() {},
  playSquadWhistle() {},
  playMedicHeal() {},
  playMagOut() {},
  playMagIn() {},
  playBoltRack() {},
  playVictory() {}
});

export function createCombat({
  scene,
  projectilesGroup,
  effectsGroup,
  setupFormation = [],
  onEnd = () => {},
  audio = null,
  onShake = () => {},
  onWaterRipple = () => {},
  tacticalFlags = null,
  livePace = true
}) {
  if (!scene || !projectilesGroup || !effectsGroup) {
    throw new Error("Combat requires scene, projectilesGroup and effectsGroup.");
  }
  const sfx = audio || NOOP_AUDIO;
  const units = [];
  const projectileItems = [];
  const effectsItems = [];
  const effects = createProjectilesAndEffectsController(projectilesGroup, effectsGroup);
  let elapsed = 0;
  let timeScale = 1;
  let result = null;
  let endReason = "";
  let running = false;
  let showAllHp = false;
  let debugAI = false;
  let hitstopTimer = 0;
  let lastMatchDamageTime = 0;
  const stats = {
    kills: { blue: 0, red: 0 },
    damage: { blue: 0, red: 0 },
    recentImpacts: []
  };

  function instantiate(entry) {
    const definition = UNITS[entry.id];
    if (!definition) return null;
    const model = entry.model;
    if (!model || !model.group || !Array.isArray(model.hitFlashMeshes)) return null;
    const bounds = computeLocalCorners(entry.id, model);
    const legList = Array.isArray(model.legs) ? model.legs : [];
    let spanSum = 0;
    let swingSum = 0;
    for (const leg of legList) {
      spanSum += leg.userData?.reach ?? 0.5;
      swingSum += leg.userData?.swingAmp ?? 0.38;
    }
    const strideSpan = legList.length > 0 ? spanSum / legList.length : 0.5;
    const avgSwingAmp = legList.length > 0 ? swingSum / legList.length : 0.38;
    const stridePerRad = Math.max(0.14, strideSpan * avgSwingAmp * 1.15);
    const bodyHalfHeight = Math.max(0.25, (bounds.maxY - bounds.minY) * 0.45);
    const phase = Math.random() * Math.PI * 2;
    return {
      id: entry.id, team: entry.team, definition, model, group: model.group,
      localCorners: bounds.corners,
      stridePerRad, bodyHalfHeight, walkPhase: phase, grappleDuration: 1.25,
      attackAnimTimer: 0, attackAnimDuration: 0.38, combatCycle: phase,
      prevYaw: model.group.rotation.y, inCombatRange: false, beeDiving: false,
      hp: definition.hp, maxHp: definition.hp, cooldown: 0, vy: 0,
      alive: true, dying: false, deathElapsed: 0, flashElapsed: 0, hitFlashCooldown: 0, hitRecoil: 0, hitTilt: 0,
      hitStaggerTimer: 0, hitTier: 0, hitStyle: "heavy_stumble", hitDirLocalX: 0, hitDirLocalZ: 1,
      targetGlowTimer: 0, alertTimer: 0, lastTarget: null, isSelected: false, isHovered: false,
      noProgressTimer: 0, lastTargetDist: Infinity, ignoreTarget: null, ignoreTargetTimer: 0, unstickCount: 0,
      gustAnimTimer: 0, lowFlutterTimer: 0, gustFatigueCount: 0, markedTimer: 0, slowTimer: 0, speedMultiplier: 1,
      poisonTimer: 0, poisonDps: 0, poisonColor: 0x22c55e, poisonTick: 0,
      stunTimer: 0, blindTimer: 0, hasteTimer: 0, hasteMultiplier: 1, hasteDmgBonus: 1,
      pounceCooldown: 0, pounceBonus: false, evadeCooldown: 0, rearAimTimer: 0,
      webCooldown: 0, rootTimer: 0,
      coilCooldown: 0, coilTimer: 0, coilTarget: null, coilTick: 0, constrictedBy: null,
      flipAir: false, flipRecoverAir: false, flipSide: 1, flipTimer: 0, flipDuration: 2.2, pendingFlipDuration: 2.2, flipDustTick: 0, rightingTimer: 0,
      armorShredTimer: 0,
      chargeCooldown: 0, chargeTimer: 0, chargeDirX: 0, chargeDirZ: 1, chargeHitSet: null,
      grappleCooldown: 0, grappleTimer: 0, grappleTarget: null, grappleTick: 0, grappledBy: null, grappleHeavy: false,
      jumpCooldown: 0, jumpWindup: 0, jumpAirActive: false, vaultAirActive: false, vaultGoal: null, jumpTarget: null, jumpVx: 0, jumpVz: 0,
      avoidSide: 1, avoidLockTimer: 0, avoidObstacleId: null,
      waterSplashTick: 0, wakeTick: 0, bubbleTrailTick: 0, siltTick: 0,
      wetTimer: 0, wetDripTick: 0, wetTrackTick: 0, wasInWater: false,
      isDrowning: false, drownBannerShown: false, drownBubbleTick: 0, drownedDeath: false,
      isSwimming: false, waterDirX: 0, waterDirZ: 1, waterMoveSpeed: 0,
      inElephantGrass: false, isConcealedGrass: false, grassAmbushReady: false, revealTimer: 0, ambushBonusTimer: 0,
      waterSubmergeOffset: 1.06,
      kickAnimTimer: 0, kickSide: 1,
      pitchAnim: 0, airSpin: 0, deimaticUsed: false, autotomyUsed: false,
      sacrificing: false, sacrificeTimer: 0, pendingFlipStun: false, wasAirborne: false,
      flashMaterials: [], lungeElapsed: 0, lungeDirection: new THREE.Vector3(),
      baseScale: model.group.scale.clone(), baseRotation: model.group.rotation.clone(),
      spawnPosition: model.group.position.clone(), phase
    };
  }

  function addUnit(entry) {
    const unit = instantiate(entry);
    if (!unit) return false;
    if (unit.group.parent !== scene) scene.add(unit.group);
    units.push(unit);
    return true;
  }
  for (const entry of setupFormation) addUnit(entry);

  function disposeGroup(group) {
    if (group.parent) group.parent.remove(group);
    group.traverse((node) => {
      if (!node.isMesh) return;
      if (node.geometry && node.userData.combatOwnedGeometry) node.geometry.dispose();
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of list) {
        if (mat && (mat.userData.combatOwnedMaterial || mat.userData.unitOwnedHighlight)) mat.dispose();
      }
    });
  }

  function clearDynamic() {
    for (const item of projectileItems) disposeGroup(item.mesh);
    for (const item of effectsItems) disposeGroup(item.mesh);
    projectileItems.length = 0;
    effectsItems.length = 0;
    for (const child of [...projectilesGroup.children]) disposeGroup(child);
    for (const child of [...effectsGroup.children]) disposeGroup(child);
    coverHighlightPool.length = 0;
    clearDebugOverlays();
  }

  function restoreFlash(unit) {
    for (const item of unit.flashMaterials) {
      item.mesh.material = item.original;
      if (Array.isArray(item.clone)) {
        for (const c of item.clone) c.dispose();
      } else {
        item.clone.dispose();
      }
    }
    unit.flashMaterials.length = 0;
    unit.flashElapsed = 0;
  }

  // Unified material effect controller: smoothly combines warm hit-flash & glossy wet-chitin sheen
  // without ever clashing or leaking cloned materials!
  function ensureSurfaceClones(unit) {
    if (unit.flashMaterials.length > 0) return;
    for (const mesh of unit.model.hitFlashMeshes) {
      const originals = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const clones = originals.map((original) => {
        const clone = original.clone();
        clone.userData.combatOwnedMaterial = true;
        clone.userData.origRoughness = original.roughness ?? 0.78;
        clone.userData.origMetalness = original.metalness ?? 0.05;
        clone.userData.origEmissive = original.emissive ? original.emissive.clone() : new THREE.Color(0x000000);
        clone.userData.origEmissiveInt = original.emissiveIntensity ?? 0;
        return clone;
      });
      unit.flashMaterials.push({ mesh, original: mesh.material, clone: clones.length === 1 ? clones[0] : clones });
      mesh.material = clones.length === 1 ? clones[0] : clones;
    }
  }

  function syncSurfaceFx(unit) {
    const flashT = unit.flashElapsed > 0 ? Math.min(1, unit.flashElapsed / FLASH_TIME) : 0;
    const wetT = unit.wetTimer > 0 ? Math.min(1, unit.wetTimer / 1.5) : 0;
    if (flashT <= 0 && wetT <= 0) {
      if (unit.flashMaterials.length > 0) restoreFlash(unit);
      return;
    }
    ensureSurfaceClones(unit);
    for (const item of unit.flashMaterials) {
      const list = Array.isArray(item.clone) ? item.clone : [item.clone];
      for (const c of list) {
        if ("roughness" in c) {
          const origR = c.userData.origRoughness ?? 0.78;
          c.roughness = THREE.MathUtils.lerp(origR, 0.1, wetT);
        }
        if ("metalness" in c) {
          const origM = c.userData.origMetalness ?? 0.05;
          c.metalness = THREE.MathUtils.lerp(origM, Math.max(origM, 0.3), wetT);
        }
        if (c.emissive) {
          if (flashT > 0) {
            c.emissive.setHex(0xff5a36);
            c.emissiveIntensity = 0.34 * flashT;
          } else if (wetT > 0) {
            c.emissive.setHex(0x0c5c7a);
            c.emissiveIntensity = 0.085 * wetT;
          } else {
            c.emissive.copy(c.userData.origEmissive);
            c.emissiveIntensity = c.userData.origEmissiveInt;
          }
        }
      }
    }
  }

  function computeEffectiveFloor(unit, groundY, waterInfo, timeNow, simDt = 0.016) {
    const baseFloor = groundY + computeFloorOffset(unit);
    if (isAirborneTarget(unit) || !waterInfo.inWater) return baseFloor;
    const cap = getWaterCapability(unit.id);
    if (cap === "shallow_only" && waterInfo.isDeep) {
      // Small insects bob half-submerged at the surface while fighting & struggling in deep water!
      return Math.max(baseFloor, waterInfo.waterY - 0.12 + Math.sin(timeNow * 9.5 + unit.phase) * 0.045);
    }
    if (cap === "swim" && waterInfo.depth > 0.16) {
      // Centipede glides sleekly along the deep lake surface like a water snake!
      return Math.max(baseFloor, waterInfo.waterY - 0.065 + Math.sin(timeNow * 5.2 + unit.phase) * 0.025);
    }
    if (cap === "wade_deep" && waterInfo.isDeep) {
      // Deep 3-tier submersion: Rhino/Stag sink deeply in the deep lake trench, horns/pincers plowing waves!
      const maxSub = unit.id === "rhino"
        ? (waterInfo.isAbyss ? 0.98 : 0.76)
        : unit.id === "stag_beetle"
          ? (waterInfo.isAbyss ? 0.8 : 0.62)
          : (waterInfo.isAbyss ? 0.66 : 0.5);
      return Math.max(baseFloor, waterInfo.waterY - maxSub) + Math.sin(timeNow * 3.8 + unit.phase) * 0.025;
    }
    if (cap === "raft" && waterInfo.isDeep) {
      // Raft-spider skims on surface tension; Grasshopper floats high paddling hind oars!
      const sub = unit.id === "spider" ? 0.11 : 0.2;
      return Math.max(baseFloor, waterInfo.waterY - sub) + Math.sin(timeNow * 5.8 + unit.phase) * 0.028;
    }
    if (cap === "wade_slow" && waterInfo.isDeep) {
      // Authentic Special Forces Riverine Deep-Water Submersion (soldier total height ~1.62m, chest=1.04m, chin=1.26m, eyes=1.38m):
      //   - Submerged Crocodile Stalk: 1.24m + 0.16m pelvis crouch = ~1.40m submerged (ONLY helmet, goggles & eyes above water!)
      //   - Water Pop-Up Ambush Surge: rises swiftly to ~0.92m (mid-chest clear above explosive splash!)
      //   - Deep Wading / Chest-Deep Firing: ~1.06m submerged (water genuinely up to upper chest/armpits!)
      const wantSub = unit.sq?.waterSubmerged
        ? 1.24
        : (unit.sq?.waterPopupTimer || 0) > 0
          ? 0.92
          : 1.06;
      if (typeof unit.waterSubmergeOffset !== "number") unit.waterSubmergeOffset = wantSub;
      unit.waterSubmergeOffset += (wantSub - unit.waterSubmergeOffset) * Math.min(1, 7.5 * Math.max(0.004, simDt));
      const bob = unit.sq?.waterSubmerged
        ? Math.sin(timeNow * 2.2 + unit.phase) * 0.012
        : Math.sin(timeNow * 4.5 + unit.phase) * 0.022;
      return Math.max(baseFloor, waterInfo.waterY - unit.waterSubmergeOffset) + bob;
    }
    return baseFloor;
  }

  function flash(unit) {
    // Tactile micro-recoil + subtle warm hit tint with debounce (eliminates harsh white strobe!)
    unit.hitRecoil = Math.min(1, unit.hitRecoil + 0.8);
    if (unit.hitFlashCooldown > 0) return;
    unit.hitFlashCooldown = 0.24;
    unit.flashElapsed = FLASH_TIME;
    syncSurfaceFx(unit);
  }

  function nearestEnemy(attacker) {
    let best = null, bestDistance = Infinity;
    let fallback = null, fallbackDistance = Infinity;
    const antiAir = canHitAirborne(attacker);
    const ignore = attacker.ignoreTargetTimer > 0 ? attacker.ignoreTarget : null;
    const staleReveal = elapsed - lastMatchDamageTime >= 5.5;
    const attWater = getWaterInfo(attacker.group.position.x, attacker.group.position.z);
    for (const target of units) {
      if (!target.alive || target.team === attacker.team) continue;
      const d = Math.hypot(target.group.position.x - attacker.group.position.x, target.group.position.z - attacker.group.position.z);
      const isIgnored = target === ignore;
      // Respect elephant-grass & submerged deep-water concealment against insects (unless close, in same lake, revealed, or anti-stall!)
      const concealedGrass = !staleReveal && Boolean(target.isConcealedGrass) && (target.revealTimer || 0) <= 0 && d > 5.0;
      const concealedWater = !staleReveal && Boolean(target.sq?.waterSubmerged) && (target.revealTimer || 0) <= 0 && !attWater.inWater && d > 5.8;
      if ((!isAirborneTarget(target) || antiAir) && !isIgnored && !concealedGrass && !concealedWater) {
        if (d < bestDistance) { bestDistance = d; best = target; }
      } else if (d < fallbackDistance) {
        fallbackDistance = d;
        fallback = target;
      }
    }
    return best || fallback;
  }

  function releaseCoil(unit) {
    if (!unit) return;
    if (unit.coilTarget && unit.coilTarget.constrictedBy === unit) {
      unit.coilTarget.constrictedBy = null;
    }
    const prevTarget = unit.coilTarget;
    unit.coilTarget = null;
    unit.coilTimer = 0;
    unit.coilTick = 0;
    if (prevTarget && prevTarget.alive && unit.alive) {
      const dx = unit.group.position.x - prevTarget.group.position.x;
      const dz = unit.group.position.z - prevTarget.group.position.z;
      const dist = Math.hypot(dx, dz);
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      const pushDist = prevTarget.definition.radius + unit.definition.radius + 0.25;
      unit.group.position.x = prevTarget.group.position.x + nx * pushDist;
      unit.group.position.z = prevTarget.group.position.z + nz * pushDist;
    }
  }

  function releaseGrapple(unit) {
    if (!unit) return;
    if (unit.grappleTarget && unit.grappleTarget.grappledBy === unit) {
      unit.grappleTarget.grappledBy = null;
    }
    unit.grappleTarget = null;
    unit.grappleTimer = 0;
    unit.grappleTick = 0;
    unit.grappleHeavy = false;
  }

  function triggerFlipLaunch(target, vyBoost, flipDuration = 2.2, options = {}) {
    if (!target || !target.alive || target.dying) return;
    releaseCoil(target);
    if (target.constrictedBy) releaseCoil(target.constrictedBy);
    releaseGrapple(target);
    if (target.grappledBy) releaseGrapple(target.grappledBy);
    target.chargeTimer = 0;
    target.chargeHitSet = null;
    target.jumpAirActive = false;
    target.vaultAirActive = false;
    target.vaultGoal = null;
    target.jumpWindup = 0;
    if (target.sq) {
      target.sq.burstRemaining = 0;
      target.sq.markPrepTimer = 0;
      target.sq.tcccTimer = 0;
      target.sq.tcccPatient = null;
      target.sq.waterSubmerged = false;
    }
    if (options.fromRhino && (target.flipAir || target.flipTimer > 0)) {
      target.flipRecoverAir = true;
      target.flipAir = false;
      target.flipTimer = 0;
      target.rightingTimer = 0;
      target.wasAirborne = true;
      target.vy = Math.max(target.vy, Math.min(10.5, vyBoost * 0.85));
      effects.rhinoRecoverySpinVfx(target.group.position);
      effects.floatingText(target.group.position, "LỘN LẠI!", "#7dd3fc", 0.9);
      return;
    }
    target.flipRecoverAir = false;
    target.vy = Math.max(target.vy, vyBoost);
    target.wasAirborne = true;
    target.flipAir = true;
    target.flipSide = Math.random() < 0.5 ? 1 : -1;
    target.flipDuration = target.model.hoverHeight ? 1.25 : flipDuration;
    target.pendingFlipDuration = target.flipDuration;
    target.flipTimer = 0;
    target.flipDustTick = 0;
    target.rightingTimer = 0;
    if (target.definition.isHuman) squadCtrl.notifyAllyFallen(target, elapsed);
  }

  function beginDeath(unit) {
    if (unit.dying) return;
    releaseCoil(unit);
    if (unit.constrictedBy) releaseCoil(unit.constrictedBy);
    releaseGrapple(unit);
    if (unit.grappledBy) releaseGrapple(unit.grappledBy);
    unit.chargeTimer = 0;
    unit.chargeHitSet = null;
    unit.alive = false;
    unit.dying = true;
    unit.deathElapsed = 0;
    unit.drownedDeath = Boolean(unit.isDrowning);
    if (unit.definition.isHuman) squadCtrl.notifyAllyFallen(unit, elapsed, true);
    const killerTeam = unit.team === "blue" ? "red" : "blue";
    stats.kills[killerTeam] += 1;
    if (unit.drownedDeath) {
      const w = getWaterInfo(unit.group.position.x, unit.group.position.z);
      effects.drowningSinkVfx(unit.group.position, w.waterY, unit.definition.radius);
      onWaterRipple(unit.group.position.x, unit.group.position.z, 1.35);
      sfx.playDrowningGurgle();
    } else {
      effects.koBurstVfx(unit.group.position, unit.team === "blue" ? 0x3b82f6 : 0xef4444, unit.definition.radius);
      sfx.playKO();
    }
    unit.group.userData.combatDying = true;
    if (unit.model.hpBarGroup) unit.model.hpBarGroup.visible = false;
    if (unit.model.contactShadow) unit.model.contactShadow.visible = false;
    if (unit.model.teamRing) unit.model.teamRing.visible = false;
    if (unit.model.highlightRing) unit.model.highlightRing.visible = false;
    if (unit.model.coverArc) unit.model.coverArc.visible = false;
    if (unit.model.alertChevron) unit.model.alertChevron.visible = false;
    if (unit.model.handMagMesh) unit.model.handMagMesh.visible = false;
    if (unit.model.medBeaconMesh) unit.model.medBeaconMesh.visible = false;
    if (unit.model.handGrenadeMesh) unit.model.handGrenadeMesh.visible = false;
    if (unit.model.aimLaserMesh) unit.model.aimLaserMesh.visible = false;
  }

  function applyPoison(target, dps, duration, color) {
    if (!target || !target.alive) return;
    target.poisonDps = Math.max(target.poisonDps, dps);
    target.poisonTimer = Math.max(target.poisonTimer, duration);
    target.poisonColor = color;
  }

  function applySlow(target, mult, duration) {
    if (!target || !target.alive) return;
    target.slowTimer = Math.max(target.slowTimer, duration);
    target.speedMultiplier = Math.min(target.speedMultiplier, mult);
    if (target.model.slowIndicator) target.model.slowIndicator.visible = target.slowTimer > 0;
  }

  function damage(attacker, target, amount = attacker.definition.damage, origin = attacker.group.position, options = {}) {
    if (!target || !target.alive) return;
    const isDot = Boolean(options.isDot);
    const dx = target.group.position.x - origin.x;
    const dz = target.group.position.z - origin.z;
    const dist = Math.hypot(dx, dz);
    const nx = dist > 1e-5 ? dx / dist : 0;
    const nz = dist > 1e-5 ? dz / dist : 1;

    // Cockroach defense: Cerci wind-sensing evade reflex
    if (!isDot && target.id === "cockroach" && target.evadeCooldown <= 0 && Math.random() < 0.32) {
      amount *= 0.35;
      target.evadeCooldown = 1.6;
      const side = Math.random() < 0.5 ? 1 : -1;
      const evX = nx * 4.5 - nz * 5.2 * side;
      const evZ = nz * 4.5 + nx * 5.2 * side;
      target.group.userData.kbx = (target.group.userData.kbx || 0) + evX;
      target.group.userData.kbz = (target.group.userData.kbz || 0) + evZ;
      target.group.rotation.z = side * 0.34;
      const evL = Math.hypot(evX, evZ) || 1;
      effects.cockroachEvadeVfx(target.group.position, evX / evL, evZ / evL);
    }

    // Rhino defense: Extra frontal armored shield against head-on attacks
    if (!isDot && target.id === "rhino") {
      const fwdX = Math.sin(target.group.rotation.y);
      const fwdZ = Math.cos(target.group.rotation.y);
      const toOriginDot = fwdX * (-nx) + fwdZ * (-nz);
      if (toOriginDot > 0.35) amount *= 0.75;
    }

    // Butterfly defense: Monarch sequestered toxin on melee hit + wing-flap evade
    if (!isDot && target.id === "butterfly") {
      if (attacker && attacker.alive && attacker !== target && !attacker.definition.isRanged) {
        applyPoison(attacker, 8, 3.0, 0xc084fc);
        effects.puff(target.group.position, 0xfef08a, 5, 0.24, 0.4);
      }
      if (target.evadeCooldown <= 0) {
        target.evadeCooldown = 2.0;
        target.group.userData.kbx = (target.group.userData.kbx || 0) + nx * 7.5;
        target.group.userData.kbz = (target.group.userData.kbz || 0) + nz * 7.5;
      }
    }

    // High-ground damage bonus & Ambush First-Strike Bonus (+25%!)
    if (!isDot && attacker) {
      const aSurf = getSurfaceEffect(attacker.group.position.x, attacker.group.position.z);
      if (aSurf.damageMult && aSurf.damageMult !== 1) amount *= aSurf.damageMult;
      if ((attacker.ambushBonusTimer || 0) > 0) amount *= 1.25;
      // Late-battle adrenaline keeps heavy tank duels decisive instead of dragging past 55s!
      if (elapsed > 36) {
        amount *= 1 + Math.min(0.65, (elapsed - 36) * 0.028);
      }
    }

    // Scout tactical target mark bonus (+22% damage taken!)
    if (!isDot && target.markedTimer > 0) {
      amount *= 1.22;
    }

    // Tiny Toy Soldier directional obstacle cover protection (-35% DMG) OR IMT low-profile prone/crawl protection (-30% DMG!)
    const isCrawling = target.definition.isHuman && (target.sq?.state === "high_crawl" || target.sq?.state === "low_crawl");
    if (!isDot && target.definition.isHuman && (target.sq?.inCover || hasCoverProtection(target, origin.x, origin.z))) {
      amount *= 0.65;
      if (amount >= 14) effects.floatingText(target.group.position, "CHẮN ĐÒN!", "#6ee7b7", 0.8);
    } else if (!isDot && isCrawling) {
      amount *= 0.7;
    }

    const baseArmor = target.armorShredTimer > 0 ? Math.max(0, target.definition.armor - 0.25) : target.definition.armor;
    const armor = isDot ? 0 : Math.max(0, baseArmor - (attacker ? attacker.definition.armorPierce : 0));
    const finalDmg = Math.max(0, amount * (1 - armor));
    target.hp -= finalDmg;
    lastMatchDamageTime = elapsed;
    if (attacker) {
      attacker.noProgressTimer = 0;
      stats.damage[attacker.team] += finalDmg;
      if (!isDot) {
        stats.recentImpacts.push({
          x: target.group.position.x,
          z: target.group.position.z,
          time: elapsed,
          team: attacker.team
        });
        if (stats.recentImpacts.length > 24) stats.recentImpacts.shift();
      }
    }
    if (target.model.hpBarGroup && target.alive) {
      target.model.hpBarGroup.visible = showAllHp || target.id === "rhino" || target.hp < target.maxHp;
    }
    if (target.model.hpBarFill) target.model.hpBarFill.scale.x = Math.max(0, target.hp / target.maxHp);

    if (!isDot) {
      flash(target);
      target.targetGlowTimer = Math.max(target.targetGlowTimer || 0, 0.42);
      target.hitTilt = (Math.random() < 0.5 ? 1 : -1) * (amount >= 28 ? 0.6 : 0.32);

      // Graduated 3-Tier Human Hit Reactions (Tier 1 Light Flinch, Tier 2 Heavy Stagger w/ insect personality, Tier 3 Special Knockdown!)
      if (target.definition.isHuman && target.hp > 0) {
        const yaw = target.group.rotation.y;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        // Convert incoming knock direction (nx, nz) into soldier's local frame (+Z forward, +X left)
        const locX = nx * c - nz * s;
        const locZ = nx * s + nz * c;
        target.hitDirLocalX = THREE.MathUtils.clamp(locX, -1, 1);
        target.hitDirLocalZ = THREE.MathUtils.clamp(locZ, -1, 1);
        const isSpecialLaunch = attacker && (attacker.id === "rhino" || (attacker.definition.launchSpeed || 0) >= 8);
        if (!isSpecialLaunch) {
          const isHeavyBlow =
            finalDmg >= 15 ||
            (attacker && (attacker.id === "mantis" || attacker.id === "grasshopper" || attacker.id === "spider" || attacker.id === "bombardier" || attacker.id === "bee"));
          if (isHeavyBlow) {
            target.hitTier = 2;
            target.hitStaggerTimer = Math.max(target.hitStaggerTimer || 0, 0.46);
            target.hitStyle =
              attacker?.id === "grasshopper" ? "kick_skid" :
              attacker?.id === "mantis" ? "slash_lurch" : "heavy_stumble";
            target.cooldown = Math.max(target.cooldown, 0.5);
            if (target.sq) {
              target.sq.burstRemaining = 0;
              target.sq.bipodDeployed = false;
              target.sq.bipodSetup = 0;
              target.sq.markPrepTimer = 0;
              target.sq.healPrepTimer = 0;
            }
            effects.soldierHitVfx(target.group.position, 2, nx, nz);
            if (!options.silent) sfx.playSoldierStagger();
          } else {
            if ((target.hitStaggerTimer || 0) <= 0.05) {
              target.hitTier = 1;
              target.hitStaggerTimer = Math.max(target.hitStaggerTimer || 0, 0.22);
            }
            target.cooldown = Math.max(target.cooldown, 0.16);
            effects.soldierHitVfx(target.group.position, 1, nx, nz);
          }
        }

        // Realistic Battlefield Trauma caused by Insect Attacks (Severed Limbs + Fractures -> Real work for 68W Combat Medic!)
        if (attacker && !attacker.definition.isHuman && target.sq && target.hp > 0) {
          const tsq = target.sq;
          const isShearingBug =
            attacker.id === "mantis" ||
            attacker.id === "stag_beetle" ||
            attacker.id === "rhino" ||
            attacker.id === "centipede" ||
            attacker.id === "bombardier";
          const isBluntBug =
            attacker.id === "rhino" ||
            attacker.id === "grasshopper" ||
            attacker.id === "stag_beetle" ||
            attacker.id === "centipede" ||
            attacker.id === "bombardier";

          let traumaApplied = false;
          // 1. Limb Severance (max 1 severed limb per soldier; heavy shearing/crushing insect attacks!)
          if (!tsq.severedArm && !tsq.severedLeg && target.hp < target.maxHp * 0.9) {
            const severChance =
              isShearingBug && finalDmg >= 14 ? 0.38 :
              finalDmg >= 20 ? 0.26 : 0;
            if (severChance > 0 && Math.random() < severChance) {
              const loseArm = Math.random() < 0.55;
              if (loseArm) {
                tsq.severedArm = true;
                tsq.fractureArm = false;
              } else {
                tsq.severedLeg = true;
                tsq.fractureLeg = false;
              }
              tsq.isBleeding = true;
              tsq.bleedDps = 4.2;
              tsq.bleedVfxTick = 0.05;
              tsq.limbsSevered = (tsq.limbsSevered || 0) + 1;
              squadCtrl.syncTraumaVisuals(target);
              effects.severedLimbVfx(target.group.position, loseArm ? "arm" : "leg", nx, nz);
              effects.floatingText(
                target.group.position,
                loseArm ? "ĐỨT TAY! GỌI QUÂN Y!" : "ĐỨT CHÂN! GỌI QUÂN Y!",
                "#f87171",
                0.96
              );
              if (!options.silent) sfx.playTraumaInjury(true);
              traumaApplied = true;
            }
          }

          // 2. Bone Fracture (fractured leg causes limping + slow; fractured arm hurts aim & ROF until Medic splints it!)
          if (!traumaApplied && finalDmg >= 6) {
            const fracChance = finalDmg >= 16 ? 0.44 : finalDmg >= 10 ? 0.30 : 0.16;
            if (Math.random() < fracChance) {
              const wantLeg = isBluntBug ? Math.random() < 0.72 : Math.random() < 0.38;
              if (wantLeg && !tsq.fractureLeg && !tsq.severedLeg) {
                tsq.fractureLeg = true;
                tsq.treatedLegSplint = false;
                tsq.fracturesReceived = (tsq.fracturesReceived || 0) + 1;
                effects.fractureCrackVfx(target.group.position);
                effects.floatingText(target.group.position, "GÃY CHÂN! GỌI QUÂN Y!", "#fca5a5", 0.88);
                if (!options.silent) sfx.playTraumaInjury(false);
              } else if (!tsq.fractureArm && !tsq.severedArm) {
                tsq.fractureArm = true;
                tsq.treatedArmSplint = false;
                tsq.fracturesReceived = (tsq.fracturesReceived || 0) + 1;
                effects.fractureCrackVfx(target.group.position);
                effects.floatingText(target.group.position, "GÃY TAY! GỌI QUÂN Y!", "#fca5a5", 0.88);
                if (!options.silent) sfx.playTraumaInjury(false);
              }
            }
          }
        }
      }
      if (attacker) {
        const heavy = attacker.id === "rhino" || attacker.id === "stag_beetle" || amount >= 40;
        const wTarget = getWaterInfo(target.group.position.x, target.group.position.z);
        const targetInWater = !isAirborneTarget(target) && wTarget.inWater;
        const kbWaterDamp = targetInWater ? 0.8 : 1.0;
        if (!options.silent) {
          if (attacker.id === "ant" || attacker.id === "cockroach" || attacker.id === "spider" || attacker.id === "centipede") {
            sfx.playBite();
          } else {
            sfx.playHit(heavy);
          }
        }
        if (targetInWater && !attacker.definition.isRanged) {
          effects.underwaterMeleeImpactVfx(target.group.position, nx, nz, wTarget.waterY, heavy);
          onWaterRipple(target.group.position.x, target.group.position.z, heavy ? 1.35 : 0.85);
          if (!options.silent) sfx.playWaterSplash(heavy);
        } else if (!targetInWater && (heavy || amount >= 22)) {
          effects.grassKickVfx(target.group.position, heavy ? 6 : 3);
        }
        // Tactile mini-hop stagger when lighter units take a solid blow on land
        if (!options.skipKnockback && !targetInWater && target.definition.mass <= 2.4 && amount >= 16 && target.vy <= 0.1) {
          target.vy = Math.max(target.vy, 2.2);
          target.wasAirborne = true;
        }
        if (!options.skipKnockback) {
          if (attacker.id === "rhino") {
            const rhinoImpulse = (26 * kbWaterDamp) / Math.pow(target.definition.mass, 0.72);
            target.group.userData.kbx = (target.group.userData.kbx || 0) + nx * rhinoImpulse;
            target.group.userData.kbz = (target.group.userData.kbz || 0) + nz * rhinoImpulse;
            const vyBoost = Math.min(14.5, 13.5 / Math.pow(target.definition.mass, 0.45));
            const wasInv = target.flipAir || target.flipTimer > 0;
            triggerFlipLaunch(target, vyBoost, 2.4, { fromRhino: true });
            if (!wasInv) {
              effects.rhinoLaunchVfx(target.group.position);
              effects.floatingText(target.group.position, "HẤT TUNG!", "#fde047", 1.0);
            }
            sfx.playRhinoLaunch();
            onShake(0.45);
            hitstopTimer = Math.max(hitstopTimer, 0.032);
          } else {
            const impulse = (attacker.definition.knockback * kbWaterDamp) / target.definition.mass;
            target.group.userData.kbx = (target.group.userData.kbx || 0) + nx * impulse;
            target.group.userData.kbz = (target.group.userData.kbz || 0) + nz * impulse;
            if (attacker.definition.launchSpeed > 0) {
              const vyBoost = attacker.definition.launchSpeed / Math.sqrt(target.definition.mass);
              if (attacker.definition.launchSpeed >= 8) {
                triggerFlipLaunch(target, vyBoost, 2.0);
              } else {
                target.vy += vyBoost;
                target.wasAirborne = true;
              }
            }
          }
        }
        const sparkColor =
          attacker.id === "acid_ant" ? 0x38d964 :
          attacker.id === "spider" ? 0xa855f7 :
          attacker.id === "bombardier" ? 0xf97316 :
          attacker.id === "bee" ? 0xfacc15 :
          attacker.id === "butterfly" ? 0xfef08a :
          attacker.id === "centipede" || attacker.id === "grasshopper" ? 0x84cc16 :
          attacker.team === "blue" ? 0x3b82f6 : 0xef4444;
        effects.sparks(target.group.position, sparkColor);
      }
    }

    if (target.hp <= 0) {
      beginDeath(target);
      return;
    }

    // Praying Mantis defense: Deimatic bluff display below 55% HP
    if (target.id === "mantis" && !target.deimaticUsed && target.hp < target.maxHp * 0.55) {
      target.deimaticUsed = true;
      target.pitchAnim = -0.68;
      if (Array.isArray(target.model.claws)) {
        for (const claw of target.model.claws) {
          if (claw?.rotation) {
            claw.rotation.y = (claw.userData?.side || 1) * 0.65;
            claw.rotation.x = -0.85;
          }
        }
      }
      effects.mantisBluffVfx(target.group.position);
      effects.floatingText(target.group.position, "HÙ DỌA!", "#bef264", 0.92);
      sfx.playSlash();
      for (const enemy of units) {
        if (!enemy.alive || enemy.team === target.team) continue;
        const ex = enemy.group.position.x - target.group.position.x;
        const ez = enemy.group.position.z - target.group.position.z;
        const ed = Math.hypot(ex, ez);
        if (ed <= 3.5) {
          const enx = ed > 1e-5 ? ex / ed : 0;
          const enz = ed > 1e-5 ? ez / ed : 1;
          enemy.group.userData.kbx = (enemy.group.userData.kbx || 0) + enx * 4.5;
          enemy.group.userData.kbz = (enemy.group.userData.kbz || 0) + enz * 4.5;
          applySlow(enemy, 0.55, 1.5);
        }
      }
    }

    // Centipede defense: Autotomy (shed legs to escape slows & burst away) below 40% HP
    if (target.id === "centipede" && !target.autotomyUsed && target.hp < target.maxHp * 0.4) {
      target.autotomyUsed = true;
      releaseCoil(target);
      target.slowTimer = 0;
      target.speedMultiplier = 1;
      if (target.model.slowIndicator) target.model.slowIndicator.visible = false;
      target.hasteTimer = 2.0;
      target.hasteMultiplier = 1.4;
      target.hasteDmgBonus = 1;
      target.group.userData.kbx = (target.group.userData.kbx || 0) + nx * 7.0;
      target.group.userData.kbz = (target.group.userData.kbz || 0) + nz * 7.0;
      effects.debris(target.group.position, 0x9c573c, 5);
      effects.floatingText(target.group.position, "THOÁT XÁC!", "#fdba74", 0.9);
    }
  }

  function attack(attacker, target) {
    let cd = 1 / attacker.definition.attackSpeed;
    let antAllies = 0;
    if (attacker.id === "ant") {
      for (const ally of units) {
        if (!ally.alive || ally === attacker || ally.team !== attacker.team || ally.id !== "ant") continue;
        const d = Math.hypot(ally.group.position.x - attacker.group.position.x, ally.group.position.z - attacker.group.position.z);
        if (d <= 2.4) antAllies++;
      }
      if (antAllies >= 2) cd *= 0.78;
    }
    if (attacker.blindTimer > 0) cd *= 1.3;
    if (attacker.hasteTimer > 0) cd /= Math.max(0.5, attacker.hasteMultiplier);
    if (!attacker.definition.isRanged && !isAirborneTarget(attacker)) {
      const aw = getWaterInfo(attacker.group.position.x, attacker.group.position.z);
      if (aw.isDeep) cd *= 1.12; // Subtle hydrodynamic drag on underwater melee swings!
    }
    if (elapsed > 26) {
      cd /= 1 + Math.min(0.32, (elapsed - 26) * 0.015);
    }
    attacker.cooldown = cd;

    const dx = target.group.position.x - attacker.group.position.x;
    const dz = target.group.position.z - attacker.group.position.z;
    const dist = Math.hypot(dx, dz);
    const edgeDistance = dist - attacker.definition.radius - target.definition.radius;
    attacker.attackAnimDuration = attacker.id === "mantis" ? 0.42 : attacker.id === "rhino" ? 0.46 : attacker.id === "grasshopper" ? 0.42 : 0.36;
    attacker.attackAnimTimer = attacker.attackAnimDuration;
    attacker.lungeElapsed = attacker.id === "mantis" ? 0.22 : attacker.id === "bombardier" ? 0 : 0.14;
    attacker.lungeDirection.set(dx, 0, dz);
    if (attacker.lungeDirection.length() > 1e-5) attacker.lungeDirection.normalize(); else attacker.lungeDirection.set(0, 0, 1);

    if (Array.isArray(attacker.model.claws)) {
      const axis = attacker.model.clawAxis || "x";
      for (const claw of attacker.model.claws) {
        if (!claw?.rotation) continue;
        if (axis === "y") claw.rotation.y = (claw.userData?.pinchDir || 1) * 0.42;
        else claw.rotation.x = attacker.id === "mantis" ? -1.12 : -0.75;
      }
    }

    // Rhinoceros Beetle: Y-horn bulldozer cleave + upward toss (GROUND targets only)
    if (attacker.id === "rhino") {
      attacker.pitchAnim = -0.52;
      const forward = new THREE.Vector2(Math.sin(attacker.group.rotation.y), Math.cos(attacker.group.rotation.y));
      for (const victim of units) {
        if (!victim.alive || victim.team === attacker.team || !canMeleeHitTarget(attacker, victim)) continue;
        const vdx = victim.group.position.x - attacker.group.position.x;
        const vdz = victim.group.position.z - attacker.group.position.z;
        const vdist = Math.hypot(vdx, vdz);
        const nx = vdist > 1e-5 ? vdx / vdist : 0;
        const nz = vdist > 1e-5 ? vdz / vdist : 1;
        const ved = vdist - attacker.definition.radius - victim.definition.radius;
        if (ved <= attacker.definition.range && forward.x * nx + forward.y * nz >= attacker.definition.cleaveDot) {
          damage(attacker, victim, attacker.definition.damage);
          effects.puff(victim.group.position, 0xe7d8b9, 5, 0.3, 0.4);
        }
      }
      return;
    }

    if (edgeDistance > attacker.definition.range) return;

    // Ground melee cannot strike airborne flying insects!
    if (!attacker.definition.isRanged && !canMeleeHitTarget(attacker, target)) return;

    // Bombardier Beetle: swivel rear pygidium toward enemy and fire boiling 100C quinone spray
    if (attacker.id === "bombardier") {
      attacker.rearAimTimer = 0.65;
      attacker.pitchAnim = 0.24;
      attacker.group.rotation.y = Math.atan2(-dx, -dz);
      const nx = dist > 1e-5 ? dx / dist : 0;
      const nz = dist > 1e-5 ? dz / dist : 1;
      const origin = attacker.group.position.clone();
      origin.x -= nx * 0.68;
      origin.z -= nz * 0.68;
      origin.y += 0.48;
      const destination = target.group.position.clone();
      destination.y += 0.45 + (target.model.hoverHeight || 0);
      effects.bombardierJetVfx(origin, nx, nz);
      sfx.playBombardierPop();
      squadCtrl.addDangerZone(attacker, destination, attacker.definition.aoeRadius, 0, 0, false, 0.82, elapsed);
      effects.launch("bombardier", origin, destination, (impact) => {
        const radius = attacker.definition.aoeRadius;
        for (const victim of units) {
          if (!victim.alive) continue;
          if (!attacker.definition.friendlyFire && victim.team === attacker.team) continue;
          const d = Math.hypot(victim.group.position.x - impact.x, victim.group.position.z - impact.z);
          if (d <= radius) {
            const falloff = radius > 0 ? 1 - 0.45 * (d / radius) : 1;
            damage(attacker, victim, attacker.definition.damage * falloff, impact);
            applyPoison(victim, 8, 2.0, 0xf97316);
          }
        }
        effects.bombardierBlastVfx(impact, radius);
        const wHit = getWaterInfo(impact.x, impact.z);
        if (wHit.inWater) {
          effects.waterSteamSizzleVfx(impact, wHit.waterY, 1.5, 0xf8fafc);
          effects.floatingText(impact, "XÌ XÈO!", "#e0f2fe", 0.9);
          sfx.playSteamSizzle();
        }
        onShake(0.32);
      });
      return;
    }

    // Butterfly: Wing-Fan Wind Gust! Sweeps a forward fan cone that strongly slows, blinds & pushes enemies back
    if (attacker.id === "butterfly") {
      attacker.gustAnimTimer = 0.56;
      attacker.pitchAnim = -0.34;
      attacker.gustFatigueCount = (attacker.gustFatigueCount || 0) + 1;
      const nx = dist > 1e-5 ? dx / dist : Math.sin(attacker.group.rotation.y);
      const nz = dist > 1e-5 ? dz / dist : Math.cos(attacker.group.rotation.y);
      const origin = attacker.group.position.clone();
      origin.y += attacker.model.hoverGroup?.position.y ?? attacker.model.hoverHeight ?? 1.2;
      sfx.playWindGust();
      sfx.playWingFlap();
      effects.butterflyGustVfx(origin, nx, nz, attacker.team);
      effects.windWaterSprayVfx(origin, nx, nz, WATER_LEVEL);
      let hitCount = 0;
      for (const victim of units) {
        if (!victim.alive || victim.team === attacker.team) continue;
        const vdx = victim.group.position.x - attacker.group.position.x;
        const vdz = victim.group.position.z - attacker.group.position.z;
        const vd = Math.hypot(vdx, vdz);
        if (vd > 6.8) continue;
        const vnx = vd > 1e-5 ? vdx / vd : nx;
        const vnz = vd > 1e-5 ? vdz / vd : nz;
        const dot = vnx * nx + vnz * nz;
        if (dot >= 0.52 || vd <= 2.1) {
          hitCount++;
          damage(attacker, victim, attacker.definition.damage, attacker.group.position, { skipKnockback: true, silent: true });
          if (victim.alive) {
            applySlow(victim, 0.45, 3.2);
            applyPoison(victim, 3, 2.0, 0x7dd3fc);
            victim.blindTimer = Math.max(victim.blindTimer, 2.6);
            const windPush = THREE.MathUtils.clamp(7.5 / Math.pow(victim.definition.mass, 0.7), 0.7, 7.5);
            victim.group.userData.kbx = (victim.group.userData.kbx || 0) + vnx * windPush;
            victim.group.userData.kbz = (victim.group.userData.kbz || 0) + vnz * windPush;
            effects.windSlowSwirlVfx(victim.group.position, victim.definition.radius);
          }
        }
      }
      // Realistic wing-gust fatigue: Butterfly periodically swoops low to catch wind (especially when solo), preventing eternal air-vs-ground stalls!
      const hasGroundAlly = units.some((ally) => ally.alive && ally.team === attacker.team && !isFlyingUnit(ally));
      const fatigueThreshold = hasGroundAlly ? 4 : 2;
      if (attacker.gustFatigueCount >= fatigueThreshold) {
        attacker.gustFatigueCount = 0;
        attacker.lowFlutterTimer = hasGroundAlly ? 1.45 : 2.6;
        if (!hasGroundAlly) effects.floatingText(origin, "HẠ CÁNH!", "#bae6fd", 0.84);
      } else if (hitCount > 0) {
        effects.floatingText(origin, "QUẠT GIÓ!", "#7dd3fc", 0.9);
      }
      return;
    }

    // Acid Ant: pressurized formic acid spray creating a bubbling acid pool on impact
    if (attacker.id === "acid_ant") {
      attacker.pitchAnim = -0.45;
      sfx.playAcidSizzle();
      const nx = dist > 1e-5 ? dx / dist : 0;
      const nz = dist > 1e-5 ? dz / dist : 1;
      const origin = attacker.group.position.clone();
      origin.y += 0.58;
      const destination = target.group.position.clone();
      destination.y += 0.45 + (target.model.hoverHeight || 0);
      effects.acidStreamVfx(origin, nx, nz);
      effects.launch("acid_ant", origin, destination, (impact) => {
        if (target.alive) {
          damage(attacker, target, attacker.definition.damage, impact);
          applyPoison(target, 4, 2.5, 0x38d964);
        }
        const wHit = getWaterInfo(impact.x, impact.z);
        if (wHit.inWater) {
          effects.waterSteamSizzleVfx(impact, wHit.waterY, 1.05, 0xdcfce7);
          sfx.playSteamSizzle();
        } else {
          effects.acidPoolVfx(impact, 0.88, 3.2);
        }
      });
      return;
    }

    // Honeybee: suicidal dive-sting + autonomous pumping venom + alarm pheromone swarm buff
    if (attacker.id === "bee") {
      attacker.pitchAnim = 0.5;
      const dmg = attacker.definition.damage * (attacker.hasteTimer > 0 ? attacker.hasteDmgBonus : 1);
      damage(attacker, target, dmg, attacker.group.position, { silent: true });
      applyPoison(target, 12, 3.0, 0xfacc15);
      sfx.playBuzzSting();
      const buffedAllies = [];
      for (const ally of units) {
        if (!ally.alive || ally === attacker || ally.team !== attacker.team || ally.id !== "bee") continue;
        const ad = Math.hypot(ally.group.position.x - attacker.group.position.x, ally.group.position.z - attacker.group.position.z);
        if (ad <= 6.5) {
          ally.hasteTimer = 4.0;
          ally.hasteMultiplier = 1.35;
          ally.hasteDmgBonus = 1.25;
          buffedAllies.push(ally);
        }
      }
      effects.beeStingAlarmVfx(attacker.group.position, buffedAllies);
      if (buffedAllies.length > 0) effects.floatingText(attacker.group.position, "BÁO ĐỘNG!", "#facc15", 0.88);
      const nx = dist > 1e-5 ? dx / dist : 0;
      const nz = dist > 1e-5 ? dz / dist : 1;
      attacker.group.userData.kbx = (attacker.group.userData.kbx || 0) - nx * 4.5;
      attacker.group.userData.kbz = (attacker.group.userData.kbz || 0) - nz * 4.5;
      attacker.sacrificing = true;
      attacker.sacrificeTimer = 0.25;
      return;
    }

    // Trapdoor Spider: ambush pounce bonus + paralyzing venom & DoT
    if (attacker.id === "spider") {
      attacker.pitchAnim = 0.3;
      const wasAmbush = attacker.pounceBonus;
      const mult = wasAmbush ? 1.55 : 1.0;
      if (wasAmbush) effects.floatingText(target.group.position, "VỒ ĐỘC!", "#d8b4fe", 0.88);
      attacker.pounceBonus = false;
      damage(attacker, target, attacker.definition.damage * mult, attacker.group.position);
      applySlow(target, attacker.definition.slowMultiplier, attacker.definition.slowDuration);
      applyPoison(target, 6, 2.5, 0xa855f7);
      effects.spiderVenomBiteVfx(target.group.position, wasAmbush);
      return;
    }

    // Praying Mantis: mechanical vise-grip + twin X-cross glowing scythe slashes (+ water-slice fan in lakes!)
    if (attacker.id === "mantis") {
      const mult = target.definition.mass <= 2.5 ? 1.35 : 1.0;
      sfx.playSlash();
      effects.mantisCrossSlashVfx(target.group.position, attacker.group.rotation.y);
      const mw = getWaterInfo(target.group.position.x, target.group.position.z);
      if (mw.inWater) {
        effects.mantisWaterSlashVfx(target.group.position, attacker.group.rotation.y, mw.waterY);
        onWaterRipple(target.group.position.x, target.group.position.z, 1.3);
      }
      damage(attacker, target, attacker.definition.damage * mult, attacker.group.position);
      applySlow(target, 0.25, 0.45);
      return;
    }

    // House Centipede: fast lasso leg wrap + venom forcipules DoT
    if (attacker.id === "centipede") {
      damage(attacker, target, attacker.definition.damage, attacker.group.position);
      applySlow(target, attacker.definition.slowMultiplier, attacker.definition.slowDuration);
      applyPoison(target, 7, 2.5, 0x84cc16);
      return;
    }

    // Soldier Ant: mandible clamp snap VFX + pack ring
    if (attacker.id === "ant") {
      attacker.pitchAnim = 0.22;
      effects.antClampVfx(
        target.group.position,
        attacker.group.rotation.y,
        attacker.team === "blue" ? 0x3b82f6 : 0xef4444,
        antAllies >= 2
      );
      damage(attacker, target, attacker.definition.damage, attacker.group.position);
      applySlow(target, 0.78, 0.9);
      return;
    }

    // Stag Beetle regular bite: pincer clamp arcs + armor-shredding shards!
    if (attacker.id === "stag_beetle") {
      target.armorShredTimer = Math.max(target.armorShredTimer, 3.5);
      sfx.playPinchClamp();
      effects.stagPinchVfx(target.group.position, attacker.group.rotation.y);
      effects.stagArmorBreakVfx(target.group.position);
      damage(attacker, target, attacker.definition.damage, attacker.group.position);
      return;
    }

    // Grasshopper: spiny hind-leg defensive kick scaled by real size & mass (CANNOT kick Rhino!)
    if (attacker.id === "grasshopper") {
      if (isAirborneTarget(target)) return;
      attacker.kickAnimTimer = 0.42;
      attacker.kickSide = Math.random() < 0.5 ? 1 : -1;
      attacker.attackAnimTimer = 0.42;
      attacker.attackAnimDuration = 0.42;
      const nx = dist > 1e-5 ? dx / dist : 0;
      const nz = dist > 1e-5 ? dz / dist : 1;
      if (target.id === "rhino") {
        sfx.playArmorClang();
        damage(attacker, target, attacker.definition.damage * 0.55, attacker.group.position, { skipKnockback: true, silent: true });
        attacker.group.userData.kbx = (attacker.group.userData.kbx || 0) - nx * 4.2;
        attacker.group.userData.kbz = (attacker.group.userData.kbz || 0) - nz * 4.2;
        effects.armorClangVfx(target.group.position);
        effects.floatingText(target.group.position, "BẤT ĐỘNG!", "#fde047", 0.85);
        return;
      }
      const sizeWeight = target.definition.mass * (0.65 + target.definition.radius * 0.55);
      const kickImpulse = THREE.MathUtils.clamp(24.0 / sizeWeight, 1.4, 24.0);
      sfx.playKick(false);
      damage(attacker, target, attacker.definition.damage, attacker.group.position, { skipKnockback: true, silent: true });
      if (target.alive) {
        target.group.userData.kbx = (target.group.userData.kbx || 0) + nx * kickImpulse;
        target.group.userData.kbz = (target.group.userData.kbz || 0) + nz * kickImpulse;
        if (sizeWeight <= 1.6) {
          triggerFlipLaunch(target, THREE.MathUtils.clamp(6.8 / Math.sqrt(sizeWeight), 3.6, 6.2), 1.35);
          effects.floatingText(target.group.position, "ĐẠP VĂNG!", "#bef264", 0.88);
        } else if (sizeWeight <= 3.4) {
          target.vy = Math.max(target.vy, 2.8 / Math.sqrt(sizeWeight));
          target.wasAirborne = true;
        }
      }
      effects.grasshopperKickVfx(target.group.position, nx, nz, false);
      const kw = getWaterInfo(target.group.position.x, target.group.position.z);
      if (kw.inWater) {
        effects.waterBowSprayVfx(target.group.position, nx, nz, kw.waterY, 0.95);
        onWaterRipple(target.group.position.x, target.group.position.z, 1.35);
      }
      return;
    }

    damage(attacker, target, attacker.definition.damage, attacker.group.position);
  }

  function clampUnit(unit) {
    const r = unit.definition.radius;
    unit.group.position.x = THREE.MathUtils.clamp(unit.group.position.x, -ARENA.halfWidth + r, ARENA.halfWidth - r);
    unit.group.position.z = THREE.MathUtils.clamp(unit.group.position.z, -ARENA.halfDepth + r, ARENA.halfDepth - r);
  }

  function checkEnd() {
    if (result) return;
    const blue = units.some((u) => u.alive && u.team === "blue");
    const red = units.some((u) => u.alive && u.team === "red");
    const stale = elapsed - lastMatchDamageTime;
    if (!blue && !red) {
      result = "draw";
      endReason = "Cả hai phe đều bị tiêu diệt";
    } else if (!red) {
      result = "blue";
      endReason = "Phe Xanh quét sạch đối thủ";
    } else if (!blue) {
      result = "red";
      endReason = "Phe Đỏ quét sạch đối thủ";
    } else if (elapsed >= MATCH_LIMIT || stale >= STALEMATE_LIMIT) {
      result = "draw";
      endReason = stale >= STALEMATE_LIMIT ? "Hòa do bế tắc kéo dài" : "Hết giờ giao tranh";
    }
    if (result) {
      running = false;
      for (const h of coverHighlightPool) if (h) h.visible = false;
      sfx.playVictory(result);
      effects.victoryConfetti(result);
      onEnd(result);
    }
  }

  const squadCtrl = createSquadController({
    units,
    effects,
    sfx,
    damageFn: damage,
    applySlowFn: applySlow,
    onWaterRipple,
    onShake,
    tacticalFlags
  });
  squadCtrl.resetAll();

  // Stage 2 & 3 Tactical Debug Overlay (toggleable overhead label + target sightline per soldier!)
  const debugOverlays = new Map(); // unit -> { sprite, tex, canvas, ctx, lastText, line, lineGeo, lineMat }
  const DEBUG_STATE_VI = Object.freeze({
    patrol: "Tuần tra",
    investigate: "Tìm vị trí cũ",
    alert: "Phát hiện",
    evade: "Né đòn",
    reload: "Nạp đạn",
    heal_prep: "Chuẩn bị cứu",
    tccc_treat: "Băng bó TCCC",
    support_heal: "Áp sát cứu thương",
    seated_fire: "Đứt chân · Ngồi bắn",
    downed_crawl: "Đứt chân · Trườn",
    mark_prep: "Ngắm laser",
    bipod_plant: "Đặt chân chống",
    cover_look: "Nhìn vật chắn",
    cover_scan: "Tìm chỗ nấp mới",
    cover_move: "Di chuyển góc bắn",
    cover_fire: "Nấp bắn",
    overwatch_hold: "Yểm trợ",
    regroup: "Củng cố",
    counter: "Giao tranh",
    retreat_bound: "Lùi luân phiên",
    center_peel: "Rút cuốn chiếu",
    rush_bound: "Nước rút 3–5s",
    high_crawl: "Bò cao",
    low_crawl: "Bò thấp",
    drop_roll: "Lăn vào nấp",
    search_assess: "Quét 120°",
    security_halt: "Cảnh giới 360°",
    wounded_retreat: "Lùi về Quân Y",
    water_wade: "Lội nước High Port",
    water_submerge: "Ngụp phục kích hồ",
    water_popup: "Trồi dậy phục kích!",
    grass_stalk: "Ẩn mình cỏ voi",
    grenade_throw: "Ném lựu đạn",
    hit_stagger: "Loạng choạng",
    check_ally: "Nhìn đồng đội",
    celebrate: "Chiến thắng",
    retreat_panic: "Lùi cầm cự"
  });

  function disposeDebugEntry(entry) {
    if (!entry) return;
    if (entry.sprite?.parent) entry.sprite.parent.remove(entry.sprite);
    if (entry.sprite?.material) entry.sprite.material.dispose();
    if (entry.tex) entry.tex.dispose();
    if (entry.line?.parent) entry.line.parent.remove(entry.line);
    if (entry.lineGeo) entry.lineGeo.dispose();
    if (entry.lineMat) entry.lineMat.dispose();
  }

  function clearDebugOverlays() {
    for (const entry of debugOverlays.values()) disposeDebugEntry(entry);
    debugOverlays.clear();
  }

  function updateDebugOverlays() {
    if (!debugAI) {
      if (debugOverlays.size > 0) clearDebugOverlays();
      return;
    }
    for (const [u, entry] of debugOverlays.entries()) {
      if (!u.alive) {
        disposeDebugEntry(entry);
        debugOverlays.delete(u);
      }
    }
    for (const u of units) {
      if (!u.alive || !u.definition.isHuman || !u.sq) continue;
      let entry = debugOverlays.get(u);
      if (!entry) {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 84;
        const ctx = canvas.getContext("2d");
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(3.2, 0.84, 1);
        sprite.renderOrder = 14;
        effectsGroup.add(sprite);

        const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const lineMat = new THREE.LineBasicMaterial({
          color: u.team === "blue" ? 0x38bdf8 : 0xfb7185,
          transparent: true,
          opacity: 0.72,
          depthWrite: false
        });
        const line = new THREE.Line(lineGeo, lineMat);
        line.renderOrder = 8;
        effectsGroup.add(line);

        entry = { sprite, tex, canvas, ctx, lastText: "", line, lineGeo, lineMat };
        debugOverlays.set(u, entry);
      }
      if (entry.sprite.parent !== effectsGroup) effectsGroup.add(entry.sprite);
      if (entry.line.parent !== effectsGroup) effectsGroup.add(entry.line);

      const sq = u.sq;
      const role = u.definition.shortName;
      const stLabel = DEBUG_STATE_VI[sq.state] || sq.state;
      const tgt = sq.lockedTarget && sq.lockedTarget.alive ? sq.lockedTarget : null;
      const tgtName = tgt ? `→ ${tgt.definition.shortName}` : sq.investigatePos ? "→ Tìm vị trí cũ" : "→ Quét";
      const extra =
        u.definition.soldierRole === "medic" ? ` · TCCC ${sq.healCharges}/${sq.maxHealCharges}` :
        u.definition.soldierRole === "rifle" ? ` · Lựu ${sq.grenades}` :
        "";
      const injuryTag =
        sq.severedLeg ? (sq.isBleeding ? " [ĐỨT CHÂN·MÁU]" : " [ĐỨT CHÂN·GARÔ]") :
        sq.severedArm ? (sq.isBleeding ? " [ĐỨT TAY·MÁU]" : " [ĐỨT TAY·GARÔ]") :
        sq.fractureLeg ? " [GÃY CHÂN]" :
        sq.fractureArm ? " [GÃY TAY]" : "";
      const stealthTag =
        sq.waterSubmerged ? " [NGỤP HỒ]" :
        sq.waterPopupTimer > 0 ? " [POP-UP +30%]" :
        u.isConcealedGrass ? " [ẨN CỎ VOI]" : "";
      const moraleTag = sq.moralePenaltyTimer > 0 ? " [-10%]" : "";
      const line1 = `${role} · ${stLabel}${stealthTag}${injuryTag}${moraleTag}`;
      const line2 = `${tgtName} · Đạn ${sq.ammo}/${sq.maxAmmo}${extra}`;
      const fullKey = line1 + "|" + line2;

      if (entry.lastText !== fullKey) {
        entry.lastText = fullKey;
        const c = entry.ctx;
        c.clearRect(0, 0, 320, 84);
        c.fillStyle = u.team === "blue" ? "rgba(15, 36, 74, 0.86)" : "rgba(74, 18, 24, 0.86)";
        c.strokeStyle = u.team === "blue" ? "#60a5fa" : "#f87171";
        c.lineWidth = 3;
        c.beginPath();
        c.roundRect(4, 4, 312, 76, 12);
        c.fill();
        c.stroke();
        c.font = "800 22px Inter, system-ui, sans-serif";
        c.textAlign = "center";
        c.fillStyle = "#f8fafc";
        c.fillText(line1, 160, 34);
        c.font = "700 18px Inter, system-ui, sans-serif";
        c.fillStyle = "#fde047";
        c.fillText(line2, 160, 62);
        entry.tex.needsUpdate = true;
      }

      entry.sprite.position.set(u.group.position.x, u.group.position.y + 2.42, u.group.position.z);

      const posAttr = entry.lineGeo.attributes.position;
      if (tgt) {
        entry.line.visible = true;
        entry.lineMat.color.setHex(u.team === "blue" ? 0x38bdf8 : 0xfb7185);
        posAttr.setXYZ(0, u.group.position.x, u.group.position.y + 1.15, u.group.position.z);
        posAttr.setXYZ(1, tgt.group.position.x, tgt.group.position.y + 0.65, tgt.group.position.z);
        posAttr.needsUpdate = true;
      } else if (sq.investigatePos) {
        entry.line.visible = true;
        entry.lineMat.color.setHex(0xf59e0b);
        posAttr.setXYZ(0, u.group.position.x, u.group.position.y + 1.15, u.group.position.z);
        posAttr.setXYZ(1, sq.investigatePos.x, getTerrainHeight(sq.investigatePos.x, sq.investigatePos.z) + 0.4, sq.investigatePos.z);
        posAttr.needsUpdate = true;
      } else {
        entry.line.visible = false;
      }
    }
  }

  // Close-range Cover Obstacle Highlight Pool (subtle emerald rim + shield pip on rocks/logs actively used as cover — ONLY shown when camera is close enough!)
  const coverHighlightPool = [];
  const _obsPos = new THREE.Vector3();
  const coverRingGeo = new THREE.RingGeometry(0.92, 1.08, 28);
  const coverShieldGeo = new THREE.OctahedronGeometry(0.18, 0);
  function getCoverHighlight(idx) {
    if (!coverHighlightPool[idx]) {
      const g = new THREE.Group();
      g.name = "cover-obs-highlight-" + idx;
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4
      });
      ringMat.userData.combatOwnedMaterial = true;
      const ring = new THREE.Mesh(coverRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.renderOrder = 4;
      const pipMat = new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      });
      pipMat.userData.combatOwnedMaterial = true;
      const pip = new THREE.Mesh(coverShieldGeo, pipMat);
      pip.scale.set(1.0, 1.35, 0.45);
      pip.renderOrder = 6;
      g.add(ring, pip);
      g.userData = { ring, pip, ringMat, pipMat };
      g.visible = false;
      effectsGroup.add(g);
      coverHighlightPool[idx] = g;
    }
    const item = coverHighlightPool[idx];
    if (item.parent !== effectsGroup) effectsGroup.add(item);
    return item;
  }

  function updateCoverObstacleHighlights(camera) {
    const activeObs = new Map();
    if (camera) {
      for (const u of units) {
        if (!u.alive || !u.definition.isHuman || !u.sq?.inCover || !u.sq.coverSlot) continue;
        const sl = u.sq.coverSlot;
        const key = `${sl.obsX.toFixed(1)},${sl.obsZ.toFixed(1)}`;
        if (!activeObs.has(key)) activeObs.set(key, sl);
      }
    }
    let idx = 0;
    for (const sl of activeObs.values()) {
      if (idx >= 6) break;
      const gy = getTerrainHeight(sl.obsX, sl.obsZ);
      _obsPos.set(sl.obsX, gy + 0.5, sl.obsZ);
      const dist = camera.position.distanceTo(_obsPos);
      if (dist >= 48) continue;
      const fade = THREE.MathUtils.clamp((48 - dist) / 14, 0, 1);
      const pulse = 0.82 + Math.sin(elapsed * 5.2 + idx) * 0.18;
      const h = getCoverHighlight(idx);
      h.visible = true;
      h.position.set(sl.obsX, gy + 0.065, sl.obsZ);
      h.userData.ring.scale.setScalar((sl.obsRadius || 1.4) * 1.12);
      h.userData.ringMat.opacity = 0.68 * fade * pulse;
      h.userData.pip.position.set(0, 1.55 + Math.sin(elapsed * 4.5 + idx) * 0.1, 0);
      h.userData.pip.rotation.y = elapsed * 2.2;
      h.userData.pipMat.opacity = 0.84 * fade * pulse;
      idx++;
    }
    for (let i = idx; i < coverHighlightPool.length; i++) {
      if (coverHighlightPool[i]) coverHighlightPool[i].visible = false;
    }
  }

  function stepCombat(rawDt, camera = null) {
    const rawClamped = Math.min(Math.max(0, rawDt), 0.05);
    if (!running) {
      if (result) {
        effects.step(rawClamped);
        // Surviving Tiny Toy Soldiers celebrate joyfully on victory!
        for (const u of units) {
          if (!u.alive || !u.definition.isHuman || u.team !== result || !u.sq) continue;
          u.sq.state = "celebrate";
          u.sq.crouchAmt = 0;
          const gy = getTerrainHeight(u.group.position.x, u.group.position.z);
          updateSoldierPose(u, {
            elapsed: elapsed + rawClamped,
            simDt: rawClamped,
            groundY: gy,
            floorY: gy,
            isMoving: false,
            isFlipped: false,
            isRighting: false,
            incapacitated: false,
            prevX: u.group.position.x,
            prevZ: u.group.position.z
          });
        }
        elapsed += rawClamped;
      }
      return result;
    }
    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - rawClamped);
      effects.step(rawClamped * 0.25);
      return result;
    }
    const simDt = rawClamped * timeScale * (livePace ? LIVE_BATTLE_PACE : 1.0);
    if (simDt <= 0) return result;
    elapsed += simDt;
    squadCtrl.stepDangerZones(simDt);
    squadCtrl.stepDirectors(elapsed, Math.max(0, elapsed - lastMatchDamageTime));

    // Prune stale combat-impact markers older than 3.5s
    while (stats.recentImpacts.length > 0 && elapsed - stats.recentImpacts[0].time > 3.5) {
      stats.recentImpacts.shift();
    }
    const aliveCount = units.reduce((acc, u) => acc + (u.alive ? 1 : 0), 0);
    const matchStale = elapsed - lastMatchDamageTime;
    // Endgame pace boost keeps the last handful of units converging briskly across the 88x52 arena!
    const endgameSpeedBoost = matchStale > 6.5 ? 1.42 : (aliveCount <= 8 || matchStale > 3.5) ? 1.24 : 1.0;

    for (const unit of units) {
      if (unit.hitFlashCooldown > 0) unit.hitFlashCooldown = Math.max(0, unit.hitFlashCooldown - simDt);
      if (unit.flashElapsed > 0) {
        unit.flashElapsed = Math.max(0, unit.flashElapsed - simDt);
      }
      if (unit.dying) {
        unit.deathElapsed += simDt;
        const t = Math.min(1, unit.deathElapsed / (unit.drownedDeath ? 0.95 : DEATH_TIME));
        if (unit.drownedDeath) {
          // Drowned insect sinks gently down into the deep blue pond!
          unit.group.position.y -= 0.78 * simDt;
          unit.group.rotation.x += 0.9 * simDt;
          unit.group.rotation.z += 1.4 * simDt;
          unit.group.scale.copy(unit.baseScale).multiplyScalar(1 - t * 0.82);
        } else {
          unit.group.rotation.z = Math.PI * t;
          unit.group.scale.copy(unit.baseScale).multiplyScalar(1 - t * 0.98);
          const deathFloor = getTerrainHeight(unit.group.position.x, unit.group.position.z) + computeFloorOffset(unit);
          if (unit.group.position.y < deathFloor) unit.group.position.y = deathFloor;
        }
        if (t >= 1) {
          disposeGroup(unit.group);
          unit.dying = false;
        }
        continue;
      }
      if (!unit.alive) continue;
      syncSurfaceFx(unit);

      if (unit.slowTimer > 0) {
        unit.slowTimer = Math.max(0, unit.slowTimer - simDt);
        if (unit.slowTimer === 0) unit.speedMultiplier = 1;
        if (unit.model.slowIndicator) unit.model.slowIndicator.visible = unit.slowTimer > 0;
      }
      if (unit.poisonTimer > 0) {
        unit.poisonTimer = Math.max(0, unit.poisonTimer - simDt);
        unit.poisonTick += simDt;
        damage(null, unit, unit.poisonDps * simDt, unit.group.position, { isDot: true });
        if (!unit.alive) continue;
        if (unit.poisonTick >= 0.35) {
          unit.poisonTick = 0;
          effects.puff(unit.group.position, unit.poisonColor, 1, 0.14, 0.32);
        }
        if (unit.poisonTimer === 0) unit.poisonDps = 0;
      }
      if (unit.stunTimer > 0) unit.stunTimer = Math.max(0, unit.stunTimer - simDt);
      if (unit.hitStaggerTimer > 0) {
        unit.hitStaggerTimer = Math.max(0, unit.hitStaggerTimer - simDt);
        if (unit.hitStaggerTimer === 0) unit.hitTier = 0;
      }
      if (unit.blindTimer > 0) unit.blindTimer = Math.max(0, unit.blindTimer - simDt);
      if (unit.hasteTimer > 0) {
        unit.hasteTimer = Math.max(0, unit.hasteTimer - simDt);
        if (unit.hasteTimer === 0) {
          unit.hasteMultiplier = 1;
          unit.hasteDmgBonus = 1;
        }
      }
      if (unit.pounceCooldown > 0) unit.pounceCooldown = Math.max(0, unit.pounceCooldown - simDt);
      if (unit.evadeCooldown > 0) unit.evadeCooldown = Math.max(0, unit.evadeCooldown - simDt);
      if (unit.rearAimTimer > 0) unit.rearAimTimer = Math.max(0, unit.rearAimTimer - simDt);
      if (unit.webCooldown > 0) unit.webCooldown = Math.max(0, unit.webCooldown - simDt);
      if (unit.rootTimer > 0) unit.rootTimer = Math.max(0, unit.rootTimer - simDt);
      if (unit.coilCooldown > 0) unit.coilCooldown = Math.max(0, unit.coilCooldown - simDt);
      if (unit.armorShredTimer > 0) unit.armorShredTimer = Math.max(0, unit.armorShredTimer - simDt);
      if (unit.chargeCooldown > 0) unit.chargeCooldown = Math.max(0, unit.chargeCooldown - simDt);
      if (unit.grappleCooldown > 0) unit.grappleCooldown = Math.max(0, unit.grappleCooldown - simDt);
      if (unit.attackAnimTimer > 0) unit.attackAnimTimer = Math.max(0, unit.attackAnimTimer - simDt);
      if (unit.jumpCooldown > 0) unit.jumpCooldown = Math.max(0, unit.jumpCooldown - simDt);
      if (unit.kickAnimTimer > 0) unit.kickAnimTimer = Math.max(0, unit.kickAnimTimer - simDt);
      if (unit.gustAnimTimer > 0) unit.gustAnimTimer = Math.max(0, unit.gustAnimTimer - simDt);
      if (unit.lowFlutterTimer > 0) unit.lowFlutterTimer = Math.max(0, unit.lowFlutterTimer - simDt);
      if (unit.markedTimer > 0) unit.markedTimer = Math.max(0, unit.markedTimer - simDt);
      if (unit.avoidLockTimer > 0) unit.avoidLockTimer = Math.max(0, unit.avoidLockTimer - simDt);
      if (unit.revealTimer > 0) unit.revealTimer = Math.max(0, unit.revealTimer - simDt);
      if (unit.ambushBonusTimer > 0) unit.ambushBonusTimer = Math.max(0, unit.ambushBonusTimer - simDt);

      // Track Towering Elephant Grass concealment for BOTH insects & soldiers!
      const grassZoneNow = !isAirborneTarget(unit) ? isInTallGrass(unit.group.position.x, unit.group.position.z) : null;
      unit.inElephantGrass = Boolean(grassZoneNow);
      unit.isConcealedGrass = Boolean(grassZoneNow && unit.revealTimer <= 0);
      if (!unit.definition.isHuman) {
        if (grassZoneNow && unit.revealTimer <= 0) {
          unit.grassAmbushReady = true;
        } else if (!grassZoneNow && unit.grassAmbushReady && unit.ambushBonusTimer <= 0) {
          unit.grassAmbushReady = false;
        }
      }
      if (unit.targetGlowTimer > 0) unit.targetGlowTimer = Math.max(0, unit.targetGlowTimer - simDt);
      if (unit.ignoreTargetTimer > 0) {
        unit.ignoreTargetTimer = Math.max(0, unit.ignoreTargetTimer - simDt);
        if (unit.ignoreTargetTimer === 0) unit.ignoreTarget = null;
      }

      if (unit.sacrificing) {
        unit.sacrificeTimer -= simDt;
        if (unit.sacrificeTimer <= 0) {
          beginDeath(unit);
          continue;
        }
      }

      const isFlipped = unit.flipTimer > 0;
      const isRighting = unit.rightingTimer > 0;
      if (unit.model.hpBarGroup) {
        const showBar = !isFlipped && !unit.flipAir && !unit.flipRecoverAir && (showAllHp || unit.id === "rhino" || unit.hp < unit.maxHp);
        unit.model.hpBarGroup.visible = showBar;
        if (camera && showBar) unit.model.hpBarGroup.lookAt(camera.position);
      }

      unit.cooldown -= simDt;
      const isGrappled = Boolean(unit.grappledBy && unit.grappledBy.alive && unit.grappledBy.grappleTarget === unit);
      if (!isGrappled) {
        unit.group.position.y += unit.vy * simDt;
        unit.vy -= GRAVITY * simDt;
      }
      const groundY = getTerrainHeight(unit.group.position.x, unit.group.position.z);
      const waterNow = getWaterInfo(unit.group.position.x, unit.group.position.z);
      const floorY = computeEffectiveFloor(unit, groundY, waterNow, elapsed, simDt);
      // Smoothly hug downhill slopes & steep lakebanks when walking/wading without false airborne triggers
      const hugThreshold = waterNow.inWater ? 0.58 : 0.34;
      if (!isGrappled && !unit.wasAirborne && unit.vy <= 0 && unit.group.position.y > floorY && unit.group.position.y - floorY < hugThreshold) {
        unit.group.position.y = floorY;
        unit.vy = 0;
      }
      if (!isGrappled && unit.group.position.y <= floorY) {
        const impactVy = unit.vy;
        let bigSplashed = false;
        const triggerBigWaterImpact = (scaleBoost = 1.0) => {
          if (!waterNow.inWater || bigSplashed) return;
          bigSplashed = true;
          const splashScale = THREE.MathUtils.clamp(
            unit.definition.radius * 1.15 * scaleBoost + Math.abs(impactVy) * 0.045,
            0.85,
            1.95
          );
          effects.bigWaterSplashVfx(unit.group.position, waterNow.waterY, splashScale);
          onWaterRipple(unit.group.position.x, unit.group.position.z, 1.45);
          sfx.playWaterSplash(true);
          onShake(0.18);
          unit.wetTimer = 3.2;
          unit.wasInWater = true;
        };

        unit.group.position.y = floorY;
        unit.vy = 0;
        if (unit.jumpAirActive || unit.vaultAirActive) {
          unit.jumpAirActive = false;
          unit.vaultAirActive = false;
          unit.vaultGoal = null;
          unit.jumpVx = 0;
          unit.jumpVz = 0;
          if (waterNow.inWater) {
            triggerBigWaterImpact(1.08);
          } else {
            effects.puff(unit.group.position, 0xd6cfc2, 4, 0.22, 0.35);
          }
        }
        if (unit.flipRecoverAir) {
          unit.flipRecoverAir = false;
          unit.flipAir = false;
          unit.flipTimer = 0;
          unit.rightingTimer = 0;
          unit.group.rotation.z = 0;
          unit.group.rotation.x = 0;
          unit.stunTimer = Math.max(unit.stunTimer, 0.35);
          if (waterNow.inWater) {
            triggerBigWaterImpact(1.22);
          } else {
            effects.puff(unit.group.position, 0xd6cfc2, 5, 0.26, 0.38);
          }
        }
        if (unit.flipAir) {
          unit.flipAir = false;
          unit.flipTimer = unit.definition.isHuman ? Math.min(2.05, Math.max(1.65, unit.pendingFlipDuration || 1.85)) : (unit.pendingFlipDuration || 2.2);
          unit.flipDuration = unit.flipTimer;
          unit.flipDustTick = 0;
          if (unit.definition.isHuman) {
            // Human lands supine on upper back/hips with slight lateral roll — NOT upside-down beetle roll!
            unit.group.rotation.x = -Math.PI * 0.48;
            unit.group.rotation.z = unit.flipSide * 0.18;
            if (!waterNow.inWater) effects.grassKickVfx(unit.group.position, 6);
          } else {
            unit.group.rotation.x = 0;
            unit.group.rotation.z = unit.flipSide * Math.PI;
          }
          if (waterNow.inWater) {
            triggerBigWaterImpact(1.3);
          } else {
            effects.puff(unit.group.position, 0xd6cfc2, 5, 0.28, 0.38);
          }
        }
        if (unit.wasAirborne) {
          unit.wasAirborne = false;
          unit.airSpin = 0;
          if (waterNow.inWater && !bigSplashed) {
            if (Math.abs(impactVy) >= 5.2) {
              triggerBigWaterImpact(1.05);
            } else {
              effects.waterRippleVfx(unit.group.position.x, unit.group.position.z, waterNow.waterY, unit.definition.radius * 1.9);
              effects.waterSplashVfx(unit.group.position, waterNow.waterY, 7);
              sfx.playWaterSplash(true);
            }
          }
          if (unit.pendingFlipStun) {
            unit.pendingFlipStun = false;
            unit.stunTimer = Math.max(unit.stunTimer, 0.6);
            effects.puff(unit.group.position, 0xd6cfc2, 4, 0.24, 0.35);
          }
        }
      }
      if (unit.pounceBonus && unit.pounceCooldown < 2.6) unit.pounceBonus = false;

      const flipNow = unit.flipTimer > 0;
      const rightNow = unit.rightingTimer > 0;
      const flipProgress = flipNow ? 1 - unit.flipTimer / Math.max(0.4, unit.flipDuration || 2.2) : 0;
      const rightProgress = rightNow ? 1 - unit.rightingTimer / (unit.definition.isHuman ? 0.36 : 0.42) : 0;

      if (unit.definition.isHuman && (unit.flipRecoverAir || unit.flipAir || flipNow || rightNow)) {
        // AUTHENTIC HUMAN BIOMECHANICAL KNOCKDOWN -> SUPINE IMPACT -> TECHNICAL GET-UP!
        if (unit.flipRecoverAir) {
          // Mid-air recovery tuck (2nd Rhino hit lets soldier tuck & roll!)
          unit.group.rotation.x += (-0.35 - unit.group.rotation.x) * Math.min(1, 10 * simDt);
          unit.group.rotation.z *= Math.exp(-8 * simDt);
        } else if (unit.flipAir) {
          // Backward airborne launch arch: torso pitches backward ~-82 deg with slight shoulder twist
          unit.group.rotation.x += (-1.42 - unit.group.rotation.x) * Math.min(1, 9 * simDt);
          unit.group.rotation.z += (unit.flipSide * 0.24 - unit.group.rotation.z) * Math.min(1, 8 * simDt);
        } else if (flipNow) {
          unit.flipTimer = Math.max(0, unit.flipTimer - simDt);
          unit.flipDustTick += simDt;
          let targetPitch = -Math.PI * 0.48;
          let targetRoll = unit.flipSide * 0.16;
          if (flipProgress < 0.22) {
            // Impact dissipation bounce on back/scapulae
            const bt = flipProgress / 0.22;
            targetPitch = -Math.PI * 0.48 + Math.sin(bt * Math.PI) * 0.14;
            targetRoll = unit.flipSide * 0.14;
          } else if (flipProgress < 0.44) {
            // Supine wind-knocked-out recovery breath, rolling slightly onto hip
            const dt2 = (flipProgress - 0.22) / 0.22;
            targetPitch = -Math.PI * 0.47;
            targetRoll = unit.flipSide * (0.14 + dt2 * 0.28);
          } else if (flipProgress < 0.72) {
            // Technical Get-Up Phase 1 (Post-Up): prop onto support hand & planted foot, torso sits up!
            const pt = (flipProgress - 0.44) / 0.28;
            const sm = pt * pt * (3 - 2 * pt);
            targetPitch = THREE.MathUtils.lerp(-Math.PI * 0.47, -0.78, sm);
            targetRoll = unit.flipSide * THREE.MathUtils.lerp(0.42, 0.28, sm);
          } else {
            // Technical Get-Up Phase 2 (Hip Bridge & Leg Sweep Under): rise into crouching combat lunge!
            const st = (flipProgress - 0.72) / 0.28;
            const sm = st * st * (3 - 2 * st);
            targetPitch = THREE.MathUtils.lerp(-0.78, -0.14, sm);
            targetRoll = unit.flipSide * THREE.MathUtils.lerp(0.28, 0.04, sm);
            if (unit.flipDustTick >= 0.26) {
              unit.flipDustTick = 0;
              effects.puff(unit.group.position, 0xd6cfc2, 2, 0.14, 0.26);
            }
          }
          unit.group.rotation.x += (targetPitch - unit.group.rotation.x) * Math.min(1, 13 * simDt);
          unit.group.rotation.z += (targetRoll - unit.group.rotation.z) * Math.min(1, 12 * simDt);
          if (unit.flipTimer <= 0) {
            unit.rightingTimer = 0.36;
            effects.puff(unit.group.position, 0xd6cfc2, 3, 0.16, 0.28);
          }
        } else if (rightNow) {
          // Smooth extension from crouching combat base back upright (NO cartoon beetle hop!)
          unit.rightingTimer = Math.max(0, unit.rightingTimer - simDt);
          unit.group.rotation.x *= Math.exp(-14 * simDt);
          unit.group.rotation.z *= Math.exp(-14 * simDt);
        }
      } else if (unit.flipRecoverAir) {
        const targetZ = unit.flipSide * Math.PI * 2;
        unit.group.rotation.z += (targetZ - unit.group.rotation.z) * Math.min(1, 11 * simDt);
        unit.group.rotation.x *= Math.exp(-6 * simDt);
      } else if (unit.flipAir) {
        const targetZ = unit.flipSide * Math.PI;
        unit.group.rotation.z += (targetZ - unit.group.rotation.z) * Math.min(1, 10 * simDt);
        unit.group.rotation.x *= Math.exp(-6 * simDt);
      } else if (flipNow) {
        unit.flipTimer = Math.max(0, unit.flipTimer - simDt);
        unit.flipDustTick += simDt;
        const rockAmp = flipProgress >= 0.62 ? 0.22 + ((flipProgress - 0.62) / 0.38) * 0.4 : 0.22;
        const rockFreq = flipProgress >= 0.62 ? 19 : 14;
        unit.group.rotation.z = unit.flipSide * Math.PI + Math.sin(elapsed * rockFreq + unit.phase) * rockAmp;
        unit.group.rotation.x *= Math.exp(-10 * simDt);
        if (unit.flipDustTick >= 0.4) {
          unit.flipDustTick = 0;
          effects.puff(unit.group.position, 0xd6cfc2, 1, 0.16, 0.3);
        }
        if (unit.flipTimer <= 0) {
          unit.rightingTimer = 0.42;
          unit.vy = Math.max(unit.vy, 3.2);
        }
      } else if (rightNow) {
        unit.rightingTimer = Math.max(0, unit.rightingTimer - simDt);
        const rt = unit.rightingTimer / 0.42;
        unit.group.rotation.z = unit.flipSide * Math.PI * rt;
        unit.group.rotation.x *= Math.exp(-10 * simDt);
      } else if (unit.group.position.y > floorY + 0.05 && Math.abs(unit.airSpin) > 0.01) {
        unit.group.rotation.x += unit.airSpin * simDt;
      } else {
        unit.pitchAnim *= Math.exp(-8 * simDt);
        unit.group.rotation.x += (unit.pitchAnim - unit.group.rotation.x) * Math.min(1, 10 * simDt);
      }

      const kbx = unit.group.userData.kbx || 0, kbz = unit.group.userData.kbz || 0;
      const kbSpeed = Math.hypot(kbx, kbz);
      unit.group.position.x += kbx * simDt;
      unit.group.position.z += kbz * simDt;
      unit.group.userData.kbx = kbx * Math.exp(-5 * simDt);
      unit.group.userData.kbz = kbz * Math.exp(-5 * simDt);

      updateWingsAndHover(unit, elapsed, simDt, floorY);

      const isGrappling = unit.id === "stag_beetle" && unit.grappleTimer > 0;
      if (Array.isArray(unit.model.claws) && !isGrappling) {
        const damp = Math.exp(-9 * simDt);
        for (const claw of unit.model.claws) {
          if (claw?.rotation) {
            claw.rotation.x *= damp;
            claw.rotation.y *= damp;
          }
        }
      }

      const target = nearestEnemy(unit);
      let isMoving = false;
      const isCoiling = unit.id === "centipede" && unit.coilTimer > 0;
      const isCharging = unit.id === "rhino" && unit.chargeTimer > 0;
      const waterCap = getWaterCapability(unit.id);
      const touchingWater = !isAirborneTarget(unit) && waterNow.inWater && unit.group.position.y <= floorY + 0.18;
      unit.isSwimming = Boolean(touchingWater && waterCap === "swim" && waterNow.depth > 0.16 && !isCoiling);

      // Deep-water struggling & drowning for small ground insects (no auto-avoidance: they charge straight in & fight while treading water!)
      if (touchingWater && waterNow.isDeep && waterCap === "shallow_only") {
        unit.flipTimer = 0;
        unit.rightingTimer = 0;
        if (!unit.isDrowning) {
          unit.isDrowning = true;
          unit.drownBubbleTick = 0.05;
          if (!unit.drownBannerShown) {
            unit.drownBannerShown = true;
            effects.floatingText(unit.group.position, "ĐUỐI NƯỚC!", "#38bdf8", 0.96);
            effects.bigWaterSplashVfx(unit.group.position, waterNow.waterY, Math.max(0.85, unit.definition.radius * 1.35));
            onWaterRipple(unit.group.position.x, unit.group.position.z, 1.3);
            sfx.playWaterSplash(true);
          }
        }
      } else if (unit.isDrowning && (!waterNow.inWater || !waterNow.isDeep)) {
        unit.isDrowning = false;
        unit.drownBannerShown = false;
      }

      const flipActive = unit.flipTimer > 0;
      const rightActive = unit.rightingTimer > 0;
      const incapacitated = flipActive || rightActive || unit.flipAir || unit.flipRecoverAir || isGrappled;
      const prevX = unit.group.position.x;
      const prevZ = unit.group.position.z;
      unit.inCombatRange = false;

      if (unit.isDrowning && !incapacitated) {
        // Sinking stamina drain & frantic bubble thrashing while continuing to battle through deep water!
        unit.drownBubbleTick += simDt;
        if (unit.drownBubbleTick >= 0.28) {
          unit.drownBubbleTick = 0;
          effects.drowningBubblesVfx(unit.group.position, waterNow.waterY, unit.definition.radius);
          onWaterRipple(unit.group.position.x, unit.group.position.z, 0.95);
          sfx.playDrowningGurgle();
        }
        const drainDps = waterNow.isAbyss ? 17 : 13;
        damage(null, unit, drainDps * simDt, unit.group.position, { isDot: true });
        if (!unit.alive) continue;
      }

      if (unit.id === "bee") {
        if (target && !isAirborneTarget(target) && !incapacitated) {
          const bd = Math.hypot(target.group.position.x - unit.group.position.x, target.group.position.z - unit.group.position.z) - unit.definition.radius - target.definition.radius;
          unit.beeDiving = bd <= 2.4;
        } else {
          unit.beeDiving = false;
        }
      }

      if (unit.definition.isHuman && unit.stunTimer <= 0 && !unit.sacrificing && !incapacitated) {
        const solRes = squadCtrl.stepSoldier(unit, {
          simDt,
          elapsed,
          floorY,
          waterNow,
          endgameSpeedBoost,
          matchStale,
          nearestEnemyFn: nearestEnemy
        });
        isMoving = Boolean(solRes.isMoving);
      } else if (isCoiling) {
        if (!unit.coilTarget || !unit.coilTarget.alive) {
          releaseCoil(unit);
        } else {
          const victim = unit.coilTarget;
          unit.coilTimer -= simDt;
          unit.coilTick += simDt;
          victim.rootTimer = Math.max(victim.rootTimer, 0.25);
          unit.group.position.x += (victim.group.position.x - unit.group.position.x) * Math.min(1, 14 * simDt);
          unit.group.position.z += (victim.group.position.z - unit.group.position.z) * Math.min(1, 14 * simDt);
          unit.group.rotation.y = 0;
          if (Array.isArray(unit.model.segments)) {
            const segCount = unit.model.segments.length;
            const segSpacing = unit.model.segments[0]?.userData?.segSpacing || 0.18;
            const coilRadius = Math.max(0.54, victim.definition.radius * 0.8 + 0.14);
            const climbPerSeg = 0.026;
            const horizStep = Math.sqrt(Math.max(0.005, segSpacing * segSpacing - climbPerSeg * climbPerSeg));
            const dTheta = horizStep / coilRadius;
            const slopePitch = -Math.atan2(climbPerSeg, horizStep);
            const lerpT = Math.min(1, 18 * simDt);
            for (let idx = 0; idx < segCount; idx++) {
              const seg = unit.model.segments[idx];
              const theta = elapsed * 2.1 - idx * dTheta;
              const tx = Math.cos(theta) * coilRadius;
              const tz = Math.sin(theta) * coilRadius;
              const ty = 0.22 + (segCount - 1 - idx) * climbPerSeg;
              seg.position.x += (tx - seg.position.x) * lerpT;
              seg.position.y += (ty - seg.position.y) * lerpT;
              seg.position.z += (tz - seg.position.z) * lerpT;
              if (idx === 0) {
                seg.rotation.y = Math.atan2(-Math.cos(theta), -Math.sin(theta)) + Math.sin(elapsed * 10) * 0.25;
                seg.rotation.x = 0;
              } else {
                seg.rotation.y = Math.atan2(-Math.sin(theta), Math.cos(theta));
                seg.rotation.x = slopePitch;
              }
            }
          }
          damage(unit, victim, 24 * simDt, victim.group.position, { isDot: true });
          if (unit.coilTick >= 0.4) {
            unit.coilTick = 0;
            if (victim.alive) {
              applyPoison(victim, 8, 2.5, 0x84cc16);
              effects.centipedeCoilVenomVfx(victim.group.position, victim.definition.radius);
              effects.sparks(victim.group.position, 0x84cc16);
              const cw = getWaterInfo(victim.group.position.x, victim.group.position.z);
              if (cw.inWater) {
                effects.drowningBubblesVfx(victim.group.position, cw.waterY, victim.definition.radius * 1.15);
                effects.underwaterBubbleTrailVfx(victim.group.position, cw.waterY, victim.definition.radius, 5);
                onWaterRipple(victim.group.position.x, victim.group.position.z, 1.05);
              }
            }
          }
          if (unit.coilTimer <= 0 || !victim.alive) releaseCoil(unit);
        }
      } else if (isGrappling) {
        if (!unit.grappleTarget || !unit.grappleTarget.alive) {
          releaseGrapple(unit);
        } else {
          const victim = unit.grappleTarget;
          const duration = unit.grappleDuration || 1.25;
          unit.grappleTimer -= simDt;
          unit.grappleTick += simDt;
          const t = 1 - Math.max(0, unit.grappleTimer) / duration;
          const gripNode = unit.model.pincerGripPoint;
          const tooHeavy = unit.grappleHeavy;

          if (t < 0.18) {
            if (Array.isArray(unit.model.claws)) {
              for (const claw of unit.model.claws) {
                if (claw?.rotation) claw.rotation.y = -(claw.userData?.pinchDir || 1) * 0.46;
              }
            }
            unit.pitchAnim = 0.15;
            unit.group.rotation.x += (unit.pitchAnim - unit.group.rotation.x) * Math.min(1, 14 * simDt);
            const gFloor = computeEffectiveFloor(unit, getTerrainHeight(unit.group.position.x, unit.group.position.z), getWaterInfo(unit.group.position.x, unit.group.position.z), elapsed, simDt);
            if (unit.group.position.y < gFloor) unit.group.position.y = gFloor;
            unit.group.updateMatrixWorld(true);
            if (gripNode) gripNode.getWorldPosition(_tmpVec);
            else {
              _tmpVec.set(
                unit.group.position.x + Math.sin(unit.group.rotation.y) * (unit.definition.radius + 0.72),
                unit.group.position.y + 0.54,
                unit.group.position.z + Math.cos(unit.group.rotation.y) * (unit.definition.radius + 0.72)
              );
            }
            if (!tooHeavy) {
              const vGround = getTerrainHeight(_tmpVec.x, _tmpVec.z);
              const targetY = Math.max(vGround + 0.22, _tmpVec.y - victim.bodyHalfHeight * 0.45);
              victim.group.position.x += (_tmpVec.x - victim.group.position.x) * Math.min(1, 18 * simDt);
              victim.group.position.z += (_tmpVec.z - victim.group.position.z) * Math.min(1, 18 * simDt);
              victim.group.position.y += (targetY - victim.group.position.y) * Math.min(1, 16 * simDt);
              victim.vy = 0;
            }
          } else if (t < 0.84) {
            const liftT = (t - 0.18) / 0.66;
            const clampAngle = THREE.MathUtils.clamp(0.46 - victim.definition.radius * 0.14, 0.22, 0.46) + Math.sin(elapsed * 24) * 0.05;
            if (Array.isArray(unit.model.claws)) {
              for (const claw of unit.model.claws) {
                if (claw?.rotation) claw.rotation.y = (claw.userData?.pinchDir || 1) * clampAngle;
              }
            }
            unit.pitchAnim = tooHeavy ? -0.18 * Math.sin(liftT * Math.PI) : -0.78 * Math.sin(liftT * Math.PI * 0.5);
            unit.group.rotation.x += (unit.pitchAnim - unit.group.rotation.x) * Math.min(1, 14 * simDt);
            const gFloor = computeEffectiveFloor(unit, getTerrainHeight(unit.group.position.x, unit.group.position.z), getWaterInfo(unit.group.position.x, unit.group.position.z), elapsed, simDt);
            if (unit.group.position.y < gFloor) unit.group.position.y = gFloor;
            unit.group.updateMatrixWorld(true);
            if (gripNode) gripNode.getWorldPosition(_tmpVec);
            else {
              _tmpVec.set(
                unit.group.position.x + Math.sin(unit.group.rotation.y) * (unit.definition.radius + 0.72),
                unit.group.position.y + 0.54 + liftT * 0.6,
                unit.group.position.z + Math.cos(unit.group.rotation.y) * (unit.definition.radius + 0.72)
              );
            }
            const shakeX = Math.sin(elapsed * 32) * 0.04;
            const shakeZ = Math.cos(elapsed * 28) * 0.04;
            if (tooHeavy) {
              const fwdX = Math.sin(unit.group.rotation.y);
              const fwdZ = Math.cos(unit.group.rotation.y);
              const lockDist = unit.definition.radius + victim.definition.radius + 0.25;
              victim.group.position.x += (unit.group.position.x + fwdX * lockDist + shakeX - victim.group.position.x) * Math.min(1, 14 * simDt);
              victim.group.position.z += (unit.group.position.z + fwdZ * lockDist + shakeZ - victim.group.position.z) * Math.min(1, 14 * simDt);
              const vFloor = getTerrainHeight(victim.group.position.x, victim.group.position.z) + computeFloorOffset(victim);
              victim.group.position.y = vFloor + 0.12 * Math.sin(liftT * Math.PI);
              victim.vy = 0;
            } else {
              const vGround = getTerrainHeight(_tmpVec.x, _tmpVec.z);
              const targetY = Math.max(vGround + 0.22, _tmpVec.y - victim.bodyHalfHeight * 0.42);
              victim.group.position.set(_tmpVec.x + shakeX, targetY, _tmpVec.z + shakeZ);
              victim.vy = 0;
            }
            victim.armorShredTimer = Math.max(victim.armorShredTimer, 5.0);
            damage(unit, victim, 26 * simDt, unit.group.position, { isDot: true });
            if (unit.grappleTick >= 0.28) {
              unit.grappleTick = 0;
              if (victim.alive) {
                effects.stagArmorBreakVfx(victim.group.position);
                sfx.playArmorClang();
                const gw = getWaterInfo(victim.group.position.x, victim.group.position.z);
                if (gw.inWater) {
                  // Water streams dripping off lifted victim back down onto the lake surface!
                  effects.waterDripVfx(victim.group.position, victim.definition.radius * 1.2);
                  effects.waterRippleVfx(victim.group.position.x, victim.group.position.z, gw.waterY, 1.35);
                }
              }
            }
            if (!victim.alive) releaseGrapple(unit);
          } else {
            if (Array.isArray(unit.model.claws)) {
              for (const claw of unit.model.claws) {
                if (claw?.rotation) claw.rotation.y = -(claw.userData?.pinchDir || 1) * 0.45;
              }
            }
            unit.pitchAnim = tooHeavy ? -0.35 : -0.92;
            const aliveVictim = victim.alive;
            releaseGrapple(unit);
            if (aliveVictim) {
              damage(unit, victim, 38, unit.group.position);
              if (victim.alive) {
                if (tooHeavy) {
                  victim.stunTimer = Math.max(victim.stunTimer, 0.7);
                  effects.armorClangVfx(victim.group.position);
                } else {
                  triggerFlipLaunch(victim, 5.4, 2.2);
                  effects.stagSlamVfx(victim.group.position);
                }
                onShake(0.32);
                hitstopTimer = Math.max(hitstopTimer, 0.026);
              }
            }
          }
        }
      } else if (isCharging) {
        unit.chargeTimer -= simDt;
        isMoving = true;
        unit.pitchAnim = 0.32;
        unit.group.rotation.y = Math.atan2(unit.chargeDirX, unit.chargeDirZ);
        const chargeSpeed = unit.definition.moveSpeed * 2.3;
        unit.group.position.x += unit.chargeDirX * chargeSpeed * simDt;
        unit.group.position.z += unit.chargeDirZ * chargeSpeed * simDt;
        if (Math.random() < simDt * 16) effects.rhinoChargeDustVfx(unit.group.position, unit.chargeDirX, unit.chargeDirZ);
        for (const victim of units) {
          if (!victim.alive || victim.team === unit.team || !canMeleeHitTarget(unit, victim)) continue;
          if (unit.chargeHitSet && unit.chargeHitSet.has(victim)) continue;
          const vdx = victim.group.position.x - unit.group.position.x;
          const vdz = victim.group.position.z - unit.group.position.z;
          const vdist = Math.hypot(vdx, vdz);
          const ved = vdist - unit.definition.radius - victim.definition.radius;
          if (ved <= 0.7) {
            if (unit.chargeHitSet) unit.chargeHitSet.add(victim);
            const vnx = vdist > 1e-5 ? vdx / vdist : unit.chargeDirX;
            const vnz = vdist > 1e-5 ? vdz / vdist : unit.chargeDirZ;
            unit.pitchAnim = -0.52;
            const wasInv = victim.flipAir || victim.flipTimer > 0;
            damage(unit, victim, unit.definition.damage * 1.15, unit.group.position, { skipKnockback: true, silent: true });
            if (victim.alive) {
              const chargeImpulse = 30 / Math.pow(victim.definition.mass, 0.72);
              victim.group.userData.kbx = (victim.group.userData.kbx || 0) + vnx * chargeImpulse;
              victim.group.userData.kbz = (victim.group.userData.kbz || 0) + vnz * chargeImpulse;
              const vyBoost = Math.min(14.5, 13.5 / Math.pow(victim.definition.mass, 0.45));
              triggerFlipLaunch(victim, vyBoost, 2.5, { fromRhino: true });
              if (!wasInv) {
                effects.rhinoLaunchVfx(victim.group.position);
                effects.floatingText(victim.group.position, "HẤT TUNG!", "#fde047", 1.02);
              }
            }
            sfx.playRhinoLaunch();
            onShake(0.48);
            hitstopTimer = Math.max(hitstopTimer, 0.036);
          }
        }
        if (unit.chargeTimer <= 0) unit.chargeHitSet = null;
      } else if (unit.id === "grasshopper" && unit.jumpWindup > 0 && !incapacitated) {
        unit.jumpWindup -= simDt;
        unit.pitchAnim = -0.18;
        const jt = unit.jumpTarget && unit.jumpTarget.alive ? unit.jumpTarget : target;
        if (jt) {
          const jdx = jt.group.position.x - unit.group.position.x;
          const jdz = jt.group.position.z - unit.group.position.z;
          unit.group.rotation.y = Math.atan2(jdx, jdz);
          if (jt.id === "butterfly" && jt.evadeCooldown <= 0 && unit.jumpWindup < 0.08) {
            jt.evadeCooldown = 2.6;
            const side = Math.random() < 0.5 ? 1 : -1;
            const d = Math.hypot(jdx, jdz) || 1;
            jt.group.userData.kbx = (jt.group.userData.kbx || 0) - (jdz / d) * 5.2 * side;
            jt.group.userData.kbz = (jt.group.userData.kbz || 0) + (jdx / d) * 5.2 * side;
          }
        }
        if (unit.jumpWindup <= 0) {
          let jnx = Math.sin(unit.group.rotation.y);
          let jnz = Math.cos(unit.group.rotation.y);
          let jdist = 4.0;
          const isVault = Boolean(unit.vaultGoal);
          const isAntiAir = !isVault && Boolean(jt && isAirborneTarget(jt));
          if (isVault) {
            jdist = unit.vaultGoal.clearDist;
          } else if (jt) {
            const jdx = jt.group.position.x - unit.group.position.x;
            const jdz = jt.group.position.z - unit.group.position.z;
            jdist = Math.hypot(jdx, jdz) || 1;
            jnx = jdx / jdist;
            jnz = jdz / jdist;
          }
          const horizSpeed = THREE.MathUtils.clamp(jdist * 1.5, 4.4, 13.5);
          unit.jumpVx = jnx * horizSpeed;
          unit.jumpVz = jnz * horizSpeed;
          unit.vy = isAntiAir ? 12.6 : isVault ? Math.max(8.8, unit.vaultGoal.height * 7.8) : 7.8;
          unit.wasAirborne = true;
          unit.jumpAirActive = isAntiAir;
          unit.vaultAirActive = !isAntiAir;
          unit.vaultGoal = null;
          unit.jumpCooldown = isAntiAir ? 2.0 : isVault ? 2.6 : 3.8;
          unit.pitchAnim = -0.45;
          sfx.playSpringJump();
          sfx.playWingFlap();
          effects.grasshopperLeapVfx(unit.group.position, jnx, jnz);
        }
      } else if (unit.id === "grasshopper" && (unit.jumpAirActive || unit.vaultAirActive) && !incapacitated) {
        unit.group.position.x += unit.jumpVx * simDt;
        unit.group.position.z += unit.jumpVz * simDt;
        unit.group.rotation.y = Math.atan2(unit.jumpVx, unit.jumpVz);
        if (unit.jumpAirActive && unit.group.position.y >= groundY + 0.45) {
          for (const victim of units) {
            if (!victim.alive || victim.team === unit.team || !isFlyingUnit(victim)) continue;
            const vdx = victim.group.position.x - unit.group.position.x;
            const vdz = victim.group.position.z - unit.group.position.z;
            const vdist = Math.hypot(vdx, vdz);
            if (vdist <= unit.definition.radius + victim.definition.radius + 1.15) {
              const vnx = vdist > 1e-5 ? vdx / vdist : Math.sin(unit.group.rotation.y);
              const vnz = vdist > 1e-5 ? vdz / vdist : Math.cos(unit.group.rotation.y);
              sfx.playKick(false);
              damage(unit, victim, unit.definition.damage * 1.35, unit.group.position, { skipKnockback: true, silent: true });
              if (victim.alive) {
                triggerFlipLaunch(victim, 0, 1.45);
                victim.vy = -5.5;
                victim.group.userData.kbx = (victim.group.userData.kbx || 0) + vnx * 6.0;
                victim.group.userData.kbz = (victim.group.userData.kbz || 0) + vnz * 6.0;
              }
              effects.grasshopperKickVfx(victim.group.position, vnx, vnz, true);
              effects.floatingText(victim.group.position, "CHẶN BAY!", "#bef264", 0.96);
              onShake(0.28);
              hitstopTimer = Math.max(hitstopTimer, 0.028);
              unit.kickAnimTimer = 0.38;
              unit.jumpAirActive = false;
              break;
            }
          }
        }
      } else if (target && unit.stunTimer <= 0 && !unit.sacrificing && !incapacitated) {
        // Trigger crisp alert perk animation when acquiring a brand-new target!
        if (unit.lastTarget !== target) {
          unit.lastTarget = target;
          unit.alertTimer = 0.22;
          unit.lastTargetDist = Infinity;
          unit.noProgressTimer = 0;
        }
        const dx = target.group.position.x - unit.group.position.x;
        const dz = target.group.position.z - unit.group.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        const nx = dx / dist;
        const nz = dz / dist;
        const edgeDistance = dist - unit.definition.radius - target.definition.radius;
        const surfNow = getSurfaceEffect(unit.group.position.x, unit.group.position.z);
        const inWaterGround = !isAirborneTarget(unit) && waterNow.inWater && unit.group.position.y <= floorY + 0.18;
        const waterSlow = !inWaterGround
          ? 1
          : unit.isDrowning
            ? (unit.id === "cockroach" ? 0.46 : 0.36)
            : unit.isSwimming
              ? 0.88
              : waterCap === "raft"
                ? (unit.id === "spider" ? 0.76 : 0.66)
                : waterNow.isAbyss
                  ? (unit.id === "rhino" ? 0.56 : unit.id === "stag_beetle" ? 0.5 : 0.48)
                  : waterNow.isDeep
                    ? (unit.id === "rhino" ? 0.66 : unit.id === "stag_beetle" ? 0.58 : 0.55)
                    : (unit.id === "rhino" ? 0.82 : 0.68);
        const surfaceMoveMult = isAirborneTarget(unit) ? 1.0 : surfNow.moveMult;
        if (unit.model.slowIndicator) {
          unit.model.slowIndicator.visible = unit.slowTimer > 0 || unit.rootTimer > 0 || (!isAirborneTarget(unit) && surfNow.sticky);
        }
        const flutterSlow = unit.id === "butterfly" && unit.lowFlutterTimer > 0 ? 0.42 : 1.0;
        const moveMult = unit.speedMultiplier * waterSlow * surfaceMoveMult * flutterSlow * endgameSpeedBoost * (unit.hasteTimer > 0 ? unit.hasteMultiplier : 1);
        const isRooted = unit.rootTimer > 0;
        const targetAirborne = isAirborneTarget(target);
        const canMeleeNow = canMeleeHitTarget(unit, target);

        // Insect Surprise Elephant-Grass Ambush: burst explosively out of tall elephant grass when prey approaches!
        if (unit.grassAmbushReady && unit.inElephantGrass && !isRooted && !targetAirborne && edgeDistance <= (unit.id === "ant" ? 5.6 : 7.8)) {
          unit.grassAmbushReady = false;
          unit.revealTimer = 3.2;
          unit.ambushBonusTimer = 2.6;
          unit.hasteTimer = Math.max(unit.hasteTimer, 1.85);
          unit.hasteMultiplier = Math.max(unit.hasteMultiplier, 1.44);
          unit.group.userData.kbx = (unit.group.userData.kbx || 0) + nx * 6.8;
          unit.group.userData.kbz = (unit.group.userData.kbz || 0) + nz * 6.8;
          unit.group.rotation.y = Math.atan2(dx, dz);
          effects.grassAmbushBurstVfx(unit.group.position, nx, nz);
          sfx.playGrassRustle();
          effects.floatingText(unit.group.position, "TẬP KÍCH TỪ CỎ VOI!", "#bef264", 0.94);
          squadCtrl.addDangerZone(unit, target.group.position, 2.5, nx, nz, false, 0.72, elapsed);
        }

        // Anti-stall & unstick monitor: if unable to close distance to target for >1.6s, flip detour side or switch targets!
        if (edgeDistance > unit.definition.range && !isRooted) {
          if (dist < unit.lastTargetDist - 0.18) {
            unit.lastTargetDist = dist;
            unit.noProgressTimer = Math.max(0, unit.noProgressTimer - simDt * 1.5);
          } else {
            unit.noProgressTimer += simDt;
            if (unit.noProgressTimer >= 1.55) {
              unit.avoidSide = -(unit.avoidSide || 1);
              unit.avoidLockTimer = 1.1;
              unit.unstickCount++;
              // Small lateral sidestep nudge to break stubborn rock/log corners
              unit.group.position.x += (-nz * unit.avoidSide) * 0.24;
              unit.group.position.z += (nx * unit.avoidSide) * 0.24;
              if (unit.noProgressTimer >= 2.75) {
                unit.ignoreTarget = target;
                unit.ignoreTargetTimer = 2.6;
                unit.noProgressTimer = 0;
                unit.lastTargetDist = Infinity;
              } else {
                unit.noProgressTimer = 0.7;
                unit.lastTargetDist = dist;
              }
            }
          }
        } else {
          unit.noProgressTimer = 0;
          unit.lastTargetDist = dist;
        }

        if (unit.id === "grasshopper" && targetAirborne && unit.jumpCooldown <= 0 && !isRooted && unit.group.position.y <= floorY + 0.12 && edgeDistance <= 6.8) {
          unit.jumpWindup = 0.18;
          unit.jumpTarget = target;
          unit.group.rotation.y = Math.atan2(dx, dz);
        } else if (unit.id === "grasshopper" && !targetAirborne && target.definition.isRanged && unit.jumpCooldown <= 0 && !isRooted && unit.group.position.y <= floorY + 0.12 && edgeDistance >= 4.2 && edgeDistance <= 7.2) {
          // Tactical ground leap to close distance on ranged kiting insects!
          unit.jumpWindup = 0.18;
          unit.jumpTarget = target;
          unit.group.rotation.y = Math.atan2(dx, dz);
          squadCtrl.addDangerZone(unit, target.group.position, 2.6, nx, nz, false, 0.72, elapsed);
        } else if (unit.id === "rhino" && !targetAirborne && unit.chargeCooldown <= 0 && !isRooted && edgeDistance >= 3.2 && edgeDistance <= 8.5) {
          unit.chargeTimer = 1.05;
          unit.chargeCooldown = 6.2;
          unit.chargeDirX = nx;
          unit.chargeDirZ = nz;
          unit.chargeHitSet = new Set();
          unit.group.rotation.y = Math.atan2(dx, dz);
          effects.puff(unit.group.position, 0xe7d8b9, 5, 0.3, 0.42);
          squadCtrl.addDangerZone(unit, unit.group.position, 2.8, nx, nz, true, 0.95, elapsed);
        } else if (unit.id === "stag_beetle" && !targetAirborne && unit.grappleCooldown <= 0 && !isRooted && edgeDistance <= 2.0 && target.alive && !target.constrictedBy && !target.grappledBy && !target.flipAir && !target.flipRecoverAir && target.flipTimer <= 0) {
          unit.grappleTimer = unit.grappleDuration || 1.25;
          unit.grappleCooldown = 5.6;
          unit.grappleTarget = target;
          unit.grappleTick = 0;
          unit.grappleHeavy = target.definition.mass > unit.definition.mass * 1.25;
          target.grappledBy = unit;
          if (target.sq) target.sq.burstRemaining = 0;
          releaseCoil(target);
          unit.group.rotation.y = Math.atan2(dx, dz);
          sfx.playPinchClamp();
          effects.stagPinchVfx(target.group.position, unit.group.rotation.y);
          effects.floatingText(target.group.position, unit.grappleHeavy ? "GIẰNG CO!" : "KẸP CHẶT!", "#fbbf24", 0.92);
        } else if (unit.id === "spider" && unit.webCooldown <= 0 && !isRooted && unit.group.position.y <= floorY + 0.1 && edgeDistance >= 1.8 && edgeDistance <= 8.5) {
          unit.rearAimTimer = 0.42;
          unit.webCooldown = 4.2;
          unit.pitchAnim = 0.22;
          unit.group.rotation.y = Math.atan2(-dx, -dz);
          const origin = unit.group.position.clone();
          origin.x += nx * 0.8;
          origin.z += nz * 0.8;
          origin.y += 0.45;
          const dest = target.group.position.clone();
          dest.y += 0.35 + (target.model.hoverHeight || 0);
          sfx.playWebZip();
          squadCtrl.addDangerZone(unit, target.group.position, 2.1, nx, nz, false, 0.65, elapsed);
          effects.silkLine(origin, dest, 0.32);
          effects.puff(origin, 0xf8fafc, 3, 0.14, 0.25);
          const webTarget = target;
          effects.launch("spider_web", origin, dest, () => {
            if (webTarget && webTarget.alive) {
              webTarget.rootTimer = Math.max(webTarget.rootTimer, 2.2);
              if (webTarget.model.slowIndicator) webTarget.model.slowIndicator.visible = true;
              effects.webNet(webTarget.group, webTarget.definition.radius, 2.2);
              effects.puff(webTarget.group.position, 0xf8fafc, 4, 0.22, 0.35);
              effects.floatingText(webTarget.group.position, "TRÓI TƠ!", "#f8fafc", 0.88);
            }
          });
        } else if (unit.id === "spider" && unit.rearAimTimer > 0) {
          unit.group.rotation.y = Math.atan2(-dx, -dz);
        } else if (unit.id === "centipede" && !targetAirborne && unit.coilCooldown <= 0 && unit.group.position.y <= floorY + 0.15 && edgeDistance <= 1.85 && target.alive && !target.constrictedBy && !target.grappledBy) {
          unit.coilTimer = 2.8;
          unit.coilCooldown = 6.8;
          unit.coilTarget = target;
          unit.coilTick = 0;
          target.constrictedBy = unit;
          if (target.sq) target.sq.burstRemaining = 0;
          target.rootTimer = Math.max(target.rootTimer, 2.8);
          effects.puff(target.group.position, 0x84cc16, 4, 0.24, 0.38);
          effects.floatingText(target.group.position, "QUẤN ĐỘC!", "#a3e635", 0.94);
        } else if (unit.id === "spider" && !targetAirborne && unit.pounceCooldown <= 0 && !isRooted && unit.group.position.y <= floorY + 0.1 && edgeDistance >= 2.0 && edgeDistance <= 5.6) {
          unit.vy = 5.6;
          unit.wasAirborne = true;
          unit.pounceBonus = true;
          unit.pounceCooldown = 3.6;
          unit.group.userData.kbx = (unit.group.userData.kbx || 0) + nx * 11;
          unit.group.userData.kbz = (unit.group.userData.kbz || 0) + nz * 11;
          unit.group.rotation.y = Math.atan2(dx, dz);
          sfx.playSpringJump();
          squadCtrl.addDangerZone(unit, target.group.position, 2.2, nx, nz, false, 0.6, elapsed);
          effects.puff(unit.group.position, 0x9c968d, 3, 0.18, 0.3);
        } else if (edgeDistance > unit.definition.range) {
          if (!isRooted) {
            // Grasshopper & Spider smart obstacle/puddle vaulting!
            const canVault = !isAirborneTarget(unit) && unit.group.position.y <= floorY + 0.14;
            const vaultObj = canVault && (unit.id === "grasshopper" || unit.id === "spider") ? findVaultTargetAhead(unit, nx, nz) : null;
            if (vaultObj && unit.id === "grasshopper" && unit.jumpCooldown <= 0) {
              unit.jumpWindup = 0.14;
              unit.jumpTarget = null;
              unit.vaultGoal = vaultObj;
              unit.group.rotation.y = Math.atan2(dx, dz);
            } else if (vaultObj && unit.id === "spider" && unit.pounceCooldown <= 0) {
              unit.vy = Math.max(7.6, vaultObj.height * 7.2);
              unit.wasAirborne = true;
              unit.pounceCooldown = 2.8;
              unit.group.userData.kbx = (unit.group.userData.kbx || 0) + nx * 10.5;
              unit.group.userData.kbz = (unit.group.userData.kbz || 0) + nz * 10.5;
              unit.group.rotation.y = Math.atan2(dx, dz);
              sfx.playSpringJump();
              effects.puff(unit.group.position, 0x9c968d, 3, 0.2, 0.32);
            } else {
              isMoving = true;
              // Smart tangential avoidance around solid boulders & fallen logs ONLY (lakes are never auto-avoided!)
              let steer = computeFlankSteer(unit, target, units, nx, nz);
              if (!isAirborneTarget(unit)) {
                steer += computeObstacleAvoidSteer(unit, nx, nz);
              }
              if (unit.id === "cockroach" && edgeDistance > 2.2) {
                steer += Math.sin(elapsed * 5.2 + unit.phase) * 0.36;
              }
              const sx = nx - nz * steer;
              const sz = nz + nx * steer;
              const sl = Math.hypot(sx, sz) || 1;
              const mx = sx / sl;
              const mz = sz / sl;
              unit.group.rotation.y = unit.rearAimTimer > 0 && unit.id === "bombardier" ? Math.atan2(-dx, -dz) : Math.atan2(mx, mz);
              unit.group.position.x += mx * unit.definition.moveSpeed * moveMult * simDt;
              unit.group.position.z += mz * unit.definition.moveSpeed * moveMult * simDt;
            }
          } else {
            unit.group.rotation.y = Math.atan2(dx, dz);
          }
        } else {
          unit.inCombatRange = true;
          const kiteDist = (matchStale > 4.0 || unit.lowFlutterTimer > 0) ? 0 : (unit.id === "acid_ant" ? 3.2 : unit.id === "bombardier" ? 3.0 : unit.id === "butterfly" ? 3.4 : 0);
          if (!isRooted && unit.cooldown > 0 && kiteDist > 0 && dist < kiteDist) {
            isMoving = true;
            const kiteSpeed = unit.id === "butterfly" ? 0.75 : 0.65;
            unit.group.rotation.y = Math.atan2(-dx, -dz);
            unit.group.position.x -= nx * unit.definition.moveSpeed * moveMult * kiteSpeed * simDt;
            unit.group.position.z -= nz * unit.definition.moveSpeed * moveMult * kiteSpeed * simDt;
          } else {
            if (unit.rearAimTimer > 0 && unit.id === "bombardier") unit.group.rotation.y = Math.atan2(-dx, -dz);
            else unit.group.rotation.y = Math.atan2(dx, dz);
            if (!unit.definition.isRanged && !canMeleeNow) {
              unit.pitchAnim = -0.32;
            } else if (unit.cooldown <= 0 && unit.group.position.y <= floorY + 0.2) {
              attack(unit, target);
            }
          }
        }
      }

      // Live water wake kinematics, species-tailored water SFX, Centipede snake-swim trails,
      // wet glossy sheen, dripping droplets & lingering wet grass tracks after stepping ashore!
      const inWaterGrounded = !isAirborneTarget(unit) && waterNow.inWater && unit.group.position.y <= floorY + 0.18;
      const stepDx = unit.group.position.x - prevX;
      const stepDz = unit.group.position.z - prevZ;
      const stepDist = Math.hypot(stepDx, stepDz);
      const stepSpd = stepDist / Math.max(1e-4, simDt);
      if (stepDist > 1e-4) {
        unit.waterDirX = stepDx / stepDist;
        unit.waterDirZ = stepDz / stepDist;
      } else {
        unit.waterDirX = Math.sin(unit.group.rotation.y);
        unit.waterDirZ = Math.cos(unit.group.rotation.y);
      }
      unit.waterMoveSpeed = inWaterGrounded ? (unit.isDrowning ? 2.6 : stepSpd) : 0;

      if (inWaterGrounded) {
        if (!unit.wasInWater) {
          onWaterRipple(unit.group.position.x, unit.group.position.z, 0.95);
        }
        unit.wasInWater = true;
        unit.wetTimer = 3.2;
        const stealthSubmerged = Boolean(unit.sq?.waterSubmerged && !isMoving && kbSpeed < 0.5);
        const activelyMovingInWater = !stealthSubmerged && (isMoving || kbSpeed > 1.0 || stepDist > 0.015);
        if (activelyMovingInWater && !unit.isDrowning) {
          unit.wakeTick += simDt;
          if (unit.isSwimming) {
            // Centipede water-snake S-wave trail + surface bubbles!
            if (unit.wakeTick >= 0.15) {
              unit.wakeTick = 0;
              effects.snakeSwimWakeVfx(
                unit.group.position,
                unit.waterDirX,
                unit.waterDirZ,
                elapsed * 9.2 + unit.phase,
                waterNow.waterY
              );
              onWaterRipple(unit.group.position.x, unit.group.position.z, 0.72);
            }
          } else if (unit.wakeTick >= 0.15) {
            unit.wakeTick = 0;
            effects.waterWakeVfx(
              unit.group.position.x,
              unit.group.position.z,
              unit.waterDirX,
              unit.waterDirZ,
              waterNow.waterY,
              unit.definition.radius
            );
          }

          // Directional sideways footstep splashes + rhythmic water-kick spray for Grasshopper!
          unit.waterSplashTick += simDt;
          const isHeavyWader = unit.id === "rhino" || unit.id === "stag_beetle";
          const wadeGap = isHeavyWader ? 0.3 : 0.25;
          if (unit.waterSplashTick >= wadeGap) {
            unit.waterSplashTick = 0;
            effects.waterRippleVfx(unit.group.position.x, unit.group.position.z, waterNow.waterY, unit.definition.radius * 1.5);
            effects.strideSplashVfx(
              unit.group.position,
              unit.waterDirX,
              unit.waterDirZ,
              waterNow.waterY,
              unit.definition.radius,
              isHeavyWader || unit.id === "grasshopper"
            );
            const wadeSize = unit.isSwimming ? "swim" : isHeavyWader ? "heavy" : "small";
            sfx.playWaterWade(wadeSize);
          }

          // Underwater rising air bubble trails in deep/abyssal lake water!
          if (waterNow.isDeep) {
            unit.bubbleTrailTick += simDt;
            if (unit.bubbleTrailTick >= (isHeavyWader ? 0.24 : 0.34)) {
              unit.bubbleTrailTick = 0;
              effects.underwaterBubbleTrailVfx(
                unit.group.position,
                waterNow.waterY,
                unit.definition.radius,
                isHeavyWader ? 5 : 3
              );
            }
          } else {
            // Subtle stirred sandy silt under feet in shallow water!
            unit.siltTick += simDt;
            if (unit.siltTick >= 0.42) {
              unit.siltTick = 0;
              effects.underwaterSiltVfx(unit.group.position, waterNow.waterY, unit.definition.radius);
            }
          }
        }
      } else {
        if (unit.wasInWater) {
          unit.wasInWater = false;
          unit.wetTimer = Math.max(unit.wetTimer, 3.2);
          unit.wetDripTick = 0.08;
          unit.wetTrackTick = 0.06;
        }
        if (unit.wetTimer > 0) {
          unit.wetTimer = Math.max(0, unit.wetTimer - simDt);
          unit.wetDripTick += simDt;
          if (unit.wetDripTick >= 0.22) {
            unit.wetDripTick = 0;
            effects.waterDripVfx(unit.group.position, unit.definition.radius);
          }
          // Medium & large insects leave dark damp trail patches on dry grass as they climb out!
          if (unit.definition.radius >= 0.65 && stepDist > 0.015) {
            unit.wetTrackTick += simDt;
            if (unit.wetTrackTick >= 0.24) {
              unit.wetTrackTick = 0;
              effects.wetFootprintVfx(unit.group.position, unit.group.rotation.y, unit.definition.radius);
            }
          }
        }
      }

      if (unit.definition.isHuman) {
        const camDist = camera ? camera.position.distanceTo(unit.group.position) : 60;
        updateSoldierPose(unit, {
          elapsed,
          simDt,
          groundY,
          floorY,
          isMoving,
          isFlipped: flipNow,
          isRighting: rightNow,
          flipProgress,
          rightProgress,
          incapacitated,
          isDrowning: unit.isDrowning,
          inDeepWater: Boolean(inWaterGrounded && waterNow.isDeep),
          cameraDist: camDist,
          prevX,
          prevZ
        });
      } else {
        updateLegsAndBodyPose(unit, {
          elapsed,
          simDt,
          groundY,
          floorY,
          isMoving,
          isCoiling,
          isGrappling,
          isGrappled,
          isFlipped: flipNow,
          isRighting: rightNow,
          flipProgress,
          incapacitated,
          isDrowning: unit.isDrowning,
          isSwimming: unit.isSwimming,
          inDeepWater: Boolean(inWaterGrounded && waterNow.isDeep),
          prevX,
          prevZ,
          kbSpeed
        });
      }

      if (unit.lungeElapsed > 0) {
        const dt = Math.min(simDt, unit.lungeElapsed);
        const canAdvance = !target ||
          Math.hypot(target.group.position.x - unit.group.position.x, target.group.position.z - unit.group.position.z) >
          unit.definition.radius + target.definition.radius + 0.1;
        if (canAdvance) {
          unit.group.position.addScaledVector(unit.lungeDirection, (unit.id === "mantis" ? 4.2 : 1.9) * dt);
        }
        unit.lungeElapsed -= dt;
      }

      // Slide cleanly off solid rocks & logs only (no deep-water boundary blocking!)
      resolveObstacleCollision(unit, simDt, isAirborneTarget(unit));

      if (!isGrappled) {
        const fGround = getTerrainHeight(unit.group.position.x, unit.group.position.z);
        const fWater = getWaterInfo(unit.group.position.x, unit.group.position.z);
        const finalFloor = computeEffectiveFloor(unit, fGround, fWater, elapsed, 0);
        if (unit.group.position.y < finalFloor) unit.group.position.y = finalFloor;
      }
      clampUnit(unit);
    }

    effects.step(simDt);
    updateCoverObstacleHighlights(camera);
    updateDebugOverlays();
    separateUnits(units, simDt);
    for (const unit of units) {
      if (!unit.alive) continue;
      resolveObstacleCollision(unit, simDt, isAirborneTarget(unit));
      const fGround = getTerrainHeight(unit.group.position.x, unit.group.position.z);
      const fWater = getWaterInfo(unit.group.position.x, unit.group.position.z);
      const fY = computeEffectiveFloor(unit, fGround, fWater, elapsed, 0);
      if (!unit.grappledBy && unit.group.position.y < fY) unit.group.position.y = fY;
      clampUnit(unit);
    }
    checkEnd();
    return result;
  }

  function startBattle() {
    if (units.filter((u) => u.alive).every((u) => u.team === "blue") || units.filter((u) => u.alive).every((u) => u.team === "red")) {
      result = "draw"; endReason = "Thiếu một phe tham chiến"; onEnd(result); return result;
    }
    elapsed = 0; result = null; endReason = ""; running = true; hitstopTimer = 0; lastMatchDamageTime = 0;
    stats.kills.blue = 0; stats.kills.red = 0;
    stats.damage.blue = 0; stats.damage.red = 0;
    stats.recentImpacts.length = 0;
    for (const unit of units) {
      unit.cooldown = 0;
      unit.markedTimer = 0;
      unit.noProgressTimer = 0;
      unit.lastTargetDist = Infinity;
      unit.ignoreTarget = null;
      unit.ignoreTargetTimer = 0;
      unit.unstickCount = 0;
    }
    squadCtrl.resetAll();
    return null;
  }

  function resetBattle() {
    clearDynamic();
    effects.clear();
    result = null; endReason = ""; elapsed = 0; running = false; hitstopTimer = 0; lastMatchDamageTime = 0;
    stats.kills.blue = 0; stats.kills.red = 0;
    stats.damage.blue = 0; stats.damage.red = 0;
    stats.recentImpacts.length = 0;
    for (const unit of [...units]) {
      restoreFlash(unit);
      unit.coilTarget = null;
      unit.constrictedBy = null;
      unit.grappleTarget = null;
      unit.grappledBy = null;
      unit.grappleHeavy = false;
      unit.chargeHitSet = null;
      unit.group.position.copy(unit.spawnPosition);
      unit.group.rotation.copy(unit.baseRotation);
      unit.group.scale.copy(unit.baseScale);
      if (Array.isArray(unit.model.segments)) {
        for (const seg of unit.model.segments) {
          const base = seg.userData?.basePos;
          if (base) {
            seg.position.set(base.x, base.y, base.z);
            seg.rotation.y = base.restYaw || 0;
          } else {
            seg.rotation.y = 0;
          }
          seg.rotation.x = 0;
        }
      }
      for (const leg of unit.model.legs) {
        leg.rotation.x = 0;
        leg.rotation.y = 0;
        leg.rotation.z = 0;
        if (leg.userData?.kneePivot) {
          leg.userData.kneePivot.rotation.x = 0;
          leg.userData.kneePivot.rotation.z = 0;
        }
      }
      if (Array.isArray(unit.model.wings) && unit.model.foldedWings) {
        for (const w of unit.model.wings) {
          const side = w.userData?.side || 1;
          w.rotation.y = side * 0.04;
          w.rotation.z = side * 0.06;
        }
      }
      if (unit.model.contactShadow) {
        unit.model.contactShadow.visible = true;
        unit.model.contactShadow.position.y = 0.014;
      }
      unit.hp = unit.maxHp; unit.cooldown = 0; unit.vy = 0; unit.slowTimer = 0; unit.speedMultiplier = 1;
      unit.hitFlashCooldown = 0; unit.hitRecoil = 0; unit.hitTilt = 0;
      unit.hitStaggerTimer = 0; unit.hitTier = 0; unit.hitStyle = "heavy_stumble"; unit.hitDirLocalX = 0; unit.hitDirLocalZ = 1;
      unit.gustAnimTimer = 0; unit.lowFlutterTimer = 0; unit.gustFatigueCount = 0; unit.markedTimer = 0;
      unit.targetGlowTimer = 0; unit.alertTimer = 0; unit.lastTarget = null;
      unit.noProgressTimer = 0; unit.lastTargetDist = Infinity; unit.ignoreTarget = null; unit.ignoreTargetTimer = 0; unit.unstickCount = 0;
      if (unit.model.teamRing) unit.model.teamRing.visible = true;
      if (unit.model.highlightRing) unit.model.highlightRing.visible = false;
      if (unit.model.coverArc) unit.model.coverArc.visible = false;
      if (unit.model.alertChevron) unit.model.alertChevron.visible = false;
      if (unit.model.handMagMesh) unit.model.handMagMesh.visible = false;
      if (unit.model.medBeaconMesh) unit.model.medBeaconMesh.visible = false;
      if (unit.model.handGrenadeMesh) unit.model.handGrenadeMesh.visible = false;
      if (unit.model.aimLaserMesh) unit.model.aimLaserMesh.visible = false;
      if (unit.model.leftElbowPivot) unit.model.leftElbowPivot.visible = true;
      if (unit.model.rightKneePivot) unit.model.rightKneePivot.visible = true;
      if (unit.model.armStumpMesh) unit.model.armStumpMesh.visible = false;
      if (unit.model.armBandageMesh) unit.model.armBandageMesh.visible = false;
      if (unit.model.armSplintMesh) unit.model.armSplintMesh.visible = false;
      if (unit.model.legStumpMesh) unit.model.legStumpMesh.visible = false;
      if (unit.model.legBandageMesh) unit.model.legBandageMesh.visible = false;
      if (unit.model.legSplintMesh) unit.model.legSplintMesh.visible = false;
      if (unit.model.magPivot) unit.model.magPivot.visible = true;
      if (unit.model.feedCoverPivot) unit.model.feedCoverPivot.rotation.x = 0;
      if (unit.model.barrelSwingPivot) unit.model.barrelSwingPivot.rotation.y = 0;
      if (unit.model.slowIndicator) unit.model.slowIndicator.visible = false;
      unit.walkPhase = unit.phase; unit.combatCycle = unit.phase;
      unit.attackAnimTimer = 0; unit.attackAnimDuration = 0.38;
      unit.prevYaw = unit.baseRotation.y; unit.inCombatRange = false; unit.beeDiving = false;
      unit.poisonTimer = 0; unit.poisonDps = 0; unit.poisonColor = 0x22c55e; unit.poisonTick = 0;
      unit.stunTimer = 0; unit.blindTimer = 0; unit.hasteTimer = 0; unit.hasteMultiplier = 1; unit.hasteDmgBonus = 1;
      unit.pounceCooldown = 0; unit.pounceBonus = false; unit.evadeCooldown = 0; unit.rearAimTimer = 0;
      unit.webCooldown = 0; unit.rootTimer = 0;
      unit.coilCooldown = 0; unit.coilTimer = 0; unit.coilTick = 0;
      unit.flipAir = false; unit.flipRecoverAir = false; unit.flipSide = 1; unit.flipTimer = 0; unit.flipDuration = 2.2; unit.pendingFlipDuration = 2.2; unit.flipDustTick = 0; unit.rightingTimer = 0;
      unit.armorShredTimer = 0;
      unit.chargeCooldown = 0; unit.chargeTimer = 0; unit.chargeDirX = 0; unit.chargeDirZ = 1;
      unit.grappleCooldown = 0; unit.grappleTimer = 0; unit.grappleTick = 0;
      unit.jumpCooldown = 0; unit.jumpWindup = 0; unit.jumpAirActive = false; unit.vaultAirActive = false; unit.vaultGoal = null; unit.jumpTarget = null; unit.jumpVx = 0; unit.jumpVz = 0;
      unit.avoidSide = 1; unit.avoidLockTimer = 0; unit.avoidObstacleId = null;
      unit.waterSplashTick = 0; unit.wakeTick = 0; unit.bubbleTrailTick = 0; unit.siltTick = 0;
      unit.wetTimer = 0; unit.wetDripTick = 0; unit.wetTrackTick = 0; unit.wasInWater = false;
      unit.isDrowning = false; unit.drownBannerShown = false; unit.drownBubbleTick = 0; unit.drownedDeath = false;
      unit.isSwimming = false; unit.waterDirX = 0; unit.waterDirZ = 1; unit.waterMoveSpeed = 0;
      unit.inElephantGrass = false; unit.isConcealedGrass = false; unit.grassAmbushReady = false; unit.revealTimer = 0; unit.ambushBonusTimer = 0;
      unit.waterSubmergeOffset = 1.06;
      unit.kickAnimTimer = 0; unit.kickSide = 1;
      unit.pitchAnim = 0; unit.airSpin = 0; unit.deimaticUsed = false; unit.autotomyUsed = false;
      unit.sacrificing = false; unit.sacrificeTimer = 0; unit.pendingFlipStun = false; unit.wasAirborne = false;
      unit.alive = true; unit.dying = false; unit.deathElapsed = 0;
      unit.group.userData.combatDying = false;
      unit.group.userData.kbx = 0; unit.group.userData.kbz = 0;
      if (unit.model.hpBarGroup) unit.model.hpBarGroup.visible = false;
      if (unit.model.hpBarFill) unit.model.hpBarFill.scale.x = 1;
      if (unit.group.parent !== scene) scene.add(unit.group);
    }
    squadCtrl.resetAll();
  }

  function clearAll() {
    clearDynamic();
    effects.clear();
    coverRingGeo.dispose();
    coverShieldGeo.dispose();
    for (const unit of units) {
      restoreFlash(unit);
      disposeGroup(unit.group);
    }
    units.length = 0;
    elapsed = 0; result = null; running = false; hitstopTimer = 0;
  }

  function setTimeScale(value) {
    timeScale = Math.max(0, Number(value) || 0);
  }
  function setShowAllHp(flag) {
    showAllHp = Boolean(flag);
    for (const unit of units) {
      if (unit.model.hpBarGroup && unit.alive) {
        unit.model.hpBarGroup.visible = showAllHp || unit.id === "rhino" || unit.hp < unit.maxHp;
      }
    }
  }
  function setShowCallouts(flag) {
    effects.setShowCallouts(flag);
  }
  function setDebugAI(flag) {
    debugAI = Boolean(flag);
    updateDebugOverlays();
  }
  function setAutoTactics(flag) {
    squadCtrl.setAutoTactics(flag);
  }
  function getResult() { return result; }
  function getUnits() { return units; }
  function getStats() {
    let blueAlive = 0, redAlive = 0, blueTotal = 0, redTotal = 0;
    let squadEvades = 0, squadCovers = 0, squadHeals = 0, squadSignals = 0, squadReloads = 0;
    let squadGrenades = 0, squadGrenadeFF = 0, squadSuppressions = 0, squadLosRepos = 0, squadFFHolds = 0;
    let squadFractures = 0, squadSevered = 0, squadTccc = 0, squadGrassAmb = 0, squadWaterPop = 0;
    for (const u of units) {
      if (u.team === "blue") { blueTotal++; if (u.alive) blueAlive++; }
      else { redTotal++; if (u.alive) redAlive++; }
      if (u.sq) {
        squadEvades += u.sq.evadeCount || 0;
        squadCovers += u.sq.coverCount || 0;
        squadHeals += u.sq.healCount || 0;
        squadSignals += u.sq.signalCount || 0;
        squadReloads += u.sq.reloadCount || 0;
        squadGrenades += u.sq.grenadeCount || 0;
        squadGrenadeFF += u.sq.grenadeFFCount || 0;
        squadSuppressions += u.sq.suppressionCount || 0;
        squadLosRepos += u.sq.losRepositionCount || 0;
        squadFFHolds += u.sq.ffHoldCount || 0;
        squadFractures += u.sq.fracturesReceived || 0;
        squadSevered += u.sq.limbsSevered || 0;
        squadTccc += u.sq.tcccTreatments || 0;
        squadGrassAmb += u.sq.grassAmbushes || 0;
        squadWaterPop += u.sq.waterPopups || 0;
      }
    }
    return {
      elapsed,
      result,
      endReason,
      kills: { ...stats.kills },
      damage: { blue: Math.round(stats.damage.blue), red: Math.round(stats.damage.red) },
      blueAlive,
      redAlive,
      blueTotal,
      redTotal,
      squadTelemetry: {
        evades: squadEvades,
        covers: squadCovers,
        heals: squadHeals,
        signals: squadSignals,
        reloads: squadReloads,
        grenades: squadGrenades,
        grenadeFF: squadGrenadeFF,
        suppressions: squadSuppressions,
        losRepositions: squadLosRepos,
        ffHolds: squadFFHolds,
        fractures: squadFractures,
        limbsSevered: squadSevered,
        tcccTreatments: squadTccc,
        grassAmbushes: squadGrassAmb,
        waterPopups: squadWaterPop
      },
      directors: {
        blue: squadCtrl.getDirectorState("blue"),
        red: squadCtrl.getDirectorState("red")
      },
      staleTime: Math.max(0, elapsed - lastMatchDamageTime),
      recentImpacts: stats.recentImpacts
    };
  }
  function syncHighlightRingImmediate(u) {
    if (!u.model?.highlightRing) return;
    const active = u.alive && (u.isSelected || u.isHovered || u.targetGlowTimer > 0);
    u.model.highlightRing.visible = active;
    if (active && u.model.highlightRing.material?.color) {
      u.model.highlightRing.material.color.setHex(u.isSelected ? 0xfef08a : u.isHovered ? 0xffffff : 0xfb923c);
    }
  }
  function setSelectedUnit(selected) {
    for (const u of units) {
      u.isSelected = u === selected;
      syncHighlightRingImmediate(u);
    }
  }
  function setHoveredUnit(hovered) {
    for (const u of units) {
      u.isHovered = u === hovered;
      syncHighlightRingImmediate(u);
    }
  }
  function addProjectile(mesh, velocity, lifetime = 2) {
    projectilesGroup.add(mesh);
    projectileItems.push({ mesh, velocity: velocity.clone(), lifetime });
  }
  function addEffect(mesh, lifetime = 0.5) {
    effectsGroup.add(mesh);
    effectsItems.push({ mesh, lifetime });
  }

  return {
    startBattle,
    stepCombat,
    resetBattle,
    clearAll,
    setTimeScale,
    setShowAllHp,
    setShowCallouts,
    setDebugAI,
    setAutoTactics,
    getResult,
    getUnits,
    getStats,
    setSelectedUnit,
    setHoveredUnit,
    addProjectile,
    addEffect,
    get elapsed() { return elapsed; },
    get running() { return running; }
  };
}
