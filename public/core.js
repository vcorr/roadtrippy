// Pure trip logic, shared by the server, the page and the tests.
export const TZ = 'Europe/Helsinki';
export const HOUR = 36e5;

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
export function localParts(ms) {
  const o = Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, +p.value]));
  return { y: o.year, m: o.month, d: o.day, h: o.hour, min: o.minute };
}
/** Epoch ms of a Finnish wall-clock time. */
export function zoned(y, m, d, h) {
  const guess = Date.UTC(y, m - 1, d, h);
  const off = (ms) => { const p = localParts(ms); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - ms; };
  return guess - off(guess - off(guess));
}
export const clock = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);
export const dayName = (ms, style = 'long', locale = 'en-GB') => new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: style }).format(ms);
export const dayKey = (ms) => { const p = localParts(ms); return `${p.y}-${p.m}-${p.d}`; };

/** Sun's height in degrees; accurate to well under a degree, plenty for "is it dark". */
export function sunHeight(ms, lat, lon) {
  const r = Math.PI / 180;
  const n = ms / 864e5 - 10957.5;
  const g = (357.528 + 0.9856003 * n) * r;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r;
  const e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ha = (280.46062 + 360.98564737 * n + lon) * r - ra;
  return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(ha)) / r;
}

/** FMI WeatherSymbol3 -> kind of weather. */
export function kindOf(sym) {
  if (sym >= 61 && sym <= 64) return 'thunder';
  if ((sym >= 41 && sym <= 43) || (sym >= 51 && sym <= 53)) return 'snow';
  if ((sym >= 71 && sym <= 73) || (sym >= 81 && sym <= 83)) return 'sleet';
  if ((sym >= 21 && sym <= 23) || (sym >= 31 && sym <= 33)) return 'rain';
  if (sym === 91 || sym === 92) return 'fog';
  return sym === 1 ? 'clear' : sym === 2 ? 'partly cloudy' : 'cloudy';
}

/**
 * Whether fog is likely enough to mention: the short-range model's visibility where it reaches, FMI's fog class
 * beyond. Neither is ever worth more than "take care". Against 98 stations on one foggy December morning, the
 * densest fog class came with visibility under 1 km in 6 hours of 173.
 */
export const misty = (vis, fog) => (vis != null ? vis < 2000 : fog >= 2);

