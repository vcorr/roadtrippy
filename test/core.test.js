import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, bestRoad, drive, passing, grade, localParts, recommend, sunHeight, troubles, zoned } from '../public/core.js';
import { inside, parseAlerts, parseFmi, sameIssue, sensible } from '../lib/sources.js';

const DAY = zoned(2026, 12, 26, 0);
const DRY = [3, 0, 3, 5, 3];
const pt = (h, w) => ({ lat: 62, lon: 25, h, km: h * 80, name: `P${h}`, w });
const make = (routes, extra = {}) => ({ now: DAY, start: DAY - 6 * HOUR, warnings: [], trip: { days: [DAY], hours: [6, 18] }, routes, ...extra });
const one = (now, before = DRY) => { const p = pt(0, Array(7).fill(before)); p.w[6] = now; return grade(make([]), p, DAY); };

test('the same rain is worse near freezing', () => {
  assert.equal(one([5, 1, 3, 5, 32]).level, 1);
  assert.equal(one([0.5, 1, 3, 5, 32]).level, 2);
  assert.deepEqual([one([-1, 1, 3, 5, 32]).level, one([-1, 1, 3, 5, 32]).word], [3, 'Freezing rain']);
});
test('snow by rate, and wind makes it worse', () => {
  assert.deepEqual([0.1, 0.8, 2].map((mm) => one([-3, mm, 3, 5, 52]).level), [1, 2, 3]);
  assert.equal(one([-3, 0.8, 9, 16, 52]).word, 'Blowing snow');
});
test('dry but freezing after a wet night is flagged', () => {
  assert.equal(one([-1, 0, 3, 5, 3], [1, 0.5, 3, 5, 32]).word, 'Possible ice or slush');
  assert.equal(one([-1, 0, 3, 5, 3]).level, 0);
});
test('no forecast is never shown as good', () => assert.equal(one(null).level, null));
test('fog asks for care and never more; the short-range model overrules the fog class', () => {
  assert.deepEqual([0, 1, 2].map((f) => one([3, 0, 3, 5, 3, f]).level), [0, 0, 1]);
  const seen = (vis) => grade(make([]), { ...pt(0, Array(7).fill([3, 0, 3, 5, 3, 2])), m: Array(7).fill([vis, 0]) }, DAY).level;
  assert.deepEqual([200, 1900, 5000].map(seen), [1, 1, 0]);
  const p = { ...pt(0, Array(7).fill(DRY)), m: Array(7).fill([250, 0.6]) };
  const g = grade(make([]), p, DAY);
  assert.deepEqual([g.level, g.word, g.disputed], [1, 'Fog possible', true]);
});
test('official warnings and road surface raise the grade', () => {
  const p = { ...pt(0, Array(7).fill(DRY)), warn: [0], road: [[DAY, 1]] };
  assert.equal(grade(make([], { warnings: [{ from: DAY - 1, to: DAY + 1, colour: 'red' }] }), p, DAY).level, 3);
  assert.equal(grade(make([], { warnings: [{ from: DAY + 9, to: DAY + 10, colour: 'red' }] }), p, DAY).word, 'Poor road surface');
});

// A snowstorm sits over the middle of road A from 09:00 to 14:00.
const calm = () => Array(48).fill(DRY);
const stormy = () => calm().map((w, i) => (i >= 6 + 9 && i <= 6 + 14 ? [-4, 2.5, 12, 18, 53] : w));
const A = () => ({ hours: 4, km: 320, points: [pt(0, calm()), pt(2, stormy()), pt(4, calm())] });
const B = () => ({ hours: 5, km: 400, points: [pt(0, calm()), pt(2.5, calm()), pt(5, calm())] });
const hour = (d) => localParts(d.depart).h;

