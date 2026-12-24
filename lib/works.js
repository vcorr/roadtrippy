// Road works, closures and incidents from Fintraffic, matched to the roads actually driven.

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const minutes = (s) => { const [h, m] = s.split(':'); return +h * 60 + +m; };

/** Metres from p to the segment a-b, all [lat, lon]. */
function off(p, a, b) {
  const k = Math.cos(p[0] * Math.PI / 180);
  const [ax, ay, bx, by] = [(a[1] - p[1]) * k, a[0] - p[0], (b[1] - p[1]) * k, b[0] - p[0]];
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx, ay + t * dy) * 111200;
}
const metres = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) * 111200;

function lines(g) {
  if (!g) return [];
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(lines);
  const c = { Point: () => [[g.coordinates]], MultiPoint: () => g.coordinates.map((p) => [p]), LineString: () => [g.coordinates], MultiLineString: () => g.coordinates }[g.type]?.() ?? [];
  return c.map((l) => l.map(([x, y]) => [y, x]));
}

/** One plain record per site, from Fintraffic's announcement. */
export function readWork(f) {
  const a = f.properties.announcements?.find((x) => x.language?.toLowerCase() === 'fi') ?? f.properties.announcements?.[0];
  if (!a) return null;
  const phases = a.roadWorkPhases?.length ? a.roadWorkPhases : [{}];
  const names = (a.features ?? []).map((x) => x.name);
  const parts = phases.map((p) => {
    const rs = p.restrictions ?? [];
    const has = (t) => rs.some((r) => r.type === t);
    const qty = (t) => rs.find((r) => r.type === t)?.restriction?.quantity;
    const time = p.timeAndDuration ?? a.timeAndDuration ?? {};
    return {
      from: Date.parse(time.startTime) || 0,
      to: Date.parse(time.endTime) || null,
      hours: (p.workingHours ?? []).map((w) => [DAYS.indexOf(w.weekday.toLowerCase()), minutes(w.startTime), minutes(w.endTime)]),
      closed: has('road closed') || (!rs.length && names.includes('Tie on suljettu liikenteeltä')),
      detour: has('detour') || has('detour using roadways') || names.some((n) => /kiertotie/i.test(n)),
      stops: has('intermittent short term stops') || has('intermittent short term closure'),
      lights: has('traffic lights') || has('single alternate line traffic'),
      narrow: ['narrow lanes', 'single lane closed', 'multiple lanes closed', 'single carriageway closed', 'contra flow traffic'].some(has) || names.some((n) => /^Ajokaist/.test(n)),
      limit: qty('speed limit') ?? null,
      metres: qty('speed limit length') ?? null,
      delay: qty('estimated delay') ?? null,
    };
  });
  const at = a.locationDetails?.roadAddressLocation?.primaryPoint;
  return {
    id: f.properties.situationId,
    kind: f.properties.trafficAnnouncementType === 'accident report' ? 'accident' : f.properties.situationType?.toLowerCase().replace(' ', '_') === 'road_work' ? 'works' : 'notice',
    street: a.title.split(',')[0].replace(/^Tie \d+(, eli |$)/, ''),
    road: at?.roadAddress?.road ?? null,
    place: at?.municipality ?? a.title.split(',').at(-1).split('.')[0].trim(),
    parts,
  };
}

/**
 * Where a site lies on a route, or null if it only touches it. A crossing or parallel road is not on the route,
 * so a site must follow it for 150 m, or be a point on it, and numbered main roads must match by number.
 */
export function onRoute(work, geometry, route) {
  const { path, cum, refs, streets } = route;
  if (work.road && work.road < 1000 && !refs.has(String(work.road))) return null;
  if (!work.road && work.street && !streets.has(work.street.toLowerCase())) return null;
  let along = 0; let first = Infinity; let last = 0; let points = 0; let hits = 0;
  for (const line of lines(geometry)) {
    let before = null;
    for (const p of line) {
      points++;
      let best = 40; let at = -1;
      for (let i = 1; i < path.length; i++) {
        if (Math.abs(path[i][0] - p[0]) > 0.03 && Math.abs(path[i - 1][0] - p[0]) > 0.03) continue;
        const d = off(p, path[i - 1], path[i]);
        if (d < best) { best = d; at = i; }
      }
      if (at >= 0) { hits++; first = Math.min(first, cum[at]); last = Math.max(last, cum[at]); if (before) along += metres(before, p); }
      before = at >= 0 ? p : null;
    }
  }
  const on = points <= 3 ? hits === points && hits > 0 : along >= 150;
  return on ? { first, last } : null;
}

export async function addWorks(rs, start, end, get) {
  const all = rs.flatMap((r) => r.full.path);
  const [la, lo] = [0, 1].map((k) => all.reduce(([a, b], p) => [Math.min(a, p[k]), Math.max(b, p[k])], [90, 0]));
  const box = new URLSearchParams({ from: new Date(start).toISOString(), to: new Date(end).toISOString(), xMin: lo[0].toFixed(2), xMax: lo[1].toFixed(2), yMin: la[0].toFixed(2), yMax: la[1].toFixed(2) });
  const got = await Promise.all(['roadworks', 'traffic-announcements'].map((t) => get(`https://tie.digitraffic.fi/api/traffic-message/v2/${t}?${box}`, { type: 'json' })));
  const works = [];
  for (const r of rs) r.works = [];
  for (const f of got.flatMap((g) => g.features)) {
    const work = readWork(f);
    if (!work) continue;
    let k = -1;
    for (const r of rs) {
      const at = onRoute(work, f.geometry, r.full);
      if (!at) continue;
      const total = r.full.cum.at(-1); const mid = (at.first + at.last) / 2;
      const i = r.full.cum.findIndex((x) => x >= mid);
      if (k < 0) { k = works.length; works.push(work); }
      r.works.push({ k, h: r.hours * mid / total, lat: +r.full.path[i][0].toFixed(4), lon: +r.full.path[i][1].toFixed(4), end: Math.min(mid, total - mid) < 3 });
    }
  }
  for (const r of rs) r.works.sort((a, b) => a.h - b.h);
  return works;
}
