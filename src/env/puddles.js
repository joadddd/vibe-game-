import * as THREE from "three";
import {
  TERRAIN_PUDDLES,
  WATER_LEVEL,
  getTerrainHeight,
  getWaterInfo,
  getPuddleLocalPoint,
  getPuddleWorldPoint,
  getPuddleSteppingStones,
  worldToPuddleLocal
} from "../terrain.js";
import {
  createOrganicWaterGeometry,
  createOrganicBedGeometry,
  createWetMudRimGeometry,
  createWetMudAlphaTexture,
  createPuddleWaterMaterial,
  createCausticsMaterial
} from "./puddleShaders.js";

// Ultra-detailed living rain-puddle ecosystems:
// - Organic shoreline with glossy wet-mud bank & underwater moving sun caustics
// - 3D rippled custom-shader water (sky reflection, sun glints, depth color, shore & stone foam, dewdrop ripples)
// - Moss-topped stepping stones & wet river pebbles
// - Veined multi-size lily pads with glistening dewdrops + multi-layered lotus blooms & buds
// - Floating duckweed mats (InstancedMesh) & swaying cattail reeds
// - Water striders gliding in authentic stride-glide bursts (emitting ripples!)
// - Mini dragonflies patrolling above puddles and perching on cattails & lily blooms!

