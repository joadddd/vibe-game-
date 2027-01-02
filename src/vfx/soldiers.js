import * as THREE from "three";
import { getTerrainHeight } from "../terrain.js";
import { MAX_EFFECTS, SHARED_GEOS, ownedMaterial } from "./shared.js";

const _up = new THREE.Vector3(0, 1, 0);

// Crisp, unmistakable visual effects for Tiny Tactical Soldiers at wide camera view:
// - Physically TRAVELING tracer bolts ("Aim -> Fire -> Zip -> Impact") instead of flat blinking sticks
// - Distinct per-weapon color, bolt silhouette, windup telegraph & tidy impact confirmation (zero screen strobe!)
// - Role pre-skill telegraphs (Scout cyan sight-glint, Support bipod-plant brace arc, Medic emerald kit-halo)
// - Graduated Tier-1 & Tier-2 hit-reaction impact bursts so damage always feels legible & weighty!
export function createSoldiersVfx({ effectsGroup, effects, helpers }) {
  const laneGeo = new THREE.PlaneGeometry(1, 1);
  const casingGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.056, 6);
  const magDropGeo = new THREE.BoxGeometry(0.044, 0.165, 0.076);
  const smgMagDropGeo = new THREE.BoxGeometry(0.028, 0.14, 0.042);
  const boxDropGeo = new THREE.BoxGeometry(0.115, 0.165, 0.14);
  const shellDropGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.11, 8);
  const boltGeo = new THREE.CylinderGeometry(0.016, 0.042, 1.0, 6);
  const bloodDropGeo = new THREE.SphereGeometry(0.055, 6, 5);
  const severedArmGeo = new THREE.CapsuleGeometry(0.045, 0.22, 4, 8);
  const severedLegGeo = new THREE.CapsuleGeometry(0.074, 0.28, 4, 8);
  const severedBootGeo = new THREE.BoxGeometry(0.11, 0.09, 0.21);
  const medCrossBarGeo = new THREE.BoxGeometry(0.24, 0.068, 0.045);
  const grassBladeVfxGeo = new THREE.BoxGeometry(0.08, 0.36, 0.02);
  const waterDropVfxGeo = new THREE.SphereGeometry(0.06, 6, 5);

  function addBeam(start, end, color, thickness = 0.045, duration = 0.14) {
    if (effects.length > MAX_EFFECTS) return;
    const dir = end.clone().sub(start);
    const len = dir.length();
    if (len < 0.08) return;
    const mat = ownedMaterial(color, 0.94, false, { depthWrite: false });
    const mesh = new THREE.Mesh(SHARED_GEOS.silkLine, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.scale.set(thickness / 0.026, len, thickness / 0.026);
    mesh.quaternion.setFromUnitVectors(_up, dir.normalize());
    mesh.renderOrder = 6;
    effectsGroup.add(mesh);
    effects.push({ mesh, elapsed: 0, duration, kind: "silkLine" });
  }

  // Physically traveling bright tracer bolt so player watches the shot streak from muzzle to target!
  function addTracerBolt(start, end, color, coreColor, radius = 1.0, boltLen = 1.65, duration = 0.11) {
    if (effects.length > MAX_EFFECTS) return;
    const dir = end.clone().sub(start);
    const dist = dir.length();
    if (dist < 0.2) return;
    const nDir = dir.clone().divideScalar(dist);
    const g = new THREE.Group();
    const outerMat = ownedMaterial(color, 0.92, false, { depthWrite: false });
    const outer = new THREE.Mesh(boltGeo, outerMat);
    outer.scale.set(radius, Math.min(boltLen, dist * 0.65), radius);
    const coreMat = ownedMaterial(coreColor, 0.98, false, { depthWrite: false });
    const core = new THREE.Mesh(boltGeo, coreMat);
    core.scale.set(radius * 0.52, Math.min(boltLen * 0.72, dist * 0.48), radius * 0.52);
    g.add(outer, core);
    g.position.copy(start);
    g.quaternion.setFromUnitVectors(_up, nDir);
    g.renderOrder = 7;
    effectsGroup.add(g);
    effects.push({
      mesh: g,
      outerMat,
      coreMat,
      start: start.clone(),
      end: end.clone(),
      elapsed: 0,
      duration,
      kind: "tracerBolt"
    });
  }

  // Ground telegraph warning marker showing WHY soldiers are dodging or diving into cover!
  function dangerTelegraphVfx(point, radius = 2.6, dirX = 0, dirZ = 0, isLane = false, duration = 0.65) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(point.x, point.z);
    if (isLane && Math.hypot(dirX, dirZ) > 0.01) {
      const len = Math.max(4.5, radius * 2.4);
      const width = Math.max(2.1, radius * 0.92);
      const mat = ownedMaterial(0xef4444, 0.36, false, {
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4
      });
      const lane = new THREE.Mesh(laneGeo, mat);
      lane.rotation.x = -Math.PI / 2;
      lane.rotation.z = -Math.atan2(dirX, dirZ);
      lane.scale.set(width, len, 1);
      lane.position.set(point.x + dirX * len * 0.45, gy + 0.055, point.z + dirZ * len * 0.45);
      lane.renderOrder = 4;
      effectsGroup.add(lane);
      effects.push({ mesh: lane, elapsed: 0, duration, baseOpacity: 0.38, kind: "dangerZone" });
    }
    const ringMat = ownedMaterial(0xf97316, 0.85, false, {
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    const ring = new THREE.Mesh(SHARED_GEOS.ring, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, gy + 0.062, point.z);
    ring.scale.setScalar(Math.max(0.9, radius));
    ring.renderOrder = 5;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration, baseOpacity: 0.85, kind: "dangerZone" });
  }

  // Scout spot & signal ping ring + enemy target-mark halo!
  function squadPingVfx(origin, targetPos, color = 0x38bdf8) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(origin.x, origin.z);
    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(color, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(origin.x, Math.max(gy + 0.14, origin.y + 0.25), origin.z);
    ring.scale.setScalar(0.35);
    ring.renderOrder = 5;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.55, radius: 5.5, kind: "ring" });

    if (targetPos) {
      const tgy = getTerrainHeight(targetPos.x, targetPos.z);
      const mark = new THREE.Mesh(
        SHARED_GEOS.ring,
        ownedMaterial(0xfacc15, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(targetPos.x, tgy + 0.08, targetPos.z);
      mark.scale.setScalar(1.45);
      mark.renderOrder = 5;
      effectsGroup.add(mark);
      effects.push({ mesh: mark, elapsed: 0, duration: 1.0, baseOpacity: 0.92, kind: "dangerZone" });
    }
  }

  // Scout pre-shot optical glint + thin target-acquisition laser line (signals precision shot!)
  function scoutAimGlintVfx(origin, destination) {
    if (effects.length > MAX_EFFECTS) return;
    addBeam(origin, destination, 0x38bdf8, 0.024, 0.22);
    const glint = new THREE.Mesh(SHARED_GEOS.spark, ownedMaterial(0xe0f2fe, 0.95));
    glint.position.copy(origin);
    glint.scale.setScalar(2.4);
    effectsGroup.add(glint);
    effects.push({ mesh: glint, velocity: new THREE.Vector3(0, 0.35, 0), elapsed: 0, duration: 0.2, kind: "spark" });
  }

  // Support M249 heavy bipod-plant dust puff & golden stability brace arc!
  function bipodPlantVfx(pos, yaw) {
    if (effects.length > MAX_EFFECTS) return;
    helpers.puff(pos, 0xe7d8b9, 5, 0.2, 0.32);
    const gy = getTerrainHeight(pos.x, pos.z);
    const arc = new THREE.Mesh(
      SHARED_GEOS.slash,
      ownedMaterial(0xf59e0b, 0.88, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    arc.rotation.x = -Math.PI / 2;
    arc.rotation.z = -yaw + Math.PI * 0.5;
    arc.position.set(pos.x, gy + 0.08, pos.z);
    arc.scale.setScalar(1.05);
    arc.renderOrder = 5;
    effectsGroup.add(arc);
    effects.push({ mesh: arc, elapsed: 0, duration: 0.36, targetScale: 1.35, kind: "slash" });
  }

  // Medic pre-heal kit-raise glowing emerald beacon halo!
  function medicPrepVfx(pos) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(pos.x, pos.z);
    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(0x10b981, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, Math.max(gy + 0.95, pos.y + 1.15), pos.z);
    ring.scale.setScalar(0.32);
    ring.renderOrder = 6;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.34, radius: 1.35, kind: "ring" });
  }

  // Distinct per-role traveling tracer bolt, compact muzzle flash & crisp impact confirmation!
  // hitTarget = false when accuracy misses or hits a blocking rock/log (Stage 1A)!
  function gunShotVfx(origin, destination, role = "rifle", hitTarget = true) {
    if (effects.length > MAX_EFFECTS) return;
    const isSupport = role === "support";
    const isScout = role === "scout";
    const isMedic = role === "medic";
    const tracerColor = isScout ? 0x0ea5e9 : isSupport ? 0xf97316 : isMedic ? 0xfde047 : 0xfacc15;
    const coreColor = isScout ? 0xe0f2fe : isSupport ? 0xfef08a : 0xffffff;

    // 1. Physically traveling streak bolt from muzzle -> destination (plus sleek brief vapor wake)!
    const dist = origin.distanceTo(destination);
    const travelDur = THREE.MathUtils.clamp(dist / (isScout ? 92 : isSupport ? 68 : isMedic ? 82 : 78), 0.095, 0.175);
    addTracerBolt(
      origin,
      destination,
      tracerColor,
      coreColor,
      isSupport ? 1.65 : isScout ? 1.25 : isMedic ? 1.0 : 1.32,
      isSupport ? 2.4 : isScout ? 2.75 : isMedic ? 1.6 : 2.15,
      travelDur
    );
    addBeam(origin, destination, tracerColor, isSupport ? 0.036 : isMedic ? 0.02 : isScout ? 0.026 : 0.028, 0.08);

    // 2. Tidy localized muzzle flash (controlled size so rapid bursts NEVER strobe the whole screen!)
    const flash = new THREE.Mesh(SHARED_GEOS.spark, ownedMaterial(coreColor, 0.94));
    flash.position.copy(origin);
    flash.scale.setScalar(isSupport ? 2.6 : isScout ? 1.9 : isMedic ? 1.3 : 1.75);
    effectsGroup.add(flash);
    effects.push({ mesh: flash, velocity: new THREE.Vector3(0, 0.45, 0), elapsed: 0, duration: 0.075, kind: "spark" });

    // 3. Impact confirmation: bright shell sparks on hit, or crisp dust/stone chip on miss/obstacle block!
    if (hitTarget) {
      helpers.sparks(destination, tracerColor);
      if (isSupport) {
        helpers.burst(destination, 0xf97316, 1.38);
      } else if (isScout) {
        helpers.burst(destination, 0x38bdf8, 0.98);
      } else if (isMedic) {
        helpers.burst(destination, 0xfde047, 0.62);
      } else {
        helpers.burst(destination, 0xfacc15, 0.82);
      }
    } else {
      helpers.puff(destination, 0xd6cfc2, 2, 0.14, 0.24);
    }
  }

  // Stage 1B: Visible orange-amber suppression shock ring when M249 lands 3 bursts in 2s!
  function suppressionRingVfx(point) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(point.x, point.z);
    const ring = new THREE.Mesh(
      SHARED_GEOS.ring,
      ownedMaterial(0xf59e0b, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, Math.max(gy + 0.1, point.y + 0.15), point.z);
    ring.scale.setScalar(0.95);
    ring.renderOrder = 6;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.55, spinY: 5.5, riseY: 0.85, baseOpacity: 0.92, kind: "swirlRing" });
  }

  // Stage 1F: Rifleman Frag Grenade 2.5u blast VFX (bright fiery shockwave + flying dirt/shrapnel + crater scorch!)
  function grenadeBlastVfx(point, radius = 2.5) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(point.x, point.z);
    helpers.burst(point, 0xf97316, radius * 1.05);
    helpers.burst(point, 0xfef08a, radius * 0.65);
    helpers.puff(point, 0x475569, 8, 0.36, 0.58);
    helpers.puff(point, 0xf97316, 6, 0.3, 0.42);
    helpers.debris(point, 0x574c3f, 8);
    helpers.groundDecal(point, 0x26221e, radius * 0.78, 5.0);
    const dome = new THREE.Mesh(
      SHARED_GEOS.smoothSphere,
      ownedMaterial(0xfb923c, 0.55, false, { depthWrite: false })
    );
    dome.position.set(point.x, Math.max(gy + 0.1, point.y), point.z);
    dome.scale.setScalar(0.35);
    dome.renderOrder = 6;
    effectsGroup.add(dome);
    effects.push({ mesh: dome, elapsed: 0, duration: 0.32, startScale: 0.35, endScale: radius * 0.95, baseOpacity: 0.58, kind: "shockDome" });
  }

  // Localized graduated hit-reaction impact VFX when a soldier takes a blow (Tier 1 flinch vs Tier 2 stagger!)
  function soldierHitVfx(point, tier = 1, pushDirX = 0, pushDirZ = 0) {
    if (effects.length > MAX_EFFECTS) return;
    const impactPt = point.clone();
    impactPt.y += 0.72;
    helpers.sparks(impactPt, tier >= 2 ? 0xf97316 : 0xfef08a);
    const ringColor = tier >= 2 ? 0xef4444 : 0xfbbf24;
    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(ringColor, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, getTerrainHeight(point.x, point.z) + 0.09, point.z);
    ring.scale.setScalar(0.28);
    ring.renderOrder = 6;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: tier >= 2 ? 0.34 : 0.22, radius: tier >= 2 ? 1.55 : 0.92, kind: "ring" });
    if (tier >= 2) {
      helpers.puff(point, 0xd6cfc2, 4, 0.2, 0.34);
      if (Math.hypot(pushDirX, pushDirZ) > 0.1) {
        const from = impactPt.clone();
        const to = impactPt.clone().add(new THREE.Vector3(pushDirX * 1.15, 0.1, pushDirZ * 1.15));
        addBeam(from, to, 0xfb923c, 0.04, 0.16);
      }
    }
  }

  // Bubbly sticky foam splash when Medic's control launcher hits an insect!
  function foamSplatterVfx(point, radius = 1.55) {
    if (effects.length > MAX_EFFECTS) return;
    helpers.burst(point, 0x22d3ee, radius);
    const gy = getTerrainHeight(point.x, point.z);
    for (let i = 0; i < 8; i++) {
      const mat = ownedMaterial(i % 2 === 0 ? 0x67e8f9 : 0xe0f2fe, 0.92, true);
      const blob = new THREE.Mesh(SHARED_GEOS.bubble, mat);
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      blob.position.set(
        point.x + Math.cos(ang) * 0.35,
        Math.max(gy + 0.25, point.y + 0.22),
        point.z + Math.sin(ang) * 0.35
      );
      const s = 0.16 + Math.random() * 0.13;
      blob.scale.setScalar(s);
      effectsGroup.add(blob);
      effects.push({
        mesh: blob,
        velocity: new THREE.Vector3(Math.cos(ang) * 2.2, 1.6 + Math.random() * 1.4, Math.sin(ang) * 2.2),
        elapsed: 0,
        duration: 0.48,
        baseScale: s,
        kind: "puff"
      });
    }
    helpers.groundDecal(point, 0x38bdf8, radius * 0.88, 2.8);
  }

  // Realistic Hands-On TCCC Working Pulse (white gauze & local field-care indicator — NO sci-fi green laser beam!)
  function tcccWorkVfx(patientPos) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(patientPos.x, patientPos.z);
    for (let i = 0; i < 3; i++) {
      const mat = ownedMaterial(i === 0 ? 0xf8fafc : 0x34d399, 0.9);
      const sp = new THREE.Mesh(SHARED_GEOS.spark, mat);
      const a = Math.random() * Math.PI * 2;
      sp.position.set(
        patientPos.x + Math.cos(a) * 0.28,
        Math.max(gy + 0.35, patientPos.y + 0.42),
        patientPos.z + Math.sin(a) * 0.28
      );
      effectsGroup.add(sp);
      effects.push({
        mesh: sp,
        velocity: new THREE.Vector3(Math.cos(a) * 0.35, 1.15, Math.sin(a) * 0.35),
        elapsed: 0,
        duration: 0.34,
        kind: "spark"
      });
    }
  }

  // Realistic Hands-On TCCC Treatment Complete VFX (localized crisp medical cross + clean white gauze ring beside casualty!)
  function tcccFinishVfx(patientPos, treatmentKind = "bandage") {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(patientPos.x, patientPos.z);
    const ringCol = treatmentKind === "tourniquet" ? 0xf8fafc : treatmentKind === "splint" ? 0xfde68a : 0x34d399;
    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(ringCol, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(patientPos.x, Math.max(gy + 0.1, patientPos.y + 0.14), patientPos.z);
    ring.scale.setScalar(0.68);
    ring.renderOrder = 5;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.55, spinY: 2.2, riseY: 0.95, baseOpacity: 0.92, kind: "swirlRing" });

    // Clean rising medical cross icon right above the treated soldier
    const crossGroup = new THREE.Group();
    const cMat = ownedMaterial(0x10b981, 0.95, true);
    const hBar = new THREE.Mesh(medCrossBarGeo, cMat);
    const vBar = new THREE.Mesh(medCrossBarGeo, cMat);
    vBar.rotation.z = Math.PI / 2;
    crossGroup.add(hBar, vBar);
    crossGroup.position.set(patientPos.x, Math.max(gy + 1.1, patientPos.y + 1.15), patientPos.z);
    effectsGroup.add(crossGroup);
    effects.push({
      mesh: crossGroup,
      velocity: new THREE.Vector3(0, 1.35, 0),
      elapsed: 0,
      duration: 0.65,
      baseScale: 1.0,
      kind: "puff"
    });
  }

  // Stylized Toy-Miniature Detached 3D Limb Prop tumbling onto the grass when an insect severs an arm or leg!
  function severedLimbVfx(pos, limbKind = "arm", dirX = 0, dirZ = 1) {
    if (effects.length > MAX_EFFECTS) return;
    const isLeg = limbKind === "leg";
    const limbGroup = new THREE.Group();
    const camoColor = 0x5c6b4d;
    const matMain = ownedMaterial(camoColor, 1.0, true, { roughness: 0.55 });
    const mainMesh = new THREE.Mesh(isLeg ? severedLegGeo : severedArmGeo, matMain);
    limbGroup.add(mainMesh);
    if (isLeg) {
      const bootMat = ownedMaterial(0x272d35, 1.0, true, { roughness: 0.55 });
      const boot = new THREE.Mesh(severedBootGeo, bootMat);
      boot.position.set(0, -0.17, 0.04);
      limbGroup.add(boot);
    }
    const endCap = new THREE.Mesh(bloodDropGeo, ownedMaterial(0x991b1b, 1.0, true, { roughness: 0.5 }));
    endCap.scale.setScalar(isLeg ? 1.3 : 0.9);
    endCap.position.set(0, isLeg ? 0.16 : 0.12, 0);
    limbGroup.add(endCap);

    limbGroup.position.set(pos.x, pos.y + (isLeg ? 0.36 : 0.95), pos.z);
    const vel = new THREE.Vector3(
      dirX * (2.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.2,
      2.8 + Math.random() * 1.5,
      dirZ * (2.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 1.2
    );
    effectsGroup.add(limbGroup);
    effects.push({
      mesh: limbGroup,
      velocity: vel,
      spin: new THREE.Vector3(9 + Math.random() * 6, 7 + Math.random() * 6, 8 + Math.random() * 6),
      elapsed: 0,
      duration: 5.5,
      kind: "debris"
    });
    // Compact crimson trauma burst at point of severance + subtle ground crimson mark
    for (let i = 0; i < 6; i++) {
      const bMat = ownedMaterial(i % 2 === 0 ? 0xdc2626 : 0x991b1b, 0.92, true);
      const b = new THREE.Mesh(bloodDropGeo, bMat);
      b.position.set(pos.x, pos.y + (isLeg ? 0.36 : 0.95), pos.z);
      b.scale.setScalar(0.75 + Math.random() * 0.55);
      effectsGroup.add(b);
      effects.push({
        mesh: b,
        velocity: new THREE.Vector3(
          dirX * 1.8 + (Math.random() - 0.5) * 2.2,
          1.5 + Math.random() * 1.8,
          dirZ * 1.8 + (Math.random() - 0.5) * 2.2
        ),
        spin: new THREE.Vector3(4, 4, 4),
        elapsed: 0,
        duration: 0.55,
        kind: "debris"
      });
    }
    helpers.groundDecal(pos, 0x991b1b, 0.65, 4.5);
  }

  // Ongoing small arterial crimson drips while soldier has untreated bleeding (signals urgent need for 68W Medic!)
  function bloodDropVfx(pos, isSeated = false) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0xdc2626, 0.9, true);
    const drop = new THREE.Mesh(bloodDropGeo, mat);
    drop.position.set(
      pos.x + (Math.random() - 0.5) * 0.24,
      pos.y + (isSeated ? 0.32 : 0.82),
      pos.z + (Math.random() - 0.5) * 0.24
    );
    drop.scale.setScalar(0.72 + Math.random() * 0.35);
    effectsGroup.add(drop);
    effects.push({
      mesh: drop,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5),
      spin: new THREE.Vector3(2, 2, 2),
      elapsed: 0,
      duration: 0.45,
      kind: "debris"
    });
  }

  // Crisp fracture crunch sparks when an insect breaks a soldier's leg or arm bone!
  function fractureCrackVfx(pos) {
    if (effects.length > MAX_EFFECTS) return;
    const p = pos.clone();
    p.y += 0.55;
    helpers.sparks(p, 0xfef3c7);
    helpers.puff(p, 0xfca5a5, 3, 0.16, 0.28);
  }

  // Keep backwards-compatible alias if any caller still invokes medicHealBeamVfx
  function medicHealBeamVfx(_origin, allyPos) {
    tcccFinishVfx(allyPos, "bandage");
  }

  // Snappy white-amber dive/dash streak & dust kick when a soldier executes an athletic combat dodge!
  function evadeDashVfx(point, dirX, dirZ) {
    if (effects.length > MAX_EFFECTS) return;
    helpers.puff(point, 0xe7d8b9, 5, 0.22, 0.34);
    const from = point.clone();
    from.y += 0.54;
    const to = from.clone().add(new THREE.Vector3(dirX * 1.9, 0.08, dirZ * 1.9));
    addBeam(from, to, 0xfef08a, 0.052, 0.22);
  }

  // Spinning bright brass 5.56mm shell casing ejecting out of the weapon's right-side ejection port!
  function shellCasingVfx(origin, rightDirX, rightDirZ, isHeavy = false) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0xfbbf24, 1.0, true, { roughness: 0.25, metalness: 0.65 });
    const mesh = new THREE.Mesh(casingGeo, mat);
    mesh.position.copy(origin);
    mesh.scale.setScalar(isHeavy ? 1.45 : 1.12);
    const spd = (isHeavy ? 2.5 : 1.9) + Math.random() * 0.8;
    const velocity = new THREE.Vector3(
      rightDirX * spd + (Math.random() - 0.5) * 0.5,
      1.7 + Math.random() * 0.85,
      rightDirZ * spd + (Math.random() - 0.5) * 0.5
    );
    effectsGroup.add(mesh);
    effects.push({
      mesh,
      velocity,
      spin: new THREE.Vector3(16 + Math.random() * 10, 14 + Math.random() * 8, 12 + Math.random() * 8),
      elapsed: 0,
      duration: 1.05,
      kind: "debris"
    });
  }

  // Physically tumbling empty magazine / M249 200-rd box / MP7 stick mag dropped during reload!
  function ejectMagVfx(origin, kind = "mag") {
    if (effects.length > MAX_EFFECTS) return;
    const geo = kind === "box" ? boxDropGeo : kind === "smg_mag" ? smgMagDropGeo : kind === "shell" ? shellDropGeo : magDropGeo;
    const color = kind === "box" ? 0x4f6d43 : kind === "smg_mag" ? 0x3b4452 : kind === "shell" ? 0x22d3ee : 0xb39a74;
    const mat = ownedMaterial(color, 1.0, true, { roughness: 0.55 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 1.1,
      kind === "shell" ? 1.4 : 0.38,
      (Math.random() - 0.5) * 1.1
    );
    effectsGroup.add(mesh);
    effects.push({
      mesh,
      velocity,
      spin: new THREE.Vector3(7 + Math.random() * 5, 5 + Math.random() * 5, 6 + Math.random() * 5),
      elapsed: 0,
      duration: 2.2,
      kind: "debris"
    });
  }

  // Dramatic cut elephant-grass leaf & pollen burst when an insect or soldier erupts out of elephant grass!
  function grassAmbushBurstVfx(pos, dirX = 0, dirZ = 1) {
    if (effects.length > MAX_EFFECTS) return;
    helpers.puff(pos, 0x86efac, 5, 0.26, 0.42);
    for (let i = 0; i < 10; i++) {
      const col = i % 3 === 0 ? 0x4ade80 : i % 3 === 1 ? 0x3f8f33 : 0xbef264;
      const mat = ownedMaterial(col, 0.95, true);
      const leaf = new THREE.Mesh(grassBladeVfxGeo, mat);
      leaf.position.set(
        pos.x + (Math.random() - 0.5) * 0.85,
        pos.y + 0.55 + Math.random() * 1.1,
        pos.z + (Math.random() - 0.5) * 0.85
      );
      leaf.scale.set(0.8 + Math.random() * 0.5, 0.75 + Math.random() * 0.75, 1);
      effectsGroup.add(leaf);
      effects.push({
        mesh: leaf,
        velocity: new THREE.Vector3(
          dirX * (2.2 + Math.random() * 2.0) + (Math.random() - 0.5) * 3.2,
          2.2 + Math.random() * 2.4,
          dirZ * (2.2 + Math.random() * 2.0) + (Math.random() - 0.5) * 3.2
        ),
        spin: new THREE.Vector3(8 + Math.random() * 8, 6 + Math.random() * 8, 9 + Math.random() * 8),
        elapsed: 0,
        duration: 0.95,
        kind: "debris"
      });
    }
  }

  // Subtle stealth breathing bubbles rising off a submerged Special Forces soldier ("Crocodile Stalk"!)
  function waterBreathBubbleVfx(pos, waterY) {
    if (effects.length > MAX_EFFECTS) return;
    for (let i = 0; i < 2; i++) {
      const mat = ownedMaterial(0xe0f7ff, 0.72, false, { depthWrite: false });
      const b = new THREE.Mesh(SHARED_GEOS.bubble, mat);
      b.position.set(
        pos.x + (Math.random() - 0.5) * 0.34,
        waterY + 0.03,
        pos.z + (Math.random() - 0.5) * 0.34
      );
      const s = 0.065 + Math.random() * 0.045;
      b.scale.setScalar(s);
      effectsGroup.add(b);
      effects.push({
        mesh: b,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.25, 0.55 + Math.random() * 0.35, (Math.random() - 0.5) * 0.25),
        elapsed: 0,
        duration: 0.55,
        baseScale: s,
        kind: "puff"
      });
    }
  }

  // Explosive shoulder-spray splash ring & arcing water droplets when a SEAL surges up in a Water Pop-Up Ambush!
  function waterPopupBurstVfx(pos, waterY) {
    if (effects.length > MAX_EFFECTS) return;
    const ring = new THREE.Mesh(
      SHARED_GEOS.ring,
      ownedMaterial(0xe0f7ff, 0.9, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, waterY + 0.05, pos.z);
    ring.scale.setScalar(0.45);
    ring.renderOrder = 6;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.52, radius: 2.35, kind: "ring" });

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.35;
      const mat = ownedMaterial(i % 2 === 0 ? 0xe0f7ff : 0x7dd3fc, 0.85, false, { depthWrite: false });
      const drop = new THREE.Mesh(waterDropVfxGeo, mat);
      drop.position.set(pos.x + Math.cos(ang) * 0.32, waterY + 0.22, pos.z + Math.sin(ang) * 0.32);
      const r = 0.72 + Math.random() * 0.55;
      drop.scale.setScalar(r);
      effectsGroup.add(drop);
      effects.push({
        mesh: drop,
        velocity: new THREE.Vector3(Math.cos(ang) * (2.4 + Math.random() * 1.4), 3.4 + Math.random() * 1.9, Math.sin(ang) * (2.4 + Math.random() * 1.4)),
        elapsed: 0,
        duration: 0.62,
        waterY,
        baseR: r * 0.9,
        baseOpacity: 0.85,
        kind: "waterDrop"
      });
    }
  }

  return {
    dangerTelegraphVfx,
    squadPingVfx,
    scoutAimGlintVfx,
    bipodPlantVfx,
    medicPrepVfx,
    gunShotVfx,
    suppressionRingVfx,
    grenadeBlastVfx,
    soldierHitVfx,
    foamSplatterVfx,
    medicHealBeamVfx,
    tcccWorkVfx,
    tcccFinishVfx,
    severedLimbVfx,
    bloodDropVfx,
    fractureCrackVfx,
    grassAmbushBurstVfx,
    waterBreathBubbleVfx,
    waterPopupBurstVfx,
    evadeDashVfx,
    shellCasingVfx,
    ejectMagVfx
  };
}
