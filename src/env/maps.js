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

  // 2. Tall-grass & giant-leaf concealment hideout patches (tactical soft cover!)
  if (TALL_GRASS_ZONES.length > 0) {
    const leafMatA = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8c38, flatShading: true, roughness: 0.82 }));
    const leafMatB = trackMat(new THREE.MeshStandardMaterial({ color: 0x52a846, flatShading: true, roughness: 0.84 }));
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x86efac,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    );
    const bladeGeo = trackGeo(new THREE.ConeGeometry(0.24, 1.32, 4));
    const broadLeafGeo = trackGeo(new THREE.SphereGeometry(0.75, 5, 4));
    const ringGeo = trackGeo(new THREE.RingGeometry(0.93, 1.0, 24));

    TALL_GRASS_ZONES.forEach((gz, gIdx) => {
      const patch = new THREE.Group();
      const gy = getTerrainHeight(gz.x, gz.z);
      patch.position.set(gz.x, gy, gz.z);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      ring.scale.setScalar(gz.r * 0.94);
      patch.add(ring);

      for (let b = 0; b < 14; b++) {
        const ang = (b / 14) * Math.PI * 2 + gIdx * 0.7;
        const rad = gz.r * (0.22 + ((b * 37) % 10) * 0.072);
        const blade = new THREE.Mesh(bladeGeo, b % 2 === 0 ? leafMatA : leafMatB);
        blade.position.set(Math.cos(ang) * rad, 0.56, Math.sin(ang) * rad);
        blade.rotation.set(Math.sin(ang) * 0.26, ang, -Math.cos(ang) * 0.26);
        blade.scale.set(0.85 + (b % 3) * 0.2, 0.78 + (b % 4) * 0.16, 0.85);
        blade.castShadow = true;
        patch.add(blade);
      }

      for (let l = 0; l < 3; l++) {
        const ang = l * ((Math.PI * 2) / 3) + gIdx * 0.9;
        const leaf = new THREE.Mesh(broadLeafGeo, leafMatB);
        leaf.scale.set(1.45, 0.16, 0.72);
        leaf.position.set(Math.cos(ang) * gz.r * 0.48, 0.58, Math.sin(ang) * gz.r * 0.48);
        leaf.rotation.set(0.32, -ang, 0.22);
        leaf.castShadow = true;
        patch.add(leaf);
      }
      envGroup.add(patch);
    });
  }
}
