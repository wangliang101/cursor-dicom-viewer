import { grow, cubicMillimeters } from '../src/grow.ts'
import { makeSlice } from '../src/phantom.ts'
import parser from 'dicom-parser'
import test from 'node:test'
import assert from 'node:assert/strict'
test('独立的整数格点枚举核对十一层截面', () => {
  const slices = Array.from({ length: 6 }, (_, k) => {
    let n = 0
    for (let i = -6; i <= 6; i++)
      for (let j = -6; j <= 6; j++) if (25 * (i * i + j * j) + 36 * k * k <= 900) n++
    return n
  })
  assert.deepEqual(slices, [113, 109, 97, 69, 37, 1])
  assert.equal(slices[0] + 2 * slices.slice(1).reduce((a, b) => a + b, 0), 739)
  assert.equal(((1 - 886.8 / (288 * Math.PI)) * 100).toFixed(2), '1.99')
})
test('对实际测试文件做三维区域生长并核对三个中心截面与体积', async () => {
  const map = new Map()
  for (let k = 86; k <= 98; k++) {
    const bytes = new Uint8Array(await makeSlice(k).arrayBuffer())
    const start = parser.parseDicom(bytes).elements.x7fe00010.dataOffset
    map.set(k, new DataView(bytes.buffer, start))
  }
  const read = ([i, j, k]) => map.get(k).getInt16((j * 192 + i) * 2, true)
  const center = [51, 84, 92]
  const selected = grow(center, [192, 192, 144], read, 1200)
  const counts = center.map((value, axis) => selected.filter((p) => p[axis] === value).length)
  assert.deepEqual(counts, [91, 91, 113])
  assert.equal(selected.length, 739)
  assert.equal(cubicMillimeters(selected.length, [1, 1, 1.2]), 886.8)
})

test('保持体素数不变，体积随物理层间距成正比', () => {
  assert.equal(cubicMillimeters(0, [1, 1, 1.2]), 0)
  assert.equal(cubicMillimeters(739, [1, 1, 0.6]), 443.4)
  assert.equal(cubicMillimeters(739, [1, 1, 2.4]), 1773.6)
})
