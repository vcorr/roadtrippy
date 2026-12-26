import { HOUR } from '../public/core.js';
import { TEXT } from '../public/text.js';
import { parseTrip } from './parse.js';
import { addRoads, addSecondOpinion, addWarnings, addWeather, geocode, get, nameRoutes, routes, weatherField } from './sources.js';
import { addWorks } from './works.js';

export class Ask extends Error {} // something the traveller can fix by rephrasing

export async function plan(textIn, key, now = Date.now(), T = TEXT.en) {
  const trip = parseTrip(textIn, now);
  if (!trip.from && !trip.to) throw new Ask(T.noEnds);
  if (!trip.to) throw new Ask(T.noTo(trip.from));
  if (!trip.from) throw new Ask(T.noFrom());
  if (!trip.days.length) throw new Ask(T.tooFar);

  const [a, b] = await Promise.all([geocode(trip.from, key), geocode(trip.to, key)]);
  if (!a) throw new Ask(T.unknown(trip.from));
  if (!b) throw new Ask(T.unknown(trip.to));

  let rs;
  try { rs = await routes(a, b, key); } catch (e) {
    if (/answered 400/.test(e.message)) throw new Ask(T.noRoad(a.name, b.name));
    throw e;
  }
  const longest = Math.max(...rs.map((r) => r.hours));
  const from = Math.max(trip.days[0], Math.floor(now / HOUR) * HOUR);
  const start = from - 6 * HOUR; // six hours back, to know whether the road is already wet
  const end = trip.days.at(-1) + (24 + Math.ceil(longest)) * HOUR;

  const missing = [];
  const issued = await addWeather(rs, start, end);
  nameRoutes(rs);
  const [warnings, field, works] = await Promise.all([
    addWarnings(rs, start, end).catch(() => { missing.push('warnings'); return []; }),
    weatherField(rs, start, end).catch(() => { missing.push('field'); return null; }),
    addWorks(rs, start, end, get).catch(() => { missing.push('works'); return []; }),
    addRoads(rs).catch(() => { missing.push('roads'); }),
    addSecondOpinion(rs, start, end).catch(() => { missing.push('second'); }),
  ]);
  for (const r of rs) { delete r.full; r.works ??= []; }
  return { text: textIn, now, issued, start, trip: { ...trip, from: a.name, to: b.name }, routes: rs, warnings, works, field, missing };
}
