import { grow } from '../src/grow.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
test('六邻域不能跨角点，低于阈值返回空集合', () => {
  const read = ([i, j, k]) => (i === j && j === k ? 1400 : 0)
  assert.deepEqual(grow([0, 0, 0], [2, 2, 2], read, 1200), [[0, 0, 0]])
  assert.deepEqual(grow([0, 0, 1], [2, 2, 2], read, 1200), [])
})
test('孤立高值点无法混入球体，队列内不出现重复项', () => {
  const read = ([i, j, k]) =>
    25 * (i - 10) ** 2 + 25 * (j - 10) ** 2 + 36 * (k - 10) ** 2 <= 900 || i + j + k === 0
      ? 1400
      : 30
  const selected = grow([10, 10, 10], [20, 20, 20], read, 1200)
  assert.equal(selected.length, 739)
  assert.equal(new Set(selected.map(String)).size, 739)
  assert(!selected.some((p) => p.join() === '0,0,0'))
  assert.throws(() => grow([0, 0, 0], [30, 30, 30], () => 1, 1), /上限/)
})
