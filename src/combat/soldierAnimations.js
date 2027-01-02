import * as THREE from "three";

const _S = new THREE.Vector3();
const _T = new THREE.Vector3();
const _D = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _hint = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _uDir = new THREE.Vector3();
const _fDir = new THREE.Vector3();
const _negY = new THREE.Vector3(0, -1, 0);
const _upU = new THREE.Vector3();
const _rightU = new THREE.Vector3();
const _fwdU = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _invQ = new THREE.Quaternion();
const _localFore = new THREE.Vector3();
const _targetSpine = new THREE.Vector3();
const _rightHandTarget = new THREE.Vector3();
const _leftHandTarget = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();

// Exact Analytical Law-of-Cosines 2-Bone Arm IK in spinePivot local space!
function solveArmIK(shoulderPivot, elbowPivot, targetInSpine, hintDir) {
  if (!shoulderPivot || !elbowPivot) return;
  const L1 = shoulderPivot.userData?.upperLen ?? 0.23;
  const L2 = shoulderPivot.userData?.foreLen ?? 0.215;

  _S.copy(shoulderPivot.position);
  _D.subVectors(targetInSpine, _S);
  const rawDist = _D.length();
  if (rawDist < 1e-4) return;
  const maxReach = L1 + L2 - 0.005;
  const minReach = Math.abs(L1 - L2) + 0.03;
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
  _dir.copy(_D).divideScalar(rawDist);

  _hint.copy(hintDir);
  _bend.copy(_hint).addScaledVector(_dir, -_hint.dot(_dir));
  if (_bend.lengthSq() < 1e-5) _bend.set(0, -1, 0).addScaledVector(_dir, _dir.y);
  _bend.normalize();

  const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  _elbow.copy(_S).addScaledVector(_dir, L1 * cosA).addScaledVector(_bend, L1 * sinA);

  _uDir.subVectors(_elbow, _S).normalize();
  _upU.copy(_uDir).negate();
  _fwdU.copy(_bend);
  _fwdU.addScaledVector(_upU, -_fwdU.dot(_upU));
  if (_fwdU.lengthSq() < 1e-5) _fwdU.set(0, 0, 1);
  _fwdU.normalize();
  _rightU.crossVectors(_upU, _fwdU).normalize();
  _fwdU.crossVectors(_rightU, _upU).normalize();
  _mat4.makeBasis(_rightU, _upU, _fwdU);
  shoulderPivot.quaternion.setFromRotationMatrix(_mat4);

  _T.copy(_S).addScaledVector(_dir, d);
  _fDir.subVectors(_T, _elbow).normalize();
  _invQ.copy(shoulderPivot.quaternion).invert();
  _localFore.copy(_fDir).applyQuaternion(_invQ).normalize();
  elbowPivot.quaternion.setFromUnitVectors(_negY, _localFore);
}

