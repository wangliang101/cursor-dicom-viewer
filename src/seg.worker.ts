import { readSEG, writeSEG, type SegSlice } from './seg.ts'
import type { Point } from './volume.ts'

export type SegRequest = { rows: SegSlice[] } & ({ file: File } | { points: Point[]; step: number })
export type SegReply = ReturnType<typeof readSEG> | ReturnType<typeof writeSEG> | { error: string }

self.onmessage = async ({ data }: MessageEvent<SegRequest>) => {
  try {
    if ('file' in data) {
      if (data.file.size > 16 * 1024 * 1024) throw Error('SEG 超过 16 MiB')
      const bytes = new Uint8Array(await data.file.arrayBuffer())
      self.postMessage(readSEG(data.rows, bytes))
    } else {
      const result = writeSEG(data.rows, data.points, data.step)
      self.postMessage(result, { transfer: [result.bytes.buffer] })
    }
  } catch (e) {
    const error =
      e instanceof Error && /[\u4e00-\u9fff]/.test(e.message)
        ? e.message
        : '无法处理 SEG，请检查文件和空间参数'
    self.postMessage({ error })
  }
}
