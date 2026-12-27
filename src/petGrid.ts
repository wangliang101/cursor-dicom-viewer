import type { Slice } from './geometry.ts'
import type { Point } from './volume.ts'

export type Grid = {
  origin: number[]
  axes: number[][]
  // 行进方向依次对应 I、J、K。DICOM Pixel Spacing 的两个分量需交换。
  spacing: Point
  size: Point
}

export type Reference = Pick<
  Slice,
  'study' | 'frame' | 'series' | 'iop' | 'ipp' | 'spacing' | 'rows' | 'cols'
> & {
  step: number
  count: number
}

export type PET = Grid & {
  values: Float32Array<ArrayBuffer>
  peak: number
  unit: string
  // CT 在 PET 的连续 IJK 坐标中的半体素边界，防止给 CT 视野外着色。
  bounds: [Point, Point]
}

export function toIndex(grid: Grid, world: ArrayLike<number>): Point {
  const p = grid.origin
  return grid.axes.map(
    (d, i) =>
      ((world[0] - p[0]) * d[0] + (world[1] - p[1]) * d[1] + (world[2] - p[2]) * d[2]) /
      grid.spacing[i],
  ) as Point
}

// 与 WebGL CLAMP_TO_EDGE + LINEAR 一致，在两侧各保留半个体素的有效范围。
export function petProbe(pet: PET, world: ArrayLike<number>) {
  const p = toIndex(pet, world)
  const [lo, hi] = pet.bounds
  if (p.some((n, i) => !Number.isFinite(n) || n < lo[i] || n >= hi[i])) return
  const [w, h] = pet.size
  const ijk = p.map((x, i) => Math.max(0, Math.min(x, pet.size[i] - 1)))
  const [i, j, k] = ijk.map(Math.floor)
  const [a, b, c] = ijk.map((x) => x - Math.floor(x))
  const offset = (k * h + j) * w + i
  const dx = +(a > 0),
    dy = b > 0 ? w : 0,
    dz = c > 0 ? w * h : 0
  const pair = (n: number) => pet.values[n] * (1 - a) + pet.values[n + dx] * a
  const slice = (n: number) => pair(n) * (1 - b) + pair(n + dy) * b
  return slice(offset) * (1 - c) + slice(offset + dz) * c
}
