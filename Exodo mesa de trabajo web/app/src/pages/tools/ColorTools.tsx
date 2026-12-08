import { useEffect, useRef, useState } from 'react'
import { downloadDataUrl, fileToImage } from '../../lib/image'
import { ToolShell } from '../../components/ToolShell'
import { useStore } from '../../lib/store'

export default function ColorTools() {
  const addDesign = useStore((s) => s.addDesign)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [name, setName] = useState('diseno')
  const [brightness, setBrightness] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [saturate, setSaturate] = useState(100)
  const [hue, setHue] = useState(0)
  const [gray, setGray] = useState(0)
  const [invert, setInvert] = useState(0)
  const [out, setOut] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  async function onFile(file?: File) { if (!file) return; const r = await fileToImage(file); setImg(r.img); setName(file.name.replace(/\.[^.]+$/, '')||'diseno') }
  useEffect(() => { if (img) render() }, [img, brightness, contrast, saturate, hue, gray, invert]) // eslint-disable-line

  function render() {
    if (!img || !canvasRef.current) return
    const c = canvasRef.current; c.width = img.naturalWidth; c.height = img.naturalHeight
    const ctx = c.getContext('2d')!
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) hue-rotate(${hue}deg) grayscale(${gray}%) invert(${invert}%)`
    ctx.drawImage(img, 0, 0)
    ctx.filter = 'none'
    setOut(c.toDataURL('image/png'))
  }
  function reset(){ setBrightness(100); setContrast(100); setSaturate(100); setHue(0); setGray(0); setInvert(0) }
  function save(){ if(out&&img) addDesign({name:`${name}-color.png`, dataUrl:out, width:img.naturalWidth, height:img.naturalHeight, dpi:300}) }

  return (
    <ToolShell eyebrow="HERRAMIENTA · DESBLOQUEADA" title="Color y ajustes" description="Ajustá brillo, contraste, saturación y tono. Vista previa en tiempo real." badges={["Modo A local", "Ajustes rápidos", "PNG"]}>
      <div className="tool-layout">
        <div className="panel">
          <h3>Ajustes</h3>
          <div className="field"><label>Imagen</label><input type="file" accept="image/*" onChange={e=>onFile(e.target.files?.[0])} /></div>
          <div className="field"><label>Brillo: {brightness}%</label><input type="range" min={0} max={200} value={brightness} onChange={e=>setBrightness(+e.target.value)} /></div>
          <div className="field"><label>Contraste: {contrast}%</label><input type="range" min={0} max={200} value={contrast} onChange={e=>setContrast(+e.target.value)} /></div>
          <div className="field"><label>Saturación: {saturate}%</label><input type="range" min={0} max={200} value={saturate} onChange={e=>setSaturate(+e.target.value)} /></div>
          <div className="field"><label>Tono: {hue}°</label><input type="range" min={-180} max={180} value={hue} onChange={e=>setHue(+e.target.value)} /></div>
          <div className="field"><label>Blanco y negro: {gray}%</label><input type="range" min={0} max={100} value={gray} onChange={e=>setGray(+e.target.value)} /></div>
          <div className="field"><label>Invertir: {invert}%</label><input type="range" min={0} max={100} value={invert} onChange={e=>setInvert(+e.target.value)} /></div>
          <div className="row">
            <button className="btn ghost" onClick={reset}>Reset</button>
            <button className="btn secondary" disabled={!out} onClick={()=>out&&downloadDataUrl(out, `${name}-color.png`)}>Descargar</button>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar</button>
          </div>
        </div>
        <div className="workspace checker">
          {!img && <div className="empty"><div className="empty-icon">◐</div>Subí una imagen para ajustar color.<div className="small muted" style={{marginTop:8}}>Brillo, contraste, tono y más</div></div>}
          <canvas ref={canvasRef} style={{ maxWidth: '100%', maxHeight: '72vh', display: img ? 'block' : 'none' }} />
        </div>
      </div>
        </div>
    </ToolShell>
  )
}
