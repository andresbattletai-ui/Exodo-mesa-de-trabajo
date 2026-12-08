import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function ToolShell(props: {
  eyebrow: string
  title: string
  description: string
  badges?: string[]
  children: ReactNode
  right?: ReactNode
}) {
  const { eyebrow, title, description, badges = [], children, right } = props
  return (
    <div>
      <div className="tool-page-head">
        <div className="tool-breadcrumb"><Link to="/">Herramientas</Link><span>/</span><span style={{color:'#d0d0d5'}}>{title}</span></div>
        <div className="tool-title-row">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h1>{title}</h1>
            <div className="sub">{description}</div>
            {badges.length > 0 && <div className="tool-badges" style={{marginTop:14}}>{badges.map((b, i)=><span key={b} className={`badge ${i===0?'accent':'dark'}`}>{b}</span>)}</div>}
          </div>
          {right}
        </div>
      </div>
      {children}
    </div>
  )
}
