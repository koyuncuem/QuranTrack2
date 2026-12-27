// Streaming windowed-sinc resampler to 16 kHz.
const TAPS = 32;
export class Resampler {
  constructor(from, to = 16000) {
    this.step = from / to;
    this.cut = Math.min(1, to / from) * 0.94;
    this.half = Math.ceil(TAPS / 2 / this.cut);
    this.buf = new Float32Array(this.half);
    this.pos = this.half;
    this.same = from === to;
  }
  push(x) {
    if (this.same) return x;
    const b = new Float32Array(this.buf.length + x.length);
    b.set(this.buf); b.set(x, this.buf.length);
    const { half, cut, step } = this, out = [];
    let p = this.pos;
    for (; p + half < b.length; p += step) {
      const c = Math.floor(p);
      let s = 0;
      for (let i = c - half + 1; i <= c + half; i++) {
        const t = p - i, u = Math.PI * t * cut;
        const w = 0.5 + 0.5 * Math.cos((Math.PI * t) / (half + 1));
        s += b[i] * w * cut * (Math.abs(u) < 1e-8 ? 1 : Math.sin(u) / u);
      }
      out.push(s);
    }
    const keep = Math.max(0, Math.floor(p) - half);
    this.buf = b.slice(keep);
    this.pos = p - keep;
    return Float32Array.from(out);
  }
}
