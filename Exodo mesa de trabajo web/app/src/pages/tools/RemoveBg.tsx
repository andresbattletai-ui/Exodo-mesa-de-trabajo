import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { removeBackground } from '@imgly/background-removal'
import { downloadDataUrl, fileToDataUrl, loadImage } from '../../lib/image'
import { useStore } from '../../lib/store'
import { ToolShell } from '../../components/ToolShell'

type Model = 'isnet' | 'isnet_fp16' | 'isnet_quint8'
type BrushMode = 'off' | 'erase' | 'restore' | 'magicErase' | 'magicRestore'

function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)) }

function colorDist(r1:number,g1:number,b1:number,r2:number,g2:number,b2:number){
  const dr=r1-r2, dg=g1-g2, db=b1-b2
  return Math.sqrt(dr*dr+dg*dg+db*db)
}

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
  const [showMask, setShowMask] = useState(false)

  const [cutoff, setCutoff] = useState(10)
  const [edge, setEdge] = useState(18)
  const [dehalo, setDehalo] = useState(35)

  const [brushMode, setBrushMode] = useState<BrushMode>('off')
  const [brushSize, setBrushSize] = useState(40)
  const [magicTol, setMagicTol] = useState(28)
  const [minIsland, setMinIsland] = useState(20)
  const drawing = useRef(false)
  const lastPos = useRef<{x:number;y:number}|null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const maskRef = useRef<HTMLCanvasElement>(null)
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
      await renderRefined()
      setHasResult(true)
      setStatus('Listo. Si quedó fondo, usá "Quitar fondo por bordes" o el borrado mágico por clic.')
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
    const octx = oc.getContext('2d', { willReadFrequently: true })!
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
    syncMask()
  }

  function syncMask() {
    const c = canvasRef.current; const m = maskRef.current
    if (!c || !m) return
    m.width = c.width; m.height = c.height
    const mctx = m.getContext('2d')!
    const id = c.getContext('2d')!.getImageData(0,0,c.width,c.height)
    const d = id.data
    for (let i=0;i<d.length;i+=4){ const a=d[i+3]; d[i]=a; d[i+1]=a; d[i+2]=a; d[i+3]=255 }
    mctx.putImageData(id,0,0)
  }

  function getCanvasPos(e: ReactPointerEvent<HTMLCanvasElement>) {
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

  function magicEraseAt(px: number, py: number, mode: 'erase'|'restore') {
    const c = canvasRef.current; const orig = originalRef.current
    if (!c || !orig) return
    const w=c.width, h=c.height
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    const img = ctx.getImageData(0,0,w,h)
    const d = img.data
    const oc = document.createElement('canvas'); oc.width=w; oc.height=h
    const octx = oc.getContext('2d', { willReadFrequently: true })!
    octx.drawImage(orig,0,0,w,h)
    const od = octx.getImageData(0,0,w,h).data
    const sx = clamp(Math.round(px),0,w-1), sy = clamp(Math.round(py),0,h-1)
    const si = (sy*w+sx)*4
    // for erase use original color as seed (so it finds the background even if partially transparent)
    // for restore use original too
    const tr=od[si], tg=od[si+1], tb=od[si+2]
    const tol = magicTol * 2.55
    const stack = [sx,sy]
    const seen = new Uint8Array(w*h)
    let changed = 0
    while (stack.length) {
      const y = stack.pop() as number
      const x = stack.pop() as number
      if (x<0||y<0||x>=w||y>=h) continue
      const idx = y*w+x
      if (seen[idx]) continue
      seen[idx]=1
      const i = idx*4
      // compare against original pixel color; this catches background remnants
      const dist = colorDist(od[i],od[i+1],od[i+2],tr,tg,tb)
      if (dist > tol) continue
      // for erase also require it's currently visible or near-visible? no, erase anyway
      if (mode==='erase') {
        if (d[i+3] !== 0) changed++
        d[i+3] = 0
      } else {
        d[i]=od[i]; d[i+1]=od[i+1]; d[i+2]=od[i+2]; d[i+3]=255
        changed++
      }
      stack.push(x+1,y, x-1,y, x,y+1, x,y-1)
    }
    ctx.putImageData(img,0,0)
    syncMask()
    setStatus((mode==='erase' ? 'Área borrada. ' : 'Área restaurada. ') + `Pixeles afectados: ${changed}. Si queda resto, hacé clic en otra zona o subí tolerancia.`)
  }

  function removeBorderBackground() {
    const c = canvasRef.current; const orig = originalRef.current
    if (!c || !orig) return
    const w=c.width,h=c.height
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const oc=document.createElement('canvas'); oc.width=w; oc.height=h
    const octx=oc.getContext('2d',{willReadFrequently:true})!; octx.drawImage(orig,0,0,w,h)
    const od=octx.getImageData(0,0,w,h).data
    const tol = magicTol*2.55
    const seen=new Uint8Array(w*h)
    const qx:number[]=[]; const qy:number[]=[]; const qr:number[]=[]; const qg:number[]=[]; const qb:number[]=[]
    const enqueue=(x:number,y:number,r:number,g:number,b:number)=>{ if(x<0||y<0||x>=w||y>=h) return; const k=y*w+x; if(seen[k]) return; seen[k]=1; qx.push(x); qy.push(y); qr.push(r); qg.push(g); qb.push(b) }
    for(let x=0;x<w;x++){ let i=(0*w+x)*4; enqueue(x,0,od[i],od[i+1],od[i+2]); i=((h-1)*w+x)*4; enqueue(x,h-1,od[i],od[i+1],od[i+2]) }
    for(let y=0;y<h;y++){ let i=(y*w+0)*4; enqueue(0,y,od[i],od[i+1],od[i+2]); i=(y*w+(w-1))*4; enqueue(w-1,y,od[i],od[i+1],od[i+2]) }
    const c1=[od[0],od[1],od[2]], c2=[od[(w-1)*4],od[(w-1)*4+1],od[(w-1)*4+2]], c3=[od[((h-1)*w)*4],od[((h-1)*w)*4+1],od[((h-1)*w)*4+2]], c4=[od[((h-1)*w+w-1)*4],od[((h-1)*w+w-1)*4+1],od[((h-1)*w+w-1)*4+2]]
    for(let head=0; head<qx.length; head++){
      const x=qx[head], y=qy[head], r=qr[head], g=qg[head], b=qb[head]
      const i=(y*w+x)*4
      const dist = colorDist(od[i],od[i+1],od[i+2], r,g,b)
      const distCorner = Math.min(
        colorDist(od[i],od[i+1],od[i+2], c1[0],c1[1],c1[2]),
        colorDist(od[i],od[i+1],od[i+2], c2[0],c2[1],c2[2]),
        colorDist(od[i],od[i+1],od[i+2], c3[0],c3[1],c3[2]),
        colorDist(od[i],od[i+1],od[i+2], c4[0],c4[1],c4[2])
      )
      if (dist <= tol || distCorner <= tol*1.15) {
        d[i+3]=0
        enqueue(x+1,y,od[i],od[i+1],od[i+2]); enqueue(x-1,y,od[i],od[i+1],od[i+2]); enqueue(x,y+1,od[i],od[i+1],od[i+2]); enqueue(x,y-1,od[i],od[i+1],od[i+2])
      }
    }
    ctx.putImageData(img,0,0); syncMask(); setStatus('Fondo conectado a bordes eliminado. Si queda algo, usá "Borrado mágico" por clic en los restos.')
  }

  function removeSmallIslands() {
    const c=canvasRef.current; if(!c) return
    const w=c.width,h=c.height
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const seen=new Uint8Array(w*h)
    const minSize=Math.max(1, Math.round(minIsland*minIsland))
    const keep=new Uint8Array(w*h)
    const comps: number[][] = []
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        const idx=y*w+x; if(seen[idx]||d[idx*4+3]===0) continue
        const stack=[x,y]; const comp:number[]=[]; seen[idx]=1
        while(stack.length){ const cy=stack.pop() as number; const cx=stack.pop() as number; const ci=cy*w+cx; comp.push(ci)
          const nbs=[[cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]]
          for(const [nx,ny] of nbs){ if(nx<0||ny<0||nx>=w||ny>=h) continue; const ni=ny*w+nx; if(seen[ni]||d[ni*4+3]===0) continue; seen[ni]=1; stack.push(nx,ny) }
        }
        comps.push(comp)
      }
    }
    // keep largest component(s) and anything above minSize; remove tiny ones
    comps.sort((a,b)=>b.length-a.length)
    const largest = comps[0]?.length || 0
    for(const comp of comps){
      const isTiny = comp.length < minSize
      const isMuchSmallerThanLargest = largest>0 && comp.length < largest*0.01 && comp.length < 5000
      if (isTiny || isMuchSmallerThanLargest) {
        for(const ci of comp){ d[ci*4+3]=0 }
      }
    }
    ctx.putImageData(img,0,0); syncMask(); setStatus('Manchas pequeñas eliminadas.')
  }

  function expandContract(mode:'expand'|'contract', amount=1){
    const c=canvasRef.current; if(!c) return
    const w=c.width,h=c.height
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const out=new Uint8ClampedArray(d)
    const rad=Math.max(1,Math.round(amount))
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        let found = mode==='expand' ? false : true
        for(let dy=-rad; dy<=rad && (mode==='expand'?!found:found); dy++){
          for(let dx=-rad; dx<=rad; dx++){
            if(dx*dx+dy*dy>rad*rad) continue
            const nx=x+dx, ny=y+dy; if(nx<0||ny<0||nx>=w||ny>=h) continue
            const a=d[(ny*w+nx)*4+3]
            if(mode==='expand'){ if(a>10){ found=true; break } }
            else { if(a<=10){ found=false; break } }
          }
        }
        const i=(y*w+x)*4
        if(mode==='expand'){
          if(found && d[i+3]===0){
            // borrow nearest opaque pixel color? use original
            const orig=originalRef.current
            if(orig){
              // simple: set transparent pixel to original color but only alpha from neighbor (approx)
              // easier mark as opaque white-ish from original by sampling self
            }
            out[i+3]=255
          }
        } else {
          if(!found) out[i+3]=0
        }
      }
    }
    // for expand we need to fill color; simpler approach using canvas shadow/scale not precise. do morphological on alpha with original colors
    if(mode==='expand'){
      const oc=document.createElement('canvas'); oc.width=w; oc.height=h
      const octx=oc.getContext('2d',{willReadFrequently:true})!
      const orig=originalRef.current!
      octx.drawImage(orig,0,0,w,h)
      const od=octx.getImageData(0,0,w,h).data
      for(let y=0;y<h;y++) for(let x=0;x<w;x++){
        const i=(y*w+x)*4
        if(d[i+3]===0 && out[i+3]===255){ out[i]=od[i]; out[i+1]=od[i+1]; out[i+2]=od[i+2]; out[i+3]=255 }
      }
    }
    const outImg = new ImageData(out,w,h)
    ctx.putImageData(outImg,0,0); syncMask(); setStatus(mode==='expand'?'Borde expandido.':'Borde contraído (útil para quitar halo).')
  }

  function onPointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (brushMode === 'off') return
    if (brushMode === 'magicErase' || brushMode === 'magicRestore') {
      const p = getCanvasPos(e)
      magicEraseAt(p.x, p.y, brushMode==='magicErase'?'erase':'restore')
      return
    }
    drawing.current = true
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const p = getCanvasPos(e)
    lastPos.current = p
    paintAt(p.x, p.y)
  }
  function onPointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || brushMode === 'off' || brushMode==='magicErase' || brushMode==='magicRestore') return
    const p = getCanvasPos(e)
    const last = lastPos.current
    if (last) {
      const dx = p.x - last.x, dy = p.y - last.y
      const dist = Math.sqrt(dx*dx+dy*dy)
      const step = Math.max(2, (brushSize/4) * (canvasRef.current!.width / canvasRef.current!.getBoundingClientRect().width))
      for (let t = 0; t <= dist; t += step) {
        paintAt(last.x + (dx * t) / (dist || 1), last.y + (dy * t) / (dist || 1))
      }
      syncMask()
    }
    lastPos.current = p
  }
  function onPointerUp() { if(drawing.current) { drawing.current=false; lastPos.current=null; syncMask() } }

  function download() {
    const c = canvasRef.current
    if (!c || !hasResult) return
    downloadDataUrl(c.toDataURL('image/png'), `${name}-sin-fondo.png`)
  }
  function save() {
    const c = canvasRef.current
    if (!c || !hasResult) return
    const dataUrl = c.toDataURL('image/png')
    addDesign({ name: `${name}-sin-fondo.png`, dataUrl, width: c.width, height: c.height, dpi: 300 })
    setStatus('Guardado en Mis diseños (local).')
  }

  const can = useMemo(() => Boolean(src) && !busy, [src, busy])
  const active = (m:BrushMode) => brushMode===m

  return (
    <ToolShell
      eyebrow="HERRAMIENTA IA · DESBLOQUEADA"
      title="Quitar fondo"
      description="Eliminá el fondo y exportá PNG transparente. Combiná IA + borrado mágico por clic + limpieza por bordes para dejarlo perfecto."
      badges={["Modo A local","IA en navegador","PNG transparente"]}
    >
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Imagen y recorte IA</h3>
          <div className="field">
            <label>Imagen original</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          <div className="field">
            <label>Modelo IA</label>
            <select value={model} onChange={(e) => setModel(e.target.value as Model)}>
              <option value="isnet">IS-Net (mejor calidad, recomendado)</option>
              <option value="isnet_fp16">IS-Net FP16 (más rápido)</option>
              <option value="isnet_quint8">IS-Net liviano (PCs lentas)</option>
            </select>
          </div>
          <div className="row">
            <button className="btn" onClick={process} disabled={!can}>{busy ? 'Procesando…' : 'Quitar fondo (IA)'}</button>
            <button className="btn secondary" disabled={!hasResult} onClick={download}>Descargar PNG</button>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost" disabled={!hasResult} onClick={save}>Guardar en Mis diseños</button>
          </div>

          <div className="divider" />
          <h3>2. Quitar restos de fondo (lo más importante)</h3>
          <div className="field">
            <label>Tolerancia mágica: {magicTol}</label>
            <input type="range" min={5} max={120} value={magicTol} onChange={(e)=>setMagicTol(Number(e.target.value))} />
            <div className="hint">Más alto = borra más colores parecidos. Si borra de más, bajalo.</div>
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className="btn secondary" disabled={!hasResult} onClick={removeBorderBackground}>Quitar fondo por bordes</button>
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className={`btn ${active('magicErase')?'':'secondary'}`} disabled={!hasResult} onClick={()=>setBrushMode(m=>m==='magicErase'?'off':'magicErase')}>Borrado mágico (clic)</button>
            <button className={`btn ${active('magicRestore')?'':'secondary'}`} disabled={!hasResult} onClick={()=>setBrushMode(m=>m==='magicRestore'?'off':'magicRestore')}>Restaurar mágico</button>
          </div>
          <div className="hint" style={{marginBottom:10}}>{brushMode==='magicErase' ? 'Hacé clic sobre el fondo que quedó y se borrará toda el área conectada de color similar.' : brushMode==='magicRestore' ? 'Hacé clic para restaurar un área conectada del original.' : 'Usá "Quitar fondo por bordes" o activá "Borrado mágico" y hacé clic en el fondo que quedó.'}</div>

          <div className="row" style={{marginBottom:10}}>
            <button className="btn ghost" disabled={!hasResult} onClick={removeSmallIslands}>Eliminar manchas pequeñas</button>
            <button className="btn ghost" disabled={!hasResult} onClick={()=>expandContract('contract',1)}>Contraer borde</button>
            <button className="btn ghost" disabled={!hasResult} onClick={()=>expandContract('expand',1)}>Expandir borde</button>
          </div>
          <div className="field">
            <label>Tamaño mínimo de mancha: {minIsland}px</label>
            <input type="range" min={5} max={120} value={minIsland} onChange={(e)=>setMinIsland(Number(e.target.value))} />
          </div>

          <div className="divider" />
          <h3>3. Retoque manual fino</h3>
          <div className="row" style={{marginBottom:10}}>
            <button className={`btn ${active('erase')?'':'secondary'}`} onClick={()=>setBrushMode(m=>m==='erase'?'off':'erase')} disabled={!hasResult}>Borrador</button>
            <button className={`btn ${active('restore')?'':'secondary'}`} onClick={()=>setBrushMode(m=>m==='restore'?'off':'restore')} disabled={!hasResult}>Restaurar pincel</button>
          </div>
          <div className="field">
            <label>Tamaño pincel: {brushSize}px</label>
            <input type="range" min={5} max={180} value={brushSize} onChange={(e)=>setBrushSize(Number(e.target.value))} />
          </div>

          <div className="divider" />
          <h3>4. Refinado de bordes</h3>
          <div className="field">
            <label>Quitar fondo residual: {cutoff}</label>
            <input type="range" min={0} max={140} value={cutoff} onChange={(e) => { setCutoff(Number(e.target.value)); /* manual refine only before magic edits; keep simple */ }} />
          </div>
          <div className="field">
            <label>Suavidad de borde: {edge}</label>
            <input type="range" min={1} max={80} value={edge} onChange={(e) => setEdge(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Quitar halo/borde blanco: {dehalo}%</label>
            <input type="range" min={0} max={100} value={dehalo} onChange={(e) => setDehalo(Number(e.target.value))} />
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className="btn ghost" disabled={!hasResult || !cutoutRef.current} onClick={()=>{ void renderRefined(); setStatus('Bordes recalculados desde el recorte IA (esto reinicia retoques manuales).') }}>Recalcular bordes IA</button>
          </div>

          <div className="field row">
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={showBg} onChange={e=>setShowBg(e.target.checked)} /> Fondo de prueba</label>
            <input type="color" value={bgColor} onChange={e=>setBgColor(e.target.value)} style={{width:52,height:38,padding:4}} />
          </div>
          <div className="field row">
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={showMask} onChange={e=>setShowMask(e.target.checked)} /> Ver máscara</label>
          </div>

          {status && <div className="notice" style={{ marginTop: 14 }}>{status}</div>}
          {error && <div className="notice err" style={{ marginTop: 14 }}>{error}</div>}
          <div className="notice warn" style={{ marginTop: 14 }}>
            <b>Para quitar TODO el fondo:</b> 1) “Quitar fondo (IA)”, 2) “Quitar fondo por bordes”, 3) clic con “Borrado mágico” en restos, 4) “Eliminar manchas pequeñas”.
          </div>
        </div>

        <div className="workspace checker" style={{minHeight: 560, padding: 16}}>
          {!src && <div className="empty"><div className="empty-icon">✂</div>Subí una imagen para empezar.<div className="small muted" style={{marginTop:8}}>PNG transparente para DTF</div></div>}
          {src && !hasResult && <img className="preview" src={src} alt="original" />}

          <div style={{ display: hasResult ? 'grid' : 'none', gridTemplateColumns: '1fr 1fr', gap: 16, width: '100%', alignItems: 'start' }}>
            <div>
              <div className="small muted" style={{ marginBottom: 8 }}>Original</div>
              <div className="checker" style={{ padding: 10, borderRadius: 10 }}>{src && <img className="preview" src={src} alt="original" />}</div>
            </div>
            <div>
              <div className="small muted" style={{ marginBottom: 8 }}>{showMask ? 'Máscara (blanco = se conserva)' : 'Sin fondo (editable)'}</div>
              <div style={{ padding: 10, borderRadius: 10, background: showBg && !showMask ? bgColor : undefined }} className={showBg && !showMask ? '' : 'checker'}>
                <canvas
                  ref={canvasRef}
                  style={{ maxWidth: '100%', maxHeight: '68vh', display: showMask ? 'none' : 'block', cursor: brushMode==='off' ? 'default' : 'crosshair', touchAction: 'none' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                />
                <canvas ref={maskRef} style={{ maxWidth: '100%', maxHeight: '68vh', display: showMask ? 'block' : 'none' }} />
              </div>
            </div>
          </div>
          {!hasResult && <canvas ref={canvasRef} style={{ display: 'none' }} />}
        </div>
      </div>
    </ToolShell>
  )
}
