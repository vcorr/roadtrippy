import { HOUR } from '../public/core.js';
import { parseTrip } from './parse.js';
import { addRoads, addSecondOpinion, addWarnings, addWeather, geocode, get, nameRoutes, routes, weatherField } from './sources.js';
import { addWorks } from './works.js';

export class Ask extends Error {} // something the traveller can fix by rephrasing

export async function plan(textIn, key, now = Date.now()) {
  const trip = parseTrip(textIn, now);
  if (!trip.from && !trip.to) throw new Ask('Where from, and where to? For example: “Tampere to Kajaani, Saturday or Sunday”.');
  if (!trip.to) throw new Ask(`Where are you going from ${trip.from}? Add “to” and a place.`);
  if (!trip.from) throw new Ask(`Where are you starting from? Add “from” and a place.`);
  if (!trip.days.length) throw new Ask('That is beyond the forecast. Try a day within the next nine.');

  const [a, b] = await Promise.all([geocode(trip.from, key), geocode(trip.to, key)]);
  if (!a) throw new Ask(`I could not find “${trip.from}” in Finland, which is all I cover.`);
  if (!b) throw new Ask(`I could not find “${trip.to}” in Finland, which is all I cover.`);

  let rs;
  try { rs = await routes(a, b, key); } catch (e) {
    if (/answered 400/.test(e.message)) throw new Ask(`I could not find a road from ${a.name} to ${b.name}.`);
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
    addWarnings(rs, start, end).catch(() => { missing.push('FMI’s official warnings'); return []; }),
    weatherField(rs, start, end).catch(() => { missing.push('the weather layer on the map'); return null; }),
    addWorks(rs, start, end, get).catch(() => { missing.push('Fintraffic’s road works'); return []; }),
    addRoads(rs).catch(() => { missing.push('Fintraffic’s road-surface forecast'); }),
    addSecondOpinion(rs, start, end).catch(() => { missing.push('FMI’s visibility forecast'); }),
  ]);
  for (const r of rs) { delete r.full; r.works ??= []; }
  return { text: textIn, now, issued, start, trip: { ...trip, from: a.name, to: b.name }, routes: rs, warnings, works, field, missing };
}
