import * as THREE from "three";

export function evalGaitCycle(phase) {
  const twoPi = Math.PI * 2;
  const u = (((phase % twoPi) + twoPi) % twoPi) / twoPi;
  if (u < 0.58) {
    const t = u / 0.58;
    return { swing: 1 - 2 * t, lift: 0, stance: Math.sin(t * Math.PI) };
  }
  const t = (u - 0.58) / 0.42;
  const smooth = 0.5 - 0.5 * Math.cos(t * Math.PI);
  return { swing: -1 + 2 * smooth, lift: Math.sin(t * Math.PI), stance: 0 };
}

export function computeLocalCorners(id, model) {
  let box;
  if (id === "centipede") {
    box = new THREE.Box3(new THREE.Vector3(-0.42, 0, -0.95), new THREE.Vector3(0.42, 0.42, 0.95));
  } else if (model && model.isHumanModel) {
    // Clean anatomical human bounding box (boots at y=0, shoulders/backpack within +-0.34m)
    // so long sniper barrels, tall recon antennas, or hidden laser beams NEVER lift soldiers off the terrain!
    box = new THREE.Box3(new THREE.Vector3(-0.34, 0, -0.26), new THREE.Vector3(0.34, 1.56, 0.26));
  } else {
    box = new THREE.Box3();
    const skip = new Set();
    if (model.hpBarGroup) model.hpBarGroup.traverse((n) => skip.add(n));
    if (model.slowIndicator) model.slowIndicator.traverse((n) => skip.add(n));
    if (model.contactShadow) model.contactShadow.traverse((n) => skip.add(n));
    if (model.teamRing) model.teamRing.traverse((n) => skip.add(n));
    if (model.highlightRing) model.highlightRing.traverse((n) => skip.add(n));
    if (model.teamCrest) model.teamCrest.traverse((n) => skip.add(n));
    if (model.coverArc) model.coverArc.traverse((n) => skip.add(n));
    if (model.alertChevron) model.alertChevron.traverse((n) => skip.add(n));
    if (model.aimLaserMesh) model.aimLaserMesh.traverse((n) => skip.add(n));
    if (model.handMagMesh) model.handMagMesh.traverse((n) => skip.add(n));
    if (model.medBeaconMesh) model.medBeaconMesh.traverse((n) => skip.add(n));
    const g = model.group;
    const savedPos = g.position.clone();
    const savedRot = g.rotation.clone();
    const savedScale = g.scale.clone();
    g.position.set(0, 0, 0);
    g.rotation.set(0, 0, 0);
    g.scale.set(1, 1, 1);
    g.updateMatrixWorld(true);
    g.traverse((node) => {
      if (!node.isMesh || skip.has(node) || !node.geometry) return;
      if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
      const bb = node.geometry.boundingBox;
      if (bb) box.union(bb.clone().applyMatrix4(node.matrixWorld));
    });
    g.position.copy(savedPos);
    g.rotation.copy(savedRot);
    g.scale.copy(savedScale);
    g.updateMatrixWorld(true);
    if (box.isEmpty()) box = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.4), new THREE.Vector3(0.4, 0.6, 0.4));
  }
  const { min, max } = box;
  return {
    minY: min.y,
    maxY: max.y,
    corners: [
      new THREE.Vector3(min.x, min.y, min.z),
      new THREE.Vector3(max.x, min.y, min.z),
      new THREE.Vector3(min.x, max.y, min.z),
      new THREE.Vector3(max.x, max.y, min.z),
      new THREE.Vector3(min.x, min.y, max.z),
      new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(min.x, max.y, max.z),
      new THREE.Vector3(max.x, max.y, max.z)
    ]
  };
}

export function computeFloorOffset(unit) {
  const corners = unit.localCorners;
  if (!corners || corners.length === 0) return 0;
  unit.group.updateMatrix();
  const e = unit.group.matrix.elements;
  let minRelY = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    const ry = e[1] * c.x + e[5] * c.y + e[9] * c.z;
    if (ry < minRelY) minRelY = ry;
  }
  return Math.max(0, -minRelY + 0.005);
}

export function isFlyingUnit(unit) {
  return Boolean(unit && unit.model && typeof unit.model.hoverHeight === "number" && unit.model.hoverHeight > 0);
}

export function isAirborneTarget(unit) {
  return Boolean(
    unit && unit.alive && isFlyingUnit(unit) &&
    !unit.flipAir && !unit.flipRecoverAir && unit.flipTimer <= 0 &&
    unit.rootTimer <= 0 && !unit.constrictedBy && !unit.grappledBy && !unit.beeDiving &&
    !(unit.lowFlutterTimer > 0)
  );
}