test('leaving at a better hour evades the storm', () => {
  const plan = make([A()]);
  assert.equal(drive(plan, 0, DAY + 9 * HOUR).worst, 3);
  const best = recommend(plan)[0];
  assert.equal(best.worst, 0);
  assert.ok(hour(best) + 2 < 9 || hour(best) + 2 > 14);
});
test('when the hour is fixed, the longer calm road wins', () => {
  const plan = make([A(), B()], { trip: { days: [DAY], hours: [9, 9] } });
  assert.equal(recommend(plan)[0].r, 1);
});
test('in equal weather the shorter road wins', () => {
  const plan = make([B(), { ...A(), points: [pt(0, calm()), pt(2, calm()), pt(4, calm())] }]);
  assert.equal(recommend(plan)[0].r, 1);
});
test('near-equal roads are called a tie, clearly different ones are not', () => {
  const same = make([A(), A()]);
  assert.equal(bestRoad([0, 1].map((r) => drive(same, r, DAY + 9 * HOUR))).tie, true);
  const plan = make([A(), B()]);
  const at = (h) => bestRoad([0, 1].map((r) => drive(plan, r, DAY + h * HOUR)));
  assert.deepEqual([at(9).r, at(9).tie], [1, false]); // storm on the short road
  assert.equal(at(16).r, 0); // storm over: the best road changes with the hour
});
test('one suggestion a day', () => {
  const p = recommend(make([A(), B()], { trip: { days: [DAY, DAY + 24 * HOUR], hours: [6, 7] } }));
  assert.ok(p.length <= 2 && new Set(p.map((d) => localParts(d.depart).d)).size === p.length);
});
test('roads over a tenth slower are dropped', () => assert.deepEqual(sensible([{ hours: 5.92 }, { hours: 5.93 }, { hours: 6.58 }]).map((r) => r.hours), [5.92, 5.93]));
test('on a short hop ten minutes more is still a fair choice', () => assert.equal(sensible([{ hours: 0.4 }, { hours: 0.5 }]).length, 2));
test('all places are judged on one forecast, even while FMI is changing it', async () => {
  const xml = (t) => `<om:resultTime><gml:timePosition>${t}</gml:timePosition></om:resultTime>`;
  const [old, now] = [xml('2026-12-24T12:00:00Z'), xml('2026-12-24T13:44:43Z')];
  let n = 0;
  assert.deepEqual(await sameIssue([async () => now, async () => (n++ < 2 ? old : now)], 1), [now, now]);
  await assert.rejects(sameIssue([async () => now, async () => old], 1), /changing forecasts/);
});
test('trips past the end of the forecast are not recommended', () => assert.deepEqual(recommend(make([{ hours: 4, points: [pt(0, []), pt(4, [])] }])), []));
test('the verdict is for the drive: a brief bad patch is not a poor drive, twenty minutes is', () => {
  const wet = (from, to) => ({ hours: 6, points: Array.from({ length: 25 }, (_, i) => pt(i / 4, i >= from && i <= to ? calm().map(() => [5, 5, 3, 5, 33]) : calm())) });
  const v = (r) => drive(make([r]), 0, DAY + 9 * HOUR).verdict;
  assert.deepEqual([v(wet(4, 4)), v(wet(4, 5)), v(wet(30, 30))], [1, 2, 0]);
  const hop = { hours: 0.3, points: [0, 0.1, 0.2, 0.3].map((h) => pt(h, calm().map(() => [5, 5, 3, 5, 33]))) };
  assert.equal(v(hop), 2); // short, but heavy rain all the way
});
test('troubles are merged and placed', () => {
  const t = troubles(drive(make([A()]), 0, DAY + 9 * HOUR));
  assert.deepEqual([t.length, t[0].word, t[0].start], [1, 'Heavy snow', 'P2']);
});

test('midnight in Finland, winter and summer', () => {
  assert.equal(new Date(zoned(2026, 12, 26, 0)).toISOString(), '2026-12-25T22:00:00.000Z');
  assert.equal(new Date(zoned(2026, 7, 1, 0)).toISOString(), '2026-06-30T21:00:00.000Z');
});
test('the sun: Tampere noon and night at midwinter', () => {
  const noon = sunHeight(zoned(2026, 12, 21, 12), 61.5, 23.76);
  assert.ok(noon > 4 && noon < 6, String(noon));
  assert.ok(sunHeight(zoned(2026, 12, 21, 0), 61.5, 23.76) < -40);
});
test('FMI values land on the right place and hour', () => {
  const xml = `<target:Location gml:id="a"><gml:name codeSpace="http://x/locationcode/name">Keskusta</gml:name><target:representativePoint xlink:href="#point-1"/><target:region codeSpace="http://x/location/region">Kajaani</target:region></target:Location>
  <gml:Point gml:id="point-1"><gml:pos>64.22200 27.72800 </gml:pos></gml:Point><gmlcov:positions>64.22200 27.72800 100 64.22200 27.72800 200</gmlcov:positions>
  <gml:doubleOrNilReasonTupleList>1 0 3 4 3 -2 NaN 3 4 51</gml:doubleOrNilReasonTupleList>`;
  const r = parseFmi(xml);
  assert.equal(r.names['64.222,27.728'], 'Kajaani');
  assert.deepEqual(r.series['64.222,27.728'].get(200e3), [-2, null, 3, 4, 51]);
});
test('sea warnings are ignored, land warnings are located', () => {
  const w = (code) => `<entry><info><language>en-GB</language><headline>H</headline><description>D</description><onset>2026-12-26T00:00:00+02:00</onset><expires>2026-12-26T08:00:00+02:00</expires><value>${code}</value><value>orange</value><polygon>60,20 60,30 70,30 70,20 60,20</polygon></info></entry>`;
  const a = parseAlerts(w('seaWind') + w('pedestrianSafety') + w('trafficWeather'));
  assert.deepEqual([a.length, a[0].colour, a[0].code], [1, 'orange', 'trafficWeather']);
  assert.ok(inside([64, 25], a[0].areas[0]) && !inside([64, 31], a[0].areas[0]));
});
