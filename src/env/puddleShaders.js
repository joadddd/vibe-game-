import * as THREE from "three";
import {
  WATER_LEVEL,
  getTerrainHeight,
  getPuddleLocalPoint,
  getPuddleWorldPoint
} from "../terrain.js";

// Procedural organic geometries & GLSL shaders for 3 vast 3-tier Deep Lakes on the 88x52 map:
// - 3-tier depth palette: crystal turquoise shore -> deep navy mid-shelf -> abyssal ocean trench
// - Up to 12 live aquatic actors per lake driving real 3D bow-wave heave, double-crest Kelvin V-wakes,
//   turbulent stern foam trails, Centipede water-snake S-waves, drowning thrash rings & clinging body foam!
// - Up to 6 moss-topped stepping stones & 8 live impact/dewdrop ripple rings per lake.

export function createOrganicWaterGeometry(p, radialSegs = 26, thetaSegs = 68) {
  const geo = new THREE.BufferGeometry();
  const vertCount = 1 + radialSegs * thetaSegs;
  const positions = new Float32Array(vertCount * 3);
  const radials = new Float32Array(vertCount);
  const angles = new Float32Array(vertCount);

  positions[0] = 0;
  positions[1] = 0;
  positions[2] = 0;
  radials[0] = 0;
  angles[0] = 0;

  let v = 1;
  for (let r = 1; r <= radialSegs; r++) {
    const frac = Math.pow(r / radialSegs, 0.9) * 1.02;
    for (let t = 0; t < thetaSegs; t++) {
      const ang = (t / thetaSegs) * Math.PI * 2;
      const { lx, lz } = getPuddleLocalPoint(p, ang, frac);
      positions[v * 3] = lx;
      positions[v * 3 + 1] = 0;
      positions[v * 3 + 2] = lz;
      radials[v] = frac;
      angles[v] = ang;
      v++;
    }
  }

  const indices = [];
  for (let t = 0; t < thetaSegs; t++) {
    const next = (t + 1) % thetaSegs;
    indices.push(0, 1 + next, 1 + t);
  }
  for (let r = 1; r < radialSegs; r++) {
    const rowA = 1 + (r - 1) * thetaSegs;
    const rowB = 1 + r * thetaSegs;
    for (let t = 0; t < thetaSegs; t++) {
      const next = (t + 1) % thetaSegs;
      const a0 = rowA + t;
      const a1 = rowA + next;
      const b0 = rowB + t;
      const b1 = rowB + next;
      indices.push(a0, a1, b1);
      indices.push(a0, b1, b0);
    }
  }

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aRadial", new THREE.BufferAttribute(radials, 1));
  geo.setAttribute("aAngle", new THREE.BufferAttribute(angles, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createOrganicBedGeometry(p, radialSegs = 18, thetaSegs = 56) {
  const geo = new THREE.BufferGeometry();
  const vertCount = 1 + radialSegs * thetaSegs;
  const positions = new Float32Array(vertCount * 3);
  const radials = new Float32Array(vertCount);

  const centerH = Math.min(WATER_LEVEL - 0.04, getTerrainHeight(p.x, p.z) + 0.028);
  positions[0] = 0;
  positions[1] = centerH - WATER_LEVEL;
  positions[2] = 0;
  radials[0] = 0;

  let v = 1;
  for (let r = 1; r <= radialSegs; r++) {
    const frac = (r / radialSegs) * 0.96;
    for (let t = 0; t < thetaSegs; t++) {
      const ang = (t / thetaSegs) * Math.PI * 2;
      const { lx, lz } = getPuddleLocalPoint(p, ang, frac);
      const { x, z } = getPuddleWorldPoint(p, ang, frac);
      const bedY = Math.min(WATER_LEVEL - 0.015, getTerrainHeight(x, z) + 0.026);
      positions[v * 3] = lx;
      positions[v * 3 + 1] = bedY - WATER_LEVEL;
      positions[v * 3 + 2] = lz;
      radials[v] = frac;
      v++;
    }
  }

  const indices = [];
  for (let t = 0; t < thetaSegs; t++) {
    const next = (t + 1) % thetaSegs;
    indices.push(0, 1 + next, 1 + t);
  }
  for (let r = 1; r < radialSegs; r++) {
    const rowA = 1 + (r - 1) * thetaSegs;
    const rowB = 1 + r * thetaSegs;
    for (let t = 0; t < thetaSegs; t++) {
      const next = (t + 1) % thetaSegs;
      indices.push(rowA + t, rowA + next, rowB + next);
      indices.push(rowA + t, rowB + next, rowB + t);
    }
  }

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aRadial", new THREE.BufferAttribute(radials, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createWetMudRimGeometry(p, ringSegs = 5, thetaSegs = 68) {
  const geo = new THREE.BufferGeometry();
  const cols = ringSegs + 1;
  const rows = thetaSegs + 1;
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  let v = 0;
  for (let t = 0; t <= thetaSegs; t++) {
    const uAngle = t / thetaSegs;
    const ang = uAngle * Math.PI * 2;
    for (let r = 0; r <= ringSegs; r++) {
      const vFrac = r / ringSegs;
      const radial = 0.88 + vFrac * 0.23;
      const { lx, lz } = getPuddleLocalPoint(p, ang, radial);
      const { x, z } = getPuddleWorldPoint(p, ang, radial);
      const gy = getTerrainHeight(x, z);
      positions[v * 3] = lx;
      positions[v * 3 + 1] = gy - WATER_LEVEL + 0.016;
      positions[v * 3 + 2] = lz;
      uvs[v * 2] = uAngle * 8.0;
      uvs[v * 2 + 1] = vFrac;
      v++;
    }
  }

  const indices = [];
  for (let t = 0; t < thetaSegs; t++) {
    for (let r = 0; r < ringSegs; r++) {
      const a = t * cols + r;
      const b = a + 1;
      const c = (t + 1) * cols + r;
      const d = c + 1;
      indices.push(a, c, d);
      indices.push(a, d, b);
    }
  }

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createWetMudAlphaTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 16, 64);
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0.0, "rgb(75,75,75)");
  grad.addColorStop(0.24, "rgb(235,235,235)");
  grad.addColorStop(0.46, "rgb(175,175,175)");
  grad.addColorStop(0.72, "rgb(68,68,68)");
  grad.addColorStop(1.0, "rgb(0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createPuddleWaterMaterial({ sunDirection, stones = [] }) {
  const stoneUniforms = [];
  for (let i = 0; i < 6; i++) {
    const st = stones[i];
    stoneUniforms.push(st ? new THREE.Vector3(st.lx, st.lz, st.r) : new THREE.Vector3(999, 999, 0));
  }
  const dropUniforms = [];
  for (let i = 0; i < 8; i++) dropUniforms.push(new THREE.Vector4(0, 0, 99, 0));

  // Up to 12 simultaneous wading/swimming/drowning insects per lake driving bow waves,
  // double-crest Kelvin V-wakes, turbulent stern foam trails, Centipede S-waves & body contact foam!
  const actorUniforms = [];
  const actorDirUniforms = [];
  for (let i = 0; i < 12; i++) {
    actorUniforms.push(new THREE.Vector4(999, 999, 0, 0));
    actorDirUniforms.push(new THREE.Vector4(0, 1, 0, 0));
  }

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirection.clone().normalize() },
      uTrenchColor: { value: new THREE.Color(0x021729) },
      uDeepColor: { value: new THREE.Color(0x064873) },
      uMidColor: { value: new THREE.Color(0x1ca2cc) },
      uShallowColor: { value: new THREE.Color(0x7be8f6) },
      uSkyColor: { value: new THREE.Color(0xcff0ff) },
      uCloudColor: { value: new THREE.Color(0xf8fdff) },
      uFoamColor: { value: new THREE.Color(0xf2fdff) },
      uSunColor: { value: new THREE.Color(0xfff9e2) },
      uStones: { value: stoneUniforms },
      uDrops: { value: dropUniforms },
      uActors: { value: actorUniforms },
      uActorDirs: { value: actorDirUniforms }
    },
    vertexShader: `
      uniform float uTime;
      uniform vec4 uActors[12];
      uniform vec4 uActorDirs[12];
      attribute float aRadial;
      attribute float aAngle;
      varying vec3 vWorldPos;
      varying vec2 vLocalXZ;
      varying float vRadial;
      varying float vAngle;

      void main() {
        vec3 pos = position;
        float edgeDamp = smoothstep(1.02, 0.74, aRadial);
        float w1 = sin(pos.x * 1.6 + uTime * 2.1) * cos(pos.z * 1.8 - uTime * 1.6);
        float w2 = sin((pos.x * 0.75 - pos.z * 0.65) * 3.1 + uTime * 2.75);
        float w3 = cos(length(pos.xz) * 2.5 - uTime * 2.2);
        float waveH = (w1 * 0.018 + w2 * 0.01 + w3 * 0.007) * edgeDamp;

        // Live 3D water bow heave & churning wave displacement around wading/swimming/drowning insects!
        for (int i = 0; i < 12; i++) {
          vec4 act = uActors[i];
          if (act.w > 0.5) {
            vec2 toP = pos.xz - act.xy;
            float d = length(toP);
            if (d < act.z + 2.8) {
              vec4 adir = uActorDirs[i];
              float amp = act.w > 2.5 ? 0.044 : (0.024 + adir.z * 0.016);
              float ring = sin(d * 6.0 - uTime * 8.4) * exp(-d * 0.82) * amp;
              // Bow mound pushed upward in front of fast-moving giants!
              float fwd = dot(toP, adir.xy);
              float bow = exp(-pow(d - act.z * 1.05, 2.0) * 5.0) * smoothstep(0.0, act.z * 0.9, fwd) * adir.z * 0.032;
              waveH += (ring + bow) * edgeDamp;
            }
          }
        }

        pos.y += waveH;
        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPos.xyz;
        vLocalXZ = pos.xz;
        vRadial = aRadial;
        vAngle = aAngle;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uTrenchColor;
      uniform vec3 uDeepColor;
      uniform vec3 uMidColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uCloudColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunColor;
      uniform vec3 uStones[6];
      uniform vec4 uDrops[8];
      uniform vec4 uActors[12];
      uniform vec4 uActorDirs[12];

      varying vec3 vWorldPos;
      varying vec2 vLocalXZ;
      varying float vRadial;
      varying float vAngle;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        float edgeMask = 1.0 - smoothstep(0.955, 1.02, vRadial);
        if (edgeMask <= 0.004) discard;

        // 1) Multi-directional animated surface micro-ripples
        vec2 p = vWorldPos.xz;
        float nx = cos(p.x * 2.1 + uTime * 2.2) * 0.072
                 + cos((p.x + p.y * 0.7) * 3.8 - uTime * 3.0) * 0.048
                 + (valueNoise(p * 2.2 + vec2(uTime * 0.45, -uTime * 0.32)) - 0.5) * 0.056;
        float nz = sin(p.y * 2.3 - uTime * 1.9) * 0.072
                 + sin((p.y - p.x * 0.6) * 3.5 + uTime * 2.6) * 0.048
                 + (valueNoise(p * 2.2 + vec2(-uTime * 0.38, uTime * 0.41)) - 0.5) * 0.056;

        // 2) Live impact & dewdrop concentric ripple rings (8 slots)
        float dropRingVis = 0.0;
        for (int i = 0; i < 8; i++) {
          vec4 dp = uDrops[i];
          if (dp.w > 0.01 && dp.z < 2.1) {
            vec2 toP = vLocalXZ - dp.xy;
            float dist = length(toP);
            float radius = 0.08 + dp.z * 1.65;
            float ringDist = dist - radius;
            float fade = (1.0 - smoothstep(0.0, 2.05, dp.z)) * dp.w;
            float crest = exp(-ringDist * ringDist * 34.0) * fade;
            float innerCrest = exp(-(ringDist + 0.24) * (ringDist + 0.24) * 48.0) * fade * 0.58;
            float totalCrest = crest + innerCrest;
            dropRingVis += totalCrest;
            if (dist > 0.005) {
              vec2 dir = toP / dist;
              float slope = -sin(ringDist * 15.0) * totalCrest * 0.28;
              nx += dir.x * slope;
              nz += dir.y * slope;
            }
          }
        }

        // 3) Upgraded Live Aquatic Movement Shader for up to 12 insects:
        //    - Bow wave crest pushed ahead of wading torso
        //    - Double-crest Kelvin V-wake + frothy stern turbulence trail
        //    - Centipede water-snake sinuous S-wave
        //    - Drowning frantic multi-ring thrash & dense collar foam
        float actorFoam = 0.0;
        float wakeHighlight = 0.0;
        float foamNoise = valueNoise(p * 4.8 + vec2(uTime * 0.65, -uTime * 0.5));
        for (int i = 0; i < 12; i++) {
          vec4 act = uActors[i];
          if (act.w > 0.5) {
            vec4 adir = uActorDirs[i];
            vec2 toP = vLocalXZ - act.xy;
            float dist = length(toP);
            float r = max(0.32, act.z);
            float speedFac = adir.z;

            // Clinging organic frothy collar hugging insect body & legs!
            float wobble = sin(uTime * 5.6 + adir.w + atan(toP.y, toP.x) * 5.0) * 0.055 + (foamNoise - 0.5) * 0.09;
            float collar = smoothstep(r + 0.38 + wobble, r + 0.02, dist) * smoothstep(r * 0.32, r * 0.85, dist);
            actorFoam = max(actorFoam, collar * (act.w > 2.5 ? 1.0 : 0.88));

            // Concentric thrash/wade ripples radiating around body
            float thrashAmp = act.w > 2.5 ? 1.1 : (0.38 + speedFac * 0.52);
            if (dist < r + 2.8 && dist > 0.01) {
              float waveFreq = act.w > 2.5 ? 13.5 : 8.8;
              float waveSpd = act.w > 2.5 ? 13.0 : 7.8;
              float decay = exp(-max(0.0, dist - r) * (act.w > 2.5 ? 1.0 : 1.32));
              float ripple = sin(dist * waveFreq - uTime * waveSpd + adir.w) * decay * thrashAmp;
              vec2 rDir = toP / dist;
              nx += rDir.x * ripple * 0.26;
              nz += rDir.y * ripple * 0.26;
              wakeHighlight += max(0.0, ripple) * (act.w > 2.5 ? 0.58 : 0.28);
            }

            // Directional Bow Wave + Double-Crest Kelvin V-Wake + Turbulent Stern Trail!
            if (speedFac > 0.08 && act.w < 2.5) {
              vec2 fwd = normalize(adir.xy + vec2(0.0001, 0.0));
              vec2 right = vec2(-fwd.y, fwd.x);
              float forwardProj = dot(toP, fwd);
              float back = -forwardProj;
              float perpSigned = dot(toP, right);
              float perp = abs(perpSigned);

              // A) Curved foamy Bow Wave pushed in front of insect head/thorax!
              if (forwardProj > 0.0 && dist < r * 1.85) {
                float bowArc = exp(-pow(dist - r * 1.08, 2.0) * 18.0) * smoothstep(0.0, r * 0.65, forwardProj) * speedFac;
                actorFoam = max(actorFoam, bowArc * 0.86);
                wakeHighlight += bowArc * 0.52;
                vec2 bowN = toP / max(0.01, dist);
                nx += bowN.x * bowArc * 0.42;
                nz += bowN.y * bowArc * 0.42;
              }

              // B) Double-crest Kelvin V-wake OR Centipede water-snake S-wave + stern foam ribbon!
              float maxTrail = act.w > 1.5 ? 5.6 : 4.6;
              if (back > -0.15 && back < maxTrail) {
                float backT = clamp(back / maxTrail, 0.0, 1.0);
                float trailFade = (1.0 - backT) * (1.0 - backT * 0.4) * smoothstep(-0.15, 0.28, back) * speedFac;

                if (act.w > 1.5) {
                  // Centipede aquatic snake S-wave wake + shimmering ripples!
                  float sCenter = sin(back * 3.1 - uTime * 9.2 + adir.w) * 0.44;
                  float sDist = abs(perpSigned - sCenter);
                  float sCore = exp(-sDist * sDist * 13.0) * trailFade;
                  float sSide = exp(-pow(abs(sDist - 0.42), 2.0) * 16.0) * trailFade * 0.55;
                  actorFoam = max(actorFoam, (sCore * 0.78 + sSide * 0.45) * (0.72 + foamNoise * 0.35));
                  wakeHighlight += (sCore + sSide) * 0.48;
                  nx += right.x * (perpSigned - sCenter) * sCore * 0.95;
                  nz += right.y * (perpSigned - sCenter) * sCore * 0.95;
                } else {
                  // Outer & inner Kelvin V-wake wave arms!
                  float vSpread1 = r * 0.62 + back * 0.46;
                  float vSpread2 = r * 0.34 + back * 0.24;
                  float arm1 = exp(-pow(perp - vSpread1, 2.0) * 10.5) * trailFade;
                  float arm2 = exp(-pow(perp - vSpread2, 2.0) * 13.0) * trailFade * 0.6;
                  float chop = 0.68 + 0.32 * sin(back * 8.0 - uTime * 8.2);
                  float wakeVal = (arm1 + arm2) * chop;

                  // Frothy turbulent stern trail behind torso/legs!
                  float sternWidth = r * (0.55 + backT * 0.85);
                  float sternMask = exp(-pow(perp / max(0.12, sternWidth), 2.0) * 2.2) * trailFade * (1.0 - backT * 0.65);
                  float sternFoam = sternMask * smoothstep(0.32, 0.78, foamNoise) * 0.62;

                  actorFoam = max(actorFoam, clamp(wakeVal * 0.66 + sternFoam, 0.0, 0.92));
                  wakeHighlight += wakeVal * 0.54;
                  float sideSign = perpSigned >= 0.0 ? 1.0 : -1.0;
                  vec2 crestN = right * sideSign * (perp - vSpread1);
                  nx += crestN.x * arm1 * 1.15;
                  nz += crestN.y * arm1 * 1.15;
                }
              }
            }
          }
        }

        vec3 N = normalize(vec3(nx, 1.0, nz));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // 4) Dramatic 3-Tier Depth Palette matching steep physical basin (DEEP_WATER_D2 = 0.74, ABYSS_WATER_D2 = 0.42):
        //    - Narrow turquoise shallow shore (vRadial > 0.86)
        //    - Steep deep ocean-teal drop-off (vRadial in [0.65, 0.86])
        //    - Expansive dark midnight-navy abyssal center (vRadial < 0.65)!
        float midDrop = smoothstep(0.91, 0.75, vRadial);
        float trenchDrop = smoothstep(0.7, 0.42, vRadial);
        vec3 shallowCol = mix(uShallowColor, uMidColor, smoothstep(0.98, 0.85, vRadial));
        vec3 waterCol = mix(shallowCol, uDeepColor, midDrop);
        waterCol = mix(waterCol, uTrenchColor, trenchDrop);

        // Crisp luminous turquoise bathymetry contour marking the steep shore -> deep drop-off!
        float dropContour = exp(-pow((vRadial - 0.855) * 20.0, 2.0)) * 0.16;
        waterCol += vec3(0.3, 0.86, 0.98) * dropContour;

        // 5) Sky & soft drifting clouds reflection via Fresnel
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 R = reflect(-V, N);
        vec2 cloudUV = p * 0.08 + R.xz * 0.36 + vec2(uTime * 0.038, uTime * 0.014);
        float cloudPat = smoothstep(0.54, 0.78, valueNoise(cloudUV) * 0.65 + valueNoise(cloudUV * 2.1) * 0.35);
        vec3 skyRefl = mix(uSkyColor, uCloudColor, cloudPat * 0.68);
        waterCol = mix(waterCol, skyRefl, clamp(0.14 + fresnel * 0.54, 0.0, 0.76));

        // 6) Crisp sun specular glint + animated wave sparkles!
        vec3 H = normalize(L + V);
        float specBroad = pow(max(dot(N, H), 0.0), 36.0) * 0.36;
        float specSharp = pow(max(dot(N, H), 0.0), 130.0) * 1.22;
        float sparkleNoise = valueNoise(p * 5.8 + vec2(uTime * 1.35, -uTime * 1.05));
        float sparkle = pow(max(dot(N, H), 0.0), 22.0) * smoothstep(0.75, 0.94, sparkleNoise) * 0.96;
        waterCol += uSunColor * (specBroad + specSharp + sparkle);

        // 7) Soft bobbing shoreline foam + 6 stepping-stone foams + actor bow/wake/collar foam!
        float foamWobble = sin(vAngle * 7.0 + uTime * 2.1) * 0.014
                         + cos(vAngle * 13.0 - uTime * 1.7) * 0.009
                         + (valueNoise(p * 2.8 + uTime * 0.35) - 0.5) * 0.036;
        float shoreBand = smoothstep(0.88, 0.945, vRadial + foamWobble) * (1.0 - smoothstep(0.966, 1.015, vRadial));
        float innerRibbon = smoothstep(0.81, 0.84, vRadial + foamWobble * 1.25) * (1.0 - smoothstep(0.84, 0.875, vRadial + foamWobble * 1.25));
        float shoreFoam = clamp(shoreBand * 0.84 + innerRibbon * 0.28, 0.0, 1.0);

        float stoneFoam = 0.0;
        for (int i = 0; i < 6; i++) {
          vec3 st = uStones[i];
          if (st.z > 0.01) {
            float d = length(vLocalXZ - st.xy);
            float pulse = sin(uTime * 2.5 + float(i) * 1.9 + atan(vLocalXZ.y - st.y, vLocalXZ.x - st.x) * 4.0) * 0.034;
            float ring = smoothstep(st.z + 0.26 + pulse, st.z + 0.03, d) * smoothstep(st.z * 0.62, st.z * 0.95, d);
            stoneFoam = max(stoneFoam, ring * 0.88);
          }
        }

        float totalFoam = clamp(shoreFoam + stoneFoam + actorFoam, 0.0, 1.0);
        waterCol = mix(waterCol, uFoamColor, totalFoam * 0.92);
        waterCol += vec3(0.86, 0.98, 1.0) * clamp(dropRingVis * 0.52 + wakeHighlight * 0.44, 0.0, 0.76);

        // Alpha: crystal-clear shallow shore -> deep ocean -> dark opaque abyssal lake!
        float shallowAlpha = mix(0.3, 0.62, smoothstep(0.98, 0.84, vRadial));
        float midAlpha = mix(shallowAlpha, 0.88, midDrop);
        float baseAlpha = mix(midAlpha, 0.96, trenchDrop);
        float alpha = clamp(baseAlpha + totalFoam * 0.42 + specSharp * 0.28 + dropRingVis * 0.24 + wakeHighlight * 0.22, 0.0, 0.98) * edgeMask;

        gl_FragColor = vec4(waterCol, alpha);
      }
    `
  });
}

