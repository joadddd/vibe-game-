import * as THREE from "three";
import { getTerrainHeight, getWaterInfo } from "./terrain.js";
import { MAX_EFFECTS, SHARED_GEOS, getTextSpriteTexture, ownedMaterial, disposeObject } from "./vfx/shared.js";
import { createSwarmVfx } from "./vfx/swarm.js";
import { createPredatorsVfx } from "./vfx/predators.js";
import { createTitansVfx } from "./vfx/titans.js";
import { createWaterVfx } from "./vfx/water.js";
import { createSoldiersVfx } from "./vfx/soldiers.js";

const _waterUp = new THREE.Vector3(0, 1, 0);
const _waterVelDir = new THREE.Vector3();

const PROJECTILES = Object.freeze({
  acid_ant: { speed: 18, arc: 1.25, color: 0x22c55e, trailColor: 0x4ade80, size: 0.16 },
  spider: { speed: 14, arc: 1.2, color: 0xe2e8f0, trailColor: 0xf8fafc, size: 0.14 },
  spider_web: { speed: 20, arc: 0.65, color: 0xffffff, trailColor: 0xf1f5f9, size: 0.18 },
  bombardier: { speed: 14, arc: 2.3, color: 0xf97316, trailColor: 0xfdba74, size: 0.26 },
  bee: { speed: 20, arc: 0.45, color: 0xfacc15, trailColor: 0xfef08a, size: 0.13 },
  butterfly: { speed: 11.5, arc: 1.75, color: 0xfacc15, trailColor: 0xfef08a, size: 0.19 },
  soldier_foam: { speed: 17.5, arc: 1.1, color: 0x22d3ee, trailColor: 0xa5f3fc, size: 0.22 },
  soldier_grenade: { speed: 15.0, arc: 2.8, color: 0x4d6b3c, trailColor: 0xfbbf24, size: 0.24 }
});