function weaponLocalToSpine(m, localPt, out) {
  out.copy(localPt);
  out.applyQuaternion(m.weaponPivot.quaternion).add(m.weaponPivot.position);
  return out;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const _hintLeftNormal = new THREE.Vector3(0.68, -0.68, -0.15);
const _hintLeftKneel = new THREE.Vector3(0.18, -0.97, 0.14); // TC 3-22.9 kneeling tripod: drops support elbow down onto/just past front knee!
const _hintRightNormal = new THREE.Vector3(-0.9, -0.4, -0.1);
const _hintLeftSignal = new THREE.Vector3(0.75, -0.25, 0.35);
const _hintPostGround = new THREE.Vector3(0.85, 0.25, -0.55);

// Exact per-role zero-clip weapon stances solved for TC 3-22.9 true cheek-weld & eye-on-optic alignment:
// - Rifle raised to high front right shoulder pocket (y=0.355..0.375, z>=+0.088, ZERO chest/arm/backpack clip)
// - Neck/head shifts slightly right-forward inside collar + rolls right (+0.34) so Right Eye looks STRAIGHT THROUGH the optic!
// - weaponPivot & headPivot use "YXZ" Euler order to cancel torso forward lean (spPitch), keeping barrel 100% LEVEL!
const WEAPON_STANCES = Object.freeze({
  scout: {
    aimSpineYaw: -0.82,
    aimPos: [0.112, 0.365, 0.32],
    kneelAimPos: [0.106, 0.348, 0.325],
    headAimPos: [-0.022, 0.382, 0.048],
    headAimRoll: 0.34,
    lowSpineYaw: -0.52,
    lowPos: [0.075, 0.255, 0.3],
    lowRot: [0.34, 0.84, 0.06],
    holdSpineYaw: -0.64,
    holdPos: [0.095, 0.295, 0.312],
    holdRot: [0.14, 0.85, 0.03],
    evadePos: [0.06, 0.235, 0.285],
    evadeRot: [0.32, 0.92, -0.24],
    reloadPos: [0.085, 0.275, 0.295],
    reloadRot: [-0.26, 0.82, -0.46]
  },
  rifle: {
    aimSpineYaw: -0.76,
    aimPos: [0.046, 0.365, 0.312],
    kneelAimPos: [0.042, 0.348, 0.318],
    headAimPos: [-0.052, 0.382, 0.044],
    headAimRoll: 0.35,
    lowSpineYaw: -0.48,
    lowPos: [0.035, 0.25, 0.295],
    lowRot: [0.34, 0.8, 0.06],
    holdSpineYaw: -0.6,
    holdPos: [0.042, 0.29, 0.306],
    holdRot: [0.15, 0.8, 0.03],
    evadePos: [0.03, 0.23, 0.28],
    evadeRot: [0.32, 0.88, -0.24],
    reloadPos: [0.04, 0.27, 0.29],
    reloadRot: [-0.28, 0.78, -0.48]
  },
  support: {
    aimSpineYaw: -0.8,
    aimPos: [0.056, 0.33, 0.352],
    kneelAimPos: [0.052, 0.314, 0.356],
    bipodPos: [0.058, 0.31, 0.362],
    headAimPos: [-0.056, 0.386, 0.048],
    headAimRoll: 0.34,
    lowSpineYaw: -0.48,
    lowPos: [0.052, 0.215, 0.332],
    lowRot: [0.28, 0.82, 0.06],
    holdSpineYaw: -0.62,
    holdPos: [0.054, 0.258, 0.344],
    holdRot: [0.14, 0.82, 0.03],
    evadePos: [0.045, 0.21, 0.32],
    evadeRot: [0.26, 0.88, -0.22],
    reloadPos: [0.052, 0.255, 0.33],
    reloadRot: [-0.2, 0.78, -0.1]
  },
  medic: {
    aimSpineYaw: -0.74,
    aimPos: [0.016, 0.365, 0.272],
    kneelAimPos: [0.012, 0.348, 0.278],
    headAimPos: [-0.054, 0.382, 0.04],
    headAimRoll: 0.34,
    lowSpineYaw: -0.46,
    lowPos: [0.015, 0.255, 0.268],
    lowRot: [0.34, 0.78, 0.06],
    holdSpineYaw: -0.58,
    holdPos: [0.018, 0.292, 0.274],
    holdRot: [0.14, 0.78, 0.03],
    evadePos: [0.012, 0.23, 0.262],
    evadeRot: [0.32, 0.86, -0.24],
    reloadPos: [0.012, 0.272, 0.27],
    reloadRot: [-0.26, 0.76, -0.44]
  }
});

// Role-differentiated idle poses during SETUP mode so each soldier looks distinct even before pressing Start!
export function poseSoldierIdle(m, elapsed, phase = 0) {
  if (!m || !m.isHumanModel) return;
  const role = m.soldierRole || "rifle";
  const st = WEAPON_STANCES[role] || WEAPON_STANCES.rifle;
  const isHeavy = role === "support";
  const isScout = role === "scout";
  const isMedic = role === "medic";
  const breathe = Math.sin(elapsed * (isHeavy ? 1.8 : 2.4) + phase);

  if (m.pelvisPivot) {
    const base = m.pelvisPivot.userData?.baseY ?? 0.71;
    m.pelvisPivot.position.y = base - (isScout ? 0.035 : isHeavy ? 0.02 : 0) + breathe * 0.006;
    m.pelvisPivot.rotation.set(0, 0, 0);
  }
  if (m.spinePivot) {
    m.spinePivot.rotation.set(isScout ? 0.12 : isHeavy ? 0.08 : 0.05, st.lowSpineYaw, 0);
  }
  if (m.headPivot) {
    const bp = m.headPivot.userData?.basePos || [0, 0.398, 0.006];
    m.headPivot.position.set(bp[0], bp[1], bp[2]);
    const scanSpeed = isScout ? 1.35 : isMedic ? 1.1 : 0.85;
    const scanAmp = isScout ? 0.34 : isMedic ? 0.3 : 0.22;
    m.headPivot.rotation.set(isScout ? -0.04 : 0, -st.lowSpineYaw + Math.sin(elapsed * scanSpeed + phase * 1.7) * scanAmp, 0);
  }
  for (const leg of m.legs) {
    const isLeft = (leg.userData?.side ?? 1) > 0;
    const spread = isHeavy ? 0.12 : isScout ? 0.09 : 0.08;
    leg.rotation.set(isLeft ? (isScout ? -0.2 : -0.14) : (isScout ? 0.16 : 0.12), 0, isLeft ? spread : -spread);
    if (leg.userData?.kneePivot) leg.userData.kneePivot.rotation.set(isScout ? 0.24 : 0.15, 0, 0);
    if (leg.userData?.anklePivot) leg.userData.anklePivot.rotation.set(isLeft ? -0.06 : -0.18, 0, 0);
  }
  if (m.weaponPivot && m.weaponAnchors) {
    m.weaponPivot.position.set(st.lowPos[0], st.lowPos[1] + breathe * 0.005, st.lowPos[2]);
    m.weaponPivot.rotation.set(st.lowRot[0], st.lowRot[1], st.lowRot[2]);
    weaponLocalToSpine(m, m.weaponAnchors.gripPoint, _rightHandTarget);
    weaponLocalToSpine(m, m.weaponAnchors.foregripPoint, _leftHandTarget);
    solveArmIK(m.rightArmPivot, m.rightElbowPivot, _rightHandTarget, _hintRightNormal);
    solveArmIK(m.leftArmPivot, m.leftElbowPivot, _leftHandTarget, _hintLeftNormal);
  }
  if (m.handMagMesh) m.handMagMesh.visible = false;
  if (m.medBeaconMesh) m.medBeaconMesh.visible = false;
  if (m.aimLaserMesh) m.aimLaserMesh.visible = false;
  if (m.magPivot) m.magPivot.visible = true;
  if (m.feedCoverPivot) m.feedCoverPivot.rotation.x = 0;
  if (m.barrelSwingPivot) m.barrelSwingPivot.rotation.y = 0;
  if (m.bipodPivot) m.bipodPivot.rotation.x = 1.48;
}

// Smooth Choreographed Tactical Infantry Animation Engine:
// - Smoothed moveBlend & aimBlend transitions (ZERO snappy cuts between run, stop, turn & fire!)
// - Role-differentiated gaits (Scout nimble prowl, Rifle combat glide, Support heavy stomp, Medic buddy-watch)
// - Role pre-skill animations (Scout cyan laser aim, Support heavy bipod-drop brace, Medic overhead Med-Kit raise)
// - Athletic lateral combat-dive evade lean
// - Graduated 3-Tier Hit Reactions (Tier 1 Flinch, Tier 2 Directional Stagger/Skid, Tier 3 Knockdown/Technical Get-Up) + Web/Coil struggle!
export function updateSoldierPose(unit, state) {
  const {
    elapsed,
    simDt,
    groundY = 0,
    floorY,
    isMoving,
    isFlipped,
    isRighting,
    flipProgress = 0,
    rightProgress = 0,
    isDrowning = false,
    inDeepWater = false,
    cameraDist = 60,
    prevX,
    prevZ
  } = state;

  const m = unit.model;
  const role = unit.definition.soldierRole || "rifle";
  const st = WEAPON_STANCES[role] || WEAPON_STANCES.rifle;
  const isHeavy = role === "support";
  const isScout = role === "scout";
  const isMedic = role === "medic";

  const sq = unit.sq || {
    state: "patrol",
    headYaw: 0,
    headTargetYaw: 0,
    crouchAmt: 0,
    signalTimer: 0,
    alertColor: 0xfef08a,
    recoilKick: 0,
    boltCycleTimer: 0,
    dryBoltLocked: false,
    reloadTimer: 0,
    reloadDuration: 1.85,
    bipodDeployed: false,
    healAnimTimer: 0,
    healPrepTimer: 0,
    markPrepTimer: 0,
    moveBlend: 0,
    aimBlend: 0,
    turnRateSmooth: 0,
    prevBodyYaw: unit.group.rotation.y,
    celebratePhase: unit.phase
  };

  // Compute smooth movement & yaw-turning blend factors for fluid transitions!
  const dMoveX = unit.group.position.x - prevX;
  const dMoveZ = unit.group.position.z - prevZ;
  const moveDist = Math.hypot(dMoveX, dMoveZ);
  const strideActive = isMoving && moveDist > 1e-4;
  const targetMoveBlend = strideActive ? 1 : 0;
  sq.moveBlend = (sq.moveBlend || 0) + (targetMoveBlend - (sq.moveBlend || 0)) * Math.min(1, (strideActive ? 11 : 9) * simDt);
  const moveB = THREE.MathUtils.clamp(sq.moveBlend, 0, 1);

  const yawDelta = wrapAngle(unit.group.rotation.y - (sq.prevBodyYaw ?? unit.group.rotation.y));
  const instTurnRate = THREE.MathUtils.clamp(yawDelta / Math.max(0.008, simDt), -8, 8);
  sq.turnRateSmooth = (sq.turnRateSmooth || 0) + (instTurnRate - (sq.turnRateSmooth || 0)) * Math.min(1, 10 * simDt);
  sq.prevBodyYaw = unit.group.rotation.y;

  if (moveB > 0.06) {
    const strideLen = isHeavy ? 0.42 : isScout ? 0.31 : 0.35;
    const stepAdvance = strideActive ? moveDist / strideLen : moveB * 2.4 * simDt;
    unit.walkPhase += THREE.MathUtils.clamp(stepAdvance, 0, 28 * simDt);
  }

  const lerpFast = Math.min(1, 14 * simDt);
  const lerpMed = Math.min(1, 9.5 * simDt);
  const crouch = THREE.MathUtils.clamp(sq.crouchAmt || 0, 0, 1);
  const isAirLaunched = Boolean(unit.flipAir || unit.flipRecoverAir);
  const isDowned = Boolean(isFlipped);
  const isGettingUp = Boolean(isRighting);
  const isKnocked = isAirLaunched || isDowned || isGettingUp;
  const isEntangled = !isKnocked && Boolean(unit.rootTimer > 0 || unit.constrictedBy);
  const isHeavyStagger = !isKnocked && (unit.hitStaggerTimer || 0) > 0 && (unit.hitTier || 0) >= 2;
  const isLightFlinch = !isKnocked && !isHeavyStagger && (unit.hitStaggerTimer || 0) > 0 && (unit.hitTier || 0) === 1;
  const isReloading = !isKnocked && !isHeavyStagger && sq.state === "reload" && sq.reloadTimer > 0;
  const reloadP = isReloading ? 1 - sq.reloadTimer / Math.max(0.1, sq.reloadDuration) : 0;
  const isKneeling = moveB < 0.35 && !isKnocked && !isHeavyStagger && crouch >= 0.45 && sq.state !== "celebrate";
  const isMarkPrep = !isKnocked && !isHeavyStagger && sq.state === "mark_prep" && (sq.markPrepTimer || 0) > 0;
  const isBipodPlant = !isKnocked && !isHeavyStagger && sq.state === "bipod_plant";
  const isTcccTreat = !isKnocked && !isHeavyStagger && (sq.state === "tccc_treat" || (sq.tcccTimer || 0) > 0);
  const isHealPrep = !isKnocked && !isHeavyStagger && !isTcccTreat && sq.state === "heal_prep" && (sq.healPrepTimer || 0) > 0;
  const isGrenadeThrow = !isKnocked && !isHeavyStagger && (sq.grenadeAnimTimer || 0) > 0;
  const hasSeveredLeg = Boolean(sq.severedLeg);
  const hasSeveredArm = Boolean(sq.severedArm);
  const hasFractureLeg = Boolean(sq.fractureLeg && !hasSeveredLeg);
  const hasFractureArm = Boolean(sq.fractureArm && !hasSeveredArm);
  const isSeatedLegLoss = !isKnocked && !isHeavyStagger && hasSeveredLeg;
  const isDownedCrawl = isSeatedLegLoss && (sq.state === "downed_crawl" || moveB > 0.15);
  const isRushSprint = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && (sq.state === "rush_bound" || sq.state === "center_peel");
  const isDropRoll = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && (sq.state === "drop_roll" || (sq.dropRollTimer || 0) > 0);
  const isHighCrawl = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && sq.state === "high_crawl";
  const isLowCrawl = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && sq.state === "low_crawl";
  const isCrawling = isHighCrawl || isLowCrawl;
  const isWaterWade = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && !isTcccTreat && !isReloading && sq.state === "water_wade";
  const isWaterSubmerge = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && !isTcccTreat && !isReloading && (sq.state === "water_submerge" || Boolean(sq.waterSubmerged));
  const isWaterPopup = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && !isTcccTreat && !isReloading && sq.state === "water_popup";
  const isGrassStalk = !isKnocked && !isHeavyStagger && !isSeatedLegLoss && !isTcccTreat && !isReloading && sq.state === "grass_stalk";
  const isSearchAssess = !isKnocked && !isHeavyStagger && !isReloading && !isCrawling && !isTcccTreat && !isWaterSubmerge && sq.state === "search_assess";
  const isSecurityHalt = !isKnocked && !isHeavyStagger && !isReloading && !isCrawling && !isTcccTreat && !isWaterSubmerge && sq.state === "security_halt";
  const isHoldState = !isKnocked && !isHeavyStagger && !isCrawling && !isTcccTreat && !isWaterSubmerge && !isWaterWade && (sq.state === "overwatch_hold" || sq.state === "regroup" || sq.state === "cover_scan" || sq.state === "cover_look" || sq.state === "investigate" || isGrassStalk || isSecurityHalt);
  const isCounterAim =
    !isKnocked &&
    !isHeavyStagger &&
    !isReloading &&
    !isHealPrep &&
    !isTcccTreat &&
    !isGrenadeThrow &&
    !isRushSprint &&
    !isDropRoll &&
    !isCrawling &&
    !isDownedCrawl &&
    !isWaterWade &&
    !isWaterSubmerge &&
    (sq.state === "counter" || sq.state === "cover_fire" || sq.state === "seated_fire" || isWaterPopup || sq.state === "retreat_panic" || sq.state === "retreat_bound" || isSearchAssess || isMarkPrep || isBipodPlant || (sq.aimRequestTimer || 0) > 0 || unit.attackAnimTimer > 0);
  const isHighReadySafe = Boolean(sq.highReadyClose) && !isKnocked && !isHeavyStagger && !isReloading && !isCrawling && !isCounterAim && (sq.aimRequestTimer || 0) <= 0 && !isGrenadeThrow && !isHealPrep && !isTcccTreat && !isWaterWade && !isWaterSubmerge;
  const isCombatGlide = moveB > 0.22 && !isKnocked && !isHeavyStagger && !isRushSprint && !isDropRoll && !isCrawling && !isSeatedLegLoss && (isCounterAim || sq.state === "retreat_bound" || sq.state === "retreat_panic" || sq.state === "cover_move");
  const coverLean = !isKnocked && !isHeavyStagger && !isCrawling && !isTcccTreat && sq.state === "cover_fire" ? THREE.MathUtils.clamp(sq.coverLeanAmt || 0, -1, 1) : 0;
  const signaling = !isKnocked && !isHeavyStagger && !isReloading && !isHealPrep && !isTcccTreat && !isDropRoll && !isCrawling && (sq.signalTimer || 0) > 0;

  sq.aimBlend = (sq.aimBlend || 0) + ((isCounterAim ? 1 : 0) - (sq.aimBlend || 0)) * Math.min(1, 11 * simDt);

  const stagT = isHeavyStagger ? Math.min(1, (unit.hitStaggerTimer || 0) / 0.48) : 0;
  const flinchT = isLightFlinch ? Math.min(1, (unit.hitStaggerTimer || 0) / 0.22) : 0;
  const hitDirX = unit.hitDirLocalX || 0;
  const hitDirZ = unit.hitDirLocalZ || 1;
  const hitStyle = unit.hitStyle || "heavy_stumble";

  // ===========================================================================
  // 1. LOWER BODY: PELVIS + 3-SEGMENT LEGS (Smooth Run/Stop/Kneel/Stagger/Get-Up!)
  // ===========================================================================
  const baseHipY = m.pelvisPivot?.userData?.baseY ?? 0.71;
  if (m.pelvisPivot) {
    let targetHipY = baseHipY;
    if (isAirLaunched) {
      targetHipY = baseHipY - 0.06;
    } else if (isDowned) {
      if (flipProgress < 0.22) {
        const bounce = Math.sin((flipProgress / 0.22) * Math.PI) * 0.14;
        targetHipY = baseHipY - 0.08 + bounce;
      } else if (flipProgress < 0.44) {
        targetHipY = baseHipY - 0.08;
      } else if (flipProgress < 0.72) {
        targetHipY = baseHipY - 0.14;
      } else {
        const stDown = (flipProgress - 0.72) / 0.28;
        targetHipY = THREE.MathUtils.lerp(baseHipY - 0.14, baseHipY - 0.26, stDown);
      }
    } else if (isGettingUp) {
      const sm = rightProgress * rightProgress * (3 - 2 * rightProgress);
      targetHipY = THREE.MathUtils.lerp(baseHipY - 0.26, baseHipY - 0.04, sm);
    } else if (isHeavyStagger) {
      // Drop center of gravity sharply when stumbling from a heavy hit!
      targetHipY = baseHipY - 0.13 * stagT;
    } else if (isSeatedLegLoss) {
      // Severed Right Leg: seated squarely on ground defending or slowly dragging!
      targetHipY = isDownedCrawl ? 0.175 + Math.abs(Math.sin(unit.walkPhase)) * 0.025 : 0.215;
    } else if (isTcccTreat) {
      // 68W Combat Medic kneels low right beside casualty applying bandage / tourniquet!
      targetHipY = baseHipY - 0.295;
    } else if (isWaterSubmerge) {
      // Submerged Crocodile Stalk: crouched low & motionless on riverbed keeping only helmet & eyes above ripples!
      targetHipY = baseHipY - 0.17 + Math.sin(elapsed * 2.2 + unit.phase) * 0.008;
    } else if (isWaterWade) {
      // Chest-deep Navy SEAL wading: steady grounded height resisting current with minimal splash bob!
      targetHipY = baseHipY - 0.05 + Math.abs(Math.sin(unit.walkPhase)) * 0.012;
    } else if (isWaterPopup) {
      // Explosive Water Pop-Up Ambush surge: tall athletic stance braced against riverbed!
      targetHipY = baseHipY - 0.025;
    } else if (isLowCrawl) {
      // IMT Low Crawl: body flat prone hugging ground (pelvis bottom clears floor cleanly!)
      targetHipY = 0.145 + Math.abs(Math.sin(unit.walkPhase)) * 0.012;
    } else if (isHighCrawl) {
      // IMT High Crawl: body elevated on forearms & knees clearing tall grass!
      targetHipY = 0.255 + Math.abs(Math.sin(unit.walkPhase)) * 0.022;
    } else if (isDropRoll) {
      // IMT 3-5s Rush arrival: sharp low combat drop-slide behind cover!
      targetHipY = baseHipY - 0.31;
    } else if (sq.state === "evade" && moveB > 0.2) {
      // Low athletic combat-dive lunge height!
      targetHipY = baseHipY - 0.21 + Math.abs(Math.sin(unit.walkPhase)) * 0.05;
    } else if (isKneeling || isSecurityHalt) {
      targetHipY = baseHipY - 0.286 * Math.min(1, Math.max(isSecurityHalt ? 0.85 : 0, crouch) / 0.75);
    } else if (sq.state === "celebrate") {
      targetHipY = baseHipY + Math.abs(Math.sin(elapsed * 8.2 + sq.celebratePhase)) * 0.16;
    } else {
      const aimSquat = isCounterAim ? 0.042 : 0;
      const standY = baseHipY - aimSquat - crouch * 0.14 + Math.sin(elapsed * (isHeavy ? 1.9 : 2.5) + unit.phase) * 0.006;
      // Combat Glide: low crouched pelvis with gimbal-flat near-zero vertical bounce! 3-5s Rush: aggressive low sprint!
      const glideDrop = isCombatGlide ? 0.115 : isRushSprint ? 0.135 : (isHeavy ? 0.08 : isScout ? 0.1 : 0.068) + crouch * 0.075;
      const limpDip = hasFractureLeg ? Math.max(0, -Math.sin(unit.walkPhase)) * 0.068 : 0;
      const stepBob = Math.abs(Math.sin(unit.walkPhase)) * (isCombatGlide ? 0.007 : isRushSprint ? 0.038 : isHeavy ? 0.034 : 0.02);
      const runY = baseHipY - glideDrop - limpDip + stepBob;
      targetHipY = THREE.MathUtils.lerp(standY, runY, moveB);
    }
    m.pelvisPivot.position.y += (targetHipY - m.pelvisPivot.position.y) * lerpFast;
    // ATP 3-06 Slicing the Pie (Lean, Not Step!): shift upper hip slightly outward while boots stay anchored behind cover!
    const targetPelvisX = coverLean * 0.095 + (isDropRoll ? (sq.flankSign || 1) * 0.08 : 0);
    m.pelvisPivot.position.x += (targetPelvisX - m.pelvisPivot.position.x) * lerpFast;
  }

  for (let i = 0; i < m.legs.length; i++) {
    const leg = m.legs[i];
    const isLeft = (leg.userData?.side ?? 1) > 0;
    const knee = leg.userData?.kneePivot;
    const ankle = leg.userData?.anklePivot;

    if (isAirLaunched) {
      const airWave = Math.sin(elapsed * 11 + unit.phase + i * 1.4) * 0.18;
      const tHip = (isLeft ? -0.78 : -0.56) + airWave;
      const tKnee = (isLeft ? 0.58 : 0.85) - airWave * 0.5;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += ((isLeft ? 0.16 : -0.18) - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (0.28 - ankle.rotation.x) * lerpFast;
    } else if (isDowned) {
      let tHip = 0, tKnee = 0.25, tAnkle = 0.1, tSpread = isLeft ? 0.14 : -0.14;
      if (flipProgress < 0.22) {
        const bt = Math.sin((flipProgress / 0.22) * Math.PI);
        tHip = -0.75 - bt * 0.35;
        tKnee = 0.95 + bt * 0.55;
        tAnkle = 0.15;
      } else if (flipProgress < 0.44) {
        tHip = isLeft ? -0.45 : -0.18;
        tKnee = isLeft ? 0.85 : 0.32;
        tAnkle = 0.12;
      } else if (flipProgress < 0.72) {
        tHip = isLeft ? -1.25 : -0.22;
        tKnee = isLeft ? 1.72 : 0.28;
        tAnkle = isLeft ? -0.42 : 0.1;
        tSpread = isLeft ? 0.2 : -0.14;
      } else {
        const st = (flipProgress - 0.72) / 0.28;
        const sm = st * st * (3 - 2 * st);
        tHip = isLeft ? THREE.MathUtils.lerp(-1.25, -1.16, sm) : THREE.MathUtils.lerp(-0.22, 0.28, sm);
        tKnee = isLeft ? THREE.MathUtils.lerp(1.72, 1.24, sm) : THREE.MathUtils.lerp(0.28, 1.46, sm);
        tAnkle = isLeft ? -0.08 : -0.42 * sm;
        tSpread = isLeft ? 0.14 : -0.08;
      }
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isGettingUp) {
      const sm = rightProgress * rightProgress * (3 - 2 * rightProgress);
      const tHip = isLeft ? THREE.MathUtils.lerp(-1.16, -0.18, sm) : THREE.MathUtils.lerp(0.28, 0.14, sm);
      const tKnee = isLeft ? THREE.MathUtils.lerp(1.24, 0.2, sm) : THREE.MathUtils.lerp(1.46, 0.2, sm);
      const tAnkle = isLeft ? -0.06 : THREE.MathUtils.lerp(-0.42, -0.08, sm);
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += ((isLeft ? 0.08 : -0.08) - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isHeavyStagger) {
      // Wide defensive stumble base: front leg braces forward on heel, back leg steps wide to catch balance!
      const skid = hitStyle === "kick_skid";
      const tHip = isLeft ? (skid ? -0.68 : -0.45) * stagT : (skid ? 0.36 : 0.42) * stagT;
      const tKnee = isLeft ? (skid ? 0.45 : 0.72) * stagT : 0.65 * stagT;
      const tSpread = isLeft ? 0.22 * stagT : -0.22 * stagT;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += ((skid ? -0.26 : -0.12) - ankle.rotation.x) * lerpFast;
    } else if (isLowCrawl) {
      // IMT Low Crawl legs: stretched prone back with alternating heel-push drive!
      const p = unit.walkPhase + (isLeft ? 0 : Math.PI);
      const push = Math.max(0, Math.sin(p));
      const tHip = 1.44 - push * 0.26;
      const tKnee = 0.16 + push * 0.34;
      const tAnkle = -0.35 - push * 0.18;
      const tSpread = isLeft ? 0.18 + push * 0.14 : -0.18 - push * 0.14;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isHighCrawl) {
      // IMT High Crawl legs: alternating forward knee drive on hands-and-knees!
      const p = unit.walkPhase + (isLeft ? 0 : Math.PI);
      const drive = Math.sin(p);
      const tHip = 1.05 - drive * 0.38;
      const tKnee = 0.45 + Math.max(0, drive) * 0.48;
      const tAnkle = -0.45;
      const tSpread = isLeft ? 0.16 : -0.16;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isSeatedLegLoss) {
      // Severed Right Leg: healthy left leg bent & planted forward on boot; severed right thigh rests slightly forward clear of dirt!
      const dragWave = isDownedCrawl ? Math.sin(unit.walkPhase) * 0.24 : 0;
      const tHip = isLeft ? -1.32 + dragWave : -1.28;
      const tKnee = isLeft ? 1.38 - dragWave * 0.6 : 0.15;
      const tAnkle = isLeft ? -0.06 : 0;
      const tSpread = isLeft ? 0.18 : -0.26;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isWaterSubmerge) {
      // Submerged Crocodile Stalk legs: flexed quietly underwater in wide stable riverbed base
      const tHip = isLeft ? -0.58 : 0.24;
      const tKnee = isLeft ? 0.92 : 0.68;
      const tSpread = isLeft ? 0.16 : -0.16;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpMed;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpMed;
      if (ankle) ankle.rotation.x += (-0.18 - ankle.rotation.x) * lerpMed;
    } else if (isWaterWade) {
      // Slow weighted Navy SEAL riverine silt-gliding stride minimizing noise & splashes!
      const p = unit.walkPhase + (leg.userData?.gaitPhase || 0);
      const swing = Math.sin(p) * 0.38;
      const lift = Math.max(0, -Math.cos(p));
      const tHip = swing - 0.24;
      const tKnee = 0.34 + lift * 0.44;
      const tAnkle = -swing * 0.25 - lift * 0.14;
      const tSpread = isLeft ? 0.13 : -0.13;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isKneeling || isTcccTreat || isSecurityHalt || isDropRoll) {
      const k = isDropRoll || isTcccTreat ? 1.0 : Math.min(1, Math.max(isSecurityHalt ? 0.85 : 0, crouch) / 0.75);
      // TC 3-22.9 grounded single-knee crouch: front shin vertical (~90 deg), rear knee firmly grounded!
      const tHip = isLeft ? -1.48 * k : 0.26 * k;
      const tKnee = isLeft ? 1.52 * k : 1.44 * k;
      const tAnkle = isLeft ? -0.04 * k : -0.44 * k;
      const spread = isHeavy ? (isLeft ? 0.16 : -0.14) : (isLeft ? 0.06 : -0.1);
      leg.rotation.x += (tHip - leg.rotation.x) * lerpMed;
      leg.rotation.z += (spread - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpMed;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpMed;
    } else if (sq.state === "celebrate") {
      const hop = Math.abs(Math.sin(elapsed * 8.2 + sq.celebratePhase));
      leg.rotation.x += (-hop * 0.34 - leg.rotation.x) * lerpFast;
      if (knee) knee.rotation.x += (hop * 0.62 - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (0.16 * hop - ankle.rotation.x) * lerpFast;
    } else {
      // Smoothly blend TC 3-22.9 staggered fighting stance <-> Heel-to-Toe Combat Glide / 3-5s Tactical Rush!
      const standSpread = isHeavy ? 0.13 : isScout ? 0.095 : 0.085;
      const turnShuffle = Math.abs(sq.turnRateSmooth || 0) > 1.2 ? Math.sin(elapsed * 16 + (isLeft ? 0 : Math.PI)) * 0.18 : 0;
      const aimLead = isCounterAim ? (isLeft ? -0.28 : 0.24) : (isLeft ? -0.16 : 0.14);
      const aimFlex = isCounterAim ? (isLeft ? 0.36 : 0.22) : 0.2;
      const stHip = aimLead - crouch * 0.32 + turnShuffle;
      const stKnee = aimFlex + crouch * 0.65 + Math.abs(turnShuffle) * 0.5;
      const stAnkle = isCounterAim ? (isLeft ? -0.08 : -0.24) : -0.08;

      const p = unit.walkPhase + (leg.userData?.gaitPhase || 0);
      const isInjuredLeg = hasFractureLeg && !isLeft;
      const amp = (sq.state === "evade" ? 0.84 : isRushSprint ? 0.78 : isCombatGlide ? 0.44 : isHeavy ? 0.48 : isScout ? 0.66 : 0.58) * (isInjuredLeg ? 0.46 : 1.0);
      const swing = Math.sin(p) * amp;
      const lift = Math.max(0, -Math.cos(p)) * (isInjuredLeg ? 0.32 : 1.0);
      // Combat Glide keeps knees deeply flexed as biological shock absorbers with smooth heel-to-toe ankle roll!
      const baseFlex = isInjuredLeg ? 0.16 : isCombatGlide ? 0.42 : isRushSprint ? 0.36 : (isScout ? 0.34 : isHeavy ? 0.24 : 0.28) + crouch * 0.26;
      const runHip = swing - baseFlex;
      const runKnee = isInjuredLeg ? 0.24 + lift * 0.22 : baseFlex * 1.48 + lift * (sq.state === "evade" || isRushSprint ? 0.84 : isCombatGlide ? 0.46 : 0.68);
      // Heel-to-toe rolling footwork: toe pitches up on forward heel strike, rolls flat, then pushes off on rear toe!
      const heelStrike = Math.max(0, -Math.sin(p)) * (isCombatGlide ? -0.28 : -0.16);
      const toePush = Math.max(0, Math.sin(p)) * (isCombatGlide ? 0.26 : 0.18);
      const runAnkle = isCombatGlide ? heelStrike + toePush - lift * 0.12 : -swing * 0.35 - lift * 0.22;
      const runSpread = isLeft ? (isHeavy ? 0.12 : isCombatGlide ? 0.08 : 0.06) : (isHeavy ? -0.12 : isCombatGlide ? -0.08 : -0.06);

      const tHip = THREE.MathUtils.lerp(stHip, runHip, moveB);
      const tKnee = THREE.MathUtils.lerp(stKnee, runKnee, moveB);
      const tAnkle = THREE.MathUtils.lerp(stAnkle, runAnkle, moveB);
      const tSpread = THREE.MathUtils.lerp(isLeft ? standSpread : -standSpread, runSpread, moveB);

      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += (tSpread - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    }
  }

  // ===========================================================================
  // 2. UPPER TORSO TURRET (Role Posture, Combat Dive Lean, 3-Tier Hit Stagger, Struggling!)
  // ===========================================================================
  const spine = m.spinePivot;
  if (spine) {
    let spPitch = 0.06;
    let spYaw = -0.22;
    let spRoll = 0;

    if (isAirLaunched) {
      spPitch = -0.34;
      spYaw = unit.flipSide * 0.22;
      spRoll = unit.flipSide * 0.18;
    } else if (isDowned) {
      if (flipProgress < 0.22) {
        spPitch = 0.18;
        spYaw = 0;
      } else if (flipProgress < 0.44) {
        spPitch = 0.08 + Math.sin(elapsed * 8.5 + unit.phase) * 0.07;
        spYaw = unit.flipSide * 0.18;
      } else if (flipProgress < 0.72) {
        spPitch = 0.42;
        spYaw = -0.24 * unit.flipSide;
        spRoll = unit.flipSide * 0.15;
      } else {
        spPitch = 0.34;
        spYaw = -0.18;
      }
    } else if (isGettingUp) {
      spPitch = THREE.MathUtils.lerp(0.28, 0.08, rightProgress);
      spYaw = -0.22;
    } else if (isHeavyStagger) {
      // Unmistakable directional heavy stagger!
      if (hitStyle === "kick_skid") {
        // Knocked sliding back on heels!
        spPitch = -0.52 * stagT;
        spYaw = hitDirX * 0.32 * stagT;
        spRoll = -hitDirX * 0.26 * stagT;
      } else if (hitStyle === "slash_lurch") {
        // Sharp sideways slash twist!
        spPitch = -0.28 * stagT;
        spYaw = (hitDirX >= 0 ? -0.68 : 0.68) * stagT;
        spRoll = (hitDirX >= 0 ? -0.44 : 0.44) * stagT;
      } else {
        spPitch = -0.42 * hitDirZ * stagT;
        spYaw = -hitDirX * 0.42 * stagT;
        spRoll = -hitDirX * 0.34 * stagT;
      }
    } else if (isEntangled) {
      // Struggling against spider web / centipede coils!
      const struggle = Math.sin(elapsed * 16 + unit.phase);
      spPitch = 0.18 + Math.cos(elapsed * 12 + unit.phase) * 0.08;
      spYaw = struggle * 0.32;
      spRoll = struggle * 0.2;
    } else if (sq.state === "evade") {
      // Dramatic athletic sideways combat-dive lean so player clearly reads "DODGE!" at wide view!
      spPitch = 0.46;
      spYaw = (sq.flankSign || 1) * 0.22;
      spRoll = (sq.flankSign || 1) * 0.52;
    } else if (isGrenadeThrow) {
      // Athletic torso coil & follow-through during overhand frag grenade throw!
      const gt = 1 - Math.min(1, (sq.grenadeAnimTimer || 0) / 0.46);
      spPitch = gt < 0.45 ? -0.14 : 0.24;
      spYaw = gt < 0.45 ? 0.34 : -0.28;
      spRoll = gt < 0.45 ? 0.12 : -0.08;
    } else if (isTcccTreat) {
      // 68W Combat Medic leans attentively forward over casualty while wrapping tourniquet / splint with both hands!
      spPitch = 0.44 + Math.sin(elapsed * 9.5) * 0.04;
      spYaw = Math.sin(elapsed * 6.0) * 0.08;
      spRoll = Math.cos(elapsed * 7.5) * 0.04;
    } else if (isDownedCrawl) {
      // Severed-leg soldier dragging slowly forward using torso & elbows
      spPitch = 0.56 + Math.abs(Math.sin(unit.walkPhase)) * 0.08;
      spYaw = Math.sin(unit.walkPhase) * 0.16;
      spRoll = Math.sin(unit.walkPhase) * 0.14;
    } else if (isHealPrep) {
      // Medic leans forward slightly facing wounded squadmate while lifting emerald med-kit!
      spPitch = 0.18;
      spYaw = 0.16;
      spRoll = -0.08;
    } else if (isBipodPlant) {
      // Heavy Support leans firmly down into the deploying bipod!
      spPitch = 0.28;
      spYaw = st.aimSpineYaw;
      spRoll = 0.04;
    } else if (isWaterSubmerge) {
      // Stealth horizontal underwater stalk posture
      spPitch = 0.18;
      spYaw = st.holdSpineYaw;
      spRoll = Math.sin(elapsed * 1.8 + unit.phase) * 0.02;
    } else if (isWaterWade) {
      // Upright High Port wading leaning subtly into water drag
      spPitch = 0.08;
      spYaw = st.lowSpineYaw * 0.75;
      spRoll = Math.sin(unit.walkPhase) * 0.035;
    } else if (isLowCrawl) {
      // IMT Low Crawl torso: flat horizontal prone hugging terrain with subtle crawl shimmy!
      spPitch = 1.44;
      spYaw = Math.sin(unit.walkPhase) * 0.08;
      spRoll = Math.sin(unit.walkPhase) * 0.06;
    } else if (isHighCrawl) {
      // IMT High Crawl torso: horizontal propped on forearms & knees!
      spPitch = 1.24;
      spYaw = Math.sin(unit.walkPhase) * 0.1;
      spRoll = Math.cos(unit.walkPhase) * 0.07;
    } else if (isDropRoll) {
      // IMT 3-5s Rush drop-slide behind cover: low protective tuck rolling slightly sideways off drop point!
      spPitch = 0.44;
      spYaw = st.lowSpineYaw;
      spRoll = (sq.flankSign || 1) * 0.28;
    } else if (isRushSprint) {
      // IMT 3-5 Second Tactical Rush & Center Peel: low aggressive forward sprint silhouette!
      spPitch = 0.34;
      spYaw = st.lowSpineYaw * 0.72;
      spRoll = Math.sin(unit.walkPhase) * 0.065;
    } else if (isReloading) {
      spPitch = isKneeling ? 0.2 : 0.14;
      spYaw = st.lowSpineYaw;
    } else if (isSearchAssess) {
      // Post-engagement Search & Assess: smooth 120-deg left-right torso & muzzle sweep checking for secondary threats!
      const scanSweep = Math.sin(elapsed * 5.2 + unit.phase) * 0.46;
      spPitch = isKneeling ? 0.18 : 0.12;
      spYaw = st.aimSpineYaw + scanSweep;
      spRoll = 0;
    } else if (isCounterAim) {
      // TC 3-22.9 aggressive forward combat lean ("Nose Over Toes"); deeper forward lean when kneeling so support elbow braces front knee!
      // + ATP 3-06 Slicing the Pie lateral lean around cover edge!
      const aimPitch = isKneeling ? (isHeavy ? 0.24 : 0.22) : (isScout ? 0.18 : 0.15);
      spPitch = aimPitch - (sq.recoilKick || 0) * (isHeavy ? 0.075 : 0.055);
      spYaw = st.aimSpineYaw;
      // Combat Glide keeps upper torso rock-flat gimbal-stabilized while legs absorb shock!
      spRoll = -coverLean * 0.26 + (isCombatGlide ? 0 : (sq.turnRateSmooth || 0) * -0.035);
    } else if (isHoldState) {
      spPitch = isSecurityHalt ? 0.18 : isScout ? 0.14 : 0.09;
      spYaw = st.holdSpineYaw;
      spRoll = (sq.turnRateSmooth || 0) * -0.03;
    } else {
      const runPitch = isScout ? 0.26 : isHeavy ? 0.16 : 0.2;
      const runRoll = Math.sin(unit.walkPhase) * (isHeavy ? 0.095 : 0.042) - (sq.turnRateSmooth || 0) * 0.04;
      spPitch = THREE.MathUtils.lerp(0.06, runPitch, moveB);
      spYaw = THREE.MathUtils.lerp(st.lowSpineYaw, sq.state === "cover_move" ? st.lowSpineYaw * 0.78 : st.lowSpineYaw * 0.88, moveB);
      spRoll = THREE.MathUtils.lerp(0, runRoll, moveB);
    }

    // Visible asymmetrical limp lean when moving with a fractured leg!
    if (hasFractureLeg && moveB > 0.12 && !isKnocked && !isHeavyStagger) {
      spRoll += (0.14 + Math.max(0, -Math.sin(unit.walkPhase)) * 0.12) * moveB;
    }

    // Tier-1 Light Hit directional shoulder/torso flinch!
    if (isLightFlinch) {
      spPitch -= 0.22 * flinchT;
      spRoll += -hitDirX * 0.2 * flinchT;
    }

    spine.rotation.x += (spPitch - spine.rotation.x) * lerpFast;
    spine.rotation.y += (spYaw - spine.rotation.y) * lerpFast;
    spine.rotation.z += (spRoll - spine.rotation.z) * lerpFast;
  }

  if (m.backpackPivot) {
    const baseY = m.backpackPivot.userData?.baseY ?? 0.22;
    const bounceAmp = isHeavy ? 0.028 : 0.018;
    m.backpackPivot.position.y = baseY + moveB * Math.sin(unit.walkPhase * 2) * bounceAmp;
  }

  // ===========================================================================
  // 3. HEAD & NECK (TRUE TC 3-22.9 Cheek-Weld, Eye Directly Behind Optic!)
  // ===========================================================================
  if (m.headPivot) {
    const spineYawComp = spine ? -spine.rotation.y : 0;
    const spinePitchComp = spine ? -spine.rotation.x : 0;
    const searchHeadSweep = isSearchAssess ? Math.sin(elapsed * 5.2 + unit.phase) * 0.34 : 0;
    let goalYaw = isSearchAssess ? -st.aimSpineYaw + searchHeadSweep : spineYawComp + (sq.headTargetYaw || 0);
    // Positive headRoll tilts head RIGHT onto the rifle stock comb; headPitch cancels spine forward lean + tucks chin slightly down onto stock!
    let headPitch = isReloading ? 0.14 : isCounterAim ? spinePitchComp + 0.14 : isSecurityHalt ? 0.04 : sq.state === "alert" ? -0.08 : 0;
    let headRoll = isCounterAim ? (st.headAimRoll ?? 0.34) : 0;

    // Subtle natural neck lean toward right shoulder pocket when aiming so Right Eye aligns DEAD CENTER behind optic!
    const baseHead = m.headPivot.userData?.basePos || [0, 0.398, 0.006];
    const goalHeadPos = isCounterAim && st.headAimPos ? st.headAimPos : baseHead;
    m.headPivot.position.x += (goalHeadPos[0] - m.headPivot.position.x) * lerpFast;
    m.headPivot.position.y += (goalHeadPos[1] - m.headPivot.position.y) * lerpFast;
    m.headPivot.position.z += (goalHeadPos[2] - m.headPivot.position.z) * lerpFast;

    if (isTcccTreat) {
      headPitch = 0.32;
      goalYaw = Math.sin(elapsed * 5.0) * 0.12;
      headRoll = 0.06;
    } else if (isWaterSubmerge) {
      // Eyes & helmet skimming cleanly level right above water surface scanning riverbank!
      headPitch = -0.16;
      goalYaw = spineYawComp + Math.sin(elapsed * 1.85 + unit.phase) * 0.42;
      headRoll = 0;
    } else if (isLowCrawl) {
      headPitch = -1.24;
      goalYaw = 0.24 + Math.sin(unit.walkPhase) * 0.12;
      headRoll = 0.14;
    } else if (isHighCrawl) {
      headPitch = -1.08;
      goalYaw = Math.sin(unit.walkPhase) * 0.14;
      headRoll = 0;
    } else if (isAirLaunched) {
      headPitch = -0.38;
      goalYaw = unit.flipSide * 0.25;
      headRoll = unit.flipSide * 0.16;
    } else if (isDowned) {
      headPitch = flipProgress < 0.22 ? 0.45 : flipProgress < 0.44 ? 0.26 : 0.34;
      goalYaw = flipProgress < 0.44 ? unit.flipSide * 0.22 : 0;
      headRoll = 0;
    } else if (isGettingUp) {
      headPitch = 0.12;
      goalYaw = spineYawComp;
      headRoll = 0;
    } else if (isHeavyStagger) {
      headPitch = -0.36 * stagT;
      goalYaw = -hitDirX * 0.42 * stagT;
      headRoll = -hitDirX * 0.26 * stagT;
    } else if (isLightFlinch) {
      headPitch -= 0.26 * flinchT;
      headRoll += -hitDirX * 0.18 * flinchT;
    } else if (isEntangled) {
      goalYaw = Math.sin(elapsed * 9 + unit.phase) * 0.65;
      headPitch = -0.12;
    } else if (sq.state === "retreat_panic") {
      goalYaw = spineYawComp + Math.sin(elapsed * 10 + unit.phase) * 0.35;
      headPitch = -0.08;
    }

    sq.headYaw = (sq.headYaw || 0) + (goalYaw - (sq.headYaw || 0)) * Math.min(1, 15 * simDt);
    m.headPivot.rotation.y = THREE.MathUtils.clamp(sq.headYaw, -1.15, 1.15);
    m.headPivot.rotation.x += (headPitch - m.headPivot.rotation.x) * lerpFast;
    m.headPivot.rotation.z += (headRoll - m.headPivot.rotation.z) * lerpFast;
  }

  // ===========================================================================
  // 4. WEAPON STANCE + MECHANICAL PARTS + EXACT 2-BONE ARM IK
  // ===========================================================================
  const wp = m.weaponPivot;
  const anc = m.weaponAnchors;
  if (wp && anc) {
    const recoil = sq.recoilKick || 0;
    let [wx, wy, wz] = st.lowPos;
    let [wrx, wry, wrz] = st.lowRot;

    if (isAirLaunched || isDowned) {
      wx = st.evadePos[0]; wy = 0.235; wz = st.evadePos[2];
      wrx = 0.34; wry = st.evadeRot[1]; wrz = -0.3;
    } else if (isGettingUp) {
      wx = st.lowPos[0]; wy = st.lowPos[1]; wz = st.lowPos[2];
      wrx = 0.24; wry = st.lowRot[1]; wrz = 0.04;
    } else if (isHeavyStagger) {
      // Weapon drops noticeably off-line outside right hip during stagger (zero chest penetration!)
      wx = -0.16;
      wy = 0.21;
      wz = 0.28;
      wrx = 0.56 * stagT;
      wry = 0.28 * stagT;
      wrz = -0.26 * stagT;
    } else if (isEntangled) {
      wx = st.evadePos[0];
      wy = 0.24;
      wz = st.evadePos[2];
      wrx = 0.42;
      wry = st.evadeRot[1] + Math.sin(elapsed * 14) * 0.16;
      wrz = -0.32;
    } else if (isGrenadeThrow) {
      // Rifleman holds M4A1 cleanly outside right hip with right hand while throwing grenade with left hand!
      wx = -0.18;
      wy = 0.22;
      wz = 0.27;
      wrx = 0.52;
      wry = 0.16;
      wrz = -0.1;
    } else if (isTcccTreat) {
      // 68W Combat Medic stows compact MP7 slung safely down outside right hip while both hands perform bandaging/tourniquet!
      wx = -0.22;
      wy = 0.13;
      wz = 0.16;
      wrx = 0.94;
      wry = 0.18;
      wrz = -0.18;
    } else if (isHealPrep) {
      // Medic holds M320 cleanly outside right hip while raising left-hand glowing Med-Kit overhead!
      wx = -0.18;
      wy = 0.22;
      wz = 0.265;
      wrx = 0.58;
      wry = 0.14;
      wrz = -0.1;
    } else if (isReloading) {
      const enter = Math.min(1, reloadP / 0.16);
      const exit = Math.min(1, (1 - reloadP) / 0.12);
      const blend = Math.min(enter, exit);
      wx = THREE.MathUtils.lerp(st.holdPos[0], st.reloadPos[0], blend);
      wy = THREE.MathUtils.lerp(st.holdPos[1], st.reloadPos[1], blend);
      wz = THREE.MathUtils.lerp(st.holdPos[2], st.reloadPos[2], blend);
      wrx = THREE.MathUtils.lerp(st.holdRot[0], st.reloadRot[0], blend);
      wry = THREE.MathUtils.lerp(st.holdRot[1], st.reloadRot[1], blend);
      wrz = THREE.MathUtils.lerp(st.holdRot[2], st.reloadRot[2], blend);
    } else if (isBipodPlant) {
      const bp = st.bipodPos || st.aimPos;
      wx = bp[0];
      wy = bp[1];
      wz = bp[2];
      wry = spine ? -spine.rotation.y : -st.aimSpineYaw;
      wrx = (spine ? -spine.rotation.x : 0) + 0.08;
      wrz = 0;
    } else if (isLowCrawl) {
      // IMT Low Crawl weapon: tucked flat along right side parallel to ground, muzzle forward & clear of dirt!
      wx = -0.19;
      wy = 0.18;
      wz = 0.18;
      wrx = -1.36;
      wry = 0.06;
      wrz = 0.12;
    } else if (isHighCrawl) {
      // IMT High Crawl weapon: cradled flat sideways across forearms so curved PMAG & muzzle stay 100% clear of dirt!
      wx = 0.02;
      wy = 0.27;
      wz = 0.23;
      wrx = -1.12;
      wry = 0.95;
      wrz = -0.72;
    } else if (isWaterWade) {
      // Authentic Navy SEAL Riverine HIGH PORT Carry: rifle held HIGH across upper chest, muzzle angled clearly UP above chest-deep water!
      wx = st.holdPos[0] - 0.01;
      wy = 0.435;
      wz = 0.255;
      wrx = -0.68;
      wry = st.holdRot[1] + 0.06;
      wrz = -0.14;
    } else if (isWaterSubmerge) {
      // Submerged Crocodile Stalk weapon readiness: kept ultra-high & level right at waterline for instant Pop-Up snap-fire!
      wx = st.holdPos[0];
      wy = 0.455;
      wz = 0.265;
      wrx = -0.2;
      wry = st.holdRot[1];
      wrz = -0.05;
    } else if (isHighReadySafe) {
      // CQB Muzzle Discipline — High Ready (45 deg UP) whenever close behind a teammate so we NEVER flag their back!
      wx = st.holdPos[0];
      wy = st.holdPos[1] + 0.02;
      wz = st.holdPos[2] - 0.015;
      wrx = -0.74;
      wry = st.holdRot[1];
      wrz = -0.06;
    } else if (isSearchAssess) {
      // Search & Assess: keep rifle semi-aimed tracking head sweep left & right!
      const ap = isKneeling && st.kneelAimPos ? st.kneelAimPos : st.aimPos;
      wx = ap[0];
      wy = ap[1] - 0.025;
      wz = ap[2];
      wry = -st.aimSpineYaw;
      wrx = (spine ? -spine.rotation.x : 0) + 0.06;
      wrz = 0;
    } else if (isCounterAim) {
      // Exact high front-shoulder-pocket cheek-weld with counter-pitch keeping barrel 100% LEVEL at target!
      // When firing from chest-deep water, lift rifle subtly higher above ripples while keeping barrel dead-level!
      const ap = isKneeling && st.kneelAimPos ? st.kneelAimPos : st.aimPos;
      wry = spine ? -spine.rotation.y : -st.aimSpineYaw;
      const kickAmt = recoil * (isHeavy ? 0.032 : 0.024);
      wx = ap[0] - kickAmt * Math.sin(wry);
      wy = ap[1] + (inDeepWater ? 0.044 : 0);
      wz = ap[2] - kickAmt * Math.cos(wry);
      wrx = (spine ? -spine.rotation.x : 0) - recoil * (isHeavy ? 0.095 : 0.075) + (isLightFlinch ? 0.16 * flinchT : 0);
      wrz = isLightFlinch ? -hitDirX * 0.15 * flinchT : 0;
    } else if (isRushSprint || isDropRoll) {
      // Compressed Ready across chest during 3-5s Rush, Center Peel, and Drop-Slide into cover (muzzle safe & snag-free!)
      [wx, wy, wz] = st.evadePos;
      [wrx, wry, wrz] = st.evadeRot;
    } else if (sq.state === "alert" || signaling) {
      wx = st.holdPos[0] - 0.02;
      wy = st.holdPos[1] + 0.015;
      wz = st.holdPos[2];
      wrx = -0.18;
      wry = st.holdRot[1];
      wrz = -0.12;
    } else if (sq.state === "evade") {
      [wx, wy, wz] = st.evadePos;
      [wrx, wry, wrz] = st.evadeRot;
    } else if (isHoldState) {
      [wx, wy, wz] = st.holdPos;
      [wrx, wry, wrz] = st.holdRot;
    } else if (sq.state === "celebrate") {
      const wave = Math.sin(elapsed * 10 + sq.celebratePhase);
      wx = -0.14; wy = 0.44 + wave * 0.05; wz = 0.22;
      wrx = -1.12; wry = 0.14; wrz = -0.22;
    } else {
      // Traveling far from enemy -> relaxed Patrol Carry; otherwise alert Low Ready!
      const isPatrolCarry = sq.moveTech === "TRAVELING" && sq.state === "patrol";
      [wx, wy, wz] = st.lowPos;
      [wrx, wry, wrz] = st.lowRot;
      if (isPatrolCarry) {
        wy -= 0.032;
        wrx += 0.16;
        wry += 0.1;
      }
    }

    wp.position.x += (wx - wp.position.x) * lerpFast;
    wp.position.y += (wy - wp.position.y) * lerpFast;
    wp.position.z += (wz - wp.position.z) * lerpFast;
    wp.rotation.x += (wrx - wp.rotation.x) * lerpFast;
    wp.rotation.y += (wry - wp.rotation.y) * lerpFast;
    wp.rotation.z += (wrz - wp.rotation.z) * lerpFast;

    // --- WORKING MECHANICAL WEAPON PARTS & ROLE TELEGRAPH ATTACHMENTS ---
    if (m.boltMesh) {
      const restZ = m.boltMesh.userData?.restZ ?? 0.058;
      const openZ = m.boltMesh.userData?.openZ ?? 0.015;
      const boltOpen = sq.dryBoltLocked || (sq.boltCycleTimer || 0) > 0;
      const goalBoltZ = boltOpen ? openZ : restZ;
      m.boltMesh.position.z += (goalBoltZ - m.boltMesh.position.z) * Math.min(1, 38 * simDt);
    }
    if (m.bipodPivot) {
      const deploying = (sq.bipodDeployed || isBipodPlant) && !isReloading && !isKnocked && !isHeavyStagger;
      const goalBipod = deploying ? 0.0 : 1.48;
      m.bipodPivot.rotation.x += (goalBipod - m.bipodPivot.rotation.x) * lerpFast;
    }
    if (m.feedCoverPivot) {
      const openCover = isReloading && reloadP >= 0.16 && reloadP <= 0.72;
      const goalCover = openCover ? 1.26 : 0;
      m.feedCoverPivot.rotation.x += (goalCover - m.feedCoverPivot.rotation.x) * lerpFast;
    }
    if (m.ammoBeltMesh) {
      m.ammoBeltMesh.visible = !isReloading || reloadP < 0.16 || reloadP >= 0.56;
      if (recoil > 0.1) m.ammoBeltMesh.position.y = Math.sin(elapsed * 65) * 0.011;
      else m.ammoBeltMesh.position.y = 0;
    }
    if (m.barrelSwingPivot) {
      const swingOpen = isReloading && reloadP >= 0.06 && reloadP <= 0.78;
      const goalSwing = swingOpen ? -0.95 : 0;
      m.barrelSwingPivot.rotation.y += (goalSwing - m.barrelSwingPivot.rotation.y) * lerpFast;
    }
    if (m.canisterMesh) {
      m.canisterMesh.visible = !isReloading || reloadP < 0.18 || reloadP >= 0.62;
    }
    if (m.magPivot) {
      m.magPivot.visible = !isReloading || reloadP < 0.18 || reloadP >= 0.62;
    }
    if (m.handMagMesh) {
      m.handMagMesh.visible = isReloading && reloadP >= 0.34 && reloadP < 0.62;
    }
    if (m.medBeaconMesh) {
      m.medBeaconMesh.visible = isTcccTreat || isHealPrep || (sq.healAnimTimer || 0) > 0.12;
    }
    if (m.handGrenadeMesh) {
      m.handGrenadeMesh.visible = isGrenadeThrow && (sq.grenadeAnimTimer || 0) > 0.16;
    }
    if (m.aimLaserMesh) {
      m.aimLaserMesh.visible = isMarkPrep;
    }

    // --- COMPUTE EXACT 2-BONE ARM IK TARGETS ---
    weaponLocalToSpine(m, anc.gripPoint, _rightHandTarget);
    weaponLocalToSpine(m, anc.foregripPoint, _leftHandTarget);

    let leftHint = isKneeling && isCounterAim ? _hintLeftKneel : _hintLeftNormal;

    if (isLowCrawl) {
      // IMT Low Crawl arms: left arm reaches forward pulling body; right hand guides rifle beside right flank!
      const pull = Math.sin(unit.walkPhase);
      _leftHandTarget.set(0.18, 0.34 + pull * 0.12, 0.22);
      leftHint = _hintLeftSignal;
    } else if (isHighCrawl) {
      // IMT High Crawl arms: alternating forearm crawl cradling rifle across forearms!
      const cp = Math.sin(unit.walkPhase);
      _leftHandTarget.y += cp * 0.05;
      _leftHandTarget.z += Math.max(0, cp) * 0.05;
    } else if (isAirLaunched) {
      _leftHandTarget.set(0.45, 0.38, 0.16);
      leftHint = _hintLeftSignal;
    } else if (isDowned) {
      if (flipProgress < 0.44) {
        _leftHandTarget.set(0.46, 0.08, -0.18);
        leftHint = _hintPostGround;
      } else if (flipProgress < 0.85) {
        _leftHandTarget.set(0.34, -0.06, -0.26);
        leftHint = _hintPostGround;
      } else {
        const t = (flipProgress - 0.85) / 0.15;
        _tmpA.set(0.34, -0.06, -0.26);
        _leftHandTarget.lerpVectors(_tmpA, _leftHandTarget, t);
      }
    } else if (isHeavyStagger) {
      // Left arm flings wide out instinctively to regain balance during heavy stagger!
      _leftHandTarget.set(0.44, 0.34, 0.06);
      leftHint = _hintLeftSignal;
    } else if (isEntangled) {
      // Left hand pulls urgently against web strands!
      _leftHandTarget.set(0.34 + Math.sin(elapsed * 18) * 0.08, 0.28, 0.24);
      leftHint = _hintLeftSignal;
    } else if (isGrenadeThrow) {
      // Crisp overhand frag grenade throw arc with left hand!
      const gt = 1 - Math.min(1, (sq.grenadeAnimTimer || 0) / 0.46);
      if (gt < 0.45) {
        const w = gt / 0.45;
        _leftHandTarget.set(0.28, THREE.MathUtils.lerp(0.32, 0.68, w), THREE.MathUtils.lerp(0.18, -0.1, w));
      } else {
        const f = (gt - 0.45) / 0.55;
        _leftHandTarget.set(0.22, THREE.MathUtils.lerp(0.68, 0.34, f), THREE.MathUtils.lerp(-0.1, 0.46, f));
      }
      leftHint = _hintLeftSignal;
    } else if (isTcccTreat) {
      // Both hands brought together right in front of chest/knee working rhythmically wrapping gauze bandage & CAT tourniquet!
      const wrap = elapsed * 9.5;
      _leftHandTarget.set(0.055 + Math.cos(wrap) * 0.045, 0.20 + Math.sin(wrap) * 0.035, 0.41 + Math.sin(wrap) * 0.035);
      _rightHandTarget.set(-0.055 - Math.cos(wrap) * 0.045, 0.20 - Math.sin(wrap) * 0.035, 0.41 - Math.sin(wrap) * 0.035);
      leftHint = _hintLeftNormal;
    } else if (isHealPrep) {
      // Unmistakable Medic overhead Med-Kit raise before firing healing beam!
      const pulse = Math.sin(elapsed * 18) * 0.04;
      _leftHandTarget.set(0.24, 0.64 + pulse, 0.18);
      leftHint = _hintLeftSignal;
    } else if (isMarkPrep && isScout) {
      // Scout raises left hand briskly to helmet rangefinder/optic during mark laser acquisition!
      _leftHandTarget.set(0.16, 0.52, 0.16);
      leftHint = _hintLeftSignal;
    } else if (sq.state === "celebrate") {
      const pump = Math.sin(elapsed * 12 + sq.celebratePhase) * 0.08;
      _leftHandTarget.set(0.26, 0.64 + pump, 0.12);
      leftHint = _hintLeftSignal;
    } else if (signaling) {
      // Complete TC 3-21.60 Visual Hand & Arm Signals (5 distinct, immediately readable tactical gestures!)
      const sigType = sq.signalType || "point";
      if (sigType === "freeze") {
        // FREEZE / HALT: Closed fist raised straight up overhead!
        _leftHandTarget.set(0.22, 0.72, 0.08);
      } else if (sigType === "move") {
        // MOVE OUT / BOUND / CENTER PEEL: Sweeping forward-and-down wave from helmet!
        const sw = Math.sin(elapsed * 12);
        _leftHandTarget.set(0.26, 0.54 + sw * 0.12, 0.18 + Math.max(0, sw) * 0.22);
      } else if (sigType === "kneel") {
        // TAKE A KNEE / 360 SECURITY HALT: Left palm pressing down to waist level!
        const pr = Math.abs(Math.sin(elapsed * 8));
        _leftHandTarget.set(0.32, 0.26 - pr * 0.12, 0.22);
      } else if (sigType === "rally") {
        // RALLY / CONSOLIDATE: Arm raised tracing crisp circle overhead!
        _leftHandTarget.set(0.22 + Math.cos(elapsed * 10) * 0.1, 0.7, 0.1 + Math.sin(elapsed * 10) * 0.1);
      } else {
        // ENEMY SPOTTED ("POINT"): Left arm extends cleanly forward pointing toward threat!
        _leftHandTarget.set(0.22, 0.42, 0.52);
      }
      leftHint = _hintLeftSignal;
    } else if ((sq.healAnimTimer || 0) > 0) {
      _leftHandTarget.set(0.22, 0.36, 0.38);
    } else if (isReloading) {
      const pouch = m.pouchAnchor || _tmpA.set(0.06, 0.155, 0.175);
      weaponLocalToSpine(m, anc.magwellPoint, _tmpA);
      weaponLocalToSpine(m, anc.boltCatchPoint, _tmpB);
      weaponLocalToSpine(m, anc.foregripPoint, _targetSpine);

      if (sq.isTacticalReload) {
        // Tactical Reload: pull partial mag cleanly to rear Dump Pouch -> grab fresh mag -> seat cleanly (no bolt slap!)
        if (reloadP < 0.22) {
          _leftHandTarget.lerpVectors(_targetSpine, _tmpA, reloadP / 0.22);
        } else if (reloadP < 0.46) {
          const t = (reloadP - 0.22) / 0.24;
          _leftHandTarget.set(
            THREE.MathUtils.lerp(_tmpA.x, 0.11, t),
            THREE.MathUtils.lerp(_tmpA.y, 0.02, t),
            THREE.MathUtils.lerp(_tmpA.z, -0.12, t)
          );
        } else if (reloadP < 0.72) {
          const t = (reloadP - 0.46) / 0.26;
          _leftHandTarget.lerpVectors(pouch, _tmpA, t * t * (3 - 2 * t));
        } else {
          const t = (reloadP - 0.72) / 0.28;
          _leftHandTarget.lerpVectors(_tmpA, _targetSpine, t);
        }
      } else if (reloadP < 0.18) {
        const t = reloadP / 0.18;
        _leftHandTarget.lerpVectors(_targetSpine, pouch, t * 0.5);
      } else if (reloadP < 0.36) {
        const t = (reloadP - 0.18) / 0.18;
        _leftHandTarget.lerpVectors(_targetSpine, pouch, 0.5 + t * 0.5);
      } else if (reloadP < 0.62) {
        const t = (reloadP - 0.36) / 0.26;
        const smooth = t * t * (3 - 2 * t);
        _leftHandTarget.lerpVectors(pouch, _tmpA, smooth);
      } else if (reloadP < 0.72) {
        const tug = Math.sin(((reloadP - 0.62) / 0.1) * Math.PI) * 0.025;
        _leftHandTarget.copy(_tmpA);
        _leftHandTarget.y -= tug;
      } else if (reloadP < 0.88) {
        const t = (reloadP - 0.72) / 0.16;
        _leftHandTarget.lerpVectors(_tmpA, _tmpB, Math.min(1, t * 1.4));
      } else {
        const t = (reloadP - 0.88) / 0.12;
        _leftHandTarget.lerpVectors(_tmpB, _targetSpine, t);
      }
    }

    solveArmIK(m.rightArmPivot, m.rightElbowPivot, _rightHandTarget, _hintRightNormal);
    if (hasSeveredArm) {
      // Left forearm is severed -> tuck upper-arm stump protectively inward across chest (never reach for foregrip!)
      if (m.leftArmPivot) {
        m.leftArmPivot.rotation.set(-0.36, 0.26, -0.34);
      }
    } else {
      if (hasFractureArm) {
        // Subtle pained tremor on fractured left arm
        _leftHandTarget.y -= 0.025;
        _leftHandTarget.x += Math.sin(elapsed * 22 + unit.phase) * 0.008;
      }
      solveArmIK(m.leftArmPivot, m.leftElbowPivot, _leftHandTarget, leftHint);
    }
  }

  // ===========================================================================
  // 5. TACTICAL OVERLAYS (Camera-Aware Cover Arc + Dynamic Tactical Signal Chevron!)
  // ===========================================================================
  const groundMarkerY = groundY - unit.group.position.y + 0.024;
  if (m.coverArc) {
    // Only display subtle cover shield arc when camera is zoomed in close enough (< 54 units) so wide view stays crisp!
    const closeEnough = cameraDist < 54;
    const showCover = closeEnough && unit.alive && !unit.dying && Boolean(sq.inCover) && !isKnocked;
    m.coverArc.visible = showCover;
    if (showCover) {
      m.coverArc.position.y = Math.max(groundMarkerY + 0.012, 0.032);
      if (m.coverArc.material) {
        const distFade = THREE.MathUtils.clamp((54 - cameraDist) / 14, 0, 1);
        m.coverArc.material.opacity = (0.7 + Math.sin(elapsed * 7 + unit.phase) * 0.15) * distFade;
      }
    }
  }
  if (m.alertChevron) {
    const showAlert = unit.alive && !unit.dying && (signaling || sq.state === "alert" || isHealPrep || sq.state === "cover_look");
    m.alertChevron.visible = showAlert;
    if (showAlert) {
      m.alertChevron.position.y = 1.66 + Math.sin(elapsed * 16) * 0.05;
      m.alertChevron.rotation.y = elapsed * 4.5;
      if (m.alertChevron.userData?.mat) {
        const col = isHealPrep ? 0x10b981 : sq.state === "cover_look" ? 0x34d399 : (sq.alertColor || 0xfef08a);
        m.alertChevron.userData.mat.color.setHex(col);
      }
    }
  }

  if (m.contactShadow) {
    const cs = m.contactShadow;
    const hide = isKnocked || unit.dying || isDrowning || inDeepWater;
    cs.visible = !hide;
    if (!hide) {
      const alt = Math.max(0, unit.group.position.y - floorY);
      const shrink = Math.max(0.35, 1 - alt * 0.24);
      cs.scale.set(cs.userData.baseScaleX * shrink, cs.userData.baseScaleZ * shrink, 1);
      cs.position.y = groundY - unit.group.position.y + 0.018;
    }
  }
  if (m.teamRing) {
    m.teamRing.visible = !unit.dying && !isKnocked;
    if (!unit.dying && !isKnocked) m.teamRing.position.y = Math.max(groundMarkerY, -0.04);
  }
  if (m.highlightRing) {
    const hr = m.highlightRing;
    const showGlow = !unit.dying && !isKnocked && (unit.isSelected || unit.isHovered || (unit.targetGlowTimer || 0) > 0);
    hr.visible = showGlow;
    if (showGlow) {
      hr.position.y = Math.max(groundMarkerY + 0.008, -0.032);
      const pulse = 1 + Math.sin(elapsed * 10) * 0.07;
      const baseR = Math.max(0.68, unit.definition.radius * 1.38);
      hr.scale.setScalar(baseR * pulse);
      if (hr.material?.color) {
        hr.material.color.setHex(unit.isSelected ? 0xffffff : unit.isHovered ? 0xfef08a : 0xfb923c);
        hr.material.opacity = unit.isSelected || unit.isHovered ? 0.94 : Math.min(0.85, (unit.targetGlowTimer || 0) * 2.2);
      }
    }
  }

  if (!unit.dying) {
    if (Math.abs(unit.hitTilt || 0) > 0.004 && !isKnocked) {
      unit.group.rotation.z += unit.hitTilt * 0.26;
      unit.hitTilt *= Math.exp(-13 * simDt);
    } else if (unit.hitTilt) {
      unit.hitTilt = 0;
    }
    if (!isKnocked) {
      unit.group.rotation.z *= Math.exp(-9 * simDt);
    }
    if (unit.hitRecoil > 0.005) {
      unit.hitRecoil *= Math.exp(-16 * simDt);
    } else if (unit.hitRecoil > 0) {
      unit.hitRecoil = 0;
    }
  }

  unit.prevYaw = unit.group.rotation.y;
}
