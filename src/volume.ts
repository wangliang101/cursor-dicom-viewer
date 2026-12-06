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

import { registerVR } from './vr.ts'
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

export type Probe = { world: Point; ijk: Point; value: number; marks: Record<string, Types.Point2> }
export async function openVolume(
  root: HTMLElement,
  series: Series,
  signal: AbortSignal,
  progress: (s: string) => void,
  onProbe: (p: Probe) => void,
) {
  boot()
  registerVR()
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
    let point = center
    function project() {
      if (events.signal.aborted) return
      const ijk = utilities.transformWorldToIndex(data, point) as Point
      const value = Number(volume.voxelManager!.getAtIJKPoint(ijk))
      const marks = Object.fromEntries(planes.map((p) => [p, ortho(p).worldToCanvas(point)]))
      onProbe({ world: point, ijk, value, marks })
    }
    // 等待双击时只保存世界坐标。新的定位命令（含滚轮）使上次单击失效。
    let pendingPick = 0
    function cancelPick() {
      clearTimeout(pendingPick)
    }
    events.signal.addEventListener('abort', cancelPick, { once: true })
    function locate(target: Point, snap = true) {
      cancelPick()
      if (events.signal.aborted) return
      const ijk = utilities.transformWorldToIndex(data, target) as Point
      if (ijk.some((x, i) => !Number.isFinite(x) || x < 0 || x >= volume.dimensions[i])) return
      point = snap ? (utilities.transformIndexToWorld(data, ijk) as Point) : target
      for (const v of views) v.jumpToWorld(point)
      engine.renderViewports([...planes])
      project()
    }
    function pick(v: VolumeViewport, e: MouseEvent) {
      cancelPick()
      if (e.detail > 1 || events.signal.aborted) return
      const box = v.element.getBoundingClientRect()
      const target = v.canvasToWorld([e.clientX - box.left, e.clientY - box.top])
      pendingPick = window.setTimeout(() => locate(target), 245)
    }
    for (const v of views)
      v.element.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault()
          const normal = v.getCamera().viewPlaneNormal!
          const jump = utilities.getSpacingInNormalDirection(volume, normal)
          locate(point.map((x, i) => x + normal[i] * jump * Math.sign(e.deltaY)) as Point, false)
        },
        { signal: events.signal, passive: false },
      )
    locate(center)
    // 引擎有待绘制帧时 resize 可能提前返回。等缓冲区与 CSS 尺寸吻合再投影十字线。
    // 平行相机保留纵向比例，竖屏还要为横向留出空间。保留用户缩放倍数。
    const fit = (el: HTMLElement) => Math.max(1, el.clientHeight / Math.max(1, el.clientWidth))
    const scales = new WeakMap<HTMLElement, number>()
    function observe(el: HTMLElement) {
      scales.set(el, fit(el))
      observer!.observe(el)
    }
    function syncSize(remaining = 12) {
      if (events.signal.aborted) return
      engine.resize(true, true)
      const mismatch = engine
        .getViewports()
        .some(
          ({ canvas }) =>
            canvas.clientWidth > 2 &&
            canvas.clientHeight > 2 &&
            (canvas.width !== Math.round(canvas.clientWidth * devicePixelRatio) ||
              canvas.height !== Math.round(canvas.clientHeight * devicePixelRatio)),
        )
      if (mismatch && remaining > 0) {
        frame = requestAnimationFrame(() => syncSize(remaining - 1))
        return
      }
      for (const v of engine.getViewports()) {
        const el = v.element
        if (!el.clientWidth || !el.clientHeight) continue
        const next = fit(el),
          prev = scales.get(el)
        const camera = v.getCamera()
        if (prev && prev !== next && camera.parallelScale) {
          v.setCamera({ parallelScale: (camera.parallelScale * next) / prev })
          v.render()
        }
        scales.set(el, next)
      }
      project()
    }
    observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => syncSize())
    })
    views.forEach((v) => observe(v.element))
    engine.render()
    signal.addEventListener('abort', dispose, { once: true })
    return {
      views,
      observer,
      observe,
      engine,
      ortho,
      locate,
      pick,
      cancelPick,
      center,
      dispose,
      project,
      volume,
      volumeId,
      signal: events.signal,
    }
  } catch (error) {
    dispose()
    throw error
  }
}
export type Scene = Awaited<ReturnType<typeof openVolume>>