export const LEVELS = ['Good', 'Take care', 'Poor', 'Avoid'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/**
 * How hard is driving at this point at this moment?
 * 0 good, 1 take care, 2 poor, 3 avoid. null when the forecast does not reach.
 */
export function grade(plan, p, ms, left = ms) {
  const i = Math.round((ms - plan.start) / HOUR);
  const now = p.w[i];
  if (!now || now[0] == null) return { level: null, word: 'No forecast' };
  const [temp, rawMm, wind, gust, sym, fog] = now;
  const mm = rawMm ?? 0;
  const kind = kindOf(sym);
  let level = 0;
  let word = cap(kind);
  let sky = 0; // what the weather and its warnings make of it, leaving out Fintraffic's word on the road itself
  const pave = (l, w) => { if (l > level) { level = l; word = w; } };
  const raise = (l, w) => { sky = Math.max(sky, l); pave(l, w); };

  if (kind === 'snow') {
    if (mm >= 1.5) raise(3, 'Heavy snow');
    else if (mm >= 0.5) raise(2, 'Snow');
    else raise(1, 'Light snow');
    if ((gust ?? wind ?? 0) >= 14 && mm >= 0.2) raise(Math.min(3, level + 1), 'Blowing snow');
  } else if (kind === 'sleet') {
    if (mm >= 0.3) raise(2, 'Sleet'); else raise(1, 'Light sleet');
  } else if (kind === 'rain' || kind === 'thunder') {
    if (temp <= 0) raise(3, 'Freezing rain');
    else if (temp <= 1) raise(2, 'Rain near freezing');
    else if (mm >= 4) raise(2, 'Heavy rain');
    else if (kind === 'thunder') raise(1, 'Thunder');
    else if (mm >= 0.3) raise(1, 'Rain');
    else word = 'Light rain';
  } else if (kind === 'fog') raise(1, 'Fog');

  // Wet within the last six hours and now around or below freezing: slush or ice.
  if (temp <= 0.5) {
    let wet = 0;
    for (let k = Math.max(0, i - 6); k < i; k++) wet += p.w[k]?.[1] ?? 0;
    if (wet >= 0.3) raise(1, 'Possible ice or slush');
  }
  if (gust >= 25) raise(3, 'Storm gusts');
  else if (gust >= 20) raise(2, 'Strong gusts');
  else if (gust >= 15) raise(1, 'Gusty');

  // Fintraffic's own road-surface forecast, where it reaches (about 12 h). Where it stops, a bad road is taken to
  // stay bad for every drive that leaves that day: otherwise an hour would look better merely for having no forecast.
  let blind = false; let way = null; let state = null;
  const sameDay = (t) => ms > t && ms - left < 24 * HOUR && dayKey(left) === dayKey(t);
  if (p.road?.length) {
    const near = p.road.reduce((a, b) => (Math.abs(b[0] - ms) < Math.abs(a[0] - ms) ? b : a));
    const covered = Math.abs(near[0] - ms) <= 3 * HOUR;
    blind = !covered && near[1] > 0 && near === p.road.at(-1) && sameDay(near[0]);
    if (covered || blind) {
      way = [0, 2, 3][near[1]]; state = near[2] ?? null;
      if (way) pave(way, `${way === 3 ? 'Very poor' : 'Poor'} road surface${blind ? ' at last report' : ''}`);
    }
  }
  // Where the forecast leaves out this stretch but not the others, say so; near freezing that alone calls for care.
  const bare = !p.road?.length && plan.roadsTo != null && (ms <= plan.roadsTo + 3 * HOUR || sameDay(plan.roadsTo));
  if (bare && temp <= 2) pave(1, 'No road-surface data');
  // MEPS reaches only about 60 h, so it may add caution but never more than one step:
  // otherwise a day would look better merely for being further away.
  const [vis, mm2] = p.m?.[i] ?? [];
  if (misty(vis, fog)) raise(1, 'Fog possible');
  const disputed = mm2 != null && Math.abs(mm2 - mm) >= 0.3 && Math.min(mm, mm2) < 0.1;
  const warnings = (p.warn ?? []).filter((k) => ms >= plan.warnings[k].from && ms <= plan.warnings[k].to);
  for (const k of warnings) raise({ yellow: 1, orange: 2, red: 3 }[plan.warnings[k].colour] ?? 1, `${cap(plan.warnings[k].colour)} warning area`);

  return { level, word, sky, way, state, bare, temp, mm, wind, gust, kind, vis, disputed, blind, warnings, dark: sunHeight(ms, p.lat, p.lon) < -6 };
}

// Cost of one hour at each level. An "avoid" hour outweighs a whole wet day.
const COST = [0, 1, 4, 20];
const PER_HOUR = 0.3; // each hour behind the wheel, so ties go to the shorter road
const PER_DARK_HOUR = 0.15;
const PER_NIGHT_HOUR = 1.5; // 23:00 to 05:00, when drivers fall asleep, light or dark

/** What a road-works site means for a car passing at a given time, or null if it is not in force. */
export function passing(work, ms) {
  const parts = work.parts.filter((p) => ms >= p.from && (!p.to || ms <= p.to));
  if (!parts.length) return null;
  const { y, m, d, h, min } = localParts(ms);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); const now = h * 60 + min;
  const out = { closed: false, busy: false, minutes: 0, parts };
  for (const p of parts) {
    // Without stated hours, assume the crew is there.
    const busy = !p.hours.length || p.hours.some(([on, a, b]) => (b > a ? on === day && now >= a && now < b : (on === day && now >= a) || ((on + 1) % 7 === day && now < b)));
    if (p.closed) out.closed = true;
    if (busy) out.busy = true;
    const slow = p.limit && p.limit < 80 ? ((p.metres ?? 500) / 1000) * (60 / p.limit - 60 / 80) : 0;
    const wait = busy ? (p.delay ?? (p.stops ? 4 : 0) + (p.lights ? 2 : 0)) : p.lights ? 1 : 0;
    out.minutes = Math.max(out.minutes, slow + wait);
  }
  return out;
}
// Points per hour lost at road works, and for a closed road. Weather should decide unless the road is shut.
const PER_HOUR_LOST = 2;
const CLOSED = 20;

/** Towns a road passes between its ends, in order. */
export const townsOn = (route) => {
  const ends = [route.points[0].name, route.points.at(-1).name];
  return [...new Set(route.points.map((p) => p.name))].filter((n) => n && !ends.includes(n));
};
/**
 * The stops on a road: [{ h, hours }], h being hours of driving before the stop. The traveller's own choice is
 * plan.rest = { place, hours }, where a missing place means halfway. Without one, half an hour after every two and
 * a half: a guess, the same for every road of a trip so that none looks quicker for having skipped a rest.
 */
export function pauses(plan, r) {
  const route = plan.routes[r]; const { place, hours } = plan.rest ?? {};
  if (hours != null) {
    const there = place ? route.points.filter((p) => p.name === place) : [];
    return hours ? [{ h: there.length ? there[Math.floor(there.length / 2)].h : route.hours / 2, hours }] : [];
  }
  const n = Math.floor((Math.min(...plan.routes.map((x) => x.hours)) - 0.01) / 2.5);
  return Array.from({ length: Math.max(0, n) }, (_, k) => ({ h: (route.hours * (k + 1)) / (n + 1), hours: 0.5 }));
}
/** Hours since leaving, stops included, on reaching the spot that is h hours of driving away. */
export const elapsed = (stops, h) => stops.reduce((t, s) => (s.h < h ? t + s.hours : t), h);

