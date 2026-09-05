import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSeries, makeSlice } from '../src/phantom.ts'
import { header, inspect, order } from '../src/geometry.ts'
import parser from 'dicom-parser'

const example = await header(makeSlice(0))
const stack = [0, 1, 2, 3].map((k) => ({ ...example, sop: '1.2.' + (k + 1), ipp: [0, 0, k] }))

test('144 份 Part 10 文件，实例顺序已打乱，重建物理顺序', async () => {
  const files = makeSeries()
  const { slices, step, positions } = await inspect(files)
  assert.equal(slices.length, 144)
  assert.deepEqual(
    slices.slice(0, 3).map((s) => s.instance),
    [1, 38, 75],
  )
  assert.ok(Math.abs(step - 1.2) < 1e-5)
  assert.equal(positions[92], 24)
  assert.deepEqual(slices[92].ipp, [-96, -96, 24])
})
test('标记球中心 IJK = [51,84,92]，存储值为 1400', async () => {
  const bytes = new Uint8Array(await makeSlice(92).arrayBuffer())
  const parsed = parser.parseDicom(bytes)
  const start = parsed.elements.x7fe00010.dataOffset
  assert.equal(new DataView(bytes.buffer).getInt16(start + 2 * (84 * 192 + 51), true), 1400)
})
test('相同 Z 的矢状采集应按 X 排序', () => {
  const sagittal = stack.map((s, k) => ({ ...s, iop: [0, 1, 0, 0, 0, 1], ipp: [k, 5, 10] }))
  assert.deepEqual(order(sagittal.reverse()).positions, [0, 1, 2, 3])
})
test('斜采集沿法向仍是 1 mm', () => {
  const oblique = stack.map((s, k) => ({
    ...s,
    iop: [1, 0, 0, 0, 0.8, 0.6],
    ipp: [0, -k * 0.6, k * 0.8],
  }))
  assert.ok(Math.abs(order(oblique.reverse()).step - 1) < 1e-5)
})
for (const [name, patch, reason] of [
  ['混合序列', { series: '1.2.99' }, /混入/],
  ['参考系变化', { frame: '1.2.3' }, /坐标系/],
  ['重复实例', { sop: stack[0].sop }, /重复的 SOP/],
  ['重复层位', { ipp: [0, 0, 1] }, /重复层位/],
  ['缺层', { ipp: [0, 0, 4] }, /不规则/],
  ['面内漂移', { ipp: [0.2, 0, 3] }, /面内漂移/],
  ['无效间距', { spacing: [0, 1] }, /Pixel Spacing/],
  ['矩阵变化', { cols: 256 }, /矩阵/],
  ['方向缺失', { iop: [] }, /IOP/],
  ['非正交', { iop: [1, 0, 0, 1, 0, 0] }, /不正交/],
]) {
  test('拒绝' + name, () =>
    assert.throws(() => order([...stack.slice(0, 3), { ...stack[3], ...patch }]), reason),
  )
}

test('矩阵相同也不能拼接不同的像素编码或像素间距', () => {
  for (const change of [{ pixelType: '16/15/0/0/1' }, { spacing: [1, 0.8] }]) {
    assert.throws(
      () => order([...stack.slice(0, 3), { ...stack[3], ...change }]),
      /矩阵、像素编码、间距/,
    )
  }
})
