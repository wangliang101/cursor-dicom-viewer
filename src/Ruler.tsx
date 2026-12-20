import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { Enums } from '@cornerstonejs/core'
import type { PlaneView } from './tools.ts'
import type { Point } from './volume.ts'
import { dot } from './geometry.ts'
import { distance } from './length.ts'

type Line = { a: Point; b: Point; view: string; depth: number; normal: Point; page?: number }
export function useRuler(
  views: PlaneView[],
  active: boolean,
  series: unknown,
  mode: string,
  solo: string,
) {
  const [lines, setLines] = useState<Line[]>([])
  const [draft, setDraft] = useState<Line>()
  useLayoutEffect(() => {
    setLines([])
  }, [series])
  const shown = solo ? views.filter((v) => v.id === solo) : views
  const [a, b, c] = shown
  useLayoutEffect(() => {
    if (!active) return
    const events = new AbortController()
    const { signal } = events
    let current: { el: HTMLElement; id: number; line: Line } | undefined
    function cancel() {
      if (!current) return
      const { el, id } = current
      current = undefined
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
      setDraft(undefined)
    }
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('resize', cancel, { signal })
    document.addEventListener('visibilitychange', cancel, { signal })
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && current) {
          cancel()
          e.preventDefault()
        }
      },
      { signal },
    )
    for (const v of [a, b, c]) {
      if (!v) continue
      const el = v.element
      const owned = (e: PointerEvent) =>
        current?.el === el && current.id === e.pointerId ? current.line : undefined
      const point = (e: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        return v.canvasToWorld([e.clientX - rect.left, e.clientY - rect.top])
      }
      el.addEventListener(
        'pointerdown',
        (e) => {
          if (current || e.button !== 0 || e.buttons !== 1 || !e.isPrimary) return
          el.setPointerCapture(e.pointerId)
          const p = point(e)
          const line = {
            a: p,
            b: p,
            view: v.id,
            depth: depth(v),
            normal: v.getCamera().viewPlaneNormal!,
            page: v.id === 'stack' ? v.getCurrentImageIdIndex() : undefined,
          }
          current = { el, id: e.pointerId, line }
          setDraft(line)
        },
        { signal },
      )
      el.addEventListener(
        'pointermove',
        (e) => {
          const line = owned(e)
          if (!line) return
          // 同时按下第二个鼠标键会产生 pointermove，而非新的 pointerdown。
          if (e.buttons !== 1) return cancel()
          setDraft({ ...line, b: point(e) })
        },
        { signal },
      )
      el.addEventListener(
        'pointerup',
        (e) => {
          const start = owned(e)
          if (!start) return
          cancel()
          if (e.button !== 0 || e.buttons !== 0 || !visible(v, start)) return
          const line = { ...start, b: point(e) }
          if (distance(line.a, line.b) > 0.01) setLines((list) => [...list, line])
        },
        { signal },
      )
      el.addEventListener('wheel', cancel, { signal })
      const interrupt = (e: PointerEvent) => {
        if (owned(e)) cancel()
      }
      el.addEventListener('pointercancel', interrupt, { signal })
      el.addEventListener('lostpointercapture', interrupt, { signal })
    }
    return () => {
      events.abort()
      cancel()
    }
  }, [a, b, c, active, series, mode, solo])
  const latest = () => lines.findLast((line) => shown.some((v) => visible(v, line)))
  // 相机由 Cornerstone 更新。只有可撤销状态变化时才需要刷新工具栏。
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!lines.length) return () => {}
      const events = new AbortController()
      for (const v of [a, b, c])
        v?.element.addEventListener(Enums.Events.IMAGE_RENDERED, notify, { signal: events.signal })
      return () => events.abort()
    },
    [a, b, c, lines.length],
  )
  const canUndo = useSyncExternalStore(subscribe, () => !!latest())
  return {
    lines,
    drawing: !!draft,
    canUndo,
    undo: () => {
      const last = latest()
      if (last) setLines((list) => list.filter((line) => line !== last))
    },
    paint: (id: string) => {
      const v = shown.find((v) => v.id === id)
      if (!v) return null
      const items = lines.filter((line) => line.view === id)
      if (draft?.view === id) items.push(draft)
      return items.length ? <Overlay view={v} items={items} /> : null
    },
  }
}
function depth(v: PlaneView) {
  const { viewPlaneNormal: n, focalPoint: p } = v.getCamera()
  return p![0] * n![0] + p![1] * n![1] + p![2] * n![2]
}
function visible(v: PlaneView, line: Line) {
  return (
    line.view === v.id &&
    !v.isDisabled &&
    (line.page === undefined
      ? dot(line.normal, v.getCamera().viewPlaneNormal!) > 1 - 1e-6 &&
        Math.abs(line.depth - depth(v)) < 0.01
      : line.page === v.getCurrentImageIdIndex())
  )
}
function Overlay({ view, items }: { view: PlaneView; items: Line[] }) {
  const [, draw] = useState(0)
  useEffect(() => {
    const el = view.element
    function refresh() {
      draw((n) => n + 1)
    }
    el.addEventListener(Enums.Events.IMAGE_RENDERED, refresh)
    return () => el.removeEventListener(Enums.Events.IMAGE_RENDERED, refresh)
  }, [view])
  return (
    <svg className="overlay ruler">
      {items
        .filter((l) => visible(view, l))
        .map((l, i) => {
          const [x, y] = view.worldToCanvas(l.a),
            [u, v] = view.worldToCanvas(l.b)
          return (
            <g key={i}>
              <line x1={x} y1={y} x2={u} y2={v} />
              <circle cx={x} cy={y} r="3" />
              <circle cx={u} cy={v} r="3" />
              <text x={(x + u) / 2} y={(y + v) / 2 - 10}>
                {distance(l.a, l.b).toFixed(2)} mm
              </text>
            </g>
          )
        })}
    </svg>
  )
}
