import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { useStore } from '../../lib/store'
import { ToolShell } from '../../components/ToolShell'

export default function Upscale() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [scale, setScale] = useState(2)
  const [sharp, setSharp] = useState(0.35)
  const [out, setOut] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '') || 'diseno'); setOut(null)
  }

  useEffect(() => { if (img) void render() }, [img, scale, sharp]) // eslint-disable-line

  async function render() {
    if (!img || !canvasRef.current) return
    setBusy(true)
    let current = document.createElement('canvas')
    current.width = img.naturalWidth
    current.height = img.naturalHeight
    const cctx = current.getContext('2d')!
    cctx.imageSmoothingEnabled = true
    cctx.imageSmoothingQuality = 'high'
    cctx.drawImage(img, 0, 0)

    const targetW = img.naturalWidth * scale
    const targetH = img.naturalHeight * scale
    let curW = current.width
    let curH = current.height
    while (curW < targetW || curH < targetH) {
      const nextW = Math.min(targetW, curW * 2)
      const nextH = Math.min(targetH, curH * 2)
      const next = document.createElement('canvas')
      next.width = nextW; next.height = nextH
      const nctx = next.getContext('2d')!
      nctx.imageSmoothingEnabled = true
      nctx.imageSmoothingQuality = 'high'
      nctx.drawImage(current, 0, 0, curW, curH, 0, 0, nextW, nextH)
      current = next; curW = nextW; curH = nextH
    }

    const c = canvasRef.current
    c.width = targetW; c.height = targetH
    const ctx = c.getContext('2d')!
    ctx.drawImage(current, 0, 0, targetW, targetH)

    if (sharp > 0) {
      const id = ctx.getImageData(0, 0, targetW, targetH)
      const d = id.data
      const copy = new Uint8ClampedArray(d)
      const k = [0, -1, 0, -1, 5, -1, 0, -1, 0]
      const amount = sharp
      for (let y = 1; y < targetH - 1; y++) {
        for (let x = 1; x < targetW - 1; x++) {
          for (let ch = 0; ch < 3; ch++) {
            let sum = 0, ki = 0
            for (let ky = -1; ky <= 1; ky++) for (let kx = -1; kx <= 1; kx++) { sum += copy[((y+ky)*targetW + (x+kx))*4 + ch] * k[ki++] }
            const i = (y*targetW + x)*4 + ch
            d[i] = Math.max(0, Math.min(255, copy[i] * (1 - amount) + sum * amount))
          }
        }
      }
      ctx.putImageData(id, 0, 0)
    }
    setOut(c.toDataURL('image/png'))
    setBusy(false)
  }

  function save() {
    if (!out || !img) return
    addDesign({ name: `${name}-x${scale}.png`, dataUrl: out, width: img.naturalWidth * scale, height: img.naturalHeight * scale, dpi: 300 })
  }

  return (
    <ToolShell
      eyebrow="HERRAMIENTA IA · DESBLOQUEADA"
      title="Ampliar calidad"
      description="Escalá x2/x4 con re-muestreo de alta calidad y nitidez. Ideal para preparar archivos para DTF."
      badges={["Modo A local", "x2 / x4", "PNG"]}
    >
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field">
            <label>Imagen</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          <div className="field">
            <label>Escala</label>
            <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
              <option value={2}>x2 (recomendado)</option>
              <option value={3}>x3</option>
              <option value={4}>x4</option>
            </select>
          </div>
          <div className="field">
            <label>Nitidez: {Math.round(sharp * 100)}%</label>
            <input type="range" min={0} max={100} value={sharp * 100} onChange={(e) => setSharp(Number(e.target.value) / 100)} />
          </div>
          {img && <div className="notice">Original: {img.naturalWidth}×{img.naturalHeight}px → Salida: {img.naturalWidth*scale}×{img.naturalHeight*scale}px</div>}
          <div className="divider" />
          <div className="row">
            <button className="btn" disabled={!out} onClick={() => out && downloadDataUrl(out, `${name}-x${scale}.png`)}>Descargar PNG</button>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar</button>
          </div>
          {busy && <div className="notice" style={{marginTop:12}}>Procesando…</div>}
          <div className="notice warn" style={{marginTop:12}}>Modo A: escalado local de alta calidad. Para super-resolución IA real (detalle inventado) se puede conectar un proveedor en modo B.</div>
        </div>
        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">⬆</div>Subí una imagen para ampliarla.<div className="small muted" style={{marginTop:8}}>Salida PNG en alta resolución</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
    </ToolShell>
  )
}
