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
  const L1 = shoulderPivot.userData?.upperLen ?? 0.225;
  const L2 = shoulderPivot.userData?.foreLen ?? 0.21;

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

const _hintLeftNormal = new THREE.Vector3(0.55, -0.82, -0.22);
const _hintRightNormal = new THREE.Vector3(-0.62, -0.78, -0.28);
const _hintLeftSignal = new THREE.Vector3(0.75, -0.25, 0.35);
const _hintPostGround = new THREE.Vector3(0.85, 0.25, -0.55);

// Pose realistic 7.5-head soldier cleanly in Low-Ready two-handed stance during SETUP mode!
export function poseSoldierIdle(m, elapsed, phase = 0) {
  if (!m || !m.isHumanModel) return;
  const breathe = Math.sin(elapsed * 2.2 + phase);
  if (m.pelvisPivot) {
    m.pelvisPivot.position.y = (m.pelvisPivot.userData?.baseY ?? 0.71) + breathe * 0.006;
    m.pelvisPivot.rotation.set(0, 0, 0);
  }
  if (m.spinePivot) {
    m.spinePivot.rotation.set(0.05, -0.22, 0);
  }
  if (m.headPivot) {
    m.headPivot.rotation.set(0, 0.22 + Math.sin(elapsed * 0.95 + phase * 1.7) * 0.26, 0);
  }
  for (const leg of m.legs) {
    const isLeft = (leg.userData?.side ?? 1) > 0;
    leg.rotation.set(isLeft ? -0.14 : 0.12, 0, isLeft ? 0.06 : -0.06);
    if (leg.userData?.kneePivot) leg.userData.kneePivot.rotation.set(isLeft ? 0.18 : 0.12, 0, 0);
    if (leg.userData?.anklePivot) leg.userData.anklePivot.rotation.set(isLeft ? -0.04 : -0.24, 0, 0);
  }
  if (m.weaponPivot && m.weaponAnchors) {
    m.weaponPivot.position.set(-0.08, 0.245 + breathe * 0.005, 0.235);
    m.weaponPivot.rotation.set(0.56, 0.18, 0.12);
    weaponLocalToSpine(m, m.weaponAnchors.gripPoint, _rightHandTarget);
    weaponLocalToSpine(m, m.weaponAnchors.foregripPoint, _leftHandTarget);
    solveArmIK(m.rightArmPivot, m.rightElbowPivot, _rightHandTarget, _hintRightNormal);
    solveArmIK(m.leftArmPivot, m.leftElbowPivot, _leftHandTarget, _hintLeftNormal);
  }
  if (m.handMagMesh) m.handMagMesh.visible = false;
  if (m.magPivot) m.magPivot.visible = true;
  if (m.feedCoverPivot) m.feedCoverPivot.rotation.x = 0;
  if (m.barrelSwingPivot) m.barrelSwingPivot.rotation.y = 0;
  if (m.bipodPivot) m.bipodPivot.rotation.x = 1.48;
}

