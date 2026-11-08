import vtkPlane from '@kitware/vtk.js/Common/DataModel/Plane'
import type { Types, VolumeViewport3D } from '@cornerstonejs/core'
export function createCut(actor: Types.VolumeActor, view: VolumeViewport3D, signal: AbortSignal) {
  const mapper = actor.getMapper()!
  const plane = vtkPlane.newInstance({ normal: [0, 1, 0] })
  let active = false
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
  return function cut(enabled: boolean, origin: Types.Point3) {
    if (enabled) {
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
