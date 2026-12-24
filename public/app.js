import { HOUR, LEVELS, TZ, clock, dayKey, dayName, drive, recommend, sunHeight, troubles } from './core.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cls = (l) => (l === null ? 'lx' : `l${l}`);
const dur = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const deg = (t) => `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(t)}`;
const store = { get: () => { try { return localStorage.getItem('trip'); } catch { return null; } }, set: (v) => { try { localStorage.setItem('trip', v); } catch { /* private mode */ } } };

let plan; let picks = []; let now = { r: 0, depart: 0 }; let ticks = [];
const HALF = HOUR / 2;

/** One plain sentence about the weather on a drive. */
function sum(d) {
  const temps = d.stops.filter((s) => s.level !== null).map((s) => Math.round(s.temp));
  const range = temps.length ? `${deg(Math.min(...temps))} to ${deg(Math.max(...temps))} °C` : '';
  if (d.covered < 0.95) return `The forecast does not cover this whole drive. ${range}`;
  const t = troubles(d).sort((a, b) => b.level - a.level || (b.to - b.from) - (a.to - a.from));
  if (!t.length) return `No trouble forecast along the way, ${range}.`;
  const where = (x) => `${x.word.toLowerCase()} ${clock(x.from) === clock(x.to) ? `around ${clock(x.from)}` : `${clock(x.from)}–${clock(x.to)}`}${x.start ? ` near ${x.start}` : ''}`;
  const s = t.slice(0, 2).map(where).join(', then ');
  return `${s[0].toUpperCase()}${s.slice(1)}${t.length > 2 ? `, and ${t.length - 2} more` : ''}. ${range}.`;
}

const when = (d) => `${dayName(d.depart)} ${clock(d.depart)}`;

function show(p) {
  plan = p;
  picks = recommend(p);
  const first = Math.max(p.now, p.trip.days[0]);
  const last = p.trip.days.at(-1) + 23.5 * HOUR;
  ticks = [];
  for (let t = Math.ceil(first / HALF) * HALF; t <= last; t += HALF) ticks.push(t);
  $('slider').max = ticks.length - 1;
  $('result').hidden = false;

  if (!picks.length) {
    $('answer').innerHTML = '<h1>No forecast for that yet</h1><p>None of these departures is fully covered. Try nearer days.</p>';
    $('picks').innerHTML = '';
    now = { r: 0, depart: ticks[0] };
  } else {
    const b = picks[0];
    const same = picks.find((d) => d.r !== b.r && dayKey(d.depart) === dayKey(b.depart));
    const tie = same && Math.abs(same.risk - b.risk) < 0.25 ? ` The road ${p.routes[same.r].name} is just as good.` : '';
    const doubt = b.disputed >= 0.5 ? ` FMI’s two forecasts disagree about rain or snow for ${dur(b.disputed)} of it, so check again before you go.` : '';
    $('answer').innerHTML = `<h1>${b.worst > 1 ? 'Least bad' : 'Leave'}: ${esc(when(b))}, ${esc(p.routes[b.r].name)}</h1><p>${esc(p.trip.from)} to ${esc(p.trip.to)}, arriving ${clock(b.arrive)} without stops. ${esc(sum(b))}${esc(tie)}${esc(doubt)}</p>`;
    $('picks').innerHTML = picks.map((d, i) => `<button class="pick" id="pick${i}" data-i="${i}"><b>${esc(when(d))}</b><span>${esc(p.routes[d.r].name)}, ${p.routes[d.r].km} km, ${dur(p.routes[d.r].hours)}</span><div class="badge ${cls(d.worst)}">${i === 0 ? 'Best: ' : ''}${LEVELS[d.worst].toLowerCase()}</div><span>${esc(sum(d))}</span></button>`).join('');
    now = { r: b.r, depart: b.depart };
  }
  strips();
  const list = p.warnings.map((w) => `<p><strong>${esc(w.title)}.</strong> ${esc(w.text)}</p>`).join('');
  const miss = p.missing.length ? `<p><strong>Not checked, because the service did not answer: ${esc(p.missing.join(', '))}.</strong></p>` : '';
  const stamp = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(p.now);
  $('foot').innerHTML = `${list}${miss}<p>Forecast fetched ${stamp}. A colour is a guide, not a guarantee: look at the road before you trust it.</p><p>Weather and warnings: <a href="https://en.ilmatieteenlaitos.fi/open-data">Finnish Meteorological Institute</a>, CC BY 4.0. Road surface, about 12 hours ahead: <a href="https://www.digitraffic.fi/en/">Fintraffic / digitraffic.fi</a>, CC BY 4.0. Routes: <a href="https://www.graphhopper.com/">GraphHopper</a>, © OpenStreetMap contributors.</p>`;
  update();
}

