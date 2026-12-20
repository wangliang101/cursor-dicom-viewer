import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { compare } from './visual.mjs'
import { header, order } from '../src/geometry.ts'
import { makeSeries } from '../src/phantom.ts'
import { intensity } from '../src/window.ts'
import { grow } from '../src/grow.ts'

test('同一对体素在 250/1200 窗下显示白色和中灰，分割沿用模态值', () => {
  const values = [1400, 1200]
  const gray = values.map((x) => intensity(x, { width: 250, center: 1200 }))
  assert.deepEqual(gray, [255, 128])
  const select = (threshold) => grow([0, 0, 0], [2, 1, 1], ([i]) => values[i], threshold)
  assert.deepEqual(select(1200), [
    [0, 0, 0],
    [1, 0, 0],
  ])
  assert.deepEqual(select(1201), [[0, 0, 0]])
})

test('故障注入 · 恢复按实例号排序时，物理方向断言必须报错', async () => {
  const slices = await Promise.all(makeSeries().map(header))
  const check = (xs) =>
    assert(Math.abs(xs[78].ipp[2] - xs[77].ipp[2] - 1.2) < 1e-5, '相邻层位移异常')
  check(order(slices).slices)
  const wrong = slices.sort((a, b) => a.instance - b.instance)
  assert.throws(() => check(wrong), /相邻层位移异常/)
  assert.equal((wrong[77].ipp[2] - wrong[76].ipp[2]).toFixed(1), '-42.0')
})
for (const name of ['axial', 'vr']) {
  test('故障注入 · ' + name + ' 须拒绝黑屏、错误尺寸和左右翻转', () => {
    const bytes = readFileSync('tests/baselines/' + name + '.png')
    const img = PNG.sync.read(bytes)
    const { width, height } = img
    const blank = new PNG({ width, height })
    const mirrored = new PNG({ width, height })
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = 4 * (x + y * width)
        mirrored.data.set(img.data.subarray(i, i + 4), 4 * (width - 1 - x + y * width))
        blank.data[i + 3] = 255
      }
    assert.equal(compare(bytes, bytes, name).ratio, 0)
    assert(compare(bytes, PNG.sync.write(blank), name).ratio > 0.02)
    assert(compare(bytes, PNG.sync.write(mirrored), name).ratio > 0.02)
    assert.throws(
      () => compare(bytes, PNG.sync.write(new PNG({ width: 2, height: 2 })), name),
      /画布尺寸不同/,
    )
  })
}
