import { HOUR, misty } from '../public/core.js';
import { LANDMARKS } from './places.js';

const cache = new Map();
export async function get(url, { ttl = 10 * 60e3, type = 'text', fresh = false } = {}) {
  const hit = cache.get(url);
  if (!fresh && hit && hit.until > Date.now()) return hit.body;
  const res = await fetch(url, { signal: AbortSignal.timeout(30e3) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  const body = await res[type]();
  if (cache.size > 200) cache.clear();
  cache.set(url, { body, until: Date.now() + ttl });
  return body;
}

const rad = Math.PI / 180;
const km = (a, b) => {
  const x = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const text = (s) => s?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

export async function geocode(name, key) {
  const d = await get(`https://graphhopper.com/api/1/geocode?${new URLSearchParams({ q: name, locale: 'en', limit: 5, key })}`, { type: 'json', ttl: 24 * HOUR });
  const hits = d.hits ?? [];
  // Finland only: that is where the weather and road data are good.
  const fi = hits.filter((h) => h.countrycode === 'FI');
  const hit = fi.find((h) => h.osm_key === 'place') ?? fi[0];
  return hit && { name: hit.name, lat: hit.point.lat, lon: hit.point.lng };
}

export async function routes(a, b, key) {
  const ask = (extra) => {
    const q = new URLSearchParams({ profile: 'car', instructions: 'false', points_encoded: 'false', details: 'street_ref', key, ...extra });
    q.append('details', 'street_name');
    q.append('point', `${a.lat},${a.lon}`);
    q.append('point', `${b.lat},${b.lon}`);
    return get(`https://graphhopper.com/api/1/route?${q}`, { type: 'json', ttl: HOUR });
  };
  let d;
  try {
    d = await ask({ algorithm: 'alternative_route', 'alternative_route.max_paths': 3 });
  } catch (e) {
    if (!/answered 400/.test(e.message)) throw e;
    d = await ask({}); // too long for alternatives: one route is better than none
  }
  return sensible(d.paths.map(sample));
}

/** Nobody takes a road more than a tenth slower than the quickest one, though ten minutes is always fair. */
export function sensible(rs) {
  const quickest = Math.min(...rs.map((r) => r.hours));
  return rs.filter((r) => r.hours <= Math.max(quickest * 1.1, quickest + 1 / 6));
}

/** Reduce a road to a point about every 20 km, each keeping the road leading up to it. */
export function sample(path) {
  const c = path.points.coordinates.map(([lon, lat]) => [lat, lon]);
  const cum = [0];
  for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + km(c[i - 1], c[i]));
  const total = cum.at(-1);
  const n = Math.max(4, Math.round(total / 20));
  const hours = path.time / HOUR;
  const points = [];
  let prev = 0;
  for (let k = 0; k <= n; k++) {
    let i = prev;
    while (i < c.length - 1 && cum[i] < (total * k) / n) i++;
    const step = Math.max(1, Math.ceil((i - prev) / 24));
    const line = [];
    for (let j = prev; j < i; j += step) line.push(c[j]);
    line.push(c[i]);
    points.push({ lat: +c[i][0].toFixed(3), lon: +c[i][1].toFixed(3), km: Math.round((path.distance / 1000) * (k / n)), h: hours * (k / n), line: line.map((x) => x.map((v) => +v.toFixed(3))) });
    prev = i;
  }
  const refs = {};
  for (const [f, t, ref] of path.details?.street_ref ?? []) for (const x of ref?.split(/,\s*/) ?? []) refs[x] = (refs[x] ?? 0) + cum[t] - cum[f];
  const roads = Object.entries(refs).filter(([, d]) => d >= Math.min(25, total / 4)).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([x]) => x);
  const streets = new Set((path.details?.street_name ?? []).flatMap(([, , s]) => (s ? s.toLowerCase().split(/,\s*/) : [])));
  // The full line is only for matching road works and surfaces; the plan drops it before it is sent.
  return { km: Math.round(path.distance / 1000), hours, roads, points, full: { path: c, cum, refs: new Set(Object.keys(refs)), lengths: refs, streets } };
}

export function parseFmi(xml, width = 5) {
  const names = {};
  const byId = {};
  for (const m of xml.matchAll(/<target:Location gml:id[\s\S]*?<\/target:Location>/g)) {
    const id = /#point-(-?\d+)/.exec(m[0])?.[1];
    const region = /location\/region">([^<]*)/.exec(m[0])?.[1];
    byId[id] = text(region && region !== 'Finland' ? region : /locationcode\/name">([^<]*)/.exec(m[0])?.[1]);
  }
  for (const m of xml.matchAll(/gml:id="point-(-?\d+)"[\s\S]*?<gml:pos>\s*([\d.-]+)\s+([\d.-]+)/g)) names[`${(+m[2]).toFixed(3)},${(+m[3]).toFixed(3)}`] = byId[m[1]];
  const pos = /<gmlcov:positions>([\s\S]*?)<\/gmlcov:positions>/.exec(xml)?.[1].trim().split(/\s+/).map(Number) ?? [];
  const val = /<gml:doubleOrNilReasonTupleList>([\s\S]*?)<\/gml:doubleOrNilReasonTupleList>/.exec(xml)?.[1].trim().split(/\s+/).map(Number) ?? [];
  const series = {};
  for (let i = 0; i * 3 < pos.length; i++) {
    const key = `${pos[i * 3].toFixed(3)},${pos[i * 3 + 1].toFixed(3)}`;
    (series[key] ??= new Map()).set(pos[i * 3 + 2] * 1000, val.slice(i * width, (i + 1) * width).map((v) => (Number.isFinite(v) ? v : null)));
  }
  return { names, series };
}

const issue = (xml) => /<om:resultTime>[\s\S]*?timePosition>([^<]+)/.exec(xml)?.[1] ?? '';

/**
 * FMI's servers do not all switch to a new forecast at once, so one batch of places can come from
 * the old one and another from the new. Ask again until every batch was issued together:
 * otherwise one road would be judged on staler news than the other.
 */
export async function sameIssue(asks, wait = 1500, tries = 4) {
  let got = await Promise.all(asks.map((ask) => ask(false)));
  for (let k = 1; new Set(got.map(issue)).size > 1; k++) {
    if (k === tries) throw new Error('FMI is changing forecasts just now. Try again in a minute.');
    await new Promise((r) => { setTimeout(r, wait); });
    const newest = got.map(issue).sort().at(-1);
    got = await Promise.all(got.map((x, i) => (issue(x) === newest ? x : asks[i](true))));
  }
  return got;
}

const key = (p) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
async function fmi(rs, start, end, query, params) {
  const keys = [...new Set(rs.flatMap((r) => r.points.map(key)))];
  const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z';
  const chunks = [];
  for (let i = 0; i < keys.length; i += 20) chunks.push(keys.slice(i, i + 20));
  const xml = await sameIssue(chunks.map((ks) => {
    const q = new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'getFeature', storedquery_id: `fmi::forecast::${query}::point::multipointcoverage`, starttime: iso(start), endtime: iso(end), timestep: 60, parameters: params.join() });
    for (const k of ks) q.append('latlon', k);
    return (fresh) => get(`https://opendata.fmi.fi/wfs?${q}`, { fresh });
  }));
  const got = xml.map((x) => parseFmi(x, params.length));
  return { issued: Date.parse(issue(xml[0])) || null, names: Object.assign({}, ...got.map((g) => g.names)), series: Object.assign({}, ...got.map((g) => g.series)) };
}

