import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { ToolShell } from '../components/ToolShell'
import Mockup3D from '../components/Mockup3D'
import { downloadDataUrl, fileToImage, loadImage } from '../lib/image'
import { useStore } from '../lib/store'

type TemplateId = 'tee' | 'oversize' | 'mug' | 'totebag' | 'card' | 'custom' | 'tee-real' | 'tee-real-2' | 'tee-front'
type Mode = '2d' | '3d'
type BgKind = 'studio' | 'color' | 'gradient' | 'image'
type WarpMode = 'none' | 'perspective' | 'cylinder'
type BlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay'

type PrintArea = { x: number; y: number; w: number; h: number }
type Template = {
  id: TemplateId
  name: string
  kind: 'garment' | 'mug' | 'bag' | 'card' | 'custom'
  width: number
  height: number
  print: PrintArea
  baseColor: string
  imageSrc?: string
}

const TEMPLATES: Template[] = [
  { id: 'tee-real', name: 'Franela real (foto) - Normal 2', kind: 'garment', width: 4500, height: 3000, print: { x: 1700, y: 760, w: 1120, h: 1500 }, baseColor: '#f3f4f6', imageSrc: '/mockups/normal-2.webp' },
  { id: 'tee-real-2', name: 'Franela real (foto) - Document', kind: 'garment', width: 4500, height: 3000, print: { x: 1700, y: 760, w: 1120, h: 1500 }, baseColor: '#f3f4f6', imageSrc: '/mockups/document.webp' },
  { id: 'tee-front', name: 'Franela real (frente)', kind: 'garment', width: 1844, height: 2057, print: { x: 560, y: 520, w: 720, h: 980 }, baseColor: '#f3f4f6', imageSrc: '/mockups/de-frente.webp' },
  { id: 'tee', name: 'Franela (editable vector)', kind: 'garment', width: 1200, height: 1200, print: { x: 430, y: 320, w: 340, h: 420 }, baseColor: '#f3f4f6', imageSrc: '/mockups/tee-base.svg' },
  { id: 'oversize', name: 'Franela oversize (editable vector)', kind: 'garment', width: 1200, height: 1200, print: { x: 410, y: 330, w: 380, h: 450 }, baseColor: '#e5e7eb', imageSrc: '/mockups/oversize-base.svg' },
  { id: 'mug', name: 'Taza', kind: 'mug', width: 1200, height: 900, print: { x: 360, y: 280, w: 420, h: 260 }, baseColor: '#ffffff' },
  { id: 'totebag', name: 'Tote bag (editable)', kind: 'bag', width: 1200, height: 1200, print: { x: 420, y: 470, w: 360, h: 360 }, baseColor: '#efe7d8', imageSrc: '/mockups/tote-base.svg' },
  { id: 'card', name: 'Tarjeta de presentación', kind: 'card', width: 1400, height: 900, print: { x: 120, y: 120, w: 1160, h: 660 }, baseColor: '#ffffff' },
  { id: 'custom', name: 'Plantilla personalizada (PNG/WebP/SVG)', kind: 'custom', width: 1400, height: 1000, print: { x: 350, y: 200, w: 700, h: 600 }, baseColor: '#ffffff' },
]

function clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)) }

