import assert from 'node:assert/strict'
import test from 'node:test'
import parser from 'dicom-parser'
import vtkSTLReader from '@kitware/vtk.js/IO/Geometry/STLReader.js'
import { makeSlice } from '../src/phantom.ts'
import { grow } from '../src/grow.ts'
import { makeSurface } from '../src/surface.ts'

const grid = { origin: [0, 0, 0], spacing: [1, 1, 1], direction: [1, 0, 0, 0, 1, 0, 0, 0, 1] }
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d]
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
const minus = (a, b) => a.map((x, i) => x - b[i])

// 直接读取二进制文件，独立验算法向、边配对和带符号体积，再交给 vtk.js 读回。
function inspect({ data, triangles }, count, expectedVolume) {
  assert(data instanceof ArrayBuffer)
  assert.equal(triangles, count)
  assert.equal(data.byteLength, 84 + count * 50)
  assert(new Uint8Array(data, 0, 80).every((x) => x === 0))
  const view = new DataView(data)
  assert.equal(view.getUint32(80, true), count)
  const edges = new Set()
  let volume = 0
  for (let t = 0; t < count; t++) {
    const start = 84 + t * 50
    const vector = (n) => [0, 4, 8].map((k) => view.getFloat32(start + n * 12 + k, true))
    const [normal, a, b, c] = [0, 1, 2, 3].map(vector)
    assert.equal(view.getUint16(start + 48, true), 0)
    const v = cross(minus(b, a), minus(c, a))
    const length = Math.hypot(...v)
    assert(length > 0)
    assert(Math.abs(Math.hypot(...normal) - 1) < 1e-5)
    assert(dot(v, normal) / length > 0.99999)
    volume += dot(a, v) / 6
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = from + '|' + to
      assert(!edges.has(key))
      edges.add(key)
    }
  }
  for (const edge of edges) assert(edges.has(edge.split('|').reverse().join('|')))
  assert(Math.abs(volume - expectedVolume) < 0.001, '带符号体积 ' + volume)
  const reader = vtkSTLReader.newInstance()
  try {
    reader.parseAsArrayBuffer(data)
    const mesh = reader.getOutputData()
    assert.equal(mesh.getNumberOfCells(), count)
    return mesh.getBounds()
  } finally {
    reader.delete()
  }
}

test('相邻两格只保留 10 个外露面，旋转、各向异性和反向层序仍使用 LPS 毫米坐标', () => {
  for (const sign of [1, -1]) {
    const oblique = {
      origin: [10, -20, 30],
      spacing: [2, 3, 5],
      direction: new Float32Array([0, 1, 0, -1, 0, 0, 0, 0, sign]),
    }
    const surface = makeSurface(
      [
        [0, 1, 2],
        [1, 1, 2],
      ],
      oblique,
    )
    assert.deepEqual(inspect(surface, 20, 60), [
      5.5,
      8.5,
      -21,
      -17,
      27.5 + sign * 10,
      32.5 + sign * 10,
    ])
  }
})

test('45° 斜向网格按完整方向矩阵变换，法向保持一致', () => {
  const c = Math.SQRT1_2
  const surface = makeSurface([[0, 0, 0]], { ...grid, direction: [c, c, 0, -c, c, 0, 0, 0, 1] })
  const bounds = inspect(surface, 12, 1)
  for (const [i, n] of [-c, c, -c, c, -0.5, 0.5].entries()) assert(Math.abs(bounds[i] - n) < 1e-6)
})

test('标记球掩膜导出为 1,180 个三角形，积分得到 886.8 mm³', async () => {
  const slices = new Map()
  for (let k = 86; k <= 98; k++) {
    const raw = await makeSlice(k).arrayBuffer()
    const start = parser.parseDicom(new Uint8Array(raw)).elements.x7fe00010.dataOffset
    slices.set(k, new DataView(raw, start))
  }
  const read = ([i, j, k]) => slices.get(k).getInt16(2 * (i + 192 * j), true)
  const selected = grow([51, 84, 92], [192, 192, 144], read, 1200)
  assert.equal(selected.length, 739)
  const ball = makeSurface(selected, { ...grid, origin: [-96, -96, -86.4], spacing: [1, 1, 1.2] })
  const bounds = inspect(ball, 4 * (91 + 91 + 113), 886.8)
  for (const [i, n] of [-51.5, -38.5, -18.5, -5.5, 17.4, 30.6].entries())
    assert(Math.abs(bounds[i] - n) < 1e-5)
})

test('内腔从体积中扣除，稀疏的两个孤立体素不分配整个包围盒', () => {
  const shell = Array.from({ length: 27 }, (_, n) => [
    n % 3,
    Math.floor(n / 3) % 3,
    Math.floor(n / 9),
  ])
  shell.splice(13, 1)
  inspect(makeSurface(shell, grid), 2 * (6 * 9 + 6), 26)
  inspect(
    makeSurface(
      [
        [0, 0, 0],
        [10000, 10000, 10000],
      ],
      grid,
    ),
    24,
    2,
  )
})

test('拒绝空掩膜、重复或非格点坐标、超限和无法在 STL 中保留的几何', () => {
  const p = [0, 0, 0]
  assert.throws(() => makeSurface([], grid), /体素/)
  assert.throws(() => makeSurface(Array(20001).fill(p), grid), /20,000/)
  assert.throws(() => makeSurface([p, p], grid), /重复/)
  assert.throws(() => makeSurface([[0, 1, 1.5]], grid), /索引/)
  assert.throws(() => makeSurface([p], { ...grid, spacing: [1, 1, 0] }), /间距/)
  assert.throws(() => makeSurface([p], { ...grid, origin: [NaN, 0, 0] }), /原点/)
  assert.throws(() => makeSurface([p], { ...grid, direction: [1, 0, 0, 1, 0, 0, 0, 0, 1] }), /方向/)
  assert.throws(() => makeSurface([p], { ...grid, origin: [1e10, 0, 0] }), /精度/)
  assert.throws(() => makeSurface([p], { ...grid, spacing: [1, 1, Number.MIN_VALUE] }), /精度/)
})
