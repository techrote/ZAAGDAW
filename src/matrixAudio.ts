// WLED AudioReactive default 22.05 kHz / 512-bin bands, evaluated on
// the actual AudioContext's frequency grid. Keep the top two bands damped.
export const bandEdges = [1, 2, 3, 5, 7, 10, 13, 19, 26, 33, 44, 56, 70, 86, 104, 165, 215].map(
  (n) => (n * 22050) / 512,
)
const clampByte = (v: number, cap = 255) => Math.min(cap, Math.max(0, Math.round(v)))
const idle = () => ({ raw: 0, smooth: 0, peak: false, mag: 0, hz: 1, bands: new Uint8Array(16) })

export function readSpectrum(db: Float32Array, step: number, gain: number) {
  const bands = new Uint8Array(16)
  let best = -100,
    hz = 1
  for (let i = 0; i < 16; i++) {
    const start = Math.ceil(bandEdges[i] / step),
      end = Math.min(db.length, Math.ceil(bandEdges[i + 1] / step))
    let power = 0
    for (let j = start; j < end; j++) {
      if (!Number.isFinite(db[j])) continue
      power += 10 ** (db[j] / 10)
      if (db[j] > best) {
        best = db[j]
        hz = Math.round(j * step)
      }
    }
    // Square-root compression after averaging linear bin power. A quiet band
    // decays to true zero instead of leaving a permanent coloured floor.
    const amplitude = Math.sqrt(power / Math.max(end - start, 1)) * gain
    const weight = i === 15 ? 0.7 : i === 14 ? 0.88 : 1
    bands[i] = amplitude < 0.00035 ? 0 : clampByte(488 * Math.sqrt(amplitude) * weight, 254)
  }
  const mag = clampByte(10 ** (best / 20) * gain * 1024, 65535)
  return { bands, hz: mag ? Math.min(11025, hz) : 1, mag }
}

// A tap on the existing master includes the rendered player, live worklet
// and monitor notes. No microphone, second output, or project changes.
export function matrixAudio() {
  let source: AudioNode | undefined,
    analyser: AnalyserNode | undefined,
    envelope = 0,
    previous = 0,
    lastPeak = -500
  const fft = new Float32Array(1024),
    time = new Float32Array(2048)
  function release() {
    if (source && analyser) source.disconnect(analyser)
    source = analyser = undefined
    envelope = previous = 0
  }
  return {
    release,
    read(master: AudioNode | undefined, now: number, gain: number) {
      if (master !== source) {
        release()
        if (master) {
          source = master
          analyser = master.context.createAnalyser()
          analyser.fftSize = 2048
          analyser.smoothingTimeConstant = 0.24
          master.connect(analyser)
        }
      }
      if (!analyser || analyser.context.state !== 'running') return idle()
      analyser.getFloatFrequencyData(fft)
      analyser.getFloatTimeDomainData(time)
      let sum = 0
      for (const v of time) sum += v * v
      const raw = clampByte(510 * gain * Math.sqrt(sum / time.length))
      const peak = raw > Math.max(16, envelope * 1.25, previous + 6) && now - lastPeak > 110
      if (peak) lastPeak = now
      previous = raw
      envelope += (raw - envelope) * (raw > envelope ? 0.58 : 0.24)
      return {
        ...readSpectrum(fft, analyser.context.sampleRate / analyser.fftSize, gain),
        raw,
        smooth: clampByte(envelope),
        peak,
      }
    },
  }
}
