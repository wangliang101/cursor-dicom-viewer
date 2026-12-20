// 小规模区域生长练习。体素坐标按 [列, 行, 层]，六邻域只经共享面连通。
export const defaultThreshold = 1200
export function seedIssue(value: number | undefined, threshold: number) {
  if (value === undefined || !Number.isFinite(value)) return '交点在数据范围外，请在图像内重新定位'
  if (value < threshold) return `当前读数 ${value} 低于阈值 ${threshold}`
  return ''
}
// Cornerstone 的方向矩阵按 I、J、K 依次存储三个世界方向，每个方向占三项。
// 相机可从任意一侧观察同一层。与各轴均不平行的切面没有唯一的固定下标。
const minAlignment = Math.cos((0.01 * Math.PI) / 180)
export function sectionAxis(normal: number[], direction: ArrayLike<number>) {
  const length = Math.hypot(...normal)
  for (let axis = 0; axis < 3; axis++) {
    const i = axis * 3
    const x = direction[i],
      y = direction[i + 1],
      z = direction[i + 2]
    const dot = normal[0] * x + normal[1] * y + normal[2] * z
    const alignment = Math.abs(dot) / (length * Math.hypot(x, y, z))
    if (alignment >= minAlignment) return axis
  }
}

type Index = [number, number, number]
const neighbors: Index[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

export function grow(seed: Index, dims: Index, read: (p: Index) => number, threshold: number) {
  const visited = new Set<number>()
  const voxels: Index[] = []
  function offer(p: Index) {
    if (p.some((v, i) => !Number.isInteger(v) || v < 0 || v >= dims[i])) return
    const id = p[0] + dims[0] * (p[1] + dims[1] * p[2])
    if (visited.has(id)) return
    visited.add(id)
    const value = read(p)
    if (Number.isFinite(value) && value >= threshold) voxels.push(p)
  }
  offer(seed)
  for (let head = 0; head < voxels.length; head++) {
    if (voxels.length > 20000) throw Error('超过 20,000 个体素的练习上限，请提高阈值')
    const [i, j, k] = voxels[head]
    for (const [di, dj, dk] of neighbors) offer([i + di, j + dj, k + dk])
  }
  return voxels
}
export function cubicMillimeters(count: number, spacing: Index) {
  return count * spacing[0] * spacing[1] * spacing[2]
}
