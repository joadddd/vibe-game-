import { TEAM_COLORS, UNITS } from "./units.js";
import { disposeSharedAssets, teamRing, highlightRing, teamCrest } from "./models/shared.js";
import { ant, acidAnt, cockroach, spider, mantis, grasshopper } from "./models/ground.js";
import { bombardier, stagBeetle, centipede, rhino } from "./models/heavy.js";
import { bee, butterfly } from "./models/flyers.js";
import { soldierScout, soldierRifle, soldierSupport, soldierMedic } from "./models/soldiers.js";

const BUILDERS = Object.freeze({
  ant,
  acid_ant: acidAnt,
  cockroach,
  spider,
  mantis,
  grasshopper,
  bombardier,
  stag_beetle: stagBeetle,
  centipede,
  rhino,
  bee,
  butterfly,
  soldier_scout: soldierScout,
  soldier_rifle: soldierRifle,
  soldier_support: soldierSupport,
  soldier_medic: soldierMedic
});

// Deliberate silhouette-contrast multipliers so each species reads effortlessly at wide camera distance!
const SILHOUETTE_PROFILE = Object.freeze({
  ant: { sx: 0.92, sy: 0.84, sz: 0.92, crestY: 0.48, crestSize: 0.13 },
  acid_ant: { sx: 0.98, sy: 0.94, sz: 1.02, crestY: 0.56, crestSize: 0.14 },
  cockroach: { sx: 1.04, sy: 0.88, sz: 1.08, crestY: 0.44, crestSize: 0.15 },
  bee: { sx: 1.08, sy: 1.08, sz: 1.08, crestY: 0.48, crestSize: 0.14 },
  spider: { sx: 1.24, sy: 0.94, sz: 1.18, crestY: 0.62, crestSize: 0.17 },
  butterfly: { sx: 1.14, sy: 1.1, sz: 1.14, crestY: 0.52, crestSize: 0.16 },
  grasshopper: { sx: 1.04, sy: 1.14, sz: 1.08, crestY: 0.86, crestSize: 0.17 },
  mantis: { sx: 1.08, sy: 1.24, sz: 1.08, crestY: 1.38, crestSize: 0.18 },
  bombardier: { sx: 1.06, sy: 1.04, sz: 1.08, crestY: 0.72, crestSize: 0.17 },
  stag_beetle: { sx: 1.08, sy: 1.06, sz: 1.14, crestY: 0.98, crestSize: 0.21 },
  centipede: { sx: 1.06, sy: 1.04, sz: 1.08, crestY: 0.52, crestSize: 0.18 },
  rhino: { sx: 1.14, sy: 1.14, sz: 1.16, crestY: 1.44, crestSize: 0.26 },
  soldier_scout: { sx: 1.16, sy: 1.2, sz: 1.16, crestY: 1.56, crestSize: 0.16 },
  soldier_rifle: { sx: 1.2, sy: 1.2, sz: 1.2, crestY: 1.56, crestSize: 0.15 },
  soldier_support: { sx: 1.34, sy: 1.24, sz: 1.32, crestY: 1.62, crestSize: 0.19 },
  soldier_medic: { sx: 1.22, sy: 1.18, sz: 1.22, crestY: 1.56, crestSize: 0.17 }
});

export function createInsectModel(id, team) {
  const def = UNITS[id];
  if (!def) throw new Error("Unknown insect: " + id);
  const tint = TEAM_COLORS[team];
  if (typeof tint !== "number") throw new Error("Unknown team: " + team);
  const builder = BUILDERS[id];
  if (!builder) throw new Error("Unsupported insect: " + id);

  const built = builder(team, tint);
  const prof = SILHOUETTE_PROFILE[id] || { sx: 1, sy: 1, sz: 1, crestY: 0.65, crestSize: 0.16 };
  built.group.scale.set(prof.sx, prof.sy, prof.sz);

  // Thin, subtle ground ring for smooth rounded soldiers; bold crest & ring for insects
  const slimRing = Boolean(built.usesSlimRing || built.isToyModel);
  const ringR = built.isHumanModel ? Math.max(0.68, def.radius * 1.36) : Math.max(0.55, def.radius * 1.12);
  built.teamRing = teamRing(built.group, ringR, team, tint, slimRing);
  built.highlightRing = highlightRing(built.group, ringR);
  if (!slimRing) {
    const crestHost = built.isHumanModel && built.headPivot ? built.headPivot : (built.hoverGroup || built.group);
    const crestY = built.isHumanModel && built.headPivot ? 0.36 : prof.crestY;
    built.teamCrest = teamCrest(crestHost, crestY, prof.crestSize, team, tint);
  }

  return built;
}

export { disposeSharedAssets };
