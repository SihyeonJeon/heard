class PCM extends AudioWorkletProcessor {
  frame = new Int16Array(800);
  n = 0;
  process(inputs) {
    for (const sample of inputs[0][0] ?? []) {
      this.frame[this.n++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32768)));
      if (this.n === 800) {
        this.port.postMessage(this.frame);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm", PCM);
