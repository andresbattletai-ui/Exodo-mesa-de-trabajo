export const APP_NAME = 'Exodo mesa de trabajos'
export const APP_SHORT = 'Exodo Mesa'
export const UNLOCK_ALL = (import.meta.env.VITE_UNLOCK_ALL ?? 'true') === 'true'

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'exodo-mesa-de-trabajo.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'exodo-mesa-de-trabajo',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'exodo-mesa-de-trabajo.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
}

export const firebaseReady = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)
