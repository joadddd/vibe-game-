import * as THREE from "three";
import { evalGaitCycle } from "./helpers.js";

export function updateWingsAndHover(unit, elapsed, simDt, floorY) {
  if (Array.isArray(unit.model.wings)) {
    if (unit.model.foldedWings) {
      const airborne = unit.group.position.y > floorY + 0.18 || unit.jumpAirActive;
      for (const wing of unit.model.wings) {
        const side = wing.userData?.side || 1;
        if (airborne) {
          wing.rotation.y += (-side * 0.62 - wing.rotation.y) * Math.min(1, 16 * simDt);
          wing.rotation.z = side * (0.28 + Math.sin(elapsed * 34 + unit.phase) * 0.52);
        } else {
          wing.rotation.y += (side * 0.04 - wing.rotation.y) * Math.min(1, 12 * simDt);
          wing.rotation.z += (side * 0.06 - wing.rotation.z) * Math.min(1, 12 * simDt);
        }
      }
    } else {
      const isBee = unit.id === "bee";
      const isGusting = unit.id === "butterfly" && unit.gustAnimTimer > 0;
      const freq = isBee ? (unit.hasteTimer > 0 ? 58 : 46) : isGusting ? 28 : 9.5;
      const amp = isBee ? 0.48 : isGusting ? 1.12 : 0.9;
      for (const wing of unit.model.wings) {
        const side = wing.userData?.side || 1;
        const baseZ = wing.userData?.baseZ || 0;
        wing.rotation.z = baseZ + side * Math.sin(elapsed * freq + unit.phase) * amp;
      }
    }
  }

  if (unit.model.hoverGroup && typeof unit.model.hoverHeight === "number") {
    let baseHover = unit.model.hoverHeight;
    if (unit.rootTimer > 0) baseHover = 0.28;
    else if (unit.id === "bee" && unit.beeDiving) baseHover = 0.38;
    else if (unit.id === "butterfly" && unit.lowFlutterTimer > 0) baseHover = 0.34;
    const bob = unit.rootTimer > 0
      ? 0
      : unit.id === "butterfly"
        ? -Math.sin(elapsed * (unit.lowFlutterTimer > 0 ? 6.5 : 9.5) + unit.phase) * (unit.lowFlutterTimer > 0 ? 0.08 : 0.18)
        : Math.sin(elapsed * 5 + unit.phase) * 0.09;
    unit.model.hoverGroup.position.y += (baseHover + bob - unit.model.hoverGroup.position.y) * Math.min(1, 10 * simDt);
  }
}

