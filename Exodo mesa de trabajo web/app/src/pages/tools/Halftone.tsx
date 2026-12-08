import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

type Shape = 'round' | 'ellipse' | 'line' | 'square' | 'cross' | 'diamond'
type ColorMode = 'mono' | 'color-mask' | 'cmyk-filter'
type BgMode = 'transparent' | 'white' | 'black' | 'custom'

export default function Halftone() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  // Photoshop Bitmap > Halftone Screen style
  const [shape, setShape] = useState<Shape>('ellipse')
  const [frequency, setFrequency] = useState(35) // LPI
  const [angle, setAngle] = useState(22.5)
  const [dpi, setDpi] = useState(300)
  // Tone controls (like Levels before Bitmap)
  const [blackPoint, setBlackPoint] = useState(10)
  const [whitePoint, setWhitePoint] = useState(245)
  const [gamma, setGamma] = useState(1.0)
  // Output
  const [colorMode, setColorMode] = useState<ColorMode>('mono')
  const [ink, setInk] = useState('#111111')
  const [bgMode, setBgMode] = useState<BgMode>('transparent')
  const [bgColor, setBgColor] = useState('#ffffff')
  const [invert, setInvert] = useState(false)
  const [out, setOut] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
  }
  useEffect(() => { if (img) render() }, [img, shape, frequency, angle, dpi, blackPoint, whitePoint, gamma, colorMode, ink, bgMode, bgColor, invert]) // eslint-disable-line

  function lum(r: number, g: number, b: number) { return 0.2126 * r + 0.7152 * g + 0.0722 * b }

  function applyLevels(v: number) {
    const bp = Math.min(blackPoint, whitePoint - 1)
    const wp = Math.max(whitePoint, bp + 1)
    let x = (v - bp) / (wp - bp)
    x = Math.max(0, Math.min(1, x))
    const g = Math.max(0.1, Math.min(5, gamma))
    x = Math.pow(x, 1 / g)
    return x // 0 black .. 1 white
  }

  function sampleArea(d: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, radius: number) {
    const r = Math.max(1, Math.floor(radius))
    let rs = 0, gs = 0, bs = 0, as = 0, n = 0
    for (let yy = -r; yy <= r; yy += Math.max(1, Math.floor(r / 2))) {
      for (let xx = -r; xx <= r; xx += Math.max(1, Math.floor(r / 2))) {
        const x = Math.min(w - 1, Math.max(0, Math.round(cx + xx)))
        const y = Math.min(h - 1, Math.max(0, Math.round(cy + yy)))
        const i = (y * w + x) * 4
        rs += d[i]; gs += d[i + 1]; bs += d[i + 2]; as += d[i + 3]; n++
      }
    }
    return [rs / n, gs / n, bs / n, as / n] as const
  }

  function render() {
    if (!img || !canvasRef.current) return
    const src = document.createElement('canvas')
    const w = img.naturalWidth, h = img.naturalHeight
    src.width = w; src.height = h
    const sctx = src.getContext('2d', { willReadFrequently: true })!
    sctx.drawImage(img, 0, 0)
    const sData = sctx.getImageData(0, 0, w, h).data

    const outC = canvasRef.current
    outC.width = w; outC.height = h
    const ctx = outC.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    if (bgMode === 'white') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h) }
    else if (bgMode === 'black') { ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, w, h) }
    else if (bgMode === 'custom') { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, w, h) }

    // Photoshop-style: cell spacing from DPI / LPI
    const safeDpi = Math.max(72, Math.min(1200, dpi))
    const safeLpi = Math.max(1, Math.min(300, frequency))
    const step = Math.max(3, safeDpi / safeLpi) // cell size in pixels
    const half = step / 2
    const maxR = shape === 'line' ? half : half * 0.95

    const rad = (angle * Math.PI) / 180
    const cos = Math.cos(rad), sin = Math.sin(rad)
    const diag = Math.sqrt(w * w + h * h)

    const drawShape = (cx: number, cy: number, radius: number, fill: string, alpha = 1) => {
      if (radius <= 0.15 || alpha <= 0.01) return
      ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = fill
      if (shape === 'round') {
        ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill()
      } else if (shape === 'ellipse') {
        ctx.beginPath(); ctx.ellipse(cx, cy, radius, Math.max(0.2, radius * 0.7), rad, 0, Math.PI * 2); ctx.fill()
      } else if (shape === 'line') {
        ctx.translate(cx, cy); ctx.rotate(rad)
        const thickness = Math.max(0.4, radius * 1.8)
        ctx.fillRect(-half - 0.6, -thickness / 2, step + 1.2, thickness)
      } else if (shape === 'square') {
        ctx.translate(cx, cy); ctx.rotate(rad)
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2)
      } else if (shape === 'diamond') {
        ctx.translate(cx, cy); ctx.rotate(rad + Math.PI / 4)
        ctx.fillRect(-radius * 0.82, -radius * 0.82, radius * 1.64, radius * 1.64)
      } else if (shape === 'cross') {
        ctx.translate(cx, cy); ctx.rotate(rad)
        const t = Math.max(0.5, radius * 0.75)
        ctx.fillRect(-radius, -t, radius * 2, t * 2)
        ctx.fillRect(-t, -radius, t * 2, radius * 2)
      }
      ctx.restore()
    }

    if (colorMode === 'cmyk-filter') {
      // Photoshop Color Halftone filter style (CMYK channels)
      const channels = [
        { color: 'rgba(0,255,255,1)', ang: 15, key: 'c' },
        { color: 'rgba(255,0,255,1)', ang: 75, key: 'm' },
        { color: 'rgba(255,255,0,1)', ang: 0, key: 'y' },
        { color: 'rgba(0,0,0,1)', ang: 45, key: 'k' },
      ] as const
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h
      const t = tmp.getContext('2d')!
      t.fillStyle = '#ffffff'; t.fillRect(0, 0, w, h)
      t.globalCompositeOperation = 'multiply'
      for (const ch of channels) {
        const aRad = ((ch.ang) * Math.PI) / 180
        const ca = Math.cos(aRad), sa = Math.sin(aRad)
        for (let gy = -diag / 2; gy < diag / 2; gy += step) {
          for (let gx = -diag / 2; gx < diag / 2; gx += step) {
            const px = w / 2 + gx * ca - gy * sa
            const py = h / 2 + gx * sa + gy * ca
            if (px < -step || py < -step || px > w + step || py > h + step) continue
            const [r, g, b, a] = sampleArea(sData, w, h, px, py, half)
            if (a < 10) continue
            const R = r / 255, G = g / 255, B = b / 255
            const K = 1 - Math.max(R, G, B)
            let Cv = 0, Mv = 0, Yv = 0
            if (K < 1) { Cv = (1 - R - K) / (1 - K); Mv = (1 - G - K) / (1 - K); Yv = (1 - B - K) / (1 - K) }
            let val = ch.key === 'c' ? Cv : ch.key === 'm' ? Mv : ch.key === 'y' ? Yv : K
            if (invert) val = 1 - val
            const radius = maxR * Math.sqrt(Math.max(0, val))
            if (radius <= 0.2) continue
            t.save(); t.fillStyle = ch.color; t.globalAlpha = 0.95
            t.translate(px, py); t.rotate(aRad)
            if (shape === 'round' || shape === 'ellipse') { t.beginPath(); t.arc(0, 0, radius, 0, Math.PI * 2); t.fill() }
            else if (shape === 'square') { t.fillRect(-radius, -radius, radius * 2, radius * 2) }
            else if (shape === 'diamond') { t.rotate(Math.PI / 4); t.fillRect(-radius * 0.82, -radius * 0.82, radius * 1.64, radius * 1.64) }
            else if (shape === 'cross') { const tt = Math.max(0.5, radius * 0.75); t.fillRect(-radius, -tt, radius * 2, tt * 2); t.fillRect(-tt, -radius, tt * 2, radius * 2) }
            else { const thickness = Math.max(0.5, radius * 1.8); t.fillRect(-half - 0.6, -thickness / 2, step + 1.2, thickness) }
            t.restore()
          }
        }
      }
      if (bgMode === 'transparent') {
        const td = t.getImageData(0, 0, w, h); const dd = td.data
        for (let i = 0; i < dd.length; i += 4) {
          const a = sData[i + 3]
          if (a < 10) { dd[i + 3] = 0; continue }
          const brightness = (dd[i] + dd[i + 1] + dd[i + 2]) / 3
          dd[i + 3] = Math.max(dd[i + 3], Math.round(255 - brightness))
          if (brightness > 252) dd[i + 3] = 0
        }
        ctx.putImageData(td, 0, 0)
      } else {
        ctx.drawImage(tmp, 0, 0)
      }
      setOut(outC.toDataURL('image/png'))
      return
    }

    // Main Photoshop Bitmap > Halftone Screen style
    for (let gy = -diag / 2; gy < diag / 2; gy += step) {
      for (let gx = -diag / 2; gx < diag / 2; gx += step) {
        const px = w / 2 + gx * cos - gy * sin
        const py = h / 2 + gx * sin + gy * cos
        if (px < -step || py < -step || px > w + step || py > h + step) continue
        const [r, g, b, a] = sampleArea(sData, w, h, px, py, half)
        if (a < 10) continue

        const l = lum(r, g, b)
        let tone = applyLevels(l) // 0=black 1=white
        let darkness = 1 - tone
        if (invert) darkness = 1 - darkness
        darkness = Math.max(0, Math.min(1, darkness))

        const radius = maxR * Math.sqrt(darkness)
        if (radius <= 0.15) continue

        if (colorMode === 'color-mask') {
          drawShape(px, py, radius, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`, a / 255)
        } else {
          drawShape(px, py, radius, ink, Math.max(0.15, a / 255))
        }
      }
    }

    setOut(outC.toDataURL('image/png'))
  }

  function save() {
    if (!out || !img) return
    addDesign({ name: `${name}-semitono`, dataUrl: out, width: img.naturalWidth, height: img.naturalHeight, dpi })
    alert('Guardado en Mis diseños (local).')
  }
  function presetDTF() { setShape('ellipse'); setFrequency(35); setAngle(22.5); setDpi(300); setBlackPoint(10); setWhitePoint(245); setGamma(1.0); setColorMode('mono'); setBgMode('transparent'); setInvert(false) }
  function presetDTFFine() { setShape('ellipse'); setFrequency(45); setAngle(22.5); setDpi(300); setBlackPoint(10); setWhitePoint(245); setGamma(1.0); setColorMode('mono'); setBgMode('transparent'); setInvert(false) }
  function presetPhoto() { setShape('round'); setFrequency(25); setAngle(45); setDpi(300); setBlackPoint(0); setWhitePoint(255); setGamma(1.1); setColorMode('mono'); setBgMode('transparent'); setInvert(false) }

  return (
    <ToolShell
      eyebrow="HERRAMIENTA · DTF"
      title="Semitono DTF (estilo Photoshop)"
      description="Semitono tipo Photoshop (Bitmap > Halftone Screen): controlá frecuencia (LPI), ángulo, forma y niveles. Exporta PNG con o sin fondo."
      badges={['Estilo Photoshop', 'PNG transparente']}
    >
      <div className="notice" style={{ marginBottom: 16 }}>
        {img ? `Imagen: ${img.naturalWidth}×${img.naturalHeight}px · Celda: ${Math.max(3, (Math.max(72, Math.min(1200, dpi)) / Math.max(1, Math.min(300, frequency)))).toFixed(1)} px · ${bgMode === 'transparent' ? 'PNG transparente' : 'Con fondo'}` : 'Subí una imagen para empezar. Recomendado: PNG recortada (sin fondo).'}
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Imagen</h3>
          <div className="field">
            <label>Subir imagen</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="hint">Funciona mejor con imágenes en alta resolución (300 DPI al tamaño final).</div>
          </div>
          <div className="row" style={{ marginBottom: 8 }}>
            <button className="btn ghost" onClick={presetDTF}>Preset DTF 35 LPI</button>
            <button className="btn ghost" onClick={presetDTFFine}>Preset DTF 45 LPI</button>
            <button className="btn ghost" onClick={presetPhoto}>Preset Foto</button>
          </div>

          <div className="divider" />
          <h3>2. Pantalla de semitono (como Photoshop)</h3>
          <div className="field">
            <label>Forma (Shape)</label>
            <select value={shape} onChange={(e) => setShape(e.target.value as Shape)}>
              <option value="round">Round (Redondo)</option>
              <option value="ellipse">Ellipse (Elipse)</option>
              <option value="line">Line (Línea)</option>
              <option value="square">Square (Cuadrado)</option>
              <option value="cross">Cross (Cruz)</option>
              <option value="diamond">Diamond (Diamante)</option>
            </select>
          </div>
          <div className="field">
            <label>Frecuencia (LPI / líneas por pulgada): {frequency}</label>
            <input type="range" min={8} max={90} value={frequency} onChange={e => setFrequency(+e.target.value)} />
            <div className="hint">Photoshop usa Frequency. Para DTF común: 25–45 LPI. Menos = puntos más grandes.</div>
          </div>
          <div className="field">
            <label>Ángulo (Angle): {angle}°</label>
            <input type="range" min={0} max={180} step={0.5} value={angle} onChange={e => setAngle(+e.target.value)} />
            <div className="hint">Común: 22.5° o 45°.</div>
          </div>
          <div className="field">
            <label>Resolución de salida (DPI): {dpi}</label>
            <input type="range" min={72} max={600} step={1} value={dpi} onChange={e => setDpi(+e.target.value)} />
            <div className="hint">Para DTF usa 300 DPI (igual que en Photoshop). La celda = DPI / LPI.</div>
          </div>

          <div className="divider" />
          <h3>3. Tonos (como Levels antes de Bitmap)</h3>
          <div className="field">
            <label>Punto negro (sombras): {blackPoint}</label>
            <input type="range" min={0} max={254} value={blackPoint} onChange={e => setBlackPoint(+e.target.value)} />
          </div>
          <div className="field">
            <label>Gamma / medios tonos: {gamma.toFixed(2)}</label>
            <input type="range" min={0.2} max={3} step={0.05} value={gamma} onChange={e => setGamma(+e.target.value)} />
            <div className="hint">Sube gamma para recuperar medios tonos (más puntos en grises).</div>
          </div>
          <div className="field">
            <label>Punto blanco (luces): {whitePoint}</label>
            <input type="range" min={1} max={255} value={whitePoint} onChange={e => setWhitePoint(+e.target.value)} />
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
              Invertir
            </label>
          </div>

          <div className="divider" />
          <h3>4. Salida</h3>
          <div className="field">
            <label>Modo</label>
            <select value={colorMode} onChange={(e) => setColorMode(e.target.value as ColorMode)}>
              <option value="mono">Una tinta (monocromo) - recomendado DTF</option>
              <option value="color-mask">Color original con trama (halftone mask)</option>
              <option value="cmyk-filter">Color Halftone CMYK (filtro Photoshop)</option>
            </select>
          </div>
          {colorMode === 'mono' && (
            <div className="field">
              <label>Color de tinta</label>
              <div className="row">
                <input type="color" value={ink} onChange={(e) => setInk(e.target.value)} style={{ width: 52, height: 42, padding: 4 }} />
                <input value={ink} onChange={(e) => setInk(e.target.value)} />
              </div>
            </div>
          )}
          <div className="field">
            <label>Fondo de exportación</label>
            <select value={bgMode} onChange={(e) => setBgMode(e.target.value as BgMode)}>
              <option value="transparent">Transparente (PNG sin fondo)</option>
              <option value="white">Blanco</option>
              <option value="black">Negro</option>
              <option value="custom">Color personalizado</option>
            </select>
          </div>
          {bgMode === 'custom' && (
            <div className="field">
              <label>Color de fondo</label>
              <div className="row">
                <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} style={{ width: 52, height: 42, padding: 4 }} />
                <input value={bgColor} onChange={(e) => setBgColor(e.target.value)} />
              </div>
            </div>
          )}

          <div className="divider" />
          <div className="row">
            <button className="btn" disabled={!out} onClick={() => out && downloadDataUrl(out, `${name}-semitono.png`)}>Descargar PNG</button>
            <button className="btn secondary" disabled={!out} onClick={save}>Guardar</button>
          </div>
          <div className="notice" style={{ marginTop: 14 }}>
            <b>Cómo hacerlo como Photoshop (DTF):</b><br />
            1) Sube la imagen (mejor 300 DPI).<br />
            2) Ajusta <b>Niveles</b> (punto negro/blanco/gamma) para definir qué queda sólido y qué se vuelve puntos.<br />
            3) Usa <b>Frecuencia 35-45 LPI</b>, <b>Ángulo 22.5°</b>, forma <b>Ellipse</b> o <b>Round</b>.<br />
            4) Exporta en <b>PNG transparente</b>.
          </div>
        </div>

        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">▦</div>Subí una imagen para generar el semitono.<div className="small muted" style={{ marginTop: 8 }}>Vista previa en tiempo real</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
    </ToolShell>
  )
}
