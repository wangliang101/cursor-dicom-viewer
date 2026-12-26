import { compete, type Crop } from './editing.ts'
self.onmessage = (e: MessageEvent<Crop>) => {
  try {
    self.postMessage(compete(e.data))
  } catch (err) {
    self.postMessage({ error: (err as Error).message })
  }
}
