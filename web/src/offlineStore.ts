// WebKit can accept a Blob in put() and then abort the transaction. Keep
// v1 Blob installations readable, but write new model bytes as bounded records.
export type Installation = {
  model: Blob
  hash: string
  runtime?: Blob
  version: string
  imported?: boolean
  lite?: boolean
}
type Chunks = { id: string; size: number }
export type Stored = Omit<Installation, 'model'> & { model: Blob | Chunks }
type RecordData = Omit<Stored, 'runtime'> & { runtime?: ArrayBuffer | Blob }
const key = 'qwen' // existing v1 installation
const blockSize = 4 * 1024 * 1024
const range = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity])

export class StorageFailure extends Error {
  constructor(cause: unknown) {
    super(
      cause instanceof DOMException && cause.name === 'QuotaExceededError'
        ? 'There is not enough browser storage. Free space or choose a smaller model, then try again.'
        : 'Could not save the model on this device. Check site storage, leave private browsing or try a smaller model.',
    )
  }
}

async function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('copticgpt.offline', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('models')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function transaction(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => void,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('models', mode)
    const cancel = () => {
      try {
        tx.abort()
      } catch {
        /* already committed */
      }
    }
    signal?.addEventListener('abort', cancel, { once: true })
    tx.oncomplete = () => {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }
    tx.onabort = () => {
      signal?.removeEventListener('abort', cancel)
      reject(tx.error ?? signal?.reason)
    }
    try {
      action(tx.objectStore('models'))
    } catch (error) {
      cancel()
      reject(error)
    }
  })
}

export async function readModel(): Promise<Stored | undefined> {
  const db = await open()
  try {
    let get!: IDBRequest<RecordData | undefined>
    await transaction(db, 'readonly', (store) => {
      get = store.get(key)
    })
    const data = get.result
    if (!data) return
    const runtime = data.runtime
    return {
      ...data,
      runtime: runtime instanceof ArrayBuffer ? new Blob([runtime], { type: 'application/wasm' }) : runtime,
    }
  } finally {
    db.close()
  }
}

// Reading the catalog and checking readiness never loads the model itself.
export async function restoreModel(data: Stored, signal: AbortSignal): Promise<Installation> {
  const model = data.model
  if (model instanceof Blob) return { ...data, model }
  const db = await open()
  try {
    const parts: Blob[] = []
    await transaction(
      db,
      'readonly',
      (store) => {
        const request = store.openCursor(range(model.id))
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor) return
          parts.push(new Blob([cursor.value]))
          cursor.continue()
        }
      },
      signal,
    )
    const file = new Blob(parts, { type: 'application/octet-stream' })
    if (file.size !== model.size) throw new Error('Incomplete model')
    return { ...data, model: file }
  } finally {
    db.close()
  }
}

// The pointer and previous chunks change in one transaction. A canceled,
// interrupted or unverified replacement cannot displace the installed model.
async function commit(db: IDBDatabase, data?: RecordData, signal?: AbortSignal) {
  await transaction(
    db,
    'readwrite',
    (store) => {
      const old = store.get(key)
      old.onsuccess = () => {
        const previous: RecordData | undefined = old.result
        if (previous && !(previous.model instanceof Blob)) store.delete(range(previous.model.id))
        if (data) {
          store.put(data, key)
          if (!(data.model instanceof Blob)) store.delete('staging:' + data.model.id)
        } else store.delete(key)
      }
    },
    signal,
  )
}

export async function removeModel() {
  const db = await open()
  try {
    await commit(db)
  } finally {
    db.close()
  }
}

export async function saveModel(
  data: Omit<Stored, 'model'>,
  bytes: AsyncIterable<Uint8Array>,
  signal: AbortSignal,
  onSave: () => void,
  validate?: (stored: Stored) => Promise<void>,
): Promise<Stored> {
  const db = await open().catch((error) => {
    throw new StorageFailure(error)
  })
  const id = crypto.randomUUID()
  const staging = 'staging:' + id
  let count = 0,
    size = 0
  const write = async (action: (store: IDBObjectStore) => void) => {
    try {
      await transaction(db, 'readwrite', action, signal)
    } catch (error) {
      throw new StorageFailure(error)
    }
  }
  try {
    // A browser kill can strand an uncommitted download. Reclaim only old
    // staging generations, never another tab's fresh download or a live model.
    await write((store) => {
      const stale = store.openCursor(IDBKeyRange.bound('staging:', 'staging;'))
      stale.onsuccess = () => {
        const cursor = stale.result
        if (!cursor) return
        if (Date.now() - cursor.value > 24 * 60 * 60 * 1000) {
          store.delete(range(String(cursor.key).slice('staging:'.length)))
          cursor.delete()
        }
        cursor.continue()
      }
      store.put(Date.now(), staging)
    })
    const block = new Uint8Array(blockSize)
    let used = 0
    for await (const chunk of bytes) {
      signal.throwIfAborted()
      for (let offset = 0; offset < chunk.length;) {
        const n = Math.min(chunk.length - offset, blockSize - used)
        block.set(chunk.subarray(offset, offset + n), used)
        offset += n
        size += n
        used += n
        if (used === blockSize) {
          await write((store) => store.put(block.buffer, [id, count++]))
          used = 0
        }
      }
    }
    signal.throwIfAborted()
    if (!size) throw new Error('Empty model')
    if (used) await write((store) => store.put(block.buffer.slice(0, used), [id, count]))
    onSave()
    const record = { ...data, model: { id, size } }
    // Test a new format on the actual device before replacing a working file.
    if (validate) await validate(record)
    signal.throwIfAborted()
    const runtime = await data.runtime?.arrayBuffer()
    try {
      await commit(db, { ...record, runtime }, signal)
    } catch (error) {
      throw new StorageFailure(error)
    }
    return record
  } catch (error) {
    await transaction(db, 'readwrite', (store) => {
      store.delete(range(id))
      store.delete(staging)
    }).catch(() => {})
    throw error
  } finally {
    db.close()
  }
}
