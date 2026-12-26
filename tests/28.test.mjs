import test from 'node:test'
import assert from 'node:assert/strict'
import { compete, crop, drawDisk, applyStroke } from '../src/editing.ts'
import { makeSlice } from '../src/phantom.ts'
test('毫米画笔按行列间距取圆盘，补齐快速扫过的轨迹，单层裁边', () => {
  const dims = [60, 30, 9],
    a = [20, 10, 4]
  const disk = (p, spacing = [1, 1, 1]) => drawDisk(p, 2, 2, dims, spacing)
  const zigzag = Array.from({ length: 4096 }, (_, i) => [i % 2 ? 1023 : 0, 3, 1])
  assert.throws(() => drawDisk(zigzag, 2, 1, [1024, 8, 3], [1, 1, 1]), /过长/)
  assert.equal(disk([a]).size, 13)
  assert.equal(disk([a], [1, 2, 3]).size, 7)
  assert.equal(disk([[0, 0, 0]]).size, 6)
  const thick = disk([a, [45, 10, 4]])
  for (let x = 20; x <= 45; x++) assert(thick.has(x + 60 * (10 + 30 * 4)))
  const points = applyStroke([], thick, dims, false)
  assert.equal(applyStroke(points, thick, dims, false), points)
  assert.equal(applyStroke(points, thick, dims, true).length, 0)
  assert.throws(() => disk([a, [25, 10, 5]]), /轨迹/)
  assert.throws(() => disk([a], [0.001, 0.001, 1]), /间距/)
})
test('三维竞争收敛到 739 个体素，背景种子可以固定排除一部分', async () => {
  const stack = []
  for (let k = 82; k <= 102; k++)
    stack[k] = new Int16Array((await makeSlice(k).arrayBuffer()).slice(-192 * 192 * 2))
  const read = ([x, y, z]) => stack[z][x + y * 192]
  const pick = (p) => crop([51, 84, 92], [192, 192, 144], [1, 1, 1.2], read, p)
  const sample = pick()
  assert.deepEqual(sample.size, [25, 25, 21])
  const a = compete(sample)
  assert.equal(a.points.length, 739)
  assert(a.points.every((p) => read(p) === 1400))
  const edited = compete(pick([56, 84, 92]))
  assert(edited.points.length < 739)
  assert(!edited.points.some((p) => String(p) === '56,84,92'))
  assert.throws(() => pick([0, 0, 0]), /超出/)
  assert.throws(() => pick([51, 84, 92]), /重合/)
  sample.values.fill(0)
  assert.throws(() => compete(sample), /灰度/)
  sample.values[7] = NaN
  assert.throws(() => compete(sample), /无效/)
})
