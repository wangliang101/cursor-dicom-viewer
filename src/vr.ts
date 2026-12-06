import {
  Enums,
  setVolumesForViewports,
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
    view.setProperties({ preset: 'CT-Bone' })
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
