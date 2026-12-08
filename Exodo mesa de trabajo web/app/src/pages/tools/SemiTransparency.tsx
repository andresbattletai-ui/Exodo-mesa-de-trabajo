import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

export default function SemiTransparency() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [size, setSize] = useState(6)
  const [opacity, setOpacity] = useState(60)
  const [mode, setMode] = useState<'dots' | 'lines'>('dots')
  const [out, setOut] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) { if (!file) return; const r = await fileToImage(file); setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '') || 'diseno') }
  useEffect(() => { if (img) render() }, [img, size, opacity, mode]) // eslint-disable-line

  function render() {
    if (!img || !canvasRef.current) return
    const w = img.naturalWidth, h = img.naturalHeight
    const c = canvasRef.current; c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    // apply alpha mask pattern (keeps color, makes "holes" for semi-transparency in DTF)
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = `rgba(0,0,0,${(1 - opacity / 100).toFixed(3)})`
    const step = Math.max(2, size)
    if (mode === 'dots') {
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.beginPath(); ctx.arc(x + step/2, y + step/2, Math.max(0.8, step*0.35), 0, Math.PI*2); ctx.fill()
        }
      }
    } else {
      for (let y = 0; y < h; y += step) { ctx.fillRect(0, y, w, Math.max(1, step * (1 - opacity/100))) }
    }
    ctx.globalCompositeOperation = 'source-over'
    setOut(c.toDataURL('image/png'))
  }
  function save() { if (out && img) addDesign({ name: `${name}-semitransparencia.png`, dataUrl: out, width: img.naturalWidth, height: img.naturalHeight, dpi: 300 }) }

  return (
    <ToolShell eyebrow="HERRAMIENTA · DESBLOQUEADA" title="Semitransparencias DTF" description="Generá semitransparencia por trama de agujeros (puntos/líneas) para que la prenda respire y el DTF quede más suave." badges={["Modo A local", "DTF", "PNG"]}>
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field"><label>Imagen</label><input type="file" accept="image/*" onChange={e=>onFile(e.target.files?.[0])} /></div>
          <div className="field"><label>Modo</label><select value={mode} onChange={e=>setMode(e.target.value as 'dots'|'lines')}><option value="dots">Puntos</option><option value="lines">Líneas</option></select></div>
          <div className="field"><label>Tamaño trama: {size}px</label><input type="range" min={2} max={30} value={size} onChange={e=>setSize(+e.target.value)} /></div>
          <div className="field"><label>Opacidad resultante: {opacity}%</label><input type="range" min={10} max={100} value={opacity} onChange={e=>setOpacity(+e.target.value)} /></div>
          <div className="row">
            <button className="btn secondary" disabled={!out} onClick={()=>out&&downloadDataUrl(out, `${name}-semitransparencia.png`)}>Descargar PNG</button>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar</button>
          </div>
        </div>
        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">░</div>Subí una imagen para aplicar semitransparencia.<div className="small muted" style={{marginTop:8}}>Puntos o líneas</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
        </div>
    </ToolShell>
  )
}
