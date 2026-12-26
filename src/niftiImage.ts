import { Enums, imageLoader, metaData, utilities, type Types } from '@cornerstonejs/core'
import type { Series } from './catalog.ts'
import type { Slice } from './geometry.ts'
import type { NiftiVolume } from './nifti.ts'

function decode(file: File, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<NiftiVolume>((resolve, reject) => {
    const worker = new Worker(new URL('./nifti.worker.ts', import.meta.url), { type: 'module' })
    function close() {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    function cancel() {
      close()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onerror = () => {
      close()
      reject(Error('NIfTI 解码线程启动或运行失败'))
    }
    worker.onmessage = ({ data }) => {
      close()
      if (data.error) reject(Error(data.error))
      else resolve(data.volume)
    }
    try {
      worker.postMessage(file)
    } catch (error) {
      close()
      reject(error)
    }
  })
}

const images = new Map<string, { image: Types.IImage; metadata: Map<string, object> }>()
let installed = false
function attach(row: Slice, pixels: Float32Array, limits: NonNullable<Series['nifti']>) {
  if (!installed) {
    metaData.addProvider((type, id) => images.get(id)?.metadata.get(type), 1000)
    imageLoader.registerImageLoader('studionii', (id) => {
      const item = images.get(id)
      return { promise: item ? Promise.resolve(item.image) : Promise.reject(Error('NIfTI 已关闭')) }
    })
    installed = true
  }
  const imageId = 'studionii:' + crypto.randomUUID()
  const { rows: height, cols: width, iop, ipp, spacing, frame } = row
  const shared = {
    rows: height,
    columns: width,
    rowPixelSpacing: spacing[0],
    columnPixelSpacing: spacing[1],
  }
  const voi = {
    windowWidth: limits.window.width,
    windowCenter: limits.window.center,
    voiLUTFunction: Enums.VOILUTFunctionType.LINEAR_EXACT,
  }
  const voxelManager = utilities.VoxelManager.createImageVoxelManager({
    width,
    height,
    numberOfComponents: 1,
    scalarData: pixels,
    id: imageId,
  })
  const image: Types.IImage = {
    imageId,
    width,
    height,
    ...shared,
    ...voi,
    slope: 1,
    intercept: 0,
    numberOfComponents: 1,
    photometricInterpretation: 'MONOCHROME2',
    invert: false,
    color: false,
    rgba: false,
    dataType: 'Float32Array',
    minPixelValue: limits.min,
    maxPixelValue: limits.max,
    sizeInBytes: pixels.byteLength,
    FrameOfReferenceUID: frame,
    voxelManager,
    getPixelData: () => pixels,
    getCanvas: () => {
      throw Error('请使用灰度体素数据')
    },
  }
  const metadata = new Map<string, object>([
    [
      'imagePlaneModule',
      {
        ...shared,
        frameOfReferenceUID: frame,
        imageOrientationPatient: iop,
        imagePositionPatient: ipp,
        rowCosines: iop.slice(0, 3),
        columnCosines: iop.slice(3, 6),
        pixelSpacing: spacing,
      },
    ],
    [
      'imagePixelModule',
      {
        rows: height,
        columns: width,
        samplesPerPixel: 1,
        photometricInterpretation: 'MONOCHROME2',
        bitsAllocated: 32,
        bitsStored: 32,
        highBit: 31,
        pixelRepresentation: 1,
      },
    ],
    ['generalSeriesModule', { modality: 'OT', seriesInstanceUID: frame }],
    ['modalityLutModule', { rescaleSlope: 1, rescaleIntercept: 0 }],
    ['voiLutModule', voi],
  ])
  images.set(imageId, { image, metadata })
  return { id: imageId, dispose: () => images.delete(imageId) }
}

export async function openNifti(file: File, signal: AbortSignal): Promise<Series> {
  const { header, pixels, min, max } = await decode(file, signal)
  signal.throwIfAborted()
  const { width, height, depth, origin, spacing, dk, reverse, iop, form, code } = header
  const frame = 'nifti:' + crypto.randomUUID()
  const size = width * height
  const limits = {
    min,
    max,
    form,
    code,
    reverse,
    window: { width: max - min || 1, center: (max + min) / 2 },
  }
  const rows: Slice[] = Array.from({ length: depth }, (_, index) => {
    const k = reverse ? depth - 1 - index : index
    // 只建立该层的视图。索引反转时位置与像素必须一起反转。
    const plane = pixels.subarray(k * size, (k + 1) * size)
    const row: Slice = {
      file,
      rows: height,
      cols: width,
      frame,
      iop,
      instance: k,
      ipp: origin.map((v, j) => v + k * dk[j]),
      spacing: [spacing[1], spacing[0]],
      study: '',
      series: '',
      sop: '',
      description: 'NIfTI',
      phase: '',
      localizer: false,
      pixelType: 'Float32',
      rescaleType: '',
      losslessForSeg: false,
      nifti: { pixels: plane, register: () => attach(row, plane, limits) },
    }
    return row
  })
  return { rows, title: 'NIfTI · 3D 标量', step: spacing[2], demo: false, nifti: limits }
}
