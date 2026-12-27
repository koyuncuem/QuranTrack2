// 80 log-mel energies every 10 ms at 16 kHz, in Kaldi's convention (25 ms Povey window, DC removal, pre-emphasis
// 0.97, 20 to 7600 Hz), which is what the acoustic model was trained on.
const WIN = 400, HOP = 160, NFFT = 512;
export const MELS = 80;
const EPS = 1.1920928955078125e-7;
const mel = (hz) => 1127 * Math.log(1 + hz / 700);

const win = Float64Array.from({ length: WIN }, (_, i) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)), 0.85));
const bank = (() => {
  const lo = mel(20), step = (mel(7600) - lo) / (MELS + 1);
  return Array.from({ length: MELS }, (_, m) => {
    const l = lo + m * step, c = l + step, r = c + step;
    let start = -1;
    const w = [];
    for (let k = 0; k < NFFT / 2; k++) {
      const f = mel((k * 16000) / NFFT);
      const v = Math.min((f - l) / (c - l), (r - f) / (r - c));
      if (v > 0) { if (start < 0) start = k; w.push(v); }
    }
    return { start: Math.max(0, start), w: Float64Array.from(w) };
  });
})();
const cos = Float64Array.from({ length: NFFT / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / NFFT));
const sin = Float64Array.from({ length: NFFT / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / NFFT));
const rev = Uint16Array.from({ length: NFFT }, (_, i) => {
  let r = 0;
  for (let b = 1, x = i; b < NFFT; b <<= 1, x >>= 1) r = (r << 1) | (x & 1);
  return r;
});

function fft(re, im) {
  for (let i = 0; i < NFFT; i++) { const j = rev[i]; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let len = 2; len <= NFFT; len <<= 1) {
    const half = len >> 1, stride = NFFT / len;
    for (let k = 0; k < half; k++) {
      const wr = cos[k * stride], wi = sin[k * stride];
      for (let a = k; a < NFFT; a += len) {
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

export class Fbank {
  constructor() { this.rest = new Float32Array(0); this.re = new Float64Array(NFFT); this.im = new Float64Array(NFFT); }
  push(samples) {
    const buf = new Float32Array(this.rest.length + samples.length);
    buf.set(this.rest); buf.set(samples, this.rest.length);
    const { re, im } = this, out = [];
    let off = 0;
    for (; off + WIN <= buf.length; off += HOP) {
      re.fill(0); im.fill(0);
      let mean = 0;
      for (let i = 0; i < WIN; i++) mean += buf[off + i];
      mean /= WIN;
      let prev = buf[off] - mean;
      for (let i = 0; i < WIN; i++) { const x = buf[off + i] - mean; re[i] = (x - 0.97 * prev) * win[i]; prev = x; }
      fft(re, im);
      const f = new Float32Array(MELS);
      for (let m = 0; m < MELS; m++) {
        const { start, w } = bank[m];
        let e = 0;
        for (let k = 0; k < w.length; k++) e += w[k] * (re[start + k] ** 2 + im[start + k] ** 2);
        f[m] = Math.log(Math.max(e, EPS));
      }
      out.push(f);
    }
    this.rest = buf.slice(off);
    return out;
  }
}
