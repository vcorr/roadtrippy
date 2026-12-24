/* global L */
import { HOUR, LEVELS, TZ, bestRoad, clock, dayKey, dayName, drive, kindOf, recommend, sunHeight } from './core.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cls = (l) => (l === null ? 'lx' : `l${l}`);
const deg = (t) => { const n = Math.round(t); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}°`; };
const dur = (h) => { const m = Math.round(h * 60); const r = Math.max(5, Math.round(m / 5) * 5); return r < 60 ? `${r} min` : `${Math.floor(r / 60)} h${r % 60 ? ` ${r % 60} min` : ''}`; };
const store = { get: () => { try { return localStorage.getItem('trip'); } catch { return null; } }, set: (v) => { try { localStorage.setItem('trip', v); } catch { /* private mode */ } } };
const HALF = HOUR / 2;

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
const map = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 4, maxZoom: 11, zoomSnap: 0.25, maxBounds: [[50, 5], [75, 45]] }).setView([64.5, 26], 5);
if (matchMedia('(min-width:760px)').matches) L.control.zoom({ position: 'topright' }).addTo(map);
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
  const first = Math.max(p.now, p.trip.days[0]);
  ticks = [];
  for (let t = Math.ceil(first / HALF) * HALF; t <= p.trip.days.at(-1) + 23.5 * HOUR; t += HALF) ticks.push(t);
  now = picks[0] ? { r: picks[0].r, depart: picks[0].depart, auto: true } : { r: 0, depart: ticks[0], auto: true };
  $('slider').max = ticks.length - 1;
  $('panel').hidden = false;
  $('status').textContent = picks.length ? '' : 'No full forecast for those days yet.';
  $('picks').innerHTML = picks.map((d, i) => `<button class="pick ${cls(d.worst)}" id="pick${i}" data-i="${i}">${i ? '' : 'Best: '}${dayName(d.depart, 'short')} ${clock(d.depart)} ${d.tie ? 'either road' : esc(p.routes[d.r].name)}</button>`).join('');
  const groups = [];
  for (const t of ticks) { if (groups.at(-1)?.k === dayKey(t)) groups.at(-1).n++; else groups.push({ k: dayKey(t), n: 1, t }); }
  $('days').innerHTML = groups.map((g) => `<span style="flex:${g.n}">${g.n > 8 ? dayName(g.t, 'short') : ''}</span>`).join('');
  tags = p.routes.map((r, i) => labelSpot(p, r, i));
  about();
  bars();
  render(); // first, so the panel has its real height when the map is fitted above it
  fit();
  render();
}

/** Where a road is furthest from the others: the clearest place to name it. */
function labelSpot(p, r, i) {
  const rest = p.routes.filter((_, j) => j !== i).flatMap((x) => x.points);
  if (!rest.length) return r.points[Math.floor(r.points.length / 2)];
  const gap = (a) => Math.min(...rest.map((b) => (a.lat - b.lat) ** 2 + ((a.lon - b.lon) * 0.45) ** 2));
  return r.points.map((a) => ({ a, g: gap(a) })).sort((x, y) => y.g - x.g)[0].a;
}

function fit() {
  const all = plan.routes.flatMap((r) => r.points.map((x) => [x.lat, x.lon]));
  map.fitBounds(all, { paddingTopLeft: [40, 92], paddingBottomRight: [46, $('panel').offsetHeight + 22], animate: false });
}

function bars() {
  const start = plan.routes[0].points[0];
  $('bars').className = '';
  const hours = ticks.filter((t) => t % HOUR === 0);
  const lead = ticks[0] % HOUR ? '<u></u>' : ''; // the odd half hour before the first full one
  $('bars').innerHTML = lead + hours.map((t) => {
    const d = (now.auto && bestRoad(plan.routes.map((_, i) => drive(plan, i, t)))) || drive(plan, now.r, t);
    const ok = d.covered >= 0.95;
    const star = picks[0]?.depart === t && (now.auto || picks[0].r === now.r);
    return `<i class="${ok ? cls(d.worst) : 'lx'}${star ? ' star' : ''}" style="--h:${ok ? Math.min(1, 0.1 + 0.9 * Math.sqrt(d.risk / plan.routes[d.r].hours / 5)).toFixed(3) : 0.05}"></i>`;
  }).join('');
  // Daylight behind the bars: light by day, dark by night, blended through twilight.
  const shade = (t) => Math.round(100 * Math.max(0, Math.min(1, -sunHeight(t, start.lat, start.lon) / 6)));
  $('bars').style.background = `linear-gradient(90deg, ${ticks.map((t, i) => `color-mix(in srgb, var(--night) ${shade(t)}%, var(--day)) ${((100 * i) / (ticks.length - 1)).toFixed(1)}%`).join()}) content-box`;
}

let d; let queued = false;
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
  $('slider').setAttribute('aria-valuetext', `${dayName(d.depart)} ${clock(d.depart)}, ${LEVELS[d.worst]}`);
  document.querySelectorAll('.pick').forEach((e) => { const x = picks[e.dataset.i]; e.setAttribute('aria-pressed', x.r === now.r && x.depart === now.depart && now.auto); });

  const ok = d.covered >= 0.95;
  const time = {};
  for (const s of d.stops) if (s.level > 0 && !/ warning area$/.test(s.word)) { const w = (time[s.word] ??= { h: 0, s, l: s.level }); w.h += s.dt; }
  const bits = Object.entries(time).sort((a, b) => b[1].l - a[1].l || b[1].h - a[1].h).slice(0, 3)
    .map(([w, x]) => `<span class="bit">${icon(iconFor(x.s))}${esc(w)} ${dur(x.h)}</span>`).join('');
  // Warnings are counted by the time spent inside them, whatever else happens there.
  const inside = {};
  for (const s of d.stops) for (const n of new Set((s.warnings ?? []).map((k) => warnName(plan.warnings[k])))) inside[n] = (inside[n] ?? 0) + s.dt;
  const dim = d.dark >= 0.1 ? `<span class="bit">${icon('night')}Dark ${dur(d.dark)}</span>` : '';
  const signs = Object.entries(inside).map(([n, h]) => `<span class="bit">${icon(n === SLIPPERY ? 'car' : 'alert')}${n} ${dur(h)}</span>`).join('');
  const via = (i) => esc(plan.routes[i].name);
  let road = '';
  if (plan.routes.length > 1 && best) {
    if (best.tie) road = `<span class="bit road-is">${plan.routes.length > 2 ? 'All roads' : 'Both roads'} much the same</span>`;
    else if (now.r === best.r) road = `<span class="bit road-is">Best road: ${via(now.r)}</span>`;
    else road = `<button class="switch road-is">Switch to ${via(best.r)}: better</button>`;
  }
  $('now').innerHTML = `<strong>${dayName(d.depart, 'short')} ${clock(d.depart)} → ${clock(d.arrive)}</strong><span class="lvl ${ok ? cls(d.worst) : 'lx'}">${ok ? LEVELS[d.worst] : 'No forecast'}</span><span class="what">${ok ? road : ''}${signs}${bits || (ok && !signs ? '<span class="bit">No trouble on the way</span>' : '')}${ok ? dim : ''}</span>`;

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
  plan.routes.forEach((r, i) => {
    const q = at(tags[i]); const w = Math.max(r.name.length * 6.6, 66) + 20;
    const x = Math.max(w / 2 + 6, Math.min(map.getSize().x - w / 2 - 6, q.x));
    // Slide up or down until the label is clear of the others.
    const home = Math.max(96, Math.min(floor - 6, q.y));
    const y = [0, -20, 20, -38, 38, -76, 76, -114, 114].map((o) => home + o).find((v) => v >= 96 && v <= floor - 6 && clear({ x, y: v }, w + 4, 36)) ?? home;
    const spot = map.containerPointToLatLng([x, y]);
    put({ lat: spot.lat, lon: spot.lng }, `<button class="via ${cls(all[i].worst)}${i === now.r ? ' on' : ''}" aria-pressed="${i === now.r}">${esc(r.name)}<br>${dur(r.hours)}</button>`, { zIndexOffset: 500 }).on('click', () => choose(i));
    taken.push({ x, y, w, h: 34 });
  });
  // One sign per warned region that has room for it.
  for (const w of active()) {
    for (const a of w.areas) {
      const box = L.latLngBounds(a); const c = box.getCenter();
      const q = map.latLngToContainerPoint(c);
      const wide = map.latLngToContainerPoint(box.getNorthEast()).x - map.latLngToContainerPoint(box.getSouthWest()).x;
      if (wide < 36 || q.x < 24 || q.x > size.x - 24 || q.y < 92 || q.y > floor || !clear(q, 32, 30)) continue;
      taken.push({ x: q.x, y: q.y, w: 30, h: 28 });
      put({ lat: c.lat, lon: c.lng }, `<button class="sign ${esc(w.colour)}" aria-label="${esc(w.title)}">${icon(w.code === 'trafficWeather' ? 'car' : 'alert')}</button>`)
        .bindPopup(`<b>${dayName(w.from, 'short')} ${clock(w.from)} – ${dayName(w.to, 'short')} ${clock(w.to)}</b><br>${esc(w.text)}`, { autoPanPaddingTopLeft: [10, 90], autoPanPaddingBottomRight: [10, $('panel').offsetHeight + 10] });
    }
  }
  // Trouble first, then fill the gaps so the whole road is described.
  const order = d.stops.map((s, i) => ({ s, i })).slice(1, -1).sort((a, b) => (b.s.level ?? 0) - (a.s.level ?? 0) || Math.abs(a.i - d.stops.length / 2) - Math.abs(b.i - d.stops.length / 2));
  for (const { s } of order) {
    if (s.level === null) continue;
    const q = at(s.p); const w = Math.max(56, s.p.name.length * 6.2);
    if (!clear(q, w + 6, 36)) continue;
    taken.push({ x: q.x, y: q.y, w, h: 34 });
    put(s.p, `<div class="pin ${cls(s.level)}"><b title="${esc(s.word)}">${icon(iconFor(s))}${deg(s.temp)}</b><span>${esc(s.p.name)}</span></div>`)
      .bindPopup(`<b>${clock(s.ms)} ${esc(s.p.name)}</b><br>${esc(s.word)}, ${deg(s.temp)}${s.mm >= 0.1 ? `<br>${s.mm.toFixed(1)} mm/h` : ''}${s.gust != null ? `<br>Gusts ${Math.round(s.gust)} m/s` : ''}${s.vis != null && s.vis < 5000 ? `<br>Visibility ${s.vis < 1000 ? `${Math.max(50, Math.round(s.vis / 50) * 50)} m` : `${Math.round(s.vis / 1000)} km`}` : ''}${s.disputed ? '<br>FMI’s forecasts disagree' : ''}`, { autoPanPaddingTopLeft: [10, 90], autoPanPaddingBottomRight: [10, $('panel').offsetHeight + 10] });
  }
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

/** Tapping a road holds it still; otherwise the slider follows the best one. */
function choose(i) { now.r = i; now.auto = false; bars(); update(); }

function about() {
  const stamp = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(plan.issued ?? plan.now);
  $('more').textContent = plan.warnings.length ? `${plan.warnings.length} warning${plan.warnings.length > 1 ? 's' : ''}` : 'Sources';
  $('infotext').innerHTML = `${plan.warnings.map((w) => `<p><strong>${esc(w.title)}</strong><br>${esc(w.text)}</p>`).join('')}${plan.missing.length ? `<p><strong>Not available just now: ${esc(plan.missing.join(', '))}.</strong></p>` : ''}
  <p>On the map, blue is rain, violet is snow and grey is fog, each as it will be when you are nearest to it.</p>
  <p>${plan.issued ? 'Forecast issued by FMI' : 'Forecast fetched'} ${stamp}. A guide, not a guarantee.</p>
  <p><a href="https://en.ilmatieteenlaitos.fi/open-data">Finnish Meteorological Institute</a> and <a href="https://www.digitraffic.fi/en/">Fintraffic / digitraffic.fi</a>, CC BY 4.0. Routes by <a href="https://www.graphhopper.com/">GraphHopper</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Coastline and lakes from Natural Earth.</p>`;
}

async function ask(q) {
  $('go').disabled = true;
  $('status').textContent = 'Checking every road…';
  try {
    const res = await fetch(`/api/plan?q=${encodeURIComponent(q)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    store.set(q);
    show(body);
  } catch (e) {
    $('status').textContent = e instanceof TypeError || e instanceof SyntaxError ? 'No answer from the server. Try again.' : e.message;
  } finally { $('go').disabled = false; }
}

const preview = document.documentElement.dataset.preview;
$('ask').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  $('q').blur();
  if (preview) $('status').textContent = 'This preview holds one saved trip.';
  else if (q) ask(q);
});
$('slider').addEventListener('input', (e) => { now.depart = ticks[+e.target.value]; map.closePopup(); update(); });
$('picks').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (b) { const x = picks[b.dataset.i]; now = { r: x.r, depart: x.depart, auto: true }; bars(); update(); } });
$('now').addEventListener('click', (e) => { if (e.target.closest('.switch')) { now.auto = true; bars(); update(); } });
$('more').addEventListener('click', () => $('info').showModal());
$('close').addEventListener('click', () => $('info').close());
map.on('zoomend', () => { if (plan) markers(plan.routes.map((_, i) => drive(plan, i, now.depart))); });
map.on('resize', () => { if (plan) { fit(); update(); } });

if (preview) {
  const p = await (await fetch('preview.json')).json();
  $('q').value = p.text;
  show(p);
} else if (store.get()) { $('q').value = store.get(); }
