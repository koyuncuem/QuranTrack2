// node tools/decode.mjs <audio> <out.f32> [ffmpeg args]: acoustic log-probabilities of a recording, for repeated evaluation.
import fs from "node:fs";
import ort from "onnxruntime-node";
import { Acoustic } from "../engine/acoustic.js";
import { readAudio, root } from "./lib.mjs";
const [file, out, ...extra] = process.argv.slice(2);
const s = await ort.InferenceSession.create(root + "model/listener.onnx", { intraOpNumThreads: 1 });
const spec = JSON.parse(fs.readFileSync(root + "data/model.json"));
const a = new Acoustic(ort, s, spec);
const x = readAudio(file, extra);
const t0 = Date.now(), parts = [];
for (let i = 0; i < x.length; i += 5120) for (const b of await a.push(x.subarray(i, i + 5120))) parts.push(Float32Array.from(b.logp));
const all = new Float32Array(parts.length * parts[0].length);
parts.forEach((p, i) => all.set(p, i * p.length));
fs.writeFileSync(out, Buffer.from(all.buffer));
console.log(file, (x.length / 16000).toFixed(0) + "s", "decoded", ((x.length / 16) / (Date.now() - t0)).toFixed(1) + "x");
