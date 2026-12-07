import { useState } from 'react'
import { APP_NAME, UNLOCK_ALL, firebaseConfig, firebaseReady } from '../lib/config'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'

export default function Settings() {
  const { theme, setTheme, designs } = useStore()
  const { user, ready, loading, signInGoogle, signInEmail, signUpEmail, signOut } = useAuth()
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg('')
    try { await fn() } catch (e: unknown) { setMsg(e instanceof Error ? e.message : 'Error') }
    finally { setBusy(false) }
  }

  return (
    <div>
      <div className="hero">
        <div className="eyebrow">SISTEMA</div>
        <h2>Ajustes</h2>
        <p>Configuración local de {APP_NAME}. El modo personal mantiene todo desbloqueado.</p>
      </div>
      <div className="tool-layout">
        <div className="panel">
          <h3>Estado</h3>
          <div className="field"><label>Modo</label><div className="notice">{UNLOCK_ALL ? 'Personal / Todo desbloqueado (sin créditos ni cobros)' : 'Bloqueado por plan'}</div></div>
          <div className="field"><label>Tema</label>
            <div className="row">
              <button className={`btn ${theme === 'dark' ? '' : 'secondary'}`} onClick={() => setTheme('dark')}>Oscuro</button>
              <button className={`btn ${theme === 'light' ? '' : 'secondary'}`} onClick={() => setTheme('light')}>Claro</button>
            </div>
            <div className="hint">Tema oscuro recomendado (base principal).</div>
          </div>
          <div className="field"><label>Diseños locales</label><div className="muted">{designs.length} guardados en este navegador</div></div>

          <div className="section-title">CUENTA (FIREBASE)</div>
          {!ready ? (
            <div className="notice warn">Firebase no configurado. Completá <code>app/.env.local</code> con la config Web del proyecto <b>exodo-mesa-de-trabajo</b> y reiniciá <code>npm run dev</code>.</div>
          ) : loading ? (
            <div className="muted">Cargando sesión...</div>
          ) : user ? (
            <div>
              <div className="notice">Conectado como <b>{user.email || user.displayName || user.uid}</b></div>
              <div className="row" style={{marginTop:10}}>
                <button className="btn secondary" onClick={() => run(signOut)} disabled={busy}>Cerrar sesión</button>
              </div>
            </div>
          ) : (
            <div>
              <div className="notice warn" style={{marginBottom:12}}>Sin sesión. Podés usar la app en local, o iniciar sesión para guardar mesas/diseños en Firebase.</div>
              <div className="field"><label>Email</label><input value={email} onChange={e=>setEmail(e.target.value)} placeholder="tu@email.com" /></div>
              <div className="field"><label>Contraseña</label><input type="password" value={pass} onChange={e=>setPass(e.target.value)} placeholder="••••••••" /></div>
              <div className="row">
                <button className="btn" disabled={busy || !email || !pass} onClick={() => run(() => signInEmail(email, pass))}>Entrar</button>
                <button className="btn secondary" disabled={busy || !email || !pass} onClick={() => run(() => signUpEmail(email, pass))}>Crear cuenta</button>
              </div>
              <div className="row" style={{marginTop:10}}>
                <button className="btn ghost" disabled={busy} onClick={() => run(signInGoogle)}>Entrar con Google</button>
              </div>
              <div className="hint" style={{marginTop:8}}>Para Google, habilitá el proveedor Google en Firebase Auth. Para email/contraseña, habilitá "Correo electrónico/contraseña".</div>
            </div>
          )}
          {msg && <div className="notice err" style={{marginTop:12}}>{msg}</div>}
        </div>

        <div className="panel">
          <h3>Firebase (exodo-mesa-de-trabajo)</h3>
          {!firebaseReady ? (
            <div className="notice warn">
              Firebase no está configurado todavía. Las herramientas funcionan en local. Para conectarlo:
              <ol style={{ margin: '8px 0 0 18px', lineHeight: 1.8 }}>
                <li>Abrí Firebase Console y seleccioná el proyecto <b>exodo-mesa-de-trabajo</b> (o crealo con ese ID).</li>
                <li>Habilitá <b>Authentication</b> (Email/Password y/o Google), <b>Firestore Database</b> y <b>Storage</b>.</li>
                <li>En Configuración del proyecto → "Tus apps" → Web, copiá la config.</li>
                <li>Pegá los valores en <code>app/.env.local</code> (hay plantilla en <code>.env.example</code>).</li>
                <li>Reiniciá <code>npm run dev</code>.</li>
                <li>Desplegá reglas: <code>firebase deploy --only firestore:rules,storage:rules</code>.</li>
              </ol>
            </div>
          ) : (
            <div className="notice">Firebase configurado para <b>{firebaseConfig.projectId}</b>. {user ? 'Sesión activa.' : 'Listo para iniciar sesión.'}</div>
          )}
          <div className="field" style={{ marginTop: 14 }}>
            <label>Valores detectados</label>
            <pre style={{ whiteSpace: 'pre-wrap', color: '#bbb', fontSize: 12, lineHeight: 1.7, margin: 0 }}>
{`projectId: ${firebaseConfig.projectId || '(vacío)'}
authDomain: ${firebaseConfig.authDomain || '(vacío)'}
storageBucket: ${firebaseConfig.storageBucket || '(vacío)'}
apiKey: ${firebaseConfig.apiKey ? 'configurada' : '(falta)'}
unlockAll: ${String(UNLOCK_ALL)}`}
            </pre>
          </div>

          <div className="section-title">OPCIONES A / B (modo de IA)</div>
          <div className="notice" style={{lineHeight:1.8}}>
            <b>Opción A (activa, recomendada para empezar):</b> todo funciona en tu navegador/PC, sin servidor de IA y sin costo. Quitar fondo, semitono, calado, color, vectorizar básico, mesa y nesting básico corren local. Ampliar usa reescalado + nitidez (local).<br/><br/>
            <b>Opción B (máxima calidad):</b> conectamos APIs/modelos externos con <i>tu clave</i> (ej. Replicate/OpenAI/HF) o un worker Python propio para: super resolución Real-ESRGAN, despiece tipo SAM, vectorizado pro, bot IA real y generación/efectos. Es mejor calidad, pero consume tu cuota de esas APIs. Se configura con variables <code>VITE_*</code> / secrets y funciones en <code>functions/</code>.
          </div>
        </div>
      </div>
    </div>
  )
}
