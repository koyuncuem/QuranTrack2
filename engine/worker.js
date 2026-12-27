// Recognition thread: audio in, position out.
import * as ort from "../vendor/ort.wasm.min.mjs";
import { Acoustic } from "./acoustic.js";
import { buildGraph, PHRASES } from "./graph.js";
import { Tracker } from "./tracker.js";
import { Follower } from "./follower.js";
import { Resampler } from "./resample.js";

let acoustic, tracker, follower, graph;
let resampler;
let time = 0, queue = [], busy = false, epoch = 0;

async function fetchBytes(url, size, onProgress) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const out = new Uint8Array(size);
  let n = 0;
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.set(value, n);
    n += value.length;
    onProgress(n / size);
  }
  return out;
}

async function load() {
  const base = new URL("..", import.meta.url).href;
  ort.env.wasm.wasmPaths = base + "vendor/";
  ort.env.wasm.numThreads = 1;
  const [spec, ref] = await Promise.all(["data/model.json", "data/ref.json"].map((f) => fetch(base + f).then((r) => r.json())));
  graph = buildGraph(ref);
  const bytes = await fetchBytes(base + "model/listener.onnx", spec.bytes, (p) => postMessage({ type: "progress", value: p }));
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  acoustic = new Acoustic(ort, session, spec);
  const wasm = await WebAssembly.compile(await fetch(base + "engine/tracker.wasm").then((r) => r.arrayBuffer()));
  tracker = new Tracker(graph, wasm);
  follower = new Follower(graph);
  postMessage({ type: "ready" });
}

function reset() {
  epoch++;
  queue = [];
  time = 0;
  resampler = undefined;
  acoustic?.reset();
  tracker?.reset();
  follower?.reset();
}

async function drain() {
  if (busy || !acoustic) return;
  busy = true;
  while (queue.length) {
    const mine = epoch, samples = queue.shift();
    const t0 = performance.now();
    const blocks = await acoustic.push(samples);
    if (mine !== epoch) { acoustic.reset(); continue; }
    for (const { logp } of blocks) {
      const V = tracker.V, frames = logp.length / V;
      for (let f = 0; f < frames; f++) tracker.push(logp, f * V);
      time += frames * 0.04;
      const s = follower.update(tracker.read(), time);
      postMessage({ type: "position", ...s, phrase: PHRASES[s.phrase]?.name, time, log: s.moved ? follower.log : undefined, behind: queue.reduce((n, q) => n + q.length, 0) / 16000, ms: performance.now() - t0 });
    }
  }
  busy = false;
}

onmessage = ({ data }) => {
  if (data.type === "load") load().catch((e) => postMessage({ type: "error", message: String(e?.message ?? e) }));
  if (data.type === "audio") {
    resampler ??= new Resampler(data.rate);
    queue.push(resampler.push(data.samples));
    drain();
  }
  if (data.type === "reset") reset();
  if (data.type === "seek" && tracker) { tracker.seek(data.word); follower.word = data.word; follower.state = "following"; }
};
