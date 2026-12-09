import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { APP_NAME, UNLOCK_ALL } from '../lib/config'
import { useAuth } from '../lib/auth'

const toolLinks = [
  { to: '/tools/quitar-fondo', label: 'Quitar fondo', tag: 'IA' },
  { to: '/tools/upscale', label: 'Ampliar / Super resolución', tag: 'IA' },
  { to: '/tools/semitono', label: 'Semitono DTF', tag: 'PRO' },
  { to: '/tools/calado', label: 'Calado / Knockout', tag: 'PRO' },
  { to: '/tools/color', label: 'Color y curvas', tag: 'PRO' },
  { to: '/tools/vectorizar', label: 'Vectorizar', tag: 'PRO' },
  { to: '/tools/gangsheet', label: 'Armar pliego / Nesting', tag: 'PRO' },
  { to: '/tools/semitransparencias', label: 'Semitransparencias', tag: 'PRO' },
  { to: '/tools/efectos', label: 'Despiece / Geometría / Efectos', tag: 'PRO' },
]

export default function Layout() {
  const { user, ready } = useAuth()
  const [open, setOpen] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<(Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> }) | null>(null)
  const [installed, setInstalled] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  })
  const location = useLocation()

  useEffect(() => { setOpen(false) }, [location.pathname])
  useEffect(() => {
    const onBefore = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> })
    }
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null) }
    window.addEventListener('beforeinstallprompt', onBefore)
    window.addEventListener('appinstalled', onInstalled)
    return () => { window.removeEventListener('beforeinstallprompt', onBefore); window.removeEventListener('appinstalled', onInstalled) }
  }, [])

  async function installApp() {
    if (!installPrompt) { alert('Para instalar: en iPhone usa Compartir > "Agregar a pantalla de inicio". En Android abre el menú del navegador y elige "Instalar app".'); return }
    installPrompt.prompt()
    try { await installPrompt.userChoice } catch {}
    setInstallPrompt(null)
  }

  return (
    <div className="app">
      {open && <button className="sidebar-overlay" aria-label="Cerrar menú" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand" style={{marginBottom:0,borderBottom:'none',paddingBottom:0}}>
            <div className="brand-mark">EX</div>
            <div>
              <h1>{APP_NAME}</h1>
              <small>Taller DTF personal</small>
            </div>
          </div>
          <button className="mobile-only icon-btn" onClick={() => setOpen(false)} aria-label="Cerrar">✕</button>
        </div>


        <nav className="nav">
          <div className="nav-group">
            <div className="nav-label">TALLER</div>
            <NavLink to="/" end>Inicio</NavLink>
            <NavLink to="/mesa">Mesa de trabajo</NavLink>
            <NavLink to="/mockups">Mockups 2D / 3D <span className="pill free">NUEVO</span></NavLink>
            <NavLink to="/bot">Bot asistente</NavLink>
            <NavLink to="/mis-disenos">Mis diseños</NavLink>
          </div>

          <div className="nav-group">
            <div className="nav-label">HERRAMIENTAS</div>
            {toolLinks.map((l) => (
              <NavLink key={l.to} to={l.to}>
                <span>{l.label}</span>
                <span className={`pill ${l.tag === 'IA' ? 'free' : 'pro'}`}>{UNLOCK_ALL ? 'ON' : l.tag}</span>
              </NavLink>
            ))}
          </div>

          <div className="nav-group">
            <div className="nav-label">SISTEMA</div>
            <NavLink to="/ajustes">Ajustes / Firebase</NavLink>
          </div>
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="left">
            <button className="mobile-only icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Abrir menú">☰</button>
            <strong style={{ color: '#fff' }}>Exodo</strong>
            <span className="hide-mobile">mesa de trabajos</span>
          </div>
          <div className="row topbar-actions">
                        {!installed && <button className="btn ghost small install-btn" onClick={installApp}>Instalar app</button>}
            {UNLOCK_ALL && <span className="badge-unlock hide-mobile">MODO PERSONAL · TODO DESBLOQUEADO</span>}
            <span className="small muted hide-mobile">
              {ready ? (user ? `Cuenta: ${user.email || user.displayName || 'conectada'}` : 'Sin cuenta (local)') : 'Firebase sin configurar'}
            </span>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
