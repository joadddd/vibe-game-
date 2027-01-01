import * as THREE from "three";
import { getTerrainHeight } from "../terrain.js";
import { MAX_EFFECTS, SHARED_GEOS, ownedMaterial } from "./shared.js";

const _up = new THREE.Vector3(0, 1, 0);

// Crisp, unmistakable visual effects for Tiny Toy Soldiers so players read every squad action at wide view:
// - Ground danger telegraph rings & charge lanes before giant bug attacks
// - Scout signal ping & target mark halo
// - Per-role weapon tracers & muzzle bursts (Scout cyan-gold, Rifle golden-orange, Support heavy amber-red)
// - Medic heal/cleanse tether beam & bubbly sticky-foam splatter
// - Lateral evade dash trail
export function createSoldiersVfx({ effectsGroup, effects, helpers }) {
  const laneGeo = new THREE.PlaneGeometry(1, 1);
  const casingGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.048, 6);
  const magDropGeo = new THREE.BoxGeometry(0.036, 0.14, 0.064);
  const boxDropGeo = new THREE.BoxGeometry(0.095, 0.14, 0.12);
  const shellDropGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.095, 8);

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

  // Scout spot & signal ping ring + enemy target-mark highlight!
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
    effects.push({ mesh: ring, elapsed: 0, duration: 0.55, radius: 5.2, kind: "ring" });

    if (targetPos) {
      const tgy = getTerrainHeight(targetPos.x, targetPos.z);
      const mark = new THREE.Mesh(
        SHARED_GEOS.ring,
        ownedMaterial(0xfacc15, 0.9, false, { side: THREE.DoubleSide, depthWrite: false })
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(targetPos.x, tgy + 0.08, targetPos.z);
      mark.scale.setScalar(1.35);
      mark.renderOrder = 5;
      effectsGroup.add(mark);
      effects.push({ mesh: mark, elapsed: 0, duration: 0.95, baseOpacity: 0.9, kind: "dangerZone" });
    }
  }

  // Distinct per-role toy weapon tracer, muzzle flash & impact sparks!
  function gunShotVfx(origin, destination, role = "rifle") {
    if (effects.length > MAX_EFFECTS) return;
    const isSupport = role === "support";
    const isScout = role === "scout";
    const tracerColor = isScout ? 0x38bdf8 : isSupport ? 0xf97316 : 0xfacc15;
    const thickness = isSupport ? 0.068 : isScout ? 0.036 : 0.046;
    const dur = isSupport ? 0.18 : 0.12;
    addBeam(origin, destination, tracerColor, thickness, dur);

    // Muzzle flash pop at weapon tip
    const flash = new THREE.Mesh(SHARED_GEOS.spark, ownedMaterial(isScout ? 0xbae6fd : 0xfef08a, 0.95));
    flash.position.copy(origin);
    flash.scale.setScalar(isSupport ? 2.4 : 1.6);
    effectsGroup.add(flash);
    effects.push({ mesh: flash, velocity: new THREE.Vector3(0, 0.6, 0), elapsed: 0, duration: 0.1, kind: "spark" });

    // Impact feedback on giant bug shell
    helpers.sparks(destination, tracerColor);
    if (isSupport) {
      helpers.burst(destination, 0xf97316, 1.35);
    }
  }

  // Bubbly sticky foam splash when Medic's control launcher hits an insect!
  function foamSplatterVfx(point, radius = 1.45) {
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
      const s = 0.15 + Math.random() * 0.12;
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
    helpers.groundDecal(point, 0x38bdf8, radius * 0.85, 2.8);
  }

  // Glowing emerald tether beam & rising heal ring when Medic heals or cleanses a teammate!
  function medicHealBeamVfx(origin, allyPos, cleansed = false) {
    if (effects.length > MAX_EFFECTS) return;
    const from = origin.clone();
    from.y += 0.68;
    const to = allyPos.clone();
    to.y += 0.65;
    addBeam(from, to, cleansed ? 0x34d399 : 0x4ade80, 0.055, 0.34);

    const gy = getTerrainHeight(allyPos.x, allyPos.z);
    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(0x34d399, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(allyPos.x, Math.max(gy + 0.1, allyPos.y + 0.15), allyPos.z);
    ring.scale.setScalar(0.75);
    ring.renderOrder = 5;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.55, spinY: 4.5, riseY: 1.5, baseOpacity: 0.92, kind: "swirlRing" });

    for (let i = 0; i < 4; i++) {
      const mat = ownedMaterial(0x86efac, 0.95);
      const sp = new THREE.Mesh(SHARED_GEOS.spark, mat);
      const a = (i / 4) * Math.PI * 2;
      sp.position.set(allyPos.x + Math.cos(a) * 0.45, Math.max(gy + 0.3, allyPos.y + 0.3), allyPos.z + Math.sin(a) * 0.45);
      effectsGroup.add(sp);
      effects.push({
        mesh: sp,
        velocity: new THREE.Vector3(Math.cos(a) * 0.6, 2.5, Math.sin(a) * 0.6),
        elapsed: 0,
        duration: 0.42,
        kind: "spark"
      });
    }
  }

  // Snappy white-amber dash puff when a soldier dives/sidesteps out of a danger telegraph!
  function evadeDashVfx(point, dirX, dirZ) {
    if (effects.length > MAX_EFFECTS) return;
    helpers.puff(point, 0xe7d8b9, 4, 0.18, 0.32);
    const from = point.clone();
    from.y += 0.42;
    const to = from.clone().add(new THREE.Vector3(dirX * 1.4, 0.05, dirZ * 1.4));
    addBeam(from, to, 0xfef9c3, 0.036, 0.16);
  }

  // Spinning bright brass 5.56mm shell casing ejecting out of the weapon's right-side ejection port!
  function shellCasingVfx(origin, rightDirX, rightDirZ, isHeavy = false) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0xfbbf24, 1.0, true, { roughness: 0.25, metalness: 0.65 });
    const mesh = new THREE.Mesh(casingGeo, mat);
    mesh.position.copy(origin);
    mesh.scale.setScalar(isHeavy ? 1.35 : 1.05);
    const spd = (isHeavy ? 2.4 : 1.8) + Math.random() * 0.8;
    const velocity = new THREE.Vector3(
      rightDirX * spd + (Math.random() - 0.5) * 0.5,
      1.6 + Math.random() * 0.85,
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

  // Physically tumbling empty magazine / M249 200-rd box / spent 40mm cyan canister dropped during reload!
  function ejectMagVfx(origin, kind = "mag") {
    if (effects.length > MAX_EFFECTS) return;
    const geo = kind === "box" ? boxDropGeo : kind === "shell" ? shellDropGeo : magDropGeo;
    const color = kind === "box" ? 0x4b5c43 : kind === "shell" ? 0x22d3ee : 0x8b7355;
    const mat = ownedMaterial(color, 1.0, true, { roughness: 0.55 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 1.1,
      kind === "shell" ? 1.35 : 0.35,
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

  return {
    dangerTelegraphVfx,
    squadPingVfx,
    gunShotVfx,
    foamSplatterVfx,
    medicHealBeamVfx,
    evadeDashVfx,
    shellCasingVfx,
    ejectMagVfx
  };
}
