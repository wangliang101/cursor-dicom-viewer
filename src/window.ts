export type WindowLevel = { width: number; center: number }
export const standard: WindowLevel = { width: 1800, center: -200 }
export function range({ width, center }: WindowLevel) {
  return { lower: center - width / 2, upper: center + width / 2 - 1 }
}
export function intensity(value: number, w: WindowLevel) {
  const { lower, upper } = range(w)
  if (value <= lower) return 0
  if (value >= upper) return 255
  return Math.round((255 * (value - lower)) / (upper - lower))
}
export function dragWindow(start: WindowLevel, x: number, y: number) {
  return {
    width: Math.max(1, Math.min(8192, Math.round(start.width + 4 * x))),
    center: Math.max(-4096, Math.min(4096, Math.round(start.center - 3 * y))),
  }
}
