import {
  Enums,
  setVolumesForViewports,
  getVolume3DTargetFpsSnapshot,
  setVolume3DTargetFps,
  setVolume3DTargetFpsEnabled,
  utilities,
  type VolumeViewport3D,
  type Types,
} from '@cornerstonejs/core'
import {
  init,
  ToolGroupManager,
  addTool,
  TrackballRotateTool,
  ZoomTool,
  Enums as ToolEnums,
} from '@cornerstonejs/tools'
import type { Scene } from './volume.ts'
import { createCut } from './cut.ts'

function observeQuality(view: Types.IViewport, signal: AbortSignal) {
  const { element: el, id, renderingEngineId } = view
  // 默认采用原生 Trackball 的 2 倍交互步长，避免每帧 GPU 同步。
  // 高负载或软件渲染可用 ?vr=adaptive 试用 Cornerstone 的动态预算。
  setVolume3DTargetFps(id, 60, renderingEngineId)
  const adaptive = new URLSearchParams(location.search).get('vr') === 'adaptive'
  setVolume3DTargetFpsEnabled(id, adaptive, renderingEngineId)
  function quality() {
    const state = getVolume3DTargetFpsSnapshot(id, renderingEngineId)
    if (!state) return
    el.dataset.policy = state.policy
    el.dataset.quality = state.interacting ? 'interactive' : 'full'
    el.dataset.scale = String(state.scale)
    el.dataset.sampleDistance = String(state.sampleDistance)
  }
  el.addEventListener(Enums.Events.IMAGE_RENDERED, quality, { signal })
  function finish() {
    if (utilities.endVolume3DInteraction(view) && !signal.aborted) view.render()
  }
  window.addEventListener('pointercancel', finish, { signal })
  window.addEventListener('blur', finish, { signal })
  signal.addEventListener('abort', finish, { once: true })
}

let ready = false
export function registerVR() {
  if (ready) return
  init()
  addTool(TrackballRotateTool)
  addTool(ZoomTool)
  ready = true
}
export async function mountVR(scene: Scene, el: HTMLDivElement, signal: AbortSignal) {
  const { engine, volumeId } = scene
  const groupId = crypto.randomUUID()
  const events = new AbortController()
  function dispose() {
    if (events.signal.aborted) return
    events.abort()
    scene.observer.unobserve(el)
    const group = ToolGroupManager.getToolGroup(groupId)
    if (group?.hasTool(TrackballRotateTool.toolName))
      group.setToolDisabled(TrackballRotateTool.toolName)
    ToolGroupManager.destroyToolGroup(groupId)
    if (engine.getViewports().some((v) => v.element === el)) engine.disableElement('vr')
  }
  signal.addEventListener('abort', dispose, { once: true, signal: events.signal })
  scene.signal.addEventListener('abort', dispose, { once: true, signal: events.signal })
  try {
    engine.enableElement({
      viewportId: 'vr',
      element: el,
      type: Enums.ViewportType.VOLUME_3D,
      defaultOptions: {
        orientation: { viewPlaneNormal: [0.48, -0.877268, 0], viewUp: [0, 0, 1] },
      },
    })
    await setVolumesForViewports(engine, [{ volumeId }], ['vr'])
    events.signal.throwIfAborted()
    const view = engine.getViewport<VolumeViewport3D>('vr')
    el.dataset.volume = view.getVolumeId()
    const actor = view.getDefaultActor().actor as Types.VolumeActor
    const group = ToolGroupManager.createToolGroup(groupId)!
    observeQuality(engine.getViewport(view.id), events.signal)
    for (const [tool, mouseButton] of [
      [TrackballRotateTool, ToolEnums.MouseBindings.Primary],
      [ZoomTool, ToolEnums.MouseBindings.Secondary],
    ] as const) {
      group.addTool(tool.toolName)
      group.setToolActive(tool.toolName, { bindings: [{ mouseButton }] })
    }
    group.addViewport('vr', engine.id)
    el.addEventListener('contextmenu', (e) => e.preventDefault(), { signal: events.signal })
    scene.observe(el)
    const camera = view.getCamera()
    function reset() {
      view.setCamera(camera)
      view.resetCamera()
      view.render()
    }
    if (scene.volume.metadata.Modality !== 'OT') view.setProperties({ preset: 'CT-Bone' })
    el.addEventListener(
      Enums.Events.CAMERA_MODIFIED,
      () => {
        el.dataset.normal = view.getCamera().viewPlaneNormal!.join(',')
      },
      { signal: events.signal },
    )
    reset()
    return { view, reset, actor, cut: createCut(actor, view, events.signal), signal: events.signal }
  } catch (e) {
    dispose()
    throw e
  }
}
export type VR = Awaited<ReturnType<typeof mountVR>>
