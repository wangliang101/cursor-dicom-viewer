import { PNG } from 'pngjs'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync } from 'node:fs'
export function compare(reference, candidate, name) {
  const { width, height, data: a } = PNG.sync.read(reference)
  const actual = PNG.sync.read(candidate)
  assert.deepEqual([actual.width, actual.height], [width, height], '画布尺寸不同')
  const diff = new PNG({ width, height })
  // 体绘制着色器使用随机抖动纹理。按小块的 RGB 均值比较，轴位仍逐像素比较。
  const step = name === 'vr' ? 4 : 1
  const limit = name === 'vr' ? 12 : 18
  let changed = 0
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      const sum = [0, 0, 0]
      const indexes = []
      for (let row = y; row < Math.min(y + step, height); row++)
        for (let col = x; col < Math.min(x + step, width); col++) {
          const i = 4 * (row * width + col)
          indexes.push(i)
          for (let c = 0; c < 3; c++) sum[c] += a[i + c] - actual.data[i + c]
        }
      const mismatch = sum.some((n) => Math.abs(n) > limit * indexes.length)
      if (mismatch) changed += indexes.length
      for (const i of indexes) {
        const dim = a[i] >> 2
        diff.data.set(mismatch ? [255, 48, 112, 255] : [dim, dim, dim, 255], i)
      }
    }
  return { ratio: changed / (width * height), diff: PNG.sync.write(diff) }
}
export function match(name, bytes, tolerance) {
  const base = 'artifacts/' + name
  writeFileSync(base + '-actual.png', bytes)
  // 缺少基准时失败，不能自动批准这次输出。
  const expected = readFileSync('tests/baselines/' + name + '.png')
  writeFileSync(base + '-expected.png', expected)
  const { ratio, diff } = compare(expected, bytes, name)
  writeFileSync(base + '-diff.png', diff)
  console.log(name + ' 差异面积占比 ' + (ratio * 100).toFixed(4) + '%')
  assert(ratio <= tolerance, name + ' 超过允许差异 ' + tolerance)
}
