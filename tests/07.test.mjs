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

test('提高窗位时同一点变暗，收窄窗宽时 40 与 80 HU 的灰度差增大', () => {
  const pair = (width) => [40, 80].map((x) => intensity(x, { width, center: 40 }))
  assert.deepEqual(pair(400), [128, 153])
  assert.equal(intensity(40, { width: 400, center: 140 }), 64)
  assert.deepEqual(pair(100), [129, 232])
})

test('调窗拖动到极端位置时钳制数值，回到起点无漂移', () => {
  const start = { width: 400, center: 40 }
  assert.deepEqual(dragWindow(start, -3000, 3000), { width: 1, center: -4096 })
  assert.deepEqual(dragWindow(start, 3000, -3000), { width: 8192, center: 4096 })
  assert.deepEqual(dragWindow(start, 0, 0), { width: 400, center: 40 })
})
