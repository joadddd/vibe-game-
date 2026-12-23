import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TEAM_COLORS, UNITS } from "./units.js";

const geometries = new Map();
const materials = new Map();
function geometry(key, create) {
  if (!geometries.has(key)) geometries.set(key, create());
  return geometries.get(key);
}
function material(key, color, options = {}) {
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, ...options }));
  return materials.get(key);
}
function mesh(parent, geom, mat, name, position, hitFlashMeshes) {
  const item = new THREE.Mesh(geom, mat);
  item.name = name;
  item.position.set(...position);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  if (hitFlashMeshes) hitFlashMeshes.push(item);
  return item;
}
function sphere() {
  return geometry("ellipsoid", () => new THREE.SphereGeometry(1, 18, 12));
}
function makeLegs(group, thick, legs, flashes, mat) {
  const pairs = [[-1,-1], [1,-1], [-1,0], [1,0], [-1,1], [1,1]];
  pairs.forEach(([side, row], i) => {
    const pivot = new THREE.Group();
    pivot.name = "leg-pivot-" + i;
    const z = row * (thick ? 0.68 : 0.2);
    pivot.position.set(side * (thick ? 0.62 : 0.22), thick ? 0.82 : 0.39, z);
    group.add(pivot);
    const upperLength = thick ? 0.48 : 0.33;
    const lowerLength = thick ? 0.62 : 0.43;
    const radius = thick ? 0.15 : 0.05;
    const upper = mesh(pivot, geometry("leg-upper-" + thick, () => new THREE.CylinderGeometry(radius, radius * 0.8, upperLength, 8)), mat, "leg-upper", [side * 0.15, -upperLength * 0.43, 0], flashes);
    upper.rotation.z = side * 0.65;
    const knee = new THREE.Group();
    knee.position.set(side * upperLength * 0.72, -upperLength * 0.86, 0);
    pivot.add(knee);
    const lower = mesh(knee, geometry("leg-lower-" + thick, () => new THREE.CylinderGeometry(radius * 0.72, radius * 0.8, lowerLength, 8)), mat, "leg-lower", [side * 0.14, -lowerLength * 0.46, 0], flashes);
    lower.rotation.z = side * 0.35;
    legs.push(pivot, knee);
  });
}
function hpBar(group, height, tint) {
  const hpBarGroup = new THREE.Group();
  hpBarGroup.name = "hp-bar";
  hpBarGroup.position.y = height;
  hpBarGroup.visible = false;
  mesh(hpBarGroup, geometry("bar-bg", () => new THREE.PlaneGeometry(1.4, 0.14)), material("bar-bg", 0x17221b), "hp-background", [0,0,0], null);
  const hpBarFill = mesh(hpBarGroup, geometry("bar-fill", () => new THREE.PlaneGeometry(1.32, 0.09)), material("bar-" + tint, tint), "hp-fill", [0,0,0.01], null);
  group.add(hpBarGroup);
  return { hpBarGroup, hpBarFill };
}
function slowRing(group, radius) {
  const indicator = mesh(group, geometry("slow-ring", () => new THREE.TorusGeometry(1, 0.025, 6, 24)), material("slow-ring", 0x7dd3fc, { transparent: true, opacity: 0.8 }), "slow-indicator", [0,0.035,0], null);
  indicator.rotation.x = Math.PI / 2;
  indicator.scale.setScalar(radius);
  indicator.visible = false;
  return indicator;
}
function ant(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "ant-" + team;
  const dark = material("ant-dark", 0x292019, { roughness: 0.62 });
  const shell = material("ant-shell-" + tint, tint, { roughness: 0.42 });
  const abdomen = mesh(group, sphere(), dark, "abdomen", [0,0.40,-0.28], hitFlashMeshes);
  abdomen.scale.set(0.31,0.22,0.39);
  const thorax = mesh(group, sphere(), shell, "thorax", [0,0.40,-0.01], hitFlashMeshes);
  thorax.scale.set(0.24,0.19,0.25);
  const head = mesh(group, sphere(), dark, "head", [0,0.43,0.28], hitFlashMeshes);
  head.scale.set(0.23,0.21,0.23);
  const band = mesh(group, geometry("ant-band", () => new THREE.TorusGeometry(0.19,0.035,7,16)), shell, "team-band", [0,0.40,-0.01], hitFlashMeshes);
  band.rotation.y = Math.PI/2;
  for (const side of [-1,1]) {
    const antenna = mesh(group, geometry("antenna-" + side, () => new THREE.CylinderGeometry(0.018,0.03,0.28,7)), dark, "antenna", [side*0.12,0.64,0.47], hitFlashMeshes);
    antenna.rotation.set(-0.4,0,side*0.42);
  }
  makeLegs(group, false, legs, hitFlashMeshes, dark);
  return { group, body: abdomen, legs, hitFlashMeshes, ...hpBar(group,0.92,tint), slowIndicator: slowRing(group,0.52) };
}
function rhino(team, tint) {
  const group = new THREE.Group(), legs = [], hitFlashMeshes = [];
  group.name = "rhino-" + team;
  const shell = material("rhino-shell",0x20251f,{roughness:0.24,metalness:0.28});
  const accent = material("rhino-accent-" + tint,tint,{roughness:0.35,metalness:0.15});
  const body = mesh(group,geometry("rhino-body",()=>new RoundedBoxGeometry(1.55,0.92,2.05,4,0.22)),shell,"armored-body",[0,0.99,-0.04],hitFlashMeshes);
  const plate = mesh(group,geometry("rhino-plate",()=>new RoundedBoxGeometry(1.18,0.15,1.25,3,0.06)),accent,"team-armor",[0,1.47,-0.12],hitFlashMeshes);
  plate.rotation.x = -0.08;
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(0,0.2,0.2),new THREE.Vector3(0,0.43,0.48),new THREE.Vector3(0,0.72,0.70)]);
  mesh(group,geometry("rhino-horn",()=>new THREE.TubeGeometry(curve,16,0.13,8,false)),accent,"curved-horn",[0,1.2,0.82],hitFlashMeshes);
  makeLegs(group,true,legs,hitFlashMeshes,shell);
  return { group, body, legs, hitFlashMeshes, ...hpBar(group,2.03,tint), slowIndicator: slowRing(group,1.48) };
}
export function createInsectModel(id, team) {
  if (!UNITS[id]) throw new Error("Unknown insect: " + id);
  const tint = TEAM_COLORS[team];
  if (typeof tint !== "number") throw new Error("Unknown team: " + team);
  if (id === "ant") return ant(team,tint);
  if (id === "rhino") return rhino(team,tint);
  console.warn("Model not implemented in this stage: " + id);
  const group = new THREE.Group(), hitFlashMeshes = [];
  const body = mesh(group,sphere(),material("fallback-" + tint,tint),"fallback-body",[0,0.35,0],hitFlashMeshes);
  body.scale.setScalar(0.35);
  return { group, body, legs: [], hitFlashMeshes, ...hpBar(group,0.8,tint), slowIndicator: slowRing(group,0.5) };
}
export function disposeSharedAssets() {
  for (const item of geometries.values()) item.dispose();
  for (const item of materials.values()) item.dispose();
  geometries.clear();
  materials.clear();
}