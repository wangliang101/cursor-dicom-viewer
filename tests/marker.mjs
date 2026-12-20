import { PNG } from 'pngjs'
import assert from 'node:assert/strict'

// 窗下限 1075 高于体模内其它结构。独立测量图像上的亮球，不能把十字线算进去。
export async function inspectMarker({ loc, wait }) {
  for (const [label, value] of [
    ['窗位', '1200'],
    ['窗宽', '250'],
  ]) {
    const input = loc('[aria-label="' + label + '"]')
    await input.fill(value)
    await input.press('Enter')
  }
  await wait(() =>
    Array.from(document.querySelectorAll('.canvas canvas')).every(
      (c) => c.width === c.clientWidth && c.height === c.clientHeight && c.width > 0,
    ),
  )
  const errors = {}
  for (const id of ['axial', 'coronal', 'sagittal']) {
    const q = '#' + id + ' canvas'
    const box = await loc(q).boundingBox()
    const { data, width, height } = PNG.sync.read(
      await loc(q).screenshot({
        style: '.pane > :not(.canvas), .canvas svg, #resources {visibility: hidden !important}',
      }),
    )
    // 测试视口固定 DPR 1、偶数边长。按像素中心还原 CSS 坐标。
    assert.equal(width, box.width)
    assert.equal(height, box.height)
    let n = 0,
      sx = 0,
      sy = 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[4 * (y * width + x)] < 128) continue
        n++
        sx += x + 0.5
        sy += y + 0.5
      }
    }
    assert(n > 50 && n < width * height * 0.02, id + ' 亮球面积异常 ' + n)
    const cross = await loc('#' + id + ' .canvas svg circle[r="2.5"]').boundingBox()
    const dx = box.x + sx / n - cross.x - cross.width / 2
    const dy = box.y + sy / n - cross.y - cross.height / 2
    const error = Math.hypot(dx, dy)
    assert(error <= 1, id + ' 球心偏离十字线 ' + error.toFixed(3) + ' CSS px')
    errors[id] = Number(error.toFixed(3))
  }
  console.log('球心偏差（CSS px）', errors)
  return errors
}
