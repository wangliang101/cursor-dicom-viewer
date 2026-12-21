import { distance, calibratedLength } from '../src/length.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
test('世界距离、行列间距和非等距反例', () => {
  assert.equal(distance([-45, -12, 24], [-35, -12, 24]), 10)
  assert.equal(calibratedLength(3, 2, [2, 1]), 5)
  assert.equal(calibratedLength(3, 2, [1, 2]).toFixed(2), '6.32')
})
