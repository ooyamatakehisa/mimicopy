// AudioWorklet globals are separate from the DOM's Window.
declare const currentFrame: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void;

class MicrophoneCapture extends AudioWorkletProcessor {
  private block = new Float32Array(1024);
  private used = 0;
  private active = true;
  constructor() {
    super();
    this.port.onmessage = () => { this.active = false; };
  }

  process(inputs: Float32Array[][]) {
    if (!this.active) return false;
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.block[this.used++] = input[i];
      if (this.used === this.block.length) {
        const samples = this.block;
        const frame = currentFrame + i + 1 - samples.length;
        this.block = new Float32Array(samples.length);
        this.port.postMessage({ frame, samples }, [samples.buffer]);
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor("mimicopy-capture", MicrophoneCapture);
