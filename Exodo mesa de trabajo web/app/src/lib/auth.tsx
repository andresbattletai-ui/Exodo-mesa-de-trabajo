import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth'
import { auth, googleProvider, firebaseReady } from './firebase'

type AuthCtx = {
  user: User | null
  loading: boolean
  ready: boolean
  signInGoogle: () => Promise<void>
  signInEmail: (email: string, pass: string) => Promise<void>
  signUpEmail: (email: string, pass: string) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthCtx>({
  user: null,
  loading: true,
  ready: false,
  signInGoogle: async () => {},
  signInEmail: async () => {},
  signUpEmail: async () => {},
  signOut: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(firebaseReady)

  useEffect(() => {
    if (!auth) { setLoading(false); return }
    return onAuthStateChanged(auth, (u) => { setUser(u); setLoading(false) })
  }, [])

  const value = useMemo<AuthCtx>(() => ({
    user,
    loading,
    ready: firebaseReady,
    signInGoogle: async () => { if (!auth) throw new Error('Firebase no configurado'); await signInWithPopup(auth, googleProvider) },
    signInEmail: async (email, pass) => { if (!auth) throw new Error('Firebase no configurado'); await signInWithEmailAndPassword(auth, email, pass) },
    signUpEmail: async (email, pass) => { if (!auth) throw new Error('Firebase no configurado'); await createUserWithEmailAndPassword(auth, email, pass) },
    signOut: async () => { if (!auth) return; await fbSignOut(auth) },
  }), [user, loading])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() { return useContext(Ctx) }