function strips() {
  const hours = ticks.filter((_, i) => i % 2 === 0);
  $('rows').innerHTML = plan.routes.map((r, i) => {
    const bars = hours.map((t) => {
      const d = drive(plan, i, t);
      const known = d.covered >= 0.95;
      const p = r.points[0];
      return `<i class="${known ? cls(d.worst) : 'lx'}${sunHeight(t, p.lat, p.lon) < -6 ? ' night' : ''}" style="height:${known ? Math.min(100, 8 + 92 * Math.sqrt(d.risk / r.hours / 5)) : 4}%"></i>`;
    }).join('');
    return `<button class="row" id="road${i}" data-r="${i}"><span class="nm">${esc(r.name)}, ${r.km} km${r.roads.length ? `, road${r.roads.length > 1 ? 's' : ''} ${esc(r.roads.join(', '))}` : ''}</span><span class="bars">${bars}</span></button>`;
  }).join('') + '<div id="line"></div>';
  const groups = [];
  for (const t of ticks) { if (groups.at(-1)?.k === dayKey(t)) groups.at(-1).n++; else groups.push({ k: dayKey(t), n: 1, t }); }
  $('days').innerHTML = groups.map((g) => `<span style="flex:${g.n}">${g.n > 8 ? dayName(g.t, groups.length > 4 ? 'short' : 'long') : ''}</span>`).join('');
}

function update() {
  const d = drive(plan, now.r, now.depart);
  const r = plan.routes[now.r];
  const i = Math.max(0, ticks.indexOf(now.depart));
  $('slider').value = i;
  $('slider').setAttribute('aria-valuetext', `${when(d)}, ${LEVELS[d.worst]}`);
  $('line').style.cssText = `left:calc(${(i / Math.max(1, ticks.length - 1)) * 100}% + ${15 - (30 * i) / Math.max(1, ticks.length - 1)}px);height:${$('rows').offsetHeight + 8}px`;
  document.querySelectorAll('.row').forEach((e) => e.setAttribute('aria-pressed', +e.dataset.r === now.r));
  document.querySelectorAll('.pick').forEach((e) => { const x = picks[e.dataset.i]; e.setAttribute('aria-pressed', x.r === now.r && x.depart === now.depart); });
  const known = d.covered >= 0.95;
  $('chosen').innerHTML = `<strong>Leave ${esc(when(d))}, arrive ${clock(d.arrive)}${dayKey(d.arrive) !== dayKey(d.depart) ? ` on ${dayName(d.arrive)}` : ''}.</strong> <span class="badge ${known ? cls(d.worst) : 'lx'}">${known ? LEVELS[d.worst] : 'Unknown'}</span>. ${esc(sum(d))}${d.dark >= 0.25 ? ` ${dur(d.dark)} in the dark.` : ''}`;
  $('maptitle').textContent = `The road ${r.name}`;
  const end = d.stops.length - 1;
  const named = (s, k) => (k === 0 ? plan.trip.from : k === end ? plan.trip.to : s.p.name);
  // Keep a point if it is a new place or the conditions change there.
  const kept = d.stops.filter((s, k) => {
    const last = d.stops[k - 1];
    return k === 0 || k === end || s.word !== last.word || (s.p.name && s.p.name !== last.p.name && s.p.name !== plan.trip.to);
  });
  let shown = '';
  $('drive').innerHTML = kept.map((s) => {
    const place = named(s, d.stops.indexOf(s));
    const name = place && place !== shown ? place : `${s.p.km} km`;
    shown = place;
    const bits = s.level === null ? [] : [s.word !== s.sky ? s.sky.toLowerCase() : '', s.mm >= 0.1 ? `${s.mm.toFixed(1)} mm/h` : '', s.gust != null ? `gusts ${Math.round(s.gust)} m/s` : '', s.vis != null && s.vis < 5000 ? `visibility ${s.vis < 1000 ? `${Math.max(50, Math.round(s.vis / 50) * 50)} m` : `${(s.vis / 1000).toFixed(0)} km`}` : '', s.disputed ? 'forecasts disagree' : '', s.dark ? 'dark' : ''].filter(Boolean);
    return `<li class="${cls(s.level)}"><span class="t">${clock(s.ms)}</span><span class="dot"></span><span>${esc(name)}: ${esc(s.word.toLowerCase())}<small>${esc(bits.join(', '))}</small></span><span class="deg">${s.level === null ? '' : `${deg(Math.round(s.temp))}°`}</span></li>`;
  }).join('');
  draw(d);
}

