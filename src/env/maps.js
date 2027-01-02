import * as THREE from "three";
import {
  HIGH_GROUND_ZONES,
  TALL_GRASS_ZONES,
  getTerrainHeight
} from "../terrain.js";

// Themed low-poly props & visual landmarks for the 3 playable natural arenas:
// - Rain Garden: tall-grass & giant-leaf concealment hideout patches around deep lakes
// - Rotten Log: giant stumps, glowing toadstool clusters & high-ground log-ridge bark ribs
// - Rocky Outcrop: stacked desert/canyon slate pillars & dry concealment grass tufts

export function buildThemedObstacle(obs, idx, helpers) {
  const { trackGeo, trackMat, makeToadstool } = helpers;
  const gy = getTerrainHeight(obs.x, obs.z);

  if (obs.kind === "stump") {
    const g = new THREE.Group();
    g.position.set(obs.x, gy, obs.z);
    const barkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3d28, flatShading: true, roughness: 0.92 }));
    const topMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc9a374, flatShading: true, roughness: 0.86 }));
    const ringMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f6642, flatShading: true, roughness: 0.88 }));
    const mossMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5ca33d, flatShading: true, roughness: 0.86 }));

    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(obs.radius * 0.82, obs.radius * 1.05, obs.height, 9)), barkMat);
    trunk.position.y = obs.height * 0.5;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const topCap = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(obs.radius * 0.8, 9)), topMat);
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = obs.height + 0.01;
    g.add(topCap);

    const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(obs.radius * 0.35, obs.radius * 0.48, 9)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = obs.height + 0.015;
    g.add(ring);

    for (let r = 0; r < 4; r++) {
      const a = r * (Math.PI / 2) + idx * 0.4;
      const root = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.32, 1.35, 5)), barkMat);
      root.position.set(Math.cos(a) * obs.radius * 0.92, 0.35, Math.sin(a) * obs.radius * 0.92);
      root.rotation.z = -Math.cos(a) * 0.95;
      root.rotation.x = Math.sin(a) * 0.95;
      root.castShadow = true;
      g.add(root);
    }
    const moss = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(obs.radius * 0.46, 1)), mossMat);
    moss.scale.set(1.1, 0.25, 0.9);
    moss.position.set(obs.radius * 0.25, obs.height + 0.05, -obs.radius * 0.15);
    g.add(moss);
    const sh = makeToadstool(1.3);
    sh.position.set(-obs.radius * 0.32, obs.height, obs.radius * 0.2);
    g.add(sh);
    return g;
  }

  if (obs.kind === "mushroom_cluster") {
    const g = new THREE.Group();
    g.position.set(obs.x, gy, obs.z);
    const specs = [
      [0, 0, 0, 3.2],
      [0.72, 0, 0.45, 2.2],
      [-0.65, 0, 0.38, 1.9],
      [0.15, 0, -0.75, 2.0]
    ];
    for (const [x, y, z, sc] of specs) {
      const m = makeToadstool(sc);
      m.position.set(x, y, z);
      g.add(m);
    }
    return g;
  }

  return null;
}

