/* global L */
import { HOUR, TZ, bestRoad, elapsed, townsOn, clock, dayKey, dayName as nameDay, drive, kindOf, localParts, hourly, recommend, suggest, same, sunHeight, whyBetter } from './core.js';
import { PLACES } from './places.js';
import { TEXT } from './text.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cls = (l) => (l === null ? 'lx' : `l${l}`);
const deg = (t) => { const n = Math.round(t); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}°`; };
const dur = (h) => { const m = Math.round(h * 60); const r = Math.max(5, Math.round(m / 5) * 5); return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h${r % 60 ? ` ${r % 60} min` : ''}`; };
const store = { get: (k = 'trip') => { try { return localStorage.getItem(k); } catch { return null; } }, set: (v, k = 'trip') => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let lang = store.get('lang') === 'en' ? 'en' : 'fi';
let T = TEXT[lang];
const upper = (s) => s && s[0].toUpperCase() + s.slice(1);
const dayName = (ms, style = 'long') => upper(nameDay(ms, style, T.locale));
/** Light or dark: the device decides unless the traveller has. */
const device = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : device.matches);
if (['light', 'dark'].includes(store.get('look'))) document.documentElement.dataset.theme = store.get('look');
/** FMI writes its warnings in both languages. */
const own = (w, k) => (lang === 'fi' && w[`${k}Fi`]) || w[k];
const HALF = HOUR / 2;
/** The verdict in words, with how long the bad part lasts when it is bad. */
const amount = (x) => (x.closed ? T.closed : `${T.levels[x.verdict]}${x.verdict >= 2 ? ` ${dur(x.hoursAt.slice(x.verdict).reduce((a, b) => a + b, 0))}` : ''}`);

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
  cup: '<path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.500h1.500a2.500 2.500 0 0 1 0 5H16M8.500 3v2.500M12.500 3v2.500"/>',
  cone: '<path d="M10.500 4h3l4 14h-11zM9 10h6M7.800 14h8.400M4 19.500h16"/>',
  alert: '<path d="M12 4 3 20h18zM12 10v4M12 17h.01"/>',
};
const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;
/** Fintraffic's own map of the same road-surface forecast. */
const ROADS = 'https://liikennetilanne.fintraffic.fi/tie/saa_ja_keliolosuhteet/';
const SLIPPERY = 'Slippery road warning';
const warnName = (w) => (w.code === 'trafficWeather' ? SLIPPERY : 'FMI warning');
/** The picture for a graded point: what matters most there. */
function iconFor(s) {
  const w = s.word.toLowerCase();
  if (/fog|visib/.test(w)) return 'fog';
  if (/surface data/.test(w)) return ICON[s.kind] ? s.kind : 'cloudy';
  if (/ice|surface/.test(w)) return 'ice';
  if (/gust/.test(w)) return 'wind';
  if (/warning/.test(w)) return s.warnings.some((k) => plan.warnings[k].code === 'trafficWeather') ? 'car' : 'alert';
  if (s.kind === 'clear') return s.dark ? 'night' : 'clear';
  return ICON[s.kind] ? s.kind : 'cloudy';
}

// The map: drawn from our own coastline and lakes, so it needs no tile service.
const map = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 3, maxZoom: 11, zoomSnap: 0.25, maxBounds: [[-60, -90], [85, 140]] }).setView([64.5, 26], 5);
L.control.zoom({ position: 'topright' }).addTo(map);
for (const [name, z] of [['tint', 330], ['wx', 340], ['warn', 350], ['others', 410], ['chosen', 420], ['tap', 430], ['leads', 440]]) map.createPane(name).style.zIndex = z;
for (const p of ['wx', 'leads']) map.getPane(p).style.pointerEvents = 'none';
fetch('base.json').then((r) => r.json()).then((b) => {
  const add = (rings, className) => L.polygon(rings, { className, fillOpacity: 1, interactive: false, smoothFactor: 0.6, pane: 'tilePane', renderer: base }).addTo(map);
  add(b.land.map((r) => [r]), 'land'); add(b.finland.map((r) => [r]), 'finland'); add(b.lakes, 'lake');
});
const base = L.svg({ pane: 'tilePane', padding: 0.5 });
const lines = L.layerGroup().addTo(map);
const areas = L.layerGroup().addTo(map);
const pins = L.layerGroup().addTo(map);
let sky; let plan; let picks = []; let hours = []; let now; let ticks = []; let tags = [];

/** A card for each day the forecast reaches, and a star on the best of the first few on show. */
function tabs() {
  const days = plan.trip.days.filter((t) => picks.some((q) => dayKey(q.depart) === dayKey(t)) || dayKey(t) === anchor);
  const first = Math.max(0, days.findIndex((t) => dayKey(t) === anchor) - 1);
  const near = days.slice(first, first + 4).map(dayKey);
  const star = near.length > 1 && picks.find((x) => near.includes(dayKey(x.depart)));
  $('picks').innerHTML = days.map((t) => {
    // The whole day in a line, hour by hour; and the further off, the fainter, as the forecast is.
    const row = hours[plan.trip.days.indexOf(t)];
    const line = row.map((h, k) => `${h ? `var(--l${h.verdict})` : 'var(--line)'} ${(k / 0.24).toFixed(1)}% ${((k + 1) / 0.24).toFixed(1)}%`).join();
    const beyond = (t + 12 * HOUR - plan.now) / HOUR - DETAILED;
    const faint = beyond > 0 ? Math.max(0.6, 0.84 - beyond / 24 * 0.04).toFixed(2) : 1;
    const x = picks.find((q) => dayKey(q.depart) === dayKey(t));
    return `<button class="pick ${x ? cls(x.verdict) : 'lx'}" id="day${dayKey(t)}" data-day="${dayKey(t)}" style="--sure:${faint}"><span>${dayName(t, 'short')}${x ? ` <i class="${cls(x.verdict)}">${clock(x.depart)}</i>${x === star ? ` <b aria-label="${T.bestDay}">★</b>` : ''}` : ''}<small>${x ? amount(x) : T.word('No forecast')}${beyond > 0 ? `<span class="sr">, ${T.tentative}</span>` : ''}</small></span><u style="background:linear-gradient(90deg,${line})"></u></button>`;
  }).join('');
  $('picks').hidden = days.length < 2;
  $('picks').classList.toggle('many', days.length > 3);
}

