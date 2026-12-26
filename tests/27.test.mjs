import assert from 'node:assert/strict'
import test from 'node:test'
import parser from 'dicom-parser'
import { readSEG, writeSEG } from '../src/seg.ts'
import { header } from '../src/geometry.ts'
import { CT_STORAGE, makeSlice } from '../src/phantom.ts'

const slices = () =>
  Array.from({ length: 3 }, (_, k) => ({
    study: '1.2.1',
    series: '1.2.2',
    frame: '1.2.3',
    sop: '1.2.4.' + (k + 1),
    rows: 3,
    cols: 3,
    iop: [1, 0, 0, 0, 1, 0],
    ipp: [-10, 3, 1.2 * k],
    spacing: [0.8, 0.9],
    losslessForSeg: true,
  }))
const points = [
  [0, 0, 0],
  [2, 2, 0],
  [0, 0, 2],
  [2, 2, 2],
]
const item = (ds, tag, n = 0) => ds.elements[tag].items[n].dataSet

test('27 稀疏帧逐位连续拼接，第二帧从上一帧末字节的第二位开始', () => {
  const rows = slices()
  const { bytes, frames } = writeSEG(rows, points.toReversed(), 1.2)
  const ds = parser.parseDicom(bytes)
  assert.equal(frames, 2)
  assert.equal(ds.string('x00020010'), '1.2.840.10008.1.2.1')
  assert.equal(ds.string('x00020002'), '1.2.840.10008.5.1.4.1.1.66.4')
  assert.equal(ds.string('x00020003'), ds.string('x00080018'))
  assert.equal(ds.string('x0020000d'), rows[0].study)
  assert.equal(ds.string('x00200052'), rows[0].frame)
  assert.notEqual(ds.string('x0020000e'), rows[0].series)
  assert.match(ds.string('x00080018'), /^2\.25\.[1-9]\d{1,38}$/)
  assert.equal(ds.elements.x00100010.length, 0)
  assert.equal(ds.elements.x00100020.length, 0)
  const per = item(ds, 'x52009230', 1)
  const ref = item(item(per, 'x00089124'), 'x00082112')
  assert.equal(ref.string('x00081150'), CT_STORAGE)
  assert.equal(ref.string('x00081155'), '1.2.4.3')
  assert.equal(item(per, 'x00209113').string('x00200032'), '-10\\3\\2.4')
  assert.equal(item(per, 'x00209111').uint32('x00209157', 1), 2)
  assert.equal(ds.elements.x7fe00010.length, 4)
  assert.deepEqual([...bytes.subarray(ds.elements.x7fe00010.dataOffset)], [1, 3, 2, 0])
  assert.deepEqual(readSEG(rows, bytes), { points, frames })
  assert.deepEqual(
    readSEG(rows.toReversed(), bytes).points,
    points.map(([i, j, k]) => [i, j, 2 - k]),
  )
})

test('27 逐帧方向和间距不能被首帧的舍入值覆盖', () => {
  const rows = slices()
  rows[2].spacing[0] += 0.00004
  rows[2].iop = [1, 0.00003, 0, -0.00003, 1, 0]
  const { bytes } = writeSEG(rows, points, 1.2)
  const ds = parser.parseDicom(bytes)
  assert.equal(item(ds, 'x52009229').elements.x00289110, undefined)
  const per = item(ds, 'x52009230', 1)
  assert.equal(item(per, 'x00289110').floatString('x00280030'), 0.80004)
  assert.equal(item(per, 'x00209116').floatString('x00200037', 3), -0.00003)
  assert.deepEqual(readSEG(rows, bytes).points, points)
})

