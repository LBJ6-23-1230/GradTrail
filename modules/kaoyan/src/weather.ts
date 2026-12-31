// All positions in this layer are in the photograph's coordinates. Use the
// same cover crop as the underlying image so the rain stays on the glass.
export function renderWeather(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  kind: 'rain' | 'forest',
  anchor: number,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  const width = img.naturalWidth,
    height = img.naturalHeight
  const particles = Array.from({ length: kind === 'forest' ? 124 : 68 }, () => ({
    x: Math.random(),
    y: Math.random(),
    z: Math.random(),
    phase: Math.random() * Math.PI * 2,
  }))
  function rain(c: CanvasRenderingContext2D, t: number) {
    c.save()
    // The desk, books, mug and lamp sit between the window and the viewer.
    c.beginPath()
    c.moveTo(250, 0)
    c.lineTo(1600, 0)
    c.lineTo(1600, 350)
    c.lineTo(1430, 503)
    c.lineTo(1340, 622)
    c.lineTo(1340, 673)
    c.lineTo(452, 673)
    c.lineTo(429, 574)
    c.lineTo(250, 574)
    c.lineTo(250, 465)
    c.lineTo(370, 455)
    c.lineTo(370, 355)
    c.lineTo(250, 315)
    c.closePath()
    c.clip()
    for (const p of particles) {
      // Gravity pulls a bead down in short spurts as surface tension releases.
      const k = p.phase + t * (0.42 + p.z * 0.33)
      const y =
        ((p.y * 820 + t * (24 + 55 * p.z) + 13 * Math.sin(k * 2.2) + 6 * Math.sin(k * 4.5)) % 820) - 65
      const x = 238 + p.x * 1320 + 1.8 * Math.sin(y * 0.024 + p.phase)
      const r = 1.2 + p.z * 2.35
      c.globalAlpha = 0.28 + 0.48 * p.z
      const streak = c.createLinearGradient(x, y - 60, x, y)
      streak.addColorStop(0, '#d6eeff00')
      streak.addColorStop(1, '#d6eeff61')
      c.strokeStyle = streak
      c.lineWidth = r * 0.52
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x - 1.4, y - 27, x + 1.8, y - 60)
      c.stroke()
      c.fillStyle = '#0814219f'
      c.beginPath()
      c.ellipse(x, y, r, r * 1.7, 0, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#e2f6fff2'
      c.beginPath()
      c.ellipse(x - 0.22 * r, y + 0.8 * r, 0.64 * r, 0.43 * r, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.restore()
  }
  function forest(c: CanvasRenderingContext2D, t: number) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    // Shafts of light share a source in the upper left canopy.
    for (let i = 0; i < 7; i++) {
      const x = 190 + i * 99 + 30 * Math.sin(0.15 * t + i)
      const beam = c.createLinearGradient(0, 0, 0, 815)
      beam.addColorStop(0, '#ffda83')
      beam.addColorStop(1, '#ffd98200')
      c.globalAlpha = 0.027 + 0.018 * Math.sin(0.4 * t + i * 2)
      c.fillStyle = beam
      c.beginPath()
      c.moveTo(12 + i * 20, 0)
      c.lineTo(x, 815)
      c.lineTo(x + 150, 815)
      c.closePath()
      c.fill()
    }
    for (const p of particles) {
      const z = 0.4 + 2.6 * p.z
      const x =
        (((p.x * 1.2 + (0.003 * t) / z) % 1.2) - 0.1) * width + (Math.sin(t * 0.35 + p.phase) * 22) / z
      const y = p.y * height + (Math.sin(t * 0.54 + p.phase) * 13) / z + Math.cos(t * 0.23 + p.y * 14) * 25
      const glow = 1 / (1 + Math.pow((x - 0.6 * y - 150) / 370, 2))
      const r = (2.2 + 0.55 * Math.sin(p.phase)) / z
      c.globalAlpha = (0.19 + glow * 0.63) * (0.62 + 0.38 * Math.sin(t * 0.64 + p.phase))
      c.fillStyle = '#ffe69f'
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
      c.globalAlpha *= 0.14
      c.beginPath()
      c.arc(x, y, r * 2.6, 0, Math.PI * 2)
      c.fill()
    }
    c.restore()
  }
  const drawLayer = kind === 'rain' ? rain : forest
  let frame = 0,
    last = 0,
    time = 0
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw)
    if (last && now - last < 40) return
    if (last) time += Math.min(0.1, (now - last) / 1000)
    last = now
    const scale = Math.min(devicePixelRatio, 1.5, 1800 / canvas.clientWidth, 1200 / canvas.clientHeight)
    const w = Math.round(canvas.clientWidth * scale),
      h = Math.round(canvas.clientHeight * scale)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.resetTransform()
    ctx.clearRect(0, 0, w, h)
    const zoom = Math.max(w / width, h / height)
    ctx.setTransform(zoom, 0, 0, zoom, (w - width * zoom) * anchor, (h - height * zoom) * 0.5)
    drawLayer(ctx, time)
  }
  const sync = () => {
    cancelAnimationFrame(frame)
    last = 0
    if (!document.hidden) frame = requestAnimationFrame(draw)
  }
  document.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', sync)
  }
}
