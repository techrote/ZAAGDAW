import { LiveEngine } from './liveEngine.ts'

declare const sampleRate: number
declare const currentFrame: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void

class PerformanceProcessor extends AudioWorkletProcessor {
  engine = new LiveEngine(sampleRate)
  peak = 0
  next = 0
  constructor() {
    super()
    this.port.onmessage = (e) => this.engine.message(e.data)
  }
  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const x = outputs[0][0]
    this.engine.render(x, currentFrame)
    for (let j = 0; j < x.length; j++) this.peak = Math.max(this.peak, Math.abs(x[j]))
    if (currentFrame >= this.next) {
      if (this.peak > 0 || this.engine.keys.active)
        this.port.postMessage({ peak: this.peak, notes: this.engine.keys.active })
      this.next = currentFrame + sampleRate / 25
      this.peak = 0
    }
    return true
  }
}
registerProcessor('zaagdaw-live', PerformanceProcessor)
