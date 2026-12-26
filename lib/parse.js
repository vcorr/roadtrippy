import { PLACES } from './places.js';
import { localParts, zoned } from '../public/core.js';

const DAY = [
  /^(sun(day)?s?|sunnuntai\p{L}*)$/u, /^(mon(day)?s?|maanantai\p{L}*)$/u, /^(tue(s|sday)?s?|tiistai\p{L}*)$/u,
  /^(wed(nesday)?s?|keskiviik\p{L}*)$/u, /^(thu(r|rs|rsday)?s?|torstai\p{L}*)$/u,
  /^(fri(day)?s?|perjantai\p{L}*)$/u, /^(sat(urday)?s?|lauantai\p{L}*)$/u,
];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUM = { one: 1, two: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, six: 6, seven: 7, week: 7, yhden: 1, kahden: 2, kolmen: 3, neljän: 4, viiden: 5, parin: 2, viikon: 7 };
const DAYNAME = '(?:mon|tue|wed|thu|fri|sat|sun)\\p{L}*';
const STOP = `(?=\\s+(?:to|from|in|on|at|by|via|this|next|any|some|whenever|whichever|the|today|tonight|tomorrow|within|during|before|after|when|which|what|and|or|between|sometime|early|late|leaving|${DAYNAME})(?!\\p{L})|\\s+\\d|\\s*[,.?!;]|\\s*$)`;
const VERB = '(?:drive|go|get|travel|leave|be|visit|take|head|know|make|see|avoid|evade|start|do|the)';

const weekday = (w) => DAY.findIndex((r) => r.test(w));
const common = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };

function finnish(words) {
  const out = {};
  for (const w of words) {
    const from = /^(.+?)(lta|ltä|sta|stä)$/u.exec(w);
    const to = /^(.+?)(lle|seen|hin|aan|een|iin|oon|uun|yyn|ään|öön)$/u.exec(w);
    const stem = (from || to)?.[1];
    if (!stem) continue;
    const hit = PLACES.map((p) => ({ p, c: common(stem, p.toLowerCase()) }))
      .filter(({ p, c }) => c >= Math.max(3, p.length - 2) && stem.length - c <= 2)
      .sort((a, b) => b.c - a.c || a.p.length - b.p.length)[0];
    if (hit) out[from ? 'from' : 'to'] ??= hit.p;
  }
  return out;
}

