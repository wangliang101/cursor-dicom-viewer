import test from 'node:test'
import assert from 'node:assert/strict'
import parser from 'dicom-parser'
import { makeSeries, makeSlice } from '../src/phantom.ts'
test('144 张 Part 10 的像素边界、实例标识和重排规律', async () => {
  const files = makeSeries(),
    series = new Set(),
    uids = new Set()
  for (const [i, f] of files.entries()) {
    const bytes = new Uint8Array(await f.arrayBuffer())
    const ds = parser.parseDicom(bytes)
    assert.equal(ds.elements.x7fe00010.length, 73728)
    assert.equal(ds.intString('x00200013'), i + 1)
    series.add(ds.string('x0020000e'))
    uids.add(ds.string('x00080018'))
    if (i === 92) {
      const data = new DataView(bytes.buffer, ds.elements.x7fe00010.dataOffset)
      assert.equal(data.getInt16(32358, true), 1400)
      assert.equal(data.getInt16(32358 + 12, true), 1400)
      assert(data.getInt16(32358 + 14, true) <= 960)
      assert.notEqual(data.getInt16(2 * (51 * 192 + 84), true), 1400)
    }
  }
  assert.equal(files.length, 144)
  assert.equal(series.size, 1)
  assert.equal(uids.size, 144)
  assert.throws(() => makeSlice(144))
})

test('以带符号小端格式解读空气和标记球，检查层号边界', async () => {
  const bytes = new Uint8Array(await makeSlice(92).arrayBuffer())
  const ds = parser.parseDicom(bytes)
  const data = new DataView(bytes.buffer, ds.elements.x7fe00010.dataOffset)
  assert.equal(ds.uint16('x00280103'), 1)
  assert.equal(data.getInt16(0, true), -1000)
  assert.equal(data.getInt16(32358, true), 1400)
  assert.throws(() => makeSlice(-1))
  assert.throws(() => makeSlice(2.5))
})
