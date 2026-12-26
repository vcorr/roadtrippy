import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrip } from '../lib/parse.js';
import { localParts, zoned } from '../public/core.js';

const NOW = zoned(2026, 12, 24, 15); // a Thursday
const run = (s) => { const t = parseTrip(s, NOW); return [t.from, t.to, t.days.map((d) => localParts(d).d).join(' ')]; };
const cases = [
  ['I want drive to Kajaani from Tampere in the next 3 days. When should I go and which route?', 'Tampere', 'Kajaani', '24 25 26 27'],
  ['we are going to Kajaani from Tampere on Saturday or Sunday', 'Tampere', 'Kajaani', '26 27'],
  ['I want to drive from Tampere to Kajaani tomorrow', 'Tampere', 'Kajaani', '25'],
  ['Helsinki - Rovaniemi this weekend', 'Helsinki', 'Rovaniemi', '26 27'],
  ['Tampere to Oulu friday to sunday', undefined, 'Oulu', '25 26 27'],
  ['from Espoo to Vaasa on 28.12.', 'Espoo', 'Vaasa', '28'],
  ['from Espoo to Vaasa on 2 January', 'Espoo', 'Vaasa', '2'],
  ['Haluan ajaa Tampereelta Kajaaniin lauantaina tai sunnuntaina', 'Tampere', 'Kajaani', '26 27'],
  ['Helsingistä Ouluun huomenna', 'Helsinki', 'Oulu', '25'],
  ['Turusta Lahteen ylihuomenna', 'Turku', 'Lahti', '26'],
  ['Rovaniemeltä Poriin seuraavan 2 päivän aikana', 'Rovaniemi', 'Pori', '24 25 26'],
  ['Tampere to Rovaniemi any day next week', undefined, 'Rovaniemi', '28 29 30 31 1 2'],
  ['Tampereelta Rovaniemelle ensi viikolla', 'Tampere', 'Rovaniemi', '28 29 30 31 1 2'],
  ['Tampere to Rovaniemi next week on Tuesday', undefined, 'Rovaniemi', '29'],
  ['Tampere to Rovaniemi in the next week', undefined, 'Rovaniemi', '24 25 26 27 28 29 30 31'],
  ['Tampere to Rovaniemi this week', undefined, 'Rovaniemi', '24 25 26 27'],
  ['Tampere to Rovaniemi next weekend', undefined, 'Rovaniemi', '26 27'],
  ['Lahdesta Jyväskylään', 'Lahti', 'Jyväskylä', '24 25 26 27'],
];
for (const [s, from, to, days] of cases) test(s, () => assert.deepEqual(run(s), [from ?? 'Tampere', to, days]));

test('time of day narrows the departures', () => {
  assert.deepEqual(parseTrip('from A to B tomorrow morning', NOW).hours, [6, 11]);
  assert.deepEqual(parseTrip('from A to B tomorrow after 2 pm', NOW).hours, [14, 18]);
  assert.deepEqual(parseTrip('Tampereelta Ouluun huomenna ennen klo 10', NOW).hours, [6, 10]);
});
test('a missing place stays missing', () => assert.equal(parseTrip('drive to Kajaani tomorrow', NOW).from, undefined));
test('"a trip to X" is not a departure from "trip"', () => {
  for (const s of ['Christmas trip to Kajaani', 'road trip to Oulu tomorrow', 'the best way to Kuopio']) assert.equal(parseTrip(s, NOW).from, undefined, s);
});
