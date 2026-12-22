import { useLayoutEffect, useMemo } from 'react'
import type { Scene, Plane, Probe, Point } from './volume.ts'
import { cubicMillimeters } from './grow.ts'
import { attachLabelmap } from './labelmap.ts'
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
  useLayoutEffect(() => attachLabelmap(scene, plane, points), [scene, plane, points])
  // 保留第 17 章标准层位的格点计数。斜切不对应任何一个固定的 IJK 层。
  const axis = { axial: 2, coronal: 1, sagittal: 0 }[plane]
  const counts = useMemo(() => {
    const slices: number[] = []
    for (const p of points) slices[p[axis]] = (slices[p[axis]] ?? 0) + 1
    return slices
  }, [axis, points])
  if (!points.length || scene.signal.aborted) return null
  const count = probe.tilt[plane] > 0.01 ? undefined : (counts[probe.ijk[axis]] ?? 0)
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
