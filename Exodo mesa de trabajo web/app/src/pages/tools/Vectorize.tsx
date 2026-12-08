import { useEffect, useRef, useState } from 'react'
import { fileToImage } from '../../lib/image'

function traceBitmap(img: HTMLImageElement, threshold: number, simplify: number, invert: boolean) {
  const w = img.naturalWidth, h = img.naturalHeight
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const { data } = ctx.getImageData(0,0,w,h)
  const on = (x:number,y:number)=> {
    if (x<0||y<0||x>=w||y>=h) return false
    const i=(y*w+x)*4; const lum = (data[i]*0.299 + data[i+1]*0.587 + data[i+2]*0.114)
    const a = data[i+3]
    if (a < 20) return false
    return invert ? lum > threshold : lum < threshold
  }
  const visited = new Uint8Array(w*h)
  const rects: {x:number;y:number;rw:number;rh:number}[] = []
  const step = Math.max(1, Math.round(simplify))
  for (let y=0;y<h;y+=step){
    for (let x=0;x<w;x+=step){
      const idx = y*w+x
      if (visited[idx] || !on(x,y)) continue
      let rw = step; while (x+rw < w && on(x+rw,y) && !visited[y*w+x+rw]) rw+=step
      let rh = step; let ok=true
      while (y+rh < h && ok) {
        for (let xx=x; xx<x+rw; xx+=step){ if(!on(xx,y+rh) || visited[(y+rh)*w+xx]) { ok=false; break } }
        if (ok) rh+=step
      }
      for (let yy=y; yy<y+rh; yy+=step) for (let xx=x; xx<x+rw; xx+=step) visited[yy*w+xx]=1
      rects.push({x,y,rw,rh})
    }
  }
  const merged: typeof rects = []
  for (const r of rects) {
    const last = merged[merged.length-1]
    if (last && last.y===r.y && last.rh===r.rh && last.x+last.rw===r.x) last.rw += r.rw
    else merged.push({...r})
  }
  const path = merged.map(r=>`M${r.x} ${r.y}h${r.rw}v${r.rh}h-${r.rw}z`).join(' ')
  const fill = invert ? '#ffffff' : '#111111'
  const bg = invert ? '<rect width="100%" height="100%" fill="#111"/>' : ''
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg}<path fill="${fill}" d="${path}"/></svg>`, count: merged.length, w, h }
}

export default function Vectorize() {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [threshold, setThreshold] = useState(160)
  const [simplify, setSimplify] = useState(2)
  const [invert, setInvert] = useState(false)
  const [svg, setSvg] = useState<string>('')
  const [count, setCount] = useState(0)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File){ if(!file) return; const r = await fileToImage(file); setImg(r.img); setName(file.name.replace(/\.[^.]+$/,'')||'diseno') }
  useEffect(()=>{ if(img) render() }, [img, threshold, simplify, invert]) // eslint-disable-line

  function render(){
    if(!img) return
    const r = traceBitmap(img, threshold, simplify, invert)
    setSvg(r.svg); setCount(r.count)
    const c = canvasRef.current!
    c.width = r.w; c.height = r.h
    const ctx = c.getContext('2d')!
    const blob = new Blob([r.svg], {type:'image/svg+xml'})
    const url = URL.createObjectURL(blob)
    const im = new Image()
    im.onload = ()=>{ ctx.clearRect(0,0,c.width,c.height); ctx.drawImage(im,0,0); URL.revokeObjectURL(url) }
    im.src = url
  }

  function download(){
    const blob = new Blob([svg], {type:'image/svg+xml'})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name}.svg`
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),1000)
  }

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">HERRAMIENTA · DESBLOQUEADA</div>
        <h2>Vectorizar</h2>
        <p>Convierte una imagen a SVG (trazado básico sin dependencias). Ideal para logos simples/blanco y negro. Para trazado pro (color) se puede conectar vtracer/imagetracer en modo B.</p>
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field"><label>Imagen</label><input type="file" accept="image/*" onChange={e=>onFile(e.target.files?.[0])} /></div>
          <div className="field"><label>Umbral (oscuridad): {threshold}</label><input type="range" min={20} max={240} value={threshold} onChange={e=>setThreshold(+e.target.value)} /></div>
          <div className="field"><label>Simplificación: {simplify}px</label><input type="range" min={1} max={8} value={simplify} onChange={e=>setSimplify(+e.target.value)} /></div>
          <div className="field row">
            <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={invert} onChange={e=>setInvert(e.target.checked)} /> Invertir (objeto claro / fondo oscuro)</label>
          </div>
          <div className="row">
            <button className="btn secondary" disabled={!svg} onClick={download}>Descargar SVG</button>
          </div>
          {svg && <div className="notice" style={{marginTop:14}}>SVG generado · {count} formas. Para logos con más detalle, bajá la simplificación.</div>}
        </div>
        <div className="workspace checker">
          {!img && <div className="empty">Subí un logo o imagen para vectorizar.</div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none', background:'#fff', borderRadius:6 }} />
        </div>
      </div>
    </div>
  )
}
