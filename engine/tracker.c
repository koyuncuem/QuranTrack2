// Forward filter over every sound of the Qur'an (see tracker.js for what it computes and why).
// Built by tools/build-wasm.sh into engine/tracker.wasm.
#include <wasm_simd128.h>

typedef unsigned char u8;
#define EXPORT(name) __attribute__((export_name(#name)))
extern u8 __heap_base;
static u8 *heap = &__heap_base;

EXPORT(alloc) void *alloc(int bytes) {
  heap = (u8 *)(((unsigned long)heap + 15) & ~15ul);
  void *p = heap;
  heap += bytes;
  unsigned long have = __builtin_wasm_memory_size(0) * 65536ul;
  if ((unsigned long)heap > have) __builtin_wasm_memory_grow(0, ((unsigned long)heap - have + 65535) / 65536);
  return p;
}

typedef struct {
  // Sounds: words' main chains, then branches. L: inside the sound, B: after it. Both start 4 entries into their buffer.
  int sounds; u8 *label; u8 *flags; float *L, *B;
  // Words: 0..quran-1 are the Qur'an, quran..words-1 the phrases around it.
  int words, quran; int *first; float *out, *into, *mass, *aside;
  int exits; int *exitState, *exitWord;
  int branches; int *bFirst, *bWord, *bFrom, *bTo; float *bIn;
  int ayahs; int *ayahWord;
  float G, scale, paused;
} T;
// flags
enum { INNER = 1, DIFFERENT = 2, INNER2 = 4, HELD = 8 };

EXPORT(make) T *make(int sounds, int words, int quran, int exits, int branches, int ayahs) {
  T *t = alloc(sizeof(T));
  t->sounds = sounds; t->words = words; t->quran = quran; t->exits = exits; t->branches = branches; t->ayahs = ayahs;
  t->label = alloc(sounds + 16); t->flags = alloc(sounds + 16);
  t->L = (float *)alloc(4 * sounds + 64) + 4; t->B = (float *)alloc(4 * sounds + 64) + 4;
  t->first = alloc(4 * words + 4);
  t->out = alloc(4 * words); t->into = alloc(4 * words); t->mass = alloc(4 * words); t->aside = alloc(4 * words);
  t->exitState = alloc(4 * exits); t->exitWord = alloc(4 * exits);
  t->bFirst = alloc(4 * branches + 4); t->bWord = alloc(4 * branches); t->bFrom = alloc(4 * branches); t->bTo = alloc(4 * branches); t->bIn = alloc(4 * branches);
  t->ayahWord = alloc(4 * ayahs + 4);
  return t;
}
EXPORT(field) void *field(T *t, int i) {
  void *f[] = { t->label, t->flags, t->L, t->B, t->first, t->out, t->into, t->mass, t->exitState, t->exitWord, t->bFirst, t->bWord, t->bFrom, t->bTo, t->ayahWord };
  return f[i];
}
EXPORT(clear) void clear(T *t, float G) {
  for (int i = -4; i < t->sounds + 8; i++) t->L[i] = t->B[i] = 0;
  for (int w = 0; w < t->words; w++) t->aside[w] = 0;
  t->G = G; t->scale = 1; t->paused = 0;
}
EXPORT(none) float none(T *t) { return t->G * t->scale; }
EXPORT(paused) float paused(T *t) { return t->paused * t->scale; }
EXPORT(scaleOf) float scaleOf(T *t) { return t->scale; }

#define AT(j) (L[j] + B[j])

/**
 * Probability of having just finished each word. Returns the Qur'an's total. A reciter interrupted after word w (the
 * congregation answers, someone coughs) waits in aside[w] and comes back at rate `resume`.
 */
EXPORT(finish) float finish(T *t, float resume) {
  float *L = t->L, *B = t->B, *out = t->out;
  for (int w = 0; w < t->words; w++) out[w] = AT(t->first[w + 1] - 1);
  for (int k = 0; k < t->exits; k++) out[t->exitWord[k]] += AT(t->exitState[k]);
  for (int k = 0; k < t->branches; k++) if (t->bTo[k] < 0) out[t->bWord[k]] += AT(t->bFirst[k + 1] - 1);
  for (int w = 0; w < t->quran; w++) { float r = t->aside[w] * resume; out[w] += r; t->aside[w] -= r; }
  float any = 0;
  for (int w = 0; w < t->quran; w++) any += out[w];
  return any;
}
EXPORT(ayahEnds) float ayahEnds(T *t) {
  float s = 0;
  for (int a = 1; a <= t->ayahs; a++) s += t->out[t->ayahWord[a] - 1];
  return s;
}
/** Probability of starting each word of the Qur'an now. The caller adds phrases and surah starts. */
EXPORT(begin) void begin(T *t, float toWord, float toAyah, float skipWord, float repeat, int span) {
  float *out = t->out, *into = t->into;
  int W = t->quran;
  // Summed in blocks from the far end so rounding errors cannot build up over the Qur'an.
  for (int s = 0; s < W; s += span) {
    int e = s + span < W ? s + span : W;
    float tail = 0;
    for (int w = e - 1; w >= s; w--) { tail += out[w]; into[w] = tail; }
  }
  for (int s = 0; s < W; s += span) {
    int e = s + span < W ? s + span : W;
    float head = 0;
    for (int w = s; w < e; w++) {
      float back = into[w] + head;
      if (w + span < W) head += out[w + span];
      into[w] = (w ? out[w - 1] : 0) + (w > 1 ? out[w - 2] * skipWord : 0) + back * repeat + toWord;
    }
  }
  for (int a = 0; a < t->ayahs; a++) into[t->ayahWord[a]] += toAyah;
}

