import test from "node:test";
import assert from "node:assert/strict";
import { buildGraph, readWords, PHRASES } from "../engine/graph.js";
import { Tracker } from "../engine/tracker.js";
import { Follower } from "../engine/follower.js";
import { Resampler } from "../engine/resample.js";
import { loadRef, loadWasm } from "../tools/lib.mjs";

const ref = loadRef(), graph = buildGraph(ref), wasm = loadWasm();
const at = (s, a, w = 1) => graph.words.findIndex((x) => x.surah === s && x.ayah === a && x.word === w);
const name = (w) => `${graph.words[w].surah}:${graph.words[w].ayah}`;
const V = graph.tokens.length + 1;

/** Acoustic scores for a string of sounds: each one heard for a frame with a gap after it. */
function frames(sounds, { sure = 0.9, gap = 2 } = {}) {
  const out = [];
  const frame = (v) => { const f = new Float32Array(V).fill(Math.log((1 - sure) / (V - 1))); f[v] = Math.log(sure); out.push(f); };
  for (const c of sounds) { frame(graph.tokens.indexOf(c) + 1); for (let i = 0; i < gap; i++) frame(0); }
  return out;
}
const recite = (s, a, b = a) => graph.words.slice(at(s, a), graph.words.findLastIndex((w) => w.surah === s && w.ayah === b) + 1).map((w) => w.main).join("");
const silence = (n) => Array.from({ length: n }, () => { const f = new Float32Array(V).fill(-12); f[0] = -0.001; return f; });
const feed = (t, fs) => { for (const f of fs) t.push(f); return t.read(); };

test("the reference covers the whole Qur'an", () => {
  assert.equal(new Set(graph.words.slice(0, graph.quran).map((w) => `${w.surah}:${w.ayah}`)).size, 6236);
  assert.equal(graph.words.length - graph.quran, PHRASES.reduce((n, p) => n + p.sounds.length, 0));
  assert.ok(readWords(ref).every((w) => w.main.length > 0));
  assert.ok(!graph.label.includes(undefined) && graph.label.every((v) => v > 0 && v < V));
});

test("finds places all over the Qur'an from one ayah", () => {
  for (const [s, a] of [[2, 255], [18, 10], [36, 12], [59, 22], [112, 3], [67, 2]]) {
    const r = feed(new Tracker(graph, wasm), frames(recite(s, a)));
    assert.equal(name(r.word), `${s}:${a}`);
    assert.ok(r.p > 0.95, `${s}:${a} ${r.p}`);
  }
});

test("follows on after wrongly heard sounds", () => {
  const sounds = [...recite(59, 22, 23)].map((c, i) => (i % 6 === 3 ? "ز" : c)).join("");
  const r = feed(new Tracker(graph, wasm), frames(sounds));
  assert.equal(name(r.word), "59:23");
  assert.ok(r.p > 0.9);
});

test("goes back with a reciter who repeats, and jumps to another surah", () => {
  const t = new Tracker(graph, wasm);
  assert.equal(name(feed(t, frames(recite(41, 30, 31))).word), "41:31");
  assert.equal(name(feed(t, frames(recite(41, 30))).word), "41:30");
  assert.equal(name(feed(t, frames(recite(87, 1, 3))).word), "87:3");
});

test("tells the repeated refrain apart by what came before it", () => {
  const r = feed(new Tracker(graph, wasm), frames(recite(55, 46, 49)));
  assert.equal(name(r.word), "55:49");
});

test("does not move during a long silence", () => {
  const t = new Tracker(graph, wasm);
  const before = feed(t, frames(recite(3, 190))).word;
  const after = feed(t, silence(25 * 60));
  assert.ok(Math.abs(after.word - before) <= 1);
});

test("recognises phrases that are not at a place in the Qur'an", () => {
  const t = new Tracker(graph, wasm);
  const r = feed(t, frames(PHRASES.find((p) => p.name === "Eûzü").sounds[0]));
  assert.equal(PHRASES[r.phrase].name, "Eûzü");
  assert.ok(r.p < 0.5);
  assert.equal(name(feed(t, frames("بiسمiلāهiʀaحمāنiʀaحīم" + recite(97, 1))).word), "97:1");
});

test("the reader waits for agreement before moving far", () => {
  const f = new Follower(graph), far = at(20, 1), r = { p: 0.99, pOther: 0, other: 0, none: 0, paused: 0, phrase: -1, pPhrase: 0 };
  assert.equal(f.update({ ...r, word: 100 }, 0).word, -1);
  assert.equal(f.update({ ...r, word: 100 }, 0.3).word, 100);
  assert.equal(f.update({ ...r, word: far }, 0.6).word, 100);
  assert.equal(f.update({ ...r, word: far }, 0.9).word, far);
  assert.equal(f.log.length, 2);
});

test("resamples in pieces exactly as in one go", () => {
  const x = Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48000));
  const whole = new Resampler(48000).push(x), r = new Resampler(48000), parts = [];
  for (let i = 0; i < x.length; i += 3840) parts.push(...r.push(x.slice(i, i + 3840)));
  assert.equal(parts.length, whole.length);
  for (let i = 0; i < whole.length; i++) assert.ok(Math.abs(parts[i] - whole[i]) < 1e-6);
  const y = whole.slice(100, 15000), at0 = 100;
  for (let i = 0; i < y.length; i++) assert.ok(Math.abs(y[i] - Math.sin((2 * Math.PI * 440 * (i + at0)) / 16000)) < 0.02);
});