export default function Mockup() {
  const addDesign = useStore((s) => s.addDesign)
  const [templateId, setTemplateId] = useState<TemplateId>('tee-real')
  const [mode, setMode] = useState<Mode>('2d')
  const [designImg, setDesignImg] = useState<HTMLImageElement | null>(null)
  const [designName, setDesignName] = useState('diseno')

  // placement
  const [posX, setPosX] = useState(0)
  const [posY, setPosY] = useState(0)
  const [scalePct, setScalePct] = useState(100)
  const [rotation, setRotation] = useState(0)
  const [opacity, setOpacity] = useState(95)
  const [blendMode, setBlendMode] = useState<BlendMode>('source-over')
  const [fabricShadows, setFabricShadows] = useState(55)
  const [fabricHighlights, setFabricHighlights] = useState(18)
  const [fabricGrain, setFabricGrain] = useState(10)
  const [printBlur, setPrintBlur] = useState(0.4)

  // warp/perspective
  const [warpMode, setWarpMode] = useState<WarpMode>('none')
  const [perspective, setPerspective] = useState(18) // -60..60 (top narrower/bottom wider)
  const [curve, setCurve] = useState(35) // 0..100 cylinder
  const [skewX, setSkewX] = useState(0)
  const [skewY, setSkewY] = useState(0)

  // mockup style
  const [productColor, setProductColor] = useState(TEMPLATES[0].baseColor)
  const [shadow, setShadow] = useState(35)
  const [bgKind, setBgKind] = useState<BgKind>('studio')
  const [bgColor, setBgColor] = useState('#0f1115')
  const [bgGradientA, setBgGradientA] = useState('#111827')
  const [bgGradientB, setBgGradientB] = useState('#2b313b')
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null)

  // custom template / print calibration
  const [customTemplateImg, setCustomTemplateImg] = useState<HTMLImageElement | null>(null)
  const [customPrint, setCustomPrint] = useState<PrintArea>({ x: 350, y: 200, w: 700, h: 600 })
  const [showPrintArea, setShowPrintArea] = useState(true)
  const [builtinTemplateImg, setBuiltinTemplateImg] = useState<HTMLImageElement | null>(null)
  const [useTemplateImage, setUseTemplateImage] = useState(true)
  const [printOverride, setPrintOverride] = useState<PrintArea | null>(null)
  const [clipToPrintArea, setClipToPrintArea] = useState(false)

  // 3d controls
  const [rotY, setRotY] = useState(-18)
  const [rotX, setRotX] = useState(8)
  const [rotZ, setRotZ] = useState(0)

  const [exportPng, setExportPng] = useState<string | null>(null)
  const [exportScale, setExportScale] = useState<1 | 2>(2)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hiddenCanvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; baseX: number; baseY: number } | null>(null)

  function getCanvas() { return canvasRef.current || hiddenCanvasRef.current }

  const baseTpl = useMemo(() => TEMPLATES.find(t => t.id === templateId)!, [templateId])
  const tpl = useMemo(() => {
    if (templateId === 'custom') {
      if (customTemplateImg) {
        return { ...baseTpl, width: customTemplateImg.naturalWidth, height: customTemplateImg.naturalHeight, print: customPrint }
      }
      return { ...baseTpl, print: customPrint }
    }
    return { ...baseTpl, print: printOverride || baseTpl.print }
  }, [baseTpl, templateId, customTemplateImg, customPrint, printOverride])

  useEffect(() => { setProductColor(baseTpl.baseColor) }, [baseTpl.id, baseTpl.baseColor])

  // load built-in template image when available
  useEffect(() => {
    let cancelled = false
    async function load() {
      if (!baseTpl.imageSrc) { setBuiltinTemplateImg(null); return }
      try {
        const img = await loadImage(baseTpl.imageSrc)
        if (!cancelled) setBuiltinTemplateImg(img)
      } catch {
        if (!cancelled) setBuiltinTemplateImg(null)
      }
    }
    load()
    return () => { cancelled = true }
  }, [baseTpl.imageSrc])

  // defaults per template
  useEffect(() => {
    const t = TEMPLATES.find(x => x.id === templateId)
    setPrintOverride(t ? { ...t.print } : null)
    if (templateId === 'mug') { setWarpMode('cylinder'); setCurve(35); setPerspective(0); setSkewX(0); setSkewY(0) }
    else if (templateId === 'card') { setWarpMode('perspective'); setPerspective(8); setCurve(0); setSkewX(0); setSkewY(0) }
    else { setWarpMode('none'); setPerspective(0); setCurve(0); setSkewX(0); setSkewY(0) }
  }, [templateId])

  async function onDesignFile(file?: File) {
    if (!file) return
    const dataUrl = await fileToImage(file)
    setDesignImg(dataUrl.img)
    setDesignName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
    const print = templateId === 'custom' ? customPrint : (TEMPLATES.find(t=>t.id===templateId)?.print || tpl.print)
    fitDesignToPrint(dataUrl.img, print)
  }

  function fitDesignToPrint(image: HTMLImageElement, print: PrintArea) {
    const s = Math.min(print.w / image.naturalWidth, print.h / image.naturalHeight) * 100
    setScalePct(clamp(Math.round(s * 100) / 100, 5, 300))
    setPosX(0); setPosY(0); setRotation(0)
  }

  async function onBgFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setBgImage(r.img); setBgKind('image')
  }

  async function onCustomTemplateFile(file?: File) {
    if (!file) return
    const r = await fileToImage(file)
    setCustomTemplateImg(r.img)
    setTemplateId('custom')
    const w = r.img.naturalWidth
    const h = r.img.naturalHeight
    const print = { x: Math.round(w * 0.25), y: Math.round(h * 0.2), w: Math.round(w * 0.5), h: Math.round(h * 0.55) }
    setCustomPrint(print)
    if (designImg) fitDesignToPrint(designImg, print)
  }

  function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (bgKind === 'color') { ctx.fillStyle = bgColor; ctx.fillRect(0,0,w,h); return }
    if (bgKind === 'gradient') {
      const g = ctx.createLinearGradient(0,0,w,h)
      g.addColorStop(0, bgGradientA); g.addColorStop(1, bgGradientB)
      ctx.fillStyle = g; ctx.fillRect(0,0,w,h); return
    }
    if (bgKind === 'image' && bgImage) {
      const ratio = Math.max(w / bgImage.naturalWidth, h / bgImage.naturalHeight)
      const dw = bgImage.naturalWidth * ratio
      const dh = bgImage.naturalHeight * ratio
      ctx.drawImage(bgImage, (w-dw)/2, (h-dh)/2, dw, dh)
      // soft overlay for readability
      ctx.fillStyle = 'rgba(0,0,0,0.08)'
      ctx.fillRect(0,0,w,h)
      return
    }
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

  function shade(hex:string, amt:number) {
    const h = hex.replace('#','')
    const full = h.length===3 ? h.split('').map(c=>c+c).join('') : h
    const num = parseInt(full || 'ffffff',16)
    const r = clamp(((num>>16)&255) + amt*2.55, 0, 255)
    const g = clamp(((num>>8)&255) + amt*2.55, 0, 255)
    const b = clamp((num&255) + amt*2.55, 0, 255)
    return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`
  }

  function drawGarment(ctx: CanvasRenderingContext2D, t: Template) {
    const cx = t.width/2
    const bodyY = 220
    const bodyW = t.id==='oversize' ? 760 : 700
    const bodyH = 760
    const bodyX = cx - bodyW/2
    const shoulderY = bodyY + 40
    const sleeveW = t.id==='oversize' ? 210 : 170
    const sleeveH = 260

    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.beginPath(); ctx.ellipse(cx, 1030, bodyW*0.42, 50, 0, 0, Math.PI*2); ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.fillStyle = productColor
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'
    ctx.lineWidth = 4

    roundedRect(ctx, bodyX, shoulderY, bodyW, bodyH, 40)
    ctx.fill(); ctx.stroke()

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

    ctx.beginPath(); ctx.ellipse(cx, shoulderY+8, 95, 42, 0, 0, Math.PI*2)
    ctx.fillStyle = shade(productColor, -10); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.ellipse(cx, shoulderY+18, 70, 28, 0, 0, Math.PI*2)
    ctx.fillStyle = shade(productColor, -22); ctx.fill()

    ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(cx, shoulderY+70); ctx.lineTo(cx, shoulderY+bodyH-20); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(bodyX+70, shoulderY+280); ctx.quadraticCurveTo(bodyX+120, shoulderY+420, bodyX+80, shoulderY+620); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(bodyX+bodyW-70, shoulderY+280); ctx.quadraticCurveTo(bodyX+bodyW-120, shoulderY+420, bodyX+bodyW-80, shoulderY+620); ctx.stroke()
    ctx.restore()

    return { print: t.print }
  }

  function drawMug(ctx: CanvasRenderingContext2D, t: Template) {
    const x=300,y=220,w=430,h=420
    ctx.fillStyle='rgba(0,0,0,.25)'
    ctx.beginPath(); ctx.ellipse(520,700,260,45,0,0,Math.PI*2); ctx.fill()

    ctx.save()
    ctx.strokeStyle = shade(productColor,-30); ctx.lineWidth=38; ctx.lineCap='round'
    ctx.beginPath(); ctx.arc(x+w+40, y+h/2, 110, -Math.PI/2+0.4, Math.PI/2-0.4); ctx.stroke()
    ctx.strokeStyle='rgba(0,0,0,.12)'; ctx.lineWidth=4; ctx.stroke()
    ctx.restore()

    ctx.save()
    roundedRect(ctx,x,y,w,h,28)
    ctx.fillStyle=productColor; ctx.fill()
    ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=4; ctx.stroke()
    ctx.beginPath(); ctx.ellipse(x+w/2, y+10, w/2-6, 28, 0, 0, Math.PI*2)
    ctx.fillStyle=shade(productColor,6); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.ellipse(x+w/2, y+14, w/2-34, 16, 0, 0, Math.PI*2)
    ctx.fillStyle='#d6d8dc'; ctx.fill()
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
    ctx.strokeStyle = shade(productColor,-25); ctx.lineWidth=22; ctx.lineCap='round'
    ctx.beginPath(); ctx.moveTo(500,y); ctx.quadraticCurveTo(470,120,560,120); ctx.quadraticCurveTo(650,120,620,y); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(580,y); ctx.quadraticCurveTo(560,140,640,140); ctx.quadraticCurveTo(720,140,700,y); ctx.stroke()
    ctx.save(); roundedRect(ctx,x,y,w,h,18); ctx.fillStyle=productColor; ctx.fill(); ctx.strokeStyle='rgba(0,0,0,.18)'; ctx.lineWidth=4; ctx.stroke()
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

  function drawCustomTemplate(ctx: CanvasRenderingContext2D, t: Template) {
    if (customTemplateImg) {
      ctx.drawImage(customTemplateImg, 0, 0, t.width, t.height)
    } else {
      // placeholder frame
      ctx.save()
      ctx.fillStyle = '#1a1d22'
      roundedRect(ctx, 80, 80, t.width-160, t.height-160, 24)
      ctx.fill()
      ctx.strokeStyle = 'rgba(215,255,63,0.25)'
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.fillStyle = '#aeb4bf'
      ctx.font = '28px Space Grotesk, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('Sube una plantilla PNG/WebP personalizada', t.width/2, t.height/2 - 10)
      ctx.font = '18px Space Grotesk, sans-serif'
      ctx.fillText('Luego ajusta el área de impresión y coloca tu diseño.', t.width/2, t.height/2 + 28)
      ctx.restore()
    }
    return { print: t.print }
  }

  function drawBuiltinTemplateImage(ctx: CanvasRenderingContext2D, t: Template) {
    if (!builtinTemplateImg) return null
    // draw image covering canvas
    ctx.drawImage(builtinTemplateImg, 0, 0, t.width, t.height)
    return { print: t.print }
  }

  function getDesignRect(print: PrintArea) {
    if (!designImg) return { x: 0, y: 0, w: 0, h: 0 }
    const baseScale = Math.min(print.w / designImg.naturalWidth, print.h / designImg.naturalHeight)
    const s = baseScale * (scalePct/100)
    const dw = designImg.naturalWidth * s
    const dh = designImg.naturalHeight * s
    const cx = print.x + print.w/2 + posX
    const cy = print.y + print.h/2 + posY
    return { x: cx - dw/2, y: cy - dh/2, w: dw, h: dh }
  }

  function drawImageWithWarp(ctx: CanvasRenderingContext2D, img: HTMLImageElement, dest: {x:number;y:number;w:number;h:number}) {
    const { x, y, w, h } = dest
    if (warpMode === 'none') {
      ctx.drawImage(img, x, y, w, h)
      return
    }

    if (warpMode === 'cylinder') {
      // vertical slices with a subtle cylindrical squeeze
      const slices = Math.max(40, Math.min(180, Math.round(w / 6)))
      const strength = clamp(curve, 0, 100) / 100
      for (let i = 0; i < slices; i++) {
        const t0 = i / slices
        const t1 = (i + 1) / slices
        const sx = t0 * img.naturalWidth
        const sw = Math.max(1, (t1 - t0) * img.naturalWidth)
        const dx = x + t0 * w
        const dw = (t1 - t0) * w

        // normalize -1..1 across width
        const nx = (t0 + t1) / 2 * 2 - 1
        const squeeze = 1 - strength * 0.18 * Math.pow(Math.abs(nx), 1.6)
        const arc = strength * 18 * (1 - Math.pow(nx, 2))
        const dh = h * squeeze
        const dy = y + (h - dh) / 2 - arc
        ctx.drawImage(img, sx, 0, sw, img.naturalHeight, dx, dy, dw + 0.8, dh)
      }
      return
    }

    // perspective (trapezoid) via vertical slices
    const slices = Math.max(40, Math.min(220, Math.round(w / 5)))
    const p = clamp(perspective, -60, 60) / 100 // -0.6..0.6
    for (let i = 0; i < slices; i++) {
      const t0 = i / slices
      const t1 = (i + 1) / slices
      const sx = t0 * img.naturalWidth
      const sw = Math.max(1, (t1 - t0) * img.naturalWidth)
      const dx = x + t0 * w
      const dw = (t1 - t0) * w
      const t = (t0 + t1) / 2
      // top/bottom width factors
      const topScale = 1 - p * 0.35
      const bottomScale = 1 + p * 0.35
      const localScale = topScale + (bottomScale - topScale) * t
      const dh = h * localScale
      const dy = y + (h - dh) / 2
      ctx.drawImage(img, sx, 0, sw, img.naturalHeight, dx, dy, dw + 0.8, dh)
    }
  }

  function drawDesign(ctx: CanvasRenderingContext2D, print: PrintArea, baseCtxSource?: CanvasRenderingContext2D) {
    if (!designImg) return
    const rect = getDesignRect(print)

    // Draw the design into its own layer so realism affects only the print (no box on the shirt)
    const layer = document.createElement('canvas')
    layer.width = ctx.canvas.width
    layer.height = ctx.canvas.height
    const lctx = layer.getContext('2d')!

    lctx.save()
    if (clipToPrintArea) {
      roundedRect(lctx, print.x, print.y, print.w, print.h, 10)
      lctx.clip()
    }
    lctx.translate(print.x + print.w/2 + posX, print.y + print.h/2 + posY)
    lctx.rotate((rotation * Math.PI) / 180)
    const sx = skewX * Math.PI / 180
    const sy = skewY * Math.PI / 180
    lctx.transform(1, Math.tan(sy), Math.tan(sx), 1, 0, 0)
    lctx.globalAlpha = opacity/100
    lctx.globalCompositeOperation = 'source-over'
    lctx.filter = printBlur > 0 ? `blur(${printBlur}px)` : 'none'
    drawImageWithWarp(lctx, designImg, { x: -rect.w/2, y: -rect.h/2, w: rect.w, h: rect.h })
    lctx.filter = 'none'
    lctx.restore()

    if (baseCtxSource) {
      applyFabricRealismToDesignLayer(layer, baseCtxSource)
    }

    ctx.save()
    ctx.globalCompositeOperation = blendMode
    ctx.drawImage(layer, 0, 0)
    ctx.restore()
  }

  function drawDesignGuide(ctx: CanvasRenderingContext2D, print: PrintArea) {
    ctx.save()
    ctx.strokeStyle = 'rgba(215,255,63,0.45)'
    ctx.setLineDash([8,8])
    ctx.lineWidth = 2
    roundedRect(ctx, print.x, print.y, print.w, print.h, 10)
    ctx.stroke()
    ctx.restore()
  }

  function applyFabricRealismToDesignLayer(designLayer: HTMLCanvasElement, baseCtxSource: CanvasRenderingContext2D) {
    // Applies fabric shadows/highlights/grain ONLY where the design exists (no rectangular box).
    if (fabricShadows <= 0 && fabricHighlights <= 0 && fabricGrain <= 0) return
    const w = designLayer.width
    const h = designLayer.height
    const dctx = designLayer.getContext('2d')!

    if (fabricShadows > 0) {
      const sh = document.createElement('canvas')
      sh.width = w; sh.height = h
      const sctx = sh.getContext('2d')!
      sctx.drawImage(baseCtxSource.canvas, 0, 0, w, h)
      sctx.globalCompositeOperation = 'destination-in'
      sctx.drawImage(designLayer, 0, 0)
      dctx.save()
      dctx.globalAlpha = Math.min(0.9, fabricShadows / 100)
      dctx.globalCompositeOperation = 'multiply'
      dctx.filter = 'grayscale(100%) contrast(125%)'
      dctx.drawImage(sh, 0, 0)
      dctx.restore()
    }

    if (fabricHighlights > 0) {
      const hi = document.createElement('canvas')
      hi.width = w; hi.height = h
      const hctx = hi.getContext('2d')!
      hctx.drawImage(baseCtxSource.canvas, 0, 0, w, h)
      hctx.globalCompositeOperation = 'destination-in'
      hctx.drawImage(designLayer, 0, 0)
      dctx.save()
      dctx.globalAlpha = Math.min(0.55, fabricHighlights / 100)
      dctx.globalCompositeOperation = 'screen'
      dctx.filter = 'grayscale(100%) brightness(140%) contrast(110%)'
      dctx.drawImage(hi, 0, 0)
      dctx.restore()
    }

    if (fabricGrain > 0) {
      const noise = document.createElement('canvas')
      noise.width = Math.max(120, Math.floor(w / 4))
      noise.height = Math.max(120, Math.floor(h / 4))
      const nctx = noise.getContext('2d')!
      const img = nctx.createImageData(noise.width, noise.height)
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255)
        img.data[i] = v; img.data[i+1] = v; img.data[i+2] = v; img.data[i+3] = 255
      }
      nctx.putImageData(img, 0, 0)
      const g = document.createElement('canvas')
      g.width = w; g.height = h
      const gctx = g.getContext('2d')!
      gctx.drawImage(noise, 0, 0, w, h)
      gctx.globalCompositeOperation = 'destination-in'
      gctx.drawImage(designLayer, 0, 0)
      dctx.save()
      dctx.globalAlpha = Math.min(0.2, fabricGrain / 180)
      dctx.globalCompositeOperation = 'soft-light'
      dctx.drawImage(g, 0, 0)
      dctx.restore()
    }

    dctx.filter = 'none'
  }

  function render() {
    const c = getCanvas()
    if (!c) return
    c.width = tpl.width; c.height = tpl.height
    const ctx = c.getContext('2d')!
    ctx.clearRect(0,0,c.width,c.height)
    drawBackground(ctx, c.width, c.height)

    let print = tpl.print
    const useImageTemplate = useTemplateImage && !!builtinTemplateImg && !!tpl.imageSrc
    if (useImageTemplate) {
      drawBuiltinTemplateImage(ctx, tpl)
      print = tpl.print
    } else if (tpl.kind === 'garment') {
      print = drawGarment(ctx, tpl).print
    } else if (tpl.kind === 'mug') {
      print = drawMug(ctx, tpl).print
    } else if (tpl.kind === 'bag') {
      print = drawBag(ctx, tpl).print
    } else if (tpl.kind === 'card') {
      print = drawCard(ctx, tpl).print
    } else if (tpl.kind === 'custom') {
      print = drawCustomTemplate(ctx, tpl).print
    }

    // snapshot base for fabric realism (shadows/highlights from the mockup image)
    const baseSnap = document.createElement('canvas')
    baseSnap.width = c.width
    baseSnap.height = c.height
    const baseSnapCtx = baseSnap.getContext('2d')!
    baseSnapCtx.drawImage(c, 0, 0)

    drawDesign(ctx, print, baseSnapCtx)

    if (shadow > 0) {
      ctx.save()
      ctx.globalAlpha = shadow/220
      const g = ctx.createLinearGradient(0,0,c.width,c.height)
      g.addColorStop(0,'rgba(0,0,0,0.16)')
      g.addColorStop(1,'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0,0,c.width,c.height)
      ctx.restore()
    }

    setExportPng(c.toDataURL('image/png'))

    if (mode === '2d' && showPrintArea) {
      drawDesignGuide(ctx, print)
    }
  }

  useEffect(() => { render() }, [tpl.id, tpl.width, tpl.height, tpl.print.x, tpl.print.y, tpl.print.w, tpl.print.h, designImg, posX,posY,scalePct,rotation,opacity,blendMode,warpMode,perspective,curve,skewX,skewY,productColor,shadow,bgKind,bgColor,bgGradientA,bgGradientB,bgImage,mode,showPrintArea,customTemplateImg,useTemplateImage,builtinTemplateImg,fabricShadows,fabricHighlights,fabricGrain,printBlur,clipToPrintArea,printOverride]) // eslint-disable-line

  function getCanvasPoint(e: ReactPointerEvent<HTMLCanvasElement>) {
    const c = getCanvas()!
    const rect = c.getBoundingClientRect()
    const x = (e.clientX - rect.left) * (c.width / rect.width)
    const y = (e.clientY - rect.top) * (c.height / rect.height)
    return {x,y}
  }

  function onPointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!designImg) return
    const p = getCanvasPoint(e)
    dragRef.current = { dragging: true, startX: p.x, startY: p.y, baseX: posX, baseY: posY }
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  function onPointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current
    if (!d?.dragging) return
    const p = getCanvasPoint(e)
    setPosX(d.baseX + (p.x - d.startX))
    setPosY(d.baseY + (p.y - d.startY))
  }
  function onPointerUp() { if (dragRef.current) dragRef.current.dragging = false }

  function resetPlacement() {
    setPosX(0); setPosY(0); setScalePct(100); setRotation(0); setOpacity(95); setSkewX(0); setSkewY(0)
    setPerspective(templateId==='card' ? 8 : 0)
    setCurve(templateId==='mug' ? 35 : 0)
    setWarpMode(templateId==='mug' ? 'cylinder' : (templateId==='card' ? 'perspective' : 'none'))
  }
  function centerDesign() { setPosX(0); setPosY(0) }

  function renderToDataUrl(scale = exportScale) {
    const base = getCanvas()
    if (!base) return null
    // ensure latest render
    const w = tpl.width * scale
    const h = tpl.height * scale
    const out = document.createElement('canvas')
    out.width = w; out.height = h
    const ctx = out.getContext('2d')!
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    // redraw clean (no guide)
    ctx.clearRect(0,0,tpl.width,tpl.height)
    drawBackground(ctx, tpl.width, tpl.height)

    let print = tpl.print
    const useImageTemplate = useTemplateImage && !!builtinTemplateImg && !!tpl.imageSrc
    if (useImageTemplate) {
      drawBuiltinTemplateImage(ctx, tpl)
      print = tpl.print
    } else if (tpl.kind === 'garment') {
      print = drawGarment(ctx, tpl).print
    } else if (tpl.kind === 'mug') {
      print = drawMug(ctx, tpl).print
    } else if (tpl.kind === 'bag') {
      print = drawBag(ctx, tpl).print
    } else if (tpl.kind === 'card') {
      print = drawCard(ctx, tpl).print
    } else if (tpl.kind === 'custom') {
      print = drawCustomTemplate(ctx, tpl).print
    }

    const baseSnap = document.createElement('canvas')
    baseSnap.width = out.width
    baseSnap.height = out.height
    const baseSnapCtx = baseSnap.getContext('2d')!
    baseSnapCtx.drawImage(out, 0, 0)

    drawDesign(ctx, print, baseSnapCtx)

    if (shadow > 0) {
      ctx.save()
      ctx.globalAlpha = shadow/220
      const g = ctx.createLinearGradient(0,0,tpl.width,tpl.height)
      g.addColorStop(0,'rgba(0,0,0,0.16)')
      g.addColorStop(1,'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0,0,tpl.width,tpl.height)
      ctx.restore()
    }
    return out.toDataURL('image/png')
  }

  function download() {
    const url = renderToDataUrl(exportScale) || exportPng
    if (!url) return
    downloadDataUrl(url, `${designName}-${tpl.id}-mockup-${tpl.width * exportScale}x${tpl.height * exportScale}.png`)
  }
  function save() {
    const url = renderToDataUrl(exportScale) || exportPng
    if (!url) return
    addDesign({ name: `${designName}-${tpl.id}-mockup`, dataUrl: url, width: tpl.width * exportScale, height: tpl.height * exportScale, dpi: 300 })
    alert('Mockup guardado en Mis diseños (local).')
  }

  return (
    <ToolShell
      eyebrow="HERRAMIENTA · MOCKUPS"
      title="Mockups 2D / 3D"
      description="Crea mockups de franelas, oversize, tazas, tote bags y tarjetas. Usa plantillas personalizadas, coloca tu diseño manualmente, aplica perspectiva/curva y exporta PNG."
      badges={['2D + 3D', 'Plantilla personalizada', 'PNG']}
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

          {(baseTpl.imageSrc) && (
            <div className="row" style={{marginBottom:8}}>
              <label style={{display:'flex',gap:8,alignItems:'center'}}>
                <input type="checkbox" checked={useTemplateImage} onChange={(e)=>setUseTemplateImage(e.target.checked)} />
                Usar plantilla de imagen base (realista). Desmarca para modo vector editable.
              </label>
            </div>
          )}

          {templateId === 'custom' && (
            <div className="field">
              <label>Subir plantilla (PNG/WebP/JPG/SVG)</label>
              <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml,.svg" onChange={(e)=>onCustomTemplateFile(e.target.files?.[0])} />
              <div className="hint">Puedes usar una plantilla de mockup real (foto PNG/WebP) o un SVG. Luego defines el área de impresión y colocas el diseño.</div>
            </div>
          )}

          <div className="field">
            <label>Subir diseño (PNG recomendado)</label>
            <input type="file" accept="image/*" onChange={(e)=>onDesignFile(e.target.files?.[0])} />
            <div className="hint">Para mejor resultado usa PNG sin fondo (o exportado desde Quitar fondo / Semitono).</div>
          </div>
          <div className="row" style={{marginBottom:8}}>
            <button className="btn ghost" onClick={centerDesign} disabled={!designImg}>Centrar</button>
            <button className="btn ghost" onClick={resetPlacement} disabled={!designImg}>Reset</button>
            <button className="btn ghost" onClick={() => { if (designImg) fitDesignToPrint(designImg, tpl.print) }} disabled={!designImg}>Ajustar al área</button>
          </div>

          <div className="divider" />
          <h3>2. Colocación manual</h3>
          <div className="field"><label>Posición X: {Math.round(posX)} px</label><input type="range" min={-800} max={800} value={posX} onChange={(e)=>setPosX(+e.target.value)} /></div>
          <div className="field"><label>Posición Y: {Math.round(posY)} px</label><input type="range" min={-800} max={800} value={posY} onChange={(e)=>setPosY(+e.target.value)} /></div>
          <div className="field"><label>Escala: {scalePct.toFixed(0)}%</label><input type="range" min={5} max={300} value={scalePct} onChange={(e)=>setScalePct(+e.target.value)} /></div>
          <div className="field"><label>Rotación: {rotation}°</label><input type="range" min={-180} max={180} value={rotation} onChange={(e)=>setRotation(+e.target.value)} /></div>
          <div className="field"><label>Opacidad: {opacity}%</label><input type="range" min={10} max={100} value={opacity} onChange={(e)=>setOpacity(+e.target.value)} /></div>
          <div className="field">
            <label>Modo de mezcla</label>
            <select value={blendMode} onChange={(e)=>setBlendMode(e.target.value as BlendMode)}>
              <option value="source-over">Normal (realista con sombras de tela)</option>
              <option value="multiply">Multiply (tintas oscuras)</option>
              <option value="screen">Screen</option>
              <option value="overlay">Overlay</option>
            </select>
          </div>

          <div className="divider" />
          <h3>Realismo de tela (para foto)</h3>
          <div className="field"><label>Sombras de tela: {fabricShadows}%</label><input type="range" min={0} max={100} value={fabricShadows} onChange={(e)=>setFabricShadows(+e.target.value)} /></div>
          <div className="field"><label>Luces de tela: {fabricHighlights}%</label><input type="range" min={0} max={100} value={fabricHighlights} onChange={(e)=>setFabricHighlights(+e.target.value)} /></div>
          <div className="field"><label>Textura/grano: {fabricGrain}%</label><input type="range" min={0} max={40} value={fabricGrain} onChange={(e)=>setFabricGrain(+e.target.value)} /></div>
          <div className="field"><label>Suavizado de impresión: {printBlur.toFixed(1)} px</label><input type="range" min={0} max={2} step={0.1} value={printBlur} onChange={(e)=>setPrintBlur(+e.target.value)} /></div>
          <div className="row" style={{marginBottom:8}}>
            <button className="btn ghost" onClick={() => { setBlendMode('source-over'); setOpacity(95); setFabricShadows(55); setFabricHighlights(18); setFabricGrain(10); setPrintBlur(0.4); }}>Preset realista</button>
            <button className="btn ghost" onClick={() => { setBlendMode('multiply'); setOpacity(100); setFabricShadows(20); setFabricHighlights(0); setFabricGrain(0); setPrintBlur(0); }}>Preset tinta</button>
          </div>

          <div className="divider" />
          <h3>3. Ajuste de forma (warp / perspectiva)</h3>
          <div className="field">
            <label>Tipo de ajuste</label>
            <select value={warpMode} onChange={(e)=>setWarpMode(e.target.value as WarpMode)}>
              <option value="none">Sin deformación</option>
              <option value="perspective">Perspectiva (franela/tarjeta)</option>
              <option value="cylinder">Curva cilíndrica (taza)</option>
            </select>
          </div>
          {warpMode === 'perspective' && (
            <div className="field"><label>Perspectiva: {perspective}</label><input type="range" min={-60} max={60} value={perspective} onChange={(e)=>setPerspective(+e.target.value)} /></div>
          )}
          {warpMode === 'cylinder' && (
            <div className="field"><label>Curva: {curve}</label><input type="range" min={0} max={100} value={curve} onChange={(e)=>setCurve(+e.target.value)} /></div>
          )}
          <div className="row">
            <div className="field" style={{flex:1}}><label>Skew X: {skewX}°</label><input type="range" min={-35} max={35} value={skewX} onChange={(e)=>setSkewX(+e.target.value)} /></div>
            <div className="field" style={{flex:1}}><label>Skew Y: {skewY}°</label><input type="range" min={-35} max={35} value={skewY} onChange={(e)=>setSkewY(+e.target.value)} /></div>
          </div>
          <div className="row" style={{marginBottom:8}}>
            <button className="btn ghost" onClick={() => { setWarpMode('none'); setPerspective(0); setCurve(0); setSkewX(0); setSkewY(0) }}>Sin warp</button>
            <button className="btn ghost" onClick={() => { setWarpMode('perspective'); setPerspective(12); setCurve(0); }}>Perspectiva</button>
            <button className="btn ghost" onClick={() => { setWarpMode('cylinder'); setCurve(35); setPerspective(0); }}>Curva taza</button>
          </div>

          <div className="divider" />
          <h3>4. Estilo del mockup</h3>
          <div className="field">
            <label>Color del producto</label>
            <div className="row">
              <input type="color" value={productColor} onChange={(e)=>setProductColor(e.target.value)} style={{width:52,height:42,padding:4}} disabled={useTemplateImage && !!builtinTemplateImg && !!baseTpl.imageSrc} />
              <input value={productColor} onChange={(e)=>setProductColor(e.target.value)} disabled={useTemplateImage && !!builtinTemplateImg && !!baseTpl.imageSrc} />
            </div>
            <div className="hint">El color aplica al modo vectorial. Si usas plantilla de imagen realista, desmarca “Usar plantilla de imagen base” para volver al modo editable por color.</div>
          </div>
          <div className="field"><label>Sombra/contraste: {shadow}</label><input type="range" min={0} max={100} value={shadow} onChange={(e)=>setShadow(+e.target.value)} /></div>
          <div className="row" style={{marginBottom:8}}>
            <label style={{display:'flex',gap:8,alignItems:'center'}}>
              <input type="checkbox" checked={showPrintArea} onChange={(e)=>setShowPrintArea(e.target.checked)} />
              Mostrar/ajustar área de impresión (guía)
            </label>
          </div>
          {showPrintArea && (
            <div className="grid2">
              <div className="field"><label>Área X</label><input type="number" value={tpl.print.x} onChange={(e)=>{
                const v=+e.target.value||0; if(templateId==='custom') setCustomPrint(p=>({...p,x:v})); else setPrintOverride(p=>({...(p||tpl.print),x:v}));
              }} /></div>
              <div className="field"><label>Área Y</label><input type="number" value={tpl.print.y} onChange={(e)=>{
                const v=+e.target.value||0; if(templateId==='custom') setCustomPrint(p=>({...p,y:v})); else setPrintOverride(p=>({...(p||tpl.print),y:v}));
              }} /></div>
              <div className="field"><label>Área ancho</label><input type="number" value={tpl.print.w} onChange={(e)=>{
                const v=+e.target.value||1; if(templateId==='custom') setCustomPrint(p=>({...p,w:v})); else setPrintOverride(p=>({...(p||tpl.print),w:v}));
              }} /></div>
              <div className="field"><label>Área alto</label><input type="number" value={tpl.print.h} onChange={(e)=>{
                const v=+e.target.value||1; if(templateId==='custom') setCustomPrint(p=>({...p,h:v})); else setPrintOverride(p=>({...(p||tpl.print),h:v}));
              }} /></div>
              <div className="small muted" style={{gridColumn:'1/-1'}}>Canvas: {tpl.width}×{tpl.height}. Mueve estos valores hasta que el recuadro calce con la zona real de estampado.</div>
            </div>
          )}
          <div className="row" style={{marginBottom:8}}>
            <label style={{display:'flex',gap:8,alignItems:'center'}}>
              <input type="checkbox" checked={clipToPrintArea} onChange={(e)=>setClipToPrintArea(e.target.checked)} />
              Recortar diseño al área de impresión
            </label>
          </div>

          <div className="divider" />
          <h3>5. Fondo</h3>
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

          {templateId === 'custom' && (
            <>
              <div className="divider" />
              <h3>6. Área de impresión (plantilla personalizada)</h3>
              <div className="row">
                <div className="field" style={{flex:1}}><label>X</label><input type="number" value={customPrint.x} onChange={(e)=>setCustomPrint(p=>({...p, x:+e.target.value||0}))} /></div>
                <div className="field" style={{flex:1}}><label>Y</label><input type="number" value={customPrint.y} onChange={(e)=>setCustomPrint(p=>({...p, y:+e.target.value||0}))} /></div>
              </div>
              <div className="row">
                <div className="field" style={{flex:1}}><label>Ancho</label><input type="number" value={customPrint.w} onChange={(e)=>setCustomPrint(p=>({...p, w:Math.max(10,+e.target.value||10)}))} /></div>
                <div className="field" style={{flex:1}}><label>Alto</label><input type="number" value={customPrint.h} onChange={(e)=>setCustomPrint(p=>({...p, h:Math.max(10,+e.target.value||10)}))} /></div>
              </div>
              <div className="hint">Esto define dónde se coloca el diseño en tu plantilla personalizada.</div>
            </>
          )}

          {mode === '3d' && (
            <>
              <div className="divider" />
              <h3>{templateId === 'custom' ? '7. Vista 3D' : '6. Vista 3D'}</h3>
              <div className="field"><label>Rotación Y: {rotY}°</label><input type="range" min={-45} max={45} value={rotY} onChange={(e)=>setRotY(+e.target.value)} /></div>
              <div className="field"><label>Rotación X: {rotX}°</label><input type="range" min={-25} max={25} value={rotX} onChange={(e)=>setRotX(+e.target.value)} /></div>
              <div className="field"><label>Rotación Z: {rotZ}°</label><input type="range" min={-20} max={20} value={rotZ} onChange={(e)=>setRotZ(+e.target.value)} /></div>
              <div className="notice">Vista 3D real en navegador (Three.js/WebGL). Ajusta rotación para presentación. La descarga principal usa el render 2D en alta calidad (sin guía).</div>
            </>
          )}

          <div className="divider" />
          <div className="field">
            <label>Calidad de exportación</label>
            <select value={String(exportScale)} onChange={(e)=>setExportScale((Number(e.target.value) as 1|2))}>
              <option value="1">Normal (1x)</option>
              <option value="2">Alta (2x, recomendado)</option>
            </select>
          </div>
          <div className="row">
            <button className="btn" disabled={!exportPng} onClick={download}>Descargar PNG</button>
            <button className="btn secondary" disabled={!exportPng} onClick={save}>Guardar en Mis diseños</button>
          </div>
        </div>

        <div className="workspace" style={{minHeight: 560, padding: 16}}>
          <div style={{width:'100%'}}>
            <div className="row" style={{justifyContent:'space-between', marginBottom:10}}>
              <div className="small muted">{mode === '2d' ? 'Modo 2D: arrastra el diseño para colocarlo manualmente.' : 'Modo 3D: vista previa 3D. Cambia a 2D para arrastrar con precisión.'}</div>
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
                {exportPng ? (
                  <Mockup3D imageUrl={exportPng} templateId={templateId} rotX={rotX} rotY={rotY} rotZ={rotZ} />
                ) : (
                  <div className="empty" style={{padding:40}}>Sube un diseño para ver el mockup.</div>
                )}
                <div className="small muted">Vista 3D real (Three.js/WebGL). Cambia a 2D para arrastrar el diseño con precisión. La descarga principal usa el render 2D en alta calidad.</div>
                <canvas ref={hiddenCanvasRef} style={{ display:'none' }} />
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  )
}
