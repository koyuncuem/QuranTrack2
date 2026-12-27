// Runs the streaming phoneme model (Tilawa v6 lite, MIT). Every 320 ms of audio yields 8 frames of 45 log-probabilities.
import { Fbank, MELS } from "./fbank.js";

export class Acoustic {
  /** `ort` is onnxruntime-web or onnxruntime-node; `session` a loaded model; `spec` web/data/model.json. */
  constructor(ort, session, spec, { gain = true } = {}) {
    Object.assign(this, { ort, session, spec, useGain: gain });
    this.reset();
  }
  reset() {
    this.fbank = new Fbank();
    this.frames = [];
    this.level = 0;
    this.fresh();
  }
  /** Forget the model's memory of past audio, but not the audio waiting to be processed. */
  fresh() {
    const { Tensor } = this.ort;
    this.states = this.spec.stateShapes.map((dims, i) => {
      const n = dims.reduce((a, b) => a * b, 1);
      return this.spec.stateDtypes[i] === "int64" ? new Tensor("int64", new BigInt64Array(n), dims) : new Tensor("float32", new Float32Array(n), dims);
    });
  }
  /** 16 kHz mono in; an array of { logp, vad } blocks out. */
  async push(samples) {
    this.frames.push(...this.fbank.push(this.useGain ? this.normalize(samples) : samples));
    const { inputWindow10ms: win, stride10ms: step } = this.spec;
    const out = [];
    while (this.frames.length >= win) {
      const data = new Float32Array(win * MELS);
      for (let i = 0; i < win; i++) data.set(this.frames[i], i * MELS);
      this.frames.splice(0, step);
      out.push(await this.run(data));
    }
    return out;
  }
  /** Bring quiet, distant microphones to the level of a close one. Slow, so it does not follow the melody. */
  normalize(x) {
    let e = 0;
    for (let i = 0; i < x.length; i++) e += x[i] * x[i];
    const rms = Math.sqrt(e / Math.max(1, x.length));
    const dt = x.length / 16000;
    if (rms > 1e-5) this.level = this.level ? Math.max(rms, this.level * Math.exp(-dt / 8)) : rms;
    const g = Math.min(60, 0.12 / Math.max(this.level, 1e-5));
    return x.map((v) => Math.max(-1, Math.min(1, v * g)));
  }
  async run(data) {
    const { spec, ort } = this;
    const feeds = { [spec.inputNames[0]]: new ort.Tensor("float32", data, [1, spec.inputWindow10ms, MELS]) };
    this.states.forEach((s, i) => { feeds[spec.inputNames[i + 1]] = s; });
    const r = await this.session.run(feeds);
    this.states = this.states.map((_, i) => r[spec.outputNames[i + 4]]);
    return { logp: r.stream_phonemes.data, vad: r.vad_probs.data };
  }
}
