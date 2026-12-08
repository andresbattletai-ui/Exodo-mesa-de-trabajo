import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

// Extra "pro" tools that PigmentaLab offers as separate actions, bundled as a personal utility page.
export default function ImageTools() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [mode, setMode] = useState<'despiece' | 'geometria' | 'efecto'>('despiece')
  const [tolerance, setTolerance] = useState(30)
  const [out, setOut] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) { if (!file) return; const r = await fileToImage(file); setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '') || 'diseno') }
  useEffect(() => { if (img) render() }, [img, mode, tolerance]) // eslint-disable-line

  function render() {
    if (!img || !canvasRef.current) return
    const w = img.naturalWidth, h = img.naturalHeight
    const c = canvasRef.current; c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const id = ctx.getImageData(0,0,w,h)
    const d = id.data

    if (mode === 'despiece') {
      // Split into simple color-distance regions (MVP "despiece"): posterize to 6 buckets
      const buckets = 6
      for (let i=0;i<d.length;i+=4){
        d[i] = Math.round(d[i]/255*(buckets-1))*(255/(buckets-1))
        d[i+1] = Math.round(d[i+1]/255*(buckets-1))*(255/(buckets-1))
        d[i+2] = Math.round(d[i+2]/255*(buckets-1))*(255/(buckets-1))
      }
      setNote('Despiece básico (posterizado por capas de color). Para despiece por objeto (SAM) se conecta modo B.')
    } else if (mode === 'geometria') {
      // "ink geometry": edge/ink emphasis
      const copy = new Uint8ClampedArray(d)
      const lum = (i:number)=> (copy[i]*0.299 + copy[i+1]*0.587 + copy[i+2]*0.114)
      for (let y=1;y<h-1;y++){
        for (let x=1;x<w-1;x++){
          const i=(y*w+x)*4
          const gx = -lum(i-4-w*4) -2*lum(i-4) -lum(i-4+w*4) + lum(i+4-w*4) +2*lum(i+4) + lum(i+4+w*4)
          const gy = -lum(i-4-w*4) -2*lum(i-w*4) -lum(i+4-w*4) + lum(i-4+w*4) +2*lum(i+w*4) + lum(i+4+w*4)
          const mag = Math.min(255, Math.sqrt(gx*gx+gy*gy))
          const ink = mag > (255 - tolerance*2) ? 0 : 255
          d[i]=d[i+1]=d[i+2]=ink
          // keep alpha
        }
      }
      setNote('Geometría de tinta (bordes/líneas) para revisar zonas de impresión.')
    } else {
      // quick stylized effect
      for (let i=0;i<d.length;i+=4){
        const l = (d[i]*0.299 + d[i+1]*0.587 + d[i+2]*0.114)
        d[i] = Math.min(255, l*1.1 + 20)
        d[i+1] = Math.min(255, l*0.9)
        d[i+2] = Math.min(255, 255 - l*0.4)
      }
      setNote('Efecto rápido local (demo). El "Generar/Efectos IA" real se conecta con una API en modo B.')
    }
    ctx.putImageData(id,0,0)
    setOut(c.toDataURL('image/png'))
  }
  function save() { if (out && img) addDesign({ name: `${name}-${mode}.png`, dataUrl: out, width: img.naturalWidth, height: img.naturalHeight, dpi: 300 }) }

  return (
    <ToolShell eyebrow="HERRAMIENTAS EXTRA · DESBLOQUEADAS" title="Despiece / Geometría / Efecto" description="Utilidades extra: despiece por capas de color, geometría de tinta y efectos rápidos." badges={["Modo A local", "Utilidades", "PNG"]}>
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field"><label>Imagen</label><input type="file" accept="image/*" onChange={e=>onFile(e.target.files?.[0])} /></div>
          <div className="field"><label>Modo</label>
            <select value={mode} onChange={e=>setMode(e.target.value as 'despiece'|'geometria'|'efecto')}>
              <option value="despiece">Despiece (posterizar capas)</option>
              <option value="geometria">Geometría de tinta (bordes)</option>
              <option value="efecto">Efecto rápido</option>
            </select>
          </div>
          <div className="field"><label>Intensidad / tolerancia: {tolerance}</label><input type="range" min={0} max={100} value={tolerance} onChange={e=>setTolerance(+e.target.value)} /></div>
          <div className="row">
            <button className="btn secondary" disabled={!out} onClick={()=>out&&downloadDataUrl(out, `${name}-${mode}.png`)}>Descargar</button>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar</button>
          </div>
          {note && <div className="notice" style={{marginTop:14}}>{note}</div>}
        </div>
        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">⬡</div>Subí una imagen para aplicar la herramienta.<div className="small muted" style={{marginTop:8}}>Despiece, bordes y efectos</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
        </div>
    </ToolShell>
  )
}
