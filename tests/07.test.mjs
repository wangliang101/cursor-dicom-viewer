import test from 'node:test'
import assert from 'node:assert/strict'
import { intensity, range, dragWindow } from '../src/window.ts'
test('LINEAR 端点、阈值与手势原点', () => {
  const w = { width: 400, center: 40 }
  assert.deepEqual(range(w), { lower: -160, upper: 239 })
  assert.deepEqual(
    [-160, 40, 239, 490].map((v) => intensity(v, w)),
    [0, 128, 255, 255],
  )
  assert.deepEqual(
    [39, 40].map((v) => intensity(v, { ...w, width: 1 })),
    [0, 255],
  )
  assert.deepEqual(dragWindow(w, 20, -10), { width: 480, center: 70 })
})
