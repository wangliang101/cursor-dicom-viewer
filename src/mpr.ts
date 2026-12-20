import { Enums, eventTarget, utilities, type VolumeViewport } from '@cornerstonejs/core'
import {
  addTool,
  CrosshairsTool,
  Enums as T,
  PanTool,
  StackScrollTool,
  ToolGroupManager,
  ZoomTool,
} from '@cornerstonejs/tools'
import type { MouseTool } from './tools.ts'
import type { Point } from './volume.ts'
import { dot } from './geometry.ts'

const colors: Record<string, string> = { axial: '#4ce1c3', coronal: '#ffb964', sagittal: '#86baff' }
let registered = false
const cross = CrosshairsTool.toolName
export function attachMPR(
  views: VolumeViewport[],
  signal: AbortSignal,
  valid: (p: Point) => boolean,
  report: (p: Point) => void,
  orientationChanged: () => void,
) {
  if (!registered) {
    // ZoomTool 已由 VR 的公共初始化注册。
    for (const tool of [PanTool, StackScrollTool, CrosshairsTool]) addTool(tool)
    registered = true
  }
  const group = ToolGroupManager.createToolGroup(crypto.randomUUID())!
  let primary = ''
  const onCenter = (e: Event) => {
    const detail = (e as CustomEvent).detail
    if (detail.toolGroupId === group.id) report([...detail.toolCenter] as Point)
  }
  signal.addEventListener(
    'abort',
    () => {
      eventTarget.removeEventListener(T.Events.CROSSHAIR_TOOL_CENTER_CHANGED, onCenter)
      if (group.hasTool(cross)) group.setToolDisabled(cross)
      ToolGroupManager.destroyToolGroup(group.id)
    },
    { once: true },
  )
  group.addTool(cross, {
    getReferenceLineColor: (id: string) => colors[id],
    getReferenceLineSlabThicknessControlsOn: () => false,
    handleRadius: 5,
    referenceLinesCenterGapRadius: 9,
    centerPoint: { enabled: true, color: '#ffffff', size: 2.5 },
    shadow: false,
  })
  group.addTool(StackScrollTool.toolName)
  group.addTool(PanTool.toolName)
  group.addTool(ZoomTool.toolName)
  const cursor = group.getToolInstance(cross) as CrosshairsTool
  const options = { signal }
  for (const v of views) {
    group.addViewport(v.id, v.renderingEngineId)
    const el = v.element
    // 5.29.8 在相机绕 viewUp 纯旋转时可能跳过裁剪面更新。
    el.addEventListener(
      Enums.Events.CAMERA_MODIFIED,
      (e) => {
        const { camera, previousCamera } = (e as CustomEvent).detail
        const n = camera.viewPlaneNormal
        if (utilities.isEqual(n, previousCamera.viewPlaneNormal)) return
        orientationChanged()
        const clip = v.getClippingPlanesForActor()[0]?.getNormal()
        if (clip && Math.abs(dot(n, clip)) < 1 - 1e-7) v.updateCameraClippingPlanesAndRange()
      },
      options,
    )
    // 库将轻点暂存以等待双击。已结束的单击直接走原生 setToolCenter，
    // 只拦截对应的迟到事件，所有线、圆柄、拖动仍交给 CrosshairsTool。
    let down: MouseEvent | undefined, previous: Point | undefined
    const handled = new WeakSet<MouseEvent>()
    el.addEventListener(
      'mousedown',
      (e) => {
        down = primary === cross && e.button === 0 ? e : undefined
        if (down && e.detail === 1) previous = [...cursor.toolCenter]
      },
      { capture: true, ...options },
    )
    el.addEventListener(
      T.Events.MOUSE_DOWN,
      (e) => {
        const original = (e as CustomEvent).detail.event
        if (handled.has(original)) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
        if (down === original) down = undefined
      },
      { capture: true, ...options },
    )
    el.addEventListener(
      'click',
      (e) => {
        if (!down || e.detail !== 1 || primary !== cross) return
        handled.add(down)
        down = undefined
        const rect = el.getBoundingClientRect()
        const point = v.canvasToWorld([e.clientX - rect.left, e.clientY - rect.top])
        if (valid(point)) cursor.setToolCenter(point)
      },
      options,
    )
    el.addEventListener(
      'dblclick',
      () => {
        if (primary === cross && previous) cursor.setToolCenter(previous)
        previous = undefined
      },
      options,
    )
  }
  group.setToolActive(StackScrollTool.toolName, {
    bindings: [{ mouseButton: T.MouseBindings.Wheel }],
  })
  function select(tool: MouseTool) {
    const next =
      tool === '定位'
        ? cross
        : tool === '平移'
          ? PanTool.toolName
          : tool === '缩放'
            ? ZoomTool.toolName
            : ''
    if (next === primary) return
    if (primary === cross) group.setToolEnabled(cross)
    else if (primary) group.setToolDisabled(primary)
    if (next) group.setToolActive(next, { bindings: [{ mouseButton: T.MouseBindings.Primary }] })
    primary = next
  }
  select('定位')
  eventTarget.addEventListener(T.Events.CROSSHAIR_TOOL_CENTER_CHANGED, onCenter)
  return { select, cursor }
}
