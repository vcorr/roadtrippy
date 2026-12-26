import { PLACES } from '../public/places.js';

const common = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };

/** The place as the map service knows it: "Tampereelta" and "Kajaaniin" become Tampere and Kajaani. */
export function placeName(text) {
  const s = (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const low = s.toLowerCase();
  const known = PLACES.find((p) => p.toLowerCase() === low);
  if (known) return known;
  const stem = /^([\p{L}-]+?)(lta|ltä|sta|stä|lle|seen|hin|aan|een|iin|oon|uun|yyn|ään|öön)$/u.exec(low)?.[1];
  if (!stem) return s;
  return PLACES.map((p) => ({ p, c: common(stem, p.toLowerCase()) }))
    .filter(({ p, c }) => c >= Math.max(3, p.length - 2) && stem.length - c <= 2)
    .sort((a, b) => b.c - a.c || a.p.length - b.p.length)[0]?.p ?? s;
}
