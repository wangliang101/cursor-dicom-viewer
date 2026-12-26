import { cache, volumeLoader, Enums as Core } from '@cornerstonejs/core'
import { Enums, segmentation } from '@cornerstonejs/tools'
import type { Plane, Point, Scene } from './volume.ts'

const type = Enums.SegmentationRepresentations.Labelmap
const layers = new WeakMap<Scene, ReturnType<typeof createLayer>>()

// 三个切面共用与 CT 同网格的 Uint8 标签体。旋转与翻片只由角度和裁剪面驱动。
function createLayer(scene: Scene, points: Point[]) {
  const segmentationId = 'mask:' + crypto.randomUUID()
  const volume = volumeLoader.createAndCacheDerivedLabelmapVolume(scene.volumeId, {
    volumeId: segmentationId,
  })
  for (const p of points) volume.voxelManager!.setAtIJKPoint(p, 1)
  volume.modified()
  const colorLUTOrIndex = segmentation.state.addColorLUT([
    [0, 0, 0, 0],
    [37, 242, 180, 255],
  ])
  segmentation.addSegmentations([
    { segmentationId, representation: { type, data: { volumeId: volume.volumeId } } },
  ])
  segmentation.segmentationStyle.setStyle(
    { segmentationId, type },
    { renderOutline: false, renderFill: true, fillAlpha: 0.64 },
  )

  const attached = new Set<Plane>()
  function dispose() {
    scene.signal.removeEventListener('abort', dispose)
    layers.delete(scene)
    attached.clear()
    segmentation.removeSegmentation(segmentationId)
    segmentation.segmentationStyle.clearSegmentationStyle(segmentationId)
    segmentation.state.removeColorLUT(colorLUTOrIndex)
    if (cache.getVolume(volume.volumeId)) cache.removeVolumeLoadObject(volume.volumeId)
    // removeVolumeLoadObject 只解除切片的缓存锁，派生图像需单独释放。
    for (const id of volume.imageIds)
      if (cache.getImageLoadObject(id)) cache.removeImageLoadObject(id)
  }
  scene.signal.addEventListener('abort', dispose, { once: true })
  const attach = (plane: Plane) => {
    const view = scene.ortho(plane)
    const installing = new AbortController()
    // 5.29.8 的 addActors 会临时 resetCamera，再恢复视图。避免把这次内部
    // 复位传给 CrosshairsTool，否则三个平面都会回到体中心。
    view.element.addEventListener(
      Core.Events.CAMERA_RESET,
      (event) => {
        if (view.getActors().some((a) => a.referencedId === segmentationId))
          event.stopImmediatePropagation()
      },
      { capture: true, signal: installing.signal },
    )
    view.element.addEventListener(
      Core.Events.ACTORS_CHANGED,
      () => {
        if (!view.getActors().some((a) => a.referencedId === segmentationId)) return
        // 标签实际装入可能晚一帧。在首次 addActor 时才取相机，保留等待期间的回正和定位。
        const camera = view.getCamera()
        // addActor 和外层 addActors 都发 ACTORS_CHANGED。等当前同步调用栈
        // 完成，只在批量添加和临时复位全部结束后恢复一次。
        queueMicrotask(() => {
          if (installing.signal.aborted || scene.signal.aborted) return
          installing.abort()
          view.setCamera(camera)
          view.updateCameraClippingPlanesAndRange()
          view.render()
        })
      },
      { signal: installing.signal },
    )
    segmentation.addLabelmapRepresentationToViewport(plane, [
      { segmentationId, config: { colorLUTOrIndex, useSliceRendering: false } },
    ])
    attached.add(plane)
    return () => {
      installing.abort()
      if (!attached.delete(plane)) return
      // 冠状位切换厚层投影时只撤下这一窗的表示。
      if (attached.size) segmentation.removeLabelmapRepresentation(plane, segmentationId)
      else dispose()
    }
  }
  let current = points
  function update(next: Point[]) {
    if (scene.signal.aborted || current === next || !next.length) return
    const [w, h] = volume.dimensions
    const key = ([x, y, z]: Point) => x + w * (y + h * z)
    const previous = new Map(current.map((p) => [key(p), p]))
    const dirty = new Set<number>()
    function change(p: Point, value: number) {
      volume.voxelManager!.setAtIJKPoint(p, value)
      dirty.add(p[2])
    }
    for (const p of next) if (!previous.delete(key(p))) change(p, 1)
    for (const p of previous.values()) change(p, 0)
    current = next
    if (!dirty.size) return
    volume.modified()
    segmentation.triggerSegmentationEvents.triggerSegmentationDataModified(segmentationId, [
      ...dirty,
    ])
  }
  return { attach, update }
}

export function updateLabelmap(scene: Scene, points: Point[]) {
  layers.get(scene)?.update(points)
}

export function attachLabelmap(scene: Scene, plane: Plane, points: Point[]) {
  if (!points.length || scene.signal.aborted) return
  const attach = layers.get(scene) ?? createLayer(scene, points)
  layers.set(scene, attach)
  return attach.attach(plane)
}