export function parseTrip(text, now = Date.now()) {
  const s = text.replace(/\s+/g, ' ').trim().slice(0, 300);
  const low = s.toLowerCase();
  const words = low.match(/[\p{L}\d.-]+/gu)?.map((w) => w.replace(/[.-]+$/, '')) ?? [];

  // Places
  const pick = (re) => re.exec(s)?.[1]?.trim();
  let from = pick(new RegExp(`(?<!\\p{L})from\\s+(?!${DAYNAME}(?!\\p{L}))(\\p{L}.*?)${STOP}`, 'iu'));
  let to = pick(new RegExp(`(?<!\\p{L})to\\s+(?!${VERB}(?!\\p{L})|${DAYNAME}(?:\\s|$|[,.?!]))(\\p{L}.*?)${STOP}`, 'iu'));
  if (!from && !to) {
    const m = new RegExp(`^(\\p{L}[\\p{L} -]*?)\\s*(?:\\s[-–]\\s|→|>)\\s*(\\p{L}.*?)${STOP}`, 'iu').exec(s);
    if (m) [, from, to] = m;
  }
  // "Tampere to Oulu ...": a place, then "to"
  if (!from && to) from = new RegExp(`^(\\p{L}[\\p{L}-]*(?:\\s\\p{L}[\\p{L}-]*)?)\\s+to\\s+${to}`, 'iu').exec(s)?.[1];
  if (from && /^(i|we|drive|driving|going|go|trip|travel|want|how|when|road)(\s|$)|(^|\s)(trip|roadtrip|drive|driving|going|go|get|way|route|travel|travelling|ride|visit|back|home)$/i.test(from)) from = undefined;
  const fi = finnish(words);
  from ||= fi.from;
  to ||= fi.to;

  // Days, as offsets from today in Finnish local time
  const t = localParts(now);
  const today = new Date(Date.UTC(t.y, t.m - 1, t.d));
  const offsets = new Set();
  const span = (a, b) => { for (let i = a; i <= b; i++) offsets.add(i); };
  // "Next week" is the calendar one, Monday to Sunday; "the next week" is seven days from now
  const nextWeek = /(?<!\bthe )\bnext week\b(?!end)|ensi viiko/.test(low);
  const monday = (1 - today.getUTCDay() + 7) % 7 || 7;
  const until = (wd) => (nextWeek ? monday + ((wd + 6) % 7) : (wd - today.getUTCDay() + 7) % 7);
  const range = /(\p{L}+)\s*(?:-|–|to|through|until)\s*(\p{L}+)/gu;
  for (const m of low.matchAll(range)) {
    const [a, b] = [weekday(m[1]), weekday(m[2])];
    if (a >= 0 && b >= 0) { const x = until(a); span(x, x + ((b - a + 7) % 7)); }
  }
  for (const w of words) { const d = weekday(w); if (d >= 0) offsets.add(until(d)); }
  if (/\b(today|tonight)\b|tänään/.test(low)) offsets.add(0);
  if (/day after tomorrow|ylihuomen/.test(low)) offsets.add(2);
  else if (/\btomorrow\b|huomen/.test(low)) offsets.add(1);
  if (/weekend|viikonlop/.test(low)) { const x = until(6); if (today.getUTCDay() === 0 && !nextWeek) offsets.add(0); else span(x, x + 1); }
  const date = (d, m) => {
    let v = Date.UTC(t.y, m - 1, d);
    if (v < today.getTime()) v = Date.UTC(t.y + 1, m - 1, d);
    offsets.add(Math.round((v - today) / 864e5));
  };
  for (const m of low.matchAll(/\b(\d{1,2})\.(\d{1,2})\.?(?!\d)/g)) if (+m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12) date(+m[1], +m[2]);
  const mon = MONTHS.join('|');
  for (const m of low.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${mon})[a-z]*\\b`, 'g'))) date(+m[1], MONTHS.indexOf(m[2]) + 1);
  for (const m of low.matchAll(new RegExp(`\\b(${mon})[a-z]*\\s+(\\d{1,2})\\b`, 'g'))) date(+m[2], MONTHS.indexOf(m[1]) + 1);
  const n = /(?<!\p{L})(?:next|within|coming|in|seuraavan|lähimmän|lähipäiv\p{L}*)\s+(?:the\s+)?(?:next\s+)?(?:a\s+)?(?:(\d+|\p{L}+)\s+)?(?:of\s+)?(days?|weeks?|päivän|vuorokauden|viikon)(?!\p{L})/u.exec(low);
  if (n && !nextWeek) {
    const c = n[2] === 'weeks' ? 9 : +n[1] || NUM[n[1]] || NUM[n[2]] || 3;
    span(0, Math.min(c, 9));
  }
  if (!offsets.size && nextWeek) span(monday, monday + 6);
  if (!offsets.size && /\bthis week\b|tällä viikolla/.test(low)) span(0, until(0));
  if (!offsets.size) span(0, 3);

  // Time of day
  let hours = [6, 18];
  if (/\bmorning\b|aamu/.test(low)) hours = [6, 11];
  else if (/\bafternoon\b|iltapäiv/.test(low)) hours = [12, 16];
  else if (/\b(evening|tonight)\b|illalla|(?<!\p{L})ilta(?!p)/u.test(low)) hours = [17, 22];
  const clock = (m) => { let h = +m[1]; if (m[2] === 'pm' && h < 12) h += 12; return h <= 23 ? h : null; };
  const after = /\bafter\s+(\d{1,2})(?::\d\d)?\s*(am|pm)?/.exec(low) || /(\d{1,2})(?:[.:]\d\d)?\s+()jälkeen/.exec(low);
  const before = /\bbefore\s+(\d{1,2})(?::\d\d)?\s*(am|pm)?/.exec(low) || /ennen\s+(?:klo\s+|kello\s+)?(\d{1,2})()/.exec(low);
  if (after && clock(after) !== null) hours = [clock(after), Math.max(hours[1], clock(after))];
  if (before && clock(before) !== null) hours = [Math.min(hours[0], clock(before)), clock(before)];

  const days = [...offsets].filter((o) => o >= 0 && o <= 9).sort((a, b) => a - b).map((o) => {
    const d = new Date(today.getTime() + o * 864e5);
    return zoned(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), 0);
  });
  return { from, to, days, hours };
}
