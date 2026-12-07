import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'

type Item = { id: string; name: string; img: HTMLImageElement; wCm: number; hCm: number; copies: number }

function cmToPx(cm: number, dpi: number) { return Math.round((cm / 2.54) * dpi) }

export default function Gangsheet() {
  const [items, setItems] = useState<Item[]>([])
  const [rollCm, setRollCm] = useState(58)
  const [gapCm, setGapCm] = useState(0.5)
  const [dpi, setDpi] = useState(300)
  const [out, setOut] = useState<string | null>(null)
  const [info, setInfo] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function addFiles(files: FileList | null) {
    if (!files) return
    const next: Item[] = []
    for (const file of Array.from(files)) {
      const r = await fileToImage(file)
      // default size: keep aspect, fit to 20cm width
      const wCm = 20
      const hCm = (r.height / r.width) * wCm
      next.push({ id: crypto.randomUUID(), name: file.name, img: r.img, wCm, hCm, copies: 1 })
    }
    setItems((p) => [...p, ...next])
  }

  function update(id: string, patch: Partial<Item>) { setItems((p)=>p.map(i=>i.id===id?{...i,...patch}:i)) }
  function remove(id: string) { setItems((p)=>p.filter(i=>i.id!==id)) }

  function build() {
    const W = cmToPx(rollCm, dpi)
    const gap = cmToPx(gapCm, dpi)
    // expand copies
    const pieces: {img:HTMLImageElement; w:number; h:number; name:string}[] = []
    for (const it of items) for (let c=0;c<Math.max(1,it.copies);c++) pieces.push({ img: it.img, w: cmToPx(it.wCm, dpi), h: cmToPx(it.hCm, dpi), name: it.name })
    // simple shelf packing (height desc)
    pieces.sort((a,b)=>b.h-a.h || b.w-a.w)
    const placed: {img:HTMLImageElement;x:number;y:number;w:number;h:number}[] = []
    let y = 0, rowH = 0, x = 0
    for (const p of pieces) {
      let pw = p.w, ph = p.h
      if (pw > W) { const s = W / pw; pw = W; ph = Math.round(ph * s) } // fit width
      if (x > 0 && x + pw > W) { y += rowH + gap; x = 0; rowH = 0 }
      if (x === 0 && pw > W) pw = W
      placed.push({ img: p.img, x, y, w: pw, h: ph })
      x += pw + gap
      rowH = Math.max(rowH, ph)
    }
    const H = Math.max(1, (placed.length ? (Math.max(...placed.map(p=>p.y+p.h)) + gap) : cmToPx(10, dpi)))
    const c = canvasRef.current!
    c.width = W; c.height = H
    const ctx = c.getContext('2d')!
    ctx.clearRect(0,0,W,H)
    for (const p of placed) ctx.drawImage(p.img, p.x, p.y, p.w, p.h)
    setOut(c.toDataURL('image/png'))
    const meters = (H / dpi) * 2.54 / 100
    const used = placed.reduce((s,p)=>s+p.w*p.h,0)
    const util = ((used / (W*H)) * 100).toFixed(1)
    setInfo(`Pliego: ${rollCm}cm x ${(H/dpi*2.54).toFixed(1)}cm · ${meters.toFixed(2)} m · ${placed.length} piezas · aprovechamiento ${util}% · ${dpi} DPI`)
  }

  useEffect(()=>{ if(items.length) build() }, [items, rollCm, gapCm, dpi]) // eslint-disable-line

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">HERRAMIENTA · DESBLOQUEADA</div>
        <h2>Armar pliego / Nesting (básico)</h2>
        <p>Acomodá varios diseños en un rollo (ancho de bobina) y exportá el pliego en PNG. Nesting básico por estantería (modo A). Para nesting irregular avanzado se puede añadir motor dedicado.</p>
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>Configuración</h3>
          <div className="field"><label>Diseños (múltiples)</label><input type="file" accept="image/*" multiple onChange={e=>addFiles(e.target.files)} /></div>
          <div className="field"><label>Ancho de bobina: {rollCm} cm</label><input type="range" min={20} max={120} value={rollCm} onChange={e=>setRollCm(+e.target.value)} /></div>
          <div className="field"><label>Separación: {gapCm} cm</label><input type="range" min={0} max={3} step={0.1} value={gapCm} onChange={e=>setGapCm(+e.target.value)} /></div>
          <div className="field"><label>DPI salida</label><select value={dpi} onChange={e=>setDpi(+e.target.value)}><option value={150}>150</option><option value={300}>300</option></select></div>
          <div className="row">
            <button className="btn" onClick={build} disabled={!items.length}>Armar pliego</button>
            <button className="btn secondary" disabled={!out} onClick={()=>out&&downloadDataUrl(out, `pliego-${rollCm}cm.png`)}>Descargar PNG</button>
          </div>
          {info && <div className="notice" style={{marginTop:14}}>{info}</div>}
          <div className="section-title">DISEÑOS</div>
          <div style={{display:'flex',flexDirection:'column',gap:8,maxHeight:300,overflow:'auto'}}>
            {items.map(it=> (
              <div key={it.id} className="layer-item">
                <div style={{flex:1}}>
                  <div style={{fontSize:12, marginBottom:4}}>{it.name.slice(0,22)}</div>
                  <div className="row">
                    <label className="small muted">Ancho cm <input type="number" value={it.wCm.toFixed(1)} onChange={e=>{const w=+e.target.value||1; update(it.id,{wCm:w, hCm:(it.img.height/it.img.width)*w})}} style={{width:78}}/></label>
                    <label className="small muted">Copias <input type="number" min={1} value={it.copies} onChange={e=>update(it.id,{copies:Math.max(1,+e.target.value||1)})} style={{width:64}}/></label>
                  </div>
                </div>
                <button className="btn ghost small" onClick={()=>remove(it.id)}>X</button>
              </div>
            ))}
            {!items.length && <div className="muted small">Sin diseños. Subí uno o varios.</div>}
          </div>
        </div>
        <div className="workspace checker" style={{alignItems:'flex-start', justifyContent:'flex-start'}}>
          {!out && <div className="empty" style={{margin:'auto'}}>Subí diseños y armá el pliego.</div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', display: out ? 'block' : 'none', background:'transparent' }} />
        </div>
      </div>
    </div>
  )
}
