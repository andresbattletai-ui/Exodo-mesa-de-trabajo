import { useEffect, useMemo, useRef, useState } from 'react'
import { ToolShell } from '../components/ToolShell'
import { downloadDataUrl, fileToImage } from '../lib/image'
import { useStore } from '../lib/store'

type TemplateId = 'tee' | 'oversize' | 'mug' | 'totebag' | 'card'
type Mode = '2d' | '3d'
type BgKind = 'studio' | 'color' | 'gradient' | 'image'

type Template = {
  id: TemplateId
  name: string
  kind: 'garment' | 'mug' | 'bag' | 'card'
  width: number
  height: number
  print: { x: number; y: number; w: number; h: number }
  baseColor: string
}

const TEMPLATES: Template[] = [
  { id: 'tee', name: 'Franela', kind: 'garment', width: 1200, height: 1200, print: { x: 430, y: 320, w: 340, h: 420 }, baseColor: '#f3f4f6' },
  { id: 'oversize', name: 'Franela oversize', kind: 'garment', width: 1200, height: 1200, print: { x: 410, y: 330, w: 380, h: 450 }, baseColor: '#e5e7eb' },
  { id: 'mug', name: 'Taza', kind: 'mug', width: 1200, height: 900, print: { x: 360, y: 280, w: 420, h: 260 }, baseColor: '#ffffff' },
  { id: 'totebag', name: 'Tote bag', kind: 'bag', width: 1200, height: 1200, print: { x: 420, y: 470, w: 360, h: 360 }, baseColor: '#efe7d8' },
  { id: 'card', name: 'Tarjeta de presentación', kind: 'card', width: 1400, height: 900, print: { x: 120, y: 120, w: 1160, h: 660 }, baseColor: '#ffffff' },
]

function clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)) }