const DETAILED = 60; // hours FMI's detailed model reaches; beyond it, and soon beyond the warnings, less is known
let anchor; // the day asked for: the cards start from the one before it
/** The soonest departure there still is. */
const soonest = () => Math.ceil(plan.now / HALF) * HALF;
function show(p) {
  plan = p;
  // The stop chosen for the last trip holds if this one passes the same town.
  try { p.rest = JSON.parse(store.get('rest')); } catch { p.rest = null; }
  if (p.rest?.place && !p.routes.some((r) => townsOn(r).includes(p.rest.place))) p.rest = null;
  hours = hourly(p);
  picks = recommend(p, hours);
  $('result').hidden = false;
  search(false);
  $('status').textContent = picks.length ? '' : T.none;
  tags = p.routes.map((r, i) => labelSpot(p, r, i));
  about();
  leave($('when').value);
  fit();
  render();
}

/** Go to the day asked for: its best departure, or this very moment. */
function leave(day) {
  now = { r: 0, depart: soonest(), auto: true };
  anchor = day || dayKey(now.depart);
  tabs();
  if (day) goto(day); else { setDay(anchor); bars(); render(); settle(); }
  reveal(anchor);
}
/** Bring a day's card into view, with the day before it alongside. */
function reveal(day, behavior = 'auto') {
  const card = document.getElementById(`day${day}`); if (!card) return;
  $('picks').scrollTo({ left: (card.previousElementSibling ?? card).offsetLeft - $('picks').firstElementChild.offsetLeft, behavior });
}

