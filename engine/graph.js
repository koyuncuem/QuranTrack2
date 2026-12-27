// Turns the phoneme reference of the whole Qur'an into flat arrays the tracker can sweep in one pass.
//
// Every word is a chain of phoneme states. A reciter may stop on a word (waqf) or restart from it (ibtida), which
// changes how the word starts or ends. Those pronunciations share the common part of the main chain and only their
// differing sounds become extra "branch" states.

const commonPrefix = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};
const commonSuffix = (a, b) => {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
};

// What surrounds recitation in a mosque. Each phrase is one long "word" after the last word of the Qur'an.
// `next`: what usually follows ("surah": the start of a surah, "ayah": any ayah, "basmala", or nothing in particular).
export const PHRASES = [
  { name: "Besmele", next: "surah", sounds: ["بiسمiلāهiʀaحمāنiʀaحīم", "بiسمiلāهiʀaحمāنiʀaحīمi"] },
  { name: "Eûzü", next: "basmala", sounds: ["ءaعūذuبiلāهiمiنaشaيطāنiʀaجīم", "ءaعūذuبiلāهiمiنaشaيطāنiʀaجīمi"] },
  { name: "Sadakallah", sounds: ["صaدaقaɫāهuلعaظīم"] },
  { name: "Cemaat", sounds: ["ءaɫāه", "مāشāءaɫāه"] },
  { name: "Tekbir", sounds: ["ءaɫāهuءaكبaʀ"] },
  { name: "Tesmi", sounds: ["سaمiعaɫāهuلiمaنحaمiدaه"] },
  { name: "Tahmid", sounds: ["ʀaبaنāلaكaلحaمD", "ʀaبaنāوaلaكaلحaمD"] },
  { name: "Selam", sounds: ["ءaسaلāمuعaلaيكuموaʀaحمaتuɫāه"] },
  { name: "Âmin", sounds: ["ءāمīن"] },
  { name: "Kelime-i tevhid", sounds: ["لāءiلāهaءiلaɫāه"] },
  { name: "Ezan", sounds: ["ءaشهaدuءaلāءiلāهaءiلaɫāه", "ءaشهaدuءaنaمuحaمaدaʀaسūلuɫāه", "حaيaعaلaصaلāه", "حaيaعaلaلفaلāح", "قaDقāمaتiصaلāه"] },
];

/** Words of the reference, in mushaf order: { surah, ayah, word, text, main, stops, starts }. */
export function readWords(ref) {
  const words = [];
  for (const [surah, ayah, ids, joined] of ref.packedAyahs) {
    ids.forEach((id, i) => {
      const rec = ref.dict[id];
      const last = i === ids.length - 1;
      const main = last && joined ? joined : rec[1];
      const waqf = rec[7] ? rec[7] : [rec[1]];
      const iso = !rec[8] ? waqf : rec[8] === 1 ? [rec[1]] : rec[8];
      const stops = new Set([...waqf, ...(last ? [rec[1]] : [])]);
      stops.delete(main);
      // The onset heard only when starting afresh from this word, e.g. a hamza before the article.
      const starts = new Set();
      for (const form of iso) {
        const base = waqf.find((w) => w.length && form !== w && form.endsWith(w)) ?? "";
        if (base) starts.add(form.slice(0, form.length - base.length));
        else {
          // The first sound itself may differ (ل becoming ɫ after the opening vowel).
          const k = Math.max(...waqf.map((w) => commonSuffix(form, w)), 0);
          const prefix = form.slice(0, form.length - k);
          if (prefix.length && prefix.length <= 5 && k > 0) starts.add(prefix + "|" + k);
        }
      }
      words.push({ surah, ayah, word: i + 1, text: rec[0], main, stops: [...stops], starts: [...starts], waqf });
    });
  }
  return words;
}

