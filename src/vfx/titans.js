import * as THREE from "three";
import { MAX_EFFECTS, SHARED_GEOS, ownedMaterial } from "./shared.js";
import { getWaterInfo } from "../terrain.js";

// Dedicated per-species VFX for Heavy / Titan insects: Bombardier, Stag Beetle, Centipede, Rhino + Victory

export function createTitansVfx({ effectsGroup, effects, helpers }) {
  // 1. Bombardier Beetle: Pressurized 100C Rear Flame Jet + Rising Steam Plume & Ember Scorch!
  function bombardierJetVfx(origin, dirX, dirZ) {
    if (effects.length > MAX_EFFECTS) return;
    const yaw = Math.atan2(dirX, dirZ);
    const cone = new THREE.Mesh(
      SHARED_GEOS.coneJet,
      ownedMaterial(0xfb923c, 0.88, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    cone.position.set(origin.x + dirX * 0.35, origin.y, origin.z + dirZ * 0.35);
    cone.rotation.order = "YXZ";
    cone.rotation.y = yaw;
    cone.rotation.x = -Math.PI / 2;
    cone.scale.set(0.75, 0.9, 0.75);
    cone.renderOrder = 5;
    effectsGroup.add(cone);
    effects.push({
      mesh: cone,
      velocity: new THREE.Vector3(dirX * 3.8, 0.2, dirZ * 3.8),
      elapsed: 0,
      duration: 0.22,
      startScale: 0.75,
      endScale: 1.55,
      baseOpacity: 0.88,
      kind: "windWave"
    });
    helpers.streamBurst(origin, dirX, dirZ, 0xfff7ed, 5);
  }

  function bombardierBlastVfx(impact, radius = 2.8) {
    if (effects.length > MAX_EFFECTS) return;
    // Blazing orange core flash dome
    const dome = new THREE.Mesh(
      SHARED_GEOS.sphere,
      ownedMaterial(0xf97316, 0.78, false, { depthWrite: false })
    );
    dome.position.set(impact.x, Math.max(0.35, impact.y + 0.25), impact.z);
    dome.scale.setScalar(0.35);
    dome.renderOrder = 6;
    effectsGroup.add(dome);
    effects.push({
      mesh: dome,
      elapsed: 0,
      duration: 0.34,
      startScale: 0.35,
      endScale: radius * 0.72,
      baseOpacity: 0.78,
      kind: "shockDome"
    });

    // Billowing 100°C boiling white steam column rising upward!
    for (let i = 0; i < 8; i++) {
      const mat = ownedMaterial(i < 3 ? 0xfed7aa : 0xffffff, 0.88, true);
      const cloud = new THREE.Mesh(SHARED_GEOS.puff, mat);
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const r = Math.random() * radius * 0.38;
      cloud.position.set(impact.x + Math.cos(ang) * r, 0.22 + Math.random() * 0.35, impact.z + Math.sin(ang) * r);
      const baseScale = 0.32 + Math.random() * 0.28;
      cloud.scale.setScalar(baseScale * 0.4);
      effectsGroup.add(cloud);
      effects.push({
        mesh: cloud,
        velocity: new THREE.Vector3(Math.cos(ang) * 1.4, 2.4 + Math.random() * 2.2, Math.sin(ang) * 1.4),
        elapsed: 0,
        duration: 0.65 + Math.random() * 0.25,
        baseScale,
        kind: "puff"
      });
    }

    // Dual-layer scorched ground mark (charred dark core + glowing ember rim)
    helpers.groundDecal(impact, 0x2b1810, radius * 0.58, 4.4);
    helpers.burst(impact, 0xf97316, radius);
  }

  // 2. Stag Beetle: Twin Closing Pincer Arcs + Bronze Armor-Shred Shards + Overhead Slam Shockwave!
  function stagPinchVfx(point, yawAngle) {
    if (effects.length > MAX_EFFECTS) return;
    for (const side of [-1, 1]) {
      const mat = ownedMaterial(0xfbbf24, 0.92, false, { side: THREE.DoubleSide, depthWrite: false });
      const arc = new THREE.Mesh(SHARED_GEOS.pinchArc, mat);
      arc.position.set(point.x, Math.max(0.45, point.y + 0.5), point.z);
      arc.rotation.x = -Math.PI / 2;
      arc.rotation.z = -yawAngle + (side > 0 ? 0.15 : Math.PI - 0.15);
      arc.scale.setScalar(0.95);
      arc.renderOrder = 5;
      effectsGroup.add(arc);
      effects.push({
        mesh: arc,
        elapsed: 0,
        duration: 0.24,
        startAngle: arc.rotation.z,
        sweepAngle: -side * 0.72,
        startScale: 1.05,
        endScale: 0.42,
        kind: "pinchSnap"
      });
    }
    helpers.sparks(point, 0xf59e0b);
  }

  function stagArmorBreakVfx(point) {
    if (effects.length > MAX_EFFECTS) return;
    for (let i = 0; i < 6; i++) {
      const mat = ownedMaterial(i % 2 === 0 ? 0xf59e0b : 0xfef08a, 1, true);
      const shard = new THREE.Mesh(SHARED_GEOS.shard, mat);
      shard.position.set(point.x, Math.max(0.45, point.y + 0.45), point.z);
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
      effectsGroup.add(shard);
      effects.push({
        mesh: shard,
        velocity: new THREE.Vector3(Math.cos(ang) * (2.6 + Math.random() * 2), 3.0 + Math.random() * 2.2, Math.sin(ang) * (2.6 + Math.random() * 2)),
        spin: new THREE.Vector3(12, 14, 10),
        elapsed: 0,
        duration: 0.62,
        kind: "debris"
      });
    }
  }

  function stagSlamVfx(point) {
    helpers.burst(point, 0xf59e0b, 2.6);
    helpers.groundDecal(point, 0x543c26, 1.35, 3.6);
    helpers.puff(point, 0xe7d8b9, 7, 0.34, 0.48);
  }

  // 3. Centipede: Rising Spiraling Venom Mist during Coil + Leg Autotomy Debris
  function centipedeCoilVenomVfx(point, radius = 0.85) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0x84cc16, 0.82, false, { side: THREE.DoubleSide, depthWrite: false });
    const arc = new THREE.Mesh(SHARED_GEOS.windArc, mat);
    arc.position.set(point.x, Math.max(0.24, point.y + 0.25), point.z);
    arc.rotation.x = -Math.PI / 2;
    arc.rotation.z = Math.random() * Math.PI * 2;
    arc.scale.setScalar(radius * 1.15);
    arc.renderOrder = 4;
    effectsGroup.add(arc);
    effects.push({
      mesh: arc,
      elapsed: 0,
      duration: 0.48,
      spinY: 11.5,
      riseY: 1.05,
      baseOpacity: 0.82,
      kind: "swirlRing"
    });
    helpers.puff(point, 0xa3e635, 3, 0.2, 0.38);
  }

  // 4. Rhino Beetle: Twin Bulldozer Tread Dust (or dramatic icebreaker twin bow water spray in lakes!)
  function rhinoChargeDustVfx(point, dirX, dirZ) {
    if (effects.length > MAX_EFFECTS) return;
    const w = getWaterInfo(point.x, point.z);
    if (w.inWater) {
      helpers.waterBowSprayVfx(point, dirX, dirZ, w.waterY, 1.15);
      return;
    }
    const perpX = -dirZ;
    const perpZ = dirX;
    for (const side of [-1, 1]) {
      const mat = ownedMaterial(0xd6c7aa, 0.86, true);
      const cloud = new THREE.Mesh(SHARED_GEOS.puff, mat);
      cloud.position.set(
        point.x - dirX * 0.75 + perpX * side * 0.65,
        0.2,
        point.z - dirZ * 0.75 + perpZ * side * 0.65
      );
      const baseScale = 0.24 + Math.random() * 0.14;
      cloud.scale.setScalar(baseScale * 0.45);
      effectsGroup.add(cloud);
      effects.push({
        mesh: cloud,
        velocity: new THREE.Vector3(-dirX * 1.8 + perpX * side * 0.9, 1.3 + Math.random() * 0.9, -dirZ * 1.8 + perpZ * side * 0.9),
        elapsed: 0,
        duration: 0.42,
        baseScale,
        kind: "puff"
      });
    }
  }

  function rhinoLaunchVfx(point) {
    if (effects.length > MAX_EFFECTS) return;
    const w = getWaterInfo(point.x, point.z);
    if (w.inWater) {
      // Launching an opponent inside a pond erupts a massive liquid splash instead of dry dirt clods!
      helpers.bigWaterSplashVfx(point, w.waterY, 1.35);
      return;
    }
    // Double-tier seismic shockwave + flying dirt clods on dry land!
    helpers.burst(point, 0xf59e0b, 3.2);
    const outer = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(0xfef3c7, 0.88, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(point.x, 0.05, point.z);
    outer.scale.setScalar(0.35);
    outer.renderOrder = 4;
    effectsGroup.add(outer);
    effects.push({ mesh: outer, elapsed: 0, duration: 0.45, radius: 3.9, kind: "ring" });

    for (let i = 0; i < 6; i++) {
      const mat = ownedMaterial(i % 2 === 0 ? 0x8c6239 : 0x6b4b2a, 1, true);
      const clod = new THREE.Mesh(SHARED_GEOS.shard, mat);
      clod.position.set(point.x, 0.22, point.z);
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
      effectsGroup.add(clod);
      effects.push({
        mesh: clod,
        velocity: new THREE.Vector3(Math.cos(ang) * (3.2 + Math.random() * 2.2), 4.6 + Math.random() * 2.6, Math.sin(ang) * (3.2 + Math.random() * 2.2)),
        spin: new THREE.Vector3(10, 12, 8),
        elapsed: 0,
        duration: 0.68,
        kind: "debris"
      });
    }
    helpers.groundDecal(point, 0x5c4732, 1.55, 3.8);
    helpers.puff(point, 0xe7d8b9, 6, 0.34, 0.48);
  }

  function rhinoRecoverySpinVfx(point) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0x7dd3fc, 0.9, false, { side: THREE.DoubleSide, depthWrite: false });
    const arc = new THREE.Mesh(SHARED_GEOS.windArc, mat);
    arc.position.set(point.x, Math.max(0.6, point.y + 0.5), point.z);
    arc.rotation.x = -Math.PI / 2;
    arc.scale.setScalar(0.95);
    arc.renderOrder = 5;
    effectsGroup.add(arc);
    effects.push({
      mesh: arc,
      elapsed: 0,
      duration: 0.45,
      spinY: 14,
      riseY: 0.6,
      baseOpacity: 0.9,
      kind: "swirlRing"
    });
  }

  // 5. Victory celebration confetti burst!
  function victoryConfetti(winner) {
    const palette =
      winner === "blue" ? [0x3b82f6, 0x60a5fa, 0xfef08a, 0xffffff] :
      winner === "red" ? [0xef4444, 0xfb923c, 0xfef08a, 0xffffff] :
      [0xfef08a, 0x86efac, 0x93c5fd, 0xffffff];
    for (let i = 0; i < 42; i++) {
      const mat = ownedMaterial(palette[i % palette.length], 0.96, false, { side: THREE.DoubleSide });
      const piece = new THREE.Mesh(SHARED_GEOS.confetti, mat);
      piece.position.set((Math.random() - 0.5) * 14, 1.2 + Math.random() * 1.5, (Math.random() - 0.5) * 8);
      piece.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      piece.scale.setScalar(1.1 + Math.random() * 0.7);
      effectsGroup.add(piece);
      effects.push({
        mesh: piece,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 8.5, 6.5 + Math.random() * 6.5, (Math.random() - 0.5) * 8.5),
        spin: new THREE.Vector3(6 + Math.random() * 8, 8 + Math.random() * 8, 6),
        elapsed: 0,
        duration: 2.2 + Math.random() * 0.8,
        kind: "confetti"
      });
    }
  }

  return {
    bombardierJetVfx,
    bombardierBlastVfx,
    stagPinchVfx,
    stagArmorBreakVfx,
    stagSlamVfx,
    centipedeCoilVenomVfx,
    rhinoChargeDustVfx,
    rhinoLaunchVfx,
    rhinoRecoverySpinVfx,
    victoryConfetti
  };
}
