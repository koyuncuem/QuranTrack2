import { PHRASES } from "./graph.js";

// Exact forward filter over every position of the Qur'an.
//
// Instead of transcribing audio and searching for the text, the tracker keeps a probability for every phoneme of the
// Qur'an and for "this is not Qur'an recitation". Each 40 ms acoustic frame updates all of them. A misheard sound
// lowers the odds of the right place a little; it never loses it. Finding the place, following it, repeats, skipped
// words and jumps to another surah are all the same computation.

export const DEFAULTS = {
  floor: 0.012,        // probability of any sound being heard wrongly as any other
  creep: 0.02,         // share of the above that remains while nothing is heard
  acoustic: 0.8,       // weight of the acoustics; frames are correlated, so below 1
  background: 0.15,    // how well "not Qur'an" explains a voiced frame, relative to the best sound
  skipSound: 0.03,     // a sound swallowed by reverberation
  reopen: 0.4,         // a held vowel heard again after a gap
  nextAyah: 0.05,      // going straight on past the end of an ayah, where most reciters stop
  repeat: 0.0015,      // going back to each one of the last words
  repeatSpan: 40,
  skipWord: 0.002,
  jumpAyah: 1e-4,      // leaving an ayah end for the start of any ayah
  jumpWord: 1e-6,      // leaving any word for any word
  leave: 2e-4,         // recitation giving way to something else, per word
  aside: 0.01,         // an interruption after a word: the congregation, a cough, a word to someone
  praise: 0.5,         // `background` during an interruption for the sounds of "Allah", which congregations call out
  resume: 0.02,        // per frame, picking the recitation up again nearby
  forget: 1e-3,        // per frame, the interruption turning out to be the end
  enter: 0.02,         // per frame, from "something else" to an ayah or word start
  phrase: 0.5,         // and to one of the known phrases, relative to the above
  toPhrase: 2e-3,      // an ayah end followed by a phrase
};

const pairs = "aā iī uū لɫ رʀ نŋ مɱ قQ طT بB جJ دD".split(" ");
const near = "قك كغ صس سث زذ ظذ ضد ضظ طت تد هح حخ ءع ءه عح غخ من مb دض طد زس فث يi وu يī وū au ai iu".split(" ");

function confusion(tokens) {
  const V = tokens.length + 1;
  const C = new Float32Array(V * V);
  for (let v = 1; v < V; v++) C[v * V + v] = 1;
  const put = (list, x) => {
    for (const [a, b] of list) {
      const i = tokens.indexOf(a) + 1, j = tokens.indexOf(b) + 1;
      if (i && j) C[i * V + j] = C[j * V + i] = x;
    }
  };
  put(near, 0.12);
  put(pairs, 0.6);
  return C;
}

export class Tracker {
  /** `wasm` is the compiled engine/tracker.wasm module. */
  constructor(graph, wasm, options = {}) {
    const g = (this.g = graph);
    this.o = { ...DEFAULTS, ...options };
    this.V = g.tokens.length + 1;
    this.C = confusion(g.tokens);
    this.praise = [..."ءaɫāهu"].map((c) => g.tokens.indexOf(c) + 1);
    this.silent = g.tokens.indexOf("§") + 1;
    const x = (this.x = new WebAssembly.Instance(wasm).exports);
    const ayahs = g.ayahFirstWord.length - 1, words = g.words.length;
    if (g.bWord.length > 65536) throw new Error("too many branches");
    this.t = x.make(g.label.length, words, g.quran, g.exitState.length, g.bWord.length, ayahs);
    this.pAt = x.alloc(4 * this.V);
    const heap = x.memory.buffer;
    const put = (i, data) => new data.constructor(heap, x.field(this.t, i), data.length).set(data);
    [[0, g.label], [1, g.flags], [4, g.first], [8, g.exitState], [9, g.exitWord], [10, g.bFirst], [11, g.bWord], [12, g.bFrom], [13, g.bTo], [14, g.ayahFirstWord]].forEach(([i, d]) => put(i, d));
    const floats = (i, n) => new Float32Array(heap, x.field(this.t, i), n);
    this.B = floats(3, g.label.length);
    this.out = floats(5, words);
    this.into = floats(6, words);
    this.mass = floats(7, words);
    this.p = new Float32Array(heap, this.pAt, this.V);

    this.surahStart = [];
    for (let w = 0; w < g.quran; w++) if (g.words[w].ayah === 1 && g.words[w].word === 1) this.surahStart.push(w);
    // The basmala is itself the first ayah of al-Fatiha, so there it leads to the second.
    this.afterBasmala = this.surahStart.map((w, i) => (i ? w : g.words.findIndex((q) => q.ayah === 2)));
    this.kinds = new Set(g.words.slice(g.quran).map((w) => w.phrase)).size;
    this.reset();
  }

