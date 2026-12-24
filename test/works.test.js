import test from 'node:test';
import assert from 'node:assert/strict';
import { HOUR, drive, bestRoad, localParts, passing, recommend, zoned } from '../public/core.js';
import { nameRoutes } from '../lib/sources.js';
import { onRoute, readWork } from '../lib/works.js';

const SUN = zoned(2026, 12, 27, 0);
const week = [1, 2, 3, 4, 5].map((d) => [d, 420, 1020]);
const part = (o) => ({ from: 0, to: null, hours: [], closed: false, limit: null, metres: null, delay: null, ...o });
const DRY = [3, 0, 3, 5, 3];
const road = (o) => ({ hours: 4, points: [0, 2, 4].map((h) => ({ lat: 62, lon: 25, h, w: Array(60).fill(DRY) })), works: [], ...o });
const make = (routes, works = [], hours = [6, 18]) => ({ now: SUN, start: SUN - 6 * HOUR, warnings: [], works, trip: { days: [SUN], hours }, routes });

test('a weekday site is quiet on Sunday and busy on Monday', () => {
  const w = { parts: [part({ hours: week, stops: true, limit: 50, metres: 4000 })] };
  const [sun, mon] = [passing(w, SUN + 10 * HOUR), passing(w, SUN + 34 * HOUR)];
  assert.deepEqual([sun.busy, mon.busy], [false, true]);
  assert.ok(sun.minutes > 1 && mon.minutes > sun.minutes + 3);
});
test('night work runs past midnight', () => {
  const w = { parts: [part({ hours: [[6, 1320, 360]] })] }; // Saturday 22:00 to 06:00
  assert.deepEqual([2, 7].map((h) => passing(w, SUN + h * HOUR).busy), [true, false]);
});
test('a finished site is not in force', () => assert.equal(passing({ parts: [part({ to: SUN })] }, SUN + HOUR), null));
test('a closed road is avoided, ordinary works hardly matter', () => {
  const at = (k) => ({ works: [{ k, h: 2, end: false }] });
  const plan = make([road(at(0)), road({ hours: 4.2 })], [{ parts: [part({ closed: true })] }, { parts: [part({ limit: 50, metres: 500 })] }]);
  const both = () => [0, 1].map((r) => drive(plan, r, SUN + 10 * HOUR));
  assert.deepEqual([bestRoad(both()).r, both()[0].worst], [1, 3]);
  plan.routes[0] = road(at(1));
  assert.equal(bestRoad(both()).r, 0);
});
test('between equal hours, daylight decides', () => {
  const [p] = recommend(make([road()]));
  assert.ok(p.dark < 0.1 && localParts(p.depart).h >= 8, String(localParts(p.depart).h));
});

const path = Array.from({ length: 101 }, (_, i) => [62 + i * 0.001, 25]);
const route = { path, cum: path.map((_, i) => i * 0.1112), refs: new Set(['4']), streets: new Set() };
const line = (c) => ({ type: 'LineString', coordinates: c });
test('a site counts only when it follows the road driven', () => {
  const along = line([62.01, 62.012, 62.014, 62.016, 62.018].map((y) => [25, y]));
  const across = line([-2, -1, 0, 1, 2].map((x) => [25 + x * 0.002, 62.05]));
  assert.ok(Math.abs(onRoute({ road: 4 }, along, route).first - 1.1) < 0.2);
  assert.equal(onRoute({ road: 4 }, across, route), null);
  assert.equal(onRoute({ road: 9 }, along, route), null);
});
test('Fintraffic records are read', () => {
  const w = readWork({ properties: { situationId: 'x', situationType: 'road work', announcements: [{ language: 'fi', title: 'Tie 9, Laukaa. Tietyö. ', features: [], locationDetails: { roadAddressLocation: { primaryPoint: { municipality: 'Laukaa', roadAddress: { road: 9 } } } }, roadWorkPhases: [{ workingHours: [{ weekday: 'Friday', startTime: '07:00', endTime: '17:00' }], timeAndDuration: { startTime: '2025-10-14T21:00:00Z' }, restrictions: [{ type: 'speed limit', restriction: { quantity: 50 } }] }] }] } });
  assert.deepEqual([w.road, w.place, w.street, w.parts[0].limit, w.parts[0].hours[0]], [9, 'Laukaa', '', 50, [5, 420, 1020]]);
});
test('a long haul is not sent through the night', () => {
  const long = { ...road({ hours: 10 }), points: [0, 2, 4, 6, 8, 10].map((h) => ({ lat: 62, lon: 25, h, w: Array(60).fill(DRY) })) };
  const plan = make([long]);
  assert.ok(drive(plan, 0, SUN + 16 * HOUR).night > 2);
  assert.ok(localParts(recommend(plan)[0].arrive).h < 23 && localParts(recommend(plan)[0].depart).h <= 12);
});
test('two roads never share a name', () => {
  const r = (lat) => ({ roads: ['12'], points: [[61.5, 23.8], [lat, 23.6], [61.48, 23.45]].map(([la, lon]) => ({ lat: la, lon, name: 'Tampere' })) });
  const rs = [r(61.52), r(61.45)];
  nameRoutes(rs);
  assert.deepEqual(rs.map((x) => x.name), ['northern road', 'southern road']);
});
