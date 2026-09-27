import {
  RenderingEngine,
  Enums,
  imageLoader,
  cache,
  volumeLoader,
  setVolumesForViewports,
  utilities,
  getShouldUseCPURendering,
  type VolumeViewport,
  type Types,
} from '@cornerstonejs/core'
import { wadouri } from '@cornerstonejs/dicom-image-loader'
import { boot, release } from './engine.ts'
import type { Series } from './catalog.ts'

export const planes = ['axial', 'coronal', 'sagittal'] as const
export type Plane = (typeof planes)[number]
export type Point = Types.Point3
const O = Enums.OrientationAxis
const orientations = { axial: O.AXIAL, coronal: O.CORONAL, sagittal: O.SAGITTAL }

async function decode(ids: string[], signal: AbortSignal, progress: (s: string) => void) {
  for (let i = 0; i < ids.length; i += 4) {
    signal.throwIfAborted()
    const batch = await Promise.allSettled(
      ids.slice(i, i + 4).map((id) => imageLoader.loadAndCacheImage(id)),
    )
    signal.throwIfAborted()
    if (batch.some((r) => r.status === 'rejected')) throw Error('切片解码失败，无法重建')
    progress('解码 ' + Math.min(i + 4, ids.length) + ' / ' + ids.length)
  }
  if (ids.some((id) => !cache.getImage(id))) throw Error('缓存容量不足，请减少输入文件')
}

export async function openVolume(
  root: HTMLElement,
  series: Series,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  boot()
  if (!series.step || getShouldUseCPURendering()) throw Error('重建需要规则序列和 WebGL 2')
  const key = crypto.randomUUID(),
    volumeId = 'local:' + key
  const ids = series.rows.map((s) => wadouri.fileManager.add(s.file))
  const events = new AbortController()
  let renderer: RenderingEngine | undefined
  let observer: ResizeObserver | undefined
  let frame = 0
  function dispose() {
    if (events.signal.aborted) return
    events.abort()
    observer?.disconnect()
    cancelAnimationFrame(frame)
    renderer?.destroy()
    if (cache.getVolume(volumeId)) cache.removeVolumeLoadObject(volumeId)
    ids.forEach(release)
  }
  try {
    await decode(ids, signal, progress)
    signal.throwIfAborted()
    const volume = volumeLoader.createAndCacheVolumeFromImagesSync(volumeId, ids)
    const data = volume.imageData!
    if (
      !data ||
      !volume.voxelManager ||
      Math.abs(volume.spacing[2] - series.step) > Math.max(0.01, series.step * 0.01)
    )
      throw Error('体数据间距校验失败')
    const engine = (renderer = new RenderingEngine(key))
    engine.setViewports(
      planes.map((p) => ({
        viewportId: p,
        element: root.querySelector<HTMLDivElement>('#' + p + ' .canvas')!,
        type: Enums.ViewportType.ORTHOGRAPHIC,
        defaultOptions: { orientation: orientations[p] },
      })),
    )
    await setVolumesForViewports(engine, [{ volumeId }], [...planes])
    signal.throwIfAborted()
    const ortho = (p: Plane) => engine.getViewport<VolumeViewport>(p)
    const views = planes.map(ortho)
    for (const v of views) {
      if (!v.hasVolumeId(volumeId)) throw Error(v.id + ' 未绑定共享体')
      v.element.dataset.volume = v.getVolumeId()
    }
    const center = utilities.transformIndexToWorld(
      data,
      volume.dimensions.map((v) => Math.floor(v / 2)) as Point,
    ) as Point
    function project() {}
    for (const v of views) {
      v.jumpToWorld(center)
      v.element.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault()
          const normal = v.getCamera().viewPlaneNormal!
          const jump = utilities.getSpacingInNormalDirection(volume, normal)
          v.jumpToWorld(
            v
              .getCamera()
              .focalPoint!.map((x, i) => x + normal[i] * jump * Math.sign(e.deltaY)) as Point,
          )
          v.render()
        },
        { signal: events.signal, passive: false },
      )
    }
    observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!events.signal.aborted) {
          engine.resize(true, true)
          project()
        }
      })
    })
    views.forEach((v) => observer!.observe(v.element))
    engine.render()
    signal.addEventListener('abort', dispose, { once: true })
    return { views, ortho, dispose, project, volume, volumeId, signal: events.signal }
  } catch (error) {
    dispose()
    throw error
  }
}
export type Scene = Awaited<ReturnType<typeof openVolume>>
