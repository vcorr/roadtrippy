import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { whyBetter } from '../public/core.js';
import { parseAlerts } from '../lib/sources.js';
import { TEXT, genitive } from '../public/text.js';

test('both languages say the same things', () => {
  const shape = (o) => Object.entries(o).map(([k, v]) => [k, typeof v, v && typeof v === 'object' ? Object.keys(v).join() : '']).sort();
  assert.deepEqual(shape(TEXT.fi), shape(TEXT.en));
});
test('every word a point can be graded with has Finnish', () => {
  const code = readFileSync(new URL('../public/core.js', import.meta.url), 'utf8');
  const words = [...code.matchAll(/raise\([^;]*?'([^']+)'\)/g), ...code.matchAll(/word(?: =|:) '([^']+)'/g)].map((m) => m[1]);
  assert.ok(words.length > 15);
  for (const w of [...words, 'Partly cloudy', 'Yellow warning area', 'Orange warning area', 'Red warning area']) assert.notEqual(TEXT.fi.word(w), w, w);
});
test('Finnish route names inflect', () => {
  const want = { Kuopio: 'Kuopion', Äänekoski: 'Äänekosken', Lahti: 'Lahden', Tampere: 'Tampereen', Turku: 'Turun', Seinäjoki: 'Seinäjoen', Uurainen: 'Uuraisten', Kurikka: 'Kurikan', Haapavesi: 'Haapaveden', Varkaus: 'Varkauden' };
  for (const [a, b] of Object.entries(want)) assert.equal(genitive(a), b);
  assert.deepEqual(['via Kuopio', 'road 924', 'western road', 'direct'].map(TEXT.fi.route), ['Kuopion kautta', 'tie 924', 'läntinen reitti', 'suora reitti']);
});
test('the reason is the biggest difference, and near-equals have none', () => {
  const d = (score, stops, extra) => ({ score, depart: 0, arrive: 6 * 36e5, lost: 0, closed: false, stops, ...extra });
  const s = (word, level, dt) => ({ word, level, dt });
  const a = d(5, [s('Rain', 1, 2), s('Gusty', 1, 0.5)]);
  assert.deepEqual(whyBetter(a, d(7, [s('Rain', 1, 4)])), { kind: 'rain', hours: 2 });
  assert.equal(whyBetter(a, d(5.2, [s('Rain', 1, 3)])), null);
  assert.deepEqual(whyBetter(a, d(9, [], { closed: true })), { kind: 'closed' });
  assert.deepEqual(whyBetter(a, d(11, [s('Heavy rain', 2, 2)])), { kind: 'milder' });
  assert.equal(whyBetter(a, d(8, a.stops, { lost: 90 })).kind, 'works');
});
test('warnings carry FMI’s own Finnish', () => {
  const info = (l, h) => `<info><language>${l}</language><headline>${h}</headline><description>${h}!</description><onset>2026-12-26T00:00:00+02:00</onset><expires>2026-12-26T08:00:00+02:00</expires><value>trafficWeather</value><value>yellow</value><polygon>60,20 60,30 70,30 60,20</polygon></info>`;
  const [w] = parseAlerts(`<entry>${info('en-GB', 'Bad')}${info('fi-FI', 'Huono')}</entry>`);
  assert.deepEqual([w.title, w.titleFi, w.textFi], ['Bad', 'Huono', 'Huono!']);
});
