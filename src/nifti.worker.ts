import { readNifti } from './nifti.ts'
self.onmessage = async ({ data }: MessageEvent<File>) => {
  try {
    const volume = await readNifti(data)
    self.postMessage({ volume }, { transfer: [volume.pixels.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'NIfTI 读取失败' })
  }
}
