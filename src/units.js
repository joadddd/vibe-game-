export const ARENA = Object.freeze({ width: 40, depth: 24, halfWidth: 20, halfDepth: 12, midlineBuffer: 0.6, edgePadding: 0.8, maxUnits: 250 });
export const TEAM_COLORS = Object.freeze({ blue: 0x2563eb, red: 0xdc2626 });
export const DEFAULT_BUDGET = 500;
const unit = (id,name,cost,hp,damage,attackSpeed,range,moveSpeed,mass,radius,armor,armorPierce,aoeRadius,friendlyFire,slowMultiplier,slowDuration,cleaveDot,knockback,launchSpeed,isRanged,implemented) => Object.freeze({id,name,cost,hp,damage,attackSpeed,range,moveSpeed,mass,radius,armor,armorPierce,aoeRadius,friendlyFire,slowMultiplier,slowDuration,cleaveDot,knockback,launchSpeed,isRanged,implemented});
export const UNITS = Object.freeze({
 ant: unit("ant","Kiến Lính",20,40,8,1.5,1.2,4.5,1,0.45,0,0,0,false,1,0,0,2.5,0,false,true),
 acid_ant: unit("acid_ant","Kiến Axit",50,35,12,0.8,9,3.5,1,0.5,0,0.5,0,false,1,0,0,1.5,0,true,false),
 spider: unit("spider","Nhện Lưới",60,70,10,0.7,6.5,4,1.5,0.7,0,0,0,false,0.4,2.5,0,1,0,true,false),
 mantis: unit("mantis","Bọ Ngựa",140,160,45,1.1,2.5,6,3,0.75,0,0,0,false,1,0,0,5,1.5,false,false),
 bombardier: unit("bombardier","Bọ Pháo",180,120,55,0.35,8,3,4,0.8,0,0,3,false,1,0,0,14,7,true,false),
 rhino: unit("rhino","Bọ Hung",350,850,65,0.5,2.2,3.2,15,1.35,0.5,0,0,false,1,0,0.2,16,8.5,false,true)
});