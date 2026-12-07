import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { downloadDataUrl } from '../lib/image'
import { useAuth } from '../lib/auth'
import { listDesigns, deleteDesign, type CloudDesign } from '../lib/db'

export default function Designs() {
  const { designs, removeDesign } = useStore()
  const { user } = useAuth()
  const [cloud, setCloud] = useState<CloudDesign[]>([])
  const [err, setErr] = useState('')

  async function load() {
    if (!user) { setCloud([]); return }
    try { setCloud(await listDesigns(user.uid)) } catch (e: unknown) { setErr(e instanceof Error ? e.message : 'Error cargando Firebase') }
  }
  useEffect(() => { load() }, [user?.uid]) // eslint-disable-line

  async function delCloud(d: CloudDesign) {
    if (!user) return
    await deleteDesign(user.uid, d)
    setCloud((p) => p.filter((x) => x.id !== d.id))
  }

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">GALERÍA PERSONAL</div>
        <h2>Mis diseños</h2>
        <p>Local en este navegador y, si inicias sesión, también en Firebase (proyecto exodo-mesa-de-trabajo).</p>
      </div>

      {user && (
        <>
          <div className="section-title">EN FIREBASE (CUENTA)</div>
          {err && <div className="notice err" style={{marginBottom:12}}>{err}</div>}
          {cloud.length === 0 ? (
            <div className="panel"><p className="muted">No hay diseños en Firebase todavía. (El guardado directo a nube desde herramientas se activa con sesión; por ahora guardá local y/o usá la Mesa.)</p></div>
          ) : (
            <div className="grid">
              {cloud.map((d) => (
                <div key={d.id} className="card" style={{ minHeight: 0 }}>
                  <div className="checker" style={{ borderRadius: 10, padding: 10, marginBottom: 10, minHeight: 160, display: 'grid', placeItems: 'center' }}>
                    <img src={d.url} alt={d.name} style={{ maxHeight: 180, objectFit: 'contain' }} />
                  </div>
                  <h3 style={{ fontSize: 15 }}>{d.name}</h3>
                  <p>{d.width}×{d.height}px · {d.dpi} DPI</p>
                  <div className="row" style={{ marginTop: 12 }}>
                    <a className="btn secondary" href={d.url} target="_blank" rel="noreferrer">Abrir</a>
                    <button className="btn ghost" onClick={() => delCloud(d)}>Borrar</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div className="section-title">EN ESTE NAVEGADOR (LOCAL)</div>
      {designs.length === 0 ? (
        <div className="panel"><p className="muted">Todavía no hay diseños locales. Usá una herramienta y guardá el resultado.</p></div>
      ) : (
        <div className="grid">
          {designs.map((d) => (
            <div key={d.id} className="card" style={{ minHeight: 0 }}>
              <div className="checker" style={{ borderRadius: 10, padding: 10, marginBottom: 10, minHeight: 160, display: 'grid', placeItems: 'center' }}>
                <img src={d.dataUrl} alt={d.name} style={{ maxHeight: 180, objectFit: 'contain' }} />
              </div>
              <h3 style={{ fontSize: 15 }}>{d.name}</h3>
              <p>{d.width}×{d.height}px · {d.dpi} DPI</p>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn secondary" onClick={() => downloadDataUrl(d.dataUrl, d.name)}>Descargar</button>
                <button className="btn ghost" onClick={() => removeDesign(d.id)}>Borrar</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
