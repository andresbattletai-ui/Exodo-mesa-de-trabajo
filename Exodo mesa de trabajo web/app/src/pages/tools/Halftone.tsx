import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

export default function Halftone() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [dotSize, setDotSize] = useState(8)
  const [angle, setAngle] = useState(45)
  const [contrast, setContrast] = useState(20)
  const [shape, setShape] = useState<'circle' | 'square' | 'line'>('circle')
  const [colorMode, setColorMode] = useState<'mono' | 'color'>('mono')
  const [out, setOut] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
  }
  useEffect(() => { if (img) render() }, [img, dotSize, angle, contrast, shape, colorMode]) // eslint-disable-line

  function render() {
    if (!img || !canvasRef.current) return
    const src = document.createElement('canvas')
    const w = img.naturalWidth, h = img.naturalHeight
    src.width = w; src.height = h
    const sctx = src.getContext('2d')!
    sctx.drawImage(img, 0, 0)
    const srcData = sctx.getImageData(0, 0, w, h).data

    const outC = canvasRef.current
    outC.width = w; outC.height = h
    const ctx = outC.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#00000000'
    ctx.clearRect(0,0,w,h)

    // draw halftone on transparent background
    const rad = (angle * Math.PI) / 180
    const cos = Math.cos(rad), sin = Math.sin(rad)
    const diag = Math.sqrt(w*w + h*h)
    const step = Math.max(3, dotSize)
    const maxR = step * 0.75

    for (let gy = -diag; gy < diag; gy += step) {
      for (let gx = -diag; gx < diag; gx += step) {
        // rotated grid point -> image coords
        const x = Math.round(w/2 + gx * cos - gy * sin)
        const y = Math.round(h/2 + gx * sin + gy * cos)
        if (x < 0 || x >= w || y < 0 || y >= h) continue
        const i = (y * w + x) * 4
        const r = srcData[i], g = srcData[i+1], b = srcData[i+2], a = srcData[i+3]
        if (a < 10) continue
        let lum = (0.299*r + 0.587*g + 0.114*b) / 255
        // contrast
        lum = Math.max(0, Math.min(1, (lum - 0.5) * (1 + contrast/100) + 0.5))
        const darkness = 1 - lum
        const radius = maxR * Math.sqrt(darkness)
        if (radius < 0.3) continue
        ctx.fillStyle = colorMode === 'color' ? `rgba(${r},${g},${b},${(a/255).toFixed(3)})` : `rgba(0,0,0,${(a/255).toFixed(3)})`
        if (shape === 'circle') {
          ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI*2); ctx.fill()
        } else if (shape === 'square') {
          ctx.fillRect(x - radius, y - radius, radius*2, radius*2)
        } else {
          ctx.save(); ctx.translate(x,y); ctx.rotate(rad)
          ctx.fillRect(-maxR, -radius*0.6, maxR*2, Math.max(0.5, radius*1.2))
          ctx.restore()
        }
      }
    }
    setOut(outC.toDataURL('image/png'))
  }

  function save() {
    if (!out || !img) return
    addDesign({ name: `${name}-semitono.png`, dataUrl: out, width: img.naturalWidth, height: img.naturalHeight, dpi: 300 })
  }

  return (
    <ToolShell eyebrow="HERRAMIENTA · DESBLOQUEADA" title="Semitono / Halftone" description="Convertí tu diseño a trama de semitonos (puntos/líneas) para DTF. Controlá tamaño, ángulo y contraste." badges={["Modo A local", "DTF", "PNG"]}>
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field"><label>Imagen</label><input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} /></div>
          <div className="field"><label>Tamaño de punto: {dotSize}px</label><input type="range" min={3} max={24} value={dotSize} onChange={e=>setDotSize(+e.target.value)} /></div>
          <div className="field"><label>Ángulo: {angle}°</label><input type="range" min={0} max={180} value={angle} onChange={e=>setAngle(+e.target.value)} /></div>
          <div className="field"><label>Contraste: {contrast}</label><input type="range" min={-50} max={100} value={contrast} onChange={e=>setContrast(+e.target.value)} /></div>
          <div className="field"><label>Forma</label>
            <select value={shape} onChange={e=>setShape(e.target.value as 'circle'|'square'|'line')}><option value="circle">Círculo</option><option value="square">Cuadrado</option><option value="line">Línea</option></select>
          </div>
          <div className="field"><label>Color</label>
            <select value={colorMode} onChange={e=>setColorMode(e.target.value as 'mono'|'color')}><option value="mono">Monocromo (negro)</option><option value="color">Color original</option></select>
          </div>
          <div className="row">
            <button className="btn secondary" disabled={!out} onClick={() => out && downloadDataUrl(out, `${name}-semitono.png`)}>Descargar PNG</button>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar</button>
          </div>
        </div>
        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">◍</div>Subí una imagen para generar semitonos.<div className="small muted" style={{marginTop:8}}>Salida en PNG</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
        </div>
    </ToolShell>
  )
}
