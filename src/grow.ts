// 仅用于小规模体模。体素坐标按 [列, 行, 层]，六邻域只经共享面连通。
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
    if (voxels.length > 20000) throw Error('超过体模练习的区域上限。')
    const [i, j, k] = voxels[head]
    for (const [di, dj, dk] of neighbors) offer([i + di, j + dj, k + dk])
  }
  return voxels
}
export function cubicMillimeters(count: number, spacing: Index) {
  return count * spacing[0] * spacing[1] * spacing[2]
}
