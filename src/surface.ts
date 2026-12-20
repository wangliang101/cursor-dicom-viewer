import vtkImageData from '@kitware/vtk.js/Common/DataModel/ImageData.js'
import vtkPolyData from '@kitware/vtk.js/Common/DataModel/PolyData.js'
import vtkSTLWriter from '@kitware/vtk.js/IO/Geometry/STLWriter.js'

type Index = [number, number, number]
type Grid = {
  origin: ArrayLike<number>
  spacing: ArrayLike<number>
  direction: ArrayLike<number>
}

function geometry(grid: Grid) {
  const origin = Array.from(grid.origin)
  const spacing = Array.from(grid.spacing)
  const direction = Array.from(grid.direction)
  if (
    origin.length !== 3 ||
    spacing.length !== 3 ||
    direction.length !== 9 ||
    ![...origin, ...spacing, ...direction].every(Number.isFinite) ||
    spacing.some((s) => s <= 0)
  )
    throw Error('缺少有效的体数据原点、方向或间距')
  // 方向矩阵的三列为 I、J、K 轴在 LPS 中的方向。负行列式会翻转三角形绕序。
  const [a, b, c, d, e, f, g, h, i] = direction
  const det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e)
  if (
    Math.abs(Math.abs(det) - 1) > 0.005 ||
    [Math.hypot(a, b, c), Math.hypot(d, e, f), Math.hypot(g, h, i)].some(
      (n) => Math.abs(n - 1) > 0.003,
    ) ||
    [a * d + b * e + c * f, a * g + b * h + c * i, d * g + e * h + f * i].some(
      (n) => Math.abs(n) > 0.003,
    )
  )
    throw Error('体数据方向须为正交单位向量')
  return {
    image: vtkImageData.newInstance({ origin, spacing, direction }),
    det,
    step: Math.min(...spacing),
  }
}

// 离散掩膜的边界在相邻体素中心的中点。只为外露面建网格，体数据边缘以外也视为空。
export function makeSurface(points: Index[], grid: Grid) {
  if (!points.length || points.length > 20000) throw Error('STL 导出需要 1 至 20,000 个体素')
  const occupied = new Set<string>()
  for (const p of points) {
    if (p.length !== 3 || p.some((n) => !Number.isSafeInteger(n) || n < 0))
      throw Error('分割体素索引无效')
    occupied.add(p.join(','))
  }
  if (occupied.size !== points.length) throw Error('分割体素重复')

  const { image, det, step } = geometry(grid)
  const mesh = vtkPolyData.newInstance()
  try {
    // 上界取每个体素露出六个面。空间只取决于掩膜大小，不随包围盒增长。
    const vertices = new Float32Array(points.length * 6 * 4 * 3)
    const cells = new Uint32Array(points.length * 6 * 2 * 4)
    let faces = 0
    for (const p of points) {
      for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3,
          v = (axis + 2) % 3
        for (const sign of [-1, 1]) {
          const next: Index = [...p]
          next[axis] += sign
          if (occupied.has(next.join(','))) continue

          const first = 4 * faces
          for (let k = 0; k < 4; k++) {
            const corner: Index = [...p]
            corner[axis] += sign / 2
            corner[u] += k === 1 || k === 2 ? 0.5 : -0.5
            corner[v] += k >= 2 ? 0.5 : -0.5
            const world = image.indexToWorld(corner)
            for (let j = 0; j < 3; j++) {
              // vtk.js 36.4.1 写出六位有效数字的 Float32。先量化再求法向，防止小面塌缩。
              const x = world[j],
                value = Math.fround(Number(x.toPrecision(6)))
              if (
                !Number.isFinite(value) ||
                Math.abs(value - x) + Math.abs(x) * Number.EPSILON >= step / 20
              )
                throw Error('坐标超出 STL 精度范围，请检查原点和间距')
              vertices[(first + k) * 3 + j] = value
            }
          }
          // 正向 U × V 沿当前坐标轴，反面和镜像网格分别需要反转一次。
          const b = first + (sign * det > 0 ? 1 : 3)
          const d = first + (sign * det > 0 ? 3 : 1)
          cells.set([3, first, b, first + 2, 3, first, first + 2, d], faces * 8)
          faces++
        }
      }
    }
    mesh.getPoints().setData(vertices.subarray(0, faces * 12), 3)
    mesh.getPolys().setData(cells.subarray(0, faces * 8))
    const triangles = 2 * faces
    // 默认二进制输出在该版运行时为 DataView，类型声明仍为 vtkPolyData。
    const stl: unknown = vtkSTLWriter.writeSTL(mesh)
    if (
      !(stl instanceof DataView) ||
      !(stl.buffer instanceof ArrayBuffer) ||
      stl.buffer.byteLength !== 84 + 50 * triangles ||
      stl.getUint32(80, true) !== triangles
    )
      throw Error('STL 写入失败')
    return { data: stl.buffer, triangles }
  } finally {
    mesh.delete()
    image.delete()
  }
}
