import type { StateStorage } from 'zustand/middleware'

const DB_NAME = 'inactive-chemist-db'
const STORE_NAME = 'kv'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Không mở được IndexedDB'))
  })
  return dbPromise
}

/**
 * Storage bất đồng bộ dùng IndexedDB cho Zustand `persist`:
 * - Không chặn luồng chính (Main Thread) khi lưu các trang PDF chứa nhiều ảnh Base64 lớn.
 * - Tự động migrate dữ liệu cũ từ `localStorage` sang IndexedDB ở lần mở đầu tiên.
 */
export const idbStorage: StateStorage = {
  async getItem(name: string): Promise<string | null> {
    try {
      const db = await openDb()
      const val = await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const req = tx.objectStore(STORE_NAME).get(name)
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null)
        req.onerror = () => reject(req.error)
      })
      if (val !== null) return val
    } catch {
      // Fallback sang localStorage nếu IndexedDB bị chặn
    }

    // Tự động chuyển dữ liệu cũ từ localStorage (nếu có) sang IndexedDB
    try {
      const legacy = window.localStorage.getItem(name)
      if (legacy !== null) {
        void idbStorage.setItem(name, legacy)
        return legacy
      }
    } catch {
      // Bỏ qua
    }
    return null
  },

  async setItem(name: string, value: string): Promise<void> {
    try {
      const db = await openDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(value, name)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch {
      // Fallback an toàn
      try {
        window.localStorage.setItem(name, value)
      } catch {
        // Bỏ qua nếu vượt quota localStorage
      }
    }
  },

  async removeItem(name: string): Promise<void> {
    try {
      const db = await openDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).delete(name)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch {
      // Bỏ qua
    }
    try {
      window.localStorage.removeItem(name)
    } catch {
      // Bỏ qua
    }
  },
}
