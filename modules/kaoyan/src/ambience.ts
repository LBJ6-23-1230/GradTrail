// Non-musical, local sound textures. The audio graph only exists after the
// learner explicitly enables it, and contains no microphone or network input.
export type Ambience = 'wind' | 'water' | 'rain' | 'leaves' | 'surf'

export function createAmbience() {
  const ctx = new AudioContext()
  const out = ctx.createGain()
  out.gain.value = 0
  out.connect(ctx.destination)
  const buffer = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  noise.start()
  // Two overlapping bands of wind or water. The low-frequency controls
  // modulate only the amplitudes, never feed the audio output directly.
  const bands = [0, 1].map((i) => {
    const filter = ctx.createBiquadFilter()
    filter.type = i ? 'bandpass' : 'lowpass'
    filter.Q.value = i ? 0.85 : 0.25
    const gain = ctx.createGain()
    gain.gain.value = 0
    noise.connect(filter).connect(gain).connect(out)
    const modulation = ctx.createOscillator(),
      depth = ctx.createGain()
    depth.gain.value = 0
    modulation.connect(depth).connect(gain.gain)
    modulation.start()
    return { filter, gain, modulation, depth }
  })
  // Individual rain impacts on the glass.
  const rain = ctx.createBuffer(2, ctx.sampleRate * 9, ctx.sampleRate)
  for (let i = 0; i < 970; i++) {
    const data = rain.getChannelData(i % 2)
    const start = Math.floor(Math.random() * (data.length - ctx.sampleRate * 0.05))
    const level = 0.04 + Math.random() ** 4 * 0.4
    for (let j = 0; j < ctx.sampleRate * 0.045; j++) {
      data[start + j] += (Math.random() * 2 - 1) * level * Math.exp(-j / (0.005 * ctx.sampleRate))
    }
  }
  const drops = ctx.createBufferSource(),
    drip = ctx.createGain(),
    glass = ctx.createBiquadFilter()
  drops.buffer = rain
  drops.loop = true
  drip.gain.value = 0
  glass.type = 'lowpass'
  glass.frequency.value = 3900
  drops.connect(glass).connect(drip).connect(out)
  drops.start()
  const presets: Record<Ambience, number[][]> = {
    wind: [
      [215, 0.95, 0.061, 0.33],
      [650, 0.09, 0.126, 0.55],
    ],
    water: [
      [380, 0.49, 0.138, 0.53],
      [1800, 0.05, 0.197, 0.54],
    ],
    rain: [
      [740, 0.49, 0.073, 0.09],
      [3200, 0.108, 0.092, 0.18],
    ],
    leaves: [
      [280, 0.68, 0.074, 0.48],
      [2100, 0.092, 0.096, 0.72],
    ],
    surf: [
      [390, 0.64, 0.114, 0.65],
      [1550, 0.13, 0.119, 0.82],
    ],
  }
  return {
    start: () => ctx.resume(),
    set(kind: Ambience, volume: number) {
      const now = ctx.currentTime
      bands.forEach(({ filter, gain, modulation, depth }, i) => {
        const [hz, level, rate, amount] = presets[kind][i]
        filter.frequency.setTargetAtTime(hz, now, 0.32)
        gain.gain.setTargetAtTime(level, now, 0.32)
        depth.gain.setTargetAtTime(level * amount, now, 0.32)
        modulation.frequency.setTargetAtTime(rate, now, 0.32)
      })
      drip.gain.setTargetAtTime(kind === 'rain' ? 1 : 0, now, 0.2)
      out.gain.setTargetAtTime(volume * 0.55, now, 0.06)
    },
    close: () => {
      void ctx.close().catch(() => {})
    },
  }
}
