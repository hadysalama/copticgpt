import { scanEarlyTexts } from './earlyScan.ts'

self.onmessage = async (event: MessageEvent<string>) => {
  try {
    self.postMessage(await scanEarlyTexts(event.data))
  } catch {
    self.postMessage(null)
  }
}
