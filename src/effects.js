import * as THREE from "three";

const PROJECTILES = Object.freeze({
  acid_ant: { speed: 16, arc: 1.8, color: 0x22c55e },
  spider: { speed: 14, arc: 1.2, color: 0xe2e8f0 },
  bombardier: { speed: 11, arc: 3.2, color: 0xf97316 }
});
const sphereGeometry = new THREE.SphereGeometry(1, 10, 8);
const particleGeometry = new THREE.SphereGeometry(1, 7, 6);
const ringGeometry = new THREE.RingGeometry(0.94, 1, 40);

function ownedMaterial(color, opacity = 1) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity });
  material.userData.combatOwnedMaterial = true;
  return material;
}
function disposeObject(object) {
  if (object.parent) object.parent.remove(object);
  object.traverse((node) => {
    if (!node.isMesh) return;
    if (node.geometry?.userData.combatOwnedGeometry) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material?.userData.combatOwnedMaterial) material.dispose();
    }
  });
}

export function createProjectilesAndEffectsController(projectilesGroup, effectsGroup) {
  if (!projectilesGroup || !effectsGroup) throw new Error("Projectile and effect groups are required.");
  const projectiles = [];
  const effects = [];

  function launch(id, origin, destination, onImpact) {
    const spec = PROJECTILES[id];
    if (!spec) return false;
    const start = origin.clone();
    const end = destination.clone();
    const dist = start.distanceTo(end);
    const flightTime = Math.max(0.25, Math.min(1.1, Math.max(dist, 1e-5) / spec.speed));
    const mesh = new THREE.Mesh(sphereGeometry, ownedMaterial(spec.color));
    mesh.scale.setScalar(id === "bombardier" ? 0.2 : 0.13);
    mesh.position.copy(start);
    mesh.userData.combatOwnedMaterial = true;
    projectilesGroup.add(mesh);
    projectiles.push({ mesh, start, end, elapsed: 0, flightTime: Math.max(flightTime, 1e-4), arc: spec.arc * Math.max(0.35, Math.min(1.5, dist / 6)), onImpact });
    return true;
  }

  function burst(point, color = 0xf97316, radius = 3) {
    const ring = new THREE.Mesh(ringGeometry, ownedMaterial(color, 0.85));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(point);
    ring.position.y = Math.max(0.03, point.y);
    ring.scale.setScalar(0.02);
    effectsGroup.add(ring);
    effects.push({ mesh: ring, elapsed: 0, duration: 0.35, radius, kind: "ring" });
  }

  function sparks(point, color) {
    for (let i = 0; i < 5; i++) {
      const geometry = new THREE.SphereGeometry(0.045, 6, 5);
      geometry.userData.combatOwnedGeometry = true;
      const mesh = new THREE.Mesh(geometry, ownedMaterial(color));
      mesh.position.copy(point);
      mesh.position.y += 0.45;
      const velocity = new THREE.Vector3(Math.random() - 0.5, 0.7 + Math.random() * 1.5, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 2);
      effectsGroup.add(mesh);
      effects.push({ mesh, velocity, elapsed: 0, duration: 0.22, kind: "spark" });
    }
  }

  function step(simDt) {
    const dt = Math.max(0, Number.isFinite(simDt) ? simDt : 0);
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const projectile = projectiles[i];
      projectile.elapsed += dt;
      const t = Math.min(1, projectile.elapsed / projectile.flightTime);
      projectile.mesh.position.lerpVectors(projectile.start, projectile.end, t);
      projectile.mesh.position.y += 4 * projectile.arc * t * (1 - t);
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
        effect.mesh.scale.setScalar(Math.max(0.001, effect.radius * t));
        effect.mesh.material.opacity = 0.85 * (1 - t);
      } else {
        effect.mesh.position.addScaledVector(effect.velocity, dt);
        effect.velocity.y -= 8 * dt;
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

  return { launch, burst, sparks, step, clear };
}
