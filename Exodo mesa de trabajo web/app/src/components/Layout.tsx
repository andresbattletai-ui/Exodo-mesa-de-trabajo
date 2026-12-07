import { NavLink, Outlet } from 'react-router-dom'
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
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">EX</div>
          <div>
            <h1>{APP_NAME}</h1>
            <small>Taller DTF personal</small>
          </div>
        </div>

        <nav className="nav">
          <div className="nav-group">
            <div className="nav-label">TALLER</div>
            <NavLink to="/" end>Inicio</NavLink>
            <NavLink to="/mesa">Mesa de trabajo</NavLink>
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
            <strong style={{ color: '#fff' }}>Exodo</strong>
            <span>mesa de trabajos</span>
          </div>
          <div className="row">
            {UNLOCK_ALL && <span className="badge-unlock">MODO PERSONAL · TODO DESBLOQUEADO</span>}
            <span className="small muted" style={{ marginLeft: 8 }}>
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
