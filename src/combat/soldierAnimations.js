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

const _hintLeftNormal = new THREE.Vector3(0.55, -0.82, -0.22);
const _hintRightNormal = new THREE.Vector3(-0.62, -0.78, -0.28);
const _hintLeftSignal = new THREE.Vector3(0.75, -0.25, 0.35);
const _hintPostGround = new THREE.Vector3(0.85, 0.25, -0.55);

// Role-differentiated idle poses during SETUP mode so each soldier looks distinct even before pressing Start!
export function poseSoldierIdle(m, elapsed, phase = 0) {
  if (!m || !m.isHumanModel) return;
  const role = m.soldierRole || "rifle";
  const isHeavy = role === "support";
  const isScout = role === "scout";
  const isMedic = role === "medic";
  const breathe = Math.sin(elapsed * (isHeavy ? 1.8 : 2.4) + phase);

  if (m.pelvisPivot) {
    const base = m.pelvisPivot.userData?.baseY ?? 0.71;
    m.pelvisPivot.position.y = base - (isScout ? 0.04 : isHeavy ? 0.025 : 0) + breathe * 0.007;
    m.pelvisPivot.rotation.set(0, 0, 0);
  }
  if (m.spinePivot) {
    m.spinePivot.rotation.set(isScout ? 0.14 : isHeavy ? 0.08 : 0.05, isHeavy ? -0.14 : -0.24, 0);
  }
  if (m.headPivot) {
    const scanSpeed = isScout ? 1.35 : isMedic ? 1.1 : 0.85;
    const scanAmp = isScout ? 0.38 : isMedic ? 0.34 : 0.22;
    m.headPivot.rotation.set(isScout ? -0.05 : 0, 0.22 + Math.sin(elapsed * scanSpeed + phase * 1.7) * scanAmp, 0);
  }
  for (const leg of m.legs) {
    const isLeft = (leg.userData?.side ?? 1) > 0;
    const spread = isHeavy ? 0.13 : isScout ? 0.09 : 0.07;
    leg.rotation.set(isLeft ? (isScout ? -0.22 : -0.14) : (isScout ? 0.18 : 0.12), 0, isLeft ? spread : -spread);
    if (leg.userData?.kneePivot) leg.userData.kneePivot.rotation.set(isScout ? 0.28 : 0.16, 0, 0);
    if (leg.userData?.anklePivot) leg.userData.anklePivot.rotation.set(isLeft ? -0.06 : -0.22, 0, 0);
  }
  if (m.weaponPivot && m.weaponAnchors) {
    const wy = isHeavy ? 0.215 : isMedic ? 0.25 : 0.248;
    const wrx = isHeavy ? 0.42 : isScout ? 0.36 : 0.54;
    m.weaponPivot.position.set(isHeavy ? -0.11 : -0.085, wy + breathe * 0.005, 0.245);
    m.weaponPivot.rotation.set(wrx, 0.2, 0.1);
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
  const isHealPrep = !isKnocked && !isHeavyStagger && sq.state === "heal_prep" && (sq.healPrepTimer || 0) > 0;
  const isGrenadeThrow = !isKnocked && !isHeavyStagger && (sq.grenadeAnimTimer || 0) > 0;
  const isHoldState = !isKnocked && !isHeavyStagger && (sq.state === "overwatch_hold" || sq.state === "regroup" || sq.state === "cover_scan" || sq.state === "cover_look" || sq.state === "investigate");
  const isCounterAim =
    !isKnocked &&
    !isHeavyStagger &&
    !isReloading &&
    !isHealPrep &&
    !isGrenadeThrow &&
    (sq.state === "counter" || sq.state === "cover_fire" || sq.state === "retreat_panic" || sq.state === "retreat_bound" || isMarkPrep || isBipodPlant || unit.attackAnimTimer > 0);
  const signaling = !isKnocked && !isHeavyStagger && !isReloading && !isHealPrep && (sq.signalTimer || 0) > 0;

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
        const st = (flipProgress - 0.72) / 0.28;
        targetHipY = THREE.MathUtils.lerp(baseHipY - 0.14, baseHipY - 0.26, st);
      }
    } else if (isGettingUp) {
      const sm = rightProgress * rightProgress * (3 - 2 * rightProgress);
      targetHipY = THREE.MathUtils.lerp(baseHipY - 0.26, baseHipY - 0.04, sm);
    } else if (isHeavyStagger) {
      // Drop center of gravity sharply when stumbling from a heavy hit!
      targetHipY = baseHipY - 0.13 * stagT;
    } else if (sq.state === "evade" && moveB > 0.2) {
      // Low athletic combat-dive lunge height!
      targetHipY = baseHipY - 0.21 + Math.abs(Math.sin(unit.walkPhase)) * 0.05;
    } else if (isKneeling) {
      targetHipY = baseHipY - 0.27 * Math.min(1, crouch / 0.75);
    } else if (sq.state === "celebrate") {
      targetHipY = baseHipY + Math.abs(Math.sin(elapsed * 8.2 + sq.celebratePhase)) * 0.16;
    } else {
      const standY = baseHipY - crouch * 0.16 + Math.sin(elapsed * (isHeavy ? 1.9 : 2.5) + unit.phase) * 0.007;
      const glideDrop = (isHeavy ? 0.08 : isScout ? 0.1 : 0.065) + crouch * 0.08;
      const stepBob = Math.abs(Math.sin(unit.walkPhase)) * (isHeavy ? 0.042 : 0.024);
      const runY = baseHipY - glideDrop + stepBob;
      targetHipY = THREE.MathUtils.lerp(standY, runY, moveB);
    }
    m.pelvisPivot.position.y += (targetHipY - m.pelvisPivot.position.y) * lerpFast;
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
    } else if (isKneeling) {
      const k = Math.min(1, crouch / 0.75);
      const tHip = isLeft ? -1.18 * k : 0.26 * k;
      const tKnee = isLeft ? 1.24 * k : 1.48 * k;
      const tAnkle = isLeft ? -0.06 * k : -0.45 * k;
      const spread = isHeavy ? (isLeft ? 0.2 : -0.14) : (isLeft ? 0.14 : -0.08);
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
      // Smoothly blend standing combat stance <-> role-specific stride + pivot shuffle!
      const standSpread = isHeavy ? 0.13 : isScout ? 0.09 : 0.075;
      const turnShuffle = Math.abs(sq.turnRateSmooth || 0) > 1.2 ? Math.sin(elapsed * 16 + (isLeft ? 0 : Math.PI)) * 0.18 : 0;
      const stHip = (isLeft ? -0.18 : 0.14) - crouch * 0.35 + turnShuffle;
      const stKnee = 0.2 + crouch * 0.68 + Math.abs(turnShuffle) * 0.5;
      const stAnkle = -0.08;

      const p = unit.walkPhase + (leg.userData?.gaitPhase || 0);
      const amp = sq.state === "evade" ? 0.84 : isHeavy ? 0.48 : isScout ? 0.66 : 0.58;
      const swing = Math.sin(p) * amp;
      const lift = Math.max(0, -Math.cos(p));
      const baseFlex = (isScout ? 0.34 : isHeavy ? 0.24 : 0.28) + crouch * 0.26;
      const runHip = swing - baseFlex;
      const runKnee = baseFlex * 1.45 + lift * (sq.state === "evade" ? 0.82 : 0.68);
      const runAnkle = -swing * 0.35 - lift * 0.22;
      const runSpread = isLeft ? (isHeavy ? 0.12 : 0.06) : (isHeavy ? -0.12 : -0.06);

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
    } else if (isHealPrep) {
      // Medic leans forward slightly facing wounded squadmate while lifting emerald med-kit!
      spPitch = 0.18;
      spYaw = 0.16;
      spRoll = -0.08;
    } else if (isBipodPlant) {
      // Heavy Support leans firmly down into the deploying bipod!
      spPitch = 0.34;
      spYaw = -0.24;
      spRoll = 0.04;
    } else if (isReloading) {
      spPitch = isKneeling ? 0.22 : 0.16;
      spYaw = -0.14;
    } else if (isCounterAim) {
      const aimPitch = isKneeling ? (isHeavy ? 0.24 : 0.2) : (isScout ? 0.18 : 0.12);
      spPitch = aimPitch - (sq.recoilKick || 0) * (isHeavy ? 0.11 : 0.08);
      spYaw = -0.3;
      spRoll = (sq.turnRateSmooth || 0) * -0.035;
    } else if (isHoldState) {
      spPitch = isScout ? 0.16 : 0.1;
      spYaw = -0.18;
      spRoll = (sq.turnRateSmooth || 0) * -0.03;
    } else {
      const runPitch = isScout ? 0.28 : isHeavy ? 0.16 : 0.2;
      const runRoll = Math.sin(unit.walkPhase) * (isHeavy ? 0.095 : 0.042) - (sq.turnRateSmooth || 0) * 0.04;
      spPitch = THREE.MathUtils.lerp(0.06, runPitch, moveB);
      spYaw = THREE.MathUtils.lerp(-0.22, sq.state === "cover_move" ? -0.12 : -0.16, moveB);
      spRoll = THREE.MathUtils.lerp(0, runRoll, moveB);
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
  // 3. HEAD & NECK (Head Leads Rotation, Active Scans, Hit Whiplash, Cheek-Weld!)
  // ===========================================================================
  if (m.headPivot) {
    const spineYawComp = spine ? -spine.rotation.y : 0;
    let goalYaw = spineYawComp + (sq.headTargetYaw || 0);
    let headPitch = isReloading ? 0.14 : isCounterAim ? 0.06 : sq.state === "alert" ? -0.08 : 0;
    let headRoll = isCounterAim ? -0.16 : 0;

    if (isAirLaunched) {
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
    m.headPivot.rotation.x += (headPitch - m.headPivot.rotation.x) * lerpMed;
    m.headPivot.rotation.z += (headRoll - m.headPivot.rotation.z) * lerpMed;
  }

  // ===========================================================================
  // 4. WEAPON STANCE + MECHANICAL PARTS + EXACT 2-BONE ARM IK
  // ===========================================================================
  const wp = m.weaponPivot;
  const anc = m.weaponAnchors;
  if (wp && anc) {
    const recoil = sq.recoilKick || 0;
    let wx = -0.095, wy = 0.265, wz = 0.245;
    let wrx = 0.48, wry = 0.22, wrz = 0.1;

    if (isAirLaunched || isDowned) {
      wx = -0.09; wy = 0.21; wz = 0.19;
      wrx = 0.42; wry = 0.45; wrz = -0.45;
    } else if (isGettingUp) {
      wx = -0.085; wy = 0.255; wz = 0.22;
      wrx = 0.26; wry = 0.25; wrz = 0.05;
    } else if (isHeavyStagger) {
      // Weapon drops noticeably off-line during stagger (visibly breaks attack rhythm!)
      wx = -0.14;
      wy = 0.17;
      wz = 0.19;
      wrx = 0.68 * stagT;
      wry = 0.52 * stagT;
      wrz = -0.48 * stagT;
    } else if (isEntangled) {
      wx = -0.11;
      wy = 0.22;
      wz = 0.18;
      wrx = 0.55;
      wry = 0.68 + Math.sin(elapsed * 14) * 0.2;
      wrz = -0.5;
    } else if (isGrenadeThrow) {
      // Rifleman tucks M4A1 securely at right hip with right hand while throwing grenade with left hand!
      wx = -0.14;
      wy = 0.18;
      wz = 0.19;
      wrx = 0.62;
      wry = 0.16;
      wrz = -0.12;
    } else if (isHealPrep) {
      // Medic lowers M320 to right hip while raising left-hand glowing Med-Kit overhead!
      wx = -0.14;
      wy = 0.18;
      wz = 0.18;
      wrx = 0.72;
      wry = 0.14;
      wrz = -0.12;
    } else if (isReloading) {
      const enter = Math.min(1, reloadP / 0.16);
      const exit = Math.min(1, (1 - reloadP) / 0.12);
      const blend = Math.min(enter, exit);
      wx = THREE.MathUtils.lerp(-0.08, -0.035, blend);
      wy = THREE.MathUtils.lerp(0.28, 0.26, blend);
      wz = THREE.MathUtils.lerp(0.24, 0.22, blend);
      wrx = THREE.MathUtils.lerp(0.05, -0.34, blend);
      wry = THREE.MathUtils.lerp(0.26, 0.42, blend);
      wrz = THREE.MathUtils.lerp(0, isHeavy ? -0.12 : -0.58, blend);
    } else if (isBipodPlant) {
      // Support slams heavy M249 forward & down to lock steel bipod into turf!
      wx = -0.075;
      wy = 0.235;
      wz = 0.285;
      wrx = 0.14;
      wry = spine ? -spine.rotation.y : 0.24;
      wrz = 0;
    } else if (isCounterAim) {
      wx = -0.072;
      wy = 0.32 - (isHeavy ? 0.035 : 0);
      wz = 0.255 - recoil * (isHeavy ? 0.068 : 0.054);
      wrx = -recoil * (isHeavy ? 0.13 : 0.095) + (isLightFlinch ? 0.18 * flinchT : 0);
      wry = spine ? -spine.rotation.y : 0.28;
      wrz = isLightFlinch ? -hitDirX * 0.16 * flinchT : 0;
    } else if (sq.state === "alert" || signaling) {
      wx = -0.095; wy = 0.3; wz = 0.23;
      wrx = -0.36; wry = 0.22; wrz = -0.16;
    } else if (sq.state === "evade") {
      // Weapon tucked tightly across chest during sideways combat dive!
      wx = -0.08; wy = 0.22; wz = 0.2;
      wrx = 0.42; wry = 0.54; wrz = -0.38;
    } else if (isHoldState) {
      // High-Ready Hold / Overwatch / Regroup breather stance (distinct from low-ready patrol & full cheek-weld!)
      wx = -0.08; wy = 0.285; wz = 0.24;
      wrx = 0.22; wry = 0.22; wrz = 0.06;
    } else if (sq.state === "celebrate") {
      const wave = Math.sin(elapsed * 10 + sq.celebratePhase);
      wx = -0.11; wy = 0.46 + wave * 0.055; wz = 0.16;
      wrx = -1.18; wry = 0.1; wrz = -0.25;
    } else {
      // Low-Ready Patrol / Tactical Move (Support carries heavy SAW noticeably lower across thighs!)
      wx = isHeavy ? -0.105 : -0.085;
      wy = isHeavy ? 0.205 : 0.252;
      wz = 0.245;
      wrx = isHeavy ? 0.44 : 0.52;
      wry = 0.26;
      wrz = 0.12;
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
      m.medBeaconMesh.visible = isHealPrep || (sq.healAnimTimer || 0) > 0.12;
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

    let leftHint = _hintLeftNormal;

    if (isAirLaunched) {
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
      const wave = Math.sin(elapsed * 14) * 0.045;
      _leftHandTarget.set(0.27, 0.58 + wave, 0.15);
      leftHint = _hintLeftSignal;
    } else if ((sq.healAnimTimer || 0) > 0) {
      _leftHandTarget.set(0.22, 0.36, 0.38);
    } else if (isReloading) {
      const pouch = m.pouchAnchor || _tmpA.set(0.06, 0.155, 0.175);
      weaponLocalToSpine(m, anc.magwellPoint, _tmpA);
      weaponLocalToSpine(m, anc.boltCatchPoint, _tmpB);
      weaponLocalToSpine(m, anc.foregripPoint, _targetSpine);

      if (reloadP < 0.18) {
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
    solveArmIK(m.leftArmPivot, m.leftElbowPivot, _leftHandTarget, leftHint);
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
      m.alertChevron.position.y = 1.66 + Math.sin(elapsed * 16) * 0.06;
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
