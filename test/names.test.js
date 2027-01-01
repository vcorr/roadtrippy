import test from 'node:test';
import assert from 'node:assert/strict';
import { placeName } from '../lib/names.js';
import { coming, where } from '../lib/plan.js';
import { surface } from '../lib/sources.js';
import { HOUR, bestRoad, drive, grade, localParts, recommend, suggest, zoned } from '../public/core.js';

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
test('a stop delays what comes after it, and picks the road that passes it', () => {
  const day = zoned(2026, 12, 28, 0); const at = (h, name) => ({ lat: 62, lon: 25, h, km: h * 80, name, w: Array(60).fill([3, 0, 3, 5, 3]) });
  const road = (mid) => ({ hours: 6, points: [at(0, 'A'), at(2, 'Shared'), at(4, mid), at(6, 'B')] });
  const plan = { now: day, start: day - 6 * HOUR, warnings: [], trip: { days: [day], hours: [6, 18] }, routes: [road('West'), road('Kuopio')] };
  const go = (rest, r = 1) => drive({ ...plan, rest }, r, day + 10 * HOUR);
  const hours = (d) => d.stops.map((s) => (s.ms - d.depart) / HOUR);
  assert.deepEqual([go(null).breaks, (go(null).arrive - go(null).depart) / HOUR], [1, 7]); // two halves
  const lunch = go({ place: 'Kuopio', hours: 1.5 });
  assert.deepEqual(hours(lunch), [0, 2, 4, 7.5]);
  assert.deepEqual([lunch.off, go({ place: 'Kuopio', hours: 1.5 }, 0).off, go({ place: 'Shared', hours: 1 }, 0).off], [false, true, false]);
  assert.equal(bestRoad([0, 1].map((r) => go({ place: 'Kuopio', hours: 1 }, r))).r, 1);
  assert.equal(go({ hours: 0 }).breaks, 0);
});
test('daylight never wins over a better verdict', () => {
  const day = zoned(2026, 12, 28, 0); const none = Array(24).fill(null);
  const at = (h, verdict, score, dark) => ({ depart: day + h * HOUR, arrive: day + (h + 6) * HOUR, verdict, score, dark });
  const best = (a, b) => recommend({ now: day, trip: { days: [day], hours: [6, 18] } }, [none.with(7, a).with(8, b)])[0];
  assert.equal(best(at(7, 0, 2.5, 1.7), at(8, 1, 2.6, 0.6)).verdict, 0);
  assert.equal(localParts(best(at(7, 0, 2.5, 1.7), at(8, 0, 2.6, 0.6)).depart).h, 8);
});
test('an hour never looks better because the road-surface forecast has run out', () => {
  const day = zoned(2027, 1, 1, 0); const at = (h) => day + h * HOUR;
  const p = { lat: 62, lon: 25, w: Array(60).fill([3, 0, 3, 5, 3]), road: [[at(4), 2], [at(10), 2]] };
  const plan = { start: day, warnings: [] }; const g = (h, q = p) => { const x = grade(plan, q, at(h)); return [x.level, x.blind]; };
  assert.deepEqual([g(10), g(13), g(14), g(23), g(25)], [[3, false], [3, false], [3, true], [3, true], [0, false]]);
  assert.equal(grade(plan, p, at(25), at(22)).level, 3); // left before midnight
  assert.deepEqual(g(14, { ...p, road: [[at(4), 2], [at(10), 0]] }), [0, false]); // it had recovered
  assert.deepEqual(g(0, { ...p, road: [[at(4), 2], [at(10), 2]] }), [0, false]); // not backwards in time
});

test('weather and road are judged apart, and a stretch without road data is not taken to be fine', () => {
  const day = Date.UTC(2027, 0, 1, 6); const at = (h) => day + h * HOUR;
  const pts = (road) => [0, 1, 2, 3, 4].map((h) => ({ name: `P${h}`, h, lat: 62, lon: 25, w: Array(60).fill([1, 0, 3, 5, 3]), ...(road(h) && { road: [[at(0), road(h), 'SNOW'], [at(6), road(h), 'SNOW']] }) }));
  const make = (road, more) => ({ now: day, start: day - 6 * HOUR, warnings: [], trip: { days: [day], hours: [6, 18] }, roadsTo: at(6), routes: [{ hours: 4, points: pts(road) }], ...more });
  const a = drive(make(() => 1), 0, day);
  assert.deepEqual([a.verdict, a.sky, a.way, a.state, a.bare], [2, 0, 2, 'SNOW', 0]);
  const b = drive(make((h) => (h < 3 ? 1 : 0)), 0, day);
  assert.deepEqual([b.way, b.bare], [2, 1.5]);
  const c = drive(make(() => 0), 0, day);
  assert.deepEqual([c.verdict, c.sky, c.way, c.bare], [1, 0, null, 4]);
  assert.equal(drive(make(() => 0, { roadsTo: null }), 0, day).verdict, 0); // no road forecast at all: nothing to compare with
});

test('a stretch is as bad as a third of it, and unknown when most of it is', () => {
  const s = (c, r) => [{ time: '2027-01-01T08:00:00Z', overallRoadCondition: c, roadCondition: r }];
  const ok = s('NORMAL_CONDITION', 'DRY'); const poor = s('POOR_CONDITION', 'SNOW'); const worst = s('EXTREMELY_POOR_CONDITION', 'ICE');
  const t = Date.parse('2027-01-01T08:00:00Z');
  assert.deepEqual(surface([ok, ok, poor]), [[t, 1, 'SNOW']]);
  assert.deepEqual(surface([ok, ok, ok, worst]), [[t, 0, 'DRY']]);
  assert.deepEqual(surface([ok, poor, worst]), [[t, 2, 'ICE']]);
  assert.deepEqual(surface([ok, undefined, undefined, undefined]), []);
  assert.deepEqual(surface([s('NOT_KNOWN', 'NOT_KNOWN')]), []);
});

test('the best hour has the best verdict, even when a worse one has less trouble in all', () => {
  const day = Date.UTC(2026, 11, 31, 22); // midnight in Finland
  const w = Array.from({ length: 60 }, (_, i) => (i - 6 < 13 ? [-3, i - 6 === 9 ? 2 : 0, 3, 5, i - 6 === 9 ? 53 : 3] : [1, 0.5, 3, 5, 31]));
  const pts = [0, 1, 2, 3].map((h) => ({ name: `P${h}`, h, lat: 62, lon: 25, w }));
  const plan = { now: day, start: day - 6 * HOUR, warnings: [], trip: { days: [day], hours: [8, 15] }, routes: [{ hours: 3, points: pts }] };
  const verdicts = Array.from({ length: 8 }, (_, i) => drive(plan, 0, day + (8 + i) * HOUR).verdict);
  assert.equal(recommend(plan)[0].verdict, Math.min(...verdicts));
});
