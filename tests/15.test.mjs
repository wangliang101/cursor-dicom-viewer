import { distance, calibratedLength } from '../src/length.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
test('世界距离、行列间距和非等距反例', () => {
  assert.equal(distance([-45, -12, 24], [-35, -12, 24]), 10)
  assert.equal(calibratedLength(3, 2, [2, 1]), 5)
  assert.equal(calibratedLength(3, 2, [1, 2]).toFixed(2), '6.32')
})

test('交换端点和整体平移都不改变三维距离', () => {
  assert.equal(distance([0, 0, 0], [3, 4, 12]), 13)
  assert.equal(distance([3, 4, 12], [0, 0, 0]), 13)
  assert.equal(distance([-45, -12, 24], [-42, -8, 36]), 13)
  assert.equal(distance([1, 2, 3], [1, 2, 3]), 0)
})
