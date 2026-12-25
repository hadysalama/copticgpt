// The output remains silent so microphone sound is never played back.
// Send raw mono PCM to the page in short blocks, independent of browser codecs.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Float32Array(1024)
    this.at = 0
  }
  process(inputs) {
    const samples = inputs[0]?.[0]
    if (samples) {
      for (let i = 0; i < samples.length; i++) {
        this.block[this.at++] = samples[i]
        if (this.at === this.block.length) {
          this.port.postMessage(this.block, [this.block.buffer])
          this.block = new Float32Array(1024)
          this.at = 0
        }
      }
    }
    return true
  }
}
registerProcessor('coptic-capture', VoiceCapture)
