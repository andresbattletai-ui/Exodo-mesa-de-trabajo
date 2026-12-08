import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { removeBackground } from '@imgly/background-removal'
import { downloadDataUrl, fileToDataUrl, loadImage } from '../../lib/image'
import { useStore } from '../../lib/store'
import { ToolShell } from '../../components/ToolShell'

type Model = 'isnet' | 'isnet_fp16' | 'isnet_quint8' | 'rmbg'
type BrushMode = 'off' | 'erase' | 'restore' | 'magicErase' | 'magicRestore' | 'pickColor'

function clamp(v: number, min: number, max: number) { return Math.max(min, Math.min(max, v)) }
function colorDist(r1:number,g1:number,b1:number,r2:number,g2:number,b2:number){
  const dr=r1-r2, dg=g1-g2, db=b1-b2
  return Math.sqrt(dr*dr+dg*dg+db*db)
}
function rgbToHex(r:number,g:number,b:number){
  return '#' + [r,g,b].map(v=>v.toString(16).padStart(2,'0')).join('')
}
function hexToRgb(hex: string) {
  const m = hex.replace('#', '')
  const full = m.length === 3 ? m.split('').map(x=>x+x).join('') : m
  const n = parseInt(full || 'ffffff', 16)
  return { r: (n>>16)&255, g: (n>>8)&255, b: n&255 }
}