export function buildGraph(ref) {
  const words = readWords(ref);
  const quran = words.length;
  PHRASES.forEach((p, i) => p.sounds.forEach((main) => words.push({ phrase: i, main, stops: [], starts: [] })));
  const tokens = ref.inventory.compact_tokens;
  const idOf = new Map([...tokens].map((c, i) => [c, i + 1]));
  const W = words.length;

  let mainCount = 0;
  for (const w of words) mainCount += w.main.length;
  const label = new Uint8Array(mainCount);
  const first = new Int32Array(W + 1);
  let n = 0;
  for (let w = 0; w < W; w++) {
    first[w] = n;
    for (const c of words[w].main) label[n++] = idOf.get(c);
  }
  first[W] = n;

  // Early exits: a word that ends on a prefix of its main chain. exitState[k] belongs to exitWord[k].
  const exitState = [], exitWord = [];
  // Branches: short chains; from >= 0 enters from a main state, from === -1 from the start of the word; to >= 0 joins
  // a main state, to === -1 ends the word.
  const branches = [];
  for (let w = 0; w < W; w++) {
    const { main, stops, starts } = words[w];
    for (const s of stops) {
      const k = commonPrefix(main, s);
      if (k === s.length) {
        if (k > 0 && k < main.length) { exitState.push(first[w] + k - 1); exitWord.push(w); }
      } else if (s.length) {
        branches.push({ word: w, from: k ? first[w] + k - 1 : -1, to: -1, seq: s.slice(k) });
      }
    }
    for (const s of starts) {
      const bar = s.indexOf("|");
      const seq = bar < 0 ? s : s.slice(0, bar);
      let join = 0;
      if (bar >= 0) {
        // The shared tail was measured on the stopping form; find where it begins in the main chain.
        const tail = Number(s.slice(bar + 1));
        const base = words[w].waqf.find((f) => f.length >= tail) ?? main;
        join = base.length - tail;
        if (join < 0 || join >= main.length || base.slice(0, join + 1) !== main.slice(0, join + 1)) continue;
      }
      branches.push({ word: w, from: -1, to: first[w] + join, seq });
    }
  }
  let sounds = mainCount;
  for (const b of branches) sounds += b.seq.length;
  const all = new Uint8Array(sounds);
  all.set(label);
  const bFirst = new Int32Array(branches.length + 1);
  let m = mainCount;
  branches.forEach((b, i) => {
    bFirst[i] = m;
    for (const c of b.seq) all[m++] = idOf.get(c);
  });
  bFirst[branches.length] = m;

  // Which moves each sound allows: 1 from the sound before, 2 straight from it (the two differ), 4 past a swallowed
  // sound, 8 a held vowel or nasal that is heard again after a gap.
  const held = new Set([..."aiuāīūنمŋɱ"].map((c) => idOf.get(c)));
  const flags = new Uint8Array(sounds);
  const mark = (s, e) => {
    for (let j = s; j < e; j++) flags[j] = (j > s ? 1 : 0) | (j > s && all[j] !== all[j - 1] ? 2 : 0) | (j > s + 1 ? 4 : 0) | (held.has(all[j]) ? 8 : 0);
  };
  for (let w = 0; w < W; w++) mark(first[w], first[w + 1]);
  for (let b = 0; b < branches.length; b++) mark(bFirst[b], bFirst[b + 1]);

  const ayahFirstWord = [];
  const ayahOfWord = new Int32Array(quran);
  for (let w = 0; w < quran; w++) {
    if (words[w].word === 1) ayahFirstWord.push(w);
    ayahOfWord[w] = ayahFirstWord.length - 1;
  }
  ayahFirstWord.push(quran);
  return {
    words, quran, tokens, label: all, flags, first,
    exitState: Int32Array.from(exitState), exitWord: Int32Array.from(exitWord),
    bFirst, bWord: Int32Array.from(branches, (b) => b.word), bFrom: Int32Array.from(branches, (b) => b.from), bTo: Int32Array.from(branches, (b) => b.to),
    ayahFirstWord: Int32Array.from(ayahFirstWord), ayahOfWord,
  };
}
