import * as THREE from "three";
import {
  TERRAIN_OBSTACLES,
  getActiveMapId,
  getTerrainHeight,
  getWaterInfo,
  isPlacementBlocked
} from "../terrain.js";
import { buildDetailedPuddles } from "./puddles.js";
import { buildThemedObstacle, buildMapSpecialDecor } from "./maps.js";

// Handcrafted low-poly TABS natural features for the 64x38 Meadow & Puddles diorama:
// - Ultra-detailed living rain-puddles (delegated to ./puddles.js)
// - Mossy boulders (tall corridor blockers + jumpable meadow rocks)
// - Gnarled fallen logs with roots, moss carpets & giant spotted toadstools
// - Dandelions, wildflowers, ferns & fallen autumn leaves

export function populateArenaFeatures({
  envGroup,
  arena,
  trackGeo,
  trackMat,
  trackTex,
  swayProps,
  waterAnimators,
  hash2,
  sunDirection
}) {
  const barkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f4b33, flatShading: true, roughness: 0.92 }));
  const barkInnerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc29b6f, flatShading: true, roughness: 0.88 }));
  const mossLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6cae45, flatShading: true, roughness: 0.88 }));
  const mossDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4f8a36, flatShading: true, roughness: 0.9 }));
  const rockLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa69f93, flatShading: true, roughness: 0.91 }));
  const rockMidMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8e877c, flatShading: true, roughness: 0.92 }));
  const capRedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd94844, flatShading: true, roughness: 0.72 }));
  const capCreamMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7efe0, flatShading: true, roughness: 0.84 }));
  const dandelionHeadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfffdf5, flatShading: true, roughness: 0.9 }));
  const leafAutumnMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, flatShading: true, roughness: 0.85 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xea580c, flatShading: true, roughness: 0.85 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xca8a04, flatShading: true, roughness: 0.85 }))
  ];
  const flowerMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.72 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xfde047, flatShading: true, roughness: 0.7 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, flatShading: true, roughness: 0.72 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x93c5fd, flatShading: true, roughness: 0.72 }))
  ];
  const flowerCenterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, flatShading: true, roughness: 0.68 }));

  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
  const pebbleGeo = trackGeo(new THREE.IcosahedronGeometry(1, 0));
  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 1));
  const tuftGeo = trackGeo(new THREE.ConeGeometry(0.14, 0.45, 4));
  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.08, 0.24, 6));
  const capGeo = trackGeo(new THREE.ConeGeometry(0.22, 0.17, 7));
  const dotGeo = trackGeo(new THREE.IcosahedronGeometry(0.036, 0));
  const petalGeo = trackGeo(new THREE.CircleGeometry(0.13, 5));
  const centerGeo = trackGeo(new THREE.CircleGeometry(0.052, 5));
  const leafGeo = trackGeo(new THREE.CircleGeometry(0.16, 4));

  // Helper: build spotted toadstool
  function makeToadstool(scale = 1) {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(stemGeo, capCreamMat);
    stem.position.y = 0.12;
    stem.castShadow = true;
    const cap = new THREE.Mesh(capGeo, capRedMat);
    cap.position.y = 0.28;
    cap.castShadow = true;
    cap.receiveShadow = true;
    g.add(stem, cap);
    for (let d = 0; d < 4; d++) {
      const ang = d * 1.57 + 0.3;
      const dot = new THREE.Mesh(dotGeo, capCreamMat);
      dot.position.set(Math.cos(ang) * 0.115, 0.285, Math.sin(ang) * 0.115);
      g.add(dot);
    }
    g.scale.setScalar(scale);
    return g;
  }

  // 1. Build ultra-detailed living deep ponds (custom 3D water shader with 2-tier depth,
  //    live Kelvin wakes & body foam, caustics, wet mud, mossy stepping stones, veined lily pads,
  //    lotus blooms & buds, duckweed, gliding water striders & perching mini dragonflies!)
  const waterBridge = buildDetailedPuddles({
    envGroup,
    trackGeo,
    trackMat,
    trackTex,
    swayProps,
    waterAnimators,
    hash2,
    sunDirection
  });

  // 1b. Map-specific special surface landmarks (rotten-log bridge bark ribs & towering interactive elephant grass!)
  const mapId = getActiveMapId();
  const specialDecor = buildMapSpecialDecor({ mapId, envGroup, arena, trackGeo, trackMat, trackTex });

  // 2. Build blocking boulders, fallen logs & themed map obstacles inside the arena
  TERRAIN_OBSTACLES.forEach((obs, idx) => {
    const themed = buildThemedObstacle(obs, idx, { trackGeo, trackMat, makeToadstool });
    if (themed) {
      themed.name = obs.id;
      envGroup.add(themed);
      return;
    }
    const gy = getTerrainHeight(obs.x, obs.z);
    if (obs.kind === "rock") {
      const rg = new THREE.Group();
      rg.name = obs.id;
      rg.position.set(obs.x, gy, obs.z);

      // Main sculpted low-poly boulder
      const main = new THREE.Mesh(rockGeo, idx % 2 === 0 ? rockLightMat : rockMidMat);
      main.scale.set(obs.radius * 0.94, obs.height * 0.64, obs.radius * 0.86);
      main.position.y = obs.height * 0.36;
      main.rotation.set(0.18 * (idx % 2 ? 1 : -1), idx * 1.1, 0.12);
      main.castShadow = true;
      main.receiveShadow = true;
      rg.add(main);

      // Secondary buttress stones grounding the boulder naturally
      for (let s = 0; s < 2; s++) {
        const ang = s * 2.5 + idx * 0.9;
        const sub = new THREE.Mesh(rockGeo, s === 0 ? rockMidMat : rockLightMat);
        sub.position.set(Math.cos(ang) * obs.radius * 0.56, obs.height * 0.22, Math.sin(ang) * obs.radius * 0.56);
        sub.scale.set(obs.radius * 0.48, obs.height * 0.34, obs.radius * 0.42);
        sub.rotation.set(0.3, ang, 0.2);
        sub.castShadow = true;
        sub.receiveShadow = true;
        rg.add(sub);
      }

      // Soft moss cap patches draping across the upper boulder facets
      const moss = new THREE.Mesh(puffGeo, mossLightMat);
      moss.position.set(0.12, obs.height * 0.72, -0.08);
      moss.scale.set(obs.radius * 0.54, obs.height * 0.16, obs.radius * 0.48);
      moss.castShadow = true;
      moss.receiveShadow = true;
      rg.add(moss);

      // Grass tufts hugging the rock skirt
      for (let t = 0; t < 3; t++) {
        const ang = t * 2.1 + idx;
        const tg = new THREE.Group();
        for (let b = 0; b < 2; b++) {
          const blade = new THREE.Mesh(tuftGeo, b === 0 ? mossLightMat : mossDarkMat);
          blade.position.set((b - 0.5) * 0.12, 0.18, 0);
          blade.rotation.z = (b - 0.5) * 0.3;
          tg.add(blade);
        }
        tg.position.set(Math.cos(ang) * obs.radius * 0.92, -0.02, Math.sin(ang) * obs.radius * 0.92);
        rg.add(tg);
        swayProps.push({ obj: tg, phase: idx + t, amp: 0.065 });
      }

      envGroup.add(rg);
    } else if (obs.kind === "log") {
      const lg = new THREE.Group();
      lg.name = obs.id;
      lg.position.set(obs.x, gy, obs.z);
      lg.rotation.y = -obs.angle;

      const logGeo = trackGeo(new THREE.CylinderGeometry(obs.radius * 0.62, obs.radius * 0.74, obs.length, 8));
      const trunk = new THREE.Mesh(logGeo, barkMat);
      trunk.rotation.z = Math.PI / 2;
      trunk.position.y = obs.radius * 0.52;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      lg.add(trunk);

      // Pale inner cut-wood end faces
      const endGeo = trackGeo(new THREE.CircleGeometry(obs.radius * 0.55, 8));
      for (const side of [-1, 1]) {
        const cap = new THREE.Mesh(endGeo, barkInnerMat);
        cap.position.set(side * (obs.length * 0.5 + 0.01), obs.radius * 0.52, 0);
        cap.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        lg.add(cap);
      }

      // Exposed roots flaring into the grass on one end
      for (let r = 0; r < 3; r++) {
        const root = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 0.95, 5)), barkMat);
        root.position.set(-obs.length * 0.48, 0.25, (r - 1) * 0.36);
        root.rotation.z = 1.05;
        root.rotation.y = (r - 1) * 0.45;
        root.castShadow = true;
        lg.add(root);
      }

      // Lush moss blankets + giant spotted toadstools sprouting along the log!
      for (let m = 0; m < 3; m++) {
        const moss = new THREE.Mesh(puffGeo, m % 2 === 0 ? mossLightMat : mossDarkMat);
        moss.position.set((m - 1) * (obs.length * 0.28), obs.radius * 0.98, (m % 2 === 0 ? 1 : -1) * 0.14);
        moss.scale.set(0.68, 0.16, 0.42);
        moss.castShadow = true;
        lg.add(moss);
      }
      const shrooms = [
        [-obs.length * 0.26, obs.radius * 0.98, 0.15, 1.35],
        [-obs.length * 0.14, obs.radius * 0.92, -0.22, 0.95],
        [obs.length * 0.22, obs.radius * 0.96, 0.18, 1.2],
        [obs.length * 0.32, 0.02, 0.65, 1.1]
      ];
      shrooms.forEach(([sx, sy, sz, sc]) => {
        const sh = makeToadstool(sc);
        sh.position.set(sx, sy, sz);
        lg.add(sh);
      });

      envGroup.add(lg);
    }
  });

  // 3. Rich non-blocking meadow scatter
  const scatterCount = mapId === "rocky_outcrop" ? 70 : 120;
  for (let i = 0; i < scatterCount; i++) {
    const fx = (hash2(i, 3.7, 401) - 0.5) * (arena.width - 3.0);
    const fz = (hash2(i, 8.9, 402) - 0.5) * (arena.depth - 3.0);
    if (getWaterInfo(fx, fz).inWater || isPlacementBlocked(fx, fz, 0.35)) continue;
    const fy = getTerrainHeight(fx, fz);

    if (i % 7 === 0 && mapId !== "rocky_outcrop") {
      // Fluffy swaying dandelion on slender green stalk!
      const dg = new THREE.Group();
      const stalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.024, 0.42, 4)), mossDarkMat);
      stalk.position.y = 0.2;
      const puff = new THREE.Mesh(pebbleGeo, dandelionHeadMat);
      puff.position.y = 0.43;
      puff.scale.setScalar(0.115);
      puff.castShadow = true;
      dg.add(stalk, puff);
      dg.position.set(fx, fy, fz);
      envGroup.add(dg);
      swayProps.push({ obj: dg, phase: i * 0.7, amp: 0.11 });
    } else if (i % 4 === 0 || mapId === "rotten_log") {
      // Fallen warm autumn leaf flat on ground
      const lf = new THREE.Mesh(leafGeo, leafAutumnMats[i % leafAutumnMats.length]);
      lf.rotation.x = -Math.PI / 2;
      lf.rotation.z = hash2(i, 2.2, 405) * Math.PI * 2;
      lf.position.set(fx, fy + 0.014, fz);
      lf.scale.set(1.15, 0.75, 1);
      envGroup.add(lf);
    } else {
      // Vibrant wildflower cluster
      const fg = new THREE.Group();
      const petal = new THREE.Mesh(petalGeo, flowerMats[i % flowerMats.length]);
      petal.rotation.x = -Math.PI / 2;
      petal.rotation.z = hash2(i, 4.1, 403) * Math.PI;
      const center = new THREE.Mesh(centerGeo, flowerCenterMat);
      center.rotation.x = -Math.PI / 2;
      center.position.y = 0.004;
      fg.add(petal, center);
      fg.scale.setScalar(0.75 + hash2(i, 5.3, 404) * 0.48);
      fg.position.set(fx, fy + 0.014, fz);
      envGroup.add(fg);
    }
  }

  return {
    ...waterBridge,
    updateElephantGrass: specialDecor?.updateElephantGrass || (() => {})
  };
}
