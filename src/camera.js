import * as THREE from "three";

// Smooth TABS-grade Camera Controller supporting 4 modes:
//   - "overview" : Full 88x52 arena vista
//   - "action"   : Auto-tracks active brawls & gradually zooms in for endgame climax!
//   - "follow"   : Smoothly orbits/tracks a single inspected unit (auto-falls back to action on KO)
//   - "closeup"  : Close mid-arena angle for inspecting skills & water physics
// Also projects off-screen combat clusters into edge-of-screen directional indicators!

const OVERVIEW_POS = new THREE.Vector3(0, 31, 74);
const OVERVIEW_TARGET = new THREE.Vector3(0, 0.5, 0);
const CLOSEUP_POS = new THREE.Vector3(0, 11.5, 30.5);
const CLOSEUP_TARGET = new THREE.Vector3(0, 0.6, -2.5);

export function createCameraController(camera, controls, { onModeChange = () => {} } = {}) {
  let mode = "overview";
  let followUnit = null;
  let followDeadTimer = 0;
  let userDragging = false;
  let oneShotPos = null;
  let oneShotTarget = null;
  const followOffset = new THREE.Vector3(0, 9.2, 16.2);
  const desiredPos = new THREE.Vector3().copy(OVERVIEW_POS);
  const desiredTarget = new THREE.Vector3().copy(OVERVIEW_TARGET);
  const _proj = new THREE.Vector3();
  const _dir = new THREE.Vector3();

  controls.addEventListener("start", () => {
    userDragging = true;
    oneShotPos = null;
    oneShotTarget = null;
  });
  controls.addEventListener("end", () => {
    userDragging = false;
    if (mode === "follow" && followUnit && followUnit.group) {
      followOffset.copy(camera.position).sub(followUnit.group.position);
      const len = followOffset.length();
      if (len < 7) followOffset.setLength(7);
      else if (len > 38) followOffset.setLength(38);
    }
  });

  function setMode(nextMode, unit = null) {
    mode = nextMode;
    oneShotPos = null;
    oneShotTarget = null;
    followDeadTimer = 0;
    if (nextMode === "follow" && unit) {
      followUnit = unit;
      followOffset.set(0, 8.8, 15.5);
    } else if (nextMode !== "follow") {
      followUnit = null;
    }
    if (nextMode === "overview") {
      oneShotPos = OVERVIEW_POS.clone();
      oneShotTarget = OVERVIEW_TARGET.clone();
    } else if (nextMode === "closeup") {
      oneShotPos = CLOSEUP_POS.clone();
      oneShotTarget = CLOSEUP_TARGET.clone();
    }
    onModeChange(mode, followUnit);
  }

  function focusWorldPoint(x, z, dist = 26) {
    const dir = camera.position.clone().sub(controls.target);
    dir.y = Math.max(8, dir.y);
    if (dir.lengthSq() < 1) dir.set(0, 12, 22);
    dir.normalize().multiplyScalar(dist);
    oneShotTarget = new THREE.Vector3(x, 0.7, z);
    oneShotPos = new THREE.Vector3(x + dir.x, Math.max(7.5, dir.y), z + dir.z);
    if (mode === "action" || mode === "follow") {
      mode = "closeup";
      followUnit = null;
      onModeChange(mode, null);
    }
  }

  function update(dt, { gameMode, combat }) {
    const stepDt = Math.min(Math.max(0, dt), 0.05);

    if (oneShotPos && oneShotTarget && !userDragging) {
      const t = 1 - Math.exp(-6.5 * stepDt);
      camera.position.lerp(oneShotPos, t);
      controls.target.lerp(oneShotTarget, t);
      if (camera.position.distanceTo(oneShotPos) < 0.12 && controls.target.distanceTo(oneShotTarget) < 0.12) {
        camera.position.copy(oneShotPos);
        controls.target.copy(oneShotTarget);
        oneShotPos = null;
        oneShotTarget = null;
      }
      return;
    }

    if (mode === "follow") {
      if (!followUnit || (!followUnit.alive && !followUnit.dying)) {
        followDeadTimer += stepDt;
        if (followDeadTimer > 0.85) {
          setMode(gameMode === "FIGHTING" ? "action" : "overview");
        }
        return;
      }
      const p = followUnit.group.position;
      desiredTarget.set(p.x, Math.max(0.5, p.y + 0.55), p.z);
      desiredPos.copy(p).add(followOffset);
      desiredPos.y = Math.max(4.5, desiredPos.y);
      const t = 1 - Math.exp(-5.2 * stepDt);
      controls.target.lerp(desiredTarget, t);
      if (!userDragging) camera.position.lerp(desiredPos, t);
      return;
    }

    if (mode === "action" && combat && (gameMode === "FIGHTING" || gameMode === "ENDED")) {
      const stats = combat.getStats();
      const units = combat.getUnits();
      const alive = units.filter((u) => u.alive);
      if (alive.length === 0) return;

      // 1. Focus centroid: weight recent combat impacts heavily so camera stays on live clashes!
      let cx = 0, cz = 0, weight = 0;
      const impacts = stats.recentImpacts || [];
      if (impacts.length > 0) {
        for (let i = 0; i < impacts.length; i++) {
          const imp = impacts[i];
          const recency = Math.max(0.2, 1 - (stats.elapsed - imp.time) / 3.5);
          cx += imp.x * recency;
          cz += imp.z * recency;
          weight += recency;
        }
      }
      if (weight > 0.01) {
        cx /= weight;
        cz /= weight;
      } else {
        for (const u of alive) {
          cx += u.group.position.x;
          cz += u.group.position.z;
        }
        cx /= alive.length;
        cz /= alive.length;
      }

      // Compute active spread around focus so camera frames the brawl cleanly
      let maxR = 6;
      let countNear = 0;
      for (const u of alive) {
        const d = Math.hypot(u.group.position.x - cx, u.group.position.z - cz);
        if (d < 22) {
          maxR = Math.max(maxR, d);
          countNear++;
        }
      }
      if (countNear === 0) maxR = 14;

      // Endgame dramatic zoom when one side is down to its final 1–2 fighters!
      const isEndgameClimax =
        Math.min(stats.blueAlive, stats.redAlive) <= 2 ||
        stats.blueAlive + stats.redAlive <= 5;
      const desiredDist = isEndgameClimax
        ? THREE.MathUtils.clamp(16 + maxR * 0.75, 16, 25)
        : THREE.MathUtils.clamp(22 + maxR * 1.15, 22, 46);
      const desiredPitchH = isEndgameClimax ? desiredDist * 0.44 : desiredDist * 0.52;

      desiredTarget.set(cx, 0.7, cz);
      // Preserve player's horizontal viewing angle while smoothly sliding & zooming!
      _dir.copy(camera.position).sub(controls.target);
      _dir.y = 0;
      if (_dir.lengthSq() < 0.05) _dir.set(0, 0, 1);
      _dir.normalize();
      desiredPos.set(
        cx + _dir.x * desiredDist * 0.88,
        Math.max(7.2, desiredPitchH),
        cz + _dir.z * desiredDist * 0.88
      );

      const t = 1 - Math.exp(-(isEndgameClimax ? 2.4 : 2.9) * stepDt);
      controls.target.lerp(desiredTarget, t);
      if (!userDragging) camera.position.lerp(desiredPos, t);
    }
  }

  // Compute directional edge-of-screen markers for combat clusters currently outside the viewport!
  function computeOffscreenMarkers(combat, width, height) {
    if (!combat || width < 100 || height < 100) return [];
    const stats = combat.getStats();
    const units = combat.getUnits();
    // Build compact candidate hotspots from recent impacts + active clusters
    const clusters = [];
    const addPoint = (x, z, hot = false) => {
      for (const cl of clusters) {
        if (Math.hypot(cl.x - x, cl.z - z) < 11) {
          cl.x = (cl.x * cl.count + x) / (cl.count + 1);
          cl.z = (cl.z * cl.count + z) / (cl.count + 1);
          cl.count++;
          if (hot) cl.hot = true;
          return;
        }
      }
      clusters.push({ x, z, count: 1, hot });
    };

    for (const imp of stats.recentImpacts || []) addPoint(imp.x, imp.z, true);
    for (const u of units) {
      if (u.alive && u.inCombatRange) addPoint(u.group.position.x, u.group.position.z, true);
    }

    const markers = [];
    const padX = 48;
    const padTop = 94;
    const padBottom = 104;
    const hw = width * 0.5;
    const hh = height * 0.5;

    for (const cl of clusters) {
      _proj.set(cl.x, 1.0, cl.z).project(camera);
      const behind = _proj.z > 1.0;
      let ndcX = behind ? -_proj.x : _proj.x;
      let ndcY = behind ? -_proj.y : _proj.y;
      const inView = !behind && Math.abs(ndcX) <= 0.92 && Math.abs(ndcY) <= 0.88;
      if (inView) continue;

      // Clamp direction onto padded viewport perimeter
      const sx = ndcX * hw;
      const sy = -ndcY * hh;
      const maxX = Math.max(40, hw - padX);
      const maxY = Math.max(40, hh - Math.max(padTop, padBottom));
      const scale = Math.max(Math.abs(sx) / maxX, Math.abs(sy) / maxY, 1);
      const px = THREE.MathUtils.clamp(hw + sx / scale, padX, width - padX);
      const py = THREE.MathUtils.clamp(hh + sy / scale, padTop, height - padBottom);
      const angleDeg = (Math.atan2(sy, sx) * 180) / Math.PI;

      markers.push({
        xPx: Math.round(px),
        yPx: Math.round(py),
        angleDeg: Math.round(angleDeg),
        worldX: cl.x,
        worldZ: cl.z,
        count: cl.count,
        hot: cl.hot
      });
      if (markers.length >= 3) break;
    }
    return markers;
  }

  return {
    setMode,
    getMode: () => mode,
    getFollowUnit: () => followUnit,
    focusWorldPoint,
    update,
    computeOffscreenMarkers
  };
}