export function buildDetailedPuddles({
  envGroup,
  trackGeo,
  trackMat,
  trackTex,
  swayProps,
  waterAnimators,
  hash2,
  sunDirection
}) {
  if (TERRAIN_PUDDLES.length === 0) {
    return { updateWaterActors() {}, triggerWaterRipple() {} };
  }
  // Shared materials
  const wetMudAlpha = trackTex(createWetMudAlphaTexture());
  const wetMudMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b5239,
      roughness: 0.14,
      metalness: 0.22,
      alphaMap: wetMudAlpha,
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    })
  );
  const stoneWetMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b675f,
      flatShading: true,
      roughness: 0.36,
      metalness: 0.12
    })
  );
  const stoneWetDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x57544e,
      flatShading: true,
      roughness: 0.28,
      metalness: 0.15
    })
  );
  const mossCapMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5ea640, flatShading: true, roughness: 0.82 }));
  const mossDarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x458030, flatShading: true, roughness: 0.86 }));

  const lilyPadMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4ea33f, flatShading: true, roughness: 0.62, side: THREE.DoubleSide }));
  const lilyPadAltMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5cb349, flatShading: true, roughness: 0.6, side: THREE.DoubleSide }));
  const lilyVeinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x99e064, flatShading: true, roughness: 0.58 }));
  const dewDropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6fbff,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.22,
      roughness: 0.04,
      metalness: 0.28,
      transparent: true,
      opacity: 0.9
    })
  );
  const dewSpecMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const petalPinkOuterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf9a8d4, flatShading: true, roughness: 0.52 }));
  const petalPinkInnerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfdf2f8, flatShading: true, roughness: 0.48 }));
  const petalCreamOuterMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfff7ed, flatShading: true, roughness: 0.52 }));
  const petalCreamInnerMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, flatShading: true, roughness: 0.48 }));
  const calyxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b7d31, flatShading: true, roughness: 0.75 }));
  const stamenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.16, flatShading: true, roughness: 0.45 }));

  const reedMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x58943c, flatShading: true, roughness: 0.82 }));
  const reedLeafMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6eaf47, flatShading: true, roughness: 0.8, side: THREE.DoubleSide }));
  const cattailMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c381f, flatShading: true, roughness: 0.88 }));
  const rootBarkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x583c28, flatShading: true, roughness: 0.62, metalness: 0.08 }));
  const rootGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.14, 1.35, 6));

  const striderBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26262c, flatShading: true, roughness: 0.35, metalness: 0.18 }));
  const striderLegMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3a3734, flatShading: true, roughness: 0.5 }));
  const dimpleMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.55, depthWrite: false }));

  // Shared geometries
  const stepStoneGeo = trackGeo(new THREE.CylinderGeometry(0.86, 1.0, 0.36, 7));
  const pebbleGeo = trackGeo(new THREE.IcosahedronGeometry(1, 0));
  const mossPuffGeo = trackGeo(new THREE.IcosahedronGeometry(1, 1));
  const lilyPadGeo = trackGeo(new THREE.CircleGeometry(0.46, 14, 0.2, Math.PI * 1.84));
  const lilyRimGeo = trackGeo(new THREE.RingGeometry(0.41, 0.47, 14, 1, 0.2, Math.PI * 1.84));
  const veinGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.008, 0.017));
  const dewGeo = trackGeo(new THREE.SphereGeometry(0.042, 8, 6));
  const dewDotGeo = trackGeo(new THREE.SphereGeometry(0.012, 5, 4));
  const petalGeo = trackGeo(new THREE.ConeGeometry(0.068, 0.24, 4));
  petalGeo.translate(0, 0.11, 0);
  const stamenGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.012, 0.09, 4));
  const budPetalGeo = trackGeo(new THREE.SphereGeometry(0.055, 6, 5));
  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.028, 0.18, 5));
  const reedStemGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.036, 0.85, 5));
  const reedBladeGeo = trackGeo(new THREE.PlaneGeometry(0.08, 0.58));
  reedBladeGeo.translate(0, 0.29, 0);
  const cattailGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.24, 6));
  const fallingDewGeo = trackGeo(new THREE.SphereGeometry(0.038, 6, 5));
  const striderThoraxGeo = trackGeo(new THREE.CapsuleGeometry(0.032, 0.12, 4, 6));
  const striderSegGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.005, 1, 4));
  const dimpleGeo = trackGeo(new THREE.RingGeometry(0.015, 0.042, 8));

  const causticsMat = trackMat(createCausticsMaterial());
  const bobbingPlants = [];
  const waterControllers = [];
  const duckweedEntries = [];
  const dragonflyPerches = [];

  // Helper: veined lily pad with glistening surface dewdrops
  function buildDetailedLilyPad(scale, seed) {
    const g = new THREE.Group();
    const pad = new THREE.Mesh(lilyPadGeo, seed % 2 === 0 ? lilyPadMat : lilyPadAltMat);
    pad.rotation.x = -Math.PI / 2;
    pad.receiveShadow = true;
    g.add(pad);

    // Subtle slightly raised outer rim edge
    const rim = new THREE.Mesh(lilyRimGeo, lilyPadAltMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.007;
    g.add(rim);

    // 7–8 radiating leaf veins from center stem notch
    const veinCount = 8;
    for (let v = 0; v < veinCount; v++) {
      const a = 0.34 + (v / (veinCount - 1)) * (Math.PI * 1.62);
      const vein = new THREE.Mesh(veinGeo, lilyVeinMat);
      vein.position.set(Math.cos(a) * 0.2, 0.008, -Math.sin(a) * 0.2);
      vein.rotation.y = a;
      vein.scale.set(0.95 + (v % 2) * 0.12, 1, 0.85);
      g.add(vein);
    }

    // Center vein hub
    const hub = new THREE.Mesh(dewDotGeo, lilyVeinMat);
    hub.position.y = 0.01;
    hub.scale.set(2.4, 0.7, 2.4);
    g.add(hub);

    // 1–2 glistening surface dewdrops resting on the pad!
    const dewdrops = [];
    const dropCount = scale > 0.85 ? 2 : 1;
    for (let d = 0; d < dropCount; d++) {
      const da = 0.9 + d * 2.1 + (seed % 3) * 0.55;
      const dr = 0.14 + d * 0.1;
      const dg = new THREE.Group();
      const bead = new THREE.Mesh(dewGeo, dewDropMat);
      bead.scale.set(1.05, 0.68, 1.05);
      const glint = new THREE.Mesh(dewDotGeo, dewSpecMat);
      glint.position.set(-0.012, 0.022, 0.012);
      dg.add(bead, glint);
      const bx = Math.cos(da) * dr;
      const bz = -Math.sin(da) * dr;
      dg.position.set(bx, 0.024, bz);
      dg.scale.setScalar(d === 0 ? 1.0 : 0.72);
      g.add(dg);
      dewdrops.push({ obj: dg, bx, bz, phase: seed * 1.7 + d * 2.3 });
    }

    g.scale.setScalar(scale);
    return { group: g, dewdrops };
  }

  // Helper: multi-layered lotus/water-lily blossom with glowing golden stamens
  function buildWaterLilyBloom(isPink, scale = 1) {
    const g = new THREE.Group();
    const outerMat = isPink ? petalPinkOuterMat : petalCreamOuterMat;
    const innerMat = isPink ? petalPinkInnerMat : petalCreamInnerMat;

    // Green calyx sepals underneath
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const sep = new THREE.Mesh(petalGeo, calyxMat);
      sep.rotation.order = "YXZ";
      sep.rotation.y = ang;
      sep.rotation.x = 1.24;
      sep.scale.set(0.95, 0.85, 0.45);
      sep.position.y = 0.015;
      g.add(sep);
    }
    // Outer tier (8 wide petals)
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const p = new THREE.Mesh(petalGeo, outerMat);
      p.rotation.order = "YXZ";
      p.rotation.y = ang;
      p.rotation.x = 0.98;
      p.scale.set(1.05, 1.08, 0.48);
      p.position.y = 0.03;
      p.castShadow = true;
      g.add(p);
    }
    // Mid tier (6 overlapping petals)
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.35;
      const p = new THREE.Mesh(petalGeo, innerMat);
      p.rotation.order = "YXZ";
      p.rotation.y = ang;
      p.rotation.x = 0.58;
      p.scale.set(0.88, 0.92, 0.46);
      p.position.y = 0.042;
      g.add(p);
    }
    // Inner crown (5 upright petals)
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2 + 0.15;
      const p = new THREE.Mesh(petalGeo, innerMat);
      p.rotation.order = "YXZ";
      p.rotation.y = ang;
      p.rotation.x = 0.28;
      p.scale.set(0.68, 0.72, 0.44);
      p.position.y = 0.05;
      g.add(p);
    }
    // Golden stamen cluster in center
    const core = new THREE.Mesh(pebbleGeo, stamenMat);
    core.scale.set(0.052, 0.04, 0.052);
    core.position.y = 0.075;
    g.add(core);
    for (let t = 0; t < 6; t++) {
      const ang = (t / 6) * Math.PI * 2;
      const st = new THREE.Mesh(stamenGeo, stamenMat);
      st.position.set(Math.cos(ang) * 0.045, 0.095, Math.sin(ang) * 0.045);
      st.rotation.z = -Math.cos(ang) * 0.26;
      st.rotation.x = Math.sin(ang) * 0.26;
      g.add(st);
    }

    g.scale.setScalar(scale);
    return g;
  }

  // Helper: closed teardrop water-lily bud rising on a short stalk
  function buildWaterLilyBud(isPink, scale = 1) {
    const g = new THREE.Group();
    const stalk = new THREE.Mesh(stemGeo, calyxMat);
    stalk.position.y = 0.04;
    g.add(stalk);

    const bud = new THREE.Mesh(budPetalGeo, isPink ? petalPinkOuterMat : petalCreamOuterMat);
    bud.scale.set(0.85, 1.85, 0.85);
    bud.position.y = 0.17;
    bud.castShadow = true;
    g.add(bud);

    for (let s = 0; s < 4; s++) {
      const ang = (s / 4) * Math.PI * 2;
      const sep = new THREE.Mesh(petalGeo, calyxMat);
      sep.rotation.order = "YXZ";
      sep.rotation.y = ang;
      sep.rotation.x = 0.22;
      sep.scale.set(0.62, 0.68, 0.4);
      sep.position.y = 0.08;
      g.add(sep);
    }
    g.scale.setScalar(scale);
    return g;
  }

  // Helper: build an animated low-poly Water Strider (Gọng Vó) with 4 long splayed legs & water dimples!
  function buildWaterStrider() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(striderThoraxGeo, striderBodyMat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.068;
    g.add(body);

    const legConfigs = [
      // Mid rowing legs (pivot animates during burst stride!)
      { side: -1, zOff: 0.01, yaw: 0.22, len1: 0.19, len2: 0.21, isRow: true },
      { side: 1, zOff: 0.01, yaw: -0.22, len1: 0.19, len2: 0.21, isRow: true },
      // Hind steering legs
      { side: -1, zOff: -0.05, yaw: 0.88, len1: 0.17, len2: 0.21, isRow: false },
      { side: 1, zOff: -0.05, yaw: -0.88, len1: 0.17, len2: 0.21, isRow: false }
    ];
    const rowLegs = [];
    for (const cfg of legConfigs) {
      const pivot = new THREE.Group();
      pivot.position.set(cfg.side * 0.022, 0.062, cfg.zOff);
      pivot.rotation.y = cfg.yaw;
      const femur = new THREE.Mesh(striderSegGeo, striderLegMat);
      femur.scale.set(1, cfg.len1, 1);
      femur.position.set(cfg.side * cfg.len1 * 0.46, 0.016, 0);
      femur.rotation.z = -cfg.side * 1.38;
      pivot.add(femur);

      const tibia = new THREE.Mesh(striderSegGeo, striderLegMat);
      tibia.scale.set(0.85, cfg.len2, 0.85);
      tibia.position.set(cfg.side * (cfg.len1 * 0.9 + cfg.len2 * 0.36), -0.028, 0);
      tibia.rotation.z = -cfg.side * 1.12;
      pivot.add(tibia);

      // Tiny bright water-surface meniscus dimple right under foot tip!
      const footX = cfg.side * (cfg.len1 * 0.9 + cfg.len2 * 0.72);
      const dimple = new THREE.Mesh(dimpleGeo, dimpleMat);
      dimple.rotation.x = -Math.PI / 2;
      dimple.position.set(footX, -0.052, 0);
      pivot.add(dimple);

      g.add(pivot);
      if (cfg.isRow) rowLegs.push({ pivot, baseYaw: cfg.yaw, side: cfg.side });
    }

    // Tiny folded forelegs
    for (const side of [-1, 1]) {
      const fore = new THREE.Mesh(striderSegGeo, striderLegMat);
      fore.scale.set(0.8, 0.08, 0.8);
      fore.position.set(side * 0.028, 0.055, 0.085);
      fore.rotation.x = 0.8;
      fore.rotation.z = -side * 0.35;
      g.add(fore);
    }
    return { group: g, rowLegs };
  }

  // Helper: build a vibrant Mini Dragonfly (Chuồn Chuồn Mini) with 4 translucent fluttering wings!
  function buildMiniDragonfly(bodyHex, accentHex) {
    const g = new THREE.Group();
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: bodyHex, flatShading: true, roughness: 0.36, metalness: 0.25 }));
    const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: accentHex, flatShading: true, roughness: 0.42 }));
    const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.14, metalness: 0.4 }));
    const wingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe6f8ff,
        emissive: 0xbae6fd,
        emissiveIntensity: 0.16,
        roughness: 0.12,
        metalness: 0.2,
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide
      })
    );

    // Thorax & bulbous dragonfly head + compound eyes
    const thorax = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.068, 0)), bodyMat);
    thorax.scale.set(0.9, 0.88, 1.35);
    g.add(thorax);

    const head = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.052, 0)), accentMat);
    head.position.set(0, 0.008, 0.105);
    g.add(head);

    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.032, 6, 5));
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * 0.036, 0.014, 0.12);
      g.add(eye);
    }

    // Slender segmented tail (5 tapered segments)
    const segGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.019, 0.078, 5));
    for (let s = 0; s < 5; s++) {
      const seg = new THREE.Mesh(segGeo, s % 2 === 0 ? bodyMat : accentMat);
      seg.rotation.x = Math.PI / 2;
      seg.position.set(0, -0.004 * s, -0.085 - s * 0.072);
      const t = 1 - s * 0.11;
      seg.scale.set(t, 1, t);
      g.add(seg);
    }

    // 4 delicate translucent wings hinged at thorax
    const wingGeo = trackGeo(new THREE.PlaneGeometry(0.32, 0.082));
    wingGeo.translate(0.16, 0, 0);
    const wings = [];
    for (const side of [-1, 1]) {
      for (const pair of [0, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.04, 0.032, 0.035 - pair * 0.058);
        const w = new THREE.Mesh(wingGeo, wingMat);
        w.rotation.x = -Math.PI / 2;
        if (side < 0) w.scale.x = -1;
        w.scale.y = pair === 0 ? 1.0 : 0.88;
        pivot.rotation.y = side * (pair === 0 ? -0.14 : 0.16);
        pivot.add(w);
        g.add(pivot);
        wings.push({ pivot, side, pair });
      }
    }

    g.scale.setScalar(1.38);
    return { group: g, wings };
  }

  // =========================================================================
  // BUILD EACH OF THE 3 ORGANIC RAIN-PUDDLES
  // =========================================================================
  TERRAIN_PUDDLES.forEach((p, pIdx) => {
    const pg = new THREE.Group();
    pg.name = p.id;
    pg.position.set(p.x, WATER_LEVEL, p.z);
    pg.rotation.y = p.rot;

    // 1) Glossy wet-mud shoreline skirt hugging expanded organic lake outline
    const mudMesh = new THREE.Mesh(trackGeo(createWetMudRimGeometry(p, 5, 68)), wetMudMat);
    mudMesh.receiveShadow = true;
    mudMesh.renderOrder = 0;
    pg.add(mudMesh);

    // 2) Animated underwater sun caustics shimmering across the 3-tier sculpted lake bed
    const causticsMesh = new THREE.Mesh(trackGeo(createOrganicBedGeometry(p, 18, 56)), causticsMat);
    causticsMesh.renderOrder = 1;
    pg.add(causticsMesh);

    // 3) Moss-topped stepping stones anchored solidly into the sloping lakebed near banks
    const stones = getPuddleSteppingStones(p);
    stones.forEach((st, sIdx) => {
      const sg = new THREE.Group();
      const bedY = getTerrainHeight(st.x, st.z);
      const stoneTop = st.h * 0.85;
      const stoneBottom = Math.min(-0.22, bedY - WATER_LEVEL - 0.16);
      const pillarH = Math.max(0.36, stoneTop - stoneBottom);
      const rock = new THREE.Mesh(stepStoneGeo, sIdx % 2 === 0 ? stoneWetMat : stoneWetDarkMat);
      rock.scale.set(st.r, pillarH / 0.36, st.r * (0.86 + hash2(pIdx, sIdx, 610) * 0.24));
      rock.rotation.y = st.angle + sIdx * 0.7;
      rock.position.y = (stoneTop + stoneBottom) * 0.5;
      rock.castShadow = true;
      rock.receiveShadow = true;
      sg.add(rock);

      // Soft moss cap tuft hugging one side of the stepping stone
      const moss = new THREE.Mesh(mossPuffGeo, sIdx % 2 === 0 ? mossCapMat : mossDarkMat);
      moss.scale.set(st.r * 0.56, 0.036, st.r * 0.44);
      moss.position.set(st.r * 0.14, stoneTop, -st.r * 0.08);
      moss.receiveShadow = true;
      sg.add(moss);

      sg.position.set(st.lx, 0, st.lz);
      pg.add(sg);
    });

    // 4) 3D Rippled Custom-Shader Water Surface (3-tier depth + 12-actor bow waves, Kelvin wakes & foam!)
    const waterMat = trackMat(createPuddleWaterMaterial({ sunDirection, stones }));
    const waterMesh = new THREE.Mesh(trackGeo(createOrganicWaterGeometry(p, 26, 68)), waterMat);
    waterMesh.renderOrder = 2;
    pg.add(waterMesh);

    // Helper to trigger a live ripple ring in this puddle's shader uniform buffer
    let dropCursor = 0;
    function emitLocalRipple(lx, lz, strength = 1.0) {
      const arr = waterMat.uniforms.uDrops.value;
      arr[dropCursor].set(lx, lz, 0.0, strength);
      dropCursor = (dropCursor + 1) % arr.length;
    }

    // 5) Wet glossy pebbles scattered naturally along the expanded wet mud edge
    for (let k = 0; k < 26; k++) {
      const ang = (k / 26) * Math.PI * 2 + hash2(pIdx, k, 301) * 0.28;
      const radial = 0.94 + hash2(pIdx, k, 302) * 0.14;
      const { lx, lz } = getPuddleLocalPoint(p, ang, radial);
      const { x: wx, z: wz } = getPuddleWorldPoint(p, ang, radial);
      const peb = new THREE.Mesh(pebbleGeo, k % 2 === 0 ? stoneWetDarkMat : stoneWetMat);
      const s = 0.11 + hash2(pIdx, k, 304) * 0.18;
      peb.position.set(lx, getTerrainHeight(wx, wz) - WATER_LEVEL + s * 0.22, lz);
      peb.scale.set(s * 1.32, s * 0.52, s);
      peb.rotation.y = ang + k;
      peb.castShadow = true;
      peb.receiveShadow = true;
      pg.add(peb);
    }

    // 6) Multi-size Veined Lily Pads + Lotus Blooms arranged along the shallow turquoise shelf (framing deep dark center!)
    const padClusters = pIdx === 0
      ? [
          { ang: -0.38, rad: 0.74, sc: 1.24, bloom: "pink" },
          { ang: -0.62, rad: 0.83, sc: 0.9, bud: "pink" },
          { ang: -0.14, rad: 0.8, sc: 0.74 },
          { ang: 2.52, rad: 0.75, sc: 1.18, bloom: "cream" },
          { ang: 2.82, rad: 0.84, sc: 0.86, bud: "cream" },
          { ang: 2.26, rad: 0.82, sc: 0.72 },
          { ang: 1.48, rad: 0.78, sc: 1.05, bloom: "pink" },
          { ang: 1.72, rad: 0.85, sc: 0.78, bud: "cream" }
        ]
      : [
          { ang: 0.95 + pIdx * 0.4, rad: 0.73, sc: 1.16, bloom: pIdx === 1 ? "pink" : "cream" },
          { ang: 1.32 + pIdx * 0.4, rad: 0.83, sc: 0.84, bud: pIdx === 1 ? "cream" : "pink" },
          { ang: 0.62 + pIdx * 0.4, rad: 0.8, sc: 0.68 },
          { ang: -2.05 + pIdx * 0.3, rad: 0.75, sc: 1.08, bloom: pIdx === 1 ? "cream" : "pink" },
          { ang: -1.72 + pIdx * 0.3, rad: 0.84, sc: 0.78, bud: pIdx === 1 ? "pink" : "cream" },
          { ang: -0.82 + pIdx * 0.35, rad: 0.8, sc: 0.92, bloom: "pink" }
        ];

    padClusters.forEach((cfg, cIdx) => {
      const { lx, lz } = getPuddleLocalPoint(p, cfg.ang, cfg.rad);
      const { group: padGroup, dewdrops } = buildDetailedLilyPad(cfg.sc, pIdx * 11 + cIdx);
      padGroup.position.set(lx, 0.018, lz);
      padGroup.rotation.y = cfg.ang + cIdx * 1.1;
      pg.add(padGroup);
      bobbingPlants.push({
        obj: padGroup,
        baseY: 0.018,
        phase: pIdx * 2.1 + cIdx * 1.3,
        amp: 0.0085,
        dewdrops
      });

      if (cfg.bloom) {
        const bloom = buildWaterLilyBloom(cfg.bloom === "pink", 0.92 + (cIdx % 2) * 0.14);
        bloom.position.set(lx + Math.cos(cfg.ang) * 0.08, 0.025, lz + Math.sin(cfg.ang) * 0.08);
        pg.add(bloom);
        bobbingPlants.push({ obj: bloom, baseY: 0.025, phase: pIdx * 2.1 + cIdx * 1.3, amp: 0.0085 });
        const { x: wx, z: wz } = getPuddleWorldPoint(p, cfg.ang, cfg.rad);
        dragonflyPerches.push(new THREE.Vector3(wx, WATER_LEVEL + 0.24, wz));
      } else if (cfg.bud) {
        const bud = buildWaterLilyBud(cfg.bud === "pink", 0.95);
        bud.position.set(lx + 0.26 * Math.cos(cfg.ang + 0.8), 0.01, lz + 0.26 * Math.sin(cfg.ang + 0.8));
        pg.add(bud);
        bobbingPlants.push({ obj: bud, baseY: 0.01, phase: pIdx * 2.1 + cIdx * 1.3 + 0.5, amp: 0.007 });
      }
    });

    // 7) 6 Lush Tall Cattail Reed Clusters + Submerged Bankside Mangrove Roots per expanded lake
    //    (gives Special Forces authentic riverine hiding spots along the shoreline!)
    const reedAngles = pIdx === 0
      ? [-Math.PI * 0.5, Math.PI * 0.5, Math.PI * 0.08, -Math.PI * 0.88, Math.PI * 0.82, -Math.PI * 0.16]
      : pIdx === 1
        ? [Math.PI * 0.78, -Math.PI * 0.22, Math.PI * 0.24, -Math.PI * 0.65, Math.PI * 0.52, -Math.PI * 0.92]
        : [Math.PI * 0.22, -Math.PI * 0.78, Math.PI * 0.76, -Math.PI * 0.35, Math.PI * 0.48, -Math.PI * 0.08];
    reedAngles.forEach((rAng, rIdx) => {
      const { lx, lz } = getPuddleLocalPoint(p, rAng, 0.95);
      const { x: wx, z: wz } = getPuddleWorldPoint(p, rAng, 0.95);
      const reedGroup = new THREE.Group();
      const stalkCount = 6;
      for (let s = 0; s < stalkCount; s++) {
        const hScale = 1.25 + hash2(pIdx, rIdx * 7 + s, 701) * 0.95; // Tall 1.2m - 2.1m shoreline marsh reeds!
        const ox = (s - 2.5) * 0.14;
        const oz = (s % 2 === 0 ? -1 : 1) * 0.11;
        const stem = new THREE.Mesh(reedStemGeo, reedMat);
        stem.scale.set(1.1, hScale, 1.1);
        stem.position.set(ox, 0.41 * hScale, oz);
        stem.rotation.z = (s - 2.5) * 0.075;
        stem.castShadow = true;
        reedGroup.add(stem);

        // Tall arching sword-shaped marsh reed blade
        const blade = new THREE.Mesh(reedBladeGeo, reedLeafMat);
        blade.position.set(ox, 0.06, oz);
        blade.rotation.y = s * 1.1 + rAng;
        blade.rotation.x = 0.38 + (s % 2) * 0.16;
        blade.scale.set(1.15, 1.15 + (s % 3) * 0.28, 1);
        reedGroup.add(blade);

        if (s === 1 || s === 3 || s === 4) {
          const head = new THREE.Mesh(cattailGeo, cattailMat);
          const topY = 0.78 * hScale;
          head.position.set(ox - Math.sin((s - 2.5) * 0.075) * topY, topY, oz);
          head.rotation.z = (s - 2.5) * 0.075;
          head.castShadow = true;
          reedGroup.add(head);
          if (s === 1) {
            dragonflyPerches.push(new THREE.Vector3(wx, WATER_LEVEL + topY + 0.16, wz));
          }
        }
      }
      reedGroup.position.set(lx, -0.06, lz);
      pg.add(reedGroup);
      swayProps.push({ obj: reedGroup, phase: pIdx * 1.9 + rIdx * 2.5, amp: 0.065 });

      // Submerged / bankside gnarled mangrove roots emerging from muddy shoreline on alternating reed banks!
      if (rIdx % 2 === 0) {
        const rootCluster = new THREE.Group();
        for (let k = 0; k < 3; k++) {
          const rt = new THREE.Mesh(rootGeo, rootBarkMat);
          const ra = rAng + Math.PI + (k - 1) * 0.42;
          rt.position.set(Math.cos(ra) * 0.45, -0.18 + k * 0.06, Math.sin(ra) * 0.45);
          rt.rotation.set(Math.sin(ra) * 0.72, ra, -Math.cos(ra) * 0.72);
          rt.scale.set(1.0 + (k === 1 ? 0.35 : 0), 0.9 + k * 0.18, 1.0);
          rt.castShadow = true;
          rt.receiveShadow = true;
          rootCluster.add(rt);
        }
        rootCluster.position.set(lx, 0.0, lz);
        pg.add(rootCluster);
      }

      // Gather rich duckweed mat hugging this reed bank!
      for (let dw = 0; dw < 22; dw++) {
        const da = rAng + (hash2(pIdx * 3 + rIdx, dw, 801) - 0.5) * 0.62;
        const dr = 0.76 + hash2(pIdx * 3 + rIdx, dw, 802) * 0.18;
        const { x: dx, z: dz } = getPuddleWorldPoint(p, da, dr);
        duckweedEntries.push({
          x: dx,
          z: dz,
          scale: 0.045 + hash2(pIdx, dw, 803) * 0.06,
          rot: hash2(pIdx, dw, 804) * Math.PI * 2,
          phase: hash2(pIdx, dw, 805) * Math.PI * 2,
          colorIdx: dw % 4
        });
      }
    });

    // Extra duckweed clusters drifting near stepping stones
    stones.forEach((st, sIdx) => {
      for (let dw = 0; dw < 10; dw++) {
        const ang = hash2(pIdx * 5 + sIdx, dw, 811) * Math.PI * 2;
        const dist = st.r + 0.12 + hash2(pIdx * 5 + sIdx, dw, 812) * 0.42;
        const tx = st.x + Math.cos(ang) * dist;
        const tz = st.z + Math.sin(ang) * dist;
        duckweedEntries.push({
          x: tx,
          z: tz,
          scale: 0.042 + hash2(sIdx, dw, 813) * 0.052,
          rot: ang,
          phase: hash2(sIdx, dw, 814) * Math.PI * 2,
          colorIdx: (dw + sIdx) % 4
        });
      }
    });

    // 8) Random falling sky dewdrops creating live ripple rings on impact!
    const dewMesh = new THREE.Mesh(fallingDewGeo, dewDropMat);
    dewMesh.scale.set(0.75, 1.65, 0.75);
    dewMesh.visible = false;
    pg.add(dewMesh);
    const dewState = {
      mesh: dewMesh,
      timer: 0.6 + pIdx * 0.85,
      falling: false,
      lx: 0,
      lz: 0,
      y: 3.5,
      vy: 0
    };

    // 9) 3 Living Water Striders (Gọng Vó) gliding across each expanded lake!
    const striders = [];
    for (let stIdx = 0; stIdx < 3; stIdx++) {
      const built = buildWaterStrider();
      const startAng = stIdx * 2.1 + pIdx * 1.1;
      const startPt = getPuddleLocalPoint(p, startAng, 0.38);
      built.group.position.set(startPt.lx, 0.014, startPt.lz);
      const yaw = startAng + 1.4;
      built.group.rotation.y = yaw;
      pg.add(built.group);
      striders.push({
        group: built.group,
        rowLegs: built.rowLegs,
        lx: startPt.lx,
        lz: startPt.lz,
        vx: 0,
        vz: 0,
        yaw,
        strideTimer: 0.35 + stIdx * 0.75 + pIdx * 0.3,
        rowAnim: 0
      });
    }

    envGroup.add(pg);
    waterControllers.push({ p, waterMat, dewState, striders, stones, emitLocalRipple });
  });

  // =========================================================================
  // SINGLE-DRAW-CALL INSTANCED FLOATING DUCKWEED MATS (Bèo Tấm Nổi)
  // =========================================================================
  const duckweedPalette = [
    new THREE.Color(0x7fd64d),
    new THREE.Color(0x5eb83c),
    new THREE.Color(0x9ce364),
    new THREE.Color(0x4ba134)
  ];
  const duckGeo = trackGeo(new THREE.CircleGeometry(1, 6));
  duckGeo.rotateX(-Math.PI / 2);
  const duckMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.68, flatShading: true }));
  const duckMesh = new THREE.InstancedMesh(duckGeo, duckMat, duckweedEntries.length);
  duckMesh.receiveShadow = true;
  const _dummy = new THREE.Object3D();
  duckweedEntries.forEach((d, i) => {
    _dummy.position.set(d.x, WATER_LEVEL + 0.014, d.z);
    _dummy.rotation.set(0, d.rot, 0);
    _dummy.scale.set(d.scale * 1.15, 1, d.scale * 0.88);
    _dummy.updateMatrix();
    duckMesh.setMatrixAt(i, _dummy.matrix);
    duckMesh.setColorAt(i, duckweedPalette[d.colorIdx]);
  });
  duckMesh.instanceMatrix.needsUpdate = true;
  if (duckMesh.instanceColor) duckMesh.instanceColor.needsUpdate = true;
  envGroup.add(duckMesh);

  // =========================================================================
  // 3 LIVING MINI DRAGONFLIES (Chuồn Chuồn Mini) PATROLLING & PERCHING!
  // =========================================================================
  const dragonflySpecs = [
    { color: 0x06b6d4, accent: 0x38bdf8, puddleIdx: 0, phase: 0.0 },
    { color: 0xf97316, accent: 0xfbbf24, puddleIdx: 1 % TERRAIN_PUDDLES.length, phase: 2.4 },
    { color: 0x84cc16, accent: 0xbef264, puddleIdx: 2 % TERRAIN_PUDDLES.length, phase: 4.5 }
  ].slice(0, Math.max(1, Math.min(3, TERRAIN_PUDDLES.length + 1)));
  const dragonflies = dragonflySpecs.map((spec, idx) => {
    const built = buildMiniDragonfly(spec.color, spec.accent);
    const home = TERRAIN_PUDDLES[spec.puddleIdx];
    const startPos = new THREE.Vector3(home.x + (idx === 0 ? -1.4 : 1.2), 1.35, home.z);
    built.group.position.copy(startPos);
    envGroup.add(built.group);
    return {
      group: built.group,
      wings: built.wings,
      pos: startPos,
      vel: new THREE.Vector3(0.8, 0, 0.4),
      state: "patrol",
      stateTimer: 2.8 + idx * 1.8,
      puddleIdx: spec.puddleIdx,
      orbitAngle: spec.phase,
      targetPerch: null,
      perchYaw: 0,
      phase: spec.phase
    };
  });

  // =========================================================================
  // FRAME UPDATE ANIMATOR (driven smoothly by environment.update(dt))
  // =========================================================================
  const _tmpTarget = new THREE.Vector3();
  const _tmpDelta = new THREE.Vector3();
  let totalTime = 0;

  waterAnimators.push((dt) => {
    totalTime += dt;
    causticsMat.uniforms.uTime.value = totalTime;

    // 1) Update each puddle's water shader, ripple ages, falling dewdrops & gliding water striders
    for (let c = 0; c < waterControllers.length; c++) {
      const ctrl = waterControllers[c];
      ctrl.waterMat.uniforms.uTime.value = totalTime;

      // Advance live ripple ages inside shader uniform buffer
      const drops = ctrl.waterMat.uniforms.uDrops.value;
      for (let d = 0; d < drops.length; d++) {
        if (drops[d].w > 0.01) {
          drops[d].z += dt;
          if (drops[d].z > 1.9) drops[d].w = 0;
        }
      }

      // Falling sky dewdrops -> trigger organic ripple ring on water contact
      const ds = ctrl.dewState;
      if (!ds.falling) {
        ds.timer -= dt;
        if (ds.timer <= 0) {
          const ang = Math.random() * Math.PI * 2;
          const rad = 0.12 + Math.random() * 0.62;
          const pt = getPuddleLocalPoint(ctrl.p, ang, rad);
          ds.lx = pt.lx;
          ds.lz = pt.lz;
          ds.y = 2.8 + Math.random() * 1.8;
          ds.vy = 0.8;
          ds.falling = true;
          ds.mesh.position.set(ds.lx, ds.y, ds.lz);
          ds.mesh.visible = true;
        }
      } else {
        ds.vy += 12.5 * dt;
        ds.y -= ds.vy * dt;
        ds.mesh.position.y = ds.y;
        if (ds.y <= 0.01) {
          ds.falling = false;
          ds.mesh.visible = false;
          ds.timer = 1.15 + Math.random() * 1.9;
          ctrl.emitLocalRipple(ds.lx, ds.lz, 0.95);
        }
      }

      // Water Striders (Gọng Vó) stride-glide-pause physics + rowing leg kicks!
      for (let s = 0; s < ctrl.striders.length; s++) {
        const st = ctrl.striders[s];
        st.strideTimer -= dt;
        if (st.strideTimer <= 0) {
          // Turn softly inward whenever nearing puddle shoreline
          const normR = Math.hypot(st.lx / ctrl.p.rx, st.lz / ctrl.p.rz);
          if (normR > 0.64) {
            const toCenter = Math.atan2(-st.lx, -st.lz);
            st.yaw = toCenter + (Math.random() - 0.5) * 0.95;
          } else {
            st.yaw += (Math.random() - 0.5) * 1.35;
          }
          const burst = 1.45 + Math.random() * 0.85;
          st.vx = Math.sin(st.yaw) * burst;
          st.vz = Math.cos(st.yaw) * burst;
          st.strideTimer = 0.72 + Math.random() * 0.95;
          st.rowAnim = 1.0;
          ctrl.emitLocalRipple(st.lx, st.lz, 0.58);
        }

        // Smooth surface tension glide drag
        st.lx += st.vx * dt;
        st.lz += st.vz * dt;
        const drag = Math.exp(-3.1 * dt);
        st.vx *= drag;
        st.vz *= drag;

        // Keep comfortably inside puddle & nudge gently past stepping stones
        const rNorm = Math.hypot(st.lx / (ctrl.p.rx * 0.78), st.lz / (ctrl.p.rz * 0.78));
        if (rNorm > 1) {
          st.lx /= rNorm;
          st.lz /= rNorm;
          st.vx *= -0.45;
          st.vz *= -0.45;
        }
        for (let k = 0; k < ctrl.stones.length; k++) {
          const rock = ctrl.stones[k];
          const dx = st.lx - rock.lx;
          const dz = st.lz - rock.lz;
          const d = Math.hypot(dx, dz);
          const minD = rock.r + 0.34;
          if (d < minD && d > 1e-4) {
            st.lx = rock.lx + (dx / d) * minD;
            st.lz = rock.lz + (dz / d) * minD;
          }
        }

        st.group.position.set(st.lx, 0.015 + Math.sin(totalTime * 3.0 + s * 2.1 + c) * 0.004, st.lz);
        st.group.rotation.y = st.yaw;

        // Animate mid rowing legs sweeping back during each stride kick
        st.rowAnim = Math.max(0, st.rowAnim - dt * 3.8);
        const sweep = Math.sin(st.rowAnim * Math.PI) * 0.65;
        for (const rl of st.rowLegs) {
          rl.pivot.rotation.y = rl.baseYaw + rl.side * sweep;
        }
      }
    }

    // 2) Gentle bobbing of veined lily pads, shimmering surface dewdrops & lotus blooms
    for (let i = 0; i < bobbingPlants.length; i++) {
      const bp = bobbingPlants[i];
      const wave = Math.sin(totalTime * 1.9 + bp.phase);
      bp.obj.position.y = bp.baseY + wave * bp.amp;
      bp.obj.rotation.x = Math.cos(totalTime * 1.45 + bp.phase) * 0.025;
      if (bp.dewdrops) {
        for (const dd of bp.dewdrops) {
          dd.obj.position.x = dd.bx + Math.sin(totalTime * 2.1 + dd.phase) * 0.008;
          dd.obj.position.z = dd.bz + Math.cos(totalTime * 1.8 + dd.phase) * 0.008;
        }
      }
    }

    // 3) Subtle collective breathing on floating duckweed mats
    duckMesh.position.y = Math.sin(totalTime * 2.1) * 0.005;

    // 4) Mini Dragonflies patrolling above puddles & perching on cattails / lotus blooms!
    for (let i = 0; i < dragonflies.length; i++) {
      const df = dragonflies[i];
      df.stateTimer -= dt;

      let wingAmp = 0.56;
      let wingFreq = 44;

      if (df.state === "patrol") {
        const home = TERRAIN_PUDDLES[df.puddleIdx];
        df.orbitAngle += dt * (0.72 + i * 0.14);
        _tmpTarget.set(
          home.x + Math.cos(df.orbitAngle) * home.rx * 0.62,
          1.12 + Math.sin(df.orbitAngle * 2.1 + df.phase) * 0.34,
          home.z + Math.sin(df.orbitAngle * 1.35) * home.rz * 0.68
        );
        _tmpDelta.subVectors(_tmpTarget, df.pos);
        df.vel.lerp(_tmpDelta.multiplyScalar(2.4), Math.min(1, dt * 4.5));
        df.pos.addScaledVector(df.vel, dt);

        if (df.vel.lengthSq() > 0.01) {
          const targetYaw = Math.atan2(df.vel.x, df.vel.z);
          df.group.rotation.y = targetYaw;
          df.group.rotation.x = THREE.MathUtils.clamp(-df.vel.y * 0.18, -0.28, 0.28);
          df.group.rotation.z = Math.sin(df.orbitAngle * 2.0) * 0.16;
        }

        if (df.stateTimer <= 0 && dragonflyPerches.length > 0) {
          // Pick a cattail tip or water-lily blossom to land on!
          df.targetPerch = dragonflyPerches[Math.floor(Math.random() * dragonflyPerches.length)];
          df.state = "approach";
          df.stateTimer = 4.5;
        }
      } else if (df.state === "approach" && df.targetPerch) {
        _tmpDelta.subVectors(df.targetPerch, df.pos);
        const dist = _tmpDelta.length();
        if (dist < 0.08 || df.stateTimer <= 0) {
          df.pos.copy(df.targetPerch);
          df.vel.set(0, 0, 0);
          df.perchYaw = df.group.rotation.y;
          df.state = "perched";
          df.stateTimer = 2.6 + Math.random() * 2.2;
        } else {
          const spd = Math.min(3.8, Math.max(0.75, dist * 1.85));
          df.vel.copy(_tmpDelta).normalize().multiplyScalar(spd);
          df.pos.addScaledVector(df.vel, dt);
          df.group.rotation.y = Math.atan2(df.vel.x, df.vel.z);
          df.group.rotation.x = 0.18;
          df.group.rotation.z *= Math.exp(-6 * dt);
        }
      } else if (df.state === "perched") {
        // Rest serenely on cattail or lotus bloom with occasional wing twitch!
        wingAmp = Math.sin(totalTime * 1.7 + df.phase) > 0.92 ? 0.18 : 0.025;
        wingFreq = 16;
        df.group.rotation.y = df.perchYaw + Math.sin(totalTime * 0.9 + df.phase) * 0.08;
        df.group.rotation.x = -0.14;
        df.group.rotation.z = 0;
        if (df.stateTimer <= 0) {
          df.puddleIdx = (df.puddleIdx + 1 + Math.floor(Math.random() * 2)) % TERRAIN_PUDDLES.length;
          df.state = "patrol";
          df.stateTimer = 4.2 + Math.random() * 3.2;
          df.vel.set(0, 1.4, 0);
        }
      }

      df.group.position.copy(df.pos);
      for (const w of df.wings) {
        const phaseOffset = w.pair * 0.9;
        w.pivot.rotation.z = w.side * (0.08 + Math.sin(totalTime * wingFreq + phaseOffset + df.phase) * wingAmp);
      }
    }
  });

  // Live bridge: feed wading/swimming/drowning insects directly into each pond's GLSL water shader!
  function updateWaterActors(units = []) {
    for (let c = 0; c < waterControllers.length; c++) {
      const ctrl = waterControllers[c];
      const p = ctrl.p;
      const actors = ctrl.waterMat.uniforms.uActors.value;
      const dirs = ctrl.waterMat.uniforms.uActorDirs.value;
      let count = 0;
      const cosR = Math.cos(p.rot);
      const sinR = Math.sin(p.rot);

      for (let i = 0; i < units.length && count < actors.length; i++) {
        const u = units[i];
        if (!u || (!u.alive && !u.drownedDeath)) continue;
        // Skip flying units hovering safely above the water
        if (u.model?.hoverHeight && u.rootTimer <= 0 && !u.flipAir && !u.flipTimer && !u.isDrowning) continue;
        const ux = u.group.position.x;
        const uz = u.group.position.z;
        const uy = u.group.position.y;
        if (uy > WATER_LEVEL + 0.32) continue;

        const w = getWaterInfo(ux, uz);
        if (!w.inWater || w.puddle.id !== p.id) continue;

        const { lx, lz } = worldToPuddleLocal(p, ux, uz);
        const mode = u.isDrowning || u.drownedDeath ? 3.0 : u.isSwimming ? 2.0 : 1.0;
        const dirWx = u.waterDirX ?? Math.sin(u.group.rotation.y);
        const dirWz = u.waterDirZ ?? Math.cos(u.group.rotation.y);
        const dirLx = dirWx * cosR - dirWz * sinR;
        const dirLz = dirWx * sinR + dirWz * cosR;
        const speedFac = THREE.MathUtils.clamp((u.waterMoveSpeed || 0) / 3.2, 0, 1.35);

        actors[count].set(lx, lz, u.definition.radius, mode);
        dirs[count].set(dirLx, dirLz, speedFac, u.phase || 0);
        count++;
      }

      for (let k = count; k < actors.length; k++) {
        actors[k].set(999, 999, 0, 0);
        dirs[k].set(0, 1, 0, 0);
      }
    }
  }

  function triggerWaterRipple(x, z, strength = 1.15) {
    const w = getWaterInfo(x, z);
    if (!w.inWater || !w.puddle) return;
    for (let c = 0; c < waterControllers.length; c++) {
      const ctrl = waterControllers[c];
      if (ctrl.p.id === w.puddle.id) {
        const { lx, lz } = worldToPuddleLocal(ctrl.p, x, z);
        ctrl.emitLocalRipple(lx, lz, strength);
        return;
      }
    }
  }

  return { updateWaterActors, triggerWaterRipple };
}
