import { HOUR, localParts, zoned } from '../public/core.js';
import { TEXT } from '../public/text.js';
import { placeName } from './names.js';
import { addRoads, addSecondOpinion, addWarnings, addWeather, geocode, get, nameRoutes, routes, weatherField } from './sources.js';
import { addWorks } from './works.js';

export class Ask extends Error {} // something the traveller can fix by rephrasing

/** Today and the nine days after it: as far as the forecast goes. */
export function coming(now) {
  const t = localParts(now);
  return Array.from({ length: 10 }, (_, i) => { const d = new Date(Date.UTC(t.y, t.m - 1, t.d + i)); return zoned(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0); });
}
/** "@61.498,23.760", the traveller's own position: null when it is not in Finland, undefined when it is not a position. */
export function where(text) {
  const m = /^@(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)$/.exec(text);
  if (!m) return undefined;
  const [lat, lon] = [+m[1], +m[2]];
  return lat > 59.7 && lat < 70.2 && lon > 19 && lon < 31.7 ? { lat, lon } : null;
}

export async function plan(fromIn, toIn, key, now = Date.now(), T = TEXT.en) {
  const find = async (text) => {
    const spot = where(text);
    if (spot === null) throw new Ask(T.abroad);
    if (spot) return { ...spot, name: T.here };
    const name = placeName(text);
    const hit = await geocode(name, key);
    if (!hit) throw new Ask(T.unknown(name));
    return hit;
  };
  const [a, b] = await Promise.all([find(fromIn), find(toIn)]);
  const days = coming(now);

  let rs;
  try { rs = await routes(a, b, key); } catch (e) {
    if (/answered 400/.test(e.message)) throw new Ask(T.noRoad(a.name, b.name));
    throw e;
  }
  const longest = Math.max(...rs.map((r) => r.hours));
  const from = Math.floor(now / HOUR) * HOUR;
  const start = from - 6 * HOUR; // six hours back, to know whether the road is already wet
  const end = days.at(-1) + (24 + Math.ceil(longest) + 3) * HOUR;

  const missing = [];
  const issued = await addWeather(rs, start, end);
  nameRoutes(rs);
  const [warnings, field, works, roadsTo] = await Promise.all([
    addWarnings(rs, start, end).catch(() => { missing.push('warnings'); return []; }),
    weatherField(rs, start, end).catch(() => { missing.push('field'); return null; }),
    addWorks(rs, start, end, get).catch(() => { missing.push('works'); return []; }),
    addRoads(rs).catch(() => { missing.push('roads'); return null; }),
    addSecondOpinion(rs, start, end).catch(() => { missing.push('second'); }),
  ]);
  for (const r of rs) { delete r.full; r.works ??= []; }
  return { now, issued, start, trip: { from: a.name, to: b.name, days, hours: [6, 18] }, routes: rs, warnings, works, field, roadsTo, missing };
}