/** The verdict is for the drive, not its worst minute: twenty bad minutes, or a tenth of a short hop, make it poor. */
const judge = (at, hours) => (at[3] > 0 ? 3 : at[2] >= Math.min(1 / 3, hours / 10) ? 2 : at[2] > 0 || at[1] >= hours / 10 ? 1 : 0);

/** Drive one route leaving at a given time. */
export function drive(plan, r, depart) {
  const route = plan.routes[r];
  const rests = pauses(plan, r);
  const breaks = rests.reduce((t, s) => t + s.hours, 0);
  // A road that misses the town chosen for the stop can be looked at, but is not advised.
  const off = !!plan.rest?.place && plan.routes.some((x) => townsOn(x).includes(plan.rest.place)) && !townsOn(route).includes(plan.rest.place);
  let risk = 0; let worst = 0; let dark = 0; let known = 0; let disputed = 0; let night = 0; let blind = 0; let bare = 0;
  const { h: h0, min: m0 } = localParts(depart);
  const hoursAt = [0, 0, 0, 0]; const skyAt = [0, 0, 0, 0]; const wayAt = [0, 0, 0, 0]; const states = [{}, {}, {}, {}];
  const stops = route.points.map((p, i, all) => {
    const after = elapsed(rests, p.h);
    const ms = depart + after * HOUR;
    const g = grade(plan, p, ms, depart);
    const dt = ((all[i + 1]?.h ?? p.h) - (all[i - 1]?.h ?? p.h)) / 2;
    const clockHour = (h0 + m0 / 60 + after) % 24;
    if (clockHour >= 23 || clockHour < 5) night += dt;
    if (g.level !== null) {
      known += dt; risk += COST[g.level] * dt; hoursAt[g.level] += dt;
      worst = Math.max(worst, g.level);
      if (g.dark) dark += dt;
      if (g.disputed) disputed += dt;
      if (g.blind) blind += dt;
      skyAt[g.sky] += dt;
      if (g.bare) bare += dt;
      if (g.way !== null) { wayAt[g.way] += dt; if (g.state) states[g.way][g.state] = (states[g.way][g.state] ?? 0) + dt; }
    }
    return { ...g, p, ms, dt };
  });
  let lost = 0; let closed = false; const works = [];
  for (const w of route.works ?? []) {
    const ms = depart + elapsed(rests, w.h) * HOUR;
    const s = passing(plan.works[w.k], ms);
    if (!s) continue;
    // A street closed near either end has a way round; on the open road it may not.
    const shut = s.closed && !w.end;
    if (shut) { closed = true; worst = 3; }
    lost += s.minutes;
    works.push({ ...w, ...s, shut, ms, site: plan.works[w.k] });
  }
  const verdict = closed ? 3 : judge(hoursAt, route.hours);
  // The same verdict in its two halves. The road has none where Fintraffic speaks for less than half the drive.
  const told = wayAt.reduce((a, b) => a + b, 0);
  const way = closed ? 3 : told && told >= known / 2 ? judge(wayAt, route.hours) : null;
  const state = way && !closed ? Object.entries(states[wayAt.findLastIndex((h) => h > 0)]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null : null;
  const covered = route.hours ? known / route.hours : 0;
  return { r, depart, arrive: depart + (route.hours + breaks) * HOUR, stops, rests, breaks, off, verdict, risk, worst, dark, night, disputed, blind, bare, sky: judge(skyAt, route.hours), way, state, covered, hoursAt, works, lost, closed, score: risk + (closed ? CLOSED : 0) + PER_HOUR_LOST * lost / 60 + PER_HOUR * route.hours + PER_DARK_HOUR * dark + PER_NIGHT_HOUR * night };
}

/** Consecutive points sharing the same trouble, for plain-language summaries. */
export function troubles(d) {
  const out = [];
  for (const s of d.stops) {
    const last = out.at(-1);
    if (s.level > 0 && last?.open && last.word === s.word) { last.to = s.ms; last.end = s.p.name; } else if (s.level > 0) out.push({ word: s.word, level: s.level, from: s.ms, to: s.ms, start: s.p.name, end: s.p.name, open: true });
    else if (last) last.open = false;
  }
  return out;
}

// Scores this close are as good as equal: five minutes of "take care" for each hour of driving.
export const same = (d) => ((d.arrive - d.depart) / HOUR - (d.breaks ?? 0)) / 12;

/** Which road to take at one departure. Near-equal roads count as a tie, and the quickest wins it. */
export function bestRoad(drives) {
  const known = drives.filter((d) => d.covered >= 0.95 && !d.off);
  if (!known.length) return null;
  const top = Math.min(...known.map((d) => d.score));
  const close = known.filter((d) => d.score - top < same(d));
  const pick = close.reduce((a, b) => (b.arrive < a.arrive ? b : a));
  return { ...pick, tie: close.length > 1 && close.length === drives.length };
}

/** For each day, the best road at each of its 24 hours; null where the hour is gone or has no full forecast. */
export const hourly = (plan) => plan.trip.days.map((day) => Array.from({ length: 24 }, (_, h) => day + h * HOUR)
  .map((t) => (t < plan.now ? null : bestRoad(plan.routes.map((_, r) => drive(plan, r, t))))));

/** The best drive of each day, best day first: the best verdict, then the lowest score, then among near-equals the most daylight. */
export function recommend(plan, hours = hourly(plan)) {
  return plan.trip.days.map((day, i) => {
    // In the evening, whatever is left of today.
    const last = day + plan.trip.hours[1] * HOUR < plan.now ? 23 : plan.trip.hours[1];
    const ds = hours[i].slice(plan.trip.hours[0], last + 1).filter(Boolean).sort((a, b) => a.verdict - b.verdict || a.score - b.score || a.depart - b.depart);
    return ds.length ? ds.filter((d) => d.verdict === ds[0].verdict && d.score - ds[0].score < same(d)).reduce((a, b) => (b.dark < a.dark - 0.1 ? b : a)) : null;
  }).filter(Boolean).sort((a, b) => a.verdict - b.verdict || a.score - b.score);
}

/** Late, but not absurd: off after five in the morning, there by two at night. */
const bearable = (d) => localParts(d.depart).h >= 5 && (dayKey(d.arrive) === dayKey(d.depart) || d.arrive <= d.depart + 21 * HOUR && localParts(d.arrive - 1).h < 2);
/**
 * One better departure worth naming, or null. First a better verdict the same day; then one that costs a late
 * evening; then, for someone about to leave, the soonest day that is better; last, a merely smoother hour,
 * unless the drive is good as it is.
 */
export function suggest(d, { hours, picks, leaving }) {
  const top = picks.find((x) => dayKey(x.depart) === dayKey(d.depart));
  if (top && top.verdict < d.verdict) return { kind: 'best', to: top };
  const late = hours.filter((x) => x && x.verdict < d.verdict && bearable(x)).sort((a, b) => a.verdict - b.verdict || a.score - b.score)[0];
  if (late) return { kind: 'late', to: late };
  const next = leaving && picks.filter((x) => x.depart > d.depart && x.verdict < d.verdict).sort((a, b) => a.depart - b.depart)[0];
  if (next) return { kind: 'wait', to: next };
  return top && d.verdict && top.verdict === d.verdict && d.score - top.score > same(d) ? { kind: 'best', to: top } : null;
}

const KINDS = [['icy', /near freezing|Freezing rain/], ['rain', /[Rr]ain|Thunder/], ['snow', /[Ss]now/], ['sleet', /[Ss]leet/], ['ice', /ice or slush/], ['surface', /road surface/], ['unknown', /road-surface data/], ['fog', /[Ff]og/], ['wind', /[Gg]ust/], ['warning', /warning area/]];
/**
 * The main reason one drive beats another: { kind, hours }, or { kind } alone when the trouble is
 * milder rather than shorter. Null when nothing stands out, as between near-equals.
 */
export function whyBetter(a, b) {
  if (b.closed && !a.closed) return { kind: 'closed' };
  if (b.score - a.score < same(a)) return null;
  const sum = (d) => d.stops.reduce((o, s) => {
    if (!s.level) return o;
    const k = KINDS.find(([, r]) => r.test(s.word))?.[0] ?? 'warning';
    o[k] ??= { hours: 0, cost: 0 }; o[k].hours += s.dt; o[k].cost += COST[s.level] * s.dt;
    return o;
  }, {});
  const [x, y] = [sum(a), sum(b)];
  const gains = Object.keys(y).map((kind) => ({ kind, hours: y[kind].hours - (x[kind]?.hours ?? 0), gain: y[kind].cost - (x[kind]?.cost ?? 0) }));
  gains.push({ kind: 'works', hours: (b.lost - a.lost) / 60, gain: PER_HOUR_LOST * (b.lost - a.lost) / 60 });
  const longer = (b.arrive - b.depart - a.arrive + a.depart) / HOUR;
  gains.push({ kind: 'quicker', hours: longer, gain: PER_HOUR * longer });
  const top = gains.sort((p, q) => q.gain - p.gain)[0];
  return top.hours >= 1 / 12 ? { kind: top.kind, hours: top.hours } : { kind: 'milder' };
}
