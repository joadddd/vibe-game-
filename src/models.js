import { TEAM_COLORS, UNITS } from "./units.js";
import { disposeSharedAssets } from "./models/shared.js";
import { ant, acidAnt, cockroach, spider, mantis, grasshopper } from "./models/ground.js";
import { bombardier, stagBeetle, centipede, rhino } from "./models/heavy.js";
import { bee, butterfly } from "./models/flyers.js";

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
  butterfly
});

export function createInsectModel(id, team) {
  if (!UNITS[id]) throw new Error("Unknown insect: " + id);
  const tint = TEAM_COLORS[team];
  if (typeof tint !== "number") throw new Error("Unknown team: " + team);
  const builder = BUILDERS[id];
  if (!builder) throw new Error("Unsupported insect: " + id);
  return builder(team, tint);
}

export { disposeSharedAssets };
