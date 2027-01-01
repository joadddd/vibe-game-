import * as THREE from "three";
import { MAX_EFFECTS, SHARED_GEOS, ownedMaterial } from "./shared.js";

// Dedicated per-species VFX for Predators & Tacticians: Butterfly, Spider, Grasshopper, Mantis

export function createPredatorsVfx({ effectsGroup, effects, helpers }) {
  // 1. Butterfly: Vivid Fan-Shaped Wind Gust + Ribbons + Swirling Iridescent Pollen Scales!
  function butterflyGustVfx(origin, dirX, dirZ, team = "blue") {
    if (effects.length > MAX_EFFECTS) return;
    const yaw = Math.atan2(dirX, dirZ);
    const windCore = 0xffffff;
    const windTint = team === "blue" ? 0x38bdf8 : 0xfacc15;
    const windSoft = team === "blue" ? 0xbae6fd : 0xfef08a;
    const perpX = -dirZ;
    const perpZ = dirX;

    // 4 vivid layered crescent wind waves surging forward in a wide fan cone!
    for (let i = 0; i < 4; i++) {
      const col = i === 0 ? windCore : i % 2 === 1 ? windTint : windSoft;
      const mat = ownedMaterial(col, 0.94 - i * 0.08, false, {
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const arc = new THREE.Mesh(SHARED_GEOS.windArc, mat);
      const lead = 0.45 + i * 0.62;
      arc.position.set(
        origin.x + dirX * lead,
        Math.max(0.46, origin.y - 0.12 - i * 0.09),
        origin.z + dirZ * lead
      );
      arc.rotation.order = "YXZ";
      arc.rotation.y = yaw;
      arc.rotation.x = -Math.PI * 0.28;
      arc.rotation.z = Math.PI * 0.5;
      arc.scale.setScalar(0.65 + i * 0.22);
      arc.renderOrder = 6;
      effectsGroup.add(arc);
      const spd = 8.2 + i * 1.5;
      effects.push({
        mesh: arc,
        velocity: new THREE.Vector3(dirX * spd, -1.0, dirZ * spd),
        elapsed: 0,
        duration: 0.56 + i * 0.06,
        startScale: 0.65 + i * 0.2,
        endScale: 2.65 + i * 0.45,
        baseOpacity: 0.92 - i * 0.08,
        kind: "windWave"
      });
    }

    // 4 elongated translucent wind-stream ribbons shooting out from wingtips
    for (let r = 0; r < 4; r++) {
      const offset = (r - 1.5) * 0.36;
      const sx = dirX + perpX * offset * 0.55;
      const sz = dirZ + perpZ * offset * 0.55;
      const sl = Math.hypot(sx, sz) || 1;
      const rnx = sx / sl;
      const rnz = sz / sl;
      const sm = ownedMaterial(r % 2 === 0 ? windCore : windTint, 0.85, false, {
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ribbon = new THREE.Mesh(SHARED_GEOS.streak, sm);
      ribbon.position.set(
        origin.x + dirX * 0.55 + perpX * offset,
        Math.max(0.45, origin.y - 0.1 + (r % 2 === 0 ? 0.1 : -0.1)),
        origin.z + dirZ * 0.55 + perpZ * offset
      );
      ribbon.rotation.x = -Math.PI / 2;
      ribbon.rotation.z = -Math.atan2(rnx, rnz);
      ribbon.scale.set(0.85, 1.35, 1);
      ribbon.renderOrder = 5;
      effectsGroup.add(ribbon);
      effects.push({
        mesh: ribbon,
        velocity: new THREE.Vector3(rnx * 10.5, -0.8, rnz * 10.5),
        elapsed: 0,
        duration: 0.44,
        startScale: 0.9,
        endScale: 1.8,
        baseOpacity: 0.85,
        kind: "windWave"
      });
    }

    // 14 swirling shimmering pollen scales riding the wind fan
    for (let i = 0; i < 14; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const vx = dirX + perpX * spread;
      const vz = dirZ + perpZ * spread;
      const vl = Math.hypot(vx, vz) || 1;
      const spd = 6.2 + Math.random() * 5.2;
      const mat = ownedMaterial(i % 2 === 0 ? windTint : 0xffffff, 0.94, false, {
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const flake = new THREE.Mesh(SHARED_GEOS.confetti, mat);
      flake.position.set(
        origin.x + dirX * 0.35 + perpX * (Math.random() - 0.5) * 0.65,
        origin.y + (Math.random() - 0.5) * 0.4,
        origin.z + dirZ * 0.35 + perpZ * (Math.random() - 0.5) * 0.65
      );
      flake.scale.setScalar(0.85 + Math.random() * 0.55);
      flake.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      effectsGroup.add(flake);
      effects.push({
        mesh: flake,
        velocity: new THREE.Vector3((vx / vl) * spd, -0.7 + Math.random() * 0.9, (vz / vl) * spd),
        spin: new THREE.Vector3(6 + Math.random() * 8, 8 + Math.random() * 8, 5),
        elapsed: 0,
        duration: 0.65 + Math.random() * 0.25,
        kind: "pollenFlake"
      });
    }
  }

  function windSlowSwirlVfx(point, radius = 0.85) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0xbae6fd, 0.78, false, { side: THREE.DoubleSide, depthWrite: false });
    const arc = new THREE.Mesh(SHARED_GEOS.windArc, mat);
    arc.position.set(point.x, Math.max(0.28, point.y + 0.35), point.z);
    arc.rotation.x = -Math.PI / 2;
    arc.rotation.z = Math.random() * Math.PI * 2;
    arc.scale.setScalar(radius * 0.95);
    arc.renderOrder = 4;
    effectsGroup.add(arc);
    effects.push({
      mesh: arc,
      elapsed: 0,
      duration: 0.45,
      spinY: 9.5,
      riseY: 0.85,
      baseOpacity: 0.78,
      kind: "swirlRing"
    });
  }

  // 2. Trapdoor Spider: multi-strand glistening silk shot + rich purple venom droplets
  function spiderVenomBiteVfx(point, isAmbush = false) {
    if (effects.length > MAX_EFFECTS) return;
    const count = isAmbush ? 6 : 4;
    for (let i = 0; i < count; i++) {
      const mat = ownedMaterial(i % 2 === 0 ? 0xa855f7 : 0xd8b4fe, 0.9, true, {
        emissive: 0x7e22ce,
        emissiveIntensity: 0.42
      });
      const b = new THREE.Mesh(SHARED_GEOS.bubble, mat);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      b.position.set(point.x, Math.max(0.32, point.y + 0.35), point.z);
      const baseScale = isAmbush ? 0.14 : 0.1;
      b.scale.setScalar(baseScale);
      effectsGroup.add(b);
      effects.push({
        mesh: b,
        velocity: new THREE.Vector3(Math.cos(ang) * 2.2, 1.5 + Math.random() * 1.4, Math.sin(ang) * 2.2),
        elapsed: 0,
        duration: 0.42,
        baseScale,
        kind: "puff"
      });
    }
    if (isAmbush) helpers.burst(point, 0xa855f7, 1.8);
  }

  // 3. Grasshopper: spring launch pressure ring + V-wake + spiny kick crescent + metal clang vs Rhino!
  function grasshopperLeapVfx(point, dirX, dirZ) {
    if (effects.length > MAX_EFFECTS) return;
    const ring = new THREE.Mesh(
      SHARED_GEOS.ring,
      ownedMaterial(0xbef264, 0.88, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, 0.05, point.z);
    ring.scale.setScalar(0.2);
    ring.renderOrder = 4;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.34, radius: 1.9, kind: "ring" });

    // V-shaped launch wind wake behind hind legs
    const yaw = Math.atan2(dirX, dirZ);
    for (const side of [-1, 1]) {
      const sm = ownedMaterial(0xeefce0, 0.82, false, { side: THREE.DoubleSide, depthWrite: false });
      const st = new THREE.Mesh(SHARED_GEOS.streak, sm);
      st.position.set(point.x + side * 0.25, 0.35, point.z);
      st.rotation.x = -Math.PI / 2;
      st.rotation.z = -yaw + side * 0.36;
      st.scale.set(0.65, 1.15, 1);
      effectsGroup.add(st);
      effects.push({
        mesh: st,
        velocity: new THREE.Vector3(-dirX * 2.5, 1.4, -dirZ * 2.5),
        elapsed: 0,
        duration: 0.32,
        startScale: 1.0,
        endScale: 0.2,
        baseOpacity: 0.82,
        kind: "windWave"
      });
    }
    helpers.puff(point, 0xd6cfc2, 5, 0.26, 0.38);
  }

  function grasshopperKickVfx(point, dirX, dirZ, antiAir = false) {
    if (effects.length > MAX_EFFECTS) return;
    const yaw = Math.atan2(dirX, dirZ);
    const mat = ownedMaterial(antiAir ? 0xfef08a : 0xa3e635, 0.92, false, {
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const arc = new THREE.Mesh(SHARED_GEOS.windArc, mat);
    arc.position.set(point.x, Math.max(0.42, point.y + 0.42), point.z);
    arc.rotation.order = "YXZ";
    arc.rotation.y = yaw;
    arc.rotation.x = antiAir ? -Math.PI * 0.25 : -Math.PI * 0.48;
    arc.rotation.z = Math.PI * 0.5;
    arc.scale.setScalar(0.55);
    arc.renderOrder = 5;
    effectsGroup.add(arc);
    effects.push({
      mesh: arc,
      velocity: new THREE.Vector3(dirX * 5.2, antiAir ? -1.2 : 0.2, dirZ * 5.2),
      elapsed: 0,
      duration: 0.28,
      startScale: 0.52,
      endScale: 1.55,
      baseOpacity: 0.92,
      kind: "windWave"
    });
    helpers.sparks(point, 0x84cc16);
  }

  function armorClangVfx(point) {
    if (effects.length > MAX_EFFECTS) return;
    // Metallic white-gold spark burst when Grasshopper bounces off Rhino's shell!
    const core = new THREE.Mesh(
      SHARED_GEOS.sphere,
      ownedMaterial(0xffffff, 0.95, false, { depthWrite: false })
    );
    core.position.set(point.x, Math.max(0.55, point.y + 0.55), point.z);
    core.scale.setScalar(0.16);
    core.renderOrder = 6;
    effectsGroup.add(core);
    effects.push({ mesh: core, elapsed: 0, duration: 0.18, startScale: 0.16, endScale: 0.62, baseOpacity: 0.95, kind: "shockDome" });

    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(0xfde047, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, Math.max(0.5, point.y + 0.5), point.z);
    ring.scale.setScalar(0.18);
    ring.renderOrder = 5;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.24, radius: 1.35, kind: "ring" });
    helpers.sparks(point, 0xfde047);
  }

  // 4. Praying Mantis: Twin X-Cross Glowing Scythe Slashes + Neon Threat Shockwave!
  function mantisCrossSlashVfx(point, yawAngle) {
    if (effects.length > MAX_EFFECTS) return;
    const tilts = [0.46, -0.46];
    tilts.forEach((tilt, idx) => {
      // Outer neon lime slash
      const outer = new THREE.Mesh(
        SHARED_GEOS.slash,
        ownedMaterial(0x84cc16, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
      );
      outer.position.set(point.x, Math.max(0.55, point.y + 0.72), point.z);
      outer.rotation.order = "YXZ";
      outer.rotation.y = yawAngle;
      outer.rotation.x = -Math.PI * 0.42 + tilt * 0.45;
      outer.rotation.z = tilt + Math.PI * 0.5;
      outer.scale.setScalar(0.75);
      outer.renderOrder = 5;
      effectsGroup.add(outer);
      effects.push({ mesh: outer, elapsed: 0, duration: 0.24, targetScale: 1.48, kind: "slash" });

      // Inner crisp white core blade streak
      const inner = new THREE.Mesh(
        SHARED_GEOS.slash,
        ownedMaterial(0xf7fee7, 0.96, false, { side: THREE.DoubleSide, depthWrite: false })
      );
      inner.position.copy(outer.position);
      inner.rotation.copy(outer.rotation);
      inner.scale.setScalar(0.55 + idx * 0.04);
      inner.renderOrder = 6;
      effectsGroup.add(inner);
      effects.push({ mesh: inner, elapsed: 0, duration: 0.18, targetScale: 1.18, kind: "slash" });
    });
  }

  function mantisBluffVfx(point) {
    helpers.burst(point, 0xa3e635, 3.6);
    const dome = new THREE.Mesh(
      SHARED_GEOS.sphere,
      ownedMaterial(0xbef264, 0.42, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    dome.position.set(point.x, Math.max(0.45, point.y + 0.45), point.z);
    dome.scale.setScalar(0.4);
    dome.renderOrder = 4;
    effectsGroup.add(dome);
    effects.push({ mesh: dome, elapsed: 0, duration: 0.36, startScale: 0.4, endScale: 2.35, baseOpacity: 0.42, kind: "shockDome" });
  }

  return {
    butterflyGustVfx,
    windSlowSwirlVfx,
    spiderVenomBiteVfx,
    grasshopperLeapVfx,
    grasshopperKickVfx,
    armorClangVfx,
    mantisCrossSlashVfx,
    mantisBluffVfx
  };
}
