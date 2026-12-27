import { DicomIssue } from './geometry.ts'
import { readPET, teachingPET } from './petImport.ts'
import type { Reference } from './petGrid.ts'

self.onmessage = async (event: MessageEvent<{ ct: Reference; files?: File[] }>) => {
  const { ct, files } = event.data
  try {
    const pet = files ? await readPET(ct, files) : teachingPET(ct)
    self.postMessage({ pet }, { transfer: [pet.values.buffer] })
  } catch (e) {
    // dicom-parser 可能抛出带文件信息的对象，不将其原文展示给用户。
    self.postMessage({
      error: e instanceof DicomIssue ? e.message : 'PET 文件无法读取，请检查格式与切片完整性',
    })
  }
}
