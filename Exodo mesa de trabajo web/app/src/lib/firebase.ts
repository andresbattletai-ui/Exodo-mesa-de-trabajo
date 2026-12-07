import { initializeApp, getApps } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'
import { firebaseConfig, firebaseReady } from './config'

const app = firebaseReady ? (getApps()[0] ?? initializeApp(firebaseConfig)) : null

export const auth = app ? getAuth(app) : null
export const googleProvider = new GoogleAuthProvider()
export const db = app ? getFirestore(app) : null
export const storage = app ? getStorage(app) : null
export { app, firebaseReady }