export function createProjectilesAndEffectsController(projectilesGroup, effectsGroup) {
  if (!projectilesGroup || !effectsGroup) throw new Error("Projectile and effect groups are required.");
  const projectiles = [];
  const effects = [];
  let showCallouts = true;

  function launch(id, origin, destination, onImpact) {
    const spec = PROJECTILES[id];
    if (!spec) return false;
    const start = origin.clone();
    const end = destination.clone();
    const dist = start.distanceTo(end);
    const flightTime = Math.max(0.24, Math.min(1.05, Math.max(dist, 1e-5) / spec.speed));
    const mesh = new THREE.Mesh(SHARED_GEOS.sphere, ownedMaterial(spec.color));
    mesh.scale.setScalar(spec.size || 0.15);
    mesh.position.copy(start);
    projectilesGroup.add(mesh);
    projectiles.push({
      mesh,
      start,
      end,
      elapsed: 0,
      trailTick: 0,
      trailColor: spec.trailColor || spec.color,
      trailSize: (spec.size || 0.15) * 0.72,
      flightTime: Math.max(flightTime, 1e-4),
      arc: spec.arc * Math.max(0.35, Math.min(1.5, dist / 6)),
      onImpact
    });
    return true;
  }

  function burst(point, color = 0xf97316, radius = 3) {
    const ring = new THREE.Mesh(
      SHARED_GEOS.ring,
      ownedMaterial(color, 0.9, false, { depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(point);
    const groundY = getTerrainHeight(point.x, point.z);
    ring.position.y = Math.max(groundY + 0.055, point.y);
    ring.scale.setScalar(0.05);
    ring.renderOrder = 3;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.36, radius, kind: "ring" });
  }

  function sparks(point, color) {
    if (effects.length > MAX_EFFECTS) return;
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(SHARED_GEOS.spark, ownedMaterial(color));
      mesh.position.copy(point);
      mesh.position.y += 0.42;
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      const velocity = new THREE.Vector3(Math.random() - 0.5, 0.8 + Math.random() * 1.6, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(2.6 + Math.random() * 2.4);
      effectsGroup.add(mesh);
      effects.push({ mesh, velocity, elapsed: 0, duration: 0.26, kind: "spark" });
    }
  }

  function streamBurst(origin, dirX, dirZ, color = 0xf97316, count = 6) {
    if (effects.length > MAX_EFFECTS) return;
    for (let i = 0; i < count; i++) {
      const mat = ownedMaterial(color, 0.92, true);
      const mesh = new THREE.Mesh(SHARED_GEOS.puff, mat);
      mesh.position.copy(origin);
      const spread = 0.38;
      const vx = dirX + (Math.random() - 0.5) * spread;
      const vz = dirZ + (Math.random() - 0.5) * spread;
      const spd = 4.2 + Math.random() * 3.8;
      const velocity = new THREE.Vector3(vx * spd, 0.8 + Math.random() * 1.8, vz * spd);
      const baseScale = 0.14 + Math.random() * 0.14;
      mesh.scale.setScalar(baseScale * 0.5);
      effectsGroup.add(mesh);
      effects.push({ mesh, velocity, elapsed: 0, duration: 0.32 + Math.random() * 0.15, baseScale, kind: "puff" });
    }
  }

  function puff(point, color = 0xe7d8b9, count = 5, radius = 0.25, duration = 0.45) {
    if (effects.length > MAX_EFFECTS) return;
    // Automatically turn dry earth/dust puffs triggered inside a pond into crisp water splashes!
    if (color === 0xe7d8b9 || color === 0xd6cfc2 || color === 0x9c968d) {
      const w = getWaterInfo(point.x, point.z);
      if (w.inWater) {
        waterVfx.waterSplashVfx(point, w.waterY, Math.max(4, count));
        waterVfx.waterRippleVfx(point.x, point.z, w.waterY, Math.max(0.9, radius * 4.5));
        return;
      }
    }
    for (let i = 0; i < count; i++) {
      const mat = ownedMaterial(color, 0.9, true);
      const mesh = new THREE.Mesh(SHARED_GEOS.puff, mat);
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
      const spread = 0.15 + Math.random() * 0.45;
      mesh.position.set(
        point.x + Math.cos(angle) * spread * radius * 2.2,
        Math.max(0.16, point.y + 0.24 + Math.random() * 0.28),
        point.z + Math.sin(angle) * spread * radius * 2.2
      );
      const baseScale = radius * (0.72 + Math.random() * 0.65);
      mesh.scale.setScalar(baseScale * 0.45);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      const velocity = new THREE.Vector3(
        Math.cos(angle) * (0.9 + Math.random() * 1.7),
        1.2 + Math.random() * 2.0,
        Math.sin(angle) * (0.9 + Math.random() * 1.7)
      );
      effectsGroup.add(mesh);
      effects.push({
        mesh,
        velocity,
        elapsed: 0,
        duration: duration * (0.8 + Math.random() * 0.35),
        baseScale,
        kind: "puff"
      });
    }
  }

  function slashArc(point, yawAngle, color = 0xbef264, radius = 1.15) {
    const mat = ownedMaterial(color, 0.88, false, { side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(SHARED_GEOS.slash, mat);
    mesh.position.set(point.x, Math.max(0.45, point.y + 0.65), point.z);
    mesh.rotation.x = -Math.PI * 0.44;
    mesh.rotation.z = -yawAngle + Math.PI * 0.5;
    mesh.scale.setScalar(radius * 0.65);
    mesh.renderOrder = 4;
    effectsGroup.add(mesh);
    effects.push({ mesh, elapsed: 0, duration: 0.22, targetScale: radius, kind: "slash" });
  }

  function groundDecal(point, color = 0x3b281c, radius = 1.2, duration = 3.6) {
    if (effects.length > MAX_EFFECTS) return;
    if (getWaterInfo(point.x, point.z).inWater) return;
    const mat = ownedMaterial(color, 0.44, false, {
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3
    });
    const mesh = new THREE.Mesh(SHARED_GEOS.decal, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.random() * Math.PI * 2;
    const gy = getTerrainHeight(point.x, point.z);
    mesh.position.set(point.x, gy + 0.032, point.z);
    mesh.scale.setScalar(radius);
    mesh.renderOrder = 2;
    effectsGroup.add(mesh);
    effects.push({ mesh, elapsed: 0, duration, baseOpacity: 0.44, kind: "decal" });
  }

  function floatingText(point, text, colorCss = "#fef08a", scale = 1.0) {
    if (!showCallouts || effects.length > MAX_EFFECTS) return;
    let activeTexts = 0;
    let stackLift = 0;
    for (let i = 0; i < effects.length; i++) {
      const e = effects[i];
      if (e.kind !== "text") continue;
      activeTexts++;
      const d = Math.hypot(e.mesh.position.x - point.x, e.mesh.position.z - point.z);
      if (d < 2.8) stackLift += 0.62;
    }
    if (activeTexts >= 4) return;
    const tex = getTextSpriteTexture(text, colorCss);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
    mat.userData.combatOwnedMaterial = true;
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(
      point.x + (Math.random() - 0.5) * 0.25,
      Math.max(1.35, point.y + 1.55) + stackLift,
      point.z + (Math.random() - 0.5) * 0.25
    );
    sprite.scale.set(2.15 * scale, 0.6 * scale, 1);
    sprite.renderOrder = 12;
    effectsGroup.add(sprite);
    effects.push({ mesh: sprite, elapsed: 0, duration: 0.85, baseScaleX: 2.15 * scale, baseScaleY: 0.6 * scale, kind: "text" });
  }

  function debris(point, color = 0x9c573c, count = 4) {
    for (let i = 0; i < count; i++) {
      const mat = ownedMaterial(color, 1, true);
      const mesh = new THREE.Mesh(SHARED_GEOS.debris, mat);
      mesh.position.set(point.x + (Math.random() - 0.5) * 0.35, Math.max(0.25, point.y + 0.25), point.z + (Math.random() - 0.5) * 0.35);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      const angle = Math.random() * Math.PI * 2;
      const velocity = new THREE.Vector3(
        Math.cos(angle) * (2.6 + Math.random() * 2.4),
        3.2 + Math.random() * 2.2,
        Math.sin(angle) * (2.6 + Math.random() * 2.4)
      );
      const spin = new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      effectsGroup.add(mesh);
      effects.push({ mesh, velocity, spin, elapsed: 0, duration: 0.72, kind: "debris" });
    }
  }

  function silkLine(fromPoint, toPoint, duration = 0.32) {
    // Twin glistening twisted spider silk strands!
    for (let s = 0; s < 2; s++) {
      const start = fromPoint.clone();
      const end = toPoint.clone();
      if (s === 1) {
        start.y += 0.05;
        end.y -= 0.04;
      }
      const dir = end.clone().sub(start);
      const len = Math.max(0.05, dir.length());
      const mat = ownedMaterial(s === 0 ? 0xffffff : 0xe2e8f0, 0.94);
      const mesh = new THREE.Mesh(SHARED_GEOS.silkLine, mat);
      mesh.position.copy(start).addScaledVector(dir, 0.5);
      mesh.scale.set(s === 0 ? 1.1 : 0.7, len, s === 0 ? 1.1 : 0.7);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      effectsGroup.add(mesh);
      effects.push({ mesh, elapsed: 0, duration, kind: "silkLine" });
    }
  }

  function webNet(targetGroup, radius = 0.8, duration = 2.2) {
    const group = new THREE.Group();
    const mat = ownedMaterial(0xffffff, 0.9);
    const disc = new THREE.Mesh(SHARED_GEOS.webGroundRing, mat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.042;
    disc.scale.setScalar(radius * 1.22);
    group.add(disc);

    const innerDisc = new THREE.Mesh(SHARED_GEOS.webGroundRing, mat);
    innerDisc.rotation.x = -Math.PI / 2;
    innerDisc.position.y = 0.044;
    innerDisc.scale.setScalar(radius * 0.7);
    group.add(innerDisc);

    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(SHARED_GEOS.webSpoke, mat);
      spoke.position.y = 0.046;
      spoke.rotation.y = (i / 6) * Math.PI;
      spoke.scale.set(radius * 1.3, 1, 1);
      group.add(spoke);
    }

    const wraps = [
      { y: 0.32, rx: 1.2, rz: 0.28 },
      { y: 0.48, rx: 0.95, rz: -0.62 },
      { y: 0.62, rx: 0.65, rz: 0.45 }
    ];
    wraps.forEach((w) => {
      const ring = new THREE.Mesh(SHARED_GEOS.webRing, mat);
      ring.position.y = w.y * Math.min(1.4, Math.max(0.7, radius));
      ring.rotation.set(w.rx, 0, w.rz);
      ring.scale.setScalar(radius * 0.98);
      group.add(ring);
    });

    if (targetGroup) {
      group.position.set(targetGroup.position.x, targetGroup.position.y, targetGroup.position.z);
    }
    effectsGroup.add(group);
    effects.push({ mesh: group, mat, targetGroup, elapsed: 0, duration, kind: "webNet" });
  }

  // Crisp, tidy KO pop effect readable from wide view without obscuring nearby brawls!
  function koBurstVfx(point, teamColor = 0xffffff, radius = 0.7) {
    if (effects.length > MAX_EFFECTS) return;
    const gy = getTerrainHeight(point.x, point.z);
    const ring = new THREE.Mesh(
      SHARED_GEOS.thinRing,
      ownedMaterial(teamColor, 0.92, false, { side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, Math.max(gy + 0.06, point.y + 0.05), point.z);
    ring.scale.setScalar(0.22);
    ring.renderOrder = 5;
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.34, radius: Math.max(1.25, radius * 1.95), kind: "ring" });

    for (let i = 0; i < 5; i++) {
      const mat = ownedMaterial(i === 0 ? 0xffffff : teamColor, 0.95, true);
      const piece = new THREE.Mesh(SHARED_GEOS.spark, mat);
      const ang = (i / 5) * Math.PI * 2 + Math.random() * 0.4;
      piece.position.set(point.x, Math.max(gy + 0.35, point.y + 0.35), point.z);
      piece.scale.setScalar(1.25);
      effectsGroup.add(piece);
      effects.push({
        mesh: piece,
        velocity: new THREE.Vector3(Math.cos(ang) * 3.1, 2.4 + Math.random() * 1.6, Math.sin(ang) * 3.1),
        elapsed: 0,
        duration: 0.36,
        kind: "spark"
      });
    }
  }

  // Fresh blades of grass kicked into the air on energetic dry-ground impacts!
  function grassKickVfx(point, count = 5) {
    if (effects.length > MAX_EFFECTS) return;
    if (getWaterInfo(point.x, point.z).inWater) return;
    const gy = getTerrainHeight(point.x, point.z);
    const palette = [0x65a30d, 0x84cc16, 0x4d7c0f, 0xa3e635];
    for (let i = 0; i < count; i++) {
      const mat = ownedMaterial(palette[i % palette.length], 0.95, false, { side: THREE.DoubleSide });
      const blade = new THREE.Mesh(SHARED_GEOS.confetti, mat);
      const ang = Math.random() * Math.PI * 2;
      blade.position.set(point.x + Math.cos(ang) * 0.28, gy + 0.14, point.z + Math.sin(ang) * 0.28);
      blade.scale.set(0.55, 1.35, 1);
      blade.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      effectsGroup.add(blade);
      effects.push({
        mesh: blade,
        velocity: new THREE.Vector3(Math.cos(ang) * (1.8 + Math.random() * 2.2), 2.8 + Math.random() * 2.2, Math.sin(ang) * (1.8 + Math.random() * 2.2)),
        spin: new THREE.Vector3(9, 11, 8),
        elapsed: 0,
        duration: 0.56,
        kind: "confetti"
      });
    }
  }

  function setShowCallouts(flag) {
    showCallouts = Boolean(flag);
  }

  const waterVfx = createWaterVfx({ effectsGroup, effects });
  const helpers = {
    burst,
    sparks,
    streamBurst,
    puff,
    groundDecal,
    debris,
    waterSplashVfx: waterVfx.waterSplashVfx,
    bigWaterSplashVfx: waterVfx.bigWaterSplashVfx,
    waterRippleVfx: waterVfx.waterRippleVfx,
    waterBowSprayVfx: waterVfx.waterBowSprayVfx
  };
  const swarmVfx = createSwarmVfx({ effectsGroup, effects, helpers });
  const predatorsVfx = createPredatorsVfx({ effectsGroup, effects, helpers });
  const titansVfx = createTitansVfx({ effectsGroup, effects, helpers });
  const soldiersVfx = createSoldiersVfx({ effectsGroup, effects, helpers });

  function step(simDt) {
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const projectile = projectiles[i];
      projectile.elapsed += dt;
      projectile.trailTick += dt;
      const t = Math.min(1, projectile.elapsed / projectile.flightTime);
      projectile.mesh.position.lerpVectors(projectile.start, projectile.end, t);
      projectile.mesh.position.y += 4 * projectile.arc * t * (1 - t);
      if (projectile.trailTick >= 0.036 && effects.length < MAX_EFFECTS) {
        projectile.trailTick = 0;
        const dot = new THREE.Mesh(SHARED_GEOS.puff, ownedMaterial(projectile.trailColor, 0.78, true));
        dot.position.copy(projectile.mesh.position);
        const s = projectile.trailSize;
        dot.scale.setScalar(s);
        effectsGroup.add(dot);
        effects.push({ mesh: dot, velocity: new THREE.Vector3(0, 0.42, 0), elapsed: 0, duration: 0.24, baseScale: s, kind: "puff" });
      }
      if (t >= 1) {
        disposeObject(projectile.mesh);
        projectiles.splice(i, 1);
        if (projectile.onImpact) projectile.onImpact(projectile.end.clone());
      }
    }

    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      effect.elapsed += dt;
      const t = Math.min(1, effect.elapsed / effect.duration);

      if (effect.kind === "ring") {
        effect.mesh.scale.setScalar(Math.max(0.001, effect.radius * (0.15 + 0.85 * Math.sin(t * Math.PI * 0.5))));
        effect.mesh.material.opacity = 0.9 * (1 - t);
      } else if (effect.kind === "waterWake") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.multiplyScalar(Math.exp(-2.2 * dt));
        effect.mesh.scale.set(
          effect.baseScale * (0.55 + t * 0.95),
          effect.baseScale * (0.75 + t * 1.15),
          1
        );
        effect.mesh.material.opacity = effect.baseOpacity * (1 - t) * (1 - t * 0.45);
      } else if (effect.kind === "waterDrop") {
        // Real liquid droplet physics: aerodynamic drag, stretch along velocity vector, vanish into pond!
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 21 * dt;
        const airDrag = Math.exp(-0.75 * dt);
        effect.velocity.x *= airDrag;
        effect.velocity.z *= airDrag;
        const spd = effect.velocity.length();
        if (spd > 0.05) {
          _waterVelDir.copy(effect.velocity).divideScalar(spd);
          effect.mesh.quaternion.setFromUnitVectors(_waterUp, _waterVelDir);
        }
        const stretch = 1.0 + Math.min(1.85, spd * 0.16);
        const w = effect.baseR / Math.pow(stretch, 0.35);
        const shrink = t > 0.72 ? Math.max(0.05, 1 - (t - 0.72) / 0.28) : 1;
        effect.mesh.scale.set(w * shrink, effect.baseR * stretch * shrink, w * shrink);
        effect.mesh.material.opacity = effect.baseOpacity * (t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1);
        // Absorb immediately when plunging back into the pond surface (never bounce!)
        if (effect.velocity.y < 0 && effect.mesh.position.y <= effect.waterY + 0.015) {
          effect.elapsed = effect.duration;
          effect.mesh.visible = false;
        }
      } else if (effect.kind === "waterJet") {
        // Translucent liquid spray ribbon bursting diagonally outward and thinning into mist
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 9.5 * dt;
        effect.velocity.multiplyScalar(Math.exp(-2.8 * dt));
        const len = effect.targetLen * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
        const thin = effect.baseWidth * (1 - t * 0.68);
        effect.mesh.scale.set(Math.max(0.02, thin), Math.max(0.05, len), Math.max(0.02, thin));
        effect.mesh.material.opacity = effect.baseOpacity * (t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.4));
      } else if (effect.kind === "waterMist") {
        // Soft airy water-spray mist or steam cloud expanding smoothly
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= (effect.gravity || 0) * dt;
        effect.velocity.multiplyScalar(Math.exp(-1.9 * dt));
        const sz = effect.startSize + (effect.endSize - effect.startSize) * Math.sin(t * Math.PI * 0.5);
        effect.mesh.scale.set(sz, sz, 1);
        effect.mesh.material.opacity = effect.baseOpacity * (t < 0.18 ? t / 0.18 : Math.pow(1 - (t - 0.18) / 0.82, 1.35));
      } else if (effect.kind === "waterDrip") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 17 * dt;
        if (effect.mesh.position.y <= effect.floorY) {
          effect.mesh.position.y = effect.floorY;
          effect.velocity.set(0, 0, 0);
          effect.mesh.rotation.x = 0;
          effect.mesh.scale.set(0.085, 0.012, 0.085);
        }
        effect.mesh.material.opacity = (effect.baseOpacity || 0.76) * (1 - t * t);
      } else if (effect.kind === "splashCrown") {
        // Fluted liquid crown rises sharply, flares gracefully, then collapses smoothly back into the pond!
        const rise = Math.sin(Math.min(1, t * (effect.isCore ? 1.05 : 1.22)) * Math.PI);
        const flare = effect.isCore ? 0.55 + t * 0.65 : 0.45 + Math.pow(t, 0.78) * 1.12;
        const h = Math.max(0.04, effect.targetHeight * rise);
        effect.mesh.scale.set(effect.targetScale * flare, h, effect.targetScale * flare);
        effect.mesh.position.y = effect.waterY + h * 0.42;
        effect.mesh.material.opacity = effect.baseOpacity * (t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.35));
      } else if (effect.kind === "steamPlume") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.x *= Math.exp(-1.5 * dt);
        effect.velocity.z *= Math.exp(-1.5 * dt);
        effect.velocity.y = Math.max(0.55, effect.velocity.y * Math.exp(-0.95 * dt));
        const swell = effect.baseScale * (0.48 + 1.45 * Math.sin(Math.min(1, t * 0.95) * Math.PI * 0.5));
        effect.mesh.scale.setScalar(Math.max(0.01, swell));
        effect.mesh.rotation.y += 1.4 * dt;
        effect.mesh.material.opacity = effect.baseOpacity * (t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84);
      } else if (effect.kind === "slash") {
        const s = effect.targetScale * (0.65 + 0.55 * t);
        effect.mesh.scale.setScalar(s);
        effect.mesh.material.opacity = 0.92 * (1 - t * t);
      } else if (effect.kind === "windWave") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.multiplyScalar(Math.exp(-1.8 * dt));
        const s = effect.startScale + (effect.endScale - effect.startScale) * Math.sin(t * Math.PI * 0.5);
        effect.mesh.scale.setScalar(Math.max(0.01, s));
        effect.mesh.material.opacity = effect.baseOpacity * (t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8);
      } else if (effect.kind === "pollenFlake") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.multiplyScalar(Math.exp(-1.5 * dt));
        effect.mesh.rotation.x += effect.spin.x * dt;
        effect.mesh.rotation.y += effect.spin.y * dt;
        effect.mesh.rotation.z += effect.spin.z * dt;
        effect.mesh.material.opacity = 0.92 * (1 - t * t);
      } else if (effect.kind === "swirlRing") {
        effect.mesh.rotation.z += effect.spinY * dt;
        effect.mesh.position.y += effect.riseY * dt;
        const s = 1 + t * 0.35;
        effect.mesh.scale.multiplyScalar(1 + dt * 0.55);
        effect.mesh.material.opacity = effect.baseOpacity * (1 - t);
      } else if (effect.kind === "pinchSnap") {
        const ease = 1 - Math.pow(1 - t, 2);
        effect.mesh.rotation.z = effect.startAngle + effect.sweepAngle * ease;
        const s = effect.startScale + (effect.endScale - effect.startScale) * ease;
        effect.mesh.scale.setScalar(Math.max(0.05, s));
        effect.mesh.material.opacity = 0.92 * (1 - t * t);
      } else if (effect.kind === "shockDome") {
        const s = effect.startScale + (effect.endScale - effect.startScale) * Math.sin(t * Math.PI * 0.5);
        effect.mesh.scale.setScalar(Math.max(0.01, s));
        effect.mesh.material.opacity = effect.baseOpacity * (1 - t);
      } else if (effect.kind === "acidPool") {
        const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
        effect.poolMat.opacity = 0.56 * fade;
        effect.rimMat.opacity = 0.72 * fade;
        effect.bubbleMat.opacity = 0.86 * fade;
        for (const b of effect.bubbles) {
          const cycle = ((effect.elapsed * 2.4 + b.phase) % 1);
          const sc = cycle < 0.78 ? b.baseR * (0.35 + (cycle / 0.78) * 1.15) : b.baseR * (1.5 - ((cycle - 0.78) / 0.22) * 1.45);
          b.mesh.scale.setScalar(Math.max(0.01, sc * fade));
          b.mesh.position.y = 0.03 + cycle * 0.16;
        }
      } else if (effect.kind === "confetti") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 9.5 * dt;
        effect.velocity.x *= Math.exp(-0.9 * dt);
        effect.velocity.z *= Math.exp(-0.9 * dt);
        if (effect.mesh.position.y < 0.04) {
          effect.mesh.position.y = 0.04;
          effect.velocity.set(0, 0, 0);
        } else {
          effect.mesh.rotation.x += effect.spin.x * dt;
          effect.mesh.rotation.y += effect.spin.y * dt;
          effect.mesh.rotation.z += effect.spin.z * dt;
        }
        if (t > 0.75) effect.mesh.material.opacity = Math.max(0, 1 - (t - 0.75) / 0.25);
      } else if (effect.kind === "decal") {
        const fade = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1;
        effect.mesh.material.opacity = effect.baseOpacity * fade;
      } else if (effect.kind === "dangerZone") {
        const pulse = 0.65 + 0.35 * Math.sin(effect.elapsed * 22);
        const fade = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
        effect.mesh.material.opacity = effect.baseOpacity * pulse * fade;
      } else if (effect.kind === "text") {
        effect.mesh.position.y += 1.45 * dt;
        const pop = t < 0.18 ? 0.6 + (t / 0.18) * 0.55 : 1.15 - (t - 0.18) * 0.2;
        effect.mesh.scale.set(effect.baseScaleX * pop, effect.baseScaleY * pop, 1);
        effect.mesh.material.opacity = t > 0.6 ? Math.max(0, 1 - (t - 0.6) / 0.4) : 1;
      } else if (effect.kind === "tracerBolt") {
        effect.mesh.position.lerpVectors(effect.start, effect.end, Math.min(1, t * 1.12));
        const fade = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;
        if (effect.outerMat) effect.outerMat.opacity = 0.92 * fade;
        if (effect.coreMat) effect.coreMat.opacity = 0.98 * fade;
      } else if (effect.kind === "silkLine") {
        effect.mesh.material.opacity = 0.94 * (1 - t);
        const s = Math.max(0.15, 1 - t * 0.7);
        effect.mesh.scale.x = s;
        effect.mesh.scale.z = s;
      } else if (effect.kind === "webNet") {
        if (!effect.targetGroup || !effect.targetGroup.parent) {
          disposeObject(effect.mesh);
          effects.splice(i, 1);
          continue;
        }
        const gy = getTerrainHeight(effect.targetGroup.position.x, effect.targetGroup.position.z);
        effect.mesh.position.set(
          effect.targetGroup.position.x,
          Math.max(gy, effect.targetGroup.position.y),
          effect.targetGroup.position.z
        );
        effect.mat.opacity = 0.9 * (t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      } else if (effect.kind === "puff") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.multiplyScalar(Math.exp(-2.8 * dt));
        const s = effect.baseScale * (0.45 + 1.15 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5)) * (1 - Math.max(0, t - 0.55) * 1.6);
        effect.mesh.scale.setScalar(Math.max(0.001, s));
        const puffAlpha = 0.9 * (1 - t * t);
        if (effect.mesh.material) {
          effect.mesh.material.opacity = puffAlpha;
        } else {
          effect.mesh.traverse((ch) => {
            if (ch.isMesh && ch.material) ch.material.opacity = puffAlpha;
          });
        }
      } else if (effect.kind === "debris") {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 18 * dt;
        if (effect.mesh.position.y < 0.04) {
          effect.mesh.position.y = 0.04;
          effect.velocity.y = Math.abs(effect.velocity.y) * 0.3;
          effect.velocity.x *= 0.65;
          effect.velocity.z *= 0.65;
        }
        effect.mesh.rotation.x += effect.spin.x * dt;
        effect.mesh.rotation.y += effect.spin.y * dt;
        effect.mesh.rotation.z += effect.spin.z * dt;
        if (t > 0.65) {
          const debAlpha = Math.max(0, 1 - (t - 0.65) / 0.35);
          if (effect.mesh.material) {
            effect.mesh.material.transparent = true;
            effect.mesh.material.opacity = debAlpha;
          } else {
            effect.mesh.traverse((ch) => {
              if (ch.isMesh && ch.material) {
                ch.material.transparent = true;
                ch.material.opacity = debAlpha;
              }
            });
          }
        }
      } else {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 9.5 * dt;
        effect.mesh.rotation.x += 12 * dt;
        effect.mesh.rotation.y += 10 * dt;
        effect.mesh.material.opacity = 1 - t;
      }

      if (t >= 1) {
        disposeObject(effect.mesh);
        effects.splice(i, 1);
      }
    }
  }

  function clear() {
    for (const item of projectiles) disposeObject(item.mesh);
    for (const item of effects) disposeObject(item.mesh);
    projectiles.length = 0;
    effects.length = 0;
    for (const child of [...projectilesGroup.children]) disposeObject(child);
    for (const child of [...effectsGroup.children]) disposeObject(child);
  }

  return {
    launch,
    burst,
    sparks,
    streamBurst,
    puff,
    slashArc,
    groundDecal,
    floatingText,
    debris,
    silkLine,
    webNet,
    koBurstVfx,
    grassKickVfx,
    setShowCallouts,
    step,
    clear,
    ...swarmVfx,
    ...predatorsVfx,
    ...titansVfx,
    ...waterVfx,
    ...soldiersVfx
  };
}
