import { Maximize, Minimize } from 'lucide-react'
import type { PlaneView } from './tools.ts'
import { useEffect, useState } from 'react'
import { Enums } from '@cornerstonejs/core'

import { utilities } from '@cornerstonejs/tools'
import type { Point } from './volume.ts'
function orientation(d: number[]) {
  return utilities.orientation
    .getOrientationStringLPS(d as Point)
    .replace('H', 'S')
    .replace('F', 'I')
}
export function Compass({ view }: { view?: PlaneView }) {
  const [axes, setAxes] = useState<string[]>([])
  useEffect(() => {
    if (!view) {
      setAxes([])
      return
    }
    const el = view.element
    function measure() {
      if (
        !view ||
        view.isDisabled ||
        !view.getRenderingEngine() ||
        !el.clientWidth ||
        !el.clientHeight
      )
        return
      const o = view.canvasToWorld([0, 0])
      const x = view.canvasToWorld([50, 0]).map((a, i) => a - o[i])
      const y = view.canvasToWorld([0, 50]).map((a, i) => a - o[i])
      const next = [y.map((n) => -n), x, y, x.map((n) => -n)].map(orientation)
      setAxes((prev) => (prev.join() === next.join() ? prev : next))
    }
    measure()
    el.addEventListener(Enums.Events.IMAGE_RENDERED, measure)
    return () => el.removeEventListener(Enums.Events.IMAGE_RENDERED, measure)
  }, [view])
  return (
    <div className="compass" aria-hidden>
      {axes.map((x, i) => (
        <span key={i}>{x}</span>
      ))}
    </div>
  )
}
export function ZoomPane({
  id,
  solo,
  toggle,
}: {
  id: string
  solo: string
  toggle: (id: string) => void
}) {
  return (
    <button
      title={solo ? '还原布局' : '放大视口'}
      className="expand"
      aria-label={solo === id ? '还原布局' : '放大 ' + id}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        toggle(id)
      }}
    >
      {solo === id ? <Minimize /> : <Maximize />}
    </button>
  )
}
