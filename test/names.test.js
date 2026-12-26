import test from 'node:test';
import assert from 'node:assert/strict';
import { placeName } from '../lib/names.js';
import { coming, where } from '../lib/plan.js';
import { HOUR, localParts, recommend, suggest, zoned } from '../public/core.js';

test('Finnish endings are understood, and other names left alone', () => {
  const want = { Tampereelta: 'Tampere', Kajaaniin: 'Kajaani', helsingistä: 'Helsinki', Ouluun: 'Oulu', Turusta: 'Turku', Lahteen: 'Lahti', Rovaniemelle: 'Rovaniemi', Poriin: 'Pori', Jyväskylään: 'Jyväskylä', tampere: 'Tampere', '  Kuopio ': 'Kuopio', 'Kauppakatu 3, Tampere': 'Kauppakatu 3, Tampere', Nuorgam: 'Nuorgam', '': '' };
  for (const [a, b] of Object.entries(want)) assert.equal(placeName(a), b, a);
});
test('a position is a place without a name, and only in Finland', () => {
  assert.deepEqual(where('@61.498,23.760'), { lat: 61.498, lon: 23.76 });
  assert.equal(where('@59.33,18.07'), null); // Stockholm
  assert.equal(where('Tampere'), undefined);
  assert.equal(where('@x,y'), undefined);
});
test('ten days, each at Finnish midnight, across a clock change', () => {
  const days = coming(zoned(2026, 10, 20, 23));
  assert.equal(days.length, 10);
  assert.deepEqual(days.map((d) => [localParts(d).d, localParts(d).h]), [20, 21, 22, 23, 24, 25, 26, 27, 28, 29].map((d) => [d, 0]));
});
test('late in the day, the hours still left are offered', () => {
  const day = zoned(2026, 12, 26, 0); const DRY = [3, 0, 3, 5, 3];
  const point = (h) => ({ lat: 62, lon: 25, h, km: h * 80, name: `P${h}`, w: Array(60).fill(DRY) });
  const at = (hour) => recommend({ now: day + hour * HOUR, start: day - 6 * HOUR, trip: { days: [day], hours: [6, 18] }, warnings: [], routes: [{ name: 'a', hours: 1, points: [point(0), point(0.5), point(1)] }] });
  assert.ok(localParts(at(20)[0].depart).h >= 20);
  assert.ok(localParts(at(9)[0].depart).h <= 18);
  assert.equal(at(23.5).length, 0);
});
test('one better departure is named: today first, then a late one, then the soonest better day', () => {
  const day = (n, h) => zoned(2026, 12, 26 + n, h);
  const go = (depart, verdict, score, long = 6) => ({ depart, arrive: depart + long * HOUR, verdict, score, dark: 0 });
  const bad = go(day(0, 8), 2, 9); const [noon, sun, mon] = [go(day(0, 12), 1, 4), go(day(1, 13), 1, 4), go(day(2, 9), 0, 2)];
  const ask = (o) => suggest(bad, { hours: [], picks: [], leaving: true, ...o });
  assert.deepEqual(ask({ picks: [mon, sun, noon] }), { kind: 'best', to: noon });
  assert.deepEqual(ask({ picks: [mon, sun, bad] }), { kind: 'wait', to: sun });
  assert.equal(ask({ picks: [mon, sun, bad], leaving: false }), null);
  const late = go(day(0, 20), 0, 7);
  assert.deepEqual(ask({ picks: [sun, bad], hours: [null, late] }), { kind: 'late', to: late });
  assert.equal(ask({ hours: [go(day(0, 22), 0, 7), go(day(0, 2), 0, 7)] }), null); // there at four, or off at two: nobody's advice
  const smoother = go(day(0, 10), 2, 5);
  assert.deepEqual(ask({ picks: [smoother] }), { kind: 'best', to: smoother });
  assert.equal(suggest(go(day(0, 8), 0, 4), { hours: [], picks: [go(day(0, 9), 0, 2)], leaving: true }), null); // good enough already
});