/** The same time of day, a day earlier or later. */
function step(n) {
  const i = plan.trip.days.findIndex((t) => dayKey(t) === dayKey(now.depart)) + n;
  const at = ticks.indexOf(now.depart);
  if (!plan.trip.days[i]) return;
  setDay(dayKey(plan.trip.days[i]));
  now.depart = Math.max(ticks[at], soonest());
  map.closePopup(); bars(); render(); settle();
  reveal(dayKey(now.depart), 'smooth');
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
/** Once a day is chosen, make sure its longer or shorter summary has not covered the road or left a gap. */
let fitted = 0;
function settle() { if (!moved && Math.abs($('panel').offsetHeight - fitted) > 6) { fit(); render(); } }
function fit() {
  fitted = $('panel').offsetHeight;
  const all = plan.routes.flatMap((r) => r.points.map((x) => [x.lat, x.lon]));
  fitting = true;
  map.fitBounds(all, { paddingTopLeft: [40, 52], paddingBottomRight: [46, $('panel').offsetHeight + 22], animate: false });
  fitting = false; moved = false;
}

function bars() {
  const start = plan.routes[0].points[0];
  $('bars').className = '';
  const list = ticks.filter((_, i) => i % 2 === 0).map((t, h) => {
    const d = (now.auto && bestRoad(plan.routes.map((_, i) => drive(plan, i, t)))) || drive(plan, now.r, t);
    return { t, h, d, ok: d.covered >= 0.95 && t >= plan.now };
  });
  // One height for each verdict, so that taller always means worse; the star names the hour to pick.
  $('bars').innerHTML = list.map(({ t, h, d, ok }) => {
    const star = picks.some((p) => p.depart === t && (now.auto || p.r === now.r));
    const at = `style="left:${(200 * h / 47).toFixed(2)}%;--h:${ok ? [0.3, 0.52, 0.76, 1][d.verdict] : 0.04}"`;
    return `<i class="${ok ? cls(d.verdict) : 'lx'}${ok && d.blind >= 0.25 ? ' blind' : ''}" ${at}></i>${star ? `<i class="star" ${at}></i>` : ''}`;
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

let worstPin = null; // the marker the one-line summary points at
let open = false; // whether all the details are showing
let tip = null; // the better departure on offer
/** The warnings a drive runs into, by number. */
const metBy = (x) => [...new Set(x.stops.flatMap((s) => s.warnings ?? []))];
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
  $('slider').setAttribute('aria-valuetext', `${dayName(d.depart)} ${clock(d.depart)}, ${T.levels[d.verdict]}`);
  const day = plan.trip.days.findIndex((t) => dayKey(t) === dayKey(now.depart));
  $('prev').disabled = !plan.trip.days[day - 1] || plan.trip.days[day] <= soonest();
  $('next').disabled = !plan.trip.days[day + 1] || !picks.some((x) => x.depart >= plan.trip.days[day + 1]);
  document.querySelectorAll('.pick').forEach((e) => e.setAttribute('aria-pressed', e.dataset.day === dayKey(now.depart)));

  const ok = d.covered >= 0.95;
  const time = {};
  for (const s of d.stops) if (s.level > 0 && !/ warning area$/.test(s.word)) { const w = (time[s.word] ??= { h: 0, s, l: s.level }); w.h += s.dt; }
  const bits = Object.entries(time).sort((a, b) => b[1].l - a[1].l || b[1].h - a[1].h).slice(0, 5)
    .map(([w, x]) => `<span class="bit">${icon(iconFor(x.s))}${esc(T.word(w))} ${dur(x.h)}</span>`).join('');
  // Warnings are counted by the time spent inside them, whatever else happens there.
  const inside = {};
  for (const s of d.stops) for (const n of new Set((s.warnings ?? []).map((k) => warnName(plan.warnings[k])))) inside[n] = (inside[n] ?? 0) + s.dt;
  const dim = d.dark >= 0.1 ? `<span class="bit">${icon('night')}${T.dark} ${dur(d.dark)}</span>` : '';
  // Beyond about 60 h FMI's detailed model, and soon the warnings, run out: say so instead of sounding sure.
  const early = d.arrive - plan.now > DETAILED * HOUR;
  const again = early ? `<span class="bit">${T.early(lang === 'fi' ? dayName(d.depart - 24 * HOUR, 'short').toLowerCase() : dayName(d.depart - 24 * HOUR, 'short'))}</span>` : '';
  const shut = d.works.find((w) => w.shut);
  const spot = worstSpot(d);
  const say = shut ? '' : spot ? T.spot(T.word(spot.word), clock(spot.ms), esc(spot.p.name)) : early ? T.soFar : T.calm;
  const cones = shut ? `<span class="bit shut">${icon('alert')}${T.closed}: ${esc(siteName(shut.site))}</span>`
    : d.lost >= 3 ? `<span class="bit">${icon('cone')}${T.works(Math.round(d.lost))}</span>` : '';
  const signs = Object.entries(inside).map(([n, h]) => `<span class="bit">${icon(n === SLIPPERY ? 'car' : 'alert')}${T.word(n)} ${dur(h)}</span>`).join('');
  const via = (i) => esc(T.route(plan.routes[i].name));
  let road = '';
  if (plan.routes.length > 1 && best) {
    // Alike in the weather is not alike in length: a quarter of an hour is worth saying.
    const next = Math.min(...plan.routes.filter((_, i) => i !== best.r).map((x) => x.hours)) - plan.routes[best.r].hours;
    const mine = plan.routes[now.r].hours - plan.routes[best.r].hours;
    // Why this road: against the one being looked at, or else the closest rival.
    const rival = now.r !== best.r ? all[now.r] : all.filter((x) => x.r !== best.r && x.covered >= 0.95).sort((x, y) => x.score - y.score)[0];
    const why = rival && whyBetter(best, rival);
    const reason = !why ? '' : why.kind === 'closed' ? T.shutElsewhere : why.kind === 'milder' ? T.milder : why.kind === 'quicker' ? T.quicker(dur(why.hours)) : T.less(dur(why.hours), why.kind);
    if (now.r !== best.r) road = `<button class="switch road-is">${T.switchTo(via(best.r), all[now.r].off ? T.yourStop : reason || (mine >= 0.25 ? T.quicker(dur(mine)) : best.tie ? T.alike : T.better))}</button>`;
    else if (all.some((x) => x.off)) road = `<span class="bit road-is">${T.forStop(via(now.r))}</span>`;
    else if (best.tie && next < 0.25) road = `<span class="bit road-is">${T.same(plan.routes.length)}</span>`;
    else road = `<span class="bit road-is">${T.best}: ${via(now.r)}${reason ? `, ${reason}` : next >= 0.25 ? `, ${T.quicker(dur(next))}` : ''}</span>`;
  }
  const least = picks[0] && d.depart === picks[0].depart && now.r === picks[0].r && d.verdict >= 2 ? `<span class="bit">${T.least}</span>` : '';
  const rests = `<button class="bit" id="rest">${icon('cup')}${plan.rest?.place && plan.rest.hours && !d.off ? T.stopAt(esc(plan.rest.place), dur(d.breaks)) : T.breaks(d.breaks ? dur(d.breaks) : '')}</button>`;
  const quiet = !d.breaks && !plan.rest; // a short hop needs no word about stops
  const rest = `${quiet ? rests : ''}${dim}${signs}${bits}${shut ? '' : cones}${again}`;
  // One better departure, if there is one, takes the place of saying that the roads are alike.
  tip = ok && !road.includes('switch') ? suggest(d, { hours: hours[day] ?? [], picks, leaving: d.depart === soonest() }) : null;
  const to = tip?.to; const level = to && T.levels[to.verdict];
  const hint = tip ? `<button id="tip">${tip.kind === 'best' ? T.bestAt(clock(to.depart)) : tip.kind === 'wait' ? T.wait(weekday(to.depart), clock(to.depart), level) : T.late(clock(to.depart), level, to.dark > d.dark + 0.5, clock(to.arrive))}</button>` : '';
  if (hint && best?.tie) road = '';
  // Only the warnings this drive runs into; the rest are behind the line of sources.
  const met = metBy(d).length;
  // Weather and road apart, so that each can be held against its own source.
  const part = (name, l, more) => `<span class="part">${name}: ${l === null ? '' : `<i class="${cls(l)}"></i>${T.levels[l]}`}${more}</span>`;
  const inReach = plan.roadsTo != null && d.depart <= plan.roadsTo;
  const gap = d.bare >= 0.25 && d.way !== null ? `, ${T.gap(dur(d.bare))}` : '';
  const halves = part(T.sky, d.sky, '') + `<a class="part" href="${ROADS}" target="_blank" rel="noopener" title="${T.roadMap}">${part(T.way, d.way, d.way === null ? (inReach || plan.missing.includes('roads') ? T.noData : T.notYet) : `${d.state ? `, ${T.state[d.state] ?? ''}` : ''}${gap}`)} ↗</a>`;
  const line = (...x) => (x.join('') ? `<span class="what">${x.join('')}</span>` : '');
  const side = `<span id="side">${met ? `<button id="more" aria-label="${T.warnings(met)}" title="${T.warningsTitle}"><svg viewBox="0 0 24 24"><path d="M12 4 21 20H3zM12 10v4.5M12 17v.6"/></svg>${met}</button>` : ''}<button id="change" aria-label="${T.change}" title="${T.change}"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg></button></span>`;
  $('now').innerHTML = `<strong><span>${esc(plan.trip.from)} ${clock(d.depart)}</span> <span>→ ${esc(plan.trip.to)} ${clock(d.arrive)}</span></strong>${side}<span class="what"><span class="lvl ${ok ? cls(d.verdict) : 'lx'}">${ok ? T.levels[d.verdict] : T.word('No forecast')}</span>${ok ? halves : ''}</span>${ok ? line(road, hint, hint ? '' : least, quiet ? '' : rests)
    + line(shut ? cones : '', say ? (spot ? `<button class="bit say" id="spot">${say}</button>` : `<span class="bit say">${say}</span>`) : '', early && spot ? `<span class="bit">${T.tentative}</span>` : '', d.blind >= 0.25 ? `<span class="bit">${T.blind(clock(plan.roadsTo))}</span>` : '', rest ? `<button id="facts" aria-expanded="${open}">${open ? T.fewer : T.more}</button>` : '')
    + (open ? line(rest) : '') : ''}`;

  clearTimeout(telling); // spoken once the slider rests, not at every step
  telling = setTimeout(() => { $('live').textContent = T.spoken(dayName(d.depart), clock(d.depart), clock(d.arrive), T.route(plan.routes[now.r].name), ok ? T.levels[d.verdict] : T.word('No forecast'), spot ? T.near(T.word(spot.word), spot.p.name) : ''); }, 600);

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
    L.polyline(whole, { className: `casing${mine ? ' lit' : ''}`, weight: mine ? 11 : 6, pane, interactive: false }).addTo(lines);
    for (const q of runs((s) => s.level)) L.polyline(q.line, { className: `road ${cls(q.v)}${mine ? '' : ' other'}`, weight: mine ? 5.5 : 3.5, pane, interactive: false }).addTo(lines);
    // Not by colour alone: poor stretches are dashed, stretches to avoid carry a solid line.
    if (mine) for (const q of runs((s) => s.level)) if (q.v >= 2) L.polyline(q.line, { className: 'mark', weight: 1.8, dashArray: q.v === 2 ? '1 7' : null, pane, interactive: false }).addTo(lines);
    if (!mine) L.polyline(whole, { className: 'hit', weight: 26, pane: 'tap' }).on('click', () => choose(i)).addTo(lines);
  });
  // The chosen road answers anywhere along it, and comes last so that shared stretches are its own.
  L.polyline(plan.routes[now.r].points.flatMap((p) => p.line), { className: 'hit', weight: 26, pane: 'tap' }).on('click', (e) => {
    const far = (p) => (p.lat - e.latlng.lat) ** 2 + ((p.lon - e.latlng.lng) * 0.45) ** 2;
    const s = d.stops.reduce((a, b) => (far(b.p) < far(a.p) ? b : a));
    L.popup(POPUP).setLatLng([s.p.lat, s.p.lon]).setContent(stopText(s) + (townsOn(plan.routes[now.r]).includes(s.p.name) ? `<br><button class="link here" data-town="${esc(s.p.name)}">${T.stopHere}</button>` : '')).openOn(map);
  }).addTo(lines);
  paintSky();
  paintWarnings();
  markers(all);
}

/** Official warnings in force at some time during this drive. */
const active = () => plan.warnings.filter((w) => w.from <= d.arrive && w.to >= d.depart);
function paintWarnings() {
  areas.clearLayers();
  // The tint lies under the night, or it would look like a third kind of dark; the outline stays above it.
  for (const pane of ['tint', 'warn']) for (const w of active()) for (const a of w.areas) L.polygon(a, { className: `warn ${pane === 'tint' ? 'tint' : 'edge'} ${esc(w.colour)}`, pane, interactive: false, smoothFactor: 0.5 }).addTo(areas);
}

const siteName = (s) => [s.road ? T.road(s.road) : s.street, s.place].filter(Boolean).join(', ');
function siteText(w) {
  const p = w.parts[0]; const any = (k) => w.parts.some((x) => x[k]);
  const facts = [
    w.closed && T.closed, any('detour') && T.detour, any('stops') && T.stops, any('lights') && T.lights,
    any('narrow') && T.narrow, p.limit && T.limit(p.limit, p.metres && (p.metres >= 1000 ? `${T.number(p.metres / 1000).replace(/[.,]0$/, '')} km` : `${p.metres} m`)),
  ].filter(Boolean);
  const days = [...new Set(p.hours.map(([k]) => k))].sort((a, b) => (a + 6) % 7 - (b + 6) % 7).map((k) => T.days[k]);
  const crew = days.length ? T.crew(days.length === 7 ? T.everyDay : days.join(', '), w.busy) : '';
  return `<b>${clock(w.ms)} ${esc(siteName(w.site))}</b><br>${T.site[w.site.kind]}${facts.length ? `<br>${facts.join('<br>')}` : ''}${crew ? `<br>${crew}` : ''}`;
}
/** The weather at one place, at the time the car passes it. */
const stopText = (s) => `<b>${clock(s.ms)} ${esc(s.p.name)}</b><br>${s.level === null ? T.word('No forecast') : `${esc(T.word(s.word))}, ${deg(s.temp)}`}${s.mm >= 0.1 ? `<br>${T.number(s.mm)} mm/h` : ''}${s.way != null ? `<br>${T.way}: ${[T.surface[['Normal', '', 'Poor', 'Very poor'][s.way]], T.state[s.state]].filter(Boolean).join(', ')}` : s.bare ? `<br>${T.way}: ${T.noData}` : ''}${s.gust != null ? `<br>${T.gusts(Math.round(s.gust))}` : ''}${s.vis != null && s.vis < 5000 ? `<br>${T.sight(s.vis < 1000 ? `${Math.max(50, Math.round(s.vis / 50) * 50)} m` : `${Math.round(s.vis / 1000)} km`)}` : ''}${s.disputed ? `<br>${T.disputed}` : ''}`;
const POPUP = { maxWidth: 240, get autoPanPaddingTopLeft() { return [10, 40]; }, get autoPanPaddingBottomRight() { return [10, $('panel').offsetHeight + 10]; } };

/** Every road on screen as a string of points a few pixels apart, for labels to keep off. */
function roadDots() {
  return plan.routes.flatMap((r, i) => {
    const out = []; let a = null;
    for (const p of r.points.flatMap((x) => x.line)) {
      const b = map.latLngToContainerPoint(p); const far = a ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
      if (a && far < 4) continue;
      for (let k = 6; k < far; k += 6) out.push({ x: a.x + ((b.x - a.x) * k) / far, y: a.y + ((b.y - a.y) * k) / far, i });
      out.push({ x: b.x, y: b.y, i }); a = b;
    }
    return out;
  });
}

function markers(all) {
  if (!d) return;
  pins.clearLayers();
  const taken = [];
  const size = map.getSize(); const floor = size.y - $('panel').offsetHeight - 20; // the part of the map in view
  const at = (p) => map.latLngToContainerPoint([p.lat, p.lon]);
  const clear = (q, w, h) => taken.every((t) => Math.abs(t.x - q.x) > (t.w + w) / 2 || Math.abs(t.y - q.y) > (t.h + h) / 2);
  const dots = roadDots().filter((o) => o.x > -200 && o.y > -200 && o.x < size.x + 200 && o.y < size.y + 200);
  /** How much road a box would hide; the chosen road counts most. */
  const hides = (q, w, h) => dots.reduce((n, o) => n + (Math.abs(o.x - q.x) < w / 2 + 5 && Math.abs(o.y - q.y) < h / 2 + 5 ? (o.i === now.r ? 3 : 1) : 0), 0);
  const inView = (q, w = 0, h = 0) => q.x - w / 2 >= 5 && q.x + w / 2 <= size.x - 5 && q.y - h / 2 >= 34 && q.y + h / 2 <= floor + 8;
  /** The nearest clear space beside a point on the road. With `must`, the least bad place when there is none. */
  const beside = (q, w, h, { must = false, reach = 24 } = {}) => {
    const seen = inView(q); let best = null;
    for (let gap = 9; gap <= reach; gap += 7) {
      for (let k = 0; k < 16; k++) {
        const [cx, sy] = [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)];
        const edge = Math.min(w / 2 / Math.max(Math.abs(cx), 1e-6), h / 2 / Math.max(Math.abs(sy), 1e-6));
        const c = { x: q.x + cx * (edge + gap), y: q.y + sy * (edge + gap), w, h };
        if (seen && !inView(c, w, h)) continue;
        const free = clear(c, w + 4, h + 2); const over = hides(c, w, h);
        if (!must && (!free || over)) continue;
        // a lead that runs under another label would point at the wrong thing
        const along = (t) => ({ x: q.x + cx * t, y: q.y + sy * t });
        const crossed = Array.from({ length: Math.max(0, Math.floor((gap - 12) / 6)) }, (_, i) => along(12 + i * 6)).filter((o) => hides(o, 0, 0)).length;
        const mid = crossed || !clear(along(gap * 0.35), 2, 2) || !clear(along(gap * 0.7), 2, 2);
        if (!must && mid) continue;
        const cost = gap + Math.abs(sy) * 5 + (free ? 0 : 400) + over * 25 + (mid ? 60 + crossed * 15 : 0);
        if (!best || cost < best.cost) best = { ...c, cost };
      }
    }
    return best;
  };
  const place = (q) => { const g = map.containerPointToLatLng([q.x, q.y]); return { lat: g.lat, lon: g.lng }; };
  /** A thin line from the road to the label that speaks for it. */
  const lead = (p, q, b) => {
    const end = { x: Math.max(b.x - b.w / 2 + 6, Math.min(b.x + b.w / 2 - 6, q.x)), y: Math.max(b.y - b.h / 2 + 6, Math.min(b.y + b.h / 2 - 6, q.y)) };
    const e = place(end);
    for (const k of ['halo', '']) L.polyline([[p.lat, p.lon], [e.lat, e.lon]], { className: `lead ${k}`, pane: 'leads', interactive: false }).addTo(pins);
    L.circleMarker([p.lat, p.lon], { className: 'foot', radius: 3, pane: 'leads', interactive: false }).addTo(pins);
  };
  const put = (p, html, opt = {}) => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html, iconSize: [0, 0] }), keyboard: false, ...opt }).addTo(pins);
  const pts = plan.routes[now.r].points;
  for (const [p, name] of [[pts[0], plan.trip.from], [pts.at(-1), plan.trip.to]]) {
    const q = at(p); const w = name.length * 8 + 24;
    // Left or right of its dot, and a little up or down, wherever the road is not.
    const [k, dy] = [1, -1].flatMap((side) => [0, -14, 14].map((up) => [side, up])).map((o) => {
      const c = { x: q.x + (o[0] * (w + 14)) / 2, y: q.y + o[1] };
      return { o, c, cost: hides(c, w - 16, 12) * 10 + Math.abs(o[1]) + (inView(q) && !inView(c, w - 14, 16) ? 1000 : 0)
        + (q.x > 0 && q.x < size.x && (c.x - w / 2 + 7 < 0 || c.x + w / 2 - 7 > size.x) ? 1000 : 0) };
    }).sort((x, y) => x.cost - y.cost)[0].o;
    put(p, `<div class="end${k < 0 ? ' left' : ''}${dusky(place({ x: q.x + (k * w) / 2, y: q.y }))}"><span style="translate:0 ${dy}px">${esc(name)}</span></div>`, { interactive: false });
    taken.push({ x: q.x, y: q.y, w: 20, h: 20 }, { x: q.x + (k * (w + 14)) / 2, y: q.y + dy, w: w - 6, h: 20 });
  }
  // Where all is well, a temperature will do.
  if (plan.rest?.place && plan.rest.hours && !d.off) {
    const s = d.stops.find((x) => x.p.h === d.rests[0].h);
    const q = at(s.p); const b = beside(q, 24, 24, { must: true, reach: 60 });
    if (b) { lead(s.p, q, b); taken.push(b); put(place(b), `<button class="cone" aria-label="${esc(T.stopAt(plan.rest.place, dur(d.breaks)))}">${icon('cup')}</button>`, { zIndexOffset: 550 }).on('click', halt); }
  }
  const pinSize = (s) => (s.level ? [Math.max(56, s.p.name.length * 6.2), 34] : [36, 18]);
  const pin = (s, b) => (lead(s.p, at(s.p), b), taken.push(b), put(place(b), s.level ? `<div class="pin ${cls(s.level)}${dusky(place(b))}"><b title="${esc(T.word(s.word))}">${icon(iconFor(s))}${deg(s.temp)}</b><span>${esc(s.p.name)}</span></div>` : `<div class="calm${dusky(place(b))}"><span title="${esc(s.p.name)}">${deg(s.temp)}</span></div>`))
    .bindPopup(stopText(s), POPUP);
  // The spot the summary names comes before anything else that wants the space.
  const named = new Set([plan.trip.from, plan.trip.to]);
  const said = [at(pts[0]), at(pts.at(-1))]; // where the road has been described: the next label keeps its distance
  const worst = worstSpot(d); worstPin = null;
  if (worst) {
    const s = d.stops.find((x) => x.ms === worst.ms);
    worstPin = pin(s, beside(at(s.p), ...pinSize(s), { must: true, reach: 60 })).setZIndexOffset(600);
    said.push(at(s.p));
    named.add(s.p.name);
  }
  plan.routes.forEach((r, i) => {
    const q = at(tags[i]); const w = Math.max(T.route(r.name).length * 6.6, 66) + 20;
    const b = beside(q, w, 34, { must: true, reach: 100 }) ?? { x: q.x, y: q.y, w, h: 34 };
    lead(tags[i], q, b); taken.push(b);
    put(place(b), `<button class="via ${cls(all[i].verdict)}${i === now.r ? ' on' : ''}" aria-pressed="${i === now.r}">${esc(T.route(r.name))}<br>${dur(r.hours)}</button>`, { zIndexOffset: 500 }).on('click', () => choose(i));
  });
  // One sign per warned region that has room for it.
  const signs = [];
  for (const w of active()) {
    for (const a of w.areas) {
      const box = L.latLngBounds(a); const c = box.getCenter();
      const mid = map.latLngToContainerPoint(c);
      const wide = map.latLngToContainerPoint(box.getNorthEast()).x - map.latLngToContainerPoint(box.getSouthWest()).x;
      // As near the middle of the region as the roads and labels allow.
      const step = Math.min(wide / 5, 26);
      const q = wide < 36 ? null : [0, 1, 2].flatMap((k) => (k ? [[k, 0], [-k, 0], [0, k], [0, -k], [k, k], [-k, k], [k, -k], [-k, -k]] : [[0, 0]])).map(([i, j]) => ({ x: mid.x + i * step, y: mid.y + j * step }))
        .find((o) => signs.every((g) => Math.hypot(g.x - o.x, g.y - o.y) > 80) && inView(o, 34, 32) && clear(o, 32, 30) && !hides(o, 28, 26));
      if (!q) continue;
      signs.push(q);
      taken.push({ x: q.x, y: q.y, w: 30, h: 28 });
      put(place(q), `<button class="sign ${esc(w.colour)}" aria-label="${esc(own(w, 'title'))}">${icon(w.code === 'trafficWeather' ? 'car' : 'alert')}</button>`)
        .bindPopup(`<b>${dayName(w.from, 'short')} ${clock(w.from)} – ${dayName(w.to, 'short')} ${clock(w.to)}</b><br>${esc(own(w, 'text'))}`, POPUP);
    }
  }
  // Trouble first, then fill the gaps so the whole road is described.
  const order = d.stops.map((s, i) => ({ s, i })).slice(1, -1).sort((a, b) => (b.s.level ?? 0) - (a.s.level ?? 0) || Math.abs(a.i - d.stops.length / 2) - Math.abs(b.i - d.stops.length / 2));
  const cones = () => {
    for (const w of d.works) {
      const q = at(w);
      if (!w.shut && w.minutes < 1) continue;
      // A closure sits on the road it blocks; other works stand beside it.
      const b = w.shut ? { x: q.x, y: q.y, w: 28, h: 28 } : beside(q, 22, 22, { reach: 40 });
      if (!b) continue;
      if (!w.shut) lead(w, q, b);
      taken.push(b);
      put(place(b), `<button class="cone${w.shut ? ' shut' : ''}" aria-label="${esc(siteName(w.site))}">${icon(w.shut ? 'alert' : 'cone')}</button>`).bindPopup(siteText(w), POPUP);
    }
  };
  let coned = false;
  for (const { s } of order) {
    if (!coned && !s.level) { cones(); coned = true; } // after trouble, before fair weather
    if (s.level === null || named.has(s.p.name)) continue;
    const q = at(s.p); const apart = s.level >= 2 ? 40 : 74;
    if (said.some((o) => Math.hypot(o.x - q.x, o.y - q.y) < apart)) continue;
    const b = beside(q, ...pinSize(s));
    if (!b) continue;
    said.push(q);
    named.add(s.p.name);
    pin(s, b);
  }
  if (!coned) cones();
  // The weather itself, in the space that is left: evenly spread, never on a road or a label.
  const air = weather(); const gap = 46;
  for (let row = 0, y = 40; y < floor; y += gap * 0.8, row++) {
    for (let x = row % 2 ? gap : gap / 2; x < size.x - 16; x += gap) {
      const q = { x, y };
      const g = place(q);
      let near = null; let far = (plan.field?.step ?? 0) * 0.85;
      for (const p of air) { const m = Math.hypot(p.lat - g.lat, (p.lon - g.lon) / 2.1); if (m < far) { far = m; near = p; } }
      if (!near?.kind || !clear(q, 30, 18) || hides(q, 26, 14)) continue;
      put(g, `<span class="wxs${dusky(g)}">${fallen(near.kind, near.much)}</span>`, { interactive: false, zIndexOffset: -500 });
    }
  }
}

