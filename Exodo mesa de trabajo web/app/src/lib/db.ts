import { collection, deleteDoc, doc, getDocs, orderBy, query, setDoc, serverTimestamp } from 'firebase/firestore'
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage'
import { db, storage } from './firebase'

export type CloudDesign = {
  id: string
  name: string
  url: string
  storagePath: string
  width: number
  height: number
  dpi: number
  createdAt?: unknown
}

export type MesaDoc = {
  id: string
  name: string
  rollCm: number
  sheetCm: number
  dpi: number
  items: unknown[]
  updatedAt?: unknown
}

function requireDb() {
  if (!db) throw new Error('Firebase no configurado')
  return db
}
function requireStorage() {
  if (!storage) throw new Error('Firebase Storage no configurado')
  return storage
}

export async function saveDesign(uid: string, file: Blob, meta: { name: string; width: number; height: number; dpi: number }) {
  // Storage requiere plan Blaze en proyectos nuevos. Esta función queda lista para cuando
  // actives Storage; mientras tanto, guardá diseños en local (Mis diseños) o exportá PNG.
  if (!storage) throw new Error('Firebase Storage no está configurado/activo. Guardá el diseño en local.')
  const id = crypto.randomUUID()
  const safe = meta.name.replace(/[^a-zA-Z0-9._-]+/g, '_')
  const storagePath = `users/${uid}/designs/${id}-${safe}`
  const storageRef = ref(storage, storagePath)
  await uploadBytes(storageRef, file, { contentType: file.type || 'image/png' })
  const url = await getDownloadURL(storageRef)
  const data: CloudDesign = { id, name: meta.name, url, storagePath, width: meta.width, height: meta.height, dpi: meta.dpi, createdAt: serverTimestamp() }
  await setDoc(doc(requireDb(), 'users', uid, 'designs', id), data)
  return data
}

export async function listDesigns(uid: string): Promise<CloudDesign[]> {
  const q = query(collection(requireDb(), 'users', uid, 'designs'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => d.data() as CloudDesign)
}

export async function deleteDesign(uid: string, design: CloudDesign) {
  await deleteDoc(doc(requireDb(), 'users', uid, 'designs', design.id))
  if (design.storagePath) {
    try { await deleteObject(ref(requireStorage(), design.storagePath)) } catch { /* ignore */ }
  }
}

export async function saveMesa(uid: string, mesa: MesaDoc) {
  await setDoc(doc(requireDb(), 'users', uid, 'mesas', mesa.id), { ...mesa, updatedAt: serverTimestamp() })
}

export async function listMesas(uid: string): Promise<MesaDoc[]> {
  const q = query(collection(requireDb(), 'users', uid, 'mesas'), orderBy('updatedAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => d.data() as MesaDoc)
}
