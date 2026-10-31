import { Enums, type VolumeViewport } from '@cornerstonejs/core'
const B = Enums.BlendModes
const blends = {
  MPR: B.COMPOSITE,
  MIP: B.MAXIMUM_INTENSITY_BLEND,
  MinIP: B.MINIMUM_INTENSITY_BLEND,
}
export type Projection = keyof typeof blends
export function projectSlab(view: VolumeViewport, mode: Projection, mm: number) {
  view.setBlendMode(blends[mode])
  if (mode === 'MPR') view.resetSlabThickness()
  else view.setSlabThickness(mm / 2)
  view.render()
  // 读回实际的两个面，避免把 UI 值当成测量值。
  const [a, b] = view.getClippingPlanesForActor()
  if (!a || !b) throw Error('无法确认投影边界')
  const x = a.getOrigin(),
    y = b.getOrigin(),
    n = a.getNormal()
  const distance = Math.abs((x[0] - y[0]) * n[0] + (x[1] - y[1]) * n[1] + (x[2] - y[2]) * n[2])
  view.element.dataset.thickness = String(Number(distance.toFixed(4)))
  return distance
}