// Full Tactical Infantry Animation Engine + Realistic 5-Phase Human Knockdown & Technical Get-Up!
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
    prevX,
    prevZ
  } = state;

  const m = unit.model;
  const role = unit.definition.soldierRole || "rifle";
  const sq = unit.sq || {
    state: "patrol",
    headYaw: 0,
    headTargetYaw: 0,
    crouchAmt: 0,
    signalTimer: 0,
    recoilKick: 0,
    boltCycleTimer: 0,
    dryBoltLocked: false,
    reloadTimer: 0,
    reloadDuration: 1.85,
    bipodDeployed: false,
    healAnimTimer: 0,
    celebratePhase: unit.phase
  };

  const dMoveX = unit.group.position.x - prevX;
  const dMoveZ = unit.group.position.z - prevZ;
  const moveDist = Math.hypot(dMoveX, dMoveZ);
  const strideActive = isMoving && moveDist > 1e-4;
  if (strideActive) {
    unit.walkPhase += THREE.MathUtils.clamp(moveDist / 0.34, 0, 28 * simDt);
  }

  const lerpFast = Math.min(1, 14 * simDt);
  const lerpMed = Math.min(1, 10 * simDt);
  const crouch = THREE.MathUtils.clamp(sq.crouchAmt || 0, 0, 1);
  const isAirLaunched = Boolean(unit.flipAir || unit.flipRecoverAir);
  const isDowned = Boolean(isFlipped);
  const isGettingUp = Boolean(isRighting);
  const isKnocked = isAirLaunched || isDowned || isGettingUp;
  const isReloading = !isKnocked && sq.state === "reload" && sq.reloadTimer > 0;
  const reloadP = isReloading ? 1 - sq.reloadTimer / Math.max(0.1, sq.reloadDuration) : 0;
  const isKneeling = !strideActive && !isKnocked && crouch >= 0.45 && sq.state !== "celebrate";
  const aiming =
    !isKnocked &&
    !isReloading &&
    (sq.state === "counter" || sq.state === "cover_fire" || sq.state === "support_heal" || unit.attackAnimTimer > 0);
  const signaling = !isKnocked && !isReloading && (sq.signalTimer || 0) > 0;

  // ===========================================================================
  // 1. LOWER BODY: PELVIS + 3-SEGMENT LEGS
  //    Handles: Knockdown Launch -> Supine Impact Bounce -> Technical Get-Up ->
  //             Single-Knee Shooting -> Combat Glide!
  // ===========================================================================
  const baseHipY = m.pelvisPivot?.userData?.baseY ?? 0.71;
  if (m.pelvisPivot) {
    let targetHipY = baseHipY;
    if (isAirLaunched) {
      targetHipY = baseHipY - 0.06;
    } else if (isDowned) {
      if (flipProgress < 0.22) {
        // Kinetic energy-dissipating bounce off ground on back impact!
        const bounce = Math.sin((flipProgress / 0.22) * Math.PI) * 0.14;
        targetHipY = baseHipY - 0.08 + bounce;
      } else if (flipProgress < 0.44) {
        // Settled supine on ground
        targetHipY = baseHipY - 0.08;
      } else if (flipProgress < 0.72) {
        // Post-Up: hip grounded as torso props up on support hand
        targetHipY = baseHipY - 0.14;
      } else {
        // Hip Bridge & Leg Sweep Under: pelvis rises smoothly into crouching lunge height!
        const st = (flipProgress - 0.72) / 0.28;
        targetHipY = THREE.MathUtils.lerp(baseHipY - 0.14, baseHipY - 0.26, st);
      }
    } else if (isGettingUp) {
      // Dynamic push-off from crouching lunge straight back to athletic standing height!
      const sm = rightProgress * rightProgress * (3 - 2 * rightProgress);
      targetHipY = THREE.MathUtils.lerp(baseHipY - 0.26, baseHipY - 0.04, sm);
    } else if (isKneeling) {
      targetHipY = baseHipY - 0.27 * Math.min(1, crouch / 0.75);
    } else if (strideActive) {
      const glideDrop = 0.06 + crouch * 0.09;
      const microStep = Math.abs(Math.sin(unit.walkPhase)) * 0.018;
      targetHipY = baseHipY - glideDrop + microStep;
    } else if (sq.state === "celebrate") {
      targetHipY = baseHipY + Math.abs(Math.sin(elapsed * 8.2 + sq.celebratePhase)) * 0.16;
    } else {
      targetHipY = baseHipY - crouch * 0.16 + Math.sin(elapsed * 2.4 + unit.phase) * 0.006;
    }
    m.pelvisPivot.position.y += (targetHipY - m.pelvisPivot.position.y) * lerpFast;
  }

  for (let i = 0; i < m.legs.length; i++) {
    const leg = m.legs[i];
    const isLeft = (leg.userData?.side ?? 1) > 0;
    const knee = leg.userData?.kneePivot;
    const ankle = leg.userData?.anklePivot;

    if (isAirLaunched) {
      // REALISTIC BACKWARD LAUNCH POSTURE: legs fly forward & upward loosely from inertia!
      const airWave = Math.sin(elapsed * 11 + unit.phase + i * 1.4) * 0.18;
      const tHip = (isLeft ? -0.78 : -0.56) + airWave;
      const tKnee = (isLeft ? 0.58 : 0.85) - airWave * 0.5;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += ((isLeft ? 0.16 : -0.18) - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (0.28 - ankle.rotation.x) * lerpFast;
    } else if (isDowned) {
      // REALISTIC SUPINE LANDING -> WIND-KNOCKED-OUT -> BJJ TECHNICAL GET-UP LEGS!
      let tHip = 0, tKnee = 0.25, tAnkle = 0.1, tSpread = isLeft ? 0.14 : -0.14;
      if (flipProgress < 0.22) {
        // Impact shock absorption: knees fold sharply up toward chest on landing!
        const bt = Math.sin((flipProgress / 0.22) * Math.PI);
        tHip = -0.75 - bt * 0.35;
        tKnee = 0.95 + bt * 0.55;
        tAnkle = 0.15;
      } else if (flipProgress < 0.44) {
        // Downed supine: legs sprawl loosely, one knee slightly bent, catching breath
        tHip = isLeft ? -0.45 : -0.18;
        tKnee = isLeft ? 0.85 : 0.32;
        tAnkle = 0.12;
      } else if (flipProgress < 0.72) {
        // TECHNICAL GET-UP PHASE 1 (Post-Up): Left foot plants flat on ground (deep 110 deg knee bend), right leg extended forward guarding!
        tHip = isLeft ? -1.25 : -0.22;
        tKnee = isLeft ? 1.72 : 0.28;
        tAnkle = isLeft ? -0.42 : 0.1;
        tSpread = isLeft ? 0.2 : -0.14;
      } else {
        // TECHNICAL GET-UP PHASE 2 (Hip Bridge & Tactical Leg Sweep Under!):
        // Right leg sweeps smoothly back underneath into a single-knee crouching combat base!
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
      // Extend smoothly from crouching combat lunge straight back upright!
      const sm = rightProgress * rightProgress * (3 - 2 * rightProgress);
      const tHip = isLeft ? THREE.MathUtils.lerp(-1.16, -0.18, sm) : THREE.MathUtils.lerp(0.28, 0.14, sm);
      const tKnee = isLeft ? THREE.MathUtils.lerp(1.24, 0.2, sm) : THREE.MathUtils.lerp(1.46, 0.2, sm);
      const tAnkle = isLeft ? -0.06 : THREE.MathUtils.lerp(-0.42, -0.08, sm);
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += ((isLeft ? 0.08 : -0.08) - leg.rotation.z) * lerpFast;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (isKneeling) {
      const k = Math.min(1, crouch / 0.75);
      const tHip = isLeft ? -1.18 * k : 0.26 * k;
      const tKnee = isLeft ? 1.24 * k : 1.48 * k;
      const tAnkle = isLeft ? -0.06 * k : -0.45 * k;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpMed;
      leg.rotation.z += ((isLeft ? 0.14 : -0.08) - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpMed;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpMed;
    } else if (strideActive) {
      const p = unit.walkPhase + (leg.userData?.gaitPhase || 0);
      const amp = sq.state === "evade" ? 0.72 : 0.56;
      const swing = Math.sin(p) * amp;
      const lift = Math.max(0, -Math.cos(p));
      const baseFlex = 0.28 + crouch * 0.26;
      const tHip = swing - baseFlex;
      const tKnee = baseFlex * 1.45 + lift * 0.68;
      const tAnkle = -swing * 0.35 - lift * 0.22;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpFast;
      leg.rotation.z += ((isLeft ? 0.05 : -0.05) - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (tAnkle - ankle.rotation.x) * lerpFast;
    } else if (sq.state === "celebrate") {
      const hop = Math.abs(Math.sin(elapsed * 8.2 + sq.celebratePhase));
      leg.rotation.x += (-hop * 0.32 - leg.rotation.x) * lerpFast;
      if (knee) knee.rotation.x += (hop * 0.6 - knee.rotation.x) * lerpFast;
      if (ankle) ankle.rotation.x += (0.15 * hop - ankle.rotation.x) * lerpFast;
    } else {
      const tHip = (isLeft ? -0.18 : 0.14) - crouch * 0.35;
      const tKnee = 0.2 + crouch * 0.68;
      leg.rotation.x += (tHip - leg.rotation.x) * lerpMed;
      leg.rotation.z += ((isLeft ? 0.07 : -0.07) - leg.rotation.z) * lerpMed;
      if (knee) knee.rotation.x += (tKnee - knee.rotation.x) * lerpMed;
      if (ankle) ankle.rotation.x += (-0.08 - ankle.rotation.x) * lerpMed;
    }
  }

  // ===========================================================================
  // 2. UPPER TORSO TURRET (Whiplash Arch, Downed Chest Heave, Post-Up Sit-Up, Bladed Aim!)
  // ===========================================================================
  const spine = m.spinePivot;
  if (spine) {
    let spPitch = 0.06;
    let spYaw = -0.22;
    let spRoll = 0;

    if (isAirLaunched) {
      // Hyperextended backward spine arch from impact torque!
      spPitch = -0.34;
      spYaw = unit.flipSide * 0.22;
      spRoll = unit.flipSide * 0.18;
    } else if (isDowned) {
      if (flipProgress < 0.22) {
        spPitch = 0.18; // Curling slightly inward on breakfall impact
        spYaw = 0;
      } else if (flipProgress < 0.44) {
        // Heavy wind-knocked-out chest heave!
        spPitch = 0.08 + Math.sin(elapsed * 8.5 + unit.phase) * 0.07;
        spYaw = unit.flipSide * 0.18;
      } else if (flipProgress < 0.72) {
        // Crunching torso forward as support hand posts on the dirt!
        spPitch = 0.42;
        spYaw = -0.24 * unit.flipSide;
        spRoll = unit.flipSide * 0.15;
      } else {
        // Driving weight forward over planted front knee!
        spPitch = 0.34;
        spYaw = -0.18;
      }
    } else if (isGettingUp) {
      spPitch = THREE.MathUtils.lerp(0.28, 0.08, rightProgress);
      spYaw = -0.22;
    } else if (sq.state === "evade") {
      spPitch = 0.32;
      spYaw = 0;
      spRoll = (sq.flankSign || 1) * 0.24;
    } else if (isReloading) {
      spPitch = isKneeling ? 0.22 : 0.16;
      spYaw = -0.14;
    } else if (aiming) {
      spPitch = (isKneeling ? 0.2 : 0.12) - (sq.recoilKick || 0) * 0.08;
      spYaw = -0.28;
    } else if (strideActive) {
      spPitch = 0.16;
      spYaw = sq.state === "cover_move" ? -0.14 : -0.18;
      spRoll = Math.sin(unit.walkPhase) * 0.035;
    }
    spine.rotation.x += (spPitch - spine.rotation.x) * lerpFast;
    spine.rotation.y += (spYaw - spine.rotation.y) * lerpFast;
    spine.rotation.z += (spRoll - spine.rotation.z) * lerpFast;
  }

  if (m.backpackPivot) {
    const baseY = m.backpackPivot.userData?.baseY ?? 0.22;
    m.backpackPivot.position.y = baseY + (strideActive ? Math.sin(unit.walkPhase * 2) * 0.015 : 0);
  }

  // ===========================================================================
  // 3. HEAD & NECK (Whiplash -> Breakfall Chin-Tuck -> Eyes on Threat During Technical Get-Up!)
  // ===========================================================================
  if (m.headPivot) {
    const spineYawComp = spine ? -spine.rotation.y : 0;
    let goalYaw = spineYawComp + (sq.headTargetYaw || 0);
    let headPitch = isReloading ? 0.12 : aiming ? 0.06 : sq.state === "alert" ? -0.06 : 0;
    let headRoll = aiming ? -0.14 : 0;

    if (isAirLaunched) {
      // Head lags backward from impact whiplash!
      headPitch = -0.38;
      goalYaw = unit.flipSide * 0.25;
      headRoll = unit.flipSide * 0.16;
    } else if (isDowned) {
      // Tuck chin tightly toward chest to protect occiput on impact & keep eyes glued to giant monster while rising!
      headPitch = flipProgress < 0.22 ? 0.45 : flipProgress < 0.44 ? 0.26 : 0.34;
      goalYaw = flipProgress < 0.44 ? unit.flipSide * 0.22 : 0;
      headRoll = 0;
    } else if (isGettingUp) {
      headPitch = 0.12;
      goalYaw = spineYawComp;
      headRoll = 0;
    }

    sq.headYaw = (sq.headYaw || 0) + (goalYaw - (sq.headYaw || 0)) * Math.min(1, 13 * simDt);
    m.headPivot.rotation.y = THREE.MathUtils.clamp(sq.headYaw, -1.1, 1.1);
    m.headPivot.rotation.x += (headPitch - m.headPivot.rotation.x) * lerpMed;
    m.headPivot.rotation.z += (headRoll - m.headPivot.rotation.z) * lerpMed;
  }

  // ===========================================================================
  // 4. WEAPON STANCE + MECHANICAL PARTS + EXACT 2-BONE ARM IK (Incl. Posting Hand on Ground!)
  // ===========================================================================
  const wp = m.weaponPivot;
  const anc = m.weaponAnchors;
  if (wp && anc) {
    const recoil = sq.recoilKick || 0;
    let wx = -0.095, wy = 0.275, wz = 0.235;
    let wrx = 0.52, wry = 0.22, wrz = 0.1;

    if (isAirLaunched || isDowned) {
      // Hold rifle tightly tucked across right chest/ribcage during fall & technical get-up (weapon retention!)
      wx = -0.09;
      wy = 0.21;
      wz = 0.19;
      wrx = 0.42;
      wry = 0.45;
      wrz = -0.45;
    } else if (isGettingUp) {
      wx = -0.085;
      wy = 0.255;
      wz = 0.22;
      wrx = 0.26;
      wry = 0.25;
      wrz = 0.05;
    } else if (isReloading) {
      const enter = Math.min(1, reloadP / 0.16);
      const exit = Math.min(1, (1 - reloadP) / 0.12);
      const blend = Math.min(enter, exit);
      wx = THREE.MathUtils.lerp(-0.08, -0.035, blend);
      wy = THREE.MathUtils.lerp(0.28, 0.26, blend);
      wz = THREE.MathUtils.lerp(0.23, 0.22, blend);
      wrx = THREE.MathUtils.lerp(0.05, -0.34, blend);
      wry = THREE.MathUtils.lerp(0.26, 0.42, blend);
      wrz = THREE.MathUtils.lerp(0, role === "support" ? -0.12 : -0.58, blend);
    } else if (aiming) {
      wx = -0.068;
      wy = 0.315 - (role === "support" ? 0.02 : 0);
      wz = 0.24 - recoil * 0.052;
      wrx = -recoil * 0.09;
      wry = spine ? -spine.rotation.y : 0.28;
      wrz = 0;
    } else if (sq.state === "alert" || signaling) {
      wx = -0.09;
      wy = 0.295;
      wz = 0.22;
      wrx = -0.38;
      wry = 0.22;
      wrz = -0.15;
    } else if (sq.state === "evade") {
      wx = -0.105;
      wy = 0.23;
      wz = 0.21;
      wrx = 0.32;
      wry = 0.35;
      wrz = 0.25;
    } else if (sq.state === "celebrate") {
      const wave = Math.sin(elapsed * 10 + sq.celebratePhase);
      wx = -0.11;
      wy = 0.44 + wave * 0.05;
      wz = 0.16;
      wrx = -1.15;
      wry = 0.1;
      wrz = -0.25;
    } else {
      wx = -0.085;
      wy = 0.255;
      wz = 0.235;
      wrx = 0.48;
      wry = 0.24;
      wrz = 0.1;
    }

    wp.position.x += (wx - wp.position.x) * lerpFast;
    wp.position.y += (wy - wp.position.y) * lerpFast;
    wp.position.z += (wz - wp.position.z) * lerpFast;
    wp.rotation.x += (wrx - wp.rotation.x) * lerpFast;
    wp.rotation.y += (wry - wp.rotation.y) * lerpFast;
    wp.rotation.z += (wrz - wp.rotation.z) * lerpFast;

    // --- WORKING MECHANICAL WEAPON PARTS ---
    if (m.boltMesh) {
      const restZ = m.boltMesh.userData?.restZ ?? 0.058;
      const openZ = m.boltMesh.userData?.openZ ?? 0.015;
      const boltOpen = sq.dryBoltLocked || (sq.boltCycleTimer || 0) > 0;
      const goalBoltZ = boltOpen ? openZ : restZ;
      m.boltMesh.position.z += (goalBoltZ - m.boltMesh.position.z) * Math.min(1, 38 * simDt);
    }
    if (m.bipodPivot) {
      const goalBipod = sq.bipodDeployed && !isReloading && !isKnocked ? 0.0 : 1.48;
      m.bipodPivot.rotation.x += (goalBipod - m.bipodPivot.rotation.x) * lerpFast;
    }
    if (m.feedCoverPivot) {
      const openCover = isReloading && reloadP >= 0.16 && reloadP <= 0.72;
      const goalCover = openCover ? 1.26 : 0;
      m.feedCoverPivot.rotation.x += (goalCover - m.feedCoverPivot.rotation.x) * lerpFast;
    }
    if (m.ammoBeltMesh) {
      m.ammoBeltMesh.visible = !isReloading || reloadP < 0.16 || reloadP >= 0.56;
      if (recoil > 0.1) m.ammoBeltMesh.position.y = Math.sin(elapsed * 65) * 0.009;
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

    // --- COMPUTE EXACT 2-BONE ARM IK TARGETS ---
    weaponLocalToSpine(m, anc.gripPoint, _rightHandTarget);
    weaponLocalToSpine(m, anc.foregripPoint, _leftHandTarget);

    let leftHint = _hintLeftNormal;

    if (isAirLaunched) {
      // Right hand retains pistol grip tightly; left arm flings wide out instinctively to brace fall!
      _leftHandTarget.set(0.42, 0.36, 0.16);
      leftHint = _hintLeftSignal;
    } else if (isDowned) {
      if (flipProgress < 0.44) {
        // Breakfall slap-out: left arm planted wide & back on the grass to absorb impact!
        _leftHandTarget.set(0.44, 0.08, -0.18);
        leftHint = _hintPostGround;
      } else if (flipProgress < 0.85) {
        // TECHNICAL GET-UP POSTING HAND: left palm drives firmly down behind/beside hip into the ground to push hips up!
        _leftHandTarget.set(0.32, -0.06, -0.26);
        leftHint = _hintPostGround;
      } else {
        // Push-off & bring left hand smoothly back up toward rifle foregrip!
        const t = (flipProgress - 0.85) / 0.15;
        _tmpA.set(0.32, -0.06, -0.26);
        _leftHandTarget.lerpVectors(_tmpA, _leftHandTarget, t);
      }
    } else if (sq.state === "celebrate") {
      const pump = Math.sin(elapsed * 12 + sq.celebratePhase) * 0.08;
      _leftHandTarget.set(0.24, 0.62 + pump, 0.12);
      leftHint = _hintLeftSignal;
    } else if (signaling) {
      const wave = Math.sin(elapsed * 14) * 0.04;
      _leftHandTarget.set(0.25, 0.56 + wave, 0.14);
      leftHint = _hintLeftSignal;
    } else if (sq.healAnimTimer > 0) {
      _leftHandTarget.set(0.2, 0.32, 0.36);
    } else if (isReloading) {
      const pouch = m.pouchAnchor || _tmpA.set(0.055, 0.155, 0.165);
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
  // 5. TACTICAL OVERLAYS & GROUND MARKERS
  // ===========================================================================
  const groundMarkerY = groundY - unit.group.position.y + 0.024;
  if (m.coverArc) {
    const showCover = unit.alive && !unit.dying && Boolean(sq.inCover) && !isKnocked;
    m.coverArc.visible = showCover;
    if (showCover) {
      m.coverArc.position.y = Math.max(groundMarkerY + 0.012, 0.032);
      if (m.coverArc.material) {
        m.coverArc.material.opacity = 0.72 + Math.sin(elapsed * 7 + unit.phase) * 0.16;
      }
    }
  }
  if (m.alertChevron) {
    const showAlert = unit.alive && !unit.dying && (signaling || sq.state === "alert");
    m.alertChevron.visible = showAlert;
    if (showAlert) {
      m.alertChevron.position.y = 1.56 + Math.sin(elapsed * 16) * 0.06;
      m.alertChevron.rotation.y = elapsed * 4.5;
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
      const baseR = Math.max(0.55, unit.definition.radius * 1.12);
      hr.scale.setScalar(baseR * pulse);
      if (hr.material?.color) {
        hr.material.color.setHex(unit.isSelected ? 0xffffff : unit.isHovered ? 0xfef08a : 0xfb923c);
        hr.material.opacity = unit.isSelected || unit.isHovered ? 0.94 : Math.min(0.85, (unit.targetGlowTimer || 0) * 2.2);
      }
    }
  }

  if (!unit.dying) {
    if (Math.abs(unit.hitTilt || 0) > 0.004 && !isKnocked) {
      unit.group.rotation.z += unit.hitTilt * 0.3;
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