const DUSK = { s: 57, n: 72, w: 12, e: 39, W: 72, H: 108 };
/** Where each patch of map lies, and how many hours into the drive the car is nearest to it. Kept, as it only changes with the road. */
let passing = {};
function passingHours(r) {
  if (passing.plan !== plan) passing = { plan };
  if (passing[r]) return passing[r];
  const route = plan.routes[r].points.filter((_, i, a) => i % 4 === 0 || i === a.length - 1);
  const merc = (y) => Math.log(Math.tan(Math.PI / 4 + (y * Math.PI) / 360));
  const [top, bottom] = [merc(DUSK.n), merc(DUSK.s)];
  return passing[r] = Array.from({ length: DUSK.W * DUSK.H }, (_, o) => {
    const lat = (Math.atan(Math.exp(top + ((bottom - top) * (Math.floor(o / DUSK.W) + 0.5)) / DUSK.H)) * 360) / Math.PI - 90;
    const lon = DUSK.w + ((DUSK.e - DUSK.w) * ((o % DUSK.W) + 0.5)) / DUSK.W;
    let [sum, h] = [0, 0];
    for (const p of route) { const k = 1 / ((p.lat - lat) ** 2 + ((p.lon - lon) * 0.45) ** 2 + 0.02) ** 2; sum += k; h += k * p.h; }
    return { lat, lon, h: h / sum };
  });
}
let shade = [];
/** Whether the map is dark at a spot, so that what is written there must be light. */
function dusky(p) {
  const merc = (y) => Math.log(Math.tan(Math.PI / 4 + (y * Math.PI) / 360));
  const j = Math.floor((DUSK.H * (merc(DUSK.n) - merc(p.lat))) / (merc(DUSK.n) - merc(DUSK.s)));
  const i = Math.floor((DUSK.W * (p.lon - DUSK.w)) / (DUSK.e - DUSK.w));
  return shade[j * DUSK.W + i] > 0.45 ? ' dusk' : '';
}
/** Day and night as the shade of the map, each spot as light or dark as it will be when the car is nearest to it. */
function paintSky() {
  if (sky) { sky.remove(); sky = null; }
  const c = document.createElement('canvas'); c.width = DUSK.W; c.height = DUSK.H;
  const x = c.getContext('2d'); const img = x.createImageData(DUSK.W, DUSK.H);
  shade = passingHours(now.r).map(({ lat, lon, h }) => Math.max(0, Math.min(1, (-sunHeight(now.depart + elapsed(d.rests, h) * HOUR, lat, lon) - 2) / 4))); // full at 6° below the horizon, where the drive counts as dark
  shade.forEach((gone, i) => {
    // By day a dark page is lifted, by night a light one is dimmed.
    const [rgb, a] = isDark() ? (gone < 0.5 ? [[150, 175, 205], 0.3 * (1 - 2 * gone)] : [[0, 2, 8], 0.55 * (2 * gone - 1)]) : [[14, 24, 54], 0.84 * gone];
    img.data.set([...rgb, 255 * a], i * 4);
  });
  x.putImageData(img, 0, 0);
  sky = L.imageOverlay(c.toDataURL(), [[DUSK.s, DUSK.w], [DUSK.n, DUSK.e]], { pane: 'wx', interactive: false }).addTo(map);
}