  reset() {
    this.x.clear(this.t, 1);
  }

  /** Start from a place the user pointed at. */
  seek(word) {
    this.x.clear(this.t, word ? 0.02 : 1);
    if (word) this.B[this.g.first[word] - 1] = 0.98;
  }

  /** One frame of log-probabilities (V values from `at`). */
  push(logp, at = 0) {
    const { g, o, V, C, p, x, t, out, into, silent } = this;
    // How well each sound explains the frame, allowing for mishearing.
    const blank = Math.exp(logp[at]) + Math.exp(logp[at + silent]);
    // In a silence nothing was misheard, so the reading must not creep forward through it.
    const floor = o.floor * (o.creep + (1 - o.creep) * (1 - blank));
    for (let v = 1; v < V; v++) {
      let s = 0;
      for (let u = 1; u < V; u++) { const c = C[v * V + u]; if (c) s += c * Math.exp(logp[at + u]); }
      p[v] = Math.pow(floor + (1 - floor) * Math.min(1, s), o.acoustic);
    }
    const bg = Math.pow(blank + o.background * Math.max(0, 1 - blank), o.acoustic);
    let praise = 0;
    for (const v of this.praise) praise += Math.exp(logp[at + v]);
    const bgAside = Math.pow(blank + o.background * Math.max(0, 1 - blank - praise) + o.praise * praise, o.acoustic);
    const pb = Math.pow(o.floor + (1 - o.floor) * blank, o.acoustic);

    const any = x.finish(t, o.resume), ends = x.ayahEnds(t), G = x.none(t) / x.scaleOf(t);
    const ayahs = g.ayahFirstWord.length - 1;
    let free = G * o.enter, spoken = 0;
    // What a finished phrase leads to.
    let toSurah = 0, toBasmala = 0;
    for (let w = g.quran; w < g.words.length; w++) {
      const next = PHRASES[g.words[w].phrase].next, m = out[w];
      spoken += m;
      if (next === "surah") toSurah += m * 0.9;
      if (next === "basmala") { toBasmala += m * 0.5; free += m * 0.4; }
    }
    x.begin(t, (any * o.jumpWord + free * 0.3) / g.quran, (ends * o.jumpAyah + free * 0.7) / ayahs, o.skipWord, o.repeat, o.repeatSpan);
    for (let a = 1; a < ayahs; a++) { const w = g.ayahFirstWord[a]; into[w] -= (1 - o.nextAyah) * out[w - 1]; }
    for (const w of this.afterBasmala) into[w] += toSurah / this.afterBasmala.length;
    const each = (G * o.enter * o.phrase + any * o.leave * 0.3 + ends * o.toPhrase) / this.kinds;
    for (let w = g.quran; w < g.words.length; w++) into[w] = each;
    into[g.quran] += toBasmala;
    x.step(t, this.pAt, pb, bg, bgAside, o.aside, o.forget, any * o.leave + spoken * 0.3, o.skipSound, o.reopen);
  }

  /** Where the reciter is: the likeliest neighbourhood, the word in it, and the runner-up elsewhere. */
  read() {
    const { g, mass } = this, W = g.quran;
    this.x.masses(this.t);
    let top = 0;
    for (let w = 1; w < W; w++) if (mass[w] > mass[top]) top = w;
    const around = (c) => { let s = 0; for (let w = Math.max(0, c - 6); w <= Math.min(W - 1, c + 6); w++) s += mass[w]; return s; };
    let second = -1;
    for (let w = 0; w < W; w++) if (Math.abs(w - top) > 12 && (second < 0 || mass[w] > mass[second])) second = w;
    let phrase = -1, pPhrase = 0;
    for (let w = W; w < mass.length; w++) if (mass[w] > pPhrase) { pPhrase = mass[w]; phrase = g.words[w].phrase; }
    return { word: top, p: around(top), exact: mass[top], other: second, pOther: around(second), none: this.x.none(this.t), paused: this.x.paused(this.t), phrase, pPhrase };
  }
}
