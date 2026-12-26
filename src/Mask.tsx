import { useLayoutEffect, useMemo } from 'react'
import type { Scene, Plane, Probe, Point } from './volume.ts'
import { cubicMillimeters, sectionAxis } from './grow.ts'
import { attachLabelmap, updateLabelmap } from './labelmap.ts'
export function Mask({
  points,
  plane,
  scene,
  probe,
}: {
  points: Point[]
  plane: Plane
  scene: Scene
  probe: Probe
}) {
  const filled = points.length > 0
  useLayoutEffect(() => attachLabelmap(scene, plane, points), [scene, plane, filled])
  useLayoutEffect(() => updateLabelmap(scene, points), [scene, points])
  const axis = sectionAxis(probe.normals[plane], scene.volume.direction)
  const counts = useMemo(() => {
    const slices: number[] = []
    if (axis === undefined) return slices
    for (const p of points) slices[p[axis]] = (slices[p[axis]] ?? 0) + 1
    return slices
  }, [axis, points])
  if (!points.length || scene.signal.aborted) return null
  const count = axis === undefined ? undefined : (counts[probe.ijk[axis]] ?? 0)
  if (count === 0) return null
  return (
    <span className="mask" data-count={count}>
      {count === undefined ? '斜位标签' : '截面 · ' + count + ' 格'}
    </span>
  )
}
export function VolumeResult({ scene, count }: { scene: Scene; count: number }) {
  return (
    <div className="result">
      体积 <strong id="mm3">{cubicMillimeters(count, scene.volume.spacing).toFixed(1)} mm³</strong>
    </div>
  )
}
