import { dot } from './geometry.ts'
import vtkPlane from '@kitware/vtk.js/Common/DataModel/Plane'
import type { Types, VolumeViewport3D } from '@cornerstonejs/core'
export function createCut(actor: Types.VolumeActor, view: VolumeViewport3D, signal: AbortSignal) {
  const mapper = actor.getMapper()!
  const plane = vtkPlane.newInstance({ normal: [0, 1, 0] })
  let active = false
  view.element.dataset.planes = String(mapper.getClippingPlanes().length)
  view.element.dataset.cut = 'off'
  const remove = () => {
    if (active) mapper.removeClippingPlane(plane)
    active = false
  }
  signal.addEventListener(
    'abort',
    () => {
      remove()
      plane.delete()
    },
    { once: true },
  )
  return function cut(enabled: boolean, origin: Types.Point3, coronal: Types.Point3) {
    if (!enabled && !active) return
    if (enabled) {
      const n = coronal.map((x) => -x) as Types.Point3
      if (
        active &&
        dot(plane.getNormal(), n) > 1 - 1e-8 &&
        Math.abs(dot(n, plane.getOrigin()) - dot(n, origin)) < 1e-4
      )
        return
      plane.setNormal(...n)
      view.element.dataset.cutNormal = n.join(',')
      plane.setOrigin(...origin)
      if (!active) mapper.addClippingPlane(plane)
      active = true
      mapper.modified()
    } else remove()
    view.element.dataset.planes = String(mapper.getClippingPlanes().length)
    view.element.dataset.cut = active ? String(plane.getOrigin()[1]) : 'off'
    view.render()
  }
}