/** What falls on each forecast spot when the car is nearest to it: { lat, lon, kind, much: 1 to 3 }. */
function weather() {
  const f = plan.field; const route = plan.routes[now.r].points;
  return (f?.points ?? []).map((g) => {
    let best = Infinity; let h = 0;
    for (const p of route) { const q = (p.lat - g.lat) ** 2 + ((p.lon - g.lon) * 0.45) ** 2; if (q < best) { best = q; h = p.h; } }
    const w = g.w[Math.round((now.depart + elapsed(d.rests, h) * HOUR - plan.start) / HOUR)];
    if (!w || w[1] == null) return null;
    const kind = kindOf(w[1]); const mm = w[0] ?? 0;
    if (['rain', 'thunder', 'sleet', 'snow'].includes(kind)) return { ...g, kind, much: mm >= 1.5 ? 3 : mm >= 0.5 ? 2 : 1 };
    return { ...g, kind: (w[2] ?? 0) >= 1 ? 'fog' : null, much: (w[2] ?? 0) >= 2 ? 2 : 1 };
  }).filter(Boolean);
}
const DROP = 'M0-5C2.200-2 3.300-.5 3.300 1.200A3.300 3.300 0 0 1-3.300 1.200C-3.300-.5-2.200-2 0-5Z';
const FLAKE = 'M0-5V5M-4.300-2.500 4.300 2.500M4.300-2.500-4.300 2.500';
const BOLT = 'M1.500-5.500-2.500.5H2.500L-1.500 5.500';
/** One mark for light, two for steady, three for heavy. */
function fallen(kind, much) {
  if (kind === 'fog') return `<svg class="wx fog" viewBox="-12 -8 24 16">${['', 'halo'].reverse().map((k) => `<path class="line ${k}" d="M-8-4H5M-5 0H8${much > 1 ? 'M-8 4H5' : ''}"/>`).join('')}</svg>`;
  const at = [[0], [-5, 5], [-9, 0, 9]][much - 1];
  const one = (i) => (kind === 'snow' || (kind === 'sleet' && i % 2) ? ['line', FLAKE] : kind === 'thunder' && i === 0 ? ['line', BOLT] : ['drop', DROP]);
  const all = kind === 'sleet' && much === 1 ? [-5, 5] : at;
  return `<svg class="wx" viewBox="-15 -8 30 16">${['halo', ''].map((k) => all.map((dx, i) => { const [c, p] = one(i); return `<path class="${c} ${k}" transform="translate(${dx} ${i % 2 ? 1.5 : -1})" d="${p}"/>`; }).join('')).join('')}</svg>`;
}

