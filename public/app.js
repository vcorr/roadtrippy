/* global L */
import { HOUR, LEVELS, TZ, bestRoad, clock, dayKey, dayName, drive, kindOf, recommend, same, sunHeight } from './core.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cls = (l) => (l === null ? 'lx' : `l${l}`);
const deg = (t) => { const n = Math.round(t); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}°`; };
const dur = (h) => { const m = Math.round(h * 60); const r = Math.max(5, Math.round(m / 5) * 5); return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h${r % 60 ? ` ${r % 60} min` : ''}`; };
const store = { get: () => { try { return localStorage.getItem('trip'); } catch { return null; } }, set: (v) => { try { localStorage.setItem('trip', v); } catch { /* private mode */ } } };
const HALF = HOUR / 2;
/** The verdict in words, with how long the bad part lasts when it is bad. */
const amount = (x) => (x.closed ? 'Road closed' : `${LEVELS[x.verdict]}${x.verdict >= 2 ? ` ${dur(x.hoursAt.slice(x.verdict).reduce((a, b) => a + b, 0))}` : ''}`);

const CLOUD = '<path d="M7 15a4 4 0 1 1 .8-7.9A5 5 0 0 1 17.300 8.500 3.300 3.300 0 0 1 17 15z"/>';
const ICON = {
  clear: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400"/>',
  night: '<path d="M19 14.500A7.500 7.500 0 1 1 9.500 5a6 6 0 0 0 9.500 9.500z"/>',
  cloudy: `<g transform="translate(0 2)">${CLOUD}</g>`,
  rain: `${CLOUD}<path d="m9 18-1 3M13 18l-1 3M17 18l-1 3"/>`,
  sleet: `${CLOUD}<path d="m9 18-1 3M16.500 18l-1 3M12.500 19.500h.01"/>`,
  snow: `${CLOUD}<path stroke-width="2.600" d="M8 18.500h.01M12 20.500h.01M16 18.500h.01"/>`,
  thunder: `${CLOUD}<path d="m13 15-2.500 3.500h3L11 22"/>`,
  fog: '<path d="M4 7h12M8 11h12M4 15h13M8 19h9"/>',
  ice: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500"/>',
  wind: '<path d="M3 9h11a2.500 2.500 0 1 0-2.500-2.500M3 13h15a2.500 2.500 0 1 1-2.500 2.500M3 17h7"/>',
  car: '<path d="M5 10l1.800-4.500h10.400L19 10M4 10h16v4.500H4zM7 12.300h.01M17 12.300h.01M7 17c2 1-2 2.500 0 4.500M17 17c2 1-2 2.500 0 4.500"/>',
  cone: '<path d="M10.500 4h3l4 14h-11zM9 10h6M7.800 14h8.400M4 19.500h16"/>',
  alert: '<path d="M12 4 3 20h18zM12 10v4M12 17h.01"/>',
};
const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
const SLIPPERY = 'Slippery road warning';
const warnName = (w) => (w.code === 'trafficWeather' ? SLIPPERY : 'FMI warning');
/** The picture for a graded point: what matters most there. */
function iconFor(s) {
  const w = s.word.toLowerCase();
  if (/fog|visib/.test(w)) return 'fog';
  if (/ice|surface/.test(w)) return 'ice';
  if (/gust/.test(w)) return 'wind';
  if (/warning/.test(w)) return s.warnings.some((k) => plan.warnings[k].code === 'trafficWeather') ? 'car' : 'alert';
  if (s.kind === 'clear') return s.dark ? 'night' : 'clear';
  return ICON[s.kind] ? s.kind : 'cloudy';
}

// The map: drawn from our own coastline and lakes, so it needs no tile service.
const map = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 3, maxZoom: 11, zoomSnap: 0.25, maxBounds: [[-60, -90], [85, 140]] }).setView([64.5, 26], 5);
L.control.zoom({ position: 'topright' }).addTo(map);
for (const [name, z] of [['warn', 340], ['wx', 350], ['others', 410], ['chosen', 420], ['tap', 430]]) map.createPane(name).style.zIndex = z;
map.getPane('wx').style.pointerEvents = 'none';
fetch('base.json').then((r) => r.json()).then((b) => {
  const add = (rings, className) => L.polygon(rings, { className, fillOpacity: 1, interactive: false, smoothFactor: 0.6, pane: 'tilePane', renderer: base }).addTo(map);
  add(b.land.map((r) => [r]), 'land'); add(b.finland.map((r) => [r]), 'finland'); add(b.lakes, 'lake');
});
const base = L.svg({ pane: 'tilePane', padding: 0.5 });
const lines = L.layerGroup().addTo(map);
const areas = L.layerGroup().addTo(map);
const pins = L.layerGroup().addTo(map);
let sky; let plan; let picks = []; let now; let ticks = []; let tags = [];

