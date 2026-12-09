import { Link } from 'react-router-dom'

const tools = [
  { to: '/mesa', icon: '▦', title: 'Mesa de trabajo', desc: 'Armá pliegos DTF: capas, medidas, bobina, ordenar y exportar PNG 300 DPI.', tag: 'GRATIS' },
  { to: '/mockups', icon: '◧', title: 'Mockups 2D / 3D', desc: 'Mockups de franelas, oversize, tazas, tote bags y tarjetas. Coloca diseño, cambia color y fondo, exporta PNG.', tag: 'NUEVO' },
  { to: '/tools/quitar-fondo', icon: '✂', title: 'Quitar fondo', desc: 'Elimina el fondo de una imagen con IA en el navegador. Exporta PNG transparente.', tag: 'IA' },
  { to: '/tools/upscale', icon: '⬆', title: 'Ampliar / Super resolución', desc: 'Escala x2/x4 y mejora nitidez para impresión DTF.', tag: 'IA' },
  { to: '/tools/semitono', icon: '◍', title: 'Semitono DTF', desc: 'Halftone por tamaño/ángulo/forma. Ideal para degradados y camisetas.', tag: 'PRO' },
  { to: '/tools/calado', icon: '◌', title: 'Calado / Knockout', desc: 'Quita un color (blanco/negro) o rango por tolerancia para calar diseños.', tag: 'PRO' },
  { to: '/tools/color', icon: '◐', title: 'Color y curvas', desc: 'Brillo, contraste, saturación, curvas y niveles. Ajuste rápido para DTF.', tag: 'PRO' },
  { to: '/tools/vectorizar', icon: '⌘', title: 'Vectorizar', desc: 'Convierte imagen a SVG (trazado). Útil para logos y cortes.', tag: 'PRO' },
  { to: '/tools/gangsheet', icon: '▣', title: 'Armar pliego / Nesting', desc: 'Acomoda varios diseños en una lámina (ancho de bobina) y exporta.', tag: 'PRO' },
  { to: '/tools/semitransparencias', icon: '░', title: 'Semitransparencias', desc: 'Aplica trama de puntos/líneas para transparencias DTF.', tag: 'PRO' },
  { to: '/tools/efectos', icon: '◈', title: 'Despiece / Geometría / Efectos', desc: 'Utilidades extra: despiece por color, geometría de tinta, efecto rápido.', tag: 'PRO' },
  { to: '/bot', icon: '●', title: 'Bot asistente', desc: 'Asistente de flujo de trabajo: te guía y abre herramientas. (Modo A local).', tag: 'BOT' },
]

export default function Home() {
  return (
    <div>
      <div className="hero">
        <div className="eyebrow">EXODO · TALLER DTF PERSONAL</div>
        <h2>Tu mesa de trabajo, con todas las herramientas desbloqueadas.</h2>
        <p>
          Versión personal para tu empresa. Armá pliegos, quitá fondos, hacé semitonos, calados,
          ajustes de color y más. Sin cobros ni créditos: todo habilitado.
        </p>
        <div className="row" style={{ marginTop: 18 }}>
          <Link className="btn" to="/mesa">Abrir Mesa</Link>
          <Link className="btn secondary" to="/tools/quitar-fondo">Quitar fondo</Link>
        </div>
      </div>

      <div className="section-title">HERRAMIENTAS</div>
      <div className="grid">
        {tools.map((t) => (
          <Link key={t.to} to={t.to} className="card">
            <div className="icon">{t.icon}</div>
            <h3>{t.title}</h3>
            <p>{t.desc}</p>
            <div className="meta">
              <span>{t.tag}</span>
              <span style={{ color: 'var(--accent)' }}>Abrir →</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
