import * as THREE from "three";
import { ARENA, UNITS } from "./units.js";
import { createProjectilesAndEffectsController } from "./effects.js";

const GRAVITY = 24;
const MATCH_LIMIT = 180;
const DEATH_TIME = 0.6;
const FLASH_TIME = 0.1;

export function createCombat({ scene, projectilesGroup, effectsGroup, setupFormation = [], onEnd = () => {} }) {
  if (!scene || !projectilesGroup || !effectsGroup) throw new Error("Combat requires scene, projectilesGroup and effectsGroup.");
  const units = [];
  const projectileItems = [];
  const effectsItems = [];
  const effects = createProjectilesAndEffectsController(projectilesGroup, effectsGroup);
  let elapsed = 0;
  let timeScale = 1;
  let result = null;
  let running = false;
  let showAllHp = false;

  function instantiate(entry) {
    const definition = UNITS[entry.id];
    if (!definition) return null;
    const model = entry.model;
    if (!model || !model.group || !Array.isArray(model.hitFlashMeshes)) return null;
    return {
      id: entry.id, team: entry.team, definition, model, group: model.group,
      hp: definition.hp, maxHp: definition.hp, cooldown: 0, vy: 0,
      alive: true, dying: false, deathElapsed: 0, flashElapsed: 0, slowTimer: 0, speedMultiplier: 1,
      flashMaterials: [], lungeElapsed: 0, lungeDirection: new THREE.Vector3(),
      baseScale: model.group.scale.clone(), baseRotation: model.group.rotation.clone(),
      spawnPosition: model.group.position.clone(), phase: Math.random() * Math.PI * 2
    };
  }
  function addUnit(entry) {
    const unit = instantiate(entry);
    if (!unit) return false;
    if (unit.group.parent !== scene) scene.add(unit.group);
    units.push(unit);
    return true;
  }
  for (const entry of setupFormation) addUnit(entry);

  function disposeGroup(group) {
    if (group.parent) group.parent.remove(group);
    group.traverse((node) => {
      if (!node.isMesh) return;
      if (node.geometry && node.userData.combatOwnedGeometry) node.geometry.dispose();
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of list) if (mat && mat.userData.combatOwnedMaterial) mat.dispose();
    });
  }
  function clearDynamic() {
    for (const item of projectileItems) disposeGroup(item.mesh);
    for (const item of effectsItems) disposeGroup(item.mesh);
    projectileItems.length = 0;
    effectsItems.length = 0;
    for (const child of [...projectilesGroup.children]) disposeGroup(child);
    for (const child of [...effectsGroup.children]) disposeGroup(child);
  }
  function restoreFlash(unit) {
    for (const item of unit.flashMaterials) {
      item.mesh.material = item.original;
      item.clone.dispose();
    }
    unit.flashMaterials.length = 0;
    unit.flashElapsed = 0;
  }
  function flash(unit) {
    restoreFlash(unit);
    for (const mesh of unit.model.hitFlashMeshes) {
      const originals = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const clones = originals.map((original) => {
        const clone = original.clone();
        clone.userData.combatOwnedMaterial = true;
        clone.emissive = new THREE.Color(0xffffff);
        clone.emissiveIntensity = 1.4;
        return clone;
      });
      unit.flashMaterials.push({ mesh, original: mesh.material, clone: clones.length === 1 ? clones[0] : clones });
      mesh.material = clones.length === 1 ? clones[0] : clones;
    }
    unit.flashElapsed = FLASH_TIME;
  }
  function nearestEnemy(attacker) {
    let best = null, bestDistance = Infinity;
    for (const target of units) {
      if (!target.alive || target.team === attacker.team) continue;
      const d = Math.hypot(target.group.position.x - attacker.group.position.x, target.group.position.z - attacker.group.position.z);
      if (d < bestDistance) { bestDistance = d; best = target; }
    }
    return best;
  }
  function beginDeath(unit) {
    if (unit.dying) return;
    unit.alive = false;
    unit.dying = true;
    unit.deathElapsed = 0;
    unit.group.userData.combatDying = true;
  }
  function damage(attacker, target, amount = attacker.definition.damage, origin = attacker.group.position) {
    const armor = Math.max(0, target.definition.armor - attacker.definition.armorPierce);
    target.hp -= amount * (1 - armor);
    if (target.model.hpBarGroup) target.model.hpBarGroup.visible = showAllHp || target.id === "rhino" || target.hp < target.maxHp;
    if (target.model.hpBarFill) target.model.hpBarFill.scale.x = Math.max(0, target.hp / target.maxHp);
    flash(target);
    const dx = target.group.position.x - origin.x, dz = target.group.position.z - origin.z;
    const dist = Math.hypot(dx, dz), nx = dist > 1e-5 ? dx / dist : 0, nz = dist > 1e-5 ? dz / dist : 1;
    const impulse = attacker.definition.knockback / target.definition.mass;
    target.group.userData.kbx = (target.group.userData.kbx || 0) + nx * impulse;
    target.group.userData.kbz = (target.group.userData.kbz || 0) + nz * impulse;
    if (attacker.definition.launchSpeed > 0) target.vy += attacker.definition.launchSpeed / Math.sqrt(target.definition.mass);
    if (attacker.id === "spider") {
      target.slowTimer = attacker.definition.slowDuration;
      target.speedMultiplier = attacker.definition.slowMultiplier;
      if (target.model.slowIndicator) target.model.slowIndicator.visible = target.slowTimer > 0;
    }
    const sparkColor = attacker.id === "acid_ant" ? 0x22c55e : attacker.id === "spider" ? 0xe2e8f0 : attacker.id === "bombardier" ? 0xf97316 : attacker.team === "blue" ? 0x2563eb : 0xdc2626;
    effects.sparks(target.group.position, sparkColor);
    if (target.hp <= 0) beginDeath(target);
  }
  function attack(attacker, target) {
    attacker.cooldown = 1 / attacker.definition.attackSpeed;
    attacker.lungeElapsed = attacker.id === "mantis" ? 0.22 : 0.14;
    attacker.lungeDirection.set(target.group.position.x - attacker.group.position.x, 0, target.group.position.z - attacker.group.position.z);
    if (attacker.lungeDirection.length() > 1e-5) attacker.lungeDirection.normalize(); else attacker.lungeDirection.set(0, 0, 1);
    if (Array.isArray(attacker.model.claws)) for (const claw of attacker.model.claws) if (claw?.rotation) claw.rotation.x = -0.7;
    if (attacker.id === "rhino") {
      const forward = new THREE.Vector2(Math.sin(attacker.group.rotation.y), Math.cos(attacker.group.rotation.y));
      for (const victim of units) {
        if (!victim.alive || victim.team === attacker.team) continue;
        const dx = victim.group.position.x - attacker.group.position.x, dz = victim.group.position.z - attacker.group.position.z;
        const dist = Math.hypot(dx, dz), nx = dist > 1e-5 ? dx / dist : 0, nz = dist > 1e-5 ? dz / dist : 1;
        const edgeDistance = dist - attacker.definition.radius - victim.definition.radius;
        if (edgeDistance <= attacker.definition.range && forward.x * nx + forward.y * nz >= attacker.definition.cleaveDot) damage(attacker, victim);
      }
      return;
    }
    const dx = target.group.position.x - attacker.group.position.x, dz = target.group.position.z - attacker.group.position.z;
    const dist = Math.hypot(dx, dz), edgeDistance = dist - attacker.definition.radius - target.definition.radius;
    if (edgeDistance > attacker.definition.range) return;
    const ranged = attacker.definition.isRanged && ["acid_ant", "spider", "bombardier"].includes(attacker.id);
    if (ranged) {
      const origin = attacker.group.position.clone(); origin.y += 0.55;
      const destination = target.group.position.clone(); destination.y += 0.45;
      effects.launch(attacker.id, origin, destination, (impact) => {
        if (attacker.id === "bombardier") {
          const radius = attacker.definition.aoeRadius;
          for (const victim of units) {
            if (!victim.alive) continue;
            if (!attacker.definition.friendlyFire && victim.team === attacker.team) continue;
            const d = Math.hypot(victim.group.position.x - impact.x, victim.group.position.z - impact.z);
            const falloff = radius > 0 ? 1 - 0.5 * (d / radius) : 1;
            if (d <= radius) damage(attacker, victim, attacker.definition.damage * falloff, impact);
          }
          effects.burst(impact, 0xf97316, radius);
        } else if (target.alive) damage(attacker, target);
      });
    } else damage(attacker, target);
  }
  function separate() {
    for (let i = 0; i < units.length; i++) {
      const a = units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j];
        if (!b.alive) continue;
        let dx = b.group.position.x - a.group.position.x;
        let dz = b.group.position.z - a.group.position.z;
        let dist = Math.hypot(dx, dz);
        const required = a.definition.radius + b.definition.radius;
        if (dist >= required) continue;
        if (dist < 1e-6) { dx = 1; dz = 0; dist = 1; }
        const overlap = required - dist;
        const invA = 1 / a.definition.mass, invB = 1 / b.definition.mass;
        const total = invA + invB;
        a.group.position.x -= dx / dist * overlap * invA / total;
        a.group.position.z -= dz / dist * overlap * invA / total;
        b.group.position.x += dx / dist * overlap * invB / total;
        b.group.position.z += dz / dist * overlap * invB / total;
      }
    }
  }
  function clampUnit(unit) {
    const r = unit.definition.radius;
    unit.group.position.x = THREE.MathUtils.clamp(unit.group.position.x, -ARENA.halfWidth + r, ARENA.halfWidth - r);
    unit.group.position.z = THREE.MathUtils.clamp(unit.group.position.z, -ARENA.halfDepth + r, ARENA.halfDepth - r);
  }
  function checkEnd() {
    if (result) return;
    const blue = units.some((u) => u.alive && u.team === "blue");
    const red = units.some((u) => u.alive && u.team === "red");
    if ((!blue && !red) || elapsed >= MATCH_LIMIT) result = "draw";
    else if (!red) result = "blue";
    else if (!blue) result = "red";
    if (result) { running = false; onEnd(result); }
  }
  function stepCombat(rawDt, camera = null) {
    const simDt = Math.min(Math.max(0, rawDt), 0.05) * timeScale;
    if (!running || simDt <= 0) return result;
    elapsed += simDt;
    for (const unit of units) {
      if (unit.flashElapsed > 0) {
        unit.flashElapsed -= simDt;
        if (unit.flashElapsed <= 0) restoreFlash(unit);
      }
      if (unit.dying) {
        unit.deathElapsed += simDt;
        const t = Math.min(1, unit.deathElapsed / DEATH_TIME);
        unit.group.rotation.z = Math.PI * t;
        unit.group.scale.copy(unit.baseScale).multiplyScalar(1 - t * 0.98);
        if (t >= 1) {
          disposeGroup(unit.group);
          unit.dying = false;
        }
        continue;
      }
      if (!unit.alive) continue;
      if (unit.slowTimer > 0) { unit.slowTimer = Math.max(0, unit.slowTimer - simDt); if (unit.slowTimer === 0) unit.speedMultiplier = 1; if (unit.model.slowIndicator) unit.model.slowIndicator.visible = unit.slowTimer > 0; }
      if (unit.model.hpBarGroup) {
        unit.model.hpBarGroup.visible = showAllHp || unit.id === "rhino" || unit.hp < unit.maxHp;
        if (camera && unit.model.hpBarGroup.visible) unit.model.hpBarGroup.lookAt(camera.position);
      }
      unit.cooldown -= simDt;
      unit.group.position.y += unit.vy * simDt;
      unit.vy -= GRAVITY * simDt;
      if (unit.group.position.y <= 0) { unit.group.position.y = 0; unit.vy = 0; }
      const kbx = unit.group.userData.kbx || 0, kbz = unit.group.userData.kbz || 0;
      unit.group.position.x += kbx * simDt;
      unit.group.position.z += kbz * simDt;
      unit.group.userData.kbx = kbx * Math.exp(-5 * simDt);
      unit.group.userData.kbz = kbz * Math.exp(-5 * simDt);
      const target = nearestEnemy(unit);
      if (target) {
        const dx = target.group.position.x - unit.group.position.x;
        const dz = target.group.position.z - unit.group.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        const edgeDistance = dist - unit.definition.radius - target.definition.radius;
        if (edgeDistance > unit.definition.range) {
          unit.group.rotation.y = Math.atan2(dx, dz);
          unit.group.position.x += dx / dist * unit.definition.moveSpeed * unit.speedMultiplier * simDt;
          unit.group.position.z += dz / dist * unit.definition.moveSpeed * simDt;
          for (let i = 0; i < unit.model.legs.length; i++) unit.model.legs[i].rotation.z = Math.sin(elapsed * 9 + unit.phase + i) * 0.3;
        } else if (unit.cooldown <= 0 && unit.group.position.y <= 0.2) attack(unit, target);
      }
      if (unit.lungeElapsed > 0) {
        const dt = Math.min(simDt, unit.lungeElapsed);
        unit.group.position.addScaledVector(unit.lungeDirection, (unit.id === "mantis" ? 5 : 2.2) * dt);
        unit.lungeElapsed -= dt;
      }
      clampUnit(unit);
    }
    effects.step(simDt);
    separate();
    for (const unit of units) if (unit.alive) clampUnit(unit);
    checkEnd();
    return result;
  }
  function startBattle() {
    if (units.filter((u) => u.alive).every((u) => u.team === "blue") || units.filter((u) => u.alive).every((u) => u.team === "red")) {
      result = "draw"; onEnd(result); return result;
    }
    elapsed = 0; result = null; running = true;
    for (const unit of units) unit.cooldown = 0;
    return null;
  }
  function resetBattle() {
    clearDynamic();
    effects.clear();
    result = null; elapsed = 0; running = false;
    for (const unit of [...units]) {
      restoreFlash(unit);
      unit.group.position.copy(unit.spawnPosition);
      unit.group.rotation.copy(unit.baseRotation);
      unit.group.scale.copy(unit.baseScale);
      unit.hp = unit.maxHp; unit.cooldown = 0; unit.vy = 0; unit.slowTimer = 0; unit.speedMultiplier = 1; if (unit.model.slowIndicator) unit.model.slowIndicator.visible = false;
      unit.alive = true; unit.dying = false; unit.deathElapsed = 0;
      unit.group.userData.combatDying = false;
      unit.group.userData.kbx = 0; unit.group.userData.kbz = 0;
      if (unit.model.hpBarGroup) unit.model.hpBarGroup.visible = false;
      if (unit.model.hpBarFill) unit.model.hpBarFill.scale.x = 1;
      if (unit.group.parent !== scene) scene.add(unit.group);
    }
  }
  function clearAll() {
    clearDynamic();
    effects.clear();
    for (const unit of units) {
      restoreFlash(unit);
      disposeGroup(unit.group);
    }
    units.length = 0;
    elapsed = 0; result = null; running = false;
  }
  function setTimeScale(value) { timeScale = Math.max(0, Number(value) || 0); }
  function setShowAllHp(flag) {
    showAllHp = Boolean(flag);
    for (const unit of units) {
      if (unit.model.hpBarGroup && unit.alive) {
        unit.model.hpBarGroup.visible = showAllHp || unit.id === "rhino" || unit.hp < unit.maxHp;
      }
    }
  }
  function getResult() { return result; }
  function getUnits() { return units; }
  function addProjectile(mesh, velocity, lifetime = 2) {
    projectilesGroup.add(mesh);
    projectileItems.push({ mesh, velocity: velocity.clone(), lifetime });
  }
  function addEffect(mesh, lifetime = 0.5) {
    effectsGroup.add(mesh);
    effectsItems.push({ mesh, lifetime });
  }
  return { startBattle, stepCombat, resetBattle, clearAll, setTimeScale, setShowAllHp, getResult, getUnits, addProjectile, addEffect, get elapsed() { return elapsed; }, get running() { return running; } };
}
