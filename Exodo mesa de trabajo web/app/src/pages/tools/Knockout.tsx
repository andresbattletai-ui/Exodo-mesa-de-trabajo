import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { useStore } from '../../lib/store'
import { ToolShell } from '../../components/ToolShell'

function hexToRgb(hex: string) {
  const m = hex.replace('#', '')
  const n = parseInt(m.length === 3 ? m.split('').map(x=>x+x).join('') : m, 16)
  return { r: (n>>16)&255, g: (n>>8)&255, b: n&255 }
}

export default function Knockout() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [key, setKey] = useState('#ffffff')
  const [tol, setTol] = useState(35)
  const [soft, setSoft] = useState(10)
  const [out, setOut] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) { if (!file) return; const r = await fileToImage(file); setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '')||'diseno') }
  useEffect(() => { if (img) render() }, [img, key, tol, soft]) // eslint-disable-line

  function render() {
    if (!img || !canvasRef.current) return
    const w = img.naturalWidth, h = img.naturalHeight
    const c = canvasRef.current; c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const id = ctx.getImageData(0,0,w,h)
    const d = id.data
    const {r:kr,g:kg,b:kb} = hexToRgb(key)
    const t = tol * 2.55
    const s = soft * 2.55
    for (let i=0;i<d.length;i+=4){
      const dr = d[i]-kr, dg = d[i+1]-kg, db = d[i+2]-kb
      const dist = Math.sqrt(dr*dr+dg*dg+db*db)
      if (dist <= t) { d[i+3] = 0 }
      else if (dist <= t + s) { d[i+3] = Math.round(d[i+3] * ((dist - t) / s)) }
    }
    ctx.putImageData(id,0,0)
    setOut(c.toDataURL('image/png'))
  }
  function save(){ if(out&&img) addDesign({name:`${name}-calado.png`, dataUrl:out, width:img.naturalWidth, height:img.naturalHeight, dpi:300}) }

  return (
    <ToolShell eyebrow="HERRAMIENTA · DESBLOQUEADA" title="Calado / Knockout" description="Quitá un color (fondo blanco, negro, etc.) por tolerancia. Útil para calar logos y preparar DTF." badges={["Modo A local","Por color","PNG transparente"]}>
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field"><label>Imagen</label><input type="file" accept="image/*" onChange={e=>onFile(e.target.files?.[0])} /></div>
          <div className="field"><label>Color a quitar</label><div className="row"><input type="color" value={key} onChange={e=>setKey(e.target.value)} style={{width:60,height:42,padding:4}} /><input value={key} onChange={e=>setKey(e.target.value)} style={{flex:1}} /></div><div className="hint">Tip: usá blanco para fondos blancos, o elegí el color exacto.</div></div>
          <div className="field"><label>Tolerancia: {tol}</label><input type="range" min={0} max={100} value={tol} onChange={e=>setTol(+e.target.value)} /></div>
          <div className="field"><label>Suavizado de borde: {soft}</label><input type="range" min={0} max={60} value={soft} onChange={e=>setSoft(+e.target.value)} /></div>
          <div className="row">
            <button className="btn" onClick={() => { setKey('#ffffff'); setTol(35) }}>Preset fondo blanco</button>
            <button className="btn secondary" onClick={() => { setKey('#000000'); setTol(35) }}>Preset negro</button>
          </div>
          <div className="row" style={{marginTop:10}}>
            <button className="btn secondary" disabled={!out} onClick={()=>out&&downloadDataUrl(out, `${name}-calado.png`)}>Descargar PNG</button>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar</button>
          </div>
        </div>
        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">✂</div>Subí una imagen para calar un color.<div className="small muted" style={{marginTop:8}}>Ideal para fondos blancos o negros</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
    </div>
    </ToolShell>
  )
}
