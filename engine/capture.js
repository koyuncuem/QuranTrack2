// Collects audio from the graph at the context's rate and hands it over in 80 ms pieces.
registerProcessor("capture", class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(Math.round(sampleRate * 0.08)); this.n = 0; }
  process([input]) {
    if (input.length) for (let i = 0; i < input[0].length; i++) {
      let x = 0;
      for (const ch of input) x += ch[i];
      this.buf[this.n++] = x / input.length;
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
});
