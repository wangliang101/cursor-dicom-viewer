import { utilities } from '@cornerstonejs/core'
import type { Scene, Plane, Probe, Point } from './volume.ts'
import { cubicMillimeters } from './grow.ts'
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
  if (!points.length || scene.signal.aborted) return null
  const axis = { axial: 2, coronal: 1, sagittal: 0 }[plane]
  const section = points.filter((p) => p[axis] === probe.ijk[axis])
  if (!section.length) return null
  function corner(p: Point, d: number) {
    const index = p.map((x, i) => (i === axis ? x : x + d)) as Point
    return scene
      .ortho(plane)
      .worldToCanvas(utilities.transformIndexToWorld(scene.volume.imageData!, index))
  }
  const path = section
    .map((p) => {
      const [x, y] = corner(p, -0.5),
        [u, v] = corner(p, 0.5)
      return ['M', x, y, 'H', u, 'V', v, 'H', x, 'Z'].join(' ')
    })
    .join(' ')
  return (
    <svg className="overlay mask" data-count={section.length}>
      <path d={path} fill="#25f2b4" fillOpacity=".64" />
    </svg>
  )
}
export function VolumeResult({ scene, count }: { scene: Scene; count: number }) {
  return (
    <div className="result">
      体积 <strong id="mm3">{cubicMillimeters(count, scene.volume.spacing).toFixed(1)} mm³</strong>
    </div>
  )
}
