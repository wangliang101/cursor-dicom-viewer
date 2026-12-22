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
  let binding = 0
  let drag: { from: Point; pending?: Point } | undefined
  const onCenter = (e: Event) => {
    const detail = (e as CustomEvent).detail
    if (detail.toolGroupId !== group.id) return
    const next = [...detail.toolCenter] as Point
    // 参考线只能沿一个法向移动。检查工具实际算出的交点，而非鼠标位置。
    if (drag && !valid(next) && valid(drag.from)) {
      const { from } = drag
      drag.pending = next.map((n, i) => n - from[i]) as Point
      cursor.setToolCenter(from, true)
      return
    }
    report(next)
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
    const pressed = new WeakMap<MouseEvent, number>()
    el.addEventListener(
      'mousedown',
      (e) => {
        pressed.set(e, binding)
        drag = undefined
        down = primary === cross && e.button === 0 ? e : undefined
        if (down && e.detail === 1) previous = [...cursor.toolCenter]
      },
      { capture: true, ...options },
    )
    el.addEventListener(
      T.Events.MOUSE_DOWN,
      (e) => {
        const original = (e as CustomEvent).detail.event
        // 等待双击期间如果切换了工具，旧按下不能落到新绑定上。
        if (handled.has(original) || pressed.get(original) !== binding) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
        if (down === original) down = undefined
      },
      { capture: true, ...options },
    )
    // 圆柄和参考线已在 MOUSE_DOWN 中优先命中，只有空白处会触发新定位。
    el.addEventListener(
      T.Events.MOUSE_DOWN_ACTIVATE,
      (e) => {
        const { mouseButton, currentPoints } = (e as CustomEvent).detail
        if (
          primary === cross &&
          mouseButton === T.MouseBindings.Primary &&
          !valid(currentPoints.world)
        ) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
      },
      { capture: true, ...options },
    )
    el.addEventListener(
      T.Events.MOUSE_DRAG,
      (e) => {
        const { mouseButton, deltaPoints } = (e as CustomEvent).detail
        if (primary !== cross || mouseButton !== T.MouseBindings.Primary) return
        // 原生工具按相邻指针事件计算增量。加回被拒绝的位移，拖回时才不会偏离指针。
        if (drag?.pending) {
          deltaPoints.world = drag.pending.map((n, i) => n + deltaPoints.world[i])
        }
        drag = { from: [...cursor.toolCenter] }
      },
      { capture: true, ...options },
    )
    const endDrag = () => {
      drag = undefined
    }
    el.addEventListener(T.Events.MOUSE_UP, endDrag, options)
    el.addEventListener(T.Events.MOUSE_CLICK, endDrag, options)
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
    binding++
    drag = undefined
    if (primary === cross) group.setToolEnabled(cross)
    else if (primary) group.setToolDisabled(primary)
    if (next) group.setToolActive(next, { bindings: [{ mouseButton: T.MouseBindings.Primary }] })
    primary = next
  }
  select('定位')
  eventTarget.addEventListener(T.Events.CROSSHAIR_TOOL_CENTER_CHANGED, onCenter)
  return { select, cursor }
}
