import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

type Shape = 'circle' | 'ellipse' | 'square' | 'diamond' | 'line'
type ColorMode = 'mono' | 'color' | 'cmyk'
type BgMode = 'transparent' | 'white' | 'black' | 'custom'

export default function Halftone() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [dotSize, setDotSize] = useState(8)
  const [angle, setAngle] = useState(45)
  const [contrast, setContrast] = useState(15)
  const [gain, setGain] = useState(100)
  const [gamma, setGamma] = useState(100)
  const [shape, setShape] = useState<Shape>('circle')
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
  useEffect(() => { if (img) render() }, [img, dotSize, angle, contrast, gain, gamma, shape, colorMode, ink, bgMode, bgColor, invert]) // eslint-disable-line

  function lum(r: number, g: number, b: number) { return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  function applyCurve(v: number) {
    let x = v
    const g = Math.max(0.2, gamma / 100)
    x = Math.pow(x, 1 / g)
    const c = 1 + contrast / 50
    x = (x - 0.5) * c + 0.5
    x = x * (gain / 100)
    return Math.max(0, Math.min(1, x))
  }
  function samplePixel(d: Uint8ClampedArray, w: number, h: number, x: number, y: number) {
    const ix = Math.min(w - 1, Math.max(0, Math.round(x)))
    const iy = Math.min(h - 1, Math.max(0, Math.round(y)))
    const i = (iy * w + ix) * 4
    return [d[i], d[i + 1], d[i + 2], d[i + 3]] as const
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

    const rad = (angle * Math.PI) / 180
    const cos = Math.cos(rad), sin = Math.sin(rad)
    const diag = Math.sqrt(w * w + h * h)
    const step = Math.max(3, dotSize)
    const half = step / 2
    const maxR = shape === 'line' ? half : (shape === 'square' || shape === 'diamond') ? half * 0.95 : half * 0.9

    const drawDot = (cx: number, cy: number, radius: number, fill: string, alpha = 1) => {
      if (radius <= 0.2 || alpha <= 0.01) return
      ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = fill
      if (shape === 'circle') { ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill() }
      else if (shape === 'ellipse') { ctx.beginPath(); ctx.ellipse(cx, cy, radius, radius * 0.72, rad, 0, Math.PI * 2); ctx.fill() }
      else if (shape === 'square') { ctx.translate(cx, cy); ctx.rotate(rad); ctx.fillRect(-radius, -radius, radius * 2, radius * 2) }
      else if (shape === 'diamond') { ctx.translate(cx, cy); ctx.rotate(rad + Math.PI / 4); ctx.fillRect(-radius * 0.85, -radius * 0.85, radius * 1.7, radius * 1.7) }
      else { ctx.translate(cx, cy); ctx.rotate(rad); const thickness = Math.max(0.5, radius * 1.6); ctx.fillRect(-half - 0.5, -thickness / 2, step + 1, thickness) }
      ctx.restore()
    }

    if (colorMode === 'cmyk') {
      const channels = [
        { color: 'rgba(0,255,255,1)', a: 15, key: 'c' },
        { color: 'rgba(255,0,255,1)', a: 75, key: 'm' },
        { color: 'rgba(255,255,0,1)', a: 0, key: 'y' },
        { color: 'rgba(0,0,0,1)', a: 45, key: 'k' },
      ] as const
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h
      const t = tmp.getContext('2d')!
      t.fillStyle = '#ffffff'; t.fillRect(0, 0, w, h)
      t.globalCompositeOperation = 'multiply'
      for (const ch of channels) {
        const aRad = ((angle + ch.a) * Math.PI) / 180
        const ca = Math.cos(aRad), sa = Math.sin(aRad)
        for (let gy = -diag / 2; gy < diag / 2; gy += step) {
          for (let gx = -diag / 2; gx < diag / 2; gx += step) {
            const px = w / 2 + gx * ca - gy * sa
            const py = h / 2 + gx * sa + gy * ca
            if (px < -step || py < -step || px > w + step || py > h + step) continue
            const [r, g, b, a] = samplePixel(sData, w, h, px, py)
            if (a < 10) continue
            const R = r / 255, G = g / 255, B = b / 255
            const K = 1 - Math.max(R, G, B)
            let Cv = 0, Mv = 0, Yv = 0
            if (K < 1) { Cv = (1 - R - K) / (1 - K); Mv = (1 - G - K) / (1 - K); Yv = (1 - B - K) / (1 - K) }
            let val = ch.key === 'c' ? Cv : ch.key === 'm' ? Mv : ch.key === 'y' ? Yv : K
            val = applyCurve(val)
            if (invert) val = 1 - val
            const radius = maxR * Math.sqrt(Math.max(0, val))
            if (radius <= 0.2) continue
            t.save(); t.fillStyle = ch.color; t.globalAlpha = 0.95
            t.translate(px, py); t.rotate(aRad)
            if (shape === 'circle' || shape === 'ellipse') { t.beginPath(); t.arc(0, 0, radius, 0, Math.PI * 2); t.fill() }
            else if (shape === 'square') { t.fillRect(-radius, -radius, radius * 2, radius * 2) }
            else if (shape === 'diamond') { t.rotate(Math.PI / 4); t.fillRect(-radius * 0.85, -radius * 0.85, radius * 1.7, radius * 1.7) }
            else { const thickness = Math.max(0.5, radius * 1.6); t.fillRect(-half - 0.5, -thickness / 2, step + 1, thickness) }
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
          if (brightness > 250) dd[i + 3] = 0
        }
        ctx.putImageData(td, 0, 0)
      } else {
        ctx.drawImage(tmp, 0, 0)
      }
      setOut(outC.toDataURL('image/png'))
      return
    }

    for (let gy = -diag / 2; gy < diag / 2; gy += step) {
      for (let gx = -diag / 2; gx < diag / 2; gx += step) {
        const px = w / 2 + gx * cos - gy * sin
        const py = h / 2 + gx * sin + gy * cos
        if (px < -step || py < -step || px > w + step || py > h + step) continue
        const [r, g, b, a] = samplePixel(sData, w, h, px, py)
        if (a < 10) continue
        const l = lum(r, g, b) / 255
        let darkness = 1 - l
        darkness = applyCurve(darkness)
        if (invert) darkness = 1 - darkness
        const radius = maxR * Math.sqrt(Math.max(0, darkness))
        if (radius <= 0.15) continue
        const fill = colorMode === 'color' ? `rgb(${r},${g},${b})` : ink
        const alpha = colorMode === 'color' ? (a / 255) : Math.max(0.15, a / 255)
        drawDot(px, py, radius, fill, alpha)
      }
    }
    setOut(outC.toDataURL('image/png'))
  }

  function save() {
    if (!out || !img) return
    addDesign({ name: `${name}-semitono`, dataUrl: out, width: img.naturalWidth, height: img.naturalHeight, dpi: 300 })
    alert('Guardado en Mis diseños (local).')
  }
  function resetDefaults() {
    setDotSize(8); setAngle(45); setContrast(15); setGain(100); setGamma(100); setShape('circle'); setColorMode('mono'); setInk('#111111'); setBgMode('transparent'); setBgColor('#ffffff'); setInvert(false)
  }

  return (
    <ToolShell
      eyebrow="HERRAMIENTA · DTF"
      title="Semitono DTF"
      description="Convertí tu imagen en tramas de semitono para DTF/serigrafía. Exportá en PNG (con o sin fondo)."
      badges={['DTF', 'PNG transparente']}
    >
      <div className="notice" style={{marginBottom:16}}>
        {img ? `Tamaño: ${img.naturalWidth}×${img.naturalHeight}px · ${bgMode === 'transparent' ? 'Fondo transparente' : 'Con fondo'}` : 'Subí una imagen para empezar'}
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Imagen</h3>
          <div className="field">
            <label>Subir imagen</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="hint">Funciona mejor con imágenes de buena resolución y contraste.</div>
          </div>

          <div className="divider" />
          <h3>2. Trama</h3>
          <div className="field">
            <label>Forma de punto</label>
            <select value={shape} onChange={(e) => setShape(e.target.value as Shape)}>
              <option value="circle">Círculo (clásico)</option>
              <option value="ellipse">Elipse (DTF/serigrafía)</option>
              <option value="diamond">Diamante</option>
              <option value="square">Cuadrado</option>
              <option value="line">Línea</option>
            </select>
          </div>
          <div className="field">
            <label>Tamaño de punto: {dotSize}px</label>
            <input type="range" min={3} max={30} value={dotSize} onChange={e => setDotSize(+e.target.value)} />
            <div className="hint">Más chico = más detalle. Más grande = puntos más visibles.</div>
          </div>
          <div className="field">
            <label>Ángulo: {angle}°</label>
            <input type="range" min={0} max={90} value={angle} onChange={e => setAngle(+e.target.value)} />
            <div className="hint">Comunes: 22.5°, 45°. Para una sola tinta, 45° suele ir bien.</div>
          </div>

          <div className="divider" />
          <h3>3. Tono y color</h3>
          <div className="field">
            <label>Modo</label>
            <select value={colorMode} onChange={(e) => setColorMode(e.target.value as ColorMode)}>
              <option value="mono">Una tinta (monocromo)</option>
              <option value="color">Color original (puntos de color)</option>
              <option value="cmyk">CMYK (simulado)</option>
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
          <div className="field">
            <label>Contraste: {contrast}</label>
            <input type="range" min={-40} max={80} value={contrast} onChange={e => setContrast(+e.target.value)} />
          </div>
          <div className="field">
            <label>Intensidad de puntos: {gain}%</label>
            <input type="range" min={20} max={180} value={gain} onChange={e => setGain(+e.target.value)} />
          </div>
          <div className="field">
            <label>Gamma / medios tonos: {gamma}%</label>
            <input type="range" min={30} max={220} value={gamma} onChange={e => setGamma(+e.target.value)} />
            <div className="hint">Más alto = más puntos en sombras/medios tonos. Más bajo = más limpio.</div>
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
              Invertir
            </label>
          </div>

          <div className="divider" />
          <div className="row">
            <button className="btn" disabled={!out} onClick={() => out && downloadDataUrl(out, `${name}-semitono.png`)}>Descargar PNG</button>
            <button className="btn secondary" disabled={!out} onClick={save}>Guardar</button>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost" onClick={resetDefaults}>Reset</button>
          </div>
          <div className="notice" style={{ marginTop: 14 }}>
            <b>Tip DTF:</b> para una sola tinta usa <b>Elipse</b> o <b>Círculo</b>, ángulo <b>45°</b>, y fondo <b>Transparente</b>. Ajusta “Gamma” si se pierden medios tonos.
          </div>
        </div>

        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">▦</div>Subí una imagen para generar el semitono.<div className="small muted" style={{ marginTop: 8 }}>Se verá aquí la vista previa</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
    </ToolShell>
  )
}