/** Hourly forecast edited by FMI's meteorologists: the backbone, about ten days. */
export async function addWeather(rs, start, end) {
  const { issued, names, series } = await fmi(rs, start, end, 'edited::weather::scandinavia', ['Temperature', 'Precipitation1h', 'WindSpeedMS', 'HourlyMaximumGust', 'WeatherSymbol3', 'FogIntensity']);
  const n = Math.round((end - start) / HOUR);
  for (const r of rs) {
    for (const p of r.points) {
      p.name = names[key(p)] ?? '';
      p.w = Array.from({ length: n + 1 }, (_, i) => series[key(p)]?.get(start + i * HOUR) ?? null);
    }
  }
  return issued;
}

/** FMI's high-resolution MEPS model, about 60 h: visibility, and a second opinion on rain and snow. */
export async function addSecondOpinion(rs, start, end) {
  const { series } = await fmi(rs, start, end, 'meps::surface', ['Visibility', 'Precipitation1h']);
  const n = Math.round((end - start) / HOUR);
  for (const p of rs.flatMap((r) => r.points)) {
    p.m = Array.from({ length: n + 1 }, (_, i) => series[key(p)]?.get(start + i * HOUR) ?? null);
    while (p.m.length && p.m.at(-1)?.[0] == null) p.m.pop();
  }
}

