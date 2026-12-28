/* Answer grading. Pure functions, no DOM: runs in the browser and in Node tests.
 *
 * grade(question, text) returns one of:
 *   { kind: 'niche' }   recognized, safe
 *   { kind: 'basic' }   recognized, too obvious
 *   { kind: 'wrong' }   on the verified wrong list, and typed exactly
 *   { kind: 'close' }   probably a misspelling of "meant", but ask before counting it
 *   { kind: 'unknown' } not recognized: we never call this wrong
 * A misspelling we're sure about is accepted, with fixed: true, so the game can show what he heard.
 *   { kind: 'many' }    several answers at once
 *   { kind: 'empty' }   nothing to grade
 *
 * The rule that matters: only an exact match can be "wrong". Typos, partial
 * matches and near misses can help a player but never eliminate one.
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./words.js'));
  else root.BLUFFGrading = make(root.BLUFFWords);
})(typeof self !== 'undefined' ? self : this, function (WORDS) {
  const LETTERS = { 'ø': 'o', 'ł': 'l', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i' };
  const LEAD = /^(?:(?:i think|i guess|i would say|id say|probably|definitely|obviously|maybe|um|uh|well|like|a|an|the|some|my) )+(?=\S)/;
  const TAIL = /(?: (?:please|i guess|i think|obviously|duh|lol|maybe))+$/;

  function normalize(text) {
    const s = String(text).toLowerCase()
      .replace(/[øłßæœđðþı]/g, c => LETTERS[c])
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/['’‘`´]/g, '')
      .replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/#/g, ' sharp ')
      .replace(/[^a-z0-9]+/g, ' ').trim().replace(/ +/g, ' ');
    return s.replace(LEAD, '').replace(TAIL, '') || s;
  }
  const squash = s => s.replace(/ /g, '');
  const singular = s => s.split(' ').map(w => w.length < 4 ? w : w
    .replace(/ies$/, 'y').replace(/(ch|sh|x|ss|to)es$/, '$1').replace(/([^s])s$/, '$1')).join('');
  const digits = s => (s.match(/\d+/g) || []).join(',');

  /* Damerau-Levenshtein: counts insert, delete, replace and swapped neighbors. */
  function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }

  /* How a name sounds, roughly: "shumaker" and "schumacher" come out the same, and so do "fettel" and "vettel". */
  const sound = s => s.replace(/s?ch(?=[^aeiou]|$)|tch/g, 'k').replace(/sch|sh/g, 'S').replace(/ch/g, 'k').replace(/ph/g, 'f').replace(/[gt]h/g, m => m[0]).replace(/que$/, 'k').replace(/^ts/, 's')
    .replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's').replace(/[vw]/g, 'f').replace(/y/g, 'i')
    .replace(/([^aeiou0-9])\1+/g, '$1').replace(/([^aeiou])e$/, '$1');
  const VOWEL = /[aeiou]/, ALIKE = ['td', 'bp', 'gk', 'gj', 'mn', 'sS', 'lr', 'bf', 'kS'], KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const beside = (a, b) => KEYS.some(row => row.includes(a) && row.includes(b) && Math.abs(row.indexOf(a) - row.indexOf(b)) === 1);
  const drop = c => c === 'h' ? .3 : 'aeiou'.includes(c) ? .5 : .8;
  const cheap = new Map(), swap = (a, b) => { const k = a + b; let v = cheap.get(k); if (v === undefined) cheap.set(k, v = differ(a, b)); return v; }; // looked up, because it's asked thousands of times
  const differ = (a, b) => a === b ? 0 : VOWEL.test(a) && VOWEL.test(b) ? .4 : ALIKE.some(p => p.includes(a) && p.includes(b)) ? .5 : beside(a, b) ? .8 : 1;
  /* The same idea as distance(), but mixing up vowels or letters that sound alike costs less than a completely different letter. */
  function slip(a, b, max) {
    let before, last = [0], row;
    for (let j = 1; j <= b.length; j++) last[j] = last[j - 1] + drop(b[j - 1]);
    for (let i = 1; i <= a.length; i++, before = last, last = row) {
      row = [last[0] + drop(a[i - 1])];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(last[j] + drop(a[i - 1]), row[j - 1] + drop(b[j - 1]), last[j - 1] + swap(a[i - 1], b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + .7);
      }
      if (last && Math.min(...row) > max) return 9; // already too far off
    }
    return last[b.length] + (a[0] !== b[0] ? .3 : 0);
  }
  /* How far off a misspelling may be, by length: sure enough to accept it, or close enough to ask. */
  const SURE = n => n < 4 ? -1 : n < 5 ? .5 : n < 7 ? 1 : n < 8 ? 1.1 : 1.8, MAYBE = n => n < 4 ? -1 : n < 5 ? .5 : n < 7 ? 1.2 : n < 8 ? 1.75 : 2;
  function closest(pool, tight, num) {
    const mine = sound(tight); let best = null;
    for (const t of pool) {
      if (Math.abs(t.tight.length - tight.length) > 3 || digits(t.key) !== num) continue;
      const n = Math.min(tight.length, t.tight.length), max = t.deep ? SURE(n) * .6 : MAYBE(n);
      if (max < 0) continue;
      const cost = Math.min(slip(mine, t.sound, max), t.tight[0] === tight[0] && max >= .9 ? distance(tight, t.tight) * .9 : 9);
      if (cost > max) continue;
      const score = cost + (t.deep ? .6 : 0) - (t.kind === 'basic' ? .1 : 0);
      if (!best || score < best.score) best = { t, cost, score, sure: cost <= SURE(n) };
    }
    return best;
  }

  const cache = new WeakMap();
  /* "v60 | hario v60" is one answer with two spellings. */
  function terms(q) {
    if (cache.has(q)) return cache.get(q);
    const list = [];
    for (const kind of ['niche', 'basic', 'wrong'])
      q[kind].forEach((entry, at) => { // answers from q.deep on are the obscure ones, which famous names beat
        const names = entry.split('|').map(s => s.trim()).filter(Boolean);
        names.forEach(raw => {
          const key = normalize(raw);
          list.push({ kind, raw, key, tight: squash(key), one: singular(key), entry, sound: sound(squash(key)), deep: kind === 'niche' && q.deep !== undefined && at >= q.deep });
        });
      });
    /* A comeback belongs to the answer it was written for, plus other forms of it in the same entry:
     * longer or shorter ("iced latte", "mcqueen"), plurals and -ing forms, initials ("psl") and near spellings ("expresso").
     * For a nickname those rules can't see, list it too: "snoop | snoop dogg": "...". */
    const lines = Object.entries(q.lines || {}).flatMap(([k, text]) => k.split('|').map(n => ({ key: normalize(n), text })));
    const has = (long, short) => (' ' + long + ' ').includes(' ' + short + ' ');
    const initials = (short, long) => short.length > 1 && long.includes(' ') && [long, long.replace(/\b(and|of|the) /g, '')].some(w => w.split(' ').map(x => x[0]).join('') === short.replace(/ /g, ''));
    const spelling = (a, b) => Math.min(a.length, b.length) >= 5 && a[0] === b[0] && distance(a, b) <= 1;
    const root = s => singular(s).replace(/(ing|ed|e)$/, '').replace(/([bdglmnprt])\1$/, '$1'), forms = (a, b) => root(a).length > 2 && root(a) === root(b);
    const alike = (a, b) => has(a, b) || has(b, a) || forms(a, b) || initials(a, b) || initials(b, a) || spelling(a, b);
    for (const t of list) {
      const own = lines.find(l => l.key === t.key) || lines.find(l => alike(l.key, t.key) && list.some(o => o.key === l.key && o.entry === t.entry));
      t.line = own && own.text;
    }
    cache.set(q, list);
    return list;
  }

  const allowedTypos = n => n >= 8 ? 2 : n >= 5 ? 1 : 0;
  const result = t => ({ kind: t.kind, name: t.raw, line: t.line, entry: t.entry });

  function exact(list, s) {
    const tight = squash(s), one = singular(s);
    return list.find(t => t.key === s) || list.find(t => t.tight === tight) || list.find(t => t.one === one);
  }

  /* How many different answers are in there, with nothing between them? "rwanda yemen kenya" is three.
   * Longest names first and no word used twice, so "papua new guinea" is one. */
  function several(list, s, joined) {
    let rest = ' ' + s + ' '; const found = new Set();
    for (const t of [...list].sort((a, b) => b.key.length - a.key.length)) {
      if (t.key.length < 3 || !rest.includes(' ' + t.key + ' ')) continue;
      found.add(t.entry); rest = rest.replace(' ' + t.key + ' ', ' | ');
    }
    // Two names side by side are often one real answer ("spaghetti carbonara", "ribeye steak"). Three aren't, and neither are two with an "and".
    return found.size > 2 || (found.size === 2 && joined);
  }

  function grade(q, text) {
    const raw = String(text).trim();
    if (!/[\p{L}\p{N}]/u.test(raw)) return { kind: 'empty' };
    const s = normalize(raw), list = terms(q);
    if (!s) return { kind: 'unknown' }; // e.g. typed in another alphabet

    const helpful = list.filter(t => t.kind !== 'wrong'), num = digits(s);
    // Small typos. Numbers must match exactly: SL29 is not SL28.
    const tight = squash(s);
    const near = pool => {
      let best = null, dist = 9;
      for (const t of pool) {
        const max = allowedTypos(Math.min(tight.length, t.tight.length));
        if (!max || Math.abs(t.tight.length - tight.length) > max || t.tight[0] !== tight[0] || digits(t.key) !== num) continue;
        const d = distance(tight, t.tight);
        if (d <= max && d < dist) { best = t; dist = d; }
      }
      return { best, dist };
    };

    const hit = exact(list, s);
    if (hit && (hit.kind !== 'wrong' || hit.key === s || hit.tight === tight)) return result(hit);
    if (hit) { // only wrong as a plural or singular: "atlanti" is Atlantic mistyped, not Atlantis
      const meant = near(helpful);
      if (meant.dist <= 1) return result(meant.best);
      return tight.length < 5 ? { kind: 'unknown' } : result(hit); // too short to be sure: "mar" may not be Mars
    }

    const parts = raw.split(/[,;/]|\bor\b/i).map(normalize).filter(Boolean);
    if (parts.length > 1 && new Set(parts.map(p => (exact(list, p) || {}).key).filter(Boolean)).size > 1) return { kind: 'many' };

    // The answer inside a longer phrase: "an iced cortado". Longest match wins; niche wins ties.
    // Numbers must match here too: "juno 107" isn't a Juno-106.
    const padded = ' ' + s + ' ';
    const inside = helpful.filter(t => t.key.length >= 4 && digits(t.key) === num && padded.includes(' ' + t.key + ' '))
      .sort((a, b) => b.key.length - a.key.length)[0];
    const good = closest(helpful, tight, num), ordinary = WORDS.has(s), sure = good && good.sure && !ordinary; // "breaks" is a real word, so he asks if you meant brakes
    if (!sure && several(helpful, s, /\b(and|or|plus|then)\b/.test(s))) return { kind: 'many' };
    // "pumkin spice latte" is a misspelled pumpkin spice latte, not a kind of latte.
    if (inside && !(sure && good.t.key.length > inside.key.length)) return result(inside);
    if (!good || (ordinary && !good.sure)) return { kind: 'unknown' };

    // If it looks more like a known wrong answer, we don't accept it, but we don't punish it as wrong either.
    const bad = closest(list.filter(t => t.kind === 'wrong'), tight, num);
    if (bad && bad.cost < good.cost) return { kind: 'unknown' };
    return sure ? { ...result(good.t), fixed: true } : { kind: 'close', meant: result(good.t) };
  }

  return { grade, normalize, distance, terms };
});
