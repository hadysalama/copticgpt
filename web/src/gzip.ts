// Older iOS web views have streams but no built-in gzip decoder. Keep both
// paths streaming so an imported library never expands into one large buffer.
export async function gzipReader(blob: Blob, limit: number, signal?: AbortSignal) {
  if (typeof DecompressionStream === 'function')
    return blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader()

  const { Gunzip } = await import('fflate')
  const invalid = () => {
    throw Error('Invalid gzip archive')
  }
  if (blob.size < 18) invalid()
  const footer = new DataView(await blob.slice(-8).arrayBuffer())
  const expected = footer.getUint32(4, true)
  if (expected > limit) invalid()
  // One gzip member per CopticGPT file. fflate checks the compressed data,
  // but leaves the gzip trailer (uncompressed length and CRC32) to the caller.
  const table = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
    return i
  })
  let length = 0,
    crc = 0xffffffff,
    position = 0
  let block = new Uint8Array(0)
  let offset = 0
  let decoder: InstanceType<typeof Gunzip>
  return new ReadableStream<Uint8Array>({
    start(controller) {
      decoder = new Gunzip((data) => {
        if (!data.length) return
        length += data.length
        if (length > expected || length > limit) invalid()
        for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 255] ^ (crc >>> 8)
        controller.enqueue(data)
      })
      decoder.onmember = invalid
    },
    async pull(controller) {
      const previous = length,
        start = position
      // A header or an empty deflate block may produce no output. Don't leave
      // a read pending forever, or keep buffering an unterminated header.
      while (length === previous) {
        signal?.throwIfAborted()
        if (offset === block.length) {
          block = new Uint8Array(await blob.slice(position, position + 512 * 1024).arrayBuffer())
          offset = 0
        }
        const part = block.subarray(offset, offset + 4096)
        if (!part.length || position - start >= 128 * 1024) invalid()
        offset += part.length
        position += part.length
        const done = position === blob.size
        decoder.push(part, done)
        if (done) {
          if (length !== expected || (crc ^ 0xffffffff) >>> 0 !== footer.getUint32(0, true)) invalid()
          controller.close()
          return
        }
      }
    },
  }).getReader()
}