export default function Mockup() {
  const addDesign = useStore((s) => s.addDesign)
  const [templateId, setTemplateId] = useState<TemplateId>('tee')
  const [mode, setMode] = useState<Mode>('2d')
  const [designImg, setDesignImg] = useState<HTMLImageElement | null>(null)
  const [designName, setDesignName] = useState('diseno')

  // placement
  const [posX, setPosX] = useState(0)
  const [posY, setPosY] = useState(0)
  const [scalePct, setScalePct] = useState(100)
  const [rotation, setRotation] = useState(0)
  const [opacity, setOpacity] = useState(100)

  // mockup style
  const [productColor, setProductColor] = useState(TEMPLATES[0].baseColor)
  const [shadow, setShadow] = useState(35)
  const [bgKind, setBgKind] = useState<BgKind>('studio')
  const [bgColor, setBgColor] = useState('#0f1115')
  const [bgGradientA, setBgGradientA] = useState('#111827')
  const [bgGradientB, setBgGradientB] = useState('#2b313b')
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null)

  // 3d-ish controls
  const [rotY, setRotY] = useState(-18)
  const [rotX, setRotX] = useState(8)

  const [exportPng, setExportPng] = useState<string | null>(null)


  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hiddenCanvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; baseX: number; baseY: number } | null>(null)

  function getCanvas() { return canvasRef.current || hiddenCanvasRef.current }

  const tpl = useMemo(() => TEMPLATES.find(t => t.id === templateId)!, [templateId])

  useEffect(() => { setProductColor(tpl.baseColor) }, [tpl.id, tpl.baseColor])

  async function onDesignFile(file?: File) {
    if (!file) return
    const dataUrl = await fileToImage(file)
    setDesignImg(dataUrl.img)
    setDesignName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
    // auto-fit
    const p = tpl.print
    const s = Math.min(p.w / dataUrl.img.naturalWidth, p.h / dataUrl.img.naturalHeight) * 100
    setScalePct(clamp(Math.round(s * 100) / 100, 5, 300))
    setPosX(0); setPosY(0); setRotation(0); setOpacity(100)
  }

  async function onBgFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setBgImage(r.img); setBgKind('image')
  }

  function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (bgKind === 'color') {
      ctx.fillStyle = bgColor; ctx.fillRect(0,0,w,h); return
    }
    if (bgKind === 'gradient') {
      const g = ctx.createLinearGradient(0,0,w,h)
      g.addColorStop(0, bgGradientA); g.addColorStop(1, bgGradientB)
      ctx.fillStyle = g; ctx.fillRect(0,0,w,h); return
    }
    if (bgKind === 'image' && bgImage) {
      // cover
      const ratio = Math.max(w / bgImage.naturalWidth, h / bgImage.naturalHeight)
      const dw = bgImage.naturalWidth * ratio
      const dh = bgImage.naturalHeight * ratio
      ctx.drawImage(bgImage, (w-dw)/2, (h-dh)/2, dw, dh)
      return
    }
    // studio
    const g = ctx.createRadialGradient(w*0.5, h*0.2, 80, w*0.5, h*0.5, w*0.7)
    g.addColorStop(0, '#3a3f47'); g.addColorStop(1, '#14161a')
    ctx.fillStyle = g; ctx.fillRect(0,0,w,h)
  }

  function roundedRect(ctx: CanvasRenderingContext2D, x:number,y:number,w:number,h:number,r:number) {
    const rr = Math.min(r, w/2, h/2)
    ctx.beginPath()
    ctx.moveTo(x+rr,y)
    ctx.arcTo(x+w,y,x+w,y+h,rr)
    ctx.arcTo(x+w,y+h,x,y+h,rr)
    ctx.arcTo(x,y+h,x,y,rr)
    ctx.arcTo(x,y,x+w,y,rr)
    ctx.closePath()
  }

  function drawGarment(ctx: CanvasRenderingContext2D, t: Template) {
    const cx = t.width/2
    const bodyY = 220
    const bodyW = t.kind==='garment' && t.id==='oversize' ? 760 : 700
    const bodyH = 760
    const bodyX = cx - bodyW/2
    const shoulderY = bodyY + 40
    const sleeveW = t.id==='oversize' ? 210 : 170
    const sleeveH = 260

    // shadow
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.beginPath()
    ctx.ellipse(cx, 1030, bodyW*0.42, 50, 0, 0, Math.PI*2)
    ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.fillStyle = productColor
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'
    ctx.lineWidth = 4

    // body
    roundedRect(ctx, bodyX, shoulderY, bodyW, bodyH, 40)
    ctx.fill(); ctx.stroke()

    // sleeves
    ctx.beginPath()
    ctx.moveTo(bodyX, shoulderY+30)
    ctx.lineTo(bodyX - sleeveW, shoulderY + 140)
    ctx.lineTo(bodyX - sleeveW + 50, shoulderY + sleeveH)
    ctx.lineTo(bodyX + 40, shoulderY + 260)
    ctx.closePath(); ctx.fill(); ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(bodyX + bodyW, shoulderY+30)
    ctx.lineTo(bodyX + bodyW + sleeveW, shoulderY + 140)
    ctx.lineTo(bodyX + bodyW + sleeveW - 50, shoulderY + sleeveH)
    ctx.lineTo(bodyX + bodyW - 40, shoulderY + 260)
    ctx.closePath(); ctx.fill(); ctx.stroke()

    // collar
    ctx.beginPath()
    ctx.ellipse(cx, shoulderY+8, 95, 42, 0, 0, Math.PI*2)
    ctx.fillStyle = shade(productColor, -10); ctx.fill(); ctx.stroke()

    ctx.beginPath()
    ctx.ellipse(cx, shoulderY+18, 70, 28, 0, 0, Math.PI*2)
    ctx.fillStyle = shade(productColor, -22); ctx.fill()

    // folds
    ctx.strokeStyle = 'rgba(0,0,0,0.08)'
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(cx, shoulderY+70); ctx.lineTo(cx, shoulderY+bodyH-20); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(bodyX+70, shoulderY+280); ctx.quadraticCurveTo(bodyX+120, shoulderY+420, bodyX+80, shoulderY+620); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(bodyX+bodyW-70, shoulderY+280); ctx.quadraticCurveTo(bodyX+bodyW-120, shoulderY+420, bodyX+bodyW-80, shoulderY+620); ctx.stroke()
    ctx.restore()

    return { print: t.print }
  }

  function drawMug(ctx: CanvasRenderingContext2D, t: Template) {
    const x=300,y=220,w=430,h=420
    // shadow
    ctx.fillStyle='rgba(0,0,0,.25)'
    ctx.beginPath(); ctx.ellipse(520,700,260,45,0,0,Math.PI*2); ctx.fill()
    // handle
    ctx.save()
    ctx.strokeStyle = shade(productColor,-30); ctx.lineWidth=38; ctx.lineCap='round'
    ctx.beginPath(); ctx.arc(x+w+40, y+h/2, 110, -Math.PI/2+0.4, Math.PI/2-0.4); ctx.stroke()
    ctx.strokeStyle='rgba(0,0,0,.12)'; ctx.lineWidth=4; ctx.stroke()
    ctx.restore()
    // cup
    ctx.save()
    roundedRect(ctx,x,y,w,h,28)
    ctx.fillStyle=productColor; ctx.fill()
    ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=4; ctx.stroke()
    // top rim
    ctx.beginPath(); ctx.ellipse(x+w/2, y+10, w/2-6, 28, 0, 0, Math.PI*2)
    ctx.fillStyle=shade(productColor,6); ctx.fill(); ctx.stroke()
    // inner
    ctx.beginPath(); ctx.ellipse(x+w/2, y+14, w/2-34, 16, 0, 0, Math.PI*2)
    ctx.fillStyle='#d6d8dc'; ctx.fill()
    // highlight
    const g = ctx.createLinearGradient(x,y,x+w,y)
    g.addColorStop(0,'rgba(255,255,255,.0)')
    g.addColorStop(0.2,'rgba(255,255,255,.25)')
    g.addColorStop(0.5,'rgba(255,255,255,.02)')
    g.addColorStop(1,'rgba(0,0,0,.08)')
    ctx.fillStyle=g; roundedRect(ctx,x,y,w,h,28); ctx.fill()
    ctx.restore()
    return { print: t.print }
  }

  function drawBag(ctx: CanvasRenderingContext2D, t: Template) {
    const x=340,y=260,w=520,h=620
    ctx.fillStyle='rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(600,940,260,45,0,0,Math.PI*2); ctx.fill()
    // handles
    ctx.strokeStyle = shade(productColor,-25); ctx.lineWidth=22; ctx.lineCap='round'
    ctx.beginPath(); ctx.moveTo(500,y); ctx.quadraticCurveTo(470,120,560,120); ctx.quadraticCurveTo(650,120,620,y); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(580,y); ctx.quadraticCurveTo(560,140,640,140); ctx.quadraticCurveTo(720,140,700,y); ctx.stroke()
    // bag
    ctx.save(); roundedRect(ctx,x,y,w,h,18); ctx.fillStyle=productColor; ctx.fill(); ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=4; ctx.stroke()
    // texture lines
    ctx.strokeStyle='rgba(0,0,0,.04)'; ctx.lineWidth=2
    for(let i=0;i<30;i++){ ctx.beginPath(); ctx.moveTo(x+20+i*16,y+20); ctx.lineTo(x-80+i*16,y+h-20); ctx.stroke() }
    ctx.restore()
    return { print: t.print }
  }

  function drawCard(ctx: CanvasRenderingContext2D, t: Template) {
    const x=200,y=220,w=1000,h=560
    ctx.fillStyle='rgba(0,0,0,.25)'
    ctx.save(); ctx.translate(700,500); ctx.rotate(-0.08); roundedRect(ctx,-w/2+30,-h/2+40,w,h,28); ctx.fill(); ctx.restore()
    ctx.save(); roundedRect(ctx,x,y,w,h,28); ctx.fillStyle=productColor; ctx.fill(); ctx.strokeStyle='rgba(0,0,0,.15)'; ctx.lineWidth=3; ctx.stroke()
    const g=ctx.createLinearGradient(x,y,x+w,y+h); g.addColorStop(0,'rgba(255,255,255,.35)'); g.addColorStop(1,'rgba(0,0,0,.04)')
    ctx.fillStyle=g; roundedRect(ctx,x,y,w,h,28); ctx.fill(); ctx.restore()
    return { print: t.print }
  }

  function shade(hex:string, amt:number) {
    // amt -100..100
    const h = hex.replace('#','')
    const full = h.length===3 ? h.split('').map(c=>c+c).join('') : h
    const num = parseInt(full,16)
    const r = clamp(((num>>16)&255) + amt*2.55, 0, 255)
    const g = clamp(((num>>8)&255) + amt*2.55, 0, 255)
    const b = clamp((num&255) + amt*2.55, 0, 255)
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`
  }

  function drawDesign(ctx: CanvasRenderingContext2D, print: {x:number;y:number;w:number;h:number}, _showGuide = false) {
    if (!designImg) return
    const baseScale = Math.min(print.w / designImg.naturalWidth, print.h / designImg.naturalHeight)
    const s = baseScale * (scalePct/100)
    const dw = designImg.naturalWidth * s
    const dh = designImg.naturalHeight * s
    const cx = print.x + print.w/2 + posX
    const cy = print.y + print.h/2 + posY

    ctx.save()
    // clip to print area
    roundedRect(ctx, print.x, print.y, print.w, print.h, 10)
    ctx.clip()
    ctx.translate(cx, cy)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.globalAlpha = opacity/100
    ctx.drawImage(designImg, -dw/2, -dh/2, dw, dh)
    ctx.restore()
  }

  function drawDesignGuide(ctx: CanvasRenderingContext2D, print: {x:number;y:number;w:number;h:number}) {
    ctx.save()
    ctx.strokeStyle = 'rgba(215,255,63,0.35)'
    ctx.setLineDash([8,8])
    ctx.lineWidth = 2
    roundedRect(ctx, print.x, print.y, print.w, print.h, 10)
    ctx.stroke()
    ctx.restore()
  }

  function render() {
    const c = getCanvas()
    if (!c) return
    c.width = tpl.width; c.height = tpl.height
    const ctx = c.getContext('2d')!
    ctx.clearRect(0,0,c.width,c.height)
    drawBackground(ctx, c.width, c.height)

    let print = tpl.print
    if (tpl.kind === 'garment') print = drawGarment(ctx, tpl).print
    else if (tpl.kind === 'mug') print = drawMug(ctx, tpl).print
    else if (tpl.kind === 'bag') print = drawBag(ctx, tpl).print
    else if (tpl.kind === 'card') print = drawCard(ctx, tpl).print

    drawDesign(ctx, print, false)

    // simple shadow overlay intensity
    if (shadow > 0) {
      ctx.save()
      ctx.globalAlpha = shadow/200
      const g = ctx.createLinearGradient(0,0,c.width,c.height)
      g.addColorStop(0,'rgba(0,0,0,0.15)')
      g.addColorStop(1,'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0,0,c.width,c.height)
      ctx.restore()
    }

    // export limpio (sin guía)
    setExportPng(c.toDataURL('image/png'))

    // guía solo para vista previa 2D
    if (mode === '2d' && designImg) {
      drawDesignGuide(ctx, print)
    }
  }

  useEffect(() => { render() }, [tpl.id, designImg, posX,posY,scalePct,rotation,opacity,productColor,shadow,bgKind,bgColor,bgGradientA,bgGradientB,bgImage,mode]) // eslint-disable-line

  function getCanvasPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = getCanvas()!
    const rect = c.getBoundingClientRect()
    const x = (e.clientX - rect.left) * (c.width / rect.width)
    const y = (e.clientY - rect.top) * (c.height / rect.height)
    return {x,y}
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!designImg) return
    const p = getCanvasPoint(e)
    dragRef.current = { dragging: true, startX: p.x, startY: p.y, baseX: posX, baseY: posY }
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current
    if (!d?.dragging) return
    const p = getCanvasPoint(e)
    setPosX(d.baseX + (p.x - d.startX))
    setPosY(d.baseY + (p.y - d.startY))
  }
  function onPointerUp() { if (dragRef.current) dragRef.current.dragging = false }

  function resetPlacement() { setPosX(0); setPosY(0); setScalePct(100); setRotation(0); setOpacity(100) }
  function centerDesign() { setPosX(0); setPosY(0) }

  function download() {
    if (!exportPng) return
    downloadDataUrl(exportPng, `${designName}-${tpl.id}-mockup.png`)
  }
  function save() {
    if (!exportPng) return
    addDesign({ name: `${designName}-${tpl.id}-mockup`, dataUrl: exportPng, width: tpl.width, height: tpl.height, dpi: 300 })
    alert('Mockup guardado en Mis diseños (local).')
  }


  return (
    <ToolShell
      eyebrow="HERRAMIENTA · MOCKUPS"
      title="Mockups 2D / 3D"
      description="Crea mockups de franelas, oversize, tazas, tote bags y tarjetas. Coloca tu diseño manualmente, cambia color y fondo, y exporta PNG."
      badges={['2D + 3D', 'PNG']}
      right={<div className="row"><button className={`btn ${mode==='2d'?'':'secondary'}`} onClick={()=>setMode('2d')}>Modo 2D</button><button className={`btn ${mode==='3d'?'':'secondary'}`} onClick={()=>setMode('3d')}>Modo 3D</button></div>}
    >
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Plantilla</h3>
          <div className="field">
            <label>Tipo de mockup</label>
            <select value={templateId} onChange={(e)=>setTemplateId(e.target.value as TemplateId)}>
              {TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Subir diseño (PNG recomendado)</label>
            <input type="file" accept="image/*" onChange={(e)=>onDesignFile(e.target.files?.[0])} />
          </div>
          <div className="row" style={{marginBottom:8}}>
            <button className="btn ghost" onClick={centerDesign} disabled={!designImg}>Centrar</button>
            <button className="btn ghost" onClick={resetPlacement} disabled={!designImg}>Reset</button>
            <button className="btn ghost" onClick={() => {
              if (!designImg) return
              const p = tpl.print
              const s = Math.min(p.w / designImg.naturalWidth, p.h / designImg.naturalHeight) * 100
              setScalePct(clamp(Math.round(s * 100) / 100, 5, 300))
              setPosX(0); setPosY(0); setRotation(0)
            }} disabled={!designImg}>Ajustar al área</button>
          </div>

          <div className="divider" />
          <h3>2. Colocación manual</h3>
          <div className="field"><label>Posición X: {Math.round(posX)} px</label><input type="range" min={-600} max={600} value={posX} onChange={(e)=>setPosX(+e.target.value)} /></div>
          <div className="field"><label>Posición Y: {Math.round(posY)} px</label><input type="range" min={-600} max={600} value={posY} onChange={(e)=>setPosY(+e.target.value)} /></div>
          <div className="field"><label>Escala: {scalePct.toFixed(0)}%</label><input type="range" min={5} max={250} value={scalePct} onChange={(e)=>setScalePct(+e.target.value)} /></div>
          <div className="field"><label>Rotación: {rotation}°</label><input type="range" min={-180} max={180} value={rotation} onChange={(e)=>setRotation(+e.target.value)} /></div>
          <div className="field"><label>Opacidad: {opacity}%</label><input type="range" min={10} max={100} value={opacity} onChange={(e)=>setOpacity(+e.target.value)} /></div>
          <div className="hint">Tip: en modo 2D también puedes arrastrar el diseño directamente sobre el mockup.</div>

          <div className="divider" />
          <h3>3. Estilo del mockup</h3>
          <div className="field">
            <label>Color del producto</label>
            <div className="row">
              <input type="color" value={productColor} onChange={(e)=>setProductColor(e.target.value)} style={{width:52,height:42,padding:4}} />
              <input value={productColor} onChange={(e)=>setProductColor(e.target.value)} />
            </div>
          </div>
          <div className="field"><label>Sombra/contraste: {shadow}</label><input type="range" min={0} max={100} value={shadow} onChange={(e)=>setShadow(+e.target.value)} /></div>

          <div className="divider" />
          <h3>4. Fondo</h3>
          <div className="field">
            <label>Tipo de fondo</label>
            <select value={bgKind} onChange={(e)=>setBgKind(e.target.value as BgKind)}>
              <option value="studio">Estudio</option>
              <option value="color">Color sólido</option>
              <option value="gradient">Degradado</option>
              <option value="image">Imagen</option>
            </select>
          </div>
          {bgKind === 'color' && (
            <div className="field"><label>Color de fondo</label><div className="row"><input type="color" value={bgColor} onChange={(e)=>setBgColor(e.target.value)} style={{width:52,height:42,padding:4}} /><input value={bgColor} onChange={(e)=>setBgColor(e.target.value)} /></div></div>
          )}
          {bgKind === 'gradient' && (
            <div className="row">
              <div className="field" style={{flex:1}}><label>Color A</label><input type="color" value={bgGradientA} onChange={(e)=>setBgGradientA(e.target.value)} style={{width:'100%',height:42,padding:4}} /></div>
              <div className="field" style={{flex:1}}><label>Color B</label><input type="color" value={bgGradientB} onChange={(e)=>setBgGradientB(e.target.value)} style={{width:'100%',height:42,padding:4}} /></div>
            </div>
          )}
          {bgKind === 'image' && (
            <div className="field"><label>Imagen de fondo</label><input type="file" accept="image/*" onChange={(e)=>onBgFile(e.target.files?.[0])} /></div>
          )}

          {mode === '3d' && (
            <>
              <div className="divider" />
              <h3>5. Vista 3D</h3>
              <div className="field"><label>Rotación Y: {rotY}°</label><input type="range" min={-45} max={45} value={rotY} onChange={(e)=>setRotY(+e.target.value)} /></div>
              <div className="field"><label>Rotación X: {rotX}°</label><input type="range" min={-25} max={25} value={rotX} onChange={(e)=>setRotX(+e.target.value)} /></div>
              <div className="notice">Vista 3D previa para presentación. La exportación PNG usa el render 2D en alta calidad (sin guía).</div>
            </>
          )}

          <div className="divider" />
          <div className="row">
            <button className="btn" disabled={!exportPng} onClick={download}>Descargar PNG</button>
            <button className="btn secondary" disabled={!exportPng} onClick={save}>Guardar en Mis diseños</button>
          </div>
        </div>

        <div className="workspace" style={{minHeight: 560, padding: 16}}>
          <div style={{width:'100%'}}>
            <div className="row" style={{justifyContent:'space-between', marginBottom:10}}>
              <div className="small muted">{mode === '2d' ? 'Modo 2D: arrastra el diseño para colocarlo manualmente.' : 'Modo 3D: vista previa 3D. Cambia a 2D para arrastrar el diseño con precisión.'}</div>
              <div className="badge dark">{tpl.name}</div>
            </div>

            {mode === '2d' ? (
              <div style={{display:'flex', justifyContent:'center', alignItems:'center', width:'100%'}}>
                <canvas
                  ref={canvasRef}
                  style={{ width:'100%', maxWidth: 980, maxHeight:'72vh', height:'auto', borderRadius:12, touchAction:'none', cursor: designImg ? 'grab' : 'default', background:'#111' }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                />
              </div>
            ) : (
              <div style={{display:'flex', flexDirection:'column', gap:16, alignItems:'center'}}>
                <div style={{display:'flex', justifyContent:'center', alignItems:'center', minHeight: 460, perspective: 1400, width:'100%'}}>
                  <div style={{ transform: `rotateX(${rotX}deg) rotateY(${rotY}deg)`, transformStyle:'preserve-3d', transition:'transform .12s linear' }}>
                    {exportPng ? (
                      <img src={exportPng} alt="Mockup 3D preview" style={{ width:'min(920px, 100%)', maxHeight:'68vh', borderRadius:16, boxShadow:'0 35px 80px rgba(0,0,0,.45)'}} />
                    ) : (
                      <div className="empty" style={{padding:40}}>Sube un diseño para ver el mockup.</div>
                    )}
                  </div>
                </div>
                <div className="small muted">La exportación PNG sale en alta calidad (sin guía). Cambia a 2D para arrastrar el diseño.</div>
                {/* Canvas oculto para seguir renderizando/exportando en modo 3D */}
                <canvas ref={hiddenCanvasRef} style={{ display:'none' }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  )
}
