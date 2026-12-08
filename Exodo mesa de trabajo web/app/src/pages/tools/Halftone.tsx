import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

type Shape = 'round' | 'ellipse' | 'line' | 'square' | 'cross' | 'diamond'
type ColorMode = 'color-mask' | 'mono'

export default function Halftone() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')

  // Tamaño / resolución
  const [dpi, setDpi] = useState(300)
  const [widthCm, setWidthCm] = useState(0)
  const [heightCm, setHeightCm] = useState(0)
  const [widthPx, setWidthPx] = useState(0)
  const [heightPx, setHeightPx] = useState(0)
  const [lockAspect, setLockAspect] = useState(true)

  // Photoshop Bitmap > Halftone Screen
  const [shape, setShape] = useState<Shape>('ellipse')
  const [frequency, setFrequency] = useState(35) // LPI
  const [angle, setAngle] = useState(22.5)

  // Niveles (como Photoshop Levels)
  const [blackPoint, setBlackPoint] = useState(10)
  const [whitePoint, setWhitePoint] = useState(245)
  const [gamma, setGamma] = useState(1.0)
  const [invert, setInvert] = useState(false)

  // Salida
  const [colorMode, setColorMode] = useState<ColorMode>('color-mask')
  const [ink, setInk] = useState('#111111')
  const [transparentBg, setTransparentBg] = useState(true)
  const [bgColor, setBgColor] = useState('#ffffff')
  const [hardEdges, setHardEdges] = useState(true)
  const [alphaThreshold, setAlphaThreshold] = useState(128)
  const [out, setOut] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  function pxToCm(px: number, d: number) { return (px / d) * 2.54 }
  function cmToPx(cm: number, d: number) { return Math.round((cm / 2.54) * d) }

  async function onFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setImg(r.img)
    setName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
    const w = r.img.naturalWidth
    const h = r.img.naturalHeight
    setWidthPx(w); setHeightPx(h)
    setWidthCm(+pxToCm(w, dpi).toFixed(2))
    setHeightCm(+pxToCm(h, dpi).toFixed(2))
  }

  function syncFromPx(w: number, h: number, d = dpi) {
    setWidthPx(w); setHeightPx(h)
    setWidthCm(+pxToCm(w, d).toFixed(2))
    setHeightCm(+pxToCm(h, d).toFixed(2))
  }

  function onWidthCmChange(v: number) {
    setWidthCm(v)
    const w = cmToPx(v, dpi)
    const h = lockAspect && img ? Math.round(w * (img.naturalHeight / img.naturalWidth)) : heightPx
    setWidthPx(w); setHeightPx(h); setHeightCm(+pxToCm(h, dpi).toFixed(2))
  }
  function onHeightCmChange(v: number) {
    setHeightCm(v)
    const h = cmToPx(v, dpi)
    const w = lockAspect && img ? Math.round(h * (img.naturalWidth / img.naturalHeight)) : widthPx
    setHeightPx(h); setWidthPx(w); setWidthCm(+pxToCm(w, dpi).toFixed(2))
  }
  function onWidthPxChange(v: number) {
    const w = Math.max(1, Math.round(v))
    const h = lockAspect && img ? Math.round(w * (img.naturalHeight / img.naturalWidth)) : heightPx
    syncFromPx(w, h)
  }
  function onHeightPxChange(v: number) {
    const h = Math.max(1, Math.round(v))
    const w = lockAspect && img ? Math.round(h * (img.naturalWidth / img.naturalHeight)) : widthPx
    syncFromPx(w, h)
  }
  function onDpiChange(d: number) {
    const next = Math.max(72, Math.min(1200, Math.round(d || 300)))
    setDpi(next)
    // mantener cm, recalcular px
    const w = cmToPx(widthCm || pxToCm(widthPx || 1, dpi), next)
    const h = cmToPx(heightCm || pxToCm(heightPx || 1, dpi), next)
    setWidthPx(w); setHeightPx(h)
  }

  async function applyResize() {
    if (!img) return
    const w = Math.max(1, Math.round(widthPx))
    const h = Math.max(1, Math.round(heightPx))
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, w, h)
    const url = c.toDataURL('image/png')
    const im = await new Promise<HTMLImageElement>((res, rej) => {
      const image = new Image()
      image.onload = () => res(image)
      image.onerror = rej
      image.src = url
    })
    setImg(im)
    syncFromPx(w, h)
  }

  function restoreOriginalSize() {
    if (!img) return
    // cannot truly restore original after resize, but reset to current image dimensions
    syncFromPx(img.naturalWidth, img.naturalHeight)
  }

  function autoLevels() {
    if (!img) return
    const c = document.createElement('canvas')
    const w = img.naturalWidth, h = img.naturalHeight
    c.width = w; c.height = h
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, w, h).data
    const hist = new Array(256).fill(0)
    let total = 0
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 10) continue
      const l = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])
      hist[l]++; total++
    }
    if (!total) return
    const cut = total * 0.005
    let acc = 0, lo = 0, hi = 255
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= cut) { lo = i; break } }
    acc = 0
    for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= cut) { hi = i; break } }
    if (hi <= lo) { lo = 0; hi = 255 }
    setBlackPoint(lo); setWhitePoint(hi); setGamma(1.0)
  }

  useEffect(() => { if (img) render() }, [img, shape, frequency, angle, dpi, blackPoint, whitePoint, gamma, invert, colorMode, ink, transparentBg, bgColor, hardEdges, alphaThreshold]) // eslint-disable-line

  function lum(r: number, g: number, b: number) { return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  function applyLevels(v: number) {
    const bp = Math.min(blackPoint, whitePoint - 1)
    const wp = Math.max(whitePoint, bp + 1)
    let x = (v - bp) / (wp - bp)
    x = Math.max(0, Math.min(1, x))
    const g = Math.max(0.1, Math.min(5, gamma))
    x = Math.pow(x, 1 / g)
    return x
  }
  function sampleArea(d: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, radius: number) {
    const r = Math.max(1, Math.floor(radius))
    let rs = 0, gs = 0, bs = 0, as = 0, n = 0
    const stepS = Math.max(1, Math.floor(r / 2))
    for (let yy = -r; yy <= r; yy += stepS) {
      for (let xx = -r; xx <= r; xx += stepS) {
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
    if (!transparentBg) { ctx.fillStyle = bgColor; ctx.fillRect(0, 0, w, h) }

    // Photoshop Bitmap > Halftone Screen: cell size = output resolution / frequency (LPI)
    const safeDpi = Math.max(72, Math.min(1200, dpi))
    const safeLpi = Math.max(1, Math.min(300, frequency))
    const step = Math.max(3, safeDpi / safeLpi)
    const half = step / 2
    const maxR = shape === 'line' ? half : half * 0.95

    const rad = (angle * Math.PI) / 180
    const cos = Math.cos(rad), sin = Math.sin(rad)
    const diag = Math.sqrt(w * w + h * h)

    const drawShape = (cx: number, cy: number, radius: number, fill: string, alpha = 1) => {
      if (radius <= 0.15 || alpha <= 0.01) return
      ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = fill
      if (shape === 'round') { ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill() }
      else if (shape === 'ellipse') { ctx.beginPath(); ctx.ellipse(cx, cy, radius, Math.max(0.2, radius * 0.7), rad, 0, Math.PI * 2); ctx.fill() }
      else if (shape === 'line') { ctx.translate(cx, cy); ctx.rotate(rad); const thickness = Math.max(0.4, radius * 1.8); ctx.fillRect(-half - 0.6, -thickness / 2, step + 1.2, thickness) }
      else if (shape === 'square') { ctx.translate(cx, cy); ctx.rotate(rad); ctx.fillRect(-radius, -radius, radius * 2, radius * 2) }
      else if (shape === 'diamond') { ctx.translate(cx, cy); ctx.rotate(rad + Math.PI / 4); ctx.fillRect(-radius * 0.82, -radius * 0.82, radius * 1.64, radius * 1.64) }
      else if (shape === 'cross') { ctx.translate(cx, cy); ctx.rotate(rad); const t = Math.max(0.5, radius * 0.75); ctx.fillRect(-radius, -t, radius * 2, t * 2); ctx.fillRect(-t, -radius, t * 2, radius * 2) }
      ctx.restore()
    }

    for (let gy = -diag / 2; gy < diag / 2; gy += step) {
      for (let gx = -diag / 2; gx < diag / 2; gx += step) {
        const px = w / 2 + gx * cos - gy * sin
        const py = h / 2 + gx * sin + gy * cos
        if (px < -step || py < -step || px > w + step || py > h + step) continue
        const [r, g, b, a] = sampleArea(sData, w, h, px, py, half)
        if (a < 10) continue

        const l = lum(r, g, b)
        let tone = applyLevels(l) // 0 = negro, 1 = blanco
        if (invert) tone = 1 - tone

        // DTF/Bitmap look: lo blanco/claro queda como tinta (puntos), lo negro/oscuro se va (transparente = tela)
        const amount = tone
        const radius = maxR * Math.sqrt(Math.max(0, Math.min(1, amount)))
        if (radius <= 0.15) continue

        const srcAlpha = a >= 10 ? 1 : 0
        if (colorMode === 'color-mask') {
          drawShape(px, py, radius, `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`, srcAlpha)
        } else {
          drawShape(px, py, radius, ink, srcAlpha)
        }
      }
    }

    // Post-proceso DTF: bordes duros / sin semitransparencias
    if (hardEdges) {
      const id = ctx.getImageData(0, 0, w, h)
      const dd = id.data
      const th = Math.max(1, Math.min(255, alphaThreshold))
      for (let i = 0; i < dd.length; i += 4) {
        const a = dd[i + 3]
        if (a < th) {
          dd[i + 3] = 0
        } else {
          dd[i + 3] = 255
        }
      }
      // segunda pasada: elimina pixeles aislados semitransparentes convertidos en borde sucio (ya binarizado)
      ctx.putImageData(id, 0, 0)
    } else {
      // incluso en modo suave, evitar transparencias casi invisibles
      const id = ctx.getImageData(0, 0, w, h)
      const dd = id.data
      for (let i = 0; i < dd.length; i += 4) {
        if (dd[i + 3] < 5) dd[i + 3] = 0
      }
      ctx.putImageData(id, 0, 0)
    }

    setOut(outC.toDataURL('image/png'))
  }

  function save() {
    if (!out || !img) return
    addDesign({ name: `${name}-semitono`, dataUrl: out, width: img.naturalWidth, height: img.naturalHeight, dpi })
    alert('Guardado en Mis diseños (local).')
  }
  function presetDTF() { setShape('ellipse'); setFrequency(35); setAngle(22.5); setDpi(300); setBlackPoint(10); setWhitePoint(245); setGamma(1.0); setInvert(false); setColorMode('color-mask'); setTransparentBg(true) }
  function presetDTFFine() { setShape('ellipse'); setFrequency(45); setAngle(22.5); setDpi(300); setBlackPoint(10); setWhitePoint(245); setGamma(1.0); setInvert(false); setColorMode('color-mask'); setTransparentBg(true) }
  function presetPhoto() { setShape('round'); setFrequency(25); setAngle(45); setDpi(300); setBlackPoint(0); setWhitePoint(255); setGamma(1.1); setInvert(false); setColorMode('color-mask'); setTransparentBg(true) }
  function autoSetup() {
    autoLevels()
    setShape('ellipse')
    setFrequency(35)
    setAngle(22.5)
    setDpi(300)
    setInvert(false)
    setColorMode('color-mask')
    setTransparentBg(true)
  }

  const cellPx = (Math.max(72, Math.min(1200, dpi)) / Math.max(1, Math.min(300, frequency))).toFixed(2)

  return (
    <ToolShell
      eyebrow="HERRAMIENTA · DTF"
      title="Semitono DTF (estilo Photoshop)"
      description="Flujo tipo Photoshop: tamaño/DPI, niveles (blanco y negro) y Bitmap > Halftone Screen. El negro desaparece (transparente = tela) y quedan los puntos."
      badges={['Estilo Photoshop', 'PNG transparente']}
    >
      <div className="notice" style={{ marginBottom: 16 }}>
        {img
          ? `Imagen: ${img.naturalWidth}×${img.naturalHeight}px · ${widthCm.toFixed(2)}×${heightCm.toFixed(2)} cm · ${dpi} DPI · Celda: ${cellPx}px`
          : 'Subí una imagen para empezar. Recomendado: PNG recortada (sin fondo).'}
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Tamaño de imagen (cm / px / DPI)</h3>
          <div className="field">
            <label>Subir imagen</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Ancho (cm)</label>
              <input type="number" step="0.1" value={widthCm} onChange={(e) => onWidthCmChange(Number(e.target.value))} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Alto (cm)</label>
              <input type="number" step="0.1" value={heightCm} onChange={(e) => onHeightCmChange(Number(e.target.value))} />
            </div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>Ancho (px)</label>
              <input type="number" value={widthPx} onChange={(e) => onWidthPxChange(Number(e.target.value))} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Alto (px)</label>
              <input type="number" value={heightPx} onChange={(e) => onHeightPxChange(Number(e.target.value))} />
            </div>
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>DPI / Resolución</label>
              <input type="number" value={dpi} onChange={(e) => onDpiChange(Number(e.target.value))} />
            </div>
            <div className="field" style={{ flex: 1, display: 'flex', alignItems: 'end' }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                <input type="checkbox" checked={lockAspect} onChange={(e) => setLockAspect(e.target.checked)} />
                Bloquear proporción
              </label>
            </div>
          </div>
          <div className="row" style={{ marginBottom: 8 }}>
            <button className="btn secondary" disabled={!img} onClick={applyResize}>Aplicar tamaño (px/cm)</button>
            <button className="btn ghost" disabled={!img} onClick={restoreOriginalSize}>Usar tamaño actual</button>
          </div>
          <div className="hint">Ajusta tamaño final en cm y la cantidad de píxeles. DTF recomendado: 300 DPI.</div>

          <div className="divider" />
          <h3>2. Niveles (blanco y negro)</h3>
          <div className="field">
            <label>Punto negro (sombras): {blackPoint}</label>
            <input type="range" min={0} max={254} value={blackPoint} onChange={e => setBlackPoint(+e.target.value)} />
          </div>
          <div className="field">
            <label>Gamma / medios tonos: {gamma.toFixed(2)}</label>
            <input type="range" min={0.1} max={3} step={0.05} value={gamma} onChange={e => setGamma(+e.target.value)} />
          </div>
          <div className="field">
            <label>Punto blanco (luces): {whitePoint}</label>
            <input type="range" min={1} max={255} value={whitePoint} onChange={e => setWhitePoint(+e.target.value)} />
          </div>
          <div className="row" style={{ marginBottom: 10 }}>
            <button className="btn ghost" disabled={!img} onClick={autoLevels}>Auto niveles</button>
            <button className="btn ghost" onClick={() => { setBlackPoint(10); setWhitePoint(245); setGamma(1.0) }}>Reset niveles</button>
          </div>
          <div className="row" style={{ marginBottom: 10 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} />
              Invertir tonos (si se ve al revés)
            </label>
          </div>
          <div className="hint">Esto es como “Niveles” en Photoshop antes de convertir a Mapa de bits.</div>

          <div className="divider" />
          <h3>3. Mapa de bits / Halftone Screen</h3>
          <div className="field">
            <label>Forma (Shape)</label>
            <select value={shape} onChange={(e) => setShape(e.target.value as Shape)}>
              <option value="round">Round (Redondo)</option>
              <option value="ellipse">Ellipse (Elipse)</option>
              <option value="line">Line (Línea)</option>
              <option value="diamond">Diamond (Diamante)</option>
              <option value="cross">Cross (Cruz)</option>
              <option value="square">Square (Cuadrado)</option>
            </select>
          </div>
          <div className="field">
            <label>Frecuencia (LPI): {frequency}</label>
            <input type="range" min={8} max={90} value={frequency} onChange={e => setFrequency(+e.target.value)} />
            <div className="hint">DTF común: 25–45 LPI. Menos LPI = puntos más grandes.</div>
          </div>
          <div className="field">
            <label>Ángulo: {angle}°</label>
            <input type="range" min={0} max={180} step={0.5} value={angle} onChange={e => setAngle(+e.target.value)} />
            <div className="hint">Común: 22.5° o 45°.</div>
          </div>
          <div className="row" style={{ marginBottom: 8 }}>
            <button className="btn secondary" disabled={!img} onClick={autoSetup}>Auto (IA simple)</button>
            <button className="btn ghost" onClick={presetDTF}>Preset DTF 35 LPI</button>
            <button className="btn ghost" onClick={presetDTFFine}>Preset DTF 45 LPI</button>
          </div>

          <div className="divider" />
          <h3>4. Resultado / exportación</h3>
          <div className="field">
            <label>Modo de salida</label>
            <select value={colorMode} onChange={(e) => setColorMode(e.target.value as ColorMode)}>
              <option value="color-mask">Color original con trama (recomendado)</option>
              <option value="mono">Una tinta (monocromo)</option>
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
          <div className="row" style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={transparentBg} onChange={(e) => setTransparentBg(e.target.checked)} />
              Fondo transparente (PNG sin fondo)
            </label>
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={hardEdges} onChange={(e) => setHardEdges(e.target.checked)} />
              Modo DTF profesional (sin semitransparencias)
            </label>
          </div>
          {hardEdges && (
            <div className="field">
              <label>Umbral de transparencia: {alphaThreshold}</label>
              <input type="range" min={1} max={200} value={alphaThreshold} onChange={(e) => setAlphaThreshold(+e.target.value)} />
              <div className="hint">Convierte bordes suaves en sólido/transparente. Recomendado para DTF: 100–140 (sin semitransparencias).</div>
            </div>
          )}
          {!transparentBg && (
            <div className="field">
              <label>Color de fondo (vista previa)</label>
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
            <b>Resultado esperado:</b> las zonas oscuras desaparecen (se ve la tela) y el diseño queda en puntos. Si se ve al revés, marca <b>Invertir tonos</b>.<br />
            <b>DTF profesional:</b> deja activado “Modo DTF profesional” para exportar sin semitransparencias (evita halos/suciedad en impresión). Si los puntos quedan muy gruesos, baja el umbral; si quedan sucios, súbelo.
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