export default function RemoveBg() {
  const addDesign = useStore((s) => s.addDesign)
  const [src, setSrc] = useState<string | null>(null)
  const [hasResult, setHasResult] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('diseno')
  const [model, setModel] = useState<Model>('rmbg')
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
  const [pickColor, setPickColor] = useState('#ffffff')
  const [zoom, setZoom] = useState(1)

  const [history, setHistory] = useState<string[]>([])
  const [histIndex, setHistIndex] = useState(-1)
  const historyRef = useRef<string[]>([])
  const histIndexRef = useRef(-1)

  function commitHistory(nextHistory: string[], nextIndex: number) {
    historyRef.current = nextHistory
    histIndexRef.current = nextIndex
    setHistory(nextHistory)
    setHistIndex(nextIndex)
  }

  const drawing = useRef(false)
  const lastPos = useRef<{x:number;y:number}|null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const maskRef = useRef<HTMLCanvasElement>(null)
  const originalRef = useRef<HTMLImageElement | null>(null)
  const cutoutRef = useRef<HTMLImageElement | null>(null)
  const hasResultRef = useRef(false)

  async function onFile(file?: File) {
    if (!file) return
    setError(null); setHasResult(false); setBrushMode('off')
    setHistory([]); setHistIndex(-1)
    setName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
    const dataUrl = await fileToDataUrl(file)
    setSrc(dataUrl)
    originalRef.current = await loadImage(dataUrl)
  }

  function ensureCanvasFromOriginal() {
    const orig = originalRef.current
    const c = canvasRef.current
    if (!orig || !c) return false
    const needsInit = !hasResultRef.current || c.width !== orig.naturalWidth || c.height !== orig.naturalHeight
    if (needsInit) {
      c.width = orig.naturalWidth
      c.height = orig.naturalHeight
      const ctx = c.getContext('2d')!
      ctx.clearRect(0,0,c.width,c.height)
      ctx.drawImage(orig,0,0)
      hasResultRef.current = true
      setHasResult(true)
      const url = c.toDataURL('image/png')
      commitHistory([url], 0)
      syncMask()
    }
    return true
  }


  function pushHistory() {
    const c = canvasRef.current
    if (!c) return
    const url = c.toDataURL('image/png')
    const next = historyRef.current.slice(0, histIndexRef.current + 1)
    next.push(url)
    const trimmed = next.length > 20 ? next.slice(next.length - 20) : next
    commitHistory(trimmed, trimmed.length - 1)
  }

  async function restoreHistory(index: number) {
    const url = historyRef.current[index]
    const c = canvasRef.current
    if (!url || !c) return
    const img = await loadImage(url)
    const ctx = c.getContext('2d')!
    c.width = img.naturalWidth; c.height = img.naturalHeight
    ctx.clearRect(0,0,c.width,c.height)
    ctx.drawImage(img,0,0)
    histIndexRef.current = index
    setHistIndex(index)
    syncMask()
  }

  async function undo() { if (histIndexRef.current > 0) await restoreHistory(histIndexRef.current - 1) }
  async function redo() { if (histIndexRef.current < historyRef.current.length - 1) await restoreHistory(histIndexRef.current + 1) }

  async function process() {
    if (!src) return
    setBusy(true); setError(null); setStatus('Cargando modelo y removiendo fondo (la primera vez puede tardar)...')
    try {
      if (model === 'rmbg') {
        setStatus('Cargando modelo RMBG-1.4 (primera vez puede tardar)...')
        // @ts-ignore - dynamic CDN import
        const mod: any = await import(/* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1')
        const { AutoModel, AutoProcessor, RawImage, env } = mod
        env.allowLocalModels = false
        setStatus('Descargando/procesando RMBG-1.4...')
        const modelId = 'briaai/RMBG-1.4'
        const processor = await AutoProcessor.from_pretrained(modelId)
        const segmentationModel = await AutoModel.from_pretrained(modelId, { config: { model_type: 'custom' } } as any)
        const image = await RawImage.fromURL(src)
        const { pixel_values } = await processor(image)
        const { output } = await segmentationModel({ input: pixel_values })
        // output is mask tensor; resize to original
        const mask = await RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(image.width, image.height)
        const orig = originalRef.current || await loadImage(src)
        const c = document.createElement('canvas')
        c.width = orig.naturalWidth; c.height = orig.naturalHeight
        const ctx = c.getContext('2d')!
        ctx.drawImage(orig, 0, 0)
        const id = ctx.getImageData(0,0,c.width,c.height)
        const d = id.data
        const md = mask.data as any
        // mask may be 1 channel
        for (let i=0, p=0; i<d.length; i+=4, p++) {
          const a = md.length === d.length ? md[i+3] : (md.length === d.length/4 ? md[p] : md[p* (md.length/(d.length/4)) | 0])
          d[i+3] = typeof a === 'number' ? a : 0
        }
        ctx.putImageData(id,0,0)
        const rawUrl = c.toDataURL('image/png')
        cutoutRef.current = await loadImage(rawUrl)
      } else {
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
      }
      await renderRefined(true)
      setHasResult(true)
      hasResultRef.current = true
      setStatus('Listo. Si quedó fondo, usá "Quitar fondo por bordes", "Borrado mágico" o "Borrar color global".')
    } catch (e: unknown) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'No se pudo procesar la imagen. Probá otro modelo o una imagen más liviana.')
      setStatus('')
    } finally {
      setBusy(false)
    }
  }

  async function renderRefined(resetHist = false) {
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
    if (resetHist) {
      const url = c.toDataURL('image/png')
      commitHistory([url], 0)
      hasResultRef.current = true
    }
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

  function sampleColorAt(px:number, py:number) {
    const orig = originalRef.current
    if (!orig) return
    const w=orig.naturalWidth, h=orig.naturalHeight
    const oc=document.createElement('canvas'); oc.width=w; oc.height=h
    const octx=oc.getContext('2d', {willReadFrequently:true})!
    octx.drawImage(orig,0,0,w,h)
    const x=clamp(Math.round(px),0,w-1), y=clamp(Math.round(py),0,h-1)
    const d=octx.getImageData(x,y,1,1).data
    const hex = rgbToHex(d[0],d[1],d[2])
    setPickColor(hex)
    setStatus(`Color seleccionado: ${hex}. Ahora podés usar "Borrar color global" o "Borrado mágico".`)
  }

  function magicEraseAt(px: number, py: number, mode: 'erase'|'restore') {
    if (!ensureCanvasFromOriginal()) return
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
    const tr=od[si], tg=od[si+1], tb=od[si+2]
    setPickColor(rgbToHex(tr,tg,tb))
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
      const dist = colorDist(od[i],od[i+1],od[i+2],tr,tg,tb)
      if (dist > tol) continue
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
    pushHistory()
    setStatus((mode==='erase' ? 'Área borrada. ' : 'Área restaurada. ') + `Pixeles afectados: ${changed}.`)
  }

  function autoRemoveSolidBg(kind: 'white'|'black'|'auto', mode: 'global'|'connected' = 'global') {
    if (!ensureCanvasFromOriginal()) return
    const orig = originalRef.current
    if (!orig) return
    const w=orig.naturalWidth, h=orig.naturalHeight
    const oc=document.createElement('canvas'); oc.width=w; oc.height=h
    const octx=oc.getContext('2d',{willReadFrequently:true})!; octx.drawImage(orig,0,0,w,h)
    const od=octx.getImageData(0,0,w,h).data
    let r=255,g=255,b=255
    if (kind==='black') { r=0; g=0; b=0 }
    if (kind==='auto') {
      let rs=0,gs=0,bs=0,n=0
      const sample=(i:number)=>{ rs+=od[i]; gs+=od[i+1]; bs+=od[i+2]; n++ }
      for(let x=0;x<w;x++){ sample((0*w+x)*4); sample(((h-1)*w+x)*4) }
      for(let y=0;y<h;y++){ sample((y*w+0)*4); sample((y*w+(w-1))*4) }
      r=Math.round(rs/n); g=Math.round(gs/n); b=Math.round(bs/n)
    }
    setPickColor(rgbToHex(r,g,b))
    const c = canvasRef.current; if (!c) return
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const tol = magicTol * 2.55
    let changed=0

    if (mode === 'connected') {
      const seen=new Uint8Array(w*h)
      const qx:number[]=[]; const qy:number[]=[]; const qr:number[]=[]; const qg:number[]=[]; const qb:number[]=[]
      const enqueue=(x:number,y:number,rr:number,gg:number,bb:number)=>{ if(x<0||y<0||x>=w||y>=h) return; const k=y*w+x; if(seen[k]) return; seen[k]=1; qx.push(x); qy.push(y); qr.push(rr); qg.push(gg); qb.push(bb) }
      for(let x=0;x<w;x++){ let i=(0*w+x)*4; enqueue(x,0,od[i],od[i+1],od[i+2]); i=((h-1)*w+x)*4; enqueue(x,h-1,od[i],od[i+1],od[i+2]) }
      for(let y=0;y<h;y++){ let i=(y*w+0)*4; enqueue(0,y,od[i],od[i+1],od[i+2]); i=(y*w+(w-1))*4; enqueue(w-1,y,od[i],od[i+1],od[i+2]) }
      for(let head=0; head<qx.length; head++){
        const x=qx[head], y=qy[head], rr=qr[head], gg=qg[head], bb=qb[head]
        const i=(y*w+x)*4
        const distLocal = colorDist(od[i],od[i+1],od[i+2], rr,gg,bb)
        const distTarget = colorDist(od[i],od[i+1],od[i+2], r,g,b)
        if (distLocal <= tol || distTarget <= tol) {
          if (d[i+3]!==0) changed++
          d[i+3]=0
          enqueue(x+1,y,od[i],od[i+1],od[i+2]); enqueue(x-1,y,od[i],od[i+1],od[i+2]); enqueue(x,y+1,od[i],od[i+1],od[i+2]); enqueue(x,y-1,od[i],od[i+1],od[i+2])
        }
      }
    } else {
      // GLOBAL: remove every pixel close to target bg color (best for solid white/black backgrounds)
      for(let i=0;i<d.length;i+=4){
        const dist = colorDist(od[i],od[i+1],od[i+2], r,g,b)
        if (dist <= tol && d[i+3] !== 0) { d[i+3]=0; changed++ }
      }
      // second pass: remove near-white/near-black remnants by luminance when target is pure white/black
      if (kind === 'white' || (kind==='auto' && r>230 && g>230 && b>230)) {
        const lumTol = Math.max(tol, 35)
        for(let i=0;i<d.length;i+=4){
          if (d[i+3]===0) continue
          const lum = (od[i]+od[i+1]+od[i+2])/3
          const maxC = Math.max(od[i],od[i+1],od[i+2])
          const minC = Math.min(od[i],od[i+1],od[i+2])
          const neutral = (maxC-minC) < 35
          if (neutral && lum >= 255 - lumTol) { d[i+3]=0; changed++ }
        }
      }
      if (kind === 'black' || (kind==='auto' && r<30 && g<30 && b<30)) {
        const lumTol = Math.max(tol, 35)
        for(let i=0;i<d.length;i+=4){
          if (d[i+3]===0) continue
          const lum = (od[i]+od[i+1]+od[i+2])/3
          const maxC = Math.max(od[i],od[i+1],od[i+2])
          const minC = Math.min(od[i],od[i+1],od[i+2])
          const neutral = (maxC-minC) < 35
          if (neutral && lum <= lumTol) { d[i+3]=0; changed++ }
        }
      }
    }

    ctx.putImageData(img,0,0); syncMask(); pushHistory()
    setStatus(`Fondo ${kind==='auto' ? `detectado (${rgbToHex(r,g,b)})` : kind==='white'?'blanco':'negro'} eliminado en modo ${mode==='global'?'GLOBAL':'conectado'} (${changed} px). Si borró de más, usá Deshacer y baja tolerancia o usa modo conectado.`)
  }

  function eraseGlobalColor() {
    if (!ensureCanvasFromOriginal()) return
    const c = canvasRef.current; const orig = originalRef.current
    if (!c || !orig) return
    const w=c.width,h=c.height
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const oc=document.createElement('canvas'); oc.width=w; oc.height=h
    const octx=oc.getContext('2d',{willReadFrequently:true})!; octx.drawImage(orig,0,0,w,h)
    const od=octx.getImageData(0,0,w,h).data
    const {r,g,b} = hexToRgb(pickColor)
    const tol = magicTol * 2.55
    let changed=0
    for(let i=0;i<d.length;i+=4){
      const dist = colorDist(od[i],od[i+1],od[i+2], r,g,b)
      if (dist <= tol && d[i+3] !== 0) { d[i+3]=0; changed++ }
    }
    ctx.putImageData(img,0,0); syncMask(); pushHistory()
    setStatus(`Color ${pickColor} borrado globalmente. Pixeles afectados: ${changed}.`)
  }

  function removeBorderBackground() {
    if (!ensureCanvasFromOriginal()) return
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
    let changed=0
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
        if (d[i+3]!==0) changed++
        d[i+3]=0
        enqueue(x+1,y,od[i],od[i+1],od[i+2]); enqueue(x-1,y,od[i],od[i+1],od[i+2]); enqueue(x,y+1,od[i],od[i+1],od[i+2]); enqueue(x,y-1,od[i],od[i+1],od[i+2])
      }
    }
    ctx.putImageData(img,0,0); syncMask(); pushHistory()
    setStatus(`Fondo conectado a bordes eliminado (${changed} px). Si queda algo, usá "Borrado mágico" o "Borrar color global".`)
  }

  function removeSmallIslands() {
    if (!ensureCanvasFromOriginal()) return
    const c=canvasRef.current; if(!c) return
    const w=c.width,h=c.height
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const seen=new Uint8Array(w*h)
    const minSize=Math.max(1, Math.round(minIsland*minIsland))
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
    comps.sort((a,b)=>b.length-a.length)
    const largest = comps[0]?.length || 0
    let removed=0
    for(const comp of comps){
      const isTiny = comp.length < minSize
      const isMuchSmallerThanLargest = largest>0 && comp.length < largest*0.01 && comp.length < 5000
      if (isTiny || isMuchSmallerThanLargest) {
        for(const ci of comp){ d[ci*4+3]=0; removed++ }
      }
    }
    ctx.putImageData(img,0,0); syncMask(); pushHistory()
    setStatus(`Manchas pequeñas eliminadas (${removed} px).`)
  }

  function expandContract(mode:'expand'|'contract', amount=1){
    if (!ensureCanvasFromOriginal()) return
    const c=canvasRef.current; const orig=originalRef.current
    if(!c || !orig) return
    const w=c.width,h=c.height
    const ctx=c.getContext('2d',{willReadFrequently:true})!
    const img=ctx.getImageData(0,0,w,h); const d=img.data
    const out=new Uint8ClampedArray(d)
    const rad=Math.max(1,Math.round(amount))
    for(let y=0;y<h;y++){
      for(let x=0;x<w;x++){
        let foundOpaque = false
        let allOpaque = true
        for(let dy=-rad; dy<=rad; dy++){
          for(let dx=-rad; dx<=rad; dx++){
            if(dx*dx+dy*dy>rad*rad) continue
            const nx=x+dx, ny=y+dy; if(nx<0||ny<0||nx>=w||ny>=h) { allOpaque=false; continue }
            const a=d[(ny*w+nx)*4+3]
            if(a>10) foundOpaque=true; else allOpaque=false
          }
        }
        const i=(y*w+x)*4
        if(mode==='expand'){
          if(foundOpaque && d[i+3]===0) out[i+3]=255
        } else {
          if(!allOpaque) out[i+3]=0
        }
      }
    }
    if(mode==='expand'){
      const oc=document.createElement('canvas'); oc.width=w; oc.height=h
      const octx=oc.getContext('2d',{willReadFrequently:true})!
      octx.drawImage(orig,0,0,w,h)
      const od=octx.getImageData(0,0,w,h).data
      for(let y=0;y<h;y++) for(let x=0;x<w;x++){
        const i=(y*w+x)*4
        if(d[i+3]===0 && out[i+3]===255){ out[i]=od[i]; out[i+1]=od[i+1]; out[i+2]=od[i+2]; out[i+3]=255 }
      }
    }
    const outImg = new ImageData(out,w,h)
    ctx.putImageData(outImg,0,0); syncMask(); pushHistory()
    setStatus(mode==='expand'?'Borde expandido.':'Borde contraído (útil para quitar halo).')
  }

  function onPointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (brushMode === 'off') return
    const p = getCanvasPos(e)
    if (brushMode === 'pickColor') { sampleColorAt(p.x, p.y); return }
    if (brushMode === 'magicErase' || brushMode === 'magicRestore') {
      magicEraseAt(p.x, p.y, brushMode==='magicErase'?'erase':'restore')
      return
    }
    drawing.current = true
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    lastPos.current = p
    paintAt(p.x, p.y)
  }
  function onPointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || brushMode === 'off' || brushMode==='magicErase' || brushMode==='magicRestore' || brushMode==='pickColor') return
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
  function onPointerUp() {
    if(drawing.current) { drawing.current=false; lastPos.current=null; syncMask(); pushHistory() }
  }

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
      description="Eliminá el fondo y exportá PNG transparente. Para fondos blancos o negros usá el modo TOTAL (el más preciso). Para fondos complejos, usá IA + limpieza."
      badges={["Fondo blanco/negro TOTAL","IA local","PNG transparente"]}
    >
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Imagen</h3>
          <div className="field">
            <label>Imagen original</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          <div className="row">
            <button className="btn secondary" disabled={!hasResult} onClick={download}>Descargar PNG</button>
            <button className="btn ghost" disabled={!hasResult} onClick={save}>Guardar en Mis diseños</button>
          </div>

          <div className="divider" />
          <h3>2. Quitar fondo blanco/negro (rápido)</h3>
          <div className="row" style={{marginBottom:10}}>
            <button className="btn" disabled={!src} onClick={()=>autoRemoveSolidBg('white','global')}>Fondo blanco (TOTAL)</button>
            <button className="btn secondary" disabled={!src} onClick={()=>autoRemoveSolidBg('black','global')}>Fondo negro (TOTAL)</button>
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className="btn ghost" disabled={!src} onClick={()=>autoRemoveSolidBg('white','connected')}>Blanco (solo conectado)</button>
            <button className="btn ghost" disabled={!src} onClick={()=>autoRemoveSolidBg('black','connected')}>Negro (solo conectado)</button>
            <button className="btn ghost" disabled={!src} onClick={()=>autoRemoveSolidBg('auto','global')}>Auto</button>
          </div>
          <div className="notice" style={{marginBottom:12}}>Para archivos con fondo blanco/negro: usá <b>TOTAL</b>. Si el diseño tiene blanco/negro adentro que no querés borrar, usá <b>solo conectado</b> o baja tolerancia.</div>

          <div className="divider" />
          <h3>3. Limpieza fina (si queda algo)</h3>
          <div className="field">
            <label>Tolerancia (color): {magicTol}</label>
            <input type="range" min={5} max={160} value={magicTol} onChange={(e)=>setMagicTol(Number(e.target.value))} />
            <div className="hint">Más alto = selecciona más colores parecidos. Para fondos blancos casi puros usá 20–45. Si borra de más, bajalo.</div>
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className="btn secondary" disabled={!src} onClick={removeBorderBackground}>Quitar fondo por bordes</button>
          </div>

          <div className="field">
            <label>Color objetivo (cuentagotas)</label>
            <div className="row">
              <input type="color" value={pickColor} onChange={e=>setPickColor(e.target.value)} style={{width:52,height:40,padding:4}} />
              <input value={pickColor} onChange={e=>setPickColor(e.target.value)} style={{flex:1}} />
              <button className={`btn ${active('pickColor')?'':'secondary'}`} disabled={!src} onClick={()=>setBrushMode(m=>m==='pickColor'?'off':'pickColor')}>Cuentagotas</button>
            </div>
            <div className="hint">{brushMode==='pickColor' ? 'Hacé clic en la imagen para tomar el color de fondo.' : 'Tomá el color del fondo o escribilo manualmente.'}</div>
          </div>

          <div className="row" style={{marginBottom:10}}>
            <button className="btn secondary" disabled={!src} onClick={eraseGlobalColor}>Borrar color global</button>
            <button className={`btn ${active('magicErase')?'':'secondary'}`} disabled={!src} onClick={()=>setBrushMode(m=>m==='magicErase'?'off':'magicErase')}>Borrado mágico (clic)</button>
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className={`btn ${active('magicRestore')?'':'secondary'}`} disabled={!src} onClick={()=>setBrushMode(m=>m==='magicRestore'?'off':'magicRestore')}>Restaurar mágico</button>
            <button className="btn ghost" disabled={!src} onClick={removeSmallIslands}>Eliminar manchas</button>
          </div>
          <div className="field">
            <label>Tamaño mínimo de mancha: {minIsland}px</label>
            <input type="range" min={5} max={150} value={minIsland} onChange={(e)=>setMinIsland(Number(e.target.value))} />
          </div>

          <div className="divider" />
          <h3>4. Retoque manual fino</h3>
          <div className="row" style={{marginBottom:10}}>
            <button className={`btn ${active('erase')?'':'secondary'}`} onClick={()=>setBrushMode(m=>m==='erase'?'off':'erase')} disabled={!src}>Borrador</button>
            <button className={`btn ${active('restore')?'':'secondary'}`} onClick={()=>setBrushMode(m=>m==='restore'?'off':'restore')} disabled={!src}>Restaurar</button>
            <button className="btn ghost" disabled={!src} onClick={()=>expandContract('contract',1)}>Contraer</button>
            <button className="btn ghost" disabled={!src} onClick={()=>expandContract('expand',1)}>Expandir</button>
          </div>
          <div className="field">
            <label>Tamaño pincel: {brushSize}px</label>
            <input type="range" min={5} max={180} value={brushSize} onChange={(e)=>setBrushSize(Number(e.target.value))} />
          </div>

          <div className="divider" />
          <h3>5. IA (solo para fondos complejos)</h3>
          <div className="field">
            <label>Modelo IA</label>
            <select value={model} onChange={(e) => setModel(e.target.value as Model)}>
              <option value="rmbg">RMBG-1.4 (nuevo, recomendado para recorte)</option>
              <option value="isnet">IS-Net (calidad)</option>
              <option value="isnet_fp16">IS-Net FP16 (más rápido)</option>
              <option value="isnet_quint8">IS-Net liviano</option>
            </select>
            <div className="hint">RMBG-1.4 se descarga la primera vez (gratis, en navegador). Para fondos blanco/negro usá mejor el modo TOTAL.</div>
          </div>
          <div className="row" style={{marginBottom:10}}>
            <button className="btn secondary" onClick={process} disabled={!can}>{busy ? 'Procesando…' : 'Quitar fondo con IA'}</button>
            <button className="btn ghost" disabled={!hasResult || !cutoutRef.current} onClick={()=>{ void renderRefined(true); setStatus('Bordes recalculados desde IA (reinicia retoques manuales).') }}>Recalcular bordes IA</button>
          </div>
          <div className="field">
            <label>Quitar fondo residual (alpha): {cutoff}</label>
            <input type="range" min={0} max={140} value={cutoff} onChange={(e) => setCutoff(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Suavidad de borde: {edge}</label>
            <input type="range" min={1} max={80} value={edge} onChange={(e) => setEdge(Number(e.target.value))} />
          </div>
          <div className="field">
            <label>Quitar halo: {dehalo}%</label>
            <input type="range" min={0} max={100} value={dehalo} onChange={(e) => setDehalo(Number(e.target.value))} />
          </div>

          <div className="row" style={{marginBottom:10}}>
            <button className="btn ghost" disabled={histIndex<=0} onClick={undo}>Deshacer</button>
            <button className="btn ghost" disabled={histIndex<0 || histIndex>=history.length-1} onClick={redo}>Rehacer</button>
            <span className="small muted">Historial: {histIndex>=0 ? histIndex+1 : 0}/{history.length}</span>
          </div>

          <div className="field">
            <label>Zoom: {Math.round(zoom*100)}%</label>
            <input type="range" min={25} max={300} value={Math.round(zoom*100)} onChange={(e)=>setZoom(Number(e.target.value)/100)} />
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
            <b>Fondo blanco/negro (caso común):</b> 1) clic en “Quitar fondo blanco/negro” 2) si queda algo, subí tolerancia y repetí 3) “Borrar color global” / “Borrado mágico” para restos 4) “Eliminar manchas”. <br/><b>Fondos complejos:</b> usá primero “Quitar fondo (IA)”. 
          </div>
        </div>

        <div className="workspace checker" style={{minHeight: 560, padding: 16, overflow:'auto', alignItems: hasResult ? 'flex-start':'center', justifyContent: hasResult ? 'flex-start':'center'}}>
          {!src && <div className="empty"><div className="empty-icon">✂</div>Subí una imagen para empezar.<div className="small muted" style={{marginTop:8}}>PNG transparente para DTF</div></div>}
          {src && !hasResult && <img className="preview" src={src} alt="original" />}

          <div style={{ display: hasResult ? 'grid' : 'none', gridTemplateColumns: zoom > 1.2 ? '1fr' : '1fr 1fr', gap: 16, width: '100%', alignItems: 'start' }}>
            <div style={{minWidth:0}}>
              <div className="small muted" style={{ marginBottom: 8 }}>Original</div>
              <div className="checker" style={{ padding: 10, borderRadius: 10, overflow:'auto' }}>
                {src && <img src={src} alt="original" style={{maxWidth: zoom===1 ? '100%' : 'none', width: zoom===1 ? undefined : `${zoom*100}%`, display:'block'}} />}
              </div>
            </div>
            <div style={{minWidth:0}}>
              <div className="small muted" style={{ marginBottom: 8 }}>{showMask ? 'Máscara (blanco = se conserva)' : 'Sin fondo (editable)'}</div>
              <div style={{ padding: 10, borderRadius: 10, background: showBg && !showMask ? bgColor : undefined, overflow:'auto' }} className={showBg && !showMask ? '' : 'checker'}>
                <canvas
                  ref={canvasRef}
                  style={{ maxWidth: zoom===1 ? '100%' : 'none', width: zoom===1 ? undefined : `${(canvasRef.current?.width || 1) * zoom}px`, maxHeight: zoom===1 ? '68vh' : 'none', display: showMask ? 'none' : 'block', cursor: brushMode==='off' ? 'default' : 'crosshair', touchAction: 'none' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                />
                <canvas ref={maskRef} style={{ maxWidth: zoom===1 ? '100%' : 'none', width: zoom===1 ? undefined : `${(maskRef.current?.width || 1) * zoom}px`, maxHeight: zoom===1 ? '68vh' : 'none', display: showMask ? 'block' : 'none' }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </ToolShell>
  )
}
