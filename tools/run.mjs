// node tools/run.mjs <file.f32> [option=value]: what the app would show, as JSON lines [seconds, state, word].
import fs from "node:fs";
import { buildGraph } from "../engine/graph.js";
import { Tracker, DEFAULTS } from "../engine/tracker.js";
import { Follower } from "../engine/follower.js";
import { loadRef, loadWasm } from "./lib.mjs";
export const graph = buildGraph(loadRef());
const wasm = loadWasm();
export function readScores(file) {
  const b = fs.readFileSync(file);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
export function run(lp, options = {}, from = 0, to = Infinity) {
  const own = Object.fromEntries(Object.entries(options).filter(([k]) => k in DEFAULTS));
  const t = new Tracker(graph, wasm, own), f = new Follower(graph, options), out = [];
  const T = Math.min(lp.length / t.V, Math.round(to * 25));
  for (let i = Math.round(from * 25 / 8) * 8; i < T; i++) {
    t.push(lp, i * t.V);
    // The model needs 130 ms of sound beyond a block's last frame.
    if ((i + 1) % 8 === 0) { const time = (i + 1) / 25 + 0.13, s = f.update(t.read(), time); out.push([+time.toFixed(2), s.state, s.word]); }
  }
  return out;
}
if (import.meta.filename === process.argv[1]) {
  const [file, ...kv] = process.argv.slice(2);
  for (const r of run(readScores(file), Object.fromEntries(kv.map((s) => { const [k, v] = s.split("="); return [k, +v]; })))) console.log(JSON.stringify(r));
}
