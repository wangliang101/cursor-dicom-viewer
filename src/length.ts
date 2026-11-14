import type { Point } from './volume.ts'
export function distance(a: Point, b: Point) {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
}
export function calibratedLength(columns: number, rows: number, [row, column]: number[]) {
  return distance([0, 0, 0], [columns * column, rows * row, 0])
}
