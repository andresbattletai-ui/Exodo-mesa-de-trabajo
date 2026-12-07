import { useMemo, useState } from 'react'
import { removeBackground } from '@imgly/background-removal'
import { fileToDataUrl } from '../../lib/image'
import { useStore } from '../../lib/store'

export default function RemoveBg() {
  const addDesign = useStore((s) => s.addDesign)
  const [src, setSrc] = useState<string | null>(null)
  const [out, setOut] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('diseno')

  async function onFile(file?: File) {
    if (!file) return
    setError(null); setOut(null)
    setName(file.name.replace(/\.[^.]+$/, '') || 'diseno')
    setSrc(await fileToDataUrl(file))
  }

  async function process() {
    if (!src) return
    setBusy(true); setError(null); setStatus('Cargando modelo y removiendo fondo (primera vez puede tardar)...')
    try {
      const blob = await removeBackground(src, {
        progress: (key: string, current: number, total: number) => {
          const pct = total ? Math.round((current / total) * 100) : 0
          setStatus(`${key}: ${pct}%`)
        },
      } as never)
      const url = URL.createObjectURL(blob)
      // also produce dataURL for local save persistence
      const dataUrl = await blobToDataUrl(blob)
      ;(window as any).__exodo_last_removebg = dataUrl
      setOut(url)
      setStatus('Listo. Fondo removido.')
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo procesar la imagen.')
      setStatus('')
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!out) return
    const dataUrl = (window as any).__exodo_last_removebg as string | undefined
    const srcToSave = dataUrl || out
    const img = new Image()
    img.src = srcToSave
    await img.decode()
    addDesign({ name: `${name}-sin-fondo.png`, dataUrl: srcToSave, width: img.naturalWidth, height: img.naturalHeight, dpi: 300 })
    setStatus('Guardado en Mis diseños (local).')
  }

  const can = useMemo(() => Boolean(src) && !busy, [src, busy])

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">HERRAMIENTA IA · DESBLOQUEADA</div>
        <h2>Quitar fondo</h2>
        <p>Elimina el fondo y exporta un PNG transparente. Funciona en tu navegador (modo personal, sin créditos).</p>
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>1. Subir imagen</h3>
          <div className="field">
            <label>Imagen original</label>
            <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="hint">PNG/JPG/WEBP. La primera ejecución descarga el modelo (puede demorar).</div>
          </div>
          <div className="row">
            <button className="btn" onClick={process} disabled={!can}>{busy ? 'Procesando…' : 'Quitar fondo'}</button>
            <button className="btn secondary" disabled={!out} onClick={() => out && downloadUrl(out, `${name}-sin-fondo.png`)}>Descargar PNG</button>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost" disabled={!out} onClick={save}>Guardar en Mis diseños</button>
          </div>
          {status && <div className="notice" style={{ marginTop: 14 }}>{status}</div>}
          {error && <div className="notice err" style={{ marginTop: 14 }}>{error}</div>}
          <div className="notice warn" style={{ marginTop: 14 }}>
            Modo A (gratis/local). Si querés máxima calidad tipo "PRO", luego podemos conectar rembg/BiRefNet por API (modo B).
          </div>
        </div>

        <div className="workspace checker">
          {!src && <div className="empty">Subí una imagen para empezar.<br/>Salida: PNG con transparencia.</div>}
          {src && !out && <img className="preview" src={src} alt="original" />}
          {out && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, width: '100%', alignItems: 'start' }}>
              <div>
                <div className="small muted" style={{ marginBottom: 8 }}>Original</div>
                <div className="checker" style={{ padding: 10, borderRadius: 10 }}><img className="preview" src={src!} alt="original" /></div>
              </div>
              <div>
                <div className="small muted" style={{ marginBottom: 8 }}>Sin fondo</div>
                <div className="checker" style={{ padding: 10, borderRadius: 10 }}><img className="preview" src={out} alt="resultado" /></div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = reject
    r.readAsDataURL(blob)
  })
}

async function downloadUrl(url: string, name: string) {
  const res = await fetch(url)
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
