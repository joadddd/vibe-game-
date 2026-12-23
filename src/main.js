import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ARENA, DEFAULT_BUDGET, UNITS } from "./units.js";
import { createInsectModel } from "./models.js";
import { createCombat } from "./combat.js";

const canvas = document.querySelector("#arena");
if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Canvas #arena is required.");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdce9e3);
scene.fog = new THREE.Fog(0xdce9e3, 55, 110);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 150);
camera.position.set(0, 18, 26);
camera.lookAt(0, 0, 0);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
scene.add(new THREE.HemisphereLight(0xf3fbff, 0x829078, 2));
const sunlight = new THREE.DirectionalLight(0xfff3dc, 3);
sunlight.position.set(-8, 18, 10);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
scene.add(sunlight);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.width, ARENA.depth), new THREE.MeshStandardMaterial({ color: 0x91b980, roughness: 0.92 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
for (const [x, color] of [[-ARENA.width / 4, 0x8bb7ec], [ARENA.width / 4, 0xe9a08b]]) {
  const tint = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.halfWidth, ARENA.depth), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false }));
  tint.rotation.x = -Math.PI / 2; tint.position.set(x, 0.006, 0); scene.add(tint);
}
const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, ARENA.depth), new THREE.MeshStandardMaterial({ color: 0xffffff }));
line.position.set(0, 0.015, 0); scene.add(line);
const borderMat = new THREE.MeshStandardMaterial({ color: 0xe6eee2 });
for (const [x,z,w,d] of [[0,-12,40.14,.14],[0,12,40.14,.14],[-20,0,.14,24],[20,0,.14,24]]) {
  const edge = new THREE.Mesh(new THREE.BoxGeometry(w,.08,d),borderMat); edge.position.set(x,.04,z); scene.add(edge);
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0,0,0); controls.enableDamping = true; controls.dampingFactor = .075;
controls.maxPolarAngle = Math.PI / 2 - .05; controls.minDistance = 18; controls.maxDistance = 58;
controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
controls.mouseButtons.RIGHT = null;
controls.update();