/** To a day's best hour and road. */
function goto(k) {
  const x = picks.find((q) => dayKey(q.depart) === k);
  setDay(k);
  now = { r: x?.r ?? now.r, depart: x?.depart ?? Math.max(ticks[18], soonest()), auto: true };
  map.closePopup(); bars(); render(); settle();
}

/** The stop: where, and for how long. Every hour and every day is worked out again with it. */
function setRest(rest) {
  plan.rest = rest; store.set(JSON.stringify(rest), 'rest');
  hours = hourly(plan); picks = recommend(plan, hours);
  now.auto = true;
  const left = $('picks').scrollLeft;
  tabs(); map.closePopup(); bars(); render(); settle();
  $('picks').scrollLeft = left;
}
function halt() {
  const { place, hours: long } = plan.rest ?? {};
  const option = (v, name, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(name)}</option>`;
  // Towns in the order they come, the best road's first.
  const towns = [...new Set([plan.routes[now.r], ...plan.routes].flatMap(townsOn))];
  $('halt').querySelector('h2').textContent = T.stop;
  const [a, b] = $('halt').querySelectorAll('label span'); a.textContent = T.place; b.textContent = T.length;
  $('halt').querySelector('p').textContent = T.restNote; $('done').textContent = T.close;
  $('where').innerHTML = option('', T.along, !place) + towns.map((n) => option(n, n, n === place)).join('');
  $('long').innerHTML = option('auto', T.auto, long == null) + option('0', T.nothing, long === 0) + [0.25, 0.5, 0.75, 1, 1.5, 2, 3].map((h) => option(String(h), dur(h), h === long)).join('');
  if (!$('halt').open) $('halt').showModal();
}
$('done').addEventListener('click', () => $('halt').close());
$('where').addEventListener('change', () => { const place = $('where').value; setRest(place ? { place, hours: plan.rest?.hours || 1 } : plan.rest?.hours ? { hours: plan.rest.hours } : null); halt(); });
$('long').addEventListener('change', () => { const v = $('long').value; setRest(v === 'auto' ? null : { ...(+v && plan.rest?.place && { place: plan.rest.place }), hours: +v }); halt(); });
$('map').addEventListener('click', (e) => { const b = e.target.closest('.here'); if (b) setRest({ place: b.dataset.town, hours: plan.rest?.hours || 1 }); });

/** A short day name, with the date once the same weekday has already come round. */
const weekday = (ms) => {
  const p = localParts(ms);
  return dayName(ms, 'short') + (ms - plan.trip.days[0] >= 7 * 24 * HOUR ? (lang === 'fi' ? ` ${p.d}.${p.m}.` : ` ${p.d}/${p.m}`) : '');
};

/** Go to one particular departure. */
function goAt(x) {
  setDay(dayKey(x.depart));
  now = { r: x.r, depart: x.depart, auto: true };
  map.closePopup(); bars(); render(); settle(); reveal(dayKey(x.depart), 'smooth');
  $('slider').focus({ preventScroll: true });
}

/** Tapping another road holds it still; tapping the best one goes back to following the best. */
function choose(i) { now.r = i; now.auto = i === bestRoad(plan.routes.map((_, k) => drive(plan, k, now.depart)))?.r; bars(); render(); document.querySelector('.via.on')?.focus({ preventScroll: true }); }

function about() {
  const stamp = new Intl.DateTimeFormat(T.locale, { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(plan.issued ?? plan.now);
  const met = d ? metBy(d) : [];
  const say = (list) => list.map((w) => `<p><strong>${esc(own(w, 'title'))}</strong><br>${esc(own(w, 'text'))}</p>`).join('');
  const others = say(plan.warnings.filter((_, k) => !met.includes(k)));
  $('infotext').innerHTML = `${say(met.map((k) => plan.warnings[k]))}${others ? `<h3>${T.others}</h3>${others}` : ''}${plan.missing.length ? `<p><strong>${esc(T.absent(plan.missing.map((m) => T.missing[m] ?? m).join(', ')))}</strong></p>` : ''}
  <p>${T.colours}</p>
  <p>${(plan.issued ? T.issued : T.fetched)(stamp)} ${T.guide}</p>
  <p>${T.sources}</p>`;
}

// Once there is an answer the search folds away; the map already names both ends of the trip.
function search(open) {
  document.body.classList.toggle('found', !open);
  document.body.classList.toggle('asking', open);
  if (open) { $('to').focus(); $('to').select(); } else for (const k of ['from', 'to', 'when']) $(k).blur();
}
for (const k of ['from', 'to']) $(k).addEventListener('focus', () => { if (plan) document.body.classList.add('asking'); $(k).select(); });
document.addEventListener('pointerdown', (e) => { if (plan && !$('go').disabled && !e.target.closest('#ask, #change')) search(false); }, true);
$('ask').addEventListener('keydown', (e) => { if (e.key === 'Escape' && plan) { search(false); $('change').focus(); } });
$('cancel').addEventListener('click', () => { search(false); $('change')?.focus(); });

/** Where the traveller is, to about a hundred metres. Asked only when the start is left empty. */
const here = () => new Promise((yes, no) => {
  const fail = () => no(new Error(T.noHere));
  if (!navigator.geolocation) fail();
  else navigator.geolocation.getCurrentPosition(({ coords: c }) => yes(`@${c.latitude.toFixed(3)},${c.longitude.toFixed(3)}`), fail, { timeout: 10e3, maximumAge: 5 * 60e3 });
});
let asked; // the ends of the trip on show
async function ask(from, to) {
  $('go').disabled = true;
  document.body.classList.add('busy');
  $('status').textContent = T.checking;
  try {
    const start = from || await here();
    const res = await fetch(`/api/plan?${new URLSearchParams({ lang, from: start, to })}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    // Show a known town by its name, however it was typed.
    if (from && PLACES.includes(body.trip.from)) $('from').value = body.trip.from;
    if (PLACES.includes(body.trip.to)) $('to').value = body.trip.to;
    asked = [$('from').value, $('to').value].join('|');
    store.set(JSON.stringify([$('from').value, $('to').value]));
    whens(); show(body);
  } catch (e) {
    const why = e instanceof TypeError || e instanceof SyntaxError ? T.silent : e.message;
    document.body.classList.remove('found', 'asking');
    $('status').textContent = plan ? `${why} ${T.still(plan.trip.from, plan.trip.to)}` : why;
  } finally { $('go').disabled = false; document.body.classList.remove('busy'); }
}