export function canHitAirborne(attacker) {
  return Boolean(
    attacker.definition.isRanged ||
    isFlyingUnit(attacker) ||
    attacker.id === "grasshopper" ||
    (attacker.id === "spider" && attacker.webCooldown <= 0)
  );
}

export function canMeleeHitTarget(attacker, target) {
  if (!isAirborneTarget(target)) return true;
  return isFlyingUnit(attacker) || (attacker.id === "grasshopper" && attacker.jumpAirActive);
}

// Multi-circle body collision so long Centipedes NEVER clip straight through other insects,
// and airborne flyers smoothly pass OVER ground insects instead of colliding like walls!
function getBodyNodes(unit, out) {
  out.length = 0;
  const x = unit.group.position.x;
  const z = unit.group.position.z;
  if (unit.id === "centipede" && !unit.coilTimer) {
    const fx = Math.sin(unit.group.rotation.y);
    const fz = Math.cos(unit.group.rotation.y);
    out.push(
      { x: x + fx * 1.15, z: z + fz * 1.15, r: 0.56 },
      { x, z, r: 0.58 },
      { x: x - fx * 1.15, z: z - fz * 1.15, r: 0.52 }
    );
  } else {
    out.push({ x, z, r: unit.definition.radius });
  }
}

const _nodesA = [];
const _nodesB = [];

export function separateUnits(units, simDt = 0.016) {
  const dt = Math.max(0.004, Math.min(0.05, simDt));
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    if (!a.alive) continue;
    const airA = isAirborneTarget(a);
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      if (!b.alive) continue;
      if (a.coilTarget === b || b.coilTarget === a) continue;
      if (a.grappleTarget === b || b.grappleTarget === a) continue;
      // Airborne flyers pass cleanly over ground units!
      if (airA !== isAirborneTarget(b)) continue;

      getBodyNodes(a, _nodesA);
      getBodyNodes(b, _nodesB);

      let bestOverlap = 0;
      let bestNx = 1;
      let bestNz = 0;

      for (let na = 0; na < _nodesA.length; na++) {
        const ca = _nodesA[na];
        for (let nb = 0; nb < _nodesB.length; nb++) {
          const cb = _nodesB[nb];
          let dx = cb.x - ca.x;
          let dz = cb.z - ca.z;
          let dist = Math.hypot(dx, dz);
          const required = ca.r + cb.r;
          if (dist >= required) continue;
          if (dist < 1e-6) { dx = 1; dz = 0; dist = 1; }
          const overlap = required - dist;
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            bestNx = dx / dist;
            bestNz = dz / dist;
          }
        }
      }

      if (bestOverlap <= 0.004) continue;
      const invA = 1 / a.definition.mass;
      const invB = 1 / b.definition.mass;
      const total = invA + invB;
      // Smooth damped separation prevents head-on collision jitter while preventing mesh pass-through!
      const push = Math.min(bestOverlap * 0.52, Math.max(bestOverlap * 0.24, 7.5 * dt));
      a.group.position.x -= bestNx * push * invA / total;
      a.group.position.z -= bestNz * push * invA / total;
      b.group.position.x += bestNx * push * invB / total;
      b.group.position.z += bestNz * push * invB / total;
    }
  }
}

// Gentle tangential flanking steer so swarms wrap around enemies instead of stacking on one point
export function computeFlankSteer(unit, target, units, nx, nz) {
  if (unit.definition.isRanged || isFlyingUnit(unit)) return 0;
  let leftCrowd = 0;
  let rightCrowd = 0;
  const tx = -nz;
  const tz = nx;
  const ux = unit.group.position.x;
  const uz = unit.group.position.z;
  for (let i = 0; i < units.length; i++) {
    const ally = units[i];
    if (!ally.alive || ally === unit || ally.team !== unit.team) continue;
    const dx = ally.group.position.x - ux;
    const dz = ally.group.position.z - uz;
    const d = Math.hypot(dx, dz);
    if (d > unit.definition.radius * 3.4 || d < 1e-4) continue;
    const fwdDot = (dx * nx + dz * nz) / d;
    if (fwdDot < 0.1) continue;
    const sideDot = (dx * tx + dz * tz) / d;
    if (sideDot >= 0) rightCrowd += 1;
    else leftCrowd += 1;
  }
  if (leftCrowd === 0 && rightCrowd === 0) return 0;
  const sign = rightCrowd >= leftCrowd ? -1 : 1;
  const strength = unit.id === "ant" ? 0.52 : 0.34;
  return sign * strength;
}
