import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Design = {
  id: string
  name: string
  dataUrl: string
  width: number
  height: number
  dpi: number
  createdAt: number
}

type State = {
  designs: Design[]
  addDesign: (d: Omit<Design, 'id' | 'createdAt'>) => Design
  removeDesign: (id: string) => void
  theme: 'dark' | 'light'
  setTheme: (t: 'dark' | 'light') => void
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      designs: [],
      addDesign: (d) => {
        const item: Design = { ...d, id: crypto.randomUUID(), createdAt: Date.now() }
        set({ designs: [item, ...get().designs].slice(0, 60) })
        return item
      },
      removeDesign: (id) => set({ designs: get().designs.filter((x) => x.id !== id) }),
      theme: 'dark',
      setTheme: (theme) => set({ theme }),
    }),
    { name: 'exodo-mesa-store' },
  ),
)