export function createCausticsMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x9cf4ff) }
    },
    vertexShader: `
      attribute float aRadial;
      varying vec2 vWorldXZ;
      varying float vRadial;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        vRadial = aRadial;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vWorldXZ;
      varying float vRadial;

      float causticLayer(vec2 uv, float t) {
        vec2 p = uv;
        float v = sin(p.x * 2.2 + t * 1.15 + cos(p.y * 1.9 - t * 0.95));
        v += sin(p.y * 2.5 - t * 1.05 + cos(p.x * 2.0 + t * 0.85));
        v += cos((p.x + p.y) * 1.8 + t * 1.25);
        float web = 1.0 - abs(v) * 0.52;
        return pow(clamp(web, 0.0, 1.0), 4.2);
      }

      void main() {
        float c1 = causticLayer(vWorldXZ * 1.05, uTime);
        float c2 = causticLayer(vWorldXZ * 1.42 + vec2(3.7, -2.4), -uTime * 0.82);
        float net = clamp((c1 + c2) * 0.65, 0.0, 1.0);
        // Vivid on shallow turquoise shelf, fading deeply into the dark abyssal basin!
        float edgeMask = smoothstep(0.97, 0.84, vRadial);
        float trenchFade = mix(0.08, 1.0, smoothstep(0.46, 0.88, vRadial));
        float alpha = net * edgeMask * trenchFade * 0.44;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });
}
