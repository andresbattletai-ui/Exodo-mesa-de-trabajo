import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { removeBackground } from '@imgly/background-removal'
import { downloadDataUrl, fileToDataUrl, loadImage } from '../../lib/image'
import { useStore } from '../../lib/store'
import { ToolShell } from '../../components/ToolShell'

type Model = 'isnet' | 'isnet_fp16' | 'isnet_quint8'
type BrushMode = 'off' | 'erase' | 'restore'

function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)) }

export default function RemoveBg() {
  const addDesign = useStore((s) => s.addDesign)
  const [src, setSrc] = useState<string | null>(null)
  const [hasResult, setHasResult] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('diseno')
  const [model, setModel] = useState<Model>('isnet')
  const [bgColor, setBgColor] = useState('#00a86b')
  const [showBg, setShowBg] = useState(true)

  const [cutoff, setCutoff] = useState(10)
  const [edge, setEdge] = useState(18)
  const [dehalo, setDehalo] = useState(35)

  const [brushMode, setBrushMode] = useState<BrushMode>('off')
  const [brushSize, setBrushSize] = useState(40)
  const [manualDirty, setManualDirty] = useState(false)
  const drawing = useRef(false)
  const lastPos = useRef<{x:number;y:number}|null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const originalRef = useRef<HTMLImageElement | null>(null)
  const cutoutRef = useRef<HTMLImageElement | null>(null)

  async function onFile(file?: File) {
    if (!file) return
    setError(null); setHasResult(false); setBrushMode('off')
    setName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
    const dataUrl = await fileToDataUrl(file)
    setSrc(dataUrl)
    originalRef.current = await loadImage(dataUrl)
  }

  async function process() {
    if (!src) return
    setBusy(true); setError(null); setStatus('Cargando modelo y removiendo fondo (la primera vez puede tardar)...')
    try {
      const blob = await removeBackground(src, {
        model,
        output: { format: 'image/png', quality: 1, type: 'foreground' },
        progress: (key: string, current: number, total: number) => {
          const pct = total ? Math.round((current / total) * 100) : 0
          setStatus(`${key}: ${pct}%`)
        },
      } as never)
      const rawUrl = URL.createObjectURL(blob)
      cutoutRef.current = await loadImage(rawUrl)
      URL.revokeObjectURL(rawUrl)
      setManualDirty(false)
      await renderRefined()
      setHasResult(true)
      setStatus('Listo. Si quedó fondo, subí "Quitar fondo residual" o usá el borrador manual.')
    } catch (e: unknown) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'No se pudo procesar la imagen. Probá otro modelo o una imagen más liviana.')
      setStatus('')
    } finally {
      setBusy(false)
    }
  }

  async function renderRefined() {
    const cut = cutoutRef.current
    const orig = originalRef.current
    if (!cut || !orig || !canvasRef.current) return
    const w = orig.naturalWidth
    const h = orig.naturalHeight
    const c = canvasRef.current
    c.width = w; c.height = h
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(cut, 0, 0, w, h)
    const id = ctx.getImageData(0, 0, w, h)
    const d = id.data

    const oc = document.createElement('canvas')
    oc.width = w; oc.height = h
    const octx = oc.getContext('2d')!
    octx.drawImage(orig, 0, 0, w, h)
    const od = octx.getImageData(0, 0, w, h).data

    const lo = clamp(cutoff, 0, 254)
    const hi = clamp(cutoff + Math.max(1, edge), lo + 1, 255)
    const dehaloAmt = clamp(dehalo, 0, 100) / 100

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]
      let na = 0
      if (a <= lo) na = 0
      else if (a >= hi) na = 255
      else na = Math.round(((a - lo) / (hi - lo)) * 255)

      if (na > 0 && na < 255) {
        const aa = na / 255
        const or = od[i], og = od[i + 1], ob = od[i + 2]
        d[i] = clamp(Math.round(or + (d[i] - or) * (1 - dehaloAmt * (1 - aa))), 0, 255)
        d[i + 1] = clamp(Math.round(og + (d[i + 1] - og) * (1 - dehaloAmt * (1 - aa))), 0, 255)
        d[i + 2] = clamp(Math.round(ob + (d[i + 2] - ob) * (1 - dehaloAmt * (1 - aa))), 0, 255)
      } else if (na === 255) {
        d[i] = od[i]; d[i + 1] = od[i + 1]; d[i + 2] = od[i + 2]
      }
      d[i + 3] = na
    }

    ctx.putImageData(id, 0, 0)
  }

  useEffect(() => {
    if (cutoutRef.current && originalRef.current && !manualDirty) { void renderRefined() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cutoff, edge, dehalo])

  function getCanvasPos(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!
    const rect = c.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * c.width
    const y = ((e.clientY - rect.top) / rect.height) * c.height
    return { x, y }
  }

  function paintAt(x: number, y: number) {
    const c = canvasRef.current
    const orig = originalRef.current
    if (!c || !orig) return
    const ctx = c.getContext('2d')!
    const r = (brushSize / 2) * (c.width / c.getBoundingClientRect().width)
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.closePath()
    if (brushMode === 'erase') {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,1)'
      ctx.fill()
    } else if (brushMode === 'restore') {
      ctx.clip()
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(orig, 0, 0, c.width, c.height)
    }
    ctx.restore()
  }

  function onPointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (brushMode === 'off') return
    drawing.current = true
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const p = getCanvasPos(e)
    lastPos.current = p
    paintAt(p.x, p.y)
    setManualDirty(true)
  }
  function onPointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || brushMode === 'off') return
    const p = getCanvasPos(e)
    const last = lastPos.current
    if (last) {
      const dx = p.x - last.x, dy = p.y - last.y
      const dist = Math.sqrt(dx*dx+dy*dy)
      const step = Math.max(2, (brushSize/4) * (canvasRef.current!.width / canvasRef.current!.getBoundingClientRect().width))
      for (let t = 0; t <= dist; t += step) {
        paintAt(last.x + (dx * t) / (dist || 1), last.y + (dy * t) / (dist || 1))
      }
    }
    lastPos.current = p
  }
  function onPointerUp() { drawing.current = false; lastPos.current = null }

  function save() {
    const c = canvasRef.current
    if (!c || !hasResult) return
    const dataUrl = c.toDataURL('image/png')
    addDesign({ name: `${name}-sin-fondo.png`, dataUrl, width: c.width, height: c.height, dpi: 300 })
    setStatus('Guardado en Mis diseños (local).')
  }

  function download() {
    const c = canvasRef.current
    if (!c || !hasResult) return
    downloadDataUrl(c.toDataURL('image/png'), `${name}-sin-fondo.png`)
  }

  const can = useMemo(() => Boolean(src) && !busy, [src, busy])

  return (
    <ToolShell
      eyebrow="HERRAMIENTA IA · DESBLOQUEADA"
      title="Quitar fondo"
      description="Eliminá el fondo y exportá PNG transparente. Incluye limpieza de restos y retoque manual para dejarlo perfecto."
      badges={["Modo A local","IA en navegador","PNG transparente"]}
    >
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Subir imagen</h3>
          <div className="field">
            <label>Imagen original</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="hint">PNG/JPG/WEBP. La primera ejecución descarga el modelo.</div>
          </div>

          <div className="field">
            <label>Modelo</label>
            <select value={model} onChange={(e) => setModel(e.target.value as Model)}>
              <option value="isnet">IS-Net (mejor calidad, recomendado)</option>
              <option value="isnet_fp16">IS-Net FP16 (más rápido)</option>
              <option value="isnet_quint8">IS-Net liviano (PCs lentas)</option>
            </select>
          </div>

          <div className="row">
            <button className="btn" onClick={process} disabled={!can}>{busy ? 'Procesando…' : 'Quitar fondo'}</button>
            <button className="btn secondary" disabled={!hasResult} onClick={download}>Descargar PNG</button>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost" disabled={!hasResult} onClick={save}>Guardar en Mis diseños</button>
          </div>

          <div className="section-title">2. LIMPIAR RESTOS</div>
          <div className="field">
            <label>Quitar fondo residual: {cutoff}</label>
            <input type="range" min={0} max={140} value={cutoff} onChange={(e) => { setManualDirty(false); setCutoff(Number(e.target.value)) }} />
            <div className="hint">Subilo si quedaron manchas/fondo. Si corta el diseño, bajalo. (Al moverlo se recalcula desde el recorte original.)</div>
          </div>
          <div className="field">
            <label>Suavidad de borde: {edge}</label>
            <input type="range" min={1} max={80} value={edge} onChange={(e) => { setManualDirty(false); setEdge(Number(e.target.value)) }} />
          </div>
          <div className="field">
            <label>Quitar halo/borde blanco: {dehalo}%</label>
            <input type="range" min={0} max={100} value={dehalo} onChange={(e) => { setManualDirty(false); setDehalo(Number(e.target.value)) }} />
          </div>
          {manualDirty && <div className="notice warn" style={{marginBottom:12}}>Hiciste retoque manual. Si movés los sliders, se recalculará desde el recorte automático (se pierde el retoque manual).</div>}

          <div className="section-title">3. RETOQUE MANUAL</div>
          <div className="row" style={{marginBottom:10}}>
            <button className={`btn ${brushMode==='erase'?'':'secondary'}`} onClick={()=>setBrushMode(m=>m==='erase'?'off':'erase')} disabled={!hasResult}>Borrador</button>
            <button className={`btn ${brushMode==='restore'?'':'secondary'}`} onClick={()=>setBrushMode(m=>m==='restore'?'off':'restore')} disabled={!hasResult}>Restaurar</button>
          </div>
          <div className="field">
            <label>Tamaño pincel: {brushSize}px</label>
            <input type="range" min={5} max={150} value={brushSize} onChange={(e)=>setBrushSize(Number(e.target.value))} />
            <div className="hint">{brushMode==='off' ? 'Activá borrador para eliminar restos a mano, o restaurar para recuperar partes.' : brushMode==='erase' ? 'Modo borrador activo: pintá sobre el fondo que quedó.' : 'Modo restaurar activo: pintá para recuperar zonas del original.'}</div>
          </div>

          <div className="field row">
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={showBg} onChange={e=>setShowBg(e.target.checked)} /> Fondo de prueba</label>
            <input type="color" value={bgColor} onChange={e=>setBgColor(e.target.value)} style={{width:52,height:38,padding:4}} />
          </div>

          {status && <div className="notice" style={{ marginTop: 14 }}>{status}</div>}
          {error && <div className="notice err" style={{ marginTop: 14 }}>{error}</div>}
          <div className="notice warn" style={{ marginTop: 14 }}>
            Tip: si quedó fondo, subí <b>Quitar fondo residual</b>. Para detalles finos usá el <b>Borrador</b> manual.
          </div>
        </div>

        <div className="workspace checker" style={{minHeight: 520, padding: 16}}>
          {!src && <div className="empty">Subí una imagen para empezar.<br/>Salida: PNG con transparencia.</div>}
          {src && !hasResult && <img className="preview" src={src} alt="original" />}

          <div style={{ display: hasResult ? 'grid' : 'none', gridTemplateColumns: '1fr 1fr', gap: 16, width: '100%', alignItems: 'start' }}>
            <div>
              <div className="small muted" style={{ marginBottom: 8 }}>Original</div>
              <div className="checker" style={{ padding: 10, borderRadius: 10 }}>{src && <img className="preview" src={src} alt="original" />}</div>
            </div>
            <div>
              <div className="small muted" style={{ marginBottom: 8 }}>Sin fondo (editable)</div>
              <div style={{ padding: 10, borderRadius: 10, background: showBg ? bgColor : undefined }} className={showBg ? '' : 'checker'}>
                <canvas
                  ref={canvasRef}
                  style={{ maxWidth: '100%', maxHeight: '68vh', display: 'block', cursor: brushMode==='off' ? 'default' : 'crosshair', touchAction: 'none' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
        </div>
    </ToolShell>
  )
}