/** A coarse grid of rain, snow and fog around the routes, to paint on the map. */
export async function weatherField(rs, start, end) {
  const pts = rs.flatMap((r) => r.points);
  const lat = pts.map((p) => p.lat); const lon = pts.map((p) => p.lon);
  const [s, n, w, e] = [Math.min(...lat) - 0.5, Math.max(...lat) + 0.5, Math.min(...lon) - 1, Math.max(...lon) + 1];
  let step = 0.25; // degrees of latitude, widened until the grid is small enough to fetch
  while (((n - s) / step + 1) * ((e - w) / (step * 2.1) + 1) > 110) step *= 1.1;
  const points = [];
  for (let y = s; y <= n + 1e-9; y += step) for (let x = w; x <= e + 1e-9; x += step * 2.1) points.push({ lat: +y.toFixed(3), lon: +x.toFixed(3) });
  const { series } = await fmi([{ points }], start, end, 'edited::weather::scandinavia', ['Precipitation1h', 'WeatherSymbol3', 'FogIntensity']);
  // Fog signs follow the same rule as the road. Without the model's visibility, the fog class has to do.
  const near = await fmi([{ points }], start, end, 'meps::surface', ['Visibility', 'Precipitation1h']).catch(() => ({ series: {} }));
  const hours = Math.round((end - start) / HOUR);
  const got = points.filter((p) => series[key(p)]);
  for (const p of got) p.w = Array.from({ length: hours + 1 }, (_, i) => {
    const t = start + i * HOUR; const w = series[key(p)].get(t);
    return w ? [w[0], w[1], misty(near.series[key(p)]?.get(t)?.[0], w[2]) ? 1 : 0] : null;
  });
  return { step, points: got };
}

// FMI also warns walkers, sunbathers and foresters; none of that is about the road.
const NOT_DRIVING = /pedestrian|uv|fire/i;
export function parseAlerts(xml) {
  return xml.split('<entry>').slice(1).flatMap((e) => {
    const said = (l) => e.split('<info>').find((x) => x.includes(`<language>${l}</language>`));
    const info = said('en-GB'); const suomi = said('fi-FI');
    if (!info || /<value>sea[A-Z]/.test(info)) return [];
    const one = (t, from = info) => text(new RegExp(`<${t}>([^<]*)</${t}>`).exec(from ?? '')?.[1]);
    return [{
      title: one('headline'), text: one('description'), titleFi: one('headline', suomi), textFi: one('description', suomi), from: Date.parse(one('onset')), to: Date.parse(one('expires')),
      code: /<value>([a-z]+[A-Z]\w*|[a-z]{4,})<\/value>/.exec(info)?.[1] ?? '',
      colour: /<value>(yellow|orange|red)<\/value>/.exec(info)?.[1] ?? 'yellow',
      areas: [...info.matchAll(/<polygon>([^<]+)<\/polygon>/g)].map((m) => m[1].trim().split(/\s+/).map((p) => p.split(',').map(Number))),
    }];
  }).filter((a) => !NOT_DRIVING.test(a.code));
}
export function inside([y, x], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ay, ax] = poly[i]; const [by, bx] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}
/** Fewer points: warning areas are regions, not survey maps. */
export function thin(poly, gap = 0.02) {
  const out = [poly[0]];
  for (const p of poly) if (Math.hypot(p[0] - out.at(-1)[0], (p[1] - out.at(-1)[1]) * 0.45) >= gap) out.push(p);
  return out.map((p) => p.map((v) => +v.toFixed(3)));
}
/** Official FMI warnings on land, with their areas, and which route points lie inside. */
export async function addWarnings(rs, start, end) {
  const found = parseAlerts(await get('https://alerts.fmi.fi/cap/feed/atom_en-GB.xml')).filter((a) => a.to >= start && a.from <= end);
  const used = [];
  for (const a of found) {
    const pts = rs.flatMap((r) => r.points).filter((p) => a.areas.some((poly) => inside([p.lat, p.lon], poly)));
    for (const p of pts) (p.warn ??= []).push(used.length);
    used.push({ ...a, areas: a.areas.map((x) => thin(x)).filter((x) => x.length > 3) });
  }
  return used;
}

