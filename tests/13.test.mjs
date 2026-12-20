import test from 'node:test'
import assert from 'node:assert/strict'
import parser from 'dicom-parser'
import { makeSlice } from '../src/phantom.ts'

test('穿过球心的 32 mm 冠状位厚层，沿同一条采样线复算 MIP 与 MinIP', async () => {
  const bytes = new Uint8Array(await makeSlice(92).arrayBuffer())
  const ds = parser.parseDicom(bytes)
  const pixels = new DataView(bytes.buffer, ds.elements.x7fe00010.dataOffset)
  const columns = ds.uint16('x00280011')
  const read = (j) => pixels.getInt16(2 * (j * columns + 51), true)
  // 以 j = 84 为中心，两侧各取 16 mm，包含两端的体素中心。
  const line = Array.from({ length: 33 }, (_, i) => read(68 + i))
  assert.deepEqual([69, 84, 93, 100].map(read), [-801, 1400, 490, -804])
  assert.equal(Math.max(...line), 1400)
  assert.equal(Math.min(...line), -804)
})
