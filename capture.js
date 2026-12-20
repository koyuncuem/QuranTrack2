// Batch mono samples on the audio thread. The unconnected output stays silent.
class MonoCapture extends AudioWorkletProcessor {
  buffer=new Float32Array(1600);
  pos=0;
  process(inputs){
    const channel=inputs[0]?.[0];
    if(channel) for(const x of channel){
      this.buffer[this.pos++]=x;
      if(this.pos===this.buffer.length){
        this.port.postMessage(this.buffer,[this.buffer.buffer]);
        this.buffer=new Float32Array(1600);
        this.pos=0;
      }
    }
    return true;
  }
}
registerProcessor('mono-capture',MonoCapture);
