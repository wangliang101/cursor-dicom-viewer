import type { Point } from './volume.ts'

export type Drawing = '画笔' | '橡皮' | '背景点'
export function drawing(t: string): t is Drawing {
  return t === '画笔' || t === '橡皮' || t === '背景点'
}
export function key([x, y, z]: Point, [w, h]: Point) {
  return x + w * (y + h * z)
}
export function inside(p: Point, size: Point) {
  return p.every((v, i) => Number.isInteger(v) && v >= 0 && v < size[i])
}

// 将轨迹的每段按不超过半个体素采样，圆盘半径取物理毫米。
export function drawDisk(path: Point[], axis: number, radius: number, size: Point, spacing: Point) {
  const a = (axis + 1) % 3,
    b = (axis + 2) % 3
  const du = Math.floor(radius / spacing[a]),
    dv = Math.floor(radius / spacing[b])
  if (
    !Number.isInteger(axis) ||
    axis < 0 ||
    axis > 2 ||
    !path.length ||
    !Number.isFinite(radius) ||
    radius <= 0 ||
    spacing.some((n) => !Number.isFinite(n) || n <= 0) ||
    !path.every((p) => p[axis] === path[0][axis] && inside(p, size))
  )
    throw Error('轨迹超出当前层')
  if ((2 * du + 1) * (2 * dv + 1) > 30000) throw Error('间距过小，请减小笔刷半径')
  const added = new Map<number, Point>()
  const visited = new Set<number>()
  let budget = 500000,
    samples = 100000
  function dab(center: Point) {
    const index = key(center, size)
    if (visited.has(index)) return
    visited.add(index)
    budget -= (2 * du + 1) * (2 * dv + 1)
    if (budget < 0) throw Error('笔画过长，请分几笔绘制')
    for (let u = -du; u <= du; u++)
      for (let v = -dv; v <= dv; v++) {
        if ((u * spacing[a]) ** 2 + (v * spacing[b]) ** 2 > radius ** 2 + 1e-9) continue
        const p: Point = [...center]
        p[a] += u
        p[b] += v
        if (inside(p, size)) added.set(key(p, size), p)
        if (added.size > 20000) throw Error('单笔超过 20,000 个体素，请缩小范围')
      }
  }
  dab(path[0])
  for (let j = 1; j < path.length; j++) {
    const s = path[j - 1],
      t = path[j]
    const steps = Math.max(Math.abs(t[a] - s[a]), Math.abs(t[b] - s[b])) * 2
    samples -= steps
    if (samples < 0) throw Error('笔画过长，请分几笔绘制')
    for (let i = 1; i <= steps; i++)
      dab(s.map((v, k) => Math.round(v + ((t[k] - v) * i) / steps)) as Point)
  }
  return added
}

export function applyStroke(
  points: Point[],
  stroke: Map<number, Point>,
  dims: Point,
  erase: boolean,
) {
  const map = new Map(points.map((p) => [key(p, dims), p]))
  for (const [id, p] of stroke)
    if (erase) map.delete(id)
    else map.set(id, p)
  if (map.size > 20000) throw Error('超过 20,000 个体素，已保留上一笔')
  return map.size === points.length ? points : [...map.values()]
}

export type Crop = {
  size: Point
  origin: Point
  center: Point
  negative?: Point
  values: Float32Array
}
export function crop(
  seed: Point,
  dims: Point,
  spacing: Point,
  read: (p: Point) => number,
  background?: Point,
): Crop {
  if (!inside(seed, dims)) throw Error('请先将十字定位在体数据内')
  const half = spacing.map((n) => Math.max(2, Math.min(20, Math.ceil(12 / n))))
  const origin = seed.map((v, i) => Math.max(0, v - half[i])) as Point
  const size = seed.map((v, i) => Math.min(dims[i], v + half[i] + 1) - origin[i]) as Point
  const local = (p: Point) => p.map((v, i) => v - origin[i]) as Point
  const center = local(seed),
    negative = background ? local(background) : undefined
  if (center.some((v, i) => !v || v === size[i] - 1)) throw Error('种子在边缘，请向内移动至少一层')
  if (negative && !inside(negative, size)) throw Error('背景点超出局部范围，请重新选点或清除背景')
  if (negative && key(center, size) === key(negative, size)) throw Error('背景点不能与前景交点重合')
  const [nx, ny, nz] = size
  const values = new Float32Array(nx * ny * nz)
  let i = 0
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        values[i++] = read([origin[0] + x, origin[1] + y, origin[2] + z])
      }
  return { size, origin, center, negative, values }
}

// 同步 GrowCut。边界和可选的背景点用负标签，强度 1 的种子不会被覆盖。
export function compete({ size, origin, center, negative, values }: Crop) {
  const [w, h, d] = size,
    n = w * h * d
  if (n !== values.length || size.some((v) => v < 3 || v > 41)) throw Error('局部体数据无效')
  let low = Infinity,
    high = -Infinity
  for (const v of values) {
    if (!Number.isFinite(v)) throw Error('局部存在无效体素')
    low = Math.min(low, v)
    high = Math.max(high, v)
  }
  if (high === low) throw Error('选区内没有灰度差异，请移动种子')
  let prev = new Float32Array(n),
    next = new Float32Array(n)
  const neighbors = [-1, 1, -w, w, -w * h, w * h]
  for (let z = 0; z < d; z++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!x || !y || !z || x === w - 1 || y === h - 1 || z === d - 1)
          prev[key([x, y, z], size)] = -1
      }
  if (negative) prev[key(negative, size)] = -1
  prev[key(center, size)] = 1
  next.set(prev)
  const scale = high - low
  for (let turn = 1; turn <= 128; turn++) {
    let changed = false
    for (let z = 1; z < d - 1; z++)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const p = (z * h + y) * w + x
          let best = prev[p]
          if (Math.abs(best) < 1)
            for (const delta of neighbors) {
              const q = p + delta
              if (Math.abs(prev[q]) <= Math.abs(best)) continue
              const attack = Math.fround(prev[q] * (1 - Math.abs(values[p] - values[q]) / scale))
              if (Math.abs(attack) > Math.abs(best)) best = attack
            }
          next[p] = best
          if (best !== prev[p]) changed = true
        }
    ;[prev, next] = [next, prev]
    if (!changed) {
      const points: Point[] = []
      for (let i = 0; i < n; i++)
        if (prev[i] > 0) {
          points.push([
            origin[0] + (i % w),
            origin[1] + (Math.floor(i / w) % h),
            origin[2] + Math.floor(i / (w * h)),
          ])
          if (points.length > 20000) throw Error('结果超出 20,000 个体素，已保留原选区')
        }
      return { points, turn }
    }
  }
  throw Error('128 轮未收敛，请重新选择前景和背景')
}