map.fitBounds([[59.8, 20.6], [70.1, 31.5]], { paddingTopLeft: [10, 10], paddingBottomRight: [10, $('panel').offsetHeight + 10], animate: false });
moved = false;
const preview = document.documentElement.dataset.preview;
$('ask').addEventListener('submit', (e) => {
  e.preventDefault();
  const [from, to] = [$('from').value.trim(), $('to').value.trim()];
  if (!to) { $('to').focus(); $('status').textContent = T.noTo; return; }
  document.activeElement.blur();
  // Every day is already here: only a new road, or an old forecast, needs a new search.
  if (plan && (preview ? [plan.trip.from, plan.trip.to].join('|') : asked) === [from, to].join('|') && (preview || Date.now() - plan.now < 15 * 60e3)) { search(false); $('status').textContent = ''; leave($('when').value); }
  else if (preview) $('status').textContent = T.preview;
  else ask(from, to);
});
for (const id of ['slider', 'picks']) $(id).addEventListener('pointerdown', () => { if (plan && !$('go').disabled) $('status').textContent = ''; });
$('slider').addEventListener('input', (e) => { now.depart = Math.max(ticks[+e.target.value], soonest()); map.closePopup(); update(); });
$('slider').addEventListener('change', () => requestAnimationFrame(settle)); // not while it is moving
$('picks').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (b) goto(b.dataset.day); });
$('now').addEventListener('click', (e) => { if (e.target.closest('#facts')) { open = !open; render(); if (!moved) { fit(); render(); } $('facts')?.focus(); }
  if (e.target.closest('#change')) search(true);
  if (e.target.closest('#rest')) halt();
  if (e.target.closest('#more')) { about(); $('info').showModal(); }
  if (e.target.closest('#spot')) worstPin?.openPopup();
  if (e.target.closest('#tip')) goAt(tip.to); else if (e.target.closest('.switch')) { now.auto = true; bars(); render(); document.querySelector('.via.on')?.focus({ preventScroll: true }); } });
