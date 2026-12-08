# Exodo mesa de trabajos

Réplica personal (uso propio) de un taller DTF web: Mesa de pliegos + herramientas de imagen.  
**Sin cobros, sin comunidad, todo desbloqueado.**

## Stack
- Frontend: Vite + React + TypeScript (deploy en Vercel)
- Backend personal: Firebase (Auth, Firestore, Storage) — proyecto `exodo-mesa-de-trabajo`
- Modo: `VITE_UNLOCK_ALL=true` (todas las herramientas habilitadas)

## Requisitos
- Node.js 20+
- Cuenta Firebase (proyecto creado) y (luego) Vercel

## Configurar Firebase
1. En Firebase Console crea/abre el proyecto `exodo-mesa-de-trabajo`.
2. Habilita: **Authentication** (Email/Google), **Firestore**, **Storage**.
3. En "Project settings" crea una app Web y copia la config.
4. Crea `app/.env.local` basado en `app/.env.example` y pega tus valores.
5. (Opcional, recomendado) Despliega reglas:
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase deploy --only firestore:rules,storage:rules
   ```

## Ejecutar local
```bash
cd app
npm install
npm run dev
```
Abre http://localhost:5173

## Build
```bash
cd app
npm run build
npm run preview
```

## Subir a GitHub (lo haces tú)
```bash
git init
git add .
git commit -m "Exodo mesa de trabajos: base"
git branch -M main
git remote add origin <TU_REPO_GITHUB>
git push -u origin main
```

## Desplegar en Vercel
- Importa el repo en Vercel.
- Root Directory: `app`
- Build Command: `npm run build`
- Output Directory: `dist`
- Variables de entorno: las de `app/.env.example` (y `VITE_UNLOCK_ALL=true`).

## Estructura
```text
app/                 # frontend (Vercel root)
  src/pages/         # Home, Mesa, Bot, tools
  src/components/    # UI reutilizable
  src/tools/         # lógica de herramientas (cliente)
  src/lib/           # firebase, utilidades imagen
functions/           # (opcional) Cloud Functions para IA pesada
workers/             # (opcional) worker Python (Real-ESRGAN/SAM)
firebase.json
firestore.rules
storage.rules
```

## Notas
- Herramientas de imagen (semitono, calado, color, mesa, nesting básico, quitar fondo) funcionan en el navegador.
- Upscale/Vectorizar/despiece/Bot pueden usar modo local (cliente) o conectarse a una API con tu clave (configurable). Por defecto funciona en modo A (sin costo/servidor).

## Nota sobre Storage (plan Spark)
El proyecto está preparado para funcionar **sin Firebase Storage** (porque Storage puede pedir plan Blaze).
- Funciona sin Storage: Auth, Firestore, guardar/cargar **Mesas** en la nube, exportar PNG/JSON, diseños locales.
- Cuando actives Storage (Blaze): se habilita subir diseños a la nube desde la app (función `saveDesign` ya está lista).

## Modo A/B (resumen)
- **A (activo):** todo local/navegador, sin costo ni APIs externas. Recomendado.
- **B (opcional):** conectar tu API key (Replicate/OpenAI/etc.) para upscale/despiece/bot de mayor calidad. Se configura por env/secrets.
