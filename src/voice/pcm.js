class PCM extends AudioWorkletProcessor {
  frame = new Int16Array(800);
  sampleIndex = 0;
  process(inputs) {
    for (const sample of inputs[0][0] ?? []) {
      this.frame[this.sampleIndex++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32768)));
      if (this.sampleIndex === 800) {
        this.port.postMessage(this.frame);
        this.sampleIndex = 0;
      }
    }
    return true;
  }
}
registerProcessor("pcm", PCM);