test('27 同尺寸仍可能错层、错向、错检查、错参考系或错序列', () => {
  const { bytes } = writeSEG(slices(), points, 1.2)
  for (const key of ['study', 'frame', 'series'])
    assert.throws(
      () =>
        readSEG(
          slices().map((r) => ({ ...r, [key]: '1.3.9' })),
          bytes,
        ),
      /参考系/,
    )
  assert.throws(
    () =>
      readSEG(
        slices().map((r) => ({ ...r, cols: 4 })),
        bytes,
      ),
    /行列数/,
  )
  for (const [change, message] of [
    [{ ipp: [-10, 3, 2.41] }, /位置/],
    [{ iop: [1, 0, 0, 0, -1, 0] }, /方向/],
    [{ spacing: [0.9, 0.8] }, /像素间距/],
    [{ sop: '1.2.4.4' }, /不存在/],
    [{ sop: '1.2.4.1' }, /唯一/],
  ]) {
    const rows = slices()
    Object.assign(rows[2], change)
    assert.throws(() => readSEG(rows, bytes), message)
  }
})

test('27 拒绝截断、重复源帧、错段、非二值及空掩膜', () => {
  const rows = slices()
  const { bytes } = writeSEG(rows, points, 1.2)
  const ds = parser.parseDicom(bytes)
  const per = item(ds, 'x52009230', 1)
  const ref = item(item(per, 'x00089124'), 'x00082112')
  const change = (at, b) => bytes.with(at, b)
  assert.throws(() => readSEG(rows, bytes.slice(0, 8)), /Part 10/)
  assert.throws(() => readSEG(rows, bytes.slice(0, -1)), /截断/)
  assert.throws(() => readSEG(rows, change(ref.elements.x00081155.dataOffset + 6, 49)), /重复/)
  assert.throws(
    () => readSEG(rows, change(item(per, 'x0062000a').elements.x0062000b.dataOffset, 2)),
    /段不符/,
  )
  assert.throws(() => readSEG(rows, change(ds.elements.x00280100.dataOffset, 8)), /BINARY/)
  assert.throws(() => readSEG(rows, change(ds.elements.x00280008.dataOffset, 49)), /帧数/)
  assert.throws(() => readSEG(rows, change(ds.elements.x00020010.dataOffset, 49 + 1)), /显式/)
  assert.throws(
    () => readSEG(rows, bytes.slice().fill(0, ds.elements.x7fe00010.dataOffset)),
    /为空/,
  )
})

test('27 只写入唯一且在网格内的选区，拒绝标注有损的源切片', async () => {
  const rows = await Promise.all([0, 1, 2].map((k) => header(makeSlice(k))))
  const { bytes } = writeSEG(rows, [[17, 31, 2]], 1.2)
  assert.deepEqual(readSEG(rows, bytes), { points: [[17, 31, 2]], frames: 1 })
  assert.throws(() => writeSEG(rows, [], 1.2), /先分割/)
  assert.throws(() => writeSEG(rows, [...points, points[0]], 1.2), /重复/)
  assert.throws(() => writeSEG(rows, [[1, 1, 3]], 1.2), /网格/)
  assert.throws(() => writeSEG(rows, [[1.4, 1, 1]], 1.2), /网格/)
  assert.throws(() => writeSEG(rows, new Array(20001), 1.2), /20,000/)
  rows[2].losslessForSeg = false
  assert.throws(() => writeSEG(rows, points, 1.2), /无损/)
})

test('27 高占用掩膜在上限处中断，未超限的最大深度稀疏掩膜可恢复', () => {
  const rows = Array.from({ length: 512 }, (_, k) => ({
    ...slices()[0],
    rows: 256,
    cols: 512,
    ipp: [1, 2, k],
    sop: '1.2.4.' + (k + 1),
  }))
  const sparse = rows.map((_, k) => [511, 255, k])
  const { bytes } = writeSEG(rows, sparse, 1)
  assert.deepEqual(readSEG(rows, bytes).points, sparse)
  const ds = parser.parseDicom(bytes)
  assert.equal(ds.elements.x7fe00010.length, 8 * 1024 * 1024)
  assert.throws(() => readSEG(rows, bytes.fill(255, ds.elements.x7fe00010.dataOffset)), /20,000/)
})