const state = { mode:"SETUP", selectedTeam:"blue", selectedUnit:"ant", timeScale:1, budgets:{blue:DEFAULT_BUDGET,red:DEFAULT_BUDGET}, spent:{blue:0,red:0}, formation:[], combat:null };
const projectilesGroup = new THREE.Group(), effectsGroup = new THREE.Group();
scene.add(projectilesGroup,effectsGroup);
const resultBanner = document.querySelector("#result-banner");
const notice = document.querySelector("#notice");
const showHpControl = el("show-hp");
function say(message) { if (notice) { notice.textContent=message; notice.classList.add("visible"); } }
function clearNotice() { if (notice) { notice.textContent=""; notice.classList.remove("visible"); } }
function el(id) { return document.getElementById(id); }
function updateSelectionButtons() {
  for (const button of document.querySelectorAll("[data-team]")) button.classList.toggle("active", button.dataset.team === state.selectedTeam);
  for (const button of document.querySelectorAll("[data-unit]")) button.classList.toggle("active", button.dataset.unit === state.selectedUnit);
}
function updateHud() {
  for (const team of ["blue","red"]) {
    const budgetInput=el(team+"-budget"), money=el(team+"-money"), count=el(team+"-count");
    if (budgetInput && document.activeElement!==budgetInput) budgetInput.value=String(state.budgets[team]);
    if (money) money.textContent=String(state.budgets[team]-state.spent[team]);
    const all=state.formation.filter(u=>u.team===team);
    const alive=state.combat ? state.combat.getUnits().filter(u=>u.team===team&&u.alive).length : all.length;
    if (count) count.textContent=alive+" / "+all.length;
  }
  if (resultBanner) {
    resultBanner.hidden=state.mode!=="ENDED";
    resultBanner.textContent=state.combat?.getResult()==="blue"?"Phe Xanh thắng":state.combat?.getResult()==="red"?"Phe Đỏ thắng":state.mode==="ENDED"?"Hòa":"";
  }
  for (const button of document.querySelectorAll("[data-action='fight']")) button.disabled=state.mode==="ENDED"||state.mode==="FIGHTING";
}
function disposeUnit(entry) {
  if (entry.group.parent) entry.group.parent.remove(entry.group);
  entry.group.traverse(o=>{ if(o.isMesh){ if(o.geometry)o.geometry.dispose(); for(const m of (Array.isArray(o.material)?o.material:[o.material])) if(m) m.dispose(); } });
}
const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2(), groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0), hitPoint=new THREE.Vector3();
let pointerStart=null, dragging=false;
const ghost=createInsectModel("ant","blue").group;
scene.remove(ghost);
ghost.traverse(o=>{ if(o.isMesh){ o.material=o.material.clone(); o.material.transparent=true; o.material.opacity=.42; o.material.depthWrite=false; o.material.color.set(0x22c55e); } });
function ghostTypeSync() {
  const fresh=createInsectModel(state.selectedUnit,state.selectedTeam);
  scene.remove(ghost);
  for(const child of [...ghost.children]) ghost.remove(child);
  fresh.group.traverse(o=>{ if(o.isMesh){ const m=o.material.clone(); m.transparent=true; m.opacity=.42; m.depthWrite=false; m.color.set(0x22c55e); o.material=m; } });
  while(fresh.group.children.length) ghost.add(fresh.group.children[0]);
  fresh.group.clear(); ghost.visible=state.mode==="SETUP";
}
function getPoint(event) {
  const rect=canvas.getBoundingClientRect();
  pointer.set((event.clientX-rect.left)/rect.width*2-1,-((event.clientY-rect.top)/rect.height*2-1));
  raycaster.setFromCamera(pointer,camera);
  return raycaster.ray.intersectPlane(groundPlane,hitPoint)?hitPoint.clone():null;
}
function validPlacement(point) {
  const def=UNITS[state.selectedUnit], team=state.selectedTeam;
  const minX=team==="blue"?-ARENA.halfWidth+ARENA.edgePadding:ARENA.midlineBuffer;
  const maxX=team==="blue"?-ARENA.midlineBuffer:ARENA.halfWidth-ARENA.edgePadding;
  if(point.x<minX||point.x>maxX||point.z < -ARENA.halfDepth+ARENA.edgePadding||point.z>ARENA.halfDepth-ARENA.edgePadding) return false;
  if(state.formation.length>=ARENA.maxUnits||state.budgets[team]-state.spent[team]<def.cost)return false;
  return state.formation.every(other=>Math.hypot(point.x-other.x,point.z-other.z)>=def.radius+UNITS[other.id].radius*.85);
}
function paintGhost(ok) { ghost.traverse(o=>{ if(o.isMesh&&o.material?.color)o.material.color.set(ok?0x22c55e:0xef4444); }); }
function place(point) {
  if(state.mode!=="SETUP")return;
  if(!validPlacement(point)){say("Vị trí không hợp lệ hoặc không đủ Mật hoa.");return;}
  const def=UNITS[state.selectedUnit], model=createInsectModel(state.selectedUnit,state.selectedTeam);
  model.group.position.set(point.x,0,point.z);
  model.group.rotation.y=state.selectedTeam==="blue"?Math.PI/2:-Math.PI/2;
  scene.add(model.group);
  state.formation.push({id:state.selectedUnit,team:state.selectedTeam,x:point.x,z:point.z,model,group:model.group});
  state.spent[state.selectedTeam]+=def.cost; updateHud(); clearNotice();
}
function removeNearest(point) {
  if(state.mode!=="SETUP")return;
  let best=null,bestD=Infinity;
  for(const entry of state.formation){const d=Math.hypot(point.x-entry.x,point.z-entry.z);const radius=Math.max(UNITS[entry.id].radius+.5,1.2);if(d<=radius&&d<bestD){best=entry;bestD=d;}}
  if(!best)return;
  state.formation.splice(state.formation.indexOf(best),1);state.spent[best.team]-=UNITS[best.id].cost;disposeUnit(best);updateHud();
}
canvas.addEventListener("contextmenu",e=>e.preventDefault());
canvas.addEventListener("pointerdown",e=>{pointerStart={x:e.clientX,y:e.clientY,id:e.pointerId,button:e.button,shift:e.shiftKey};dragging=false;});
canvas.addEventListener("pointermove",e=>{
  const p=getPoint(e); if(!p)return;
  if(pointerStart&&Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y)>=5)dragging=true;
  if(state.mode==="SETUP"){ghost.position.set(p.x,0,p.z);ghost.visible=true;paintGhost(validPlacement(p));}
});
canvas.addEventListener("pointerup",e=>{
  if(!pointerStart)return;
  const clickDistance=Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y);
  const click=clickDistance<5,button=pointerStart.button;
  pointerStart=null;
  if(!click||state.mode!=="SETUP")return;
  const p=getPoint(e);if(!p)return;
  if(button===0)place(p);else if(button===2)removeNearest(p);
});
canvas.addEventListener("pointercancel",()=>{pointerStart=null;});
canvas.addEventListener("pointerleave",()=>{if(state.mode!=="SETUP")ghost.visible=false;});

