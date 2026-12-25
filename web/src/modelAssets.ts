// Native packages contain the executable runtime. A WKWebView using the
// capacitor: scheme cannot rely on a service worker or on Cache Storage.
export const bundledRuntime = import.meta.env?.VITE_NATIVE_APP === '1'
// (module (func (result v128) i32.const 0 i8x16.splat))
export function supportsSIMD() {
  try {
    return WebAssembly.validate(
      Uint8Array.of(
        0,
        97,
        115,
        109,
        1,
        0,
        0,
        0,
        1,
        5,
        1,
        96,
        0,
        1,
        123,
        3,
        2,
        1,
        0,
        10,
        8,
        1,
        6,
        0,
        65,
        0,
        253,
        15,
        11,
      ),
    )
  } catch {
    return false
  }
}
export const canUseRuntime = () =>
  bundledRuntime ? !!globalThis.indexedDB : !!(globalThis.caches && navigator.serviceWorker?.controller)

type Part = { path: string; size: number; hash: string }
type Pack = {
  has(file: Part): Promise<boolean>
  save(file: Part, blob: Blob, signal?: AbortSignal): Promise<void>
}

const mime = (file: Part) => (file.path.endsWith('.json') ? 'application/json' : 'application/octet-stream')
const headers = (file: Part) => ({
  'Content-Type': mime(file),
  'Content-Length': String(file.size),
  'X-Coptic-Hash': file.hash,
})

// WKWebView can accept Blob writes but then abort the transaction. Use
// bounded ArrayBuffer records for verified data. A file is ready only when
// every block for that version is present, without loading the model.
const blockSize = 4 * 1024 * 1024
const blocks = (file: Part) => Math.ceil(file.size / blockSize)
const keys = (file: Part) =>
  IDBKeyRange.bound([file.path, file.hash, 0], [file.path, file.hash, blocks(file) - 1])

async function access<T>(
  name: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => () => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(name, 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('assets')
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const db = opening.result
      try {
        const tx = db.transaction('assets', mode)
        tx.onabort = () => reject(tx.error ?? Error('Model storage unavailable.'))
        try {
          const result = operation(tx.objectStore('assets'))
          tx.oncomplete = () => resolve(result())
        } catch (error) {
          tx.abort()
          reject(error)
        }
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function openModelPack(name: string, root: string): Promise<Pack> {
  if (!bundledRuntime) {
    const cache = await caches.open(name)
    return {
      async has(file) {
        const saved = await cache.match(root + file.path)
        return (
          saved?.headers.get('X-Coptic-Hash') === file.hash &&
          Number(saved.headers.get('Content-Length')) === file.size
        )
      },
      save: (file, blob) => cache.put(root + file.path, new Response(blob, { headers: headers(file) })),
    }
  }
  return {
    has: (file) =>
      access(name, 'readonly', (store) => {
        const count = store.count(keys(file))
        return () => count.result === blocks(file)
      }),
    async save(file, blob, signal) {
      if (file.size !== blob.size) throw Error('Unexpected model file size.')
      try {
        for (let i = 0; i < blocks(file); i++) {
          signal?.throwIfAborted()
          const data = await blob.slice(i * blockSize, (i + 1) * blockSize).arrayBuffer()
          signal?.throwIfAborted()
          await access(name, 'readwrite', (store) => {
            store.put(data, [file.path, file.hash, i])
            return () => undefined
          })
        }
      } catch (error) {
        await access(name, 'readwrite', (store) => {
          store.delete(keys(file))
          return () => undefined
        }).catch(() => {})
        throw error
      }
    },
  }
}

export async function hasModelPack(name: string) {
  return bundledRuntime ? !!globalThis.indexedDB : !!globalThis.caches && caches.has(name)
}

export async function clearModelPack(name: string) {
  if (!bundledRuntime) return void (await caches.delete(name))
  await access(name, 'readwrite', (store) => {
    store.clear()
    return () => undefined
  })
}

export async function readModelFile(name: string, file: Part) {
  const parts = await access(name, 'readonly', (store) => {
    const data: Blob[] = []
    const request = store.openCursor(keys(file))
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      if (!(cursor.value instanceof ArrayBuffer)) return store.transaction.abort()
      data.push(new Blob([cursor.value]))
      cursor.continue()
    }
    return () => data
  })
  const blob = new Blob(parts)
  if (parts.length !== blocks(file) || blob.size !== file.size) throw Error('Missing model file.')
  return new Response(blob, { headers: headers(file) })
}
