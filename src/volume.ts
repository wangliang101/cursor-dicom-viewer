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
import { boot } from './engine.ts'
import { attachMPR } from './mpr.ts'
import { register, release } from './resources.ts'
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

export type Probe = {
  world: Point
  ijk: Point
  value: number | undefined
  normals: Record<Plane, Point>
  tilt: Record<Plane, number>
}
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
  const ids = series.rows.map((s) => register(s.file))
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
    const base = views.map((v) => [...v.getCamera().viewPlaneNormal!])
    const valid = (p: Point) =>
      utilities
        .transformWorldToIndex(data, p)
        .every((n: number, i: number) => Number.isFinite(n) && n >= 0 && n < volume.dimensions[i])
    let pending = 0
    events.signal.addEventListener('abort', () => cancelAnimationFrame(pending), { once: true })
    // 切换布局、执行分割时直接取当前点，避免读取上一帧的 React 状态。
    function sample() {
      const ijk = utilities.transformWorldToIndex(data, point) as Point
      const value = valid(point) ? Number(volume.voxelManager!.getAtIJKPoint(ijk)) : undefined
      return { world: point, ijk, value }
    }
    function project() {
      if (events.signal.aborted) return
      const normals = {} as Record<Plane, Point>,
        tilt = {} as Record<Plane, number>
      planes.forEach((p, i) => {
        const n = (normals[p] = ortho(p).getCamera().viewPlaneNormal!)
        const cosine = n.reduce((s, x, k) => s + x * base[i][k], 0)
        tilt[p] = (Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI
      })
      onProbe({ ...sample(), normals, tilt })
    }
    function refresh() {
      if (!pending)
        pending = requestAnimationFrame(() => {
          pending = 0
          project()
        })
    }
    const mpr = attachMPR(
      views,
      events.signal,
      valid,
      (p) => {
        point = p
        refresh()
      },
      refresh,
    )
    function locate(target: Point, fromStack = false) {
      if (!valid(target)) return
      // 偶数矩阵的 2D 相机中心可能落在两层之间。仅在从新切片进入 MPR 时
      // 对齐一次体素中心，让原生滚轮往返一格时恢复同一图像。斜切交点保留浮点值。
      const world = fromStack
        ? utilities.transformIndexToWorld(data, utilities.transformWorldToIndex(data, target))
        : target
      mpr.cursor.setToolCenter(world)
      cancelAnimationFrame(pending)
      pending = 0
      project()
    }
    function standardPlanes() {
      const anchor = valid(point) ? point : center
      for (const p of planes) ortho(p).setOrientation(orientations[p], false, true)
      mpr.cursor.computeToolCenter()
      locate(anchor)
    }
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
      sample,
      locate,
      selectTool: mpr.select,
      standardPlanes,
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
