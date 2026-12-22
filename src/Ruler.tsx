import { useState, useEffect } from 'react'
import { Enums } from '@cornerstonejs/core'
import type { PlaneView } from './tools.ts'
import type { Point } from './volume.ts'
import { dot } from './geometry.ts'
import { distance } from './length.ts'

type Line = { a: Point; b: Point; view: string; depth: number; normal: Point; page?: number }
export function useRuler(views: PlaneView[], active: boolean, series: unknown) {
  const [lines, setLines] = useState<Line[]>([])
  const [draft, setDraft] = useState<Line>()
  useEffect(() => {
    setLines([])
  }, [series])
  const [a, b, c] = views
  useEffect(() => {
    if (!active) return
    const events = new AbortController()
    const { signal } = events
    let current: Line | undefined
    function cancel() {
      current = undefined
      setDraft(undefined)
    }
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
      const point = (e: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        return v.canvasToWorld([e.clientX - rect.left, e.clientY - rect.top])
      }
      el.addEventListener(
        'pointerdown',
        (e) => {
          if (e.button !== 0 || !e.isPrimary) return
          el.setPointerCapture(e.pointerId)
          const p = point(e)
          current = {
            a: p,
            b: p,
            view: v.id,
            depth: depth(v),
            normal: v.getCamera().viewPlaneNormal!,
            page: v.id === 'stack' ? v.getCurrentImageIdIndex() : undefined,
          }
          setDraft(current)
        },
        { signal },
      )
      el.addEventListener(
        'pointermove',
        (e) => {
          if (current?.view === v.id) setDraft({ ...current, b: point(e) })
        },
        { signal },
      )
      el.addEventListener(
        'pointerup',
        (e) => {
          if (current?.view !== v.id) return
          const line = { ...current, b: point(e) }
          if (distance(line.a, line.b) > 0.01 && visible(v, line))
            setLines((list) => [...list, line])
          cancel()
        },
        { signal },
      )
      for (const name of ['pointercancel', 'wheel', 'lostpointercapture'])
        el.addEventListener(name, cancel, { signal })
    }
    return () => {
      events.abort()
      cancel()
    }
  }, [a, b, c, active])
  return {
    lines,
    drawing: !!draft,
    undo: () => setLines((list) => list.slice(0, -1)),
    paint: (id: string) => {
      const v = views.find((v) => v.id === id)
      return v ? <Overlay view={v} items={draft ? [...lines, draft] : lines} /> : null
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
    if (!items.length) return
    el.addEventListener(Enums.Events.IMAGE_RENDERED, refresh)
    return () => el.removeEventListener(Enums.Events.IMAGE_RENDERED, refresh)
  }, [view, items.length])
  if (!items.length) return null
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