function near(p, line) {
  const kx = Math.cos(p.lat * rad) * 111.2;
  const at = ([lon, lat]) => [(lon - p.lon) * kx, (lat - p.lat) * 111.2];
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = at(line[i - 1]); const [bx, by] = at(line[i]);
    const dx = bx - ax; const dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
/**
 * Fintraffic's road-surface forecast, about 12 hours ahead: the detailed sections, a few kilometres each, that its
 * own map shows. Asked for road by road, as the whole country is 20 MB. Each point speaks for the stretch around it:
 * as bad as at least a third of that stretch is. A point whose stretch is mostly without sections gets no `road`.
 * Returns the time of the last forecast.
 */
export async function addRoads(rs, ask = get) {
  const base = 'https://tie.digitraffic.fi/api/weather/v2/forecast-sections';
  const far = {};
  for (const r of rs) for (const [ref, d] of Object.entries(r.full.lengths)) if (/^\d{1,5}$/.test(ref) && d >= 2) far[ref] = Math.max(far[ref] ?? 0, d);
  const refs = Object.keys(far).sort((a, b) => far[b] - far[a]).slice(0, 14);
  const parts = await Promise.all(refs.map(async (n) => {
    const [geo, fc] = await Promise.all([ask(`${base}?roadNumber=${n}&simplified=true`, { type: 'json', ttl: 24 * HOUR }), ask(`${base}/forecasts?roadNumber=${n}`, { type: 'json' })]);
    const byId = new Map((fc.forecastSections ?? []).map((s) => [s.id, s.forecasts]));
    return (geo.features ?? []).filter((f) => byId.has(f.id)).map((f) => {
      const lines = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
      const all = lines.flat(); const [x, y] = [all.map((c) => c[0]), all.map((c) => c[1])];
      return { lines, box: [Math.min(...x) - 0.01, Math.min(...y) - 0.005, Math.max(...x) + 0.01, Math.max(...y) + 0.005], fc: byId.get(f.id) };
    });
  }));
  const sections = parts.flat();
  const section = (p) => {
    let best = null; let dist = 0.3;
    for (const s of sections) {
      if (p.lon < s.box[0] || p.lat < s.box[1] || p.lon > s.box[2] || p.lat > s.box[3]) continue;
      for (const l of s.lines) { const d = near(p, l); if (d < dist) { dist = d; best = s; } }
    }
    return best;
  };
  let last = null;
  for (const r of rs) {
    const { path, cum } = r.full; const total = cum.at(-1); const half = total / (r.points.length - 1) / 2;
    const found = []; let i = 0; // a look at the road every kilometre
    for (let at = 0; at <= total; at += Math.min(1, half / 2)) { while (cum[i] < at) i++; found.push([at, section({ lat: path[i][0], lon: path[i][1] })]); }
    r.points.forEach((p, k) => {
      const mine = found.filter(([at]) => Math.abs(at - 2 * half * k) <= half);
      const road = surface(mine.map(([, s]) => s?.fc));
      if (road.length) { p.road = road; last = Math.max(last ?? 0, road.at(-1)[0]); }
    });
  }
  return last;
}
const COND = { NORMAL_CONDITION: 0, POOR_CONDITION: 1, EXTREMELY_POOR_CONDITION: 2 };
/** One stretch from samples of it, each the forecasts of a section or nothing: [[time, 0 to 2, state of the road]]. */
export function surface(samples) {
  const times = new Map();
  for (const fc of samples) for (const f of fc ?? []) {
    const l = COND[f.overallRoadCondition]; if (l == null) continue;
    const t = Date.parse(f.time); if (!times.has(t)) times.set(t, []);
    times.get(t).push([l, f.roadCondition]);
  }
  return [...times].filter(([, v]) => v.length >= samples.length / 3).sort((a, b) => a[0] - b[0]).map(([t, v]) => {
    const level = [2, 1].find((l) => v.filter(([x]) => x >= l).length >= v.length / 3) ?? 0;
    const n = {}; for (const [x, c] of v) if (x === level && c && c !== 'NOT_KNOWN') n[c] = (n[c] ?? 0) + 1;
    return [t, level, Object.keys(n).sort((a, b) => n[b] - n[a])[0] ?? null];
  });
}

/** Name each route after the best-known place only it passes, else its road number, else its side of the map. */
export function nameRoutes(rs) {
  const sets = rs.map((r) => new Set(r.points.map((p) => p.name)));
  const ends = new Set(rs.flatMap((r) => [r.points[0].name, r.points.at(-1).name]));
  rs.forEach((r, i) => {
    const own = r.points.map((p) => p.name).filter((n) => n && !ends.has(n));
    const only = own.filter((n) => sets.every((s, j) => j === i || !s.has(n)));
    const known = (list) => LANDMARKS.find((l) => list.includes(l));
    const via = known(only) ?? only[Math.floor(only.length / 2)] ?? (rs.length === 1 ? known(own) : undefined);
    const road = (r.roads ?? []).find((x) => rs.every((o) => o === r || !o.roads?.includes(x)));
    r.name = via ? `via ${via}` : road ? `road ${road}` : rs.length === 1 ? 'direct' : null;
  });
  const [a, b] = [rs[0].points[0], rs[0].points.at(-1)];
  const upright = Math.abs(b.lat - a.lat) > Math.abs(b.lon - a.lon) * 0.45;
  const side = (r) => r.points.reduce((t, p) => t + (upright ? p.lon : p.lat), 0) / r.points.length;
  const order = [...rs].sort((x, y) => side(x) - side(y));
  for (const r of rs) r.name ??= `${{ 0: upright ? 'western' : 'southern', [rs.length - 1]: upright ? 'eastern' : 'northern' }[order.indexOf(r)] ?? 'middle'} road`;
}