export function buildMapSpecialDecor({ mapId, envGroup, trackGeo, trackMat }) {
  // 1. Rotten Log: tactile bark-ridge accents along the raised central high-ground log bridge!
  if (mapId === "rotten_log" && HIGH_GROUND_ZONES.length > 0) {
    const hg = HIGH_GROUND_ZONES[0];
    const barkRibMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x624029, flatShading: true, roughness: 0.92 }));
    const mossAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7bc248, flatShading: true, roughness: 0.84 }));
    for (const side of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        const bx = i * 6.2;
        const bz = side * (hg.halfWidth - 0.35);
        const by = getTerrainHeight(bx, bz);
        const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.22, 0.55)), barkRibMat);
        rib.position.set(bx, by + 0.04, bz);
        rib.castShadow = true;
        rib.receiveShadow = true;
        envGroup.add(rib);
        if (i % 2 === 0) {
          const moss = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.62, 0)), mossAccentMat);
          moss.scale.set(1.3, 0.24, 0.8);
          moss.position.set(bx + 1.2, by + 0.14, bz - side * 0.3);
          envGroup.add(moss);
        }
      }
    }
  }

  // 2. Towering 2.2m - 2.8m Interactive Elephant Grass Thickets (Cỏ Voi cao hơn đầu lính!)
  //    Stalks sway gently in the breeze AND dynamically part/rustle outward whenever any soldier
  //    or predatory insect stalks inside!
  const interactiveClumps = [];
  if (TALL_GRASS_ZONES.length > 0) {
    const isDry = mapId === "rocky_outcrop";
    const caneMat = trackMat(new THREE.MeshStandardMaterial({ color: isDry ? 0x7e8a43 : 0x3b7c2f, flatShading: true, roughness: 0.84 }));
    const leafMatA = trackMat(new THREE.MeshStandardMaterial({ color: isDry ? 0x9ca64d : 0x3d8f34, flatShading: true, roughness: 0.8, side: THREE.DoubleSide }));
    const leafMatB = trackMat(new THREE.MeshStandardMaterial({ color: isDry ? 0xb4b85e : 0x56ab42, flatShading: true, roughness: 0.82, side: THREE.DoubleSide }));
    const plumeMat = trackMat(new THREE.MeshStandardMaterial({ color: isDry ? 0xe7d6a0 : 0xd8e09e, flatShading: true, roughness: 0.88 }));
    const soilPadMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: isDry ? 0x8f8254 : 0x2f5a28,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    );
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: isDry ? 0xd9f99d : 0x86efac,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3
      })
    );

    // Tall elephant grass cane (pivot anchored at base y=0 so tilting parts smoothly!)
    const caneGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.062, 1.0, 5));
    caneGeo.translate(0, 0.5, 0);
    // Broad drooping sword-like elephant-grass blade (lush jungle-savanna canopy density!)
    const longBladeGeo = trackGeo(new THREE.ConeGeometry(0.32, 1.32, 3));
    longBladeGeo.scale(1.0, 1.0, 0.2);
    longBladeGeo.translate(0, 0.64, 0);
    // Soft feathery elephant-grass flower plume crowning the tallest stalks
    const plumeGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.46, 5));
    plumeGeo.translate(0, 0.22, 0);
    const padGeo = trackGeo(new THREE.CircleGeometry(1, 20));
    const ringGeo = trackGeo(new THREE.RingGeometry(0.95, 1.0, 24));

    TALL_GRASS_ZONES.forEach((gz, gIdx) => {
      const patch = new THREE.Group();
      patch.name = "elephant-grass-" + gz.id;
      const baseGy = getTerrainHeight(gz.x, gz.z);
      patch.position.set(gz.x, baseGy, gz.z);

      const pad = new THREE.Mesh(padGeo, soilPadMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.025;
      pad.scale.setScalar(gz.r * 0.96);
      patch.add(pad);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.034;
      ring.scale.setScalar(gz.r * 0.96);
      patch.add(ring);

      const targetH = (gz.height || 2.55) * 1.06;
      // 30 lush dense towering clumps arranged in 3 concentric rings (thick concealing thicket!)
      const clumpCount = 30;
      for (let b = 0; b < clumpCount; b++) {
        const ang = (b / clumpCount) * Math.PI * 2 + gIdx * 0.73 + ((b * 13) % 7) * 0.11;
        const ringLayer =
          b < 6 ? 0.16 + (b % 3) * 0.1 :
          b < 16 ? 0.42 + ((b * 17) % 10) * 0.024 :
          0.66 + ((b * 29) % 10) * 0.026;
        const rad = gz.r * ringLayer;
        const lx = Math.cos(ang) * rad;
        const lz = Math.sin(ang) * rad;
        const wx = gz.x + lx;
        const wz = gz.z + lz;
        const localY = getTerrainHeight(wx, wz) - baseGy;

        const clump = new THREE.Group();
        clump.position.set(lx, localY - 0.04, lz);
        const hScale = targetH * (0.86 + ((b * 19 + gIdx * 7) % 7) * 0.044); // 2.3m .. 2.95m!

        // Central woody elephant-grass cane
        const cane = new THREE.Mesh(caneGeo, caneMat);
        cane.scale.set(1.0, hScale * 0.92, 1.0);
        cane.castShadow = b % 2 === 0;
        clump.add(cane);

        // 5 full lush cascading sword-blades per cane creating rich concealing foliage!
        for (let l = 0; l < 5; l++) {
          const la = ang + l * 1.256 + b * 0.35;
          const blade = new THREE.Mesh(longBladeGeo, (b + l) % 2 === 0 ? leafMatA : leafMatB);
          blade.position.y = hScale * (0.08 + l * 0.17);
          blade.rotation.order = "YXZ";
          blade.rotation.y = la;
          blade.rotation.x = 0.34 + (l % 3) * 0.16;
          blade.scale.set(0.92 + (l % 2) * 0.22, hScale * (0.48 + (l % 3) * 0.07), 1.0);
          blade.castShadow = l === 2 && b % 2 === 0;
          clump.add(blade);
        }

        // Crowning golden-cream elephant-grass seed plume on tallest canes
        if (b % 2 === 0) {
          const plume = new THREE.Mesh(plumeGeo, plumeMat);
          plume.position.y = hScale * 0.9;
          plume.rotation.x = 0.22;
          plume.rotation.y = ang;
          clump.add(plume);
        }

        const baseRotX = Math.sin(ang) * 0.07;
        const baseRotZ = -Math.cos(ang) * 0.07;
        clump.rotation.set(baseRotX, 0, baseRotZ);
        patch.add(clump);

        interactiveClumps.push({
          obj: clump,
          wx,
          wz,
          baseRotX,
          baseRotZ,
          curBendX: 0,
          curBendZ: 0,
          phase: gIdx * 1.9 + b * 0.67
        });
      }
      envGroup.add(patch);
    });
  }

  // Smooth interactive elephant-grass parting & rustling whenever soldiers or insects move inside!
  function updateElephantGrass(units = [], timeNow = 0) {
    if (interactiveClumps.length === 0) return;
    for (let i = 0; i < interactiveClumps.length; i++) {
      const c = interactiveClumps[i];
      let pushX = 0;
      let pushZ = 0;
      let rustle = 0;

      for (let uIdx = 0; uIdx < units.length; uIdx++) {
        const u = units[uIdx];
        if (!u || !u.alive) continue;
        const dx = c.wx - u.group.position.x;
        const dz = c.wz - u.group.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > 5.2 || d2 < 1e-5) continue;
        const d = Math.sqrt(d2);
        const strength = (1 - d / 2.28) * 0.68;
        pushX += (dx / d) * strength;
        pushZ += (dz / d) * strength;
        rustle = Math.max(rustle, (1 - d / 2.28) * 0.14);
      }

      // Convert outward world push (pushX, pushZ) into stalk tilt (rotZ bends -X, rotX bends +Z)
      const targetBendX = THREE.MathUtils.clamp(pushZ, -0.78, 0.78);
      const targetBendZ = THREE.MathUtils.clamp(-pushX, -0.78, 0.78);
      c.curBendX += (targetBendX - c.curBendX) * 0.18;
      c.curBendZ += (targetBendZ - c.curBendZ) * 0.18;

      const wind = Math.sin(timeNow * 1.45 + c.phase) * 0.055;
      const shake = rustle > 0.01 ? Math.sin(timeNow * 19.0 + c.phase * 3.1) * rustle : 0;
      c.obj.rotation.x = c.baseRotX + c.curBendX + wind * 0.45 + shake;
      c.obj.rotation.z = c.baseRotZ + c.curBendZ + wind + shake * 0.85;
    }
  }

  return { updateElephantGrass };
}
