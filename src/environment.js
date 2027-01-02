import * as THREE from "three";
import { getActiveMap, getSurfaceEffect, getTerrainHeight, getWaterInfo } from "./terrain.js";
import { populateArenaFeatures } from "./env/props.js";

const SUN_DIRECTION = new THREE.Vector3(-24, 44, 24).normalize();

function hash2(x, z, seed = 0) {
  const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function createRoundedRectShape(width, depth, radius) {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw, hd);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

function createVerticalFadeTexture(rgbHex) {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const color = new THREE.Color(rgbHex);
  const r = Math.round(color.r * 255);
  const g = Math.round(color.g * 255);
  const b = Math.round(color.b * 255);
  const grad = ctx.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0.0, `rgba(${r},${g},${b},0.62)`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.28)`);
  grad.addColorStop(1.0, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Helper: build a subdivided plane draped cleanly over getTerrainHeight(x, z) + yLift
function createTerrainDrapedPlane(cx, cz, width, depth, segX, segZ, yLift = 0.036) {
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const wx = cx + p.getX(i);
    const wz = cz + p.getZ(i);
    p.setY(i, getTerrainHeight(wx, wz) + yLift);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createEnvironment(scene, arena) {
  const ownedGeometries = [];
  const ownedMaterials = [];
  const ownedTextures = [];
  const rootObjects = [];
  const swayProps = [];
  const waterAnimators = [];

  const trackGeo = (g) => { ownedGeometries.push(g); return g; };
  const trackMat = (m) => { ownedMaterials.push(m); return m; };
  const trackTex = (t) => { ownedTextures.push(t); return t; };
  const addRoot = (obj) => { scene.add(obj); rootObjects.push(obj); return obj; };

  const mapCfg = getActiveMap();
  const mapId = mapCfg.id;

  // 1. Skybox gradient + horizon fog adapted to active 120x72 map theme!
  scene.background = new THREE.Color(mapCfg.fogColor);
  scene.fog = new THREE.Fog(mapCfg.fogColor, 145, 390);

  const skyGeo = trackGeo(new THREE.SphereGeometry(480, 24, 16));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(mapCfg.skyTop) },
        uMidColor: { value: new THREE.Color(mapCfg.skyMid) },
        uHorizonColor: { value: new THREE.Color(mapCfg.skyHorizon) },
        uBottomColor: { value: new THREE.Color(mapCfg.fogColor) },
        uSunColor: { value: new THREE.Color(0xfff5d6) },
        uSunDir: { value: SUN_DIRECTION.clone() }
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col;
          if (h >= 0.0) {
            float t1 = smoothstep(0.0, 0.28, h);
            float t2 = smoothstep(0.24, 0.85, h);
            col = mix(uHorizonColor, uMidColor, t1);
            col = mix(col, uTopColor, t2);
          } else {
            float t = smoothstep(0.0, -0.35, h);
            col = mix(uHorizonColor, uBottomColor, t);
          }
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.22 + pow(sunDot, 96.0) * 0.52;
          col = mix(col, uSunColor, clamp(halo, 0.0, 0.82));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    })
  );
  addRoot(new THREE.Mesh(skyGeo, skyMat));

  // 2. Crisp daylight rig with stronger shadow contrast so units pop clearly against the arena!
  const hemiLight = new THREE.HemisphereLight(0xd4f0ff, 0x6f844c, 1.05);
  addRoot(hemiLight);

  const sunLight = new THREE.DirectionalLight(mapCfg.sunColor, mapCfg.sunIntensity || 2.65);
  sunLight.position.set(-42, 74, 42);
  sunLight.target.position.set(0, 0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -94;
  sunLight.shadow.camera.right = 94;
  sunLight.shadow.camera.top = 72;
  sunLight.shadow.camera.bottom = -72;
  sunLight.shadow.camera.near = 6;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.03;
  sunLight.shadow.radius = 2.0;
  sunLight.shadow.camera.updateProjectionMatrix();
  addRoot(sunLight);
  addRoot(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0xd6eeff, 0.5);
  fillLight.position.set(26, 18, -24);
  fillLight.castShadow = false;
  addRoot(fillLight);

  const envGroup = addRoot(new THREE.Group());
  envGroup.name = "tabs-diorama-environment";

  // 3. Lower backdrop plane: sunlit diorama ocean surrounding the expanded 120x72 island
  const waterGeo = trackGeo(new THREE.PlaneGeometry(780, 780));
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5ab6dc,
      roughness: 0.22,
      metalness: 0.08
    })
  );
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -2.85;
  waterMesh.receiveShadow = true;
  envGroup.add(waterMesh);

  const islandPadX = 5.4;
  const islandPadZ = 5.4;
  const islandW = arena.width + islandPadX;
  const islandD = arena.depth + islandPadZ;

  const foamOuter = createRoundedRectShape(islandW + 3.4, islandD + 3.4, 4.4);
  const foamInner = createRoundedRectShape(islandW - 0.8, islandD - 0.8, 2.6);
  foamOuter.holes.push(foamInner);
  const foamRing = new THREE.Mesh(
    trackGeo(new THREE.ShapeGeometry(foamOuter, 12)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xeefaff, transparent: true, opacity: 0.72, depthWrite: false }))
  );
  foamRing.rotation.x = -Math.PI / 2;
  foamRing.position.y = -2.8;
  envGroup.add(foamRing);

  const foamOuter2 = createRoundedRectShape(islandW + 5.2, islandD + 5.2, 5.4);
  const foamInner2 = createRoundedRectShape(islandW + 4.3, islandD + 4.3, 4.8);
  foamOuter2.holes.push(foamInner2);
  const foamRippleMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.36, depthWrite: false })
  );
  const foamRipple = new THREE.Mesh(trackGeo(new THREE.ShapeGeometry(foamOuter2, 12)), foamRippleMat);
  foamRipple.rotation.x = -Math.PI / 2;
  foamRipple.position.y = -2.81;
  envGroup.add(foamRipple);

  // Shared outer rim materials
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x7a543b, flatShading: true, roughness: 0.9 }));
  const leafMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: 0x65a244, flatShading: true, roughness: 0.86 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x78b450, flatShading: true, roughness: 0.86 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x528b38, flatShading: true, roughness: 0.86 }))
  ];
  const pineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f7835, flatShading: true, roughness: 0.88 }));
  const rockMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: 0x9d978c, flatShading: true, roughness: 0.92 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x8b857b, flatShading: true, roughness: 0.94 })),
    trackMat(new THREE.MeshStandardMaterial({ color: 0xaba498, flatShading: true, roughness: 0.91 }))
  ];
  const cliffGrassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6ba049, flatShading: true, roughness: 0.92 }));
  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa57c58, flatShading: true, roughness: 0.95 }));
  const cliffRockDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8c8173, flatShading: true, roughness: 0.94 }));
  const cliffRockLightMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa39889, flatShading: true, roughness: 0.93 }));
  const woodPostMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8c6242, flatShading: true, roughness: 0.9 }));
  const cloudMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf7fbff, flatShading: true, roughness: 0.95, metalness: 0 }));

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 1.5, 6));
  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 0));
  const pineConeGeo = trackGeo(new THREE.ConeGeometry(1, 1.8, 6));
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
  const tuftGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.45, 4));
  const postGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.72, 0.28));
  const postCapGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.12, 0.38));

  function buildTree(scale = 1, seed = 1, pine = false) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.68;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    if (pine) {
      [
        { y: 1.55, r: 1.05, h: 1.05 },
        { y: 2.35, r: 0.78, h: 0.95 },
        { y: 3.02, r: 0.52, h: 0.85 }
      ].forEach((tier, idx) => {
        const cone = new THREE.Mesh(pineConeGeo, idx === 1 ? leafMats[2] : pineMat);
        cone.position.y = tier.y;
        cone.scale.set(tier.r, tier.h, tier.r);
        cone.rotation.y = seed + idx * 0.5;
        cone.castShadow = true;
        cone.receiveShadow = true;
        g.add(cone);
      });
    } else {
      const puffs = [
        { pos: [0, 1.8, 0], r: 0.96, matIdx: 0 },
        { pos: [0.5 * (seed % 2 === 0 ? 1 : -1), 1.62, 0.28], r: 0.64, matIdx: 1 },
        { pos: [-0.42 * (seed % 2 === 0 ? 1 : -1), 2.1, -0.24], r: 0.6, matIdx: 2 }
      ];
      puffs.forEach((p, idx) => {
        const m = new THREE.Mesh(puffGeo, leafMats[(p.matIdx + seed) % leafMats.length]);
        m.position.set(p.pos[0], p.pos[1], p.pos[2]);
        m.scale.set(
          p.r * (0.94 + hash2(seed, idx, 1) * 0.2),
          p.r * (0.86 + hash2(seed, idx, 2) * 0.22),
          p.r * (0.94 + hash2(seed, idx, 3) * 0.2)
        );
        m.rotation.set(hash2(seed, idx, 4) * 3, hash2(seed, idx, 5) * 3, hash2(seed, idx, 6) * 3);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      });
    }
    g.scale.setScalar(scale);
    return g;
  }

  // 4. Rolling 120x72 Diorama Meadow sculpted by getTerrainHeight(x, z) with deep 1.65m lake basins!
  const grassGeoRaw = new THREE.PlaneGeometry(islandW, islandD, 118, 74);
  grassGeoRaw.rotateX(-Math.PI / 2);
  const posAttr = grassGeoRaw.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const insidePlay = Math.abs(x) <= arena.halfWidth + 0.6 && Math.abs(z) <= arena.halfDepth + 0.6;
    if (insidePlay) {
      posAttr.setY(i, getTerrainHeight(x, z));
    } else {
      const outX = Math.max(0, Math.abs(x) - (arena.halfWidth + 0.6));
      const outZ = Math.max(0, Math.abs(z) - (arena.halfDepth + 0.6));
      const edgeT = Math.min(1, Math.max(outX, outZ) / 2.0);
      const baseEdge = getTerrainHeight(
        THREE.MathUtils.clamp(x, -arena.halfWidth, arena.halfWidth),
        THREE.MathUtils.clamp(z, -arena.halfDepth, arena.halfDepth)
      );
      posAttr.setY(i, baseEdge * (1 - edgeT) - (0.18 + edgeT * 0.14));
    }
  }

  const grassGeo = trackGeo(grassGeoRaw.toNonIndexed());
  grassGeoRaw.dispose();
  grassGeo.computeVertexNormals();

  const meadowPalette = mapId === "rotten_log"
    ? [new THREE.Color(0x6e8c45), new THREE.Color(0x76944b), new THREE.Color(0x64803d), new THREE.Color(0x7a964e)]
    : mapId === "rocky_outcrop"
      ? [new THREE.Color(0xb8a67a), new THREE.Color(0xa99a70), new THREE.Color(0x959d62), new THREE.Color(0xc2b285)]
      : [new THREE.Color(0x7bb456), new THREE.Color(0x86be60), new THREE.Color(0x8ec665), new THREE.Color(0x72aa4e)];
  const sandMudColor = new THREE.Color(0x9a8966);
  const deepBedColor = new THREE.Color(0x1f434a);
  const trenchBedColor = new THREE.Color(0x0b2030);
  const hillSunColor = new THREE.Color(mapId === "rocky_outcrop" ? 0xd4c392 : 0xa9da6e);
  const moistGrassColor = new THREE.Color(0x5b9445);
  const logBridgeColor = new THREE.Color(0x825537);
  const logBarkDark = new THREE.Color(0x6b442b);
  const gPos = grassGeo.attributes.position;
  const gColors = new Float32Array(gPos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < gPos.count; i += 3) {
    const cx = (gPos.getX(i) + gPos.getX(i + 1) + gPos.getX(i + 2)) / 3;
    const cy = (gPos.getY(i) + gPos.getY(i + 1) + gPos.getY(i + 2)) / 3;
    const cz = (gPos.getZ(i) + gPos.getZ(i + 1) + gPos.getZ(i + 2)) / 3;
    const pick = Math.floor(hash2(cx, cz, 21) * meadowPalette.length) % meadowPalette.length;
    tmpColor.copy(meadowPalette[pick]);

    const water = getWaterInfo(cx, cz);
    const surf = getSurfaceEffect(cx, cz);
    if (water.isAbyss || cy < -0.82) {
      tmpColor.copy(deepBedColor).lerp(trenchBedColor, THREE.MathUtils.clamp((-0.72 - cy) * 1.6, 0.45, 1.0));
    } else if (water.isDeep || cy < -0.28) {
      const deepT = THREE.MathUtils.clamp((-0.24 - cy) * 1.8, 0.4, 1.0);
      tmpColor.copy(sandMudColor).lerp(deepBedColor, deepT);
    } else if (water.inWater || cy < -0.04) {
      const wetT = Math.min(1, water.inWater ? 0.88 : (-0.04 - cy) * 6.5);
      tmpColor.lerp(sandMudColor, wetT);
    } else if (surf.highGround && mapId === "rotten_log") {
      // Distinct warm giant fallen-log bridge coloring for instant High-Ground visual readability!
      const barkStripe = Math.sin(cz * 2.6 + cx * 0.15) * 0.5 + 0.5;
      tmpColor.copy(logBridgeColor).lerp(logBarkDark, barkStripe * 0.45);
    } else {
      // Regional tonal variation (sunlit knoll crests vs lush moist lowland pockets!)
      const zoneWave = Math.sin(cx * 0.08 + cz * 0.06) * Math.cos(cx * 0.05 - cz * 0.09);
      if (cy > 0.28) {
        tmpColor.lerp(hillSunColor, Math.min(0.48, (cy - 0.28) * 0.55));
      } else if (zoneWave < -0.15 && mapId === "rain_garden") {
        tmpColor.lerp(moistGrassColor, Math.min(0.32, (-zoneWave - 0.15) * 0.48));
      }
    }
    const patchWave = Math.sin(cx * 0.1 + cz * 0.09) * 0.035;
    const radial = Math.hypot(cx / (arena.halfWidth + 2.4), cz / (arena.halfDepth + 2.4));
    tmpColor.multiplyScalar(1.03 + patchWave - Math.min(1, radial) * 0.1);
    for (let k = 0; k < 3; k++) {
      gColors[(i + k) * 3] = tmpColor.r;
      gColors[(i + k) * 3 + 1] = tmpColor.g;
      gColors[(i + k) * 3 + 2] = tmpColor.b;
    }
  }
  grassGeo.setAttribute("color", new THREE.BufferAttribute(gColors, 3));

  const groundMesh = new THREE.Mesh(
    grassGeo,
    trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.91, metalness: 0 }))
  );
  groundMesh.name = "arena-ground";
  groundMesh.receiveShadow = true;
  envGroup.add(groundMesh);

  // Layered island skirt: grass lip -> soil -> tapered cliff rock
  function buildBeveledTier(w, d, h, topY, radius, mat, taperBottom = 1) {
    const shape = createRoundedRectShape(w, d, radius);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 6 });
    geo.rotateX(Math.PI / 2);
    if (taperBottom !== 1) {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < -h * 0.5) {
          const x = p.getX(i), z = p.getZ(i);
          const wave = 1 + (hash2(x, z, 33) - 0.5) * 0.04;
          p.setX(i, x * taperBottom * wave);
          p.setZ(i, z * taperBottom * wave);
        }
      }
      geo.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(trackGeo(geo), mat);
    mesh.position.y = topY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  const grassLipTier = buildBeveledTier(islandW + 0.35, islandD + 0.35, 0.3, -0.18, 0.9, mapId === "rocky_outcrop" ? soilMat : cliffGrassMat, 1.01);
  grassLipTier.castShadow = false;
  envGroup.add(grassLipTier);
  envGroup.add(buildBeveledTier(islandW + 0.16, islandD + 0.16, 0.95, -0.46, 1.15, soilMat, 0.98));
  envGroup.add(buildBeveledTier(islandW - 0.45, islandD - 0.45, 1.95, -1.4, 1.5, cliffRockDarkMat, 0.92));

  // Cliff rock buttresses dynamically framing the expanded 120x72 island perimeter
  const rimX = arena.halfWidth + 2.4;
  const rimZ = arena.halfDepth + 2.4;
  const buttressCoords = [
    [-rimX, -rimZ, 3.0], [rimX, -rimZ, 3.1], [-rimX, rimZ, 2.8], [rimX, rimZ, 2.9],
    [-rimX * 0.6, -rimZ - 0.3, 2.7], [0, -rimZ - 0.5, 3.0], [rimX * 0.6, -rimZ - 0.3, 2.7],
    [-rimX - 0.3, -rimZ * 0.4, 2.6], [-rimX - 0.3, rimZ * 0.4, 2.5], [rimX + 0.3, -rimZ * 0.4, 2.6], [rimX + 0.3, rimZ * 0.4, 2.5],
    [-rimX * 0.5, rimZ + 0.3, 2.5], [rimX * 0.5, rimZ + 0.3, 2.5]
  ];
  buttressCoords.forEach(([x, z, r], i) => {
    const b = new THREE.Mesh(rockGeo, i % 2 === 0 ? cliffRockLightMat : cliffRockDarkMat);
    b.position.set(x, -2.05 - hash2(x, z, 11) * 0.3, z);
    b.scale.set(r * 0.95, 0.95 + hash2(x, z, 12) * 0.3, r * 0.72);
    b.rotation.set(hash2(x, z, 13) * 0.4, hash2(x, z, 14) * Math.PI, hash2(x, z, 15) * 0.3);
    b.castShadow = true;
    b.receiveShadow = true;
    envGroup.add(b);
  });

  // Distant islands framing the expanded ocean horizon
  const distantFoamMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0xeefaff, transparent: true, opacity: 0.45, depthWrite: false })
  );
  const distantIslands = [
    { x: -158, z: -116, r: 19.0, h: 11.5, trees: 3 },
    { x: 162, z: -122, r: 21.0, h: 12.8, trees: 3 },
    { x: 26, z: -172, r: 23.5, h: 14.2, trees: 4 },
    { x: -178, z: 22, r: 16.0, h: 9.2, trees: 2 }
  ];
  distantIslands.forEach((d, idx) => {
    const ig = new THREE.Group();
    const rockH = d.h * 0.58;
    const capH = 1.2;
    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(d.r * 0.72, d.r * 1.05, rockH, 7)), cliffRockLightMat);
    base.position.y = rockH * 0.5 - 2.88;
    base.rotation.y = idx * 0.9;
    ig.add(base);

    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(d.r * 0.62, d.r * 0.76, capH, 7)), cliffGrassMat);
    cap.position.y = rockH - 2.88 + capH * 0.5 - 0.2;
    cap.rotation.y = idx * 0.9;
    ig.add(cap);

    const df = new THREE.Mesh(trackGeo(new THREE.RingGeometry(d.r * 0.96, d.r * 1.18, 12)), distantFoamMat);
    df.rotation.x = -Math.PI / 2;
    df.position.y = -2.82;
    ig.add(df);

    const topY = rockH - 2.88 + capH - 0.28;
    for (let t = 0; t < d.trees; t++) {
      const tree = buildTree(1.4 + (t % 2) * 0.35, idx * 5 + t + 3, t % 2 === 1);
      tree.position.set((t - (d.trees - 1) / 2) * 3.6, topY, (t % 2 === 0 ? 1 : -1) * 1.3);
      ig.add(tree);
    }
    ig.position.set(d.x, 0, d.z);
    envGroup.add(ig);
  });

  // 5. Populate rich natural features INSIDE the 64x38 arena (ultra-detailed 2-tier deep ponds, rocks, fallen logs, wildflowers!)
  const waterBridge = populateArenaFeatures({
    envGroup,
    arena,
    trackGeo,
    trackMat,
    trackTex,
    swayProps,
    waterAnimators,
    hash2,
    sunDirection: SUN_DIRECTION
  });

  // 6. Lush outer rim trees around the expanded 120x72 perimeter
  const treeEdgeX = arena.halfWidth + 1.6;
  const treeEdgeZ = arena.halfDepth + 1.7;
  const outerTreeSpots = [
    [-treeEdgeX, -treeEdgeZ, 1.8, false], [-46, -treeEdgeZ - 0.3, 1.55, true], [-31, -treeEdgeZ - 0.4, 1.62, false],
    [-16, -treeEdgeZ - 0.3, 1.48, true], [0, -treeEdgeZ - 0.5, 1.6, false], [16, -treeEdgeZ - 0.3, 1.5, true],
    [31, -treeEdgeZ - 0.4, 1.65, false], [46, -treeEdgeZ - 0.3, 1.55, true], [treeEdgeX, -treeEdgeZ, 1.82, false],
    [-treeEdgeX - 0.4, -22, 1.52, true], [-treeEdgeX - 0.5, -5, 1.58, false], [-treeEdgeX - 0.4, 12, 1.48, true], [-treeEdgeX, 28, 1.46, false],
    [treeEdgeX + 0.4, -22, 1.54, false], [treeEdgeX + 0.5, -5, 1.6, true], [treeEdgeX + 0.4, 12, 1.5, false], [treeEdgeX, 28, 1.48, true]
  ];
  outerTreeSpots.forEach(([x, z, s, isPine], i) => {
    const t = buildTree(s, i + 1, isPine);
    t.position.set(x, -0.2, z);
    t.rotation.y = hash2(x, z, 40) * Math.PI * 2;
    envGroup.add(t);
    swayProps.push({ obj: t, phase: i * 1.1, amp: 0.026 });
  });

  // Rim decorative boulders & swaying grass tufts
  for (let i = 0; i < 42; i++) {
    const side = i % 4;
    const t = hash2(i, 6.1, 501);
    let rx, rz;
    if (side === 0) { rx = (t - 0.5) * (arena.width - 2); rz = -treeEdgeZ; }
    else if (side === 1) { rx = (t - 0.5) * (arena.width - 6); rz = treeEdgeZ; }
    else if (side === 2) { rx = -treeEdgeX; rz = (t - 0.5) * (arena.depth - 4); }
    else { rx = treeEdgeX; rz = (t - 0.5) * (arena.depth - 4); }
    if (i % 2 === 0) {
      const r = 0.55 + hash2(i, 2.3, 502) * 0.42;
      const rock = new THREE.Mesh(rockGeo, rockMats[i % rockMats.length]);
      rock.position.set(rx, -0.15 + r * 0.2, rz);
      rock.scale.set(r * 1.15, r * 0.65, r * 0.9);
      rock.rotation.set(t * 2, t * 3, t);
      rock.castShadow = true;
      rock.receiveShadow = true;
      envGroup.add(rock);
    } else {
      const tg = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const blade = new THREE.Mesh(tuftGeo, leafMats[(i + k) % leafMats.length]);
        blade.position.set((k - 1) * 0.16, 0.1, (k % 2) * 0.08);
        blade.rotation.z = (k - 1) * 0.25;
        tg.add(blade);
      }
      tg.position.set(rx, -0.18, rz);
      envGroup.add(tg);
      swayProps.push({ obj: tg, phase: i * 0.9, amp: 0.07 });
    }
  }

  // Wooden boundary marker posts at 4 corners + 2 midline ends
  const postCoords = [
    [-arena.halfWidth - 0.9, -arena.halfDepth - 0.9],
    [arena.halfWidth + 0.9, -arena.halfDepth - 0.9],
    [-arena.halfWidth - 0.9, arena.halfDepth + 0.9],
    [arena.halfWidth + 0.9, arena.halfDepth + 0.9],
    [0, -arena.halfDepth - 0.95],
    [0, arena.halfDepth + 0.95]
  ];
  postCoords.forEach(([x, z]) => {
    const pg = new THREE.Group();
    const post = new THREE.Mesh(postGeo, woodPostMat);
    post.position.y = 0.3;
    post.castShadow = true;
    post.receiveShadow = true;
    const cap = new THREE.Mesh(postCapGeo, woodPostMat);
    cap.position.y = 0.68;
    cap.castShadow = true;
    pg.add(post, cap);
    pg.position.set(x, -0.08, z);
    envGroup.add(pg);
  });

  // Drifting low-poly clouds across wide sky
  const clouds = [];
  const cloudDefs = [
    { x: -72, y: 26.0, z: -92, s: 3.4, speed: 0.85 },
    { x: 14, y: 29.0, z: -108, s: 3.9, speed: 0.65 },
    { x: 78, y: 24.5, z: -84, s: 3.1, speed: 0.92 },
    { x: -24, y: 32.0, z: -124, s: 4.2, speed: 0.55 },
    { x: -112, y: 27.0, z: -98, s: 3.3, speed: 0.76 },
    { x: 112, y: 28.0, z: -114, s: 3.6, speed: 0.68 }
  ];
  cloudDefs.forEach((c, idx) => {
    const cg = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      const ox = (k - 1.5) * 1.15;
      const oy = (k === 1 || k === 2 ? 0.32 : 0) + (hash2(idx, k, 91) - 0.5) * 0.2;
      const oz = (hash2(idx, k, 92) - 0.5) * 0.6;
      const r = 0.9 + (k === 1 || k === 2 ? 0.35 : 0);
      m.position.set(ox, oy, oz);
      m.scale.set(r * 1.25, r * 0.68, r * 0.95);
      cg.add(m);
    }
    cg.position.set(c.x, c.y, c.z);
    cg.scale.setScalar(c.s);
    envGroup.add(cg);
    clouds.push({ group: cg, speed: c.speed, baseY: c.y, phase: idx * 1.3 });
  });

  // Sunlit drifting pollen / dandelion motes across the 88x52 meadow
  const pollenCount = 240;
  const pollenGeo = trackGeo(new THREE.BufferGeometry());
  const pollenPos = new Float32Array(pollenCount * 3);
  const pollenSeeds = new Float32Array(pollenCount * 3);
  for (let i = 0; i < pollenCount; i++) {
    const x = (hash2(i, 1.7, 201) - 0.5) * (arena.width + 6);
    const y = 0.7 + hash2(i, 3.3, 202) * 10.5;
    const z = (hash2(i, 5.9, 203) - 0.5) * (arena.depth + 6);
    pollenPos[i * 3] = x;
    pollenPos[i * 3 + 1] = y;
    pollenPos[i * 3 + 2] = z;
    pollenSeeds[i * 3] = x;
    pollenSeeds[i * 3 + 1] = y;
    pollenSeeds[i * 3 + 2] = hash2(i, 9.1, 204) * Math.PI * 2;
  }
  pollenGeo.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
  const pollenPoints = new THREE.Points(
    pollenGeo,
    trackMat(new THREE.PointsMaterial({ color: 0xfffce0, size: 0.16, transparent: true, opacity: 0.62, depthWrite: false }))
  );
  pollenPoints.name = "sunlit-pollen";
  envGroup.add(pollenPoints);

  // 7. Terrain-draped TABS placement zones & midline (conforms cleanly to rolling hills!)
  const setupOverlayGroup = addRoot(new THREE.Group());
  setupOverlayGroup.name = "setup-placement-overlay";
  const fadeItems = [];
  const registerFade = (mat, baseOpacity) => { fadeItems.push({ mat, baseOpacity }); return mat; };

  for (const [cx, color] of [
    [-arena.halfWidth / 2 - arena.midlineBuffer * 0.25, 0x3b82f6],
    [arena.halfWidth / 2 + arena.midlineBuffer * 0.25, 0xef4444]
  ]) {
    const tintMat = registerFade(
      trackMat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false })),
      0.12
    );
    const w = arena.halfWidth - arena.midlineBuffer * 0.5;
    const tintMesh = new THREE.Mesh(trackGeo(createTerrainDrapedPlane(cx, 0, w, arena.depth - 0.15, 20, 22, 0.03)), tintMat);
    tintMesh.position.set(cx, 0, 0);
    setupOverlayGroup.add(tintMesh);
  }

  function addTeamBorder(minX, maxX, color) {
    const w = maxX - minX;
    const cx = (minX + maxX) / 2;
    const t = 0.18;
    const h = arena.depth;
    const borderMat = registerFade(
      trackMat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.82, depthWrite: false })),
      0.82
    );
    const segs = [
      [cx, -h / 2 + t / 2, w, t, 20, 1],
      [cx, h / 2 - t / 2, w, t, 20, 1],
      [minX + t / 2, 0, t, h, 1, 22],
      [maxX - t / 2, 0, t, h, 1, 22]
    ];
    segs.forEach(([sx, sz, sw, sd, gx, gz]) => {
      const m = new THREE.Mesh(trackGeo(createTerrainDrapedPlane(sx, sz, sw, sd, gx, gz, 0.044)), borderMat);
      m.position.set(sx, 0, sz);
      setupOverlayGroup.add(m);
    });
  }
  addTeamBorder(-arena.halfWidth, -arena.midlineBuffer * 0.5, 0x60a5fa);
  addTeamBorder(arena.midlineBuffer * 0.5, arena.halfWidth, 0xf87171);

  const whiteLineMat = registerFade(
    trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.94, depthWrite: false })),
    0.94
  );
  const centerBar = new THREE.Mesh(trackGeo(createTerrainDrapedPlane(0, 0, 0.22, arena.depth + 0.1, 1, 24, 0.05)), whiteLineMat);
  setupOverlayGroup.add(centerBar);

  const curtainTex = trackTex(createVerticalFadeTexture(0xffffff));
  const curtainMat = registerFade(
    trackMat(new THREE.MeshBasicMaterial({ map: curtainTex, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide })),
    0.45
  );
  const curtainGeo = trackGeo(new THREE.PlaneGeometry(arena.depth, 0.42, 24, 1));
  curtainGeo.rotateY(Math.PI / 2);
  const cp = curtainGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    cp.setY(i, cp.getY(i) + getTerrainHeight(0, cp.getZ(i)) + 0.24);
  }
  const curtain = new THREE.Mesh(curtainGeo, curtainMat);
  setupOverlayGroup.add(curtain);

  let targetAlpha = 1;
  let overlayAlpha = 1;
  let animTime = 0;

  function applyOverlayAlpha() {
    setupOverlayGroup.visible = overlayAlpha > 0.01;
    for (const item of fadeItems) item.mat.opacity = item.baseOpacity * overlayAlpha;
  }

  function setMode(mode) {
    targetAlpha = mode === "SETUP" ? 1 : 0;
  }

  function update(dt) {
    const stepDt = Math.max(0, Math.min(dt || 0, 0.05));
    animTime += stepDt;

    if (Math.abs(overlayAlpha - targetAlpha) > 0.002) {
      const rate = targetAlpha > overlayAlpha ? 7.5 : 5.5;
      overlayAlpha += (targetAlpha - overlayAlpha) * Math.min(1, stepDt * rate);
      if (Math.abs(overlayAlpha - targetAlpha) <= 0.002) overlayAlpha = targetAlpha;
      applyOverlayAlpha();
    }

    const foamPulse = 1 + Math.sin(animTime * 1.4) * 0.007;
    foamRing.scale.set(foamPulse, foamPulse, 1);
    const rippleT = (animTime * 0.24) % 1;
    const rippleScale = 1 + rippleT * 0.04;
    foamRipple.scale.set(rippleScale, rippleScale, 1);
    foamRippleMat.opacity = 0.36 * (1 - rippleT);

    // Ultra-detailed puddles: 3D water shaders, underwater caustics, dewdrops, striders & mini dragonflies!
    for (let i = 0; i < waterAnimators.length; i++) {
      waterAnimators[i](stepDt);
    }

    for (const c of clouds) {
      c.group.position.x += c.speed * stepDt;
      c.group.position.y = c.baseY + Math.sin(animTime * 0.35 + c.phase) * 0.24;
      if (c.group.position.x > 148) c.group.position.x = -148;
    }

    for (let i = 0; i < swayProps.length; i++) {
      const sp = swayProps[i];
      sp.obj.rotation.z = Math.sin(animTime * 1.65 + sp.phase) * sp.amp;
    }

    const pAttr = pollenGeo.attributes.position;
    for (let i = 0; i < pollenCount; i++) {
      const ph = pollenSeeds[i * 3 + 2];
      pAttr.setXY(
        i,
        pollenSeeds[i * 3] + Math.sin(animTime * 0.35 + ph) * 1.6,
        pollenSeeds[i * 3 + 1] + Math.sin(animTime * 0.65 + ph * 1.7) * 0.45
      );
    }
    pAttr.needsUpdate = true;
  }

  function dispose() {
    for (const obj of rootObjects) if (obj.parent) obj.parent.remove(obj);
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
    for (const t of ownedTextures) t.dispose();
    ownedGeometries.length = 0;
    ownedMaterials.length = 0;
    ownedTextures.length = 0;
    rootObjects.length = 0;
  }

  function updateWaterActors(units = []) {
    if (waterBridge?.updateWaterActors) waterBridge.updateWaterActors(units);
    if (waterBridge?.updateElephantGrass) waterBridge.updateElephantGrass(units, animTime);
  }

  applyOverlayAlpha();
  return {
    setMode,
    update,
    updateWaterActors,
    triggerWaterRipple: waterBridge?.triggerWaterRipple || (() => {}),
    sunLight,
    groundMesh,
    dispose
  };
}
