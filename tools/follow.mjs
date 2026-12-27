// node tools/follow.mjs <file.f32> [every seconds] [option=value]: what the tracker says over time.
import fs from "node:fs";
import { buildGraph, PHRASES } from "../engine/graph.js";
import { Tracker } from "../engine/tracker.js";
import { loadRef, loadWasm } from "./lib.mjs";
const [file, every = 2, ...kv] = process.argv.slice(2);
const g = buildGraph(loadRef());
const t = new Tracker(g, loadWasm(), Object.fromEntries(kv.map((s) => { const [k, v] = s.split("="); return [k, +v]; })));
const b = fs.readFileSync(file);
const lp = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const T = lp.length / 45, n = Math.round(every * 25);
let greedy = "", prev = 0, ms = 0;
for (let f = 0; f < T; f++) {
  const t0 = performance.now(); t.push(lp, f * 45); ms += performance.now() - t0;
  let v = 0; for (let k = 1; k < 45; k++) if (lp[f * 45 + k] > lp[f * 45 + v]) v = k;
  if (v !== prev && v) greedy += g.tokens[v - 1]; prev = v;
  if ((f + 1) % n === 0) {
    const r = t.read(), w = g.words[r.word], o = g.words[r.other];
    console.log(((f + 1) / 25).toFixed(1).padStart(6), `${w.surah}:${w.ayah}:${w.word}`.padEnd(10), r.p.toFixed(3), "none", r.none.toFixed(3), "aside", r.paused.toFixed(2), `| ${o.surah}:${o.ayah}:${o.word}`.padEnd(13), r.pOther.toFixed(3), w.text, r.pPhrase > 0.2 ? `[${PHRASES[r.phrase].name} ${r.pPhrase.toFixed(2)}]` : "", "|", greedy); greedy = "";
  }
}
console.log("words", g.words.length, "states", g.label.length, "ms/frame", (ms / T).toFixed(2));
