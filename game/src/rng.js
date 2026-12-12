// Seeded randomness. A Honeywake maze is fully described by its seed string,
// so a seed in the URL reproduces the exact garden, flowers and rings, and
// the property tests can replay any failure from its seed alone.

/** Hash any seed string to a 32-bit integer (FNV-1a). */
export function hashSeed(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A small fast PRNG (mulberry32) with the helpers maze building needs. */
export function makeRng(seedText) {
  let state = hashSeed(seedText) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Integer in [0, n). */
    int: (n) => Math.floor(next() * n),
    /** Float in [lo, hi). */
    range: (lo, hi) => lo + next() * (hi - lo),
    /** A shuffled copy; the input is left alone. */
    shuffled: (items) => {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    pick: (items) => items[Math.floor(next() * items.length)],
  };
}

/** Today's Daily seed: the UTC date, so the whole world shares one maze. */
export function dailySeed(now = new Date()) {
  return 'daily-' + now.toISOString().slice(0, 10);
}

/** A fresh readable seed for a new run, e.g. "honey-4821". */
export function freshSeed(rng = makeRng(String(Date.now()))) {
  return 'honey-' + (1000 + rng.int(9000));
}