export function updateLegsAndBodyPose(unit, state) {
  const {
    elapsed,
    simDt,
    groundY = 0,
    floorY,
    isMoving,
    isCoiling,
    isGrappling,
    isGrappled,
    isFlipped,
    isRighting,
    flipProgress,
    incapacitated,
    isDrowning = false,
    isSwimming = false,
    inDeepWater = false,
    prevX,
    prevZ,
    kbSpeed
  } = state;

  // 1:1 walkPhase sync with active forward/backward travel + in-place turning
  const dMoveX = unit.group.position.x - prevX;
  const dMoveZ = unit.group.position.z - prevZ;
  const signedDist = dMoveX * Math.sin(unit.group.rotation.y) + dMoveZ * Math.cos(unit.group.rotation.y);
  const strideActive = isMoving && Math.abs(signedDist) > 1e-4;
  let yawDelta = unit.group.rotation.y - (unit.prevYaw ?? unit.group.rotation.y);
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  const isTurning = !strideActive && !incapacitated && !isCoiling && !isGrappling && Math.abs(yawDelta) > 0.008;

  if (strideActive) {
    unit.walkPhase += THREE.MathUtils.clamp(signedDist / unit.stridePerRad, -36 * simDt, 36 * simDt);
  } else if (isTurning) {
    unit.walkPhase += THREE.MathUtils.clamp(Math.abs(yawDelta) * 1.45, 0, 14 * simDt);
  }
  if (unit.inCombatRange && !incapacitated) {
    unit.combatCycle += simDt * 7.5;
  }
  if (unit.id === "bee" && isMoving && !unit.sacrificing) {
    unit.pitchAnim = 0.22;
  }

  // Biomechanical 2-joint leg articulation
  const legDamp = Math.exp(-10 * simDt);
  for (let i = 0; i < unit.model.legs.length; i++) {
    const leg = unit.model.legs[i];
    const side = leg.userData?.side ?? (i % 2 === 0 ? -1 : 1);
    const knee = leg.userData?.kneePivot;
    const role = leg.userData?.legRole || "mid";

    if (isDrowning) {
      // Frantic panicked paddling & thrashing while swimming/struggling in deep lake water!
      const thrash = elapsed * 28 + unit.phase + i * 1.15;
      leg.rotation.y = -side * Math.sin(thrash) * 0.54;
      leg.rotation.z = side * (0.32 + Math.sin(thrash * 1.25) * 0.42);
      if (knee) knee.rotation.z = side * Math.cos(thrash * 1.3) * 0.5;
    } else if (isSwimming && unit.id === "centipede") {
      // Tuck legs sleekly along body with gentle aquatic paddling pulses
      const paddle = Math.sin(elapsed * 14 + unit.phase - i * 0.45);
      leg.rotation.y = -side * (0.32 + paddle * 0.18);
      leg.rotation.z = side * (0.22 + Math.max(0, paddle) * 0.12);
      if (knee) knee.rotation.z = -side * 0.24;
    } else if (inDeepWater && unit.id === "spider" && !unit.attackAnimTimer) {
      // Raft-spider (Dolomedes) wide surface-tension leg splay & crisp rowing strokes!
      const row = Math.sin(elapsed * 11 + unit.phase + i * 0.85);
      leg.rotation.y = -side * (0.22 + row * 0.34);
      leg.rotation.z = side * (0.18 + Math.max(0, row) * 0.16);
      if (knee) knee.rotation.z = side * (-0.18 + row * 0.14);
    } else if (inDeepWater && unit.id === "grasshopper" && leg.userData?.isGrasshopperHind && !unit.kickAnimTimer && unit.jumpWindup <= 0) {
      // Grasshopper rhythmic hind-leg oar strokes propelling across deep water!
      const oar = Math.sin(elapsed * 9.5 + unit.phase);
      leg.rotation.x = 0.25 + oar * 0.38;
      leg.rotation.y = -side * (0.25 + oar * 0.42);
      leg.rotation.z = side * 0.24;
      if (knee) {
        knee.rotation.x = -0.35 - oar * 0.52;
        knee.rotation.z = side * 0.16;
      }
    } else if (isFlipped || unit.flipAir || unit.flipRecoverAir || isGrappled) {
      if (isFlipped && flipProgress >= 0.62) {
        // Phase 2 Righting: Leverage & Overturn
        const pushPhase = elapsed * 20 + unit.phase + i * 0.7;
        if (side === unit.flipSide) {
          leg.rotation.y = -side * Math.sin(pushPhase) * 0.18;
          leg.rotation.z = side * (0.08 + Math.max(0, Math.sin(pushPhase)) * 0.28);
          if (knee) knee.rotation.z = side * (0.42 + Math.cos(pushPhase) * 0.22);
        } else {
          leg.rotation.y = -side * Math.sin(pushPhase * 1.35) * 0.56;
          leg.rotation.z = side * (0.38 + Math.sin(pushPhase * 1.2) * 0.42);
          if (knee) knee.rotation.z = side * Math.cos(pushPhase * 1.3) * 0.58;
        }
      } else {
        // Phase 1 Righting: Search kicking / airborne / grappled kicking
        const kickPhase = elapsed * 26 + unit.phase + i * 0.9;
        leg.rotation.y = -side * Math.sin(kickPhase) * 0.4;
        leg.rotation.z = side * (0.28 + Math.sin(kickPhase * 1.15) * 0.34);
        if (knee) knee.rotation.z = side * Math.cos(kickPhase * 1.2) * 0.48;
      }
      if (leg.userData?.isGrasshopperHind) {
        leg.rotation.x *= legDamp;
        if (knee) knee.rotation.x *= legDamp;
      }
    } else if (unit.id === "grasshopper" && leg.userData?.isGrasshopperHind) {
      if (unit.jumpWindup > 0) {
        leg.rotation.x += (-0.36 - leg.rotation.x) * Math.min(1, 20 * simDt);
        leg.rotation.y *= legDamp;
        leg.rotation.z *= legDamp;
        if (knee) {
          knee.rotation.x += (0.58 - knee.rotation.x) * Math.min(1, 20 * simDt);
          knee.rotation.z *= legDamp;
        }
      } else if (unit.group.position.y > floorY + 0.22) {
        leg.rotation.x += (0.52 - leg.rotation.x) * Math.min(1, 14 * simDt);
        leg.rotation.y *= legDamp;
        leg.rotation.z *= legDamp;
        if (knee) {
          knee.rotation.x += (-0.82 - knee.rotation.x) * Math.min(1, 14 * simDt);
          knee.rotation.z *= legDamp;
        }
      } else if (unit.kickAnimTimer > 0) {
        const kt = 1 - unit.kickAnimTimer / 0.42;
        leg.rotation.x *= legDamp;
        if (knee) knee.rotation.x *= legDamp;
        if (kt < 0.28) {
          const p = kt / 0.28;
          leg.rotation.y = side * 0.24 * p;
          leg.rotation.z = -side * 0.14 * p;
          if (knee) knee.rotation.z = -side * 0.36 * p;
        } else if (kt < 0.68) {
          const p = Math.sin(((kt - 0.28) / 0.4) * Math.PI);
          leg.rotation.y = -side * 0.72 * p;
          leg.rotation.z = side * 0.45 * p;
          if (knee) knee.rotation.z = side * 0.68 * p;
        } else {
          const p = 1 - (kt - 0.68) / 0.32;
          leg.rotation.y = -side * 0.25 * p;
          leg.rotation.z = side * 0.15 * p;
          if (knee) knee.rotation.z = side * 0.2 * p;
        }
      } else if (strideActive || isTurning) {
        const { swing, lift, stance } = evalGaitCycle(unit.walkPhase + (leg.userData?.gaitPhase ?? i * 1.1));
        leg.rotation.x *= legDamp;
        leg.rotation.y = -side * swing * 0.22;
        leg.rotation.z = side * lift * 0.22;
        if (knee) {
          knee.rotation.x *= legDamp;
          knee.rotation.z = side * (stance * 0.06 - lift * 0.26);
        }
      } else if (unit.inCombatRange) {
        const sh = Math.sin(unit.combatCycle + (leg.userData?.gaitPhase ?? i * 1.1));
        leg.rotation.x *= legDamp;
        leg.rotation.y = -side * sh * 0.09;
        leg.rotation.z = side * Math.max(0, sh) * 0.08;
        if (knee) {
          knee.rotation.x *= legDamp;
          knee.rotation.z = side * (0.04 - Math.max(0, sh) * 0.1);
        }
      } else {
        leg.rotation.x *= legDamp;
        leg.rotation.y *= legDamp;
        leg.rotation.z *= legDamp;
        if (knee) {
          knee.rotation.x *= legDamp;
          knee.rotation.z *= legDamp;
        }
      }
    } else if (isCoiling) {
      leg.rotation.y *= legDamp;
      leg.rotation.z += (side * 0.12 - leg.rotation.z) * Math.min(1, 10 * simDt);
      if (knee) knee.rotation.z += (-side * 0.35 - knee.rotation.z) * Math.min(1, 10 * simDt);
    } else if (isGrappling) {
      const bracePulse = Math.sin(elapsed * 16 + i * 0.8) * 0.04;
      const hindBrace = role === "hind" ? 0.18 : 0.06;
      leg.rotation.y = -side * (role === "front" ? 0.22 : -0.14) + side * bracePulse;
      leg.rotation.z = side * (0.05 + Math.max(0, bracePulse));
      if (knee) knee.rotation.z = side * (hindBrace + bracePulse);
    } else if (unit.id === "spider" && unit.group.position.y > floorY + 0.1) {
      leg.rotation.y *= legDamp;
      leg.rotation.z += (side * 0.05 - leg.rotation.z) * Math.min(1, 12 * simDt);
      if (knee) knee.rotation.z += (side * 0.32 - knee.rotation.z) * Math.min(1, 12 * simDt);
    } else if (unit.attackAnimTimer > 0) {
      const at = 1 - unit.attackAnimTimer / Math.max(0.1, unit.attackAnimDuration || 0.38);
      const pulse = Math.sin(at * Math.PI);
      if (unit.id === "spider") {
        if (role === "front" || i === 0 || i === 4) {
          const strikeLift = at < 0.45 ? Math.sin((at / 0.45) * Math.PI * 0.5) * 0.78 : (1 - (at - 0.45) / 0.55) * 0.78;
          leg.rotation.y = -side * 0.36 * pulse;
          leg.rotation.z = side * strikeLift;
          if (knee) knee.rotation.z = side * (at < 0.45 ? -0.45 * strikeLift : 0.32 * pulse);
        } else {
          leg.rotation.y = -side * (role === "hind" ? -0.16 : 0.12) * pulse;
          leg.rotation.z = side * 0.06 * pulse;
          if (knee) knee.rotation.z = side * 0.22 * pulse;
        }
      } else if (unit.id === "rhino") {
        if (at < 0.35) {
          const c = at / 0.35;
          leg.rotation.y = -side * 0.14 * c;
          leg.rotation.z = -side * 0.08 * c;
          if (knee) knee.rotation.z = -side * 0.24 * c;
        } else if (at < 0.78) {
          const e = Math.sin(((at - 0.35) / 0.43) * Math.PI);
          leg.rotation.y = -side * 0.24 * e;
          leg.rotation.z = side * 0.22 * e;
          if (knee) knee.rotation.z = side * 0.28 * e;
        } else {
          const r = 1 - (at - 0.78) / 0.22;
          leg.rotation.y = -side * 0.1 * r;
          leg.rotation.z = side * 0.06 * r;
          if (knee) knee.rotation.z = side * 0.08 * r;
        }
      } else {
        const alt = i % 2 === 0 ? 1 : -1;
        if (role === "front") {
          leg.rotation.y = -side * (0.34 * pulse + alt * 0.08 * pulse);
          leg.rotation.z = side * 0.26 * pulse;
          if (knee) knee.rotation.z = -side * 0.22 * pulse;
        } else {
          leg.rotation.y = -side * (-0.2 * pulse + alt * 0.06 * pulse);
          leg.rotation.z = side * 0.08 * pulse;
          if (knee) knee.rotation.z = side * 0.18 * pulse;
        }
      }
    } else if (strideActive || isTurning) {
      const swingAmp = leg.userData?.swingAmp ?? 0.38;
      const liftAmp = leg.userData?.liftAmp ?? 0.26;
      const kneeFlexAmp = leg.userData?.kneeFlexAmp ?? 0.3;
      const stanceExtendAmp = leg.userData?.stanceExtendAmp ?? 0.06;
      const { swing, lift, stance } = evalGaitCycle(unit.walkPhase + (leg.userData?.gaitPhase ?? i * 1.1));
      leg.rotation.y = -side * swing * swingAmp;
      leg.rotation.z = side * lift * liftAmp;
      if (knee) knee.rotation.z = side * (stance * stanceExtendAmp - lift * kneeFlexAmp);
    } else if (unit.inCombatRange) {
      const { swing, lift, stance } = evalGaitCycle(unit.combatCycle + (leg.userData?.gaitPhase ?? i * 1.1));
      leg.rotation.y = -side * swing * 0.16;
      leg.rotation.z = side * lift * 0.14;
      if (knee) knee.rotation.z = side * (stance * 0.05 - lift * 0.18);
    } else if (kbSpeed > 0.9 && unit.group.position.y <= floorY + 0.1) {
      const skid = Math.sin(elapsed * 18 + i * 1.1);
      leg.rotation.y = -side * skid * 0.18;
      leg.rotation.z = side * 0.08;
      if (knee) knee.rotation.z = side * (0.2 + skid * 0.08);
    } else {
      const breathe = Math.sin(elapsed * 2.4 + unit.phase + i * 0.7) * 0.025;
      leg.rotation.y = leg.rotation.y * legDamp - side * breathe;
      leg.rotation.z = leg.rotation.z * legDamp + side * Math.max(0, breathe) * 0.6;
      if (knee) knee.rotation.z = knee.rotation.z * legDamp - side * Math.max(0, breathe) * 0.8;
    }
  }

  // Species-authentic body rock / banking / buoyancy sway
  if (!isFlipped && !isRighting && !unit.flipAir && !unit.flipRecoverAir && !(unit.group.position.y > floorY + 0.05 && Math.abs(unit.airSpin) > 0.01)) {
    if (isDrowning) {
      // Unsteady pitching & rolling while struggling in deep water
      const roll = Math.sin(elapsed * 12.5 + unit.phase) * 0.34;
      const pitch = -0.22 + Math.cos(elapsed * 10.2 + unit.phase) * 0.18;
      unit.group.rotation.z += (roll - unit.group.rotation.z) * Math.min(1, 12 * simDt);
      unit.group.rotation.x += (pitch - unit.group.rotation.x) * Math.min(1, 12 * simDt);
    } else if (inDeepWater && !isSwimming) {
      // Buoyant rocking when wading deeply submerged or skimming across the deep lake
      const waveRock = Math.sin(elapsed * 4.4 + unit.phase) * (unit.id === "spider" ? 0.06 : 0.095);
      unit.group.rotation.z += (waveRock - unit.group.rotation.z) * Math.min(1, 8 * simDt);
      if (unit.id === "mantis") {
        // Mantis keeps raptorial arms & thorax tilted proudly above deep lake water!
        unit.group.rotation.x += (-0.36 - unit.group.rotation.x) * Math.min(1, 8 * simDt);
      } else if (unit.id === "rhino" || unit.id === "stag_beetle") {
        // Heavy armored beetles tilt their horns/pincers slightly upward as they plow through deep water!
        const pitchWave = -0.14 + Math.cos(elapsed * 3.2 + unit.phase) * 0.045;
        unit.group.rotation.x += (pitchWave - unit.group.rotation.x) * Math.min(1, 6 * simDt);
      }
    } else if (unit.id === "mantis") {
      const sway = Math.sin(elapsed * 3.8 + unit.phase) * 0.07;
      unit.group.rotation.z += (sway - unit.group.rotation.z) * Math.min(1, 8 * simDt);
    } else if (unit.id === "cockroach" && strideActive) {
      const wobble = Math.sin(unit.walkPhase * 1.4) * 0.065;
      unit.group.rotation.z += (wobble - unit.group.rotation.z) * Math.min(1, 12 * simDt);
    } else if ((unit.id === "rhino" || unit.id === "stag_beetle") && strideActive) {
      const rock = Math.sin(unit.walkPhase) * 0.045;
      unit.group.rotation.z += (rock - unit.group.rotation.z) * Math.min(1, 10 * simDt);
    } else if (unit.id === "bee" || unit.id === "butterfly") {
      const bankRoll = THREE.MathUtils.clamp(-yawDelta * 8, -0.42, 0.42);
      unit.group.rotation.z += (bankRoll - unit.group.rotation.z) * Math.min(1, 10 * simDt);
      if (unit.id === "butterfly") {
        const tilt = Math.sin(elapsed * 9.5 + unit.phase) * 0.08;
        unit.group.rotation.x += (tilt - unit.group.rotation.x) * Math.min(1, 8 * simDt);
      }
    } else if (unit.inCombatRange) {
      const combatRock = Math.sin(unit.combatCycle * 0.7) * 0.035;
      unit.group.rotation.z += (combatRock - unit.group.rotation.z) * Math.min(1, 8 * simDt);
    } else {
      unit.group.rotation.z *= Math.exp(-8 * simDt);
    }
  }

  // Centipede S-wave body undulation: normal crawling vs aquatic water-snake swimming!
  if (Array.isArray(unit.model.segments) && !unit.coilTimer) {
    const damp = Math.exp(-8 * simDt);
    const lerpT = Math.min(1, 12 * simDt);
    for (let idx = 0; idx < unit.model.segments.length; idx++) {
      const seg = unit.model.segments[idx];
      const base = seg.userData?.basePos;
      if (base) {
        if (isSwimming) {
          // Authentic water-snake pose: head & neck raised clear above surface, sinuous high-amp S-wave body!
          const swimPhase = elapsed * 9.2 + unit.phase - idx * 0.46;
          const amp = idx === 0 ? 0.1 : Math.min(0.36, 0.14 + idx * 0.018);
          const targetX = Math.sin(swimPhase) * amp;
          const targetYaw = Math.cos(swimPhase) * 0.36;
          const headLift = idx === 0 ? 0.32 : idx === 1 ? 0.2 : idx === 2 ? 0.1 : 0;
          const headPitch = idx === 0 ? -0.36 : idx === 1 ? -0.22 : idx === 2 ? -0.1 : 0;
          seg.position.x += (targetX - seg.position.x) * lerpT;
          seg.position.y += (base.y + headLift - seg.position.y) * lerpT;
          seg.position.z += (base.z - seg.position.z) * lerpT;
          seg.rotation.y += (targetYaw - seg.rotation.y) * lerpT;
          seg.rotation.x += (headPitch - seg.rotation.x) * lerpT;
        } else {
          const wavePhase = unit.walkPhase - idx * 0.45;
          const targetX = strideActive ? Math.sin(wavePhase) * 0.16 : base.x + Math.sin(elapsed * 2.2 + unit.phase - idx * 0.35) * 0.03;
          const targetYaw = strideActive ? Math.cos(wavePhase) * 0.22 : (base.restYaw || 0);
          seg.position.x += (targetX - seg.position.x) * lerpT;
          seg.position.y += (base.y - seg.position.y) * lerpT;
          seg.position.z += (base.z - seg.position.z) * lerpT;
          seg.rotation.y += (targetYaw - seg.rotation.y) * lerpT;
          seg.rotation.x *= damp;
        }
      }
    }
  }

  // Contact shadow + ground team ring + selection/target highlight ring
  const groundMarkerY = groundY - unit.group.position.y + 0.024;
  if (unit.model.contactShadow) {
    const cs = unit.model.contactShadow;
    const hide = isFlipped || unit.flipAir || unit.flipRecoverAir || isGrappled || unit.dying || isDrowning || isSwimming || inDeepWater;
    cs.visible = !hide;
    if (!hide) {
      const alt = Math.max(0, unit.group.position.y - floorY);
      const shrink = Math.max(0.35, 1 - alt * 0.24);
      cs.scale.set(cs.userData.baseScaleX * shrink, cs.userData.baseScaleZ * shrink, 1);
      cs.position.y = groundY - unit.group.position.y + 0.018;
    }
  }
  if (unit.model.teamRing) {
    const tr = unit.model.teamRing;
    const hide = unit.dying || isGrappled;
    tr.visible = !hide;
    if (!hide) {
      tr.position.y = Math.max(groundMarkerY, -0.04);
    }
  }
  if (unit.model.highlightRing) {
    const hr = unit.model.highlightRing;
    const showGlow = !unit.dying && (unit.isSelected || unit.isHovered || (unit.targetGlowTimer || 0) > 0);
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

  // Tactile hit stagger tilt + alert target-acquired perk + elastic recoil squash!
  if (!unit.dying) {
    if (Math.abs(unit.hitTilt || 0) > 0.004 && !isFlipped && !isRighting && !unit.flipAir && !unit.flipRecoverAir) {
      unit.group.rotation.z += unit.hitTilt * 0.35;
      unit.hitTilt *= Math.exp(-13 * simDt);
    } else if (unit.hitTilt) {
      unit.hitTilt = 0;
    }
    if ((unit.alertTimer || 0) > 0) {
      unit.alertTimer = Math.max(0, unit.alertTimer - simDt);
      const perk = Math.sin((unit.alertTimer / 0.22) * Math.PI) * 0.08;
      unit.group.scale.set(
        unit.baseScale.x * (1 - perk * 0.4),
        unit.baseScale.y * (1 + perk),
        unit.baseScale.z * (1 - perk * 0.4)
      );
    } else if (unit.hitRecoil > 0.005) {
      unit.hitRecoil *= Math.exp(-16 * simDt);
      const sq = unit.hitRecoil * 0.1;
      unit.group.scale.set(
        unit.baseScale.x * (1 + sq * 0.58),
        unit.baseScale.y * (1 - sq),
        unit.baseScale.z * (1 + sq * 0.58)
      );
    } else if (unit.hitRecoil > 0) {
      unit.hitRecoil = 0;
      unit.group.scale.copy(unit.baseScale);
    }
  }

  unit.prevYaw = unit.group.rotation.y;
}