function makeCombat() {
  state.combat=createCombat({scene,projectilesGroup,effectsGroup,setupFormation:state.formation,onEnd:()=>{state.mode="ENDED";ghost.visible=false;updateHud();}});
}
function startFight() {
  if(state.mode==="ENDED"||state.mode==="FIGHTING")return;
  if(!state.formation.some(u=>u.team==="blue")||!state.formation.some(u=>u.team==="red")){say("Cần có quân ở cả hai phe để bắt đầu.");return;}
  makeCombat();state.mode="FIGHTING";ghost.visible=false;state.combat.startBattle();if(showHpControl)state.combat.setShowAllHp(showHpControl.checked);updateHud();
}
function reset() {
  if(state.combat)state.combat.clearAll();
  state.combat=null;
  state.formation=state.formation.map(entry=>{const model=createInsectModel(entry.id,entry.team);model.group.position.set(entry.x,0,entry.z);model.group.rotation.y=entry.team==="blue"?Math.PI/2:-Math.PI/2;scene.add(model.group);return {...entry,model,group:model.group};});
  state.mode="SETUP";ghost.visible=true;clearNotice();updateHud();
}
function clearAll() {
  if(state.combat)state.combat.clearAll();state.combat=null;
  for(const entry of state.formation)disposeUnit(entry);
  state.formation=[];state.spent={blue:0,red:0};state.mode="SETUP";ghost.visible=true;clearNotice();updateHud();
}
for(const button of document.querySelectorAll("[data-action]")) button.addEventListener("click",()=>{
  const action=button.dataset.action;
  if(action==="fight")startFight();if(action==="reset")reset();if(action==="clear")clearAll();
});
for(const button of document.querySelectorAll("[data-team]"))button.addEventListener("click",()=>{state.selectedTeam=button.dataset.team;ghostTypeSync();updateSelectionButtons();});
for(const button of document.querySelectorAll("[data-unit]"))button.addEventListener("click",()=>{if(button.disabled)return;state.selectedUnit=button.dataset.unit;ghostTypeSync();updateSelectionButtons();});
if(showHpControl)showHpControl.addEventListener("change",()=>state.combat?.setShowAllHp(showHpControl.checked));
for(const button of document.querySelectorAll("[data-speed]"))button.addEventListener("click",()=>{
  state.timeScale=Number(button.dataset.speed);if(state.combat)state.combat.setTimeScale(state.timeScale);
  for(const b of document.querySelectorAll("[data-speed]"))b.classList.toggle("active",b===button);
});
for(const team of ["blue","red"]) {
 const input=el(team+"-budget");
 if(input)input.addEventListener("change",()=>{
   const n=Number(input.value);if(!Number.isFinite(n)||!Number.isInteger(n)||n<0){input.value=String(state.budgets[team]);say("Ngân sách phải là số nguyên từ 0 trở lên.");return;}
   state.budgets[team]=Math.max(n,state.spent[team]);if(n<state.spent[team])say("Đã giữ ngân sách bằng số Mật hoa đã tiêu.");updateHud();
 });
}
function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
addEventListener("resize",resize,{passive:true});resize();ghostTypeSync();updateSelectionButtons();updateHud();
const clock=new THREE.Clock();let elapsed=0;
function animate(){
 requestAnimationFrame(animate);const rawDt=clock.getDelta();elapsed+=Math.min(rawDt,.05);
 if(state.mode==="FIGHTING"&&state.combat){state.combat.stepCombat(rawDt,camera);updateHud();}
 if(state.mode==="SETUP")for(const entry of state.formation){for(let i=0;i<entry.model.legs.length;i++)entry.model.legs[i].rotation.z=Math.sin(elapsed*3+ i*.7)*.1;}
 controls.update();renderer.render(scene,camera);
}
animate();