function show(p) {
  plan = p;
  picks = recommend(p);
  now = picks[0] ? { r: picks[0].r, depart: picks[0].depart, auto: true } : { r: 0, depart: Math.max(Math.ceil(p.now / HALF) * HALF, p.trip.days[0] + 9 * HOUR), auto: true };
  setDay(dayKey(now.depart));
  $('result').hidden = false;
  search(false);
  $('status').textContent = picks.length ? '' : 'No full forecast for those days yet.';
  $('picks').innerHTML = p.trip.days.filter((t) => t + 23.5 * HOUR >= p.now).map((t) => {
    const x = picks.find((q) => dayKey(q.depart) === dayKey(t));
    return `<button class="pick ${x ? cls(x.verdict) : 'lx'}" id="day${dayKey(t)}" data-day="${dayKey(t)}"><span>${dayName(t, 'short')}${x ? ` <i>${clock(x.depart)}</i>${x === picks[0] && picks.length > 1 ? ' <b aria-label="best day">★</b>' : ''}` : ''}<small>${x ? amount(x) : 'No forecast'}</small></span></button>`;
  }).join('');
  $('picks').hidden = $('picks').children.length < 2;
  $('picks').classList.toggle('many', $('picks').children.length > 3);
  tags = p.routes.map((r, i) => labelSpot(p, r, i));
  about();
  $('picks').querySelector(`[data-day="${dayKey(now.depart)}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  bars();
  render(); // first, so the panel has its real height when the map is fitted above it
  fit();
  render();
}

/** The slider covers one day, in half hours. */
function setDay(k) {
  const start = plan.trip.days.find((t) => dayKey(t) === k);
  ticks = Array.from({ length: 48 }, (_, i) => start + i * HALF);
  $('slider').max = 47;
}

/** Where a road is furthest from the others: the clearest place to name it. */
function labelSpot(p, r, i) {
  const rest = p.routes.filter((_, j) => j !== i).flatMap((x) => x.points);
  if (!rest.length) return r.points[Math.floor(r.points.length / 2)];
  const gap = (a) => Math.min(...rest.map((b) => (a.lat - b.lat) ** 2 + ((a.lon - b.lon) * 0.45) ** 2));
  return r.points.map((a) => ({ a, g: gap(a) })).sort((x, y) => y.g - x.g)[0].a;
}

let moved = false; let fitting = false; // whether the user has panned or zoomed: then the view is theirs
map.on('dragstart zoomstart', () => { if (!fitting) moved = true; });
function fit() {
  const all = plan.routes.flatMap((r) => r.points.map((x) => [x.lat, x.lon]));
  fitting = true;
  map.fitBounds(all, { paddingTopLeft: [40, 52], paddingBottomRight: [46, $('panel').offsetHeight + 22], animate: false });
  fitting = false; moved = false;
}

function bars() {
  const start = plan.routes[0].points[0];
  $('bars').className = '';
  const [from, to] = plan.trip.hours;
  const list = ticks.filter((_, i) => i % 2 === 0).map((t, h) => {
    const d = (now.auto && bestRoad(plan.routes.map((_, i) => drive(plan, i, t)))) || drive(plan, now.r, t);
    return { t, h, d, ok: d.covered >= 0.95 && t >= plan.now, asked: h >= from && h <= to };
  });
  // Height is the ranking score. Hours as good as the day's best share its height, so the star is always among the shortest.
  const low = Math.min(...list.filter((x) => x.ok && x.asked).map((x) => x.d.score));
  const quick = Math.min(...plan.routes.map((r) => r.hours));
  $('bars').innerHTML = list.map(({ t, h, d, ok, asked }) => {
    const score = asked && d.score - low < same(d) ? low : d.score;
    const star = picks.some((p) => p.depart === t && (now.auto || p.r === now.r));
    return `<i class="${ok ? cls(d.verdict) : 'lx'}${star ? ' star' : ''}${asked ? '' : ' off'}" style="left:${(200 * h / 47).toFixed(2)}%;--h:${ok ? Math.min(1, 0.08 + 0.92 * Math.sqrt(score / quick / 5)).toFixed(3) : 0.04}"></i>`;
  }).join('');
  // Daylight behind the bars: light by day, dark by night, blended through twilight.
  const shade = (t) => Math.round(100 * Math.max(0, Math.min(1, -sunHeight(t, start.lat, start.lon) / 6)));
  $('bars').style.background = `linear-gradient(90deg, ${ticks.map((t, i) => `color-mix(in srgb, var(--night) ${shade(t)}%, var(--day)) ${((100 * i) / (ticks.length - 1)).toFixed(1)}%`).join()}) content-box`;
}

/** The longest stretch at the drive's worst level: what a driver should know first. */
function worstSpot(x) {
  const top = Math.max(...x.stops.map((s) => s.level ?? 0));
  if (!top) return null;
  let best = null; let run = null;
  for (const s of x.stops) {
    if (s.level === top) { if (run?.word !== s.word) run = { word: s.word, all: [], h: 0 }; run.all.push(s); run.h += s.dt; if (!best || run.h > best.h) best = run; } else run = null;
  }
  const mid = best.all[Math.floor((best.all.length - 1) / 2)];
  return { ...mid, word: / warning area$/.test(best.word) ? warnName(plan.warnings[mid.warnings[0]]) : best.word };
}

/** An hour of the same day with a better verdict, not picked because it means driving through the night. */
function passedOver(x) {
  const [from, to] = plan.trip.hours;
  return ticks.filter((t, i) => i % 2 === 0 && i / 2 >= from && i / 2 <= to && t >= plan.now)
    .map((t) => bestRoad(plan.routes.map((_, i) => drive(plan, i, t))))
    .filter((y) => y && y.verdict < x.verdict && y.night > x.night).sort((a, b) => a.score - b.score)[0];
}

let worstPin = null; // the marker the one-line summary points at
let open = false; // whether all the details are showing
let d; let queued = false; let telling;
function update() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; render(); });
}
function render() {
  const all = plan.routes.map((_, i) => drive(plan, i, now.depart));
  const best = bestRoad(all);
  if (now.auto && best) now.r = best.r;
  d = all[now.r];
  $('slider').value = ticks.indexOf(now.depart);
  $('slider').setAttribute('aria-valuetext', `${dayName(d.depart)} ${clock(d.depart)}, ${LEVELS[d.verdict]}`);
  document.querySelectorAll('.pick').forEach((e) => e.setAttribute('aria-pressed', e.dataset.day === dayKey(now.depart)));

  const ok = d.covered >= 0.95;
  const time = {};
  for (const s of d.stops) if (s.level > 0 && !/ warning area$/.test(s.word)) { const w = (time[s.word] ??= { h: 0, s, l: s.level }); w.h += s.dt; }
  const bits = Object.entries(time).sort((a, b) => b[1].l - a[1].l || b[1].h - a[1].h).slice(0, 5)
    .map(([w, x]) => `<span class="bit">${icon(iconFor(x.s))}${esc(w)} ${dur(x.h)}</span>`).join('');
  // Warnings are counted by the time spent inside them, whatever else happens there.
  const inside = {};
  for (const s of d.stops) for (const n of new Set((s.warnings ?? []).map((k) => warnName(plan.warnings[k])))) inside[n] = (inside[n] ?? 0) + s.dt;
  const dim = d.dark >= 0.1 ? `<span class="bit">${icon('night')}Dark ${dur(d.dark)}</span>` : '';
  // Beyond about 60 h FMI's detailed model, and soon the warnings, run out: say so instead of sounding sure.
  const early = d.arrive - plan.now > 60 * HOUR;
  const again = early ? `<span class="bit">Early forecast, check again ${dayName(d.depart - 24 * HOUR, 'short')}</span>` : '';
  const shut = d.works.find((w) => w.shut);
  const spot = worstSpot(d);
  const say = shut ? '' : spot ? `${spot.word} around ${clock(spot.ms)} near ${esc(spot.p.name)}` : early ? 'Looks good so far' : 'No trouble on the way';
  const cones = shut ? `<span class="bit shut">${icon('alert')}Road closed: ${esc(siteName(shut.site))}</span>`
    : d.lost >= 3 ? `<span class="bit">${icon('cone')}Road works, about ${Math.round(d.lost)} min</span>` : '';
  const signs = Object.entries(inside).map(([n, h]) => `<span class="bit">${icon(n === SLIPPERY ? 'car' : 'alert')}${n} ${dur(h)}</span>`).join('');
  const via = (i) => esc(plan.routes[i].name);
  let road = '';
  if (plan.routes.length > 1 && best) {
    // Alike in the weather is not alike in length: a quarter of an hour is worth saying.
    const next = Math.min(...plan.routes.filter((_, i) => i !== best.r).map((x) => x.hours)) - plan.routes[best.r].hours;
    const mine = plan.routes[now.r].hours - plan.routes[best.r].hours;
    if (now.r !== best.r) road = `<button class="switch road-is">Switch to ${via(best.r)}: ${!best.tie ? 'better' : mine >= 0.25 ? `${dur(mine)} quicker` : 'much the same'}</button>`;
    else if (best.tie && next < 0.25) road = `<span class="bit road-is">${plan.routes.length > 2 ? 'All roads' : 'Both roads'} much the same</span>`;
    else road = `<span class="bit road-is">Best road: ${via(now.r)}${best.tie ? `, ${dur(next)} quicker` : ''}</span>`;
  }
  const rest = `${signs}${bits}${shut ? '' : cones}`;
  let least = '';
  if (picks[0] && d.depart === picks[0].depart && now.r === picks[0].r && d.verdict >= 2) {
    const kind = passedOver(d);
    least = `<span class="bit">${kind ? `${clock(kind.depart)} is milder, but arrives ${clock(kind.arrive)}` : 'Least bad time'}</span>`;
  }
  const rests = d.breaks ? `<span class="bit">${clock(d.arrive + d.breaks * HOUR)} with breaks</span>` : '';
  // Away from the day's best hour, by more than a near-tie: name it, and offer the way back.
  const top = picks.find((x) => dayKey(x.depart) === dayKey(d.depart));
  const back = top && ok && !road.includes('switch') && d.score - top.score > same(d) ? `<button class="switch" id="back">Best at ${clock(top.depart)}</button>` : '';
  $('now').innerHTML = `<strong>${dayName(d.depart, 'short')} ${clock(d.depart)} → ${clock(d.arrive)}</strong><span class="lvl ${ok ? cls(d.verdict) : 'lx'}">${ok ? LEVELS[d.verdict] : 'No forecast'}</span><span id="side">${plan.warnings.length ? `<button id="more" aria-label="${plan.warnings.length} warning${plan.warnings.length > 1 ? 's' : ''}" title="Warnings"><svg viewBox="0 0 24 24"><path d="M12 4 21 20H3zM12 10v4.5M12 17v.6"/></svg>${plan.warnings.length}</button>` : ''}<button id="change" aria-label="Change the trip" title="Change the trip"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg></button></span>${ok ? `<span class="what">${road}${back}${rests}${dim}${least}${again}</span><span class="what">${shut ? cones : ''}${say ? (spot ? `<button class="bit say" id="spot">${say}</button>` : `<span class="bit say">${say}</span>`) : ''}${rest ? `<button id="facts" aria-expanded="${open}">${open ? 'Less' : 'Details'}</button>` : ''}</span>${open ? `<span class="what">${rest}</span>` : ''}` : ''}`;

  clearTimeout(telling); // spoken once the slider rests, not at every step
  telling = setTimeout(() => { $('live').textContent = `${dayName(d.depart)} ${clock(d.depart)}, arriving ${clock(d.arrive)}, ${plan.routes[now.r].name}. ${ok ? LEVELS[d.verdict] : 'No forecast'}. ${spot ? `${spot.word} near ${spot.p.name}.` : ''}`; }, 600);

  lines.clearLayers();
  all.forEach((x, i) => {
    const mine = i === now.r;
    const pts = plan.routes[i].points;
    const whole = pts.flatMap((p) => p.line);
    const pane = mine ? 'chosen' : 'others';
    // Each point speaks for half the road on either side of it.
    const runs = (of) => x.stops.reduce((out, s, k) => {
      const before = k ? pts[k].line.slice(Math.floor(pts[k].line.length / 2)) : [];
      const after = pts[k + 1]?.line ?? [];
      const piece = [...before, ...after.slice(0, Math.floor(after.length / 2) + 1)];
      if (out.at(-1)?.v === of(s)) out.at(-1).line.push(...piece); else out.push({ v: of(s), line: piece });
      return out;
    }, []);
    if (mine) for (const q of runs((s) => Boolean(s.dark))) L.polyline(q.line, { className: `casing ${q.v ? 'dark' : 'lit'}`, weight: 11, pane, interactive: false }).addTo(lines);
    else L.polyline(whole, { className: 'casing', weight: 6, pane, interactive: false }).addTo(lines);
    for (const q of runs((s) => s.level)) L.polyline(q.line, { className: `road ${cls(q.v)}${mine ? '' : ' other'}`, weight: mine ? 5.5 : 3.5, pane, interactive: false }).addTo(lines);
    // Not by colour alone: poor stretches are dashed, stretches to avoid carry a solid line.
    if (mine) for (const q of runs((s) => s.level)) if (q.v >= 2) L.polyline(q.line, { className: 'mark', weight: 1.8, dashArray: q.v === 2 ? '1 7' : null, pane, interactive: false }).addTo(lines);
    if (!mine) L.polyline(whole, { className: 'hit', weight: 26, pane: 'tap' }).on('click', () => choose(i)).addTo(lines);
  });
  paintSky();
  paintWarnings();
  markers(all);
}

/** Official warnings in force at some time during this drive. */
const active = () => plan.warnings.filter((w) => w.from <= d.arrive && w.to >= d.depart);
function paintWarnings() {
  areas.clearLayers();
  for (const w of active()) for (const a of w.areas) L.polygon(a, { className: `warn ${esc(w.colour)}`, pane: 'warn', interactive: false, smoothFactor: 0.5 }).addTo(areas);
}

const siteName = (s) => [s.road ? `Road ${s.road}` : s.street, s.place].filter(Boolean).join(', ');
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function siteText(w) {
  const p = w.parts[0]; const any = (k) => w.parts.some((x) => x[k]);
  const facts = [
    w.closed && 'Road closed', any('detour') && 'Detour in use', any('stops') && 'Traffic stopped at times', any('lights') && 'Temporary lights, one direction at a time',
    any('narrow') && 'Lanes narrowed or closed', p.limit && `${p.limit} km/h${p.metres ? ` for ${p.metres >= 1000 ? `${p.metres / 1000} km` : `${p.metres} m`}` : ''}`,
  ].filter(Boolean);
  const days = [...new Set(p.hours.map(([k]) => k))].sort((a, b) => (a + 6) % 7 - (b + 6) % 7).map((k) => WEEK[k]);
  const crew = days.length ? `Work on ${days.length === 7 ? 'every day' : days.join(', ')}. ${w.busy ? 'Expect it when you pass.' : 'Nobody working when you pass.'}` : '';
  return `<b>${clock(w.ms)} ${esc(siteName(w.site))}</b><br>${{ works: 'Road works', accident: 'Accident', notice: 'Traffic notice' }[w.site.kind]}${facts.length ? `<br>${facts.join('<br>')}` : ''}${crew ? `<br>${crew}` : ''}`;
}
const POPUP = { maxWidth: 240, get autoPanPaddingTopLeft() { return [10, 40]; }, get autoPanPaddingBottomRight() { return [10, $('panel').offsetHeight + 10]; } };

function markers(all) {
  if (!d) return;
  pins.clearLayers();
  const taken = [];
  const size = map.getSize(); const floor = size.y - $('panel').offsetHeight - 20; // the part of the map in view
  const at = (p) => map.latLngToContainerPoint([p.lat, p.lon]);
  const clear = (q, w, h) => taken.every((t) => Math.abs(t.x - q.x) > (t.w + w) / 2 || Math.abs(t.y - q.y) > (t.h + h) / 2);
  const put = (p, html, opt = {}) => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html, iconSize: [0, 0] }), keyboard: false, ...opt }).addTo(pins);
  const pts = plan.routes[now.r].points;
  for (const [p, name] of [[pts[0], plan.trip.from], [pts.at(-1), plan.trip.to]]) {
    const q = at(p); const w = name.length * 8 + 24; const left = q.x + w > map.getSize().x - 8;
    put(p, `<div class="end${left ? ' left' : ''}">${esc(name)}</div>`, { interactive: false });
    taken.push({ x: q.x + (left ? -w / 2 : w / 2), y: q.y, w, h: 22 });
  }
  const pin = (s, up) => put(s.p, `<div class="pin ${cls(s.level)}${up ? ' up' : ''}"><b title="${esc(s.word)}">${icon(iconFor(s))}${deg(s.temp)}</b>${up ? '' : `<span>${esc(s.p.name)}</span>`}</div>`)
    .bindPopup(`<b>${clock(s.ms)} ${esc(s.p.name)}</b><br>${esc(s.word)}, ${deg(s.temp)}${s.mm >= 0.1 ? `<br>${s.mm.toFixed(1)} mm/h` : ''}${s.gust != null ? `<br>Gusts ${Math.round(s.gust)} m/s` : ''}${s.vis != null && s.vis < 5000 ? `<br>Visibility ${s.vis < 1000 ? `${Math.max(50, Math.round(s.vis / 50) * 50)} m` : `${Math.round(s.vis / 1000)} km`}` : ''}${s.disputed ? '<br>FMI’s forecasts disagree' : ''}`, POPUP);
  // The spot the summary names comes before anything else that wants the space.
  const named = new Set();
  const worst = worstSpot(d); worstPin = null;
  if (worst) {
    const s = d.stops.find((x) => x.ms === worst.ms); const q = at(s.p);
    const up = !clear(q, 40, 20);
    worstPin = pin(s, up).setZIndexOffset(600);
    named.add(s.p.name);
    taken.push({ x: q.x, y: q.y + (up ? -26 : 6), w: Math.max(56, s.p.name.length * 6.2), h: 36 });
  }
  plan.routes.forEach((r, i) => {
    const q = at(tags[i]); const w = Math.max(r.name.length * 6.6, 66) + 20;
    const inX = (v) => Math.max(w / 2 + 6, Math.min(map.getSize().x - w / 2 - 6, v)); const inY = (v) => Math.max(52, Math.min(floor - 6, v));
    // Nearest place, up, down or sideways, that is clear of everything already there.
    const steps = [0, -20, 20, -40, 40, -76, 76, -114, 114];
    const { x, y } = steps.flatMap((dy) => [0, -50, 50, -90, 90].map((dx) => ({ x: inX(q.x + dx), y: inY(q.y + dy), far: Math.abs(dy) + Math.abs(dx) * 1.6 })))
      .sort((a, b) => a.far - b.far).find((c) => clear(c, w + 4, 36)) ?? { x: inX(q.x), y: inY(q.y) };
    const spot = map.containerPointToLatLng([x, y]);
    put({ lat: spot.lat, lon: spot.lng }, `<button class="via ${cls(all[i].verdict)}${i === now.r ? ' on' : ''}" aria-pressed="${i === now.r}">${esc(r.name)}<br>${dur(r.hours)}</button>`, { zIndexOffset: 500 }).on('click', () => choose(i));
    taken.push({ x, y, w, h: 34 });
  });
  // One sign per warned region that has room for it.
  for (const w of active()) {
    for (const a of w.areas) {
      const box = L.latLngBounds(a); const c = box.getCenter();
      const q = map.latLngToContainerPoint(c);
      const wide = map.latLngToContainerPoint(box.getNorthEast()).x - map.latLngToContainerPoint(box.getSouthWest()).x;
      if (wide < 36 || q.x < 24 || q.x > size.x - 24 || q.y < 50 || q.y > floor || !clear(q, 32, 30)) continue;
      taken.push({ x: q.x, y: q.y, w: 30, h: 28 });
      put({ lat: c.lat, lon: c.lng }, `<button class="sign ${esc(w.colour)}" aria-label="${esc(w.title)}">${icon(w.code === 'trafficWeather' ? 'car' : 'alert')}</button>`)
        .bindPopup(`<b>${dayName(w.from, 'short')} ${clock(w.from)} – ${dayName(w.to, 'short')} ${clock(w.to)}</b><br>${esc(w.text)}`, POPUP);
    }
  }
  // Trouble first, then fill the gaps so the whole road is described.
  const order = d.stops.map((s, i) => ({ s, i })).slice(1, -1).sort((a, b) => (b.s.level ?? 0) - (a.s.level ?? 0) || Math.abs(a.i - d.stops.length / 2) - Math.abs(b.i - d.stops.length / 2));
  const cones = () => {
    for (const w of d.works) {
      const q = at(w);
      if (!w.shut && (w.minutes < 1 || !clear(q, 22, 22))) continue;
      taken.push({ x: q.x, y: q.y, w: 24, h: 24 });
      put(w, `<button class="cone${w.shut ? ' shut' : ''}" aria-label="${esc(siteName(w.site))}">${icon(w.shut ? 'alert' : 'cone')}</button>`).bindPopup(siteText(w), POPUP);
    }
  };
  let coned = false;
  for (const { s } of order) {
    if (!coned && !s.level) { cones(); coned = true; } // after trouble, before fair weather
    if (s.level === null || named.has(s.p.name)) continue;
    const q = at(s.p); const w = Math.max(56, s.p.name.length * 6.2);
    if (!clear(q, w + 6, 36)) continue;
    named.add(s.p.name);
    taken.push({ x: q.x, y: q.y, w, h: 34 });
    pin(s);
  }
  if (!coned) cones();
}

/** Rain, snow and fog, each spot shown as it will be when the car is nearest to it. */
function paintSky() {
  const f = plan.field;
  if (sky) { sky.remove(); sky = null; }
  const dark = d.dark >= 0.1 ? '<span class="ring">Driven in the dark</span>' : '';
  $('skykey').innerHTML = dark;
  if (!f?.points.length) return;
  const route = plan.routes[now.r].points;
  const pts = f.points.map((g) => {
    let best = Infinity; let h = 0;
    for (const p of route) { const q = (p.lat - g.lat) ** 2 + ((p.lon - g.lon) * 0.45) ** 2; if (q < best) { best = q; h = p.h; } }
    const w = g.w[Math.round((now.depart + h * HOUR - plan.start) / HOUR)];
    if (!w || w[1] == null) return null;
    const kind = kindOf(w[1]);
    const wet = ['rain', 'thunder', 'sleet', 'snow'].includes(kind) ? Math.min(1, 0.35 + Math.sqrt(w[0] ?? 0) * 0.5) : 0;
    return { ...g, rain: kind === 'rain' || kind === 'thunder' ? wet : kind === 'sleet' ? wet / 2 : 0, snow: kind === 'snow' ? wet : kind === 'sleet' ? wet / 2 : 0, fog: Math.min(1, (w[2] ?? 0) / 2) };
  }).filter(Boolean);
  const has = (k) => pts.some((p) => p[k] > 0.2);
  $('skykey').innerHTML = [['rain', 'Rain', '#5078dc'], ['snow', 'Snow', '#8255d7'], ['fog', 'Fog', '#6e7880']].filter(([k]) => has(k)).map(([, n, c]) => `<span style="--c:${c}">${n}</span>`).join('') + dark;
  if (!pts.length) return;
  const la = f.points.map((p) => p.lat); const lo = f.points.map((p) => p.lon);
  const pad = f.step;
  const [s, n, w, e] = [Math.min(...la) - pad, Math.max(...la) + pad, Math.min(...lo) - pad * 2.1, Math.max(...lo) + pad * 2.1];
  const merc = (y) => Math.log(Math.tan(Math.PI / 4 + (y * Math.PI) / 360));
  const W = 56; const H = 72;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); const img = x.createImageData(W, H);
  const [top, bottom] = [merc(n), merc(s)];
  const reach = (f.step * 1.5) ** 2;
  for (let j = 0; j < H; j++) {
    const lat = (Math.atan(Math.exp(top + ((bottom - top) * (j + 0.5)) / H)) * 360) / Math.PI - 90;
    for (let i = 0; i < W; i++) {
      const lon = w + ((e - w) * (i + 0.5)) / W;
      let [sum, rain, snow, fog] = [0, 0, 0, 0];
      for (const p of pts) {
        const q = (p.lat - lat) ** 2 + ((p.lon - lon) / 2.1) ** 2;
        if (q > reach) continue;
        const k = (1 - q / reach) ** 2; sum += k; rain += k * p.rain; snow += k * p.snow; fog += k * p.fog;
      }
      if (!sum) continue;
      const rim = Math.min(i + 0.5, W - i - 0.5, (j + 0.5) * (W / H), (H - j - 0.5) * (W / H)) / (W * 0.16);
      const edge = Math.min(1, sum / 0.7) * Math.min(1, rim) ** 1.5;
      [rain, snow, fog] = [rain / sum, snow / sum, fog / sum];
      const a = Math.max(rain, snow, fog); const t = rain + snow + fog || 1;
      const o = (j * W + i) * 4;
      // rain blue, snow violet, fog grey
      for (const [k, v] of [[0, [20, 130, 110]], [1, [90, 85, 120]], [2, [215, 215, 128]]]) img.data[o + k] = (v[0] * rain + v[1] * snow + v[2] * fog) / t;
      img.data[o + 3] = 185 * a * edge;
    }
  }
  x.putImageData(img, 0, 0);
  sky = L.imageOverlay(c.toDataURL(), [[s, w], [n, e]], { pane: 'wx', interactive: false }).addTo(map);
}

/** To a day's best hour and road. */
function goto(k) {
  const x = picks.find((q) => dayKey(q.depart) === k);
  setDay(k);
  now = { r: x?.r ?? now.r, depart: x?.depart ?? Math.max(ticks[18], Math.ceil(plan.now / HALF) * HALF), auto: true };
  map.closePopup(); bars(); render();
}

/** Tapping another road holds it still; tapping the best one goes back to following the best. */
function choose(i) { now.r = i; now.auto = i === bestRoad(plan.routes.map((_, k) => drive(plan, k, now.depart)))?.r; bars(); render(); document.querySelector('.via.on')?.focus({ preventScroll: true }); }

function about() {
  const stamp = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(plan.issued ?? plan.now);
  $('infotext').innerHTML = `${plan.warnings.map((w) => `<p><strong>${esc(w.title)}</strong><br>${esc(w.text)}</p>`).join('')}${plan.missing.length ? `<p><strong>Not available just now: ${esc(plan.missing.join(', '))}.</strong></p>` : ''}
  <p>On the map, blue is rain, violet is snow and grey is fog, each as it will be when you are nearest to it.</p>
  <p>${plan.issued ? 'Forecast issued by FMI' : 'Forecast fetched'} ${stamp}. A guide, not a guarantee.</p>
  <p><a href="https://en.ilmatieteenlaitos.fi/open-data">Finnish Meteorological Institute</a>. Road surfaces, road works and closures: <a href="https://www.digitraffic.fi/en/">Fintraffic / digitraffic.fi</a>, CC BY 4.0. Routes by <a href="https://www.graphhopper.com/">GraphHopper</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Coastline and lakes from Natural Earth.</p>`;
}

// Once there is an answer the search folds away; the map already names both ends of the trip.
function search(open) {
  document.body.classList.toggle('found', !open);
  document.body.classList.toggle('asking', open);
  if (open) { $('q').focus(); $('q').select(); } else $('q').blur();
}
$('q').addEventListener('focus', () => { if (plan) document.body.classList.add('asking'); });
document.addEventListener('pointerdown', (e) => { if (plan && !$('go').disabled && !e.target.closest('#ask, #change')) search(false); }, true);
$('ask').addEventListener('keydown', (e) => { if (e.key === 'Escape' && plan) { search(false); $('change').focus(); } });

async function ask(q) {
  $('go').disabled = true;
  document.body.classList.add('busy');
  $('status').textContent = 'Checking every road…';
  try {
    const res = await fetch(`/api/plan?q=${encodeURIComponent(q)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    store.set(q);
    show(body);
  } catch (e) {
    const why = e instanceof TypeError || e instanceof SyntaxError ? 'No answer from the server. Try again.' : e.message;
    document.body.classList.remove('found', 'asking');
    $('status').textContent = plan ? `${why} Still showing ${plan.trip.from} to ${plan.trip.to}.` : why;
  } finally { $('go').disabled = false; document.body.classList.remove('busy'); }
}

map.fitBounds([[59.8, 20.6], [70.1, 31.5]], { paddingTopLeft: [10, 10], paddingBottomRight: [10, $('panel').offsetHeight + 10], animate: false });
moved = false;
const preview = document.documentElement.dataset.preview;
$('ask').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  $('q').blur();
  if (preview) $('status').textContent = 'This preview holds one saved trip.';
  else if (q) ask(q);
});
for (const id of ['slider', 'picks']) $(id).addEventListener('pointerdown', () => { if (plan && !$('go').disabled) $('status').textContent = ''; });
$('slider').addEventListener('input', (e) => { now.depart = Math.max(ticks[+e.target.value], Math.ceil(plan.now / HALF) * HALF); map.closePopup(); update(); });
$('picks').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (b) goto(b.dataset.day); });
$('now').addEventListener('click', (e) => { if (e.target.closest('#facts')) { open = !open; render(); if (!moved) { fit(); render(); } $('facts')?.focus(); }
  if (e.target.closest('#change')) search(true);
  if (e.target.closest('#more')) $('info').showModal();
  if (e.target.closest('#spot')) worstPin?.openPopup();
  if (e.target.closest('#back')) { goto(dayKey(now.depart)); $('slider').focus({ preventScroll: true }); } else if (e.target.closest('.switch')) { now.auto = true; bars(); render(); document.querySelector('.via.on')?.focus({ preventScroll: true }); } });
$('credit').addEventListener('click', () => $('info').showModal());
$('close').addEventListener('click', () => $('info').close());
map.on('zoomend', () => { map.getContainer().classList.toggle('close', map.getZoom() > 9); if (plan) markers(plan.routes.map((_, i) => drive(plan, i, now.depart))); });
map.on('resize', () => { if (plan) { if (!moved) fit(); update(); } });

if (preview) {
  const p = await (await fetch('preview.json')).json();
  $('q').value = p.text;
  show(p);
} else if (store.get()) {
  $('q').value = store.get();
  $('status').textContent = 'Tap the arrow to check this trip again.';
} else {
  $('status').innerHTML = `Type a trip in Finland. I’ll find the best hour and road.<span>${['Tampere to Kajaani, Sat or Sun', 'Helsinki to Rovaniemi this weekend'].map((t) => `<button class="try">${t}</button>`).join('')}</span>`;
  $('status').addEventListener('click', (e) => { const t = e.target.closest('.try')?.textContent; if (t) { $('q').value = t; ask(t); } });
}
