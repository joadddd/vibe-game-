import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TEAM_COLORS, UNITS } from "./units.js";

const geometries = new Map();
const materials = new Map();
function geometry(key, create) { if (!geometries.has(key)) geometries.set(key, create()); return geometries.get(key); }
function material(key, color, options = {}) { if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, ...options })); return materials.get(key); }
function mesh(parent, geom, mat, name, position, flashes) {
  const item = new THREE.Mesh(geom, mat); item.name=name; item.position.set(...position); item.castShadow=true; item.receiveShadow=true; parent.add(item);
  if (flashes) flashes.push(item); return item;
}
function sphere() { return geometry("ellipsoid",()=>new THREE.SphereGeometry(1,18,12)); }
function hpBar(group,height,tint) {
  const hpBarGroup=new THREE.Group(); hpBarGroup.name="hp-bar"; hpBarGroup.position.y=height; hpBarGroup.visible=false;
  mesh(hpBarGroup,geometry("bar-bg",()=>new THREE.PlaneGeometry(1.4,.14)),material("bar-bg",0x17221b),"hp-background",[0,0,0],null);
  const hpBarFill=mesh(hpBarGroup,geometry("bar-fill",()=>new THREE.PlaneGeometry(1.32,.09)),material("bar-"+tint,tint),"hp-fill",[0,0,.01],null);
  group.add(hpBarGroup); return {hpBarGroup,hpBarFill};
}
function slowRing(group,radius) {
  const item=mesh(group,geometry("slow-ring",()=>new THREE.TorusGeometry(1,.025,6,24)),material("slow-ring",0x7dd3fc,{transparent:true,opacity:.8}),"slow-indicator",[0,.035,0],null);
  item.rotation.x=Math.PI/2; item.scale.setScalar(radius); item.visible=false; return item;
}
function legSegment(parent,key,radius,length,mat,pos,flashes) { return mesh(parent,geometry(key,()=>new THREE.CylinderGeometry(radius*.8,radius,length,8)),mat,key,pos,flashes); }
function makeLegs(group,thick,legs,flashes,mat) {
  const pairs=[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]];
  pairs.forEach(([side,row],i)=>{
    const pivot=new THREE.Group(); pivot.name="leg-pivot-"+i; pivot.position.set(side*(thick?.62:.22),thick?.82:.39,row*(thick?.68:.2)); group.add(pivot);
    const upperLength=thick?.48:.33, lowerLength=thick?.62:.43, radius=thick?.15:.05;
    const upper=legSegment(pivot,"leg-upper-"+thick,radius,upperLength,mat,[side*.15,-upperLength*.43,0],flashes); upper.rotation.z=side*.65;
    const knee=new THREE.Group(); knee.position.set(side*upperLength*.72,-upperLength*.86,0); pivot.add(knee);
    const lower=legSegment(knee,"leg-lower-"+thick,radius*.75,lowerLength,mat,[side*.14,-lowerLength*.46,0],flashes); lower.rotation.z=side*.35;
    legs.push(pivot,knee);
  });
}
function ant(team,tint) {
  const group=new THREE.Group(),legs=[],hitFlashMeshes=[]; group.name="ant-"+team;
  const dark=material("ant-dark",0x292019,{roughness:.62}),shell=material("ant-shell-"+tint,tint,{roughness:.42});
  const abdomen=mesh(group,sphere(),dark,"abdomen",[0,.40,-.28],hitFlashMeshes); abdomen.scale.set(.31,.22,.39);
  const thorax=mesh(group,sphere(),shell,"thorax",[0,.40,-.01],hitFlashMeshes); thorax.scale.set(.24,.19,.25);
  const head=mesh(group,sphere(),dark,"head",[0,.43,.28],hitFlashMeshes); head.scale.set(.23,.21,.23);
  const band=mesh(group,geometry("ant-band",()=>new THREE.TorusGeometry(.19,.035,7,16)),shell,"team-band",[0,.40,-.01],hitFlashMeshes); band.rotation.y=Math.PI/2;
  for(const side of [-1,1]) { const a=mesh(group,geometry("antenna-"+side,()=>new THREE.CylinderGeometry(.018,.03,.28,7)),dark,"antenna",[side*.12,.64,.47],hitFlashMeshes); a.rotation.set(-.4,0,side*.42); }
  makeLegs(group,false,legs,hitFlashMeshes,dark);
  return {group,body:abdomen,legs,hitFlashMeshes,...hpBar(group,.92,tint),slowIndicator:slowRing(group,.52)};
}
function rhino(team,tint) {
  const group=new THREE.Group(),legs=[],hitFlashMeshes=[]; group.name="rhino-"+team;
  const shell=material("rhino-shell",0x20251f,{roughness:.24,metalness:.28}),accent=material("rhino-accent-"+tint,tint,{roughness:.35,metalness:.15});
  const body=mesh(group,geometry("rhino-body",()=>new RoundedBoxGeometry(1.55,.92,2.05,4,.22)),shell,"armored-body",[0,.99,-.04],hitFlashMeshes);
  const plate=mesh(group,geometry("rhino-plate",()=>new RoundedBoxGeometry(1.18,.15,1.25,3,.06)),accent,"team-armor",[0,1.47,-.12],hitFlashMeshes); plate.rotation.x=-.08;
  const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(0,.2,.2),new THREE.Vector3(0,.43,.48),new THREE.Vector3(0,.72,.70)]);
  mesh(group,geometry("rhino-horn",()=>new THREE.TubeGeometry(curve,16,.13,8,false)),accent,"curved-horn",[0,1.2,.82],hitFlashMeshes);
  makeLegs(group,true,legs,hitFlashMeshes,shell);
  return {group,body,legs,hitFlashMeshes,...hpBar(group,2.03,tint),slowIndicator:slowRing(group,1.48)};
}
function acidAnt(team,tint) {
  const group=new THREE.Group(),legs=[],hitFlashMeshes=[]; group.name="acid-ant-"+team;
  const dark=material("acid-ant-dark",0x27372b,{roughness:.48}), glow=material("acid-ant-glow",0x22c55e,{roughness:.3,emissive:0x22c55e,emissiveIntensity:.48}), stripe=material("acid-ant-stripe-"+tint,tint);
  const abdomen=mesh(group,sphere(),glow,"bulbous-acid-abdomen",[0,.43,-.30],hitFlashMeshes); abdomen.scale.set(.34,.27,.43);
  const thorax=mesh(group,sphere(),dark,"thorax",[0,.40,-.01],hitFlashMeshes); thorax.scale.set(.23,.18,.25);
  const head=mesh(group,sphere(),dark,"head",[0,.42,.27],hitFlashMeshes); head.scale.set(.22,.2,.22);
  const band=mesh(group,geometry("acid-ant-band",()=>new THREE.TorusGeometry(.22,.045,7,16)),stripe,"team-band",[0,.43,-.30],hitFlashMeshes); band.rotation.y=Math.PI/2;
  for(const side of [-1,1]){const a=mesh(group,geometry("acid-ant-antenna-"+side,()=>new THREE.CylinderGeometry(.018,.03,.25,7)),dark,"antenna",[side*.11,.63,.45],hitFlashMeshes);a.rotation.z=side*.4;}
  makeLegs(group,false,legs,hitFlashMeshes,dark);
  return {group,body:abdomen,legs,hitFlashMeshes,...hpBar(group,.98,tint),slowIndicator:slowRing(group,.58)};
}
function spider(team,tint) {
  const group=new THREE.Group(),legs=[],hitFlashMeshes=[]; group.name="spider-"+team;
  const dark=material("spider-dark",0x292333,{roughness:.48}), abdomenMat=material("spider-abdomen-"+tint,0x27202f,{roughness:.32}), stripe=material("spider-stripe-"+tint,tint);
  const body=mesh(group,sphere(),abdomenMat,"round-abdomen",[0,.48,-.25],hitFlashMeshes); body.scale.set(.39,.34,.43);
  const thorax=mesh(group,sphere(),dark,"cephalothorax",[0,.43,.22],hitFlashMeshes); thorax.scale.set(.25,.21,.27);
  mesh(group,geometry("spider-team-stripe-"+tint,()=>new THREE.TorusGeometry(.30,.045,7,18)),stripe,"team-band",[0,.48,-.25],hitFlashMeshes);
  const eyeMat=material("spider-eyes",0x0b0b12,{roughness:.12,metalness:.2});
  for(let i=0;i<6;i++){const x=(i%3-1)*.105,y=.49+Math.floor(i/3)*.075;mesh(group,geometry("spider-eye",()=>new THREE.SphereGeometry(.045,8,6)),eyeMat,"eye",[x,y,.46],hitFlashMeshes);}
  for(let i=0;i<8;i++){
    const angle=(i/8)*Math.PI*2,side=Math.cos(angle),forward=Math.sin(angle);
    const pivot=new THREE.Group();pivot.name="spider-leg-pivot-"+i;pivot.position.set(side*.18,.43,-.02);group.add(pivot);
    const upperLen=.42,lowerLen=.43;
    const upper=legSegment(pivot,"spider-upper",.045,upperLen,dark,[side*.17,-.12,forward*.12],hitFlashMeshes);upper.rotation.z=-side*.82;
    const knee=new THREE.Group();knee.position.set(side*.34,-.2,forward*.18);pivot.add(knee);
    const lower=legSegment(knee,"spider-lower",.035,lowerLen,dark,[side*.12,-.20,forward*.08],hitFlashMeshes);lower.rotation.z=side*.62;
    legs.push(pivot,knee);
  }
  return {group,body,legs,hitFlashMeshes,...hpBar(group,1.12,tint),slowIndicator:slowRing(group,.82)};
}
function mantis(team,tint) {
  const group=new THREE.Group(),legs=[],hitFlashMeshes=[],claws=[];group.name="mantis-"+team;
  const shell=material("mantis-shell-"+tint,tint,{roughness:.4}),dark=material("mantis-dark",0x34452b,{roughness:.46}),blade=material("mantis-blade-"+tint,tint,{metalness:.16,roughness:.3});
  const body=mesh(group,geometry("mantis-body",()=>new RoundedBoxGeometry(.38,.42,1.12,3,.12)),dark,"slender-body",[0,.77,-.02],hitFlashMeshes);body.rotation.x=-.12;
  const thorax=mesh(group,sphere(),shell,"thorax",[0,.83,.25],hitFlashMeshes);thorax.scale.set(.20,.19,.34);
  const head=mesh(group,sphere(),dark,"head",[0,.91,.57],hitFlashMeshes);head.scale.set(.19,.17,.22);
  for(const side of [-1,1]){
    const pivot=new THREE.Group();pivot.name="mantis-claw-pivot";pivot.position.set(side*.17,.84,.34);group.add(pivot);
    const upper=mesh(pivot,geometry("mantis-arm",()=>new THREE.CylinderGeometry(.055,.075,.38,7)),shell,"raptorial-arm",[side*.12,.01,.16],hitFlashMeshes);upper.rotation.z=side*.7;
    const forearm=mesh(pivot,geometry("mantis-forearm",()=>new RoundedBoxGeometry(.12,.13,.42,2,.025)),blade,"folded-forearm",[side*.22,-.12,.36],hitFlashMeshes);forearm.rotation.x=-.35;
    const tip=mesh(pivot,geometry("mantis-claw-tip",()=>new THREE.ConeGeometry(.065,.26,5)),blade,"claw-tip",[side*.22,-.13,.68],hitFlashMeshes);tip.rotation.x=Math.PI/2;
    claws.push(pivot);
  }
  makeLegs(group,false,legs,hitFlashMeshes,dark);
  for(const leg of legs){leg.position.y+=.12;}
  return {group,body,legs,hitFlashMeshes,...hpBar(group,1.22,tint),slowIndicator:slowRing(group,.84),claws};
}
function bombardier(team,tint) {
  const group=new THREE.Group(),legs=[],hitFlashMeshes=[];group.name="bombardier-"+team;
  const shell=material("bombardier-shell-"+tint,tint,{roughness:.38,metalness:.08}),dark=material("bombardier-dark",0x252922,{roughness:.3,metalness:.18}),orange=material("bombardier-chemical",0xf97316,{roughness:.28,emissive:0x7c2d12,emissiveIntensity:.25});
  const body=mesh(group,geometry("bombardier-capsule",()=>new THREE.CapsuleGeometry(.38,.62,5,12)),shell,"armored-capsule",[0,.52,-.05],hitFlashMeshes);body.rotation.x=Math.PI/2;
  const thorax=mesh(group,sphere(),dark,"thorax",[0,.50,.36],hitFlashMeshes);thorax.scale.set(.29,.25,.30);
  const head=mesh(group,sphere(),dark,"head",[0,.51,.59],hitFlashMeshes);head.scale.set(.20,.18,.19);
  const tank=mesh(group,geometry("bombardier-tank",()=>new THREE.SphereGeometry(1,14,10)),orange,"chemical-sac",[0,.52,-.55],hitFlashMeshes);tank.scale.set(.27,.23,.32);
  const nozzle=mesh(group,geometry("bombardier-nozzle",()=>new THREE.CylinderGeometry(.11,.16,.42,10)),orange,"red-orange-nozzle",[0,.53,-.82],hitFlashMeshes);nozzle.rotation.x=Math.PI/2;
  const stripe=mesh(group,geometry("bombardier-stripe",()=>new THREE.TorusGeometry(.30,.045,7,18)),shell,"team-stripe",[0,.53,-.05],hitFlashMeshes);stripe.rotation.y=Math.PI/2;
  makeLegs(group,false,legs,hitFlashMeshes,dark);
  return {group,body,legs,hitFlashMeshes,...hpBar(group,1.05,tint),slowIndicator:slowRing(group,.92)};
}
export function createInsectModel(id,team) {
  if(!UNITS[id])throw new Error("Unknown insect: "+id);
  const tint=TEAM_COLORS[team];if(typeof tint!=="number")throw new Error("Unknown team: "+team);
  if(id==="ant")return ant(team,tint);
  if(id==="rhino")return rhino(team,tint);
  if(id==="acid_ant")return acidAnt(team,tint);
  if(id==="spider")return spider(team,tint);
  if(id==="mantis")return mantis(team,tint);
  if(id==="bombardier")return bombardier(team,tint);
  throw new Error("Unsupported insect: "+id);
}
export function disposeSharedAssets() {
  for(const item of geometries.values())item.dispose();
  for(const item of materials.values())item.dispose();
  geometries.clear();materials.clear();
}