import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

type Msg = { role: 'bot' | 'user'; text: string }

const quick = [
  { label: 'Quitar fondo', to: '/tools/quitar-fondo', text: 'Quiero quitar el fondo de un diseño.' },
  { label: 'Armar pliego', to: '/mesa', text: 'Quiero armar un pliego DTF.' },
  { label: 'Semitono', to: '/tools/semitono', text: 'Quiero hacer un semitono DTF.' },
  { label: 'Ampliar imagen', to: '/tools/upscale', text: 'Quiero ampliar una imagen a 300 DPI.' },
  { label: 'Vectorizar', to: '/tools/vectorizar', text: 'Quiero vectorizar un logo.' },
]

function reply(input: string): { text: string; to?: string } {
  const t = input.toLowerCase()
  if (t.includes('fondo') || t.includes('quitar')) return { text: 'Listo. Te llevo a Quitar fondo: subí tu imagen y exportá el PNG transparente.', to: '/tools/quitar-fondo' }
  if (t.includes('pliego') || t.includes('mesa') || t.includes('lamina') || t.includes('lámina')) return { text: 'Te abro la Mesa de trabajo para armar el pliego (capas, medidas y exportación).', to: '/mesa' }
  if (t.includes('semi') || t.includes('halftone') || t.includes('trama')) return { text: 'Vamos a Semitono DTF. Ajustá LPI/ángulo/tamaño y descargá.', to: '/tools/semitono' }
  if (t.includes('ampli') || t.includes('upscale') || t.includes('dpi') || t.includes('resol')) return { text: 'Te llevo a Ampliar / Super resolución para escalar x2/x4.', to: '/tools/upscale' }
  if (t.includes('vector')) return { text: 'Te llevo a Vectorizar para convertir tu imagen a SVG.', to: '/tools/vectorizar' }
  if (t.includes('calado') || t.includes('blanco')) return { text: 'Te llevo a Calado/Knockout para quitar un color por tolerancia.', to: '/tools/calado' }
  if (t.includes('color') || t.includes('curva') || t.includes('contraste')) return { text: 'Te llevo a Color y curvas para ajustar la imagen.', to: '/tools/color' }
  if (t.includes('nesting') || t.includes('acomod')) return { text: 'Te llevo a Armar pliego / Nesting para acomodar varios diseños.', to: '/tools/gangsheet' }
  return { text: 'Puedo ayudarte con: quitar fondo, ampliar, semitono, calado, color/curvas, vectorizar, nesting o abrir la Mesa. ¿Qué querés hacer?' }
}

export default function Bot() {
  const nav = useNavigate()
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: 'bot', text: 'Hola, soy el asistente de Exodo mesa de trabajos (modo personal). Decime qué querés hacer y te llevo a la herramienta.' },
  ])
  const [input, setInput] = useState('')

  function send(text: string) {
    const value = text.trim()
    if (!value) return
    const r = reply(value)
    setMsgs((m) => [...m, { role: 'user', text: value }, { role: 'bot', text: r.text }])
    setInput('')
    const dest = r.to
    if (dest) setTimeout(() => nav(dest), 450)
  }

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">ASISTENTE</div>
        <h2>Bot asistente</h2>
        <p>Modo A (local, sin costo): guía tu flujo y abre la herramienta correcta. Más adelante se puede conectar a una IA con tu clave (modo B).</p>
      </div>
      <div className="panel" style={{ maxWidth: 920 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 280, marginBottom: 14 }}>
          {msgs.map((m, i) => (
            <div key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '80%', padding: '10px 12px', borderRadius: 12, background: m.role === 'user' ? '#2a3318' : '#1b1b1b', border: '1px solid #333', lineHeight: 1.5 }}>
              {m.text}
            </div>
          ))}
        </div>
        <div className="row" style={{ marginBottom: 12 }}>
          {quick.map((q) => (
            <button key={q.to} className="btn secondary small" onClick={() => send(q.text)}>{q.label}</button>
          ))}
        </div>
        <div className="row">
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ej: quitar fondo a esta imagen / armar un pliego de 58 cm..." style={{ flex: 1 }} onKeyDown={(e) => e.key === 'Enter' && send(input)} />
          <button className="btn" onClick={() => send(input)}>Enviar</button>
        </div>
      </div>
    </div>
  )
}
