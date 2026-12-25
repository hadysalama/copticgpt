// LiteRT-LM version 1 starts with a 32-byte preamble followed by a
// FlatBuffer containing the section types. The file extension alone does
// not distinguish the native Gallery decoder from the web decoder.
export type LiteReview = {
  issue?: string
  family?: 'E2B' | 'E4B'
  backend?: 'gpu' | 'cpu'
}
const invalid = 'This file is incomplete or is not a LiteRT-LM model. Choose the original .litertlm file.'
const bytes = (text: string) => new TextEncoder().encode(text)

function magic(view: DataView) {
  return bytes('LITERTLM').every((char, i) => view.getUint8(i) === char)
}

function gemmaFamily(size: number, name: string): LiteReview['family'] {
  if (size === 3486040064 || /gemma[ _-]*4[ _-]*e4b/i.test(name)) return 'E4B'
  if (size === 2481831936 || /gemma[ _-]*4[ _-]*e2b/i.test(name)) return 'E2B'
}

export async function inspectLiteModel(file: Blob, name = ''): Promise<LiteReview> {
  if (file.size < 40) return { issue: invalid }
  if (file.size >= 2 ** 32) return { issue: 'Choose a LiteRT browser model under 4 GiB.' }
  // Never follow a file-controlled offset outside the bounded header.
  const buffer = await file.slice(0, 16 * 1024).arrayBuffer()
  if (buffer.byteLength < 40) return { issue: invalid }
  const view = new DataView(buffer)
  if (!magic(view)) return { issue: invalid }
  if (view.getUint32(8, true) !== 1) return { issue: 'This version of LiteRT-LM needs a different runtime.' }
  const end = Number(view.getBigUint64(24, true))
  if (end < 40 || end >= file.size || end > 2 ** 24) return { issue: invalid }
  const tags = new TextDecoder().decode(buffer.slice(32, end))
  const family = gemmaFamily(file.size, name)
  if (tags.includes('tf_lite_artisan_text_decoder')) return { backend: 'gpu', family }
  const native = tags.includes('tf_lite_prefill_decode')
  if (native && family)
    return {
      family,
      issue:
        'This is the native Gemma 4 ' +
        family +
        ' file for Google AI Edge Gallery. Keep it for that app. CopticGPT needs a separate web or GGUF file. Renaming this one won’t convert it.',
    }
  if (
    /\b(?:npu|coreai|qualcomm|google[_-]tensor|intel)\b/i.test(name.replace(/_/g, '-')) ||
    /tf_lite_(?:mtp_)?aux\x00/.test(tags)
  )
    return { issue: 'This package needs a device-specific runtime. Choose a web model or a GGUF file.' }
  // Keep supporting generic LiteRT GPU packages. Only identify known
  // native decoders, including renamed Gallery files.
  if (native && tags.includes('tf_lite_per_layer_embedder') && tags.includes('tf_lite_mtp_drafter'))
    return { issue: 'This is a native LiteRT package. Choose a browser build or a GGUF file.' }
  return { backend: 'gpu', family }
}

export class LiteIssue extends Error {}

export async function checkLiteDevice() {
  if (!globalThis.caches || !navigator.serviceWorker?.controller)
    throw new LiteIssue('Open the app while online and wait for offline setup to finish, then try again.')
  if (!navigator.gpu || !(await navigator.gpu.requestAdapter().catch(() => null)))
    throw new LiteIssue('This browser has no usable WebGPU adapter. Choose a GGUF model to run on the CPU.')
}

export function liteFailure(error: unknown) {
  if (error instanceof LiteIssue) return error.message
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'The browser ran out of space. Free some storage or use a smaller model.'
  const detail = error instanceof Error ? error.message : ''
  if (/out of memory|bad.alloc|memory access|allocat|buffer size|memory limit|oom\b/i.test(detail))
    return 'The browser ran out of working memory. Close other tabs or choose a smaller model.'
  if (/webgpu|gpu device|adapter|shader|device (lost|limit)|binding size/i.test(detail))
    return 'This model needs graphics features or memory the browser couldn’t provide. Choose a smaller GGUF model.'
  return 'The browser couldn’t start this LiteRT build. Choose a web build for your device or a smaller GGUF model.'
}