function draw(d) {
  const svg = $('map');
  const W = svg.clientWidth; const H = svg.clientHeight;
  if (!W || !plan) return;
  const all = plan.routes.flatMap((r) => r.points.flatMap((p) => p.line));
  const k = Math.cos((all[0][0] * Math.PI) / 180);
  const xs = all.map((c) => c[1] * k); const ys = all.map((c) => c[0]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = { x: 70, y: 28 };
  const z = Math.min((W - 2 * pad.x) / (x1 - x0 || 1), (H - 2 * pad.y) / (y1 - y0 || 1));
  const pt = ([lat, lon]) => [W / 2 + (lon * k - (x0 + x1) / 2) * z, H / 2 - (lat - (y0 + y1) / 2) * z];
  const path = (line) => 'M' + line.map((c) => pt(c).map((v) => v.toFixed(1)).join(' ')).join('L');
  const road = (i, stops, wide) => plan.routes[i].points.slice(1).map((p, j) => `<path class="${wide ? cls(stops[j + 1].level) : 'lx'}" stroke-width="${wide ? 8 : 4}" d="${path(p.line)}"/>`).join('');
  let out = plan.routes.map((_, i) => (i === now.r ? '' : road(i))).join('') + road(now.r, d.stops, true);
  const taken = [];
  const label = (p, force) => {
    const [x, y] = pt([p.lat, p.lon]);
    const right = x < W * 0.6;
    const w = p.name.length * 8 + 14;
    const box = right ? [x, x + w] : [x - w, x];
    if (!p.name || (!force && taken.some((b) => Math.abs(b[2] - y) < 20 && box[0] < b[1] && box[1] > b[0]))) return;
    taken.push([...box, y]);
    out += `<circle cx="${x}" cy="${y}" r="${force ? 6 : 3.5}" fill="var(--ink)" stroke="var(--bg)" stroke-width="2"/><text x="${x + (right ? 12 : -12)}" y="${y + 5}" text-anchor="${right ? 'start' : 'end'}">${esc(p.name)}</text>`;
  };
  const mine = plan.routes[now.r].points;
  label({ ...mine[0], name: plan.trip.from }, true);
  label({ ...mine.at(-1), name: plan.trip.to }, true);
  const seen = new Set([plan.trip.from, plan.trip.to, mine[0].name, mine.at(-1).name]);
  mine.forEach((p, i) => { if (i % 2 === 0 && !seen.has(p.name)) { seen.add(p.name); label(p); } });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = out;
}

async function ask(q) {
  $('go').disabled = true;
  $('status').textContent = 'Reading the forecast along every road…';
  try {
    const res = await fetch(`/api/plan?q=${encodeURIComponent(q)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    $('status').textContent = '';
    store.set(q);
    show(body);
  } catch (e) {
    $('status').textContent = e instanceof TypeError || e instanceof SyntaxError ? 'I could not reach the server. Try again in a moment.' : e.message;
  } finally { $('go').disabled = false; }
}

$('ask').addEventListener('submit', (e) => { e.preventDefault(); const q = $('q').value.trim(); if (q) ask(q); else $('q').focus(); });
$('q').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('ask').requestSubmit(); } });
$('slider').addEventListener('input', (e) => { now.depart = ticks[+e.target.value]; update(); });
$('rows').addEventListener('click', (e) => { const b = e.target.closest('.row'); if (b) { now.r = +b.dataset.r; update(); } });
$('picks').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (b) { const d = picks[b.dataset.i]; now = { r: d.r, depart: d.depart }; update(); } });
const sized = new ResizeObserver(() => { if (plan) update(); });
sized.observe($('map'));

if (document.documentElement.dataset.preview) {
  // A saved forecast, for showing the page where there is no server.
  const p = await (await fetch('preview.json')).json();
  $('q').value = p.text;
  $('status').textContent = 'Preview with one saved forecast. Everything below works; searching for a new trip does not.';
  show(p);
  $('ask').addEventListener('submit', (e) => { e.stopImmediatePropagation(); e.preventDefault(); $('status').textContent = 'This preview holds one saved trip. New trips need the real app.'; }, true);
} else if (store.get()) $('q').value = store.get();