/** Moves every sound one frame on. p: score of each label; pb: score of a gap; bg: of "something else". */
EXPORT(step) void step(T *t, float *p, float pb, float bg, float bgAside, float toAside, float forget, float toNone, float skipSound, float reopen) {
  float *L = t->L, *B = t->B, *into = t->into;
  const u8 *label = t->label, *flags = t->flags;
  const float k = t->scale;
  for (int b = 0; b < t->branches; b++) {
    int from = t->bFrom[b];
    t->bIn[b] = from < 0 ? into[t->bWord[b]] : AT(from);
    // Joining sound of a restart: read before the sweep changes it, added after.
  }
  static float join[65536];
  for (int b = 0; b < t->branches; b++) join[b] = t->bTo[b] >= 0 ? AT(t->bFirst[b + 1] - 1) : 0;

  const v128_t vk = wasm_f32x4_splat(k), vpb = wasm_f32x4_splat(pb * k), vs = wasm_f32x4_splat(skipSound), vr = wasm_f32x4_splat(reopen);
  const v128_t tiny = wasm_f32x4_splat(1e-24f);
  const v128_t m1 = wasm_i32x4_splat(INNER), m2 = wasm_i32x4_splat(DIFFERENT), m4 = wasm_i32x4_splat(INNER2), m8 = wasm_i32x4_splat(HELD);
  v128_t total = wasm_f32x4_splat(0);
#define ON(m) wasm_i32x4_eq(wasm_v128_and(f, m), m)
  // Last block first: every sound still sees its predecessors' previous values.
  for (int j = (t->sounds + 3) / 4 * 4 - 4; j >= 0; j -= 4) {
    v128_t l = wasm_v128_load(L + j), b = wasm_v128_load(B + j);
    v128_t f = wasm_u32x4_extend_low_u16x8(wasm_u16x8_load8x8(flags + j));
    v128_t l1 = wasm_v128_load(L + j - 1), b1 = wasm_v128_load(B + j - 1);
    v128_t s2 = wasm_f32x4_add(wasm_v128_load(L + j - 2), wasm_v128_load(B + j - 2));
    v128_t x = wasm_f32x4_add(l, wasm_v128_and(b1, ON(m1)));
    x = wasm_f32x4_add(x, wasm_v128_and(l1, ON(m2)));
    x = wasm_f32x4_add(x, wasm_v128_and(wasm_f32x4_mul(s2, vs), ON(m4)));
    x = wasm_f32x4_add(x, wasm_v128_and(wasm_f32x4_mul(b, vr), ON(m8)));
    v128_t q = wasm_f32x4_make(p[label[j]], p[label[j + 1]], p[label[j + 2]], p[label[j + 3]]);
    v128_t nl = wasm_f32x4_mul(wasm_f32x4_mul(x, q), vk);
    v128_t nb = wasm_f32x4_mul(wasm_f32x4_add(l, b), vpb);
    // Values this small carry no information, and denormal arithmetic is slow.
    nl = wasm_v128_and(nl, wasm_f32x4_gt(nl, tiny));
    nb = wasm_v128_and(nb, wasm_f32x4_gt(nb, tiny));
    wasm_v128_store(L + j, nl);
    wasm_v128_store(B + j, nb);
    total = wasm_f32x4_add(total, wasm_f32x4_add(nl, nb));
  }
  float sum = wasm_f32x4_extract_lane(total, 0) + wasm_f32x4_extract_lane(total, 1) + wasm_f32x4_extract_lane(total, 2) + wasm_f32x4_extract_lane(total, 3);
#define ADD(j, x) do { float a_ = (x) * p[label[j]] * k; L[j] += a_; sum += a_; } while (0)
  for (int w = 0; w < t->words; w++) {
    int s = t->first[w];
    ADD(s, into[w]);
    if (t->first[w + 1] - s > 1) ADD(s + 1, into[w] * skipSound);
  }
  for (int b = 0; b < t->branches; b++) {
    ADD(t->bFirst[b], t->bIn[b]);
    if (t->bTo[b] >= 0) ADD(t->bTo[b], join[b]);
  }
  float paused = 0, kept = (1 - forget) * bgAside * k, in = toAside * bgAside * k;
  for (int w = 0; w < t->quran; w++) {
    float a = t->aside[w] * kept + t->out[w] * in;
    paused += t->aside[w] = a > 1e-24f ? a : 0;
  }
  sum += paused;
  toNone += t->paused * forget;
  t->paused = paused;
  t->G = (t->G + toNone) * bg * k;
  sum += t->G;
  t->scale = 1 / sum;
}

/** Fills mass: how likely each word is the one being recited. */
EXPORT(masses) void masses(T *t) {
  float *L = t->L, *B = t->B, *mass = t->mass, k = t->scale;
  for (int w = 0; w < t->words; w++) {
    float s = 0;
    for (int j = t->first[w]; j < t->first[w + 1]; j++) s += AT(j);
    mass[w] = (s + t->aside[w]) * k;
  }
  for (int b = 0; b < t->branches; b++) {
    float s = 0;
    for (int j = t->bFirst[b]; j < t->bFirst[b + 1]; j++) s += AT(j);
    mass[t->bWord[b]] += s * k;
  }
}
