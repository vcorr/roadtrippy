import test from 'node:test';
import assert from 'node:assert/strict';
import { placeName } from '../lib/names.js';
import { coming, where } from '../lib/plan.js';
import { HOUR, localParts, recommend, zoned } from '../public/core.js';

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