$('credit').addEventListener('click', () => { if (plan) about(); $('info').showModal(); });
$('close').addEventListener('click', () => $('info').close());
map.on('zoomend', () => { map.getContainer().classList.toggle('close', map.getZoom() > 9); if (plan) markers(plan.routes.map((_, i) => drive(plan, i, now.depart))); });
map.on('resize', () => { if (plan) { if (!moved) fit(); update(); } });

$('swap').addEventListener('click', () => { [$('from').value, $('to').value] = [$('to').value, $('from').value]; if (!$('to').value) $('to').focus(); });
$('from').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('to').value.trim()) { e.preventDefault(); $('to').focus(); } });
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
$('places').innerHTML = PLACES.map((p) => `<option value="${p}">`).join('');

/** Now, or any later day the forecast reaches. */
function whens() {
  const was = $('when').value; const today = plan?.now ?? Date.now(); const noon = new Date(today); const seen = new Set([dayKey(today)]);
  const label = new Intl.DateTimeFormat(T.locale, { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
  const later = Array.from({ length: 9 }, (_, i) => +noon + (i + 1) * 24 * HOUR).filter((t) => !seen.has(dayKey(t)) && seen.add(dayKey(t)));
  $('when').innerHTML = `<option value="">${T.leaveNow}</option>${later.map((t) => `<option value="${dayKey(t)}">${upper(label.format(t))}</option>`).join('')}`;
  $('when').value = was; if ($('when').selectedIndex < 0) $('when').value = '';
}
function speak(l) {
  lang = l; T = TEXT[l]; document.documentElement.lang = l;
  for (const [id, k] of [['map', 'map'], ['panel', 'trip'], ['from', 'from'], ['to', 'to'], ['when', 'when'], ['swap', 'swap'], ['prev', 'prev'], ['next', 'next'], ['go', 'go'], ['picks', 'picks'], ['slider', 'slider'], ['credit', 'small'], ['info', 'info']]) $(id).setAttribute('aria-label', T[k]);
  $('from').placeholder = T.here; $('to').placeholder = T.to; $('go').textContent = T.find; $('cancel').textContent = T.close; whens();
  $('close').textContent = T.close; $('lang').textContent = T.other; $('lang').lang = l === 'fi' ? 'en' : 'fi';
  $('look').setAttribute('aria-label', T.look);
  $('look').innerHTML = Object.entries(T.looks).map(([k, n]) => `<option value="${k}"${k === (store.get('look') ?? 'auto') ? ' selected' : ''}>${n}</option>`).join('');
  $('key').innerHTML = `<b>${T.key}</b>${T.levels.map((x, i) => `<span class="l${i}">${x}</span>`).join('')}`;
  if (plan) { map.closePopup(); $('status').textContent = ''; tabs(); about(); render(); } else if (!preview) $('status').textContent = store.get() ? '' : T.hello;
}
$('lang').addEventListener('click', () => { const l = lang === 'fi' ? 'en' : 'fi'; store.set(l, 'lang'); speak(l); });
$('look').addEventListener('change', (e) => {
  const v = e.target.value; store.set(v, 'look');
  if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;
  if (plan) paintSky();
});
device.addEventListener('change', () => { if (plan) paintSky(); });
speak(lang);

if (preview) {
  const p = await (await fetch('preview.json')).json();
  $('from').value = p.trip.from; $('to').value = p.trip.to;
  show(p); whens();
} else {
  try { [$('from').value, $('to').value] = JSON.parse(store.get()); } catch { /* nothing kept, or kept by an older version */ }
}
