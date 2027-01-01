import * as THREE from "three";
import {
  MAX_EFFECTS,
  SHARED_GEOS,
  getWaterMistTexture,
  ownedMaterial,
  ownedWaterMaterial
} from "./shared.js";
import { WATER_LEVEL, getTerrainHeight, getWaterInfo } from "../terrain.js";

// Realistic stylized liquid water VFX system:
// - Velocity-stretched glossy translucent teardrops that vanish cleanly on water impact (never bounce like plastic balls!)
// - Fluted jagged splash crowns + central Worthington rebound jet + fanned translucent liquid sheets
// - Soft airy water-spray mist sprites & fine translucent air bubbles
// - V-wake trails, Centipede S-swim waves, natural damp grass footprints & billowing steam sizzle!

const _up = new THREE.Vector3(0, 1, 0);
const _dirTmp = new THREE.Vector3();

export function createWaterVfx({ effectsGroup, effects }) {
  function spawnLiquidDrops(origin, waterY, count, opts = {}) {
    const {
      minSpeed = 1.4,
      maxSpeed = 3.2,
      minVy = 2.6,
      maxVy = 4.8,
      spreadR = 0.22,
      minSize = 0.032,
      maxSize = 0.068,
      duration = 0.56
    } = opts;

    for (let i = 0; i < count; i++) {
      if (effects.length > MAX_EFFECTS) return;
      // Mix crystal-clear pale aqua, sunlit seafoam & cyan-tinted droplets (never opaque chalky balls!)
      const palette = [0xe8fcff, 0xbef2ff, 0x7ddbf7, 0xd8f8ff];
      const col = palette[i % palette.length];
      const alpha = 0.58 + (i % 3) * 0.09;
      const mat = ownedWaterMaterial(col, alpha);
      const drop = new THREE.Mesh(SHARED_GEOS.waterDrop, mat);
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
      const rad = spreadR * (0.35 + Math.random() * 0.85);
      const spd = minSpeed + Math.random() * (maxSpeed - minSpeed);
      const vy = minVy + Math.random() * (maxVy - minVy);
      const velocity = new THREE.Vector3(Math.cos(ang) * spd, vy, Math.sin(ang) * spd);

      drop.position.set(
        origin.x + Math.cos(ang) * rad,
        waterY + 0.06 + Math.random() * 0.06,
        origin.z + Math.sin(ang) * rad
      );
      // Varied natural droplet distribution: plump visible glossy teardrops + fine trailing droplets
      const sizeMix = Math.pow(Math.random(), 1.15);
      const baseR = minSize + sizeMix * (maxSize - minSize);
      drop.scale.set(baseR, baseR * 1.4, baseR);
      _dirTmp.copy(velocity).normalize();
      drop.quaternion.setFromUnitVectors(_up, _dirTmp);
      drop.renderOrder = 6;
      effectsGroup.add(drop);

      effects.push({
        mesh: drop,
        velocity,
        baseR,
        baseOpacity: alpha,
        waterY,
        elapsed: 0,
        duration: duration * (0.78 + Math.random() * 0.42),
        kind: "waterDrop"
      });
    }
  }

  function spawnLiquidJets(origin, waterY, count, scale = 1.0) {
    for (let i = 0; i < count; i++) {
      if (effects.length > MAX_EFFECTS) return;
      const col = i % 2 === 0 ? 0xe0faff : 0x8be2fa;
      const alpha = 0.54 + (i % 2) * 0.1;
      const mat = ownedWaterMaterial(col, alpha, { side: THREE.DoubleSide });
      const jet = new THREE.Mesh(SHARED_GEOS.waterJet, mat);
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const tilt = 0.34 + Math.random() * 0.42; // Fan outward diagonally from splash base
      const dirX = Math.cos(ang) * Math.sin(tilt);
      const dirY = Math.cos(tilt);
      const dirZ = Math.sin(ang) * Math.sin(tilt);
      _dirTmp.set(dirX, dirY, dirZ).normalize();

      jet.position.set(
        origin.x + Math.cos(ang) * 0.16 * scale,
        waterY + 0.02,
        origin.z + Math.sin(ang) * 0.16 * scale
      );
      jet.quaternion.setFromUnitVectors(_up, _dirTmp);
      const targetLen = (0.72 + Math.random() * 0.62) * scale;
      const baseWidth = (0.45 + Math.random() * 0.35) * scale;
      jet.scale.set(baseWidth, 0.12, baseWidth);
      jet.renderOrder = 5;
      effectsGroup.add(jet);

      effects.push({
        mesh: jet,
        velocity: _dirTmp.clone().multiplyScalar((1.6 + Math.random() * 1.1) * Math.sqrt(scale)),
        baseWidth,
        targetLen,
        baseOpacity: alpha,
        elapsed: 0,
        duration: 0.28 + Math.random() * 0.12,
        kind: "waterJet"
      });
    }
  }

  function spawnWaterMist(origin, waterY, count, scale = 1.0, tint = "aqua") {
    const tex = getWaterMistTexture(tint);
    for (let i = 0; i < count; i++) {
      if (effects.length > MAX_EFFECTS) return;
      const baseOpacity = tint === "aqua" ? 0.46 : 0.68;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false
      });
      mat.userData.combatOwnedMaterial = true;
      const sprite = new THREE.Sprite(mat);
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.8;
      const rad = (0.14 + Math.random() * 0.42) * scale;
      sprite.position.set(
        origin.x + Math.cos(ang) * rad,
        waterY + (0.2 + Math.random() * 0.28) * scale,
        origin.z + Math.sin(ang) * rad
      );
      const startSize = (0.42 + Math.random() * 0.34) * scale;
      sprite.scale.set(startSize, startSize, 1);
      sprite.renderOrder = 7;
      effectsGroup.add(sprite);

      const isSteam = tint !== "aqua";
      effects.push({
        mesh: sprite,
        velocity: new THREE.Vector3(
          Math.cos(ang) * (isSteam ? 0.45 : 1.05) * scale,
          (isSteam ? 2.1 + Math.random() * 1.7 : 1.35 + Math.random() * 1.45) * Math.sqrt(scale),
          Math.sin(ang) * (isSteam ? 0.45 : 1.05) * scale
        ),
        startSize,
        endSize: startSize * (isSteam ? 2.5 : 1.9),
        baseOpacity,
        gravity: isSteam ? 0 : 2.6,
        elapsed: 0,
        duration: isSteam ? 0.95 + Math.random() * 0.42 : 0.42 + Math.random() * 0.18,
        kind: "waterMist"
      });
    }
  }

  function waterRippleVfx(x, z, waterY = WATER_LEVEL, radius = 1.25) {
    if (effects.length > MAX_EFFECTS) return;
    for (let i = 0; i < 2; i++) {
      const mat = ownedMaterial(i === 0 ? 0xf0fcff : 0x7dd3fc, 0.78 - i * 0.16, false, {
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(SHARED_GEOS.thinRing, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, waterY + 0.02 + i * 0.004, z);
      ring.scale.setScalar(0.18 + i * 0.12);
      ring.renderOrder = 4;
      effectsGroup.add(ring);
      effects.push({
        mesh: ring,
        elapsed: 0,
        duration: 0.52 + i * 0.18,
        radius: radius * (1 + i * 0.32),
        kind: "ring"
      });
    }
  }

  // Light crisp liquid wading splash (plump stretched teardrops + soft arcing sheets + subtle mist)
  function waterSplashVfx(point, waterY = WATER_LEVEL, count = 7) {
    if (effects.length > MAX_EFFECTS) return;
    const dropCount = Math.max(6, Math.min(13, count + 2));
    spawnLiquidDrops(point, waterY, dropCount, {
      minSpeed: 1.2,
      maxSpeed: 2.8,
      minVy: 2.4,
      maxVy: 4.4,
      spreadR: 0.24,
      minSize: 0.04,
      maxSize: 0.078,
      duration: 0.5
    });
    spawnLiquidJets(point, waterY, Math.min(3, Math.max(2, Math.floor(count / 3))), 0.65);
    spawnWaterMist(point, waterY, 2, 0.6, "aqua");
  }

  // V-shaped foaming wake trail fanning behind a wading insect
  function waterWakeVfx(x, z, dirX, dirZ, waterY = WATER_LEVEL, radius = 0.7) {
    if (effects.length > MAX_EFFECTS) return;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : 0;
    const nz = len > 1e-4 ? dirZ / len : 1;
    const moveYaw = Math.atan2(nx, nz);

    for (const side of [-1, 1]) {
      const mat = ownedMaterial(0xe6fbff, 0.58, false, {
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const blade = new THREE.Mesh(SHARED_GEOS.wakeBlade, mat);
      blade.rotation.order = "YXZ";
      blade.rotation.x = -Math.PI / 2;
      blade.rotation.y = moveYaw + side * 0.46;
      const backDist = radius * 0.55;
      const sideOff = radius * 0.34 * side;
      const px = x - nx * backDist - nz * sideOff;
      const pz = z - nz * backDist + nx * sideOff;
      blade.position.set(px, waterY + 0.022, pz);
      const baseScale = Math.max(0.55, radius * 0.92);
      blade.scale.set(baseScale * 0.52, baseScale * 0.75, 1);
      blade.renderOrder = 4;
      effectsGroup.add(blade);
      const driftAngle = moveYaw + Math.PI + side * 0.75;
      effects.push({
        mesh: blade,
        velocity: new THREE.Vector3(Math.sin(driftAngle) * 0.65, 0, Math.cos(driftAngle) * 0.65),
        baseScale,
        baseOpacity: 0.58,
        elapsed: 0,
        duration: 0.54,
        kind: "waterWake"
      });
    }
  }

  // Glistening translucent teardrop droplets dripping from a wet insect onto dry grass
  function waterDripVfx(point, radius = 0.6) {
    if (effects.length > MAX_EFFECTS) return;
    const count = radius > 0.85 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const mat = ownedWaterMaterial(i === 0 ? 0xe6fbff : 0x9be8fc, 0.76);
      const drop = new THREE.Mesh(SHARED_GEOS.waterDrop, mat);
      const ang = Math.random() * Math.PI * 2;
      const off = Math.random() * radius * 0.58;
      const px = point.x + Math.cos(ang) * off;
      const pz = point.z + Math.sin(ang) * off;
      const gy = getTerrainHeight(px, pz);
      drop.position.set(px, Math.max(gy + 0.24, point.y + 0.28 + Math.random() * 0.22), pz);
      // Point nose downward toward grass as droplet falls!
      drop.rotation.x = Math.PI;
      const r = 0.036 + Math.random() * 0.02;
      drop.scale.set(r, r * 1.65, r);
      drop.renderOrder = 6;
      effectsGroup.add(drop);
      effects.push({
        mesh: drop,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.25, -0.5, (Math.random() - 0.5) * 0.25),
        floorY: gy + 0.025,
        baseOpacity: 0.76,
        elapsed: 0,
        duration: 0.34,
        kind: "waterDrip"
      });
    }
  }

  // Dramatic liquid splash crown + Worthington central jet + fanned liquid sheets + stretched spray droplets + mist!
  function bigWaterSplashVfx(point, waterY = WATER_LEVEL, scale = 1.0) {
    if (effects.length > MAX_EFFECTS) return;
    const s = Math.max(0.75, Math.min(2.1, scale));

    // 1) Outer jagged translucent splash crown + inner tall Worthington rebound plume!
    for (let c = 0; c < 2; c++) {
      const isCore = c === 1;
      const alpha = isCore ? 0.58 : 0.68;
      const crownMat = ownedWaterMaterial(isCore ? 0xeefcff : 0x9ce9fc, alpha, {
        side: THREE.DoubleSide
      });
      const crown = new THREE.Mesh(SHARED_GEOS.splashCrown, crownMat);
      crown.position.set(point.x, waterY + 0.02, point.z);
      crown.rotation.y = c * 0.9 + Math.random() * 0.6;
      crown.scale.set(0.32 * s, 0.2 * s, 0.32 * s);
      crown.renderOrder = 5;
      effectsGroup.add(crown);
      effects.push({
        mesh: crown,
        waterY,
        targetScale: s * (isCore ? 0.62 : 1.18),
        targetHeight: s * (isCore ? 2.15 : 1.38),
        baseOpacity: alpha,
        isCore,
        elapsed: 0,
        duration: isCore ? 0.54 : 0.44,
        kind: "splashCrown"
      });
    }

    // 2) Fanned diagonal translucent liquid splash sheets bursting outward!
    spawnLiquidJets(point, waterY, Math.round(5 + s * 2), s * 1.15);

    // 3) 3 crisp concentric shock-ripples
    for (let i = 0; i < 3; i++) {
      const mat = ownedMaterial(i === 0 ? 0xf2fdff : 0x7dd3fc, 0.84 - i * 0.16, false, {
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const ring = new THREE.Mesh(SHARED_GEOS.thinRing, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(point.x, waterY + 0.024 + i * 0.005, point.z);
      ring.scale.setScalar(0.24 * s);
      ring.renderOrder = 4;
      effectsGroup.add(ring);
      effects.push({
        mesh: ring,
        elapsed: 0,
        duration: 0.62 + i * 0.18,
        radius: (1.45 + i * 0.55) * s,
        kind: "ring"
      });
    }

    // 4) Plump-to-fine velocity-stretched translucent droplets arcing high & vanishing into pond!
    spawnLiquidDrops(point, waterY, Math.round(18 + s * 6), {
      minSpeed: 1.8 * Math.sqrt(s),
      maxSpeed: 4.3 * Math.sqrt(s),
      minVy: 4.5 * Math.sqrt(s),
      maxVy: 7.8 * Math.sqrt(s),
      spreadR: 0.28 * s,
      minSize: 0.042,
      maxSize: 0.092 * Math.min(1.2, s),
      duration: 0.74
    });

    // 5) Soft airy water-spray mist hugging the splash collar!
    spawnWaterMist(point, waterY, 5, s * 0.92, "aqua");
  }

  // Elemental reaction: airy billowing white steam sprites + glossy boiling bubbles when acid/bombardier hits water!
  function waterSteamSizzleVfx(point, waterY = WATER_LEVEL, scale = 1.0, tintHex = 0xf8fafc) {
    if (effects.length > MAX_EFFECTS) return;
    const s = Math.max(0.75, Math.min(2.0, scale));
    waterRippleVfx(point.x, point.z, waterY, 1.85 * s);

    // Soft airy rising steam clouds (no blocky clay blobs!)
    const tint = tintHex === 0xdcfce7 ? "acid" : "steam";
    spawnWaterMist(point, waterY, Math.round(8 + s * 4), s * 1.15, tint);

    // Glossy translucent boiling surface bubbles popping upward
    const bubbleCount = Math.round(6 + s * 3);
    for (let b = 0; b < bubbleCount; b++) {
      const mat = ownedWaterMaterial(b % 2 === 0 ? 0xf5feff : 0xbef2ff, 0.62);
      const bub = new THREE.Mesh(SHARED_GEOS.smoothSphere, mat);
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * 0.8 * s;
      bub.position.set(point.x + Math.cos(ang) * rad, waterY + 0.03, point.z + Math.sin(ang) * rad);
      const br = 0.045 + Math.random() * 0.042;
      bub.scale.setScalar(br);
      bub.renderOrder = 6;
      effectsGroup.add(bub);
      effects.push({
        mesh: bub,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.75 + Math.random() * 0.8, (Math.random() - 0.5) * 0.35),
        baseScale: br,
        baseOpacity: 0.62,
        elapsed: 0,
        duration: 0.4 + Math.random() * 0.24,
        kind: "steamPlume"
      });
    }
  }

  // Frantic thrashing liquid spray droplets, glossy air bubbles & fine mist around a drowning small insect!
  function drowningBubblesVfx(point, waterY = WATER_LEVEL, radius = 0.5) {
    if (effects.length > MAX_EFFECTS) return;
    waterRippleVfx(point.x, point.z, waterY, Math.max(0.85, radius * 1.85));
    spawnLiquidDrops(point, waterY, 7, {
      minSpeed: 0.9,
      maxSpeed: 2.2,
      minVy: 1.9,
      maxVy: 3.4,
      spreadR: radius * 0.75,
      minSize: 0.038,
      maxSize: 0.068,
      duration: 0.44
    });
    spawnWaterMist(point, waterY, 2, Math.max(0.55, radius * 0.9), "aqua");
  }

  // Final burst of glossy translucent air bubbles rising as a drowned insect sinks to the pond bed
  function drowningSinkVfx(point, waterY = WATER_LEVEL, radius = 0.5) {
    if (effects.length > MAX_EFFECTS) return;
    waterRippleVfx(point.x, point.z, waterY, Math.max(1.2, radius * 2.3));
    spawnWaterMist(point, waterY, 3, Math.max(0.65, radius * 1.1), "aqua");
    for (let i = 0; i < 8; i++) {
      const mat = ownedWaterMaterial(i % 2 === 0 ? 0xeefcff : 0x9be8fc, 0.58);
      const bub = new THREE.Mesh(SHARED_GEOS.smoothSphere, mat);
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const dist = Math.random() * radius * 0.65;
      bub.position.set(point.x + Math.cos(ang) * dist, waterY - 0.14 + Math.random() * 0.18, point.z + Math.sin(ang) * dist);
      const br = 0.042 + Math.random() * 0.048;
      bub.scale.setScalar(br);
      bub.renderOrder = 6;
      effectsGroup.add(bub);
      effects.push({
        mesh: bub,
        velocity: new THREE.Vector3(Math.cos(ang) * 0.3, 0.95 + Math.random() * 0.95, Math.sin(ang) * 0.3),
        baseScale: br,
        baseOpacity: 0.58,
        elapsed: 0,
        duration: 0.58 + Math.random() * 0.3,
        kind: "steamPlume"
      });
    }
  }

  // Sinuous S-shaped wake ribbons trailing behind a swimming water-snake Centipede!
  function snakeSwimWakeVfx(point, dirX, dirZ, swayPhase, waterY = WATER_LEVEL) {
    if (effects.length > MAX_EFFECTS) return;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : 0;
    const nz = len > 1e-4 ? dirZ / len : 1;
    const sideX = -nz;
    const sideZ = nx;
    const sway = Math.sin(swayPhase) * 0.38;
    const px = point.x - nx * 0.55 + sideX * sway;
    const pz = point.z - nz * 0.55 + sideZ * sway;

    const mat = ownedMaterial(0xe6fbff, 0.72, false, { side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(SHARED_GEOS.thinRing, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(px, waterY + 0.022, pz);
    ring.scale.setScalar(0.18);
    ring.renderOrder = 4;
    effectsGroup.add(ring);
    effects.push({
      mesh: ring,
      elapsed: 0,
      duration: 0.56,
      radius: 0.9,
      kind: "ring"
    });
  }

  // Natural clustered wet-grass droplets & damp pawprints left ashore after climbing out of a pond!
  function wetFootprintVfx(point, yaw = 0, radius = 0.8) {
    if (effects.length > MAX_EFFECTS) return;
    if (getWaterInfo(point.x, point.z).inWater) return;
    const spots = radius > 0.9 ? 3 : 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (let i = 0; i < spots; i++) {
      const side = (i % 2 === 0 ? -1 : 1) * (0.28 + Math.random() * 0.25) * radius;
      const along = (Math.random() - 0.5) * 0.45 * radius;
      const px = point.x + cosY * side + sinY * along;
      const pz = point.z - sinY * side + cosY * along;
      if (getWaterInfo(px, pz).inWater) continue;
      const gy = getTerrainHeight(px, pz);
      const mat = ownedMaterial(0x2a4f26, 0.28, false, {
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3
      });
      const mesh = new THREE.Mesh(SHARED_GEOS.decal, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.random() * Math.PI * 2;
      mesh.position.set(px, gy + 0.025, pz);
      const s = Math.min(0.42, (0.18 + Math.random() * 0.14) * radius);
      mesh.scale.set(s * 1.15, s * 0.82, 1);
      mesh.renderOrder = 2;
      effectsGroup.add(mesh);
      effects.push({
        mesh,
        elapsed: 0,
        duration: 2.8 + Math.random() * 0.6,
        baseOpacity: 0.28,
        kind: "decal"
      });
    }
  }

  // Directional sideways splash spray kicked up by moving legs wading/paddling through water!
  function strideSplashVfx(point, dirX, dirZ, waterY = WATER_LEVEL, radius = 0.7, heavy = false) {
    if (effects.length > MAX_EFFECTS) return;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : 0;
    const nz = len > 1e-4 ? dirZ / len : 1;
    const sideX = -nz;
    const sideZ = nx;
    const dropsPerSide = heavy ? 4 : 2;
    const palette = [0xe8fcff, 0xbef2ff, 0x7ddbf7];

    for (const side of [-1, 1]) {
      for (let i = 0; i < dropsPerSide; i++) {
        if (effects.length > MAX_EFFECTS) return;
        const mat = ownedWaterMaterial(palette[(i + (side > 0 ? 1 : 0)) % palette.length], 0.64);
        const drop = new THREE.Mesh(SHARED_GEOS.waterDrop, mat);
        const lateral = (1.1 + Math.random() * (heavy ? 2.2 : 1.4)) * side;
        const back = -(0.4 + Math.random() * 1.1);
        const velocity = new THREE.Vector3(
          sideX * lateral + nx * back,
          (heavy ? 2.8 : 2.0) + Math.random() * (heavy ? 2.1 : 1.4),
          sideZ * lateral + nz * back
        );
        drop.position.set(
          point.x + sideX * side * radius * 0.65 + (Math.random() - 0.5) * 0.16,
          waterY + 0.05,
          point.z + sideZ * side * radius * 0.65 + (Math.random() - 0.5) * 0.16
        );
        const baseR = (heavy ? 0.044 : 0.032) + Math.random() * (heavy ? 0.036 : 0.024);
        drop.scale.set(baseR, baseR * 1.4, baseR);
        _dirTmp.copy(velocity).normalize();
        drop.quaternion.setFromUnitVectors(_up, _dirTmp);
        drop.renderOrder = 6;
        effectsGroup.add(drop);
        effects.push({
          mesh: drop,
          velocity,
          baseR,
          baseOpacity: 0.64,
          waterY,
          elapsed: 0,
          duration: 0.44 + Math.random() * 0.18,
          kind: "waterDrop"
        });
      }
    }
    if (heavy) spawnWaterMist(point, waterY, 2, Math.max(0.65, radius * 0.72), "aqua");
  }

  // Rising trail of glossy air bubbles released from submerged legs/thorax in deep lake water!
  function underwaterBubbleTrailVfx(point, waterY = WATER_LEVEL, radius = 0.8, count = 4) {
    if (effects.length > MAX_EFFECTS) return;
    for (let i = 0; i < count; i++) {
      if (effects.length > MAX_EFFECTS) return;
      const mat = ownedWaterMaterial(i % 2 === 0 ? 0xf2feff : 0x9be8fc, 0.56);
      const bub = new THREE.Mesh(SHARED_GEOS.smoothSphere, mat);
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.85;
      bub.position.set(
        point.x + Math.cos(ang) * r,
        waterY - 0.25 - Math.random() * 0.3,
        point.z + Math.sin(ang) * r
      );
      const br = 0.034 + Math.random() * 0.038;
      bub.scale.setScalar(br);
      bub.renderOrder = 6;
      effectsGroup.add(bub);
      effects.push({
        mesh: bub,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.9 + Math.random() * 0.75, (Math.random() - 0.5) * 0.35),
        baseScale: br,
        baseOpacity: 0.56,
        elapsed: 0,
        duration: 0.5 + Math.random() * 0.28,
        kind: "steamPlume"
      });
    }
  }

  // Subtle translucent golden-sand silt cloud stirred from shallow lakebed under heavy footsteps
  function underwaterSiltVfx(point, waterY = WATER_LEVEL, radius = 0.7) {
    if (effects.length > MAX_EFFECTS) return;
    const mat = ownedMaterial(0xb39f74, 0.24, false, { depthWrite: false });
    const disc = new THREE.Mesh(SHARED_GEOS.decal, mat);
    disc.rotation.x = -Math.PI / 2;
    const bedY = getTerrainHeight(point.x, point.z);
    disc.position.set(
      point.x + (Math.random() - 0.5) * 0.3,
      Math.min(waterY - 0.02, bedY + 0.04),
      point.z + (Math.random() - 0.5) * 0.3
    );
    disc.scale.setScalar(Math.max(0.35, radius * 0.8));
    disc.renderOrder = 1;
    effectsGroup.add(disc);
    effects.push({
      mesh: disc,
      elapsed: 0,
      duration: 1.45,
      baseOpacity: 0.24,
      kind: "decal"
    });
  }

  // Icebreaker-style twin bow water spray sheets for charging Rhino or water-kicking Grasshopper!
  function waterBowSprayVfx(point, dirX, dirZ, waterY = WATER_LEVEL, scale = 1.0) {
    if (effects.length > MAX_EFFECTS) return;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : 0;
    const nz = len > 1e-4 ? dirZ / len : 1;
    const sideX = -nz;
    const sideZ = nx;
    for (const side of [-1, 1]) {
      const mat = ownedWaterMaterial(0xdcfaff, 0.62, { side: THREE.DoubleSide });
      const sheet = new THREE.Mesh(SHARED_GEOS.waterJet, mat);
      _dirTmp.set(sideX * side * 0.78 + nx * 0.25, 0.72, sideZ * side * 0.78 + nz * 0.25).normalize();
      sheet.position.set(
        point.x + nx * 0.55 * scale + sideX * side * 0.38 * scale,
        waterY + 0.03,
        point.z + nz * 0.55 * scale + sideZ * side * 0.38 * scale
      );
      sheet.quaternion.setFromUnitVectors(_up, _dirTmp);
      const baseWidth = 0.62 * scale;
      sheet.scale.set(baseWidth, 0.14, baseWidth);
      sheet.renderOrder = 5;
      effectsGroup.add(sheet);
      effects.push({
        mesh: sheet,
        velocity: _dirTmp.clone().multiplyScalar(2.6 * Math.sqrt(scale)),
        baseWidth,
        targetLen: 1.25 * scale,
        baseOpacity: 0.62,
        elapsed: 0,
        duration: 0.32,
        kind: "waterJet"
      });
    }
    strideSplashVfx(point, nx, nz, waterY, 0.9 * scale, true);
    waterRippleVfx(point.x + nx * 0.45, point.z + nz * 0.45, waterY, 1.55 * scale);
  }

  // Praying Mantis slashing through lake water: curved water-slice fan + high arc of flying teardrops!
  function mantisWaterSlashVfx(point, yawAngle, waterY = WATER_LEVEL) {
    if (effects.length > MAX_EFFECTS) return;
    const fwdX = Math.sin(yawAngle);
    const fwdZ = Math.cos(yawAngle);
    const sideX = Math.cos(yawAngle);
    const sideZ = -Math.sin(yawAngle);
    for (let i = -2; i <= 2; i++) {
      if (effects.length > MAX_EFFECTS) return;
      const spread = i * 0.36;
      const dx = fwdX + sideX * spread;
      const dz = fwdZ + sideZ * spread;
      const mat = ownedWaterMaterial(i % 2 === 0 ? 0xe8fcff : 0x8be2fa, 0.68, { side: THREE.DoubleSide });
      const slice = new THREE.Mesh(SHARED_GEOS.waterJet, mat);
      _dirTmp.set(dx * 0.55, 0.86, dz * 0.55).normalize();
      slice.position.set(point.x + sideX * i * 0.22, waterY + 0.04, point.z + sideZ * i * 0.22);
      slice.quaternion.setFromUnitVectors(_up, _dirTmp);
      slice.scale.set(0.45, 0.14, 0.45);
      slice.renderOrder = 6;
      effectsGroup.add(slice);
      effects.push({
        mesh: slice,
        velocity: _dirTmp.clone().multiplyScalar(2.4 + Math.abs(i) * 0.3),
        baseWidth: 0.48,
        targetLen: 1.15 - Math.abs(i) * 0.1,
        baseOpacity: 0.68,
        elapsed: 0,
        duration: 0.3,
        kind: "waterJet"
      });
    }
    spawnLiquidDrops(point, waterY, 10, {
      minSpeed: 1.8,
      maxSpeed: 3.9,
      minVy: 3.8,
      maxVy: 6.4,
      spreadR: 0.35,
      minSize: 0.038,
      maxSize: 0.078,
      duration: 0.62
    });
    spawnWaterMist(point, waterY, 3, 0.85, "aqua");
    waterRippleVfx(point.x, point.z, waterY, 1.85);
  }

  // Directional liquid burst when melee hits land on an enemy wading/fighting in the lake!
  function underwaterMeleeImpactVfx(point, dirX, dirZ, waterY = WATER_LEVEL, heavy = false) {
    if (effects.length > MAX_EFFECTS) return;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : 0;
    const nz = len > 1e-4 ? dirZ / len : 1;
    const count = heavy ? 11 : 6;
    const palette = [0xeafcff, 0xbef2ff, 0x72d8f8];
    for (let i = 0; i < count; i++) {
      if (effects.length > MAX_EFFECTS) return;
      const mat = ownedWaterMaterial(palette[i % palette.length], 0.68);
      const drop = new THREE.Mesh(SHARED_GEOS.waterDrop, mat);
      const cone = (Math.random() - 0.5) * 1.4;
      const cosC = Math.cos(cone);
      const sinC = Math.sin(cone);
      const vxDir = nx * cosC - nz * sinC;
      const vzDir = nx * sinC + nz * cosC;
      const spd = (heavy ? 2.6 : 1.7) + Math.random() * (heavy ? 2.8 : 1.8);
      const velocity = new THREE.Vector3(vxDir * spd, (heavy ? 3.8 : 2.6) + Math.random() * (heavy ? 2.8 : 1.8), vzDir * spd);
      drop.position.set(point.x + (Math.random() - 0.5) * 0.22, waterY + 0.08, point.z + (Math.random() - 0.5) * 0.22);
      const baseR = (heavy ? 0.044 : 0.032) + Math.random() * (heavy ? 0.038 : 0.025);
      drop.scale.set(baseR, baseR * 1.4, baseR);
      _dirTmp.copy(velocity).normalize();
      drop.quaternion.setFromUnitVectors(_up, _dirTmp);
      drop.renderOrder = 6;
      effectsGroup.add(drop);
      effects.push({
        mesh: drop,
        velocity,
        baseR,
        baseOpacity: 0.68,
        waterY,
        elapsed: 0,
        duration: 0.52 + Math.random() * 0.2,
        kind: "waterDrop"
      });
    }
    spawnWaterMist(point, waterY, heavy ? 3 : 2, heavy ? 0.9 : 0.6, "aqua");
    waterRippleVfx(point.x, point.z, waterY, heavy ? 1.85 : 1.25);
  }

  // Butterfly wing-gust skimming across a lake whips up trailing ripples & windblown water spray!
  function windWaterSprayVfx(origin, dirX, dirZ, waterY = WATER_LEVEL) {
    if (effects.length > MAX_EFFECTS) return;
    const len = Math.hypot(dirX, dirZ);
    const nx = len > 1e-4 ? dirX / len : 0;
    const nz = len > 1e-4 ? dirZ / len : 1;
    for (let step = 1; step <= 4; step++) {
      const px = origin.x + nx * (step * 1.45);
      const pz = origin.z + nz * (step * 1.45);
      const w = getWaterInfo(px, pz);
      if (!w.inWater) continue;
      const pt = { x: px, y: w.waterY, z: pz };
      waterRippleVfx(px, pz, w.waterY, 1.35 + step * 0.22);
      spawnWaterMist(pt, w.waterY, 2, 0.72 + step * 0.1, "aqua");
      for (let d = 0; d < 3; d++) {
        if (effects.length > MAX_EFFECTS) return;
        const mat = ownedWaterMaterial(0xeafcff, 0.62);
        const drop = new THREE.Mesh(SHARED_GEOS.waterDrop, mat);
        const velocity = new THREE.Vector3(
          nx * (3.2 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.4,
          1.4 + Math.random() * 1.5,
          nz * (3.2 + Math.random() * 2.2) + (Math.random() - 0.5) * 1.4
        );
        drop.position.set(px + (Math.random() - 0.5) * 0.8, w.waterY + 0.06, pz + (Math.random() - 0.5) * 0.8);
        const baseR = 0.032 + Math.random() * 0.025;
        drop.scale.set(baseR, baseR * 1.4, baseR);
        _dirTmp.copy(velocity).normalize();
        drop.quaternion.setFromUnitVectors(_up, _dirTmp);
        drop.renderOrder = 6;
        effectsGroup.add(drop);
        effects.push({
          mesh: drop,
          velocity,
          baseR,
          baseOpacity: 0.62,
          waterY: w.waterY,
          elapsed: 0,
          duration: 0.42 + Math.random() * 0.15,
          kind: "waterDrop"
        });
      }
    }
  }

  return {
    waterRippleVfx,
    waterSplashVfx,
    waterWakeVfx,
    waterDripVfx,
    bigWaterSplashVfx,
    waterSteamSizzleVfx,
    drowningBubblesVfx,
    drowningSinkVfx,
    snakeSwimWakeVfx,
    wetFootprintVfx,
    strideSplashVfx,
    underwaterBubbleTrailVfx,
    underwaterSiltVfx,
    waterBowSprayVfx,
    mantisWaterSlashVfx,
    underwaterMeleeImpactVfx,
    windWaterSprayVfx
  };
}
