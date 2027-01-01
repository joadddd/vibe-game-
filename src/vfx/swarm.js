import * as THREE from "three";
import { getTerrainHeight } from "../terrain.js";
import { MAX_EFFECTS, SHARED_GEOS, ownedMaterial } from "./shared.js";

// Dedicated per-species VFX for Swarm / Fast insects: Ant, Acid Ant, Cockroach, Bee

export function createSwarmVfx({ effectsGroup, effects, helpers }) {
  // 1. Soldier Ant: crisp amber-white mandible clamp snap + subtle pack coordination ring
  function antClampVfx(point, yawAngle, teamColor, hasPackBonus = false) {
    if (effects.length > MAX_EFFECTS) return;
    for (const side of [-1, 1]) {
      const mat = ownedMaterial(0xfef3c7, 0.9, false, { side: THREE.DoubleSide, depthWrite: false });
      const arc = new THREE.Mesh(SHARED_GEOS.pinchArc, mat);
      arc.position.set(point.x, Math.max(0.32, point.y + 0.36), point.z);
      arc.rotation.x = -Math.PI / 2;
      arc.rotation.z = -yawAngle + (side > 0 ? 0.2 : Math.PI - 0.2);
      arc.scale.setScalar(0.38);
      arc.renderOrder = 5;
      effectsGroup.add(arc);
      effects.push({
        mesh: arc,
        elapsed: 0,
        duration: 0.18,
        startAngle: arc.rotation.z,
        sweepAngle: -side * 0.55,
        startScale: 0.56,
        endScale: 0.24,
        kind: "pinchSnap"
      });
    }
    if (hasPackBonus) {
      const ring = new THREE.Mesh(
        SHARED_GEOS.thinRing,
        ownedMaterial(teamColor, 0.65, false, { side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(point.x, 0.04, point.z);
      ring.scale.setScalar(0.45);
      ring.renderOrder = 3;
      effectsGroup.add(ring);
      effects.push({ mesh: ring, elapsed: 0, duration: 0.28, radius: 1.45, kind: "ring" });
    }
  }

  // 2. Acid Ant: glowing green formic stream droplets + bubbling acid pool on the grass!
  function acidStreamVfx(origin, dirX, dirZ) {
    helpers.streamBurst(origin, dirX, dirZ, 0x22c55e, 5);
  }

  function acidPoolVfx(point, radius = 0.88, duration = 3.2) {
    if (effects.length > MAX_EFFECTS) return;
    const group = new THREE.Group();
    group.position.set(point.x, getTerrainHeight(point.x, point.z) + 0.032, point.z);

    const poolMat = ownedMaterial(0x16a34a, 0.56, false, {
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3
    });
    const pool = new THREE.Mesh(SHARED_GEOS.decal, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.scale.setScalar(radius);
    pool.renderOrder = 2;

    const rimMat = ownedMaterial(0x4ade80, 0.72, false, {
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    const rim = new THREE.Mesh(SHARED_GEOS.thinRing, rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.004;
    rim.scale.setScalar(radius * 0.98);
    rim.renderOrder = 3;
    group.add(pool, rim);

    // 5 animated fizzing acid bubbles popping out of the puddle
    const bubbles = [];
    const bubbleMat = ownedMaterial(0x86efac, 0.86, true, { emissive: 0x22c55e, emissiveIntensity: 0.45 });
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(SHARED_GEOS.bubble, bubbleMat);
      const ang = (i / 5) * Math.PI * 2 + Math.random() * 0.5;
      const dist = Math.random() * radius * 0.65;
      b.position.set(Math.cos(ang) * dist, 0.04, Math.sin(ang) * dist);
      b.scale.setScalar(0.05);
      group.add(b);
      bubbles.push({ mesh: b, phase: i * 1.25 + Math.random(), baseR: 0.07 + Math.random() * 0.05 });
    }

    effectsGroup.add(group);
    effects.push({
      mesh: group,
      poolMat,
      rimMat,
      bubbleMat,
      bubbles,
      elapsed: 0,
      duration,
      kind: "acidPool"
    });
    helpers.puff(point, 0x4ade80, 4, 0.2, 0.36);
  }

  // 3. Cockroach: rapid Cerci wind-sense evade crescent + sand speed streaks
  function cockroachEvadeVfx(point, moveDirX, moveDirZ) {
    if (effects.length > MAX_EFFECTS) return;
    const yaw = Math.atan2(moveDirX, moveDirZ);
    const mat = ownedMaterial(0xfef3c7, 0.82, false, { side: THREE.DoubleSide, depthWrite: false });
    const arc = new THREE.Mesh(SHARED_GEOS.windArc, mat);
    arc.position.set(point.x, 0.32, point.z);
    arc.rotation.x = -Math.PI / 2;
    arc.rotation.z = -yaw + Math.PI / 2;
    arc.scale.setScalar(0.55);
    arc.renderOrder = 4;
    effectsGroup.add(arc);
    effects.push({
      mesh: arc,
      velocity: new THREE.Vector3(-moveDirX * 2.2, 0.1, -moveDirZ * 2.2),
      elapsed: 0,
      duration: 0.28,
      startScale: 0.48,
      endScale: 1.15,
      baseOpacity: 0.82,
      kind: "windWave"
    });

    for (let i = 0; i < 3; i++) {
      const sm = ownedMaterial(0xe7d8b9, 0.72, false, { side: THREE.DoubleSide, depthWrite: false });
      const streak = new THREE.Mesh(SHARED_GEOS.streak, sm);
      streak.position.set(
        point.x + (Math.random() - 0.5) * 0.45,
        0.22 + i * 0.08,
        point.z + (Math.random() - 0.5) * 0.45
      );
      streak.rotation.x = -Math.PI / 2;
      streak.rotation.z = -yaw;
      streak.scale.set(0.55, 0.7, 1);
      effectsGroup.add(streak);
      effects.push({
        mesh: streak,
        velocity: new THREE.Vector3(-moveDirX * 3.2, 0, -moveDirZ * 3.2),
        elapsed: 0,
        duration: 0.22,
        startScale: 0.75,
        endScale: 0.15,
        baseOpacity: 0.72,
        kind: "windWave"
      });
    }
  }

  // 4. Bee: bright golden piercing sting flash + double-ring alarm pheromone wave + rage particles
  function beeStingAlarmVfx(point, buffedAllies = []) {
    if (effects.length > MAX_EFFECTS) return;
    // Piercing stinger impact flash core
    const flashMat = ownedMaterial(0xfef08a, 0.95, false, { depthWrite: false });
    const core = new THREE.Mesh(SHARED_GEOS.sphere, flashMat);
    core.position.set(point.x, Math.max(0.45, point.y + 0.45), point.z);
    core.scale.setScalar(0.18);
    core.renderOrder = 6;
    effectsGroup.add(core);
    effects.push({ mesh: core, elapsed: 0, duration: 0.2, startScale: 0.16, endScale: 0.65, baseOpacity: 0.95, kind: "shockDome" });

    // Dual golden alarm pheromone wave rings
    helpers.burst(point, 0xfacc15, 6.2);
    const inner = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(0xf59e0b, 0.85, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.set(point.x, Math.max(0.25, point.y + 0.35), point.z);
    inner.scale.setScalar(0.2);
    inner.renderOrder = 4;
    effectsGroup.add(inner);
    effects.push({ mesh: inner, elapsed: 0, duration: 0.48, radius: 5.2, kind: "ring" });

    // Golden rage sparks rising around each buffed ally bee
    for (const ally of buffedAllies) {
      if (!ally?.group) continue;
      helpers.puff(ally.group.position, 0xfacc15, 3, 0.22, 0.45);
    }
    helpers.sparks(point, 0xfacc15);
  }

  return { antClampVfx, acidStreamVfx, acidPoolVfx, cockroachEvadeVfx, beeStingAlarmVfx };
}
