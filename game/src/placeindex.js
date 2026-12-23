// What the map search finds, and in which order (no DOM; tools/placeindex_test.mjs). Names come from assets/places.json
// (tools/build_places.py) and the race list. Loaded when search first opens.
const SHORT = { st: 'street', rd: 'road', ave: 'avenue', av: 'avenue', dr: 'drive', ln: 'lane', ct: 'court', cir: 'circle', pl: 'place',
  blvd: 'boulevard', hwy: 'highway', pkwy: 'parkway', lp: 'loop', n: 'north', s: 'south', e: 'east', w: 'west', ne: 'northeast',
  nw: 'northwest', se: 'southeast', sw: 'southwest', ctr: 'center', centre: 'center', theatre: 'theater', mt: 'mount', ft: 'fort',
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th' };
export const words = text => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’.]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
const full = word => SHORT[word] || word;

// at most one letter wrong, missing, added or swapped with its neighbour
export function oneOff(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
// how well a typed word fits one word of a name: whole 4, its beginning 3, one letter off 2 or 1, not at all 0
function fit(typed, word) {
  if (typed === word || full(typed) === word) return 4;
  if (word.startsWith(typed)) return 3;
  if (typed.length < 4 || /\d/.test(typed) || /\d/.test(word)) return 0;            // "12th" is not "13th" with a mistake
  if (oneOff(typed, word)) return 2;
  return word.length > typed.length && [0, 1, -1].some(n => oneOff(typed, word.slice(0, typed.length + n))) ? 1 : 0;
}
const WEIGHT = { town: 3, place: 2, race: 1, street: 0 };

// races: the game's race list ({ id, name, vehicle, start: { x, z, yaw } })
export function createPlaceIndex(data, races = []) {
  if (data?.v !== 1) throw Error('Unknown place list');
  const towns = data.towns.map(([name, x, z]) => ({ name, type: 'town', kind: name === 'Delphian' ? 'School campus' : 'Town', where: '', x, z }));
  const all = [...towns], where = (town, near) => (near ? 'near ' : '') + towns[town].name;
  for (let i = 0; i < data.places.length; i += 6) {
    const [name, kind, town, near, x, z] = data.places.slice(i, i + 6);
    all.push({ name, type: 'place', kind: data.kinds[kind], where: where(town, near), x, z });
  }
  for (const race of races) all.push({ name: race.name, type: 'race', kind: 'Race start', where: '', x: race.start.x, z: race.start.z, yaw: race.start.yaw });
  for (let i = 0; i < data.streets.length; i += 5) {
    const [name, town, near, x, z] = data.streets.slice(i, i + 5);
    all.push({ name, type: 'street', kind: 'Road', where: where(town, near), x, z });
  }
  const seen = new Set(), list = all.filter(p => { const key = `${words(p.name).join(' ')}|${p.where}`; return !seen.has(key) && seen.add(key); });
  for (const p of list) { p.nameWords = words(p.name).map(full); p.moreWords = [...words(p.where), ...words(p.kind)].map(full); }

  function score(p, typed) {
    let total = 0, inName = 0, exact = 0;
    const used = new Set();
    for (const word of typed) {
      let best = 0, at = -1;
      p.nameWords.forEach((w, i) => { const f = used.has(i) ? 0 : fit(word, w) * 2; if (f > best) { best = f; at = i; } });
      if (at >= 0) { used.add(at); inName++; if (best === 8) exact++; }
      for (const w of p.moreWords) { const f = fit(word, w); if (f > best) { if (at >= 0) { used.delete(at); inName--; at = -1; } best = f; } }
      if (!best) return 0;
      total += best;
    }
    if (!inName) return 0;                                  // "sheridan" alone is the town, not every road in it
    return total * 10 + 12 * exact / p.nameWords.length + 6 * inName / p.nameWords.length + (used.has(0) ? 2 : 0) + WEIGHT[p.type] * 3;
  }
  return {
    size: list.length, towns, list,
    // the best matches for what was typed; from: { x, z }, equal ones nearest first
    find(text, { from = null, limit = 8 } = {}) {
      const typed = words(text).slice(0, 8);
      if (!typed.length) return [];
      const away = p => (from ? Math.hypot(p.x - from.x, p.z - from.z) : 0);
      return list.map(p => [score(p, typed), p]).filter(s => s[0]).sort((a, b) => b[0] - a[0] || away(a[1]) - away(b[1])).slice(0, limit).map(s => s[1]);
    },
  };
}
