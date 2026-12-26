import type { StackViewport, VolumeViewport } from '@cornerstonejs/core'
import { range, dragWindow, type WindowLevel } from './window.ts'
export type MouseTool = '调窗' | '缩放' | '平移' | '定位' | '测量' | '画笔' | '橡皮' | '背景点'
export type PlaneView = StackViewport | VolumeViewport
export function setWindow(views: PlaneView[], value: WindowLevel, scalar = false) {
  const { lower, upper } = scalar
    ? { lower: value.center - value.width / 2, upper: value.center + value.width / 2 }
    : range(value)
  for (const v of views) {
    v.setProperties({ voiRange: { lower, upper: scalar ? upper : Math.max(upper, lower + 0.001) } })
    v.render()
  }
}
export function bindNavigation(
  view: PlaneView,
  tool: MouseTool,
  initial: () => WindowLevel,
  update: (w: WindowLevel) => void,
  project: () => void,
  base?: WindowLevel,
) {
  const controller = new AbortController()
  const { signal } = controller
  const el = view.element
  let drag:
    | { id: number; x: number; y: number; window: WindowLevel; zoom: number; pan: number[] }
    | undefined
  el.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !e.isPrimary) return
      el.setPointerCapture(e.pointerId)
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        window: initial(),
        zoom: view.getZoom(),
        pan: view.getPan(),
      }
    },
    { signal },
  )
  el.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (tool === '调窗') {
        if (base) {
          const { width: w, center: c } = base
          update({
            width: Math.max(w / 1024, Math.min(2 * w, drag.window.width + (dx * w) / 200)),
            center: Math.max(c - w, Math.min(c + w, drag.window.center - (dy * w) / 200)),
          })
        } else update(dragWindow(drag.window, dx, dy))
        return
      }
      if (tool === '平移') view.setPan([drag.pan[0] + dx, drag.pan[1] + dy])
      if (tool === '缩放')
        view.setZoom(Math.max(0.2, Math.min(12, drag.zoom * Math.exp(-dy / 145))))
      view.render()
      project()
    },
    { signal },
  )
  function cancel() {
    if (drag && el.hasPointerCapture(drag.id)) el.releasePointerCapture(drag.id)
    drag = undefined
  }
  for (const name of ['lostpointercapture', 'pointercancel', 'pointerup'] as const)
    el.addEventListener(
      name,
      (e) => {
        if (drag?.id === e.pointerId) cancel()
      },
      { signal },
    )
  window.addEventListener('blur', cancel, { signal })
  return () => {
    controller.abort()
    cancel()
  }
}
