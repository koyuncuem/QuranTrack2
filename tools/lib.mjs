import fs from "node:fs";
import { execFileSync } from "node:child_process";
export const root = new URL("..", import.meta.url).pathname;
export const loadRef = () => JSON.parse(fs.readFileSync(root + "data/ref.json", "utf8"));
/** Any audio file as 16 kHz mono floats. */
export function readAudio(file, extra = []) {
  const b = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "16000", ...extra, "-f", "f32le", "-"], { maxBuffer: 1 << 30 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
export const loadWasm = () => new WebAssembly.Module(fs.readFileSync(root + "engine/tracker.wasm"));
