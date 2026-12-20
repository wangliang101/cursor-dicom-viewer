export default async function ({ page, wait, click, shot, loaded, loc, assert }) {
  await wait(() => document.querySelector('#status').innerText.includes('已就绪'))
  await click('MPR')
  await wait(() => document.querySelector('#dims')?.textContent === '192 × 192 × 144')
  const ids = await loc('.canvas').evaluateAll((xs) => xs.map((x) => x.dataset.volume))
  assert.equal(ids.length, 3)
  assert(ids[0] && new Set(ids).size === 1)
  const planes = ['axial', 'coronal', 'sagittal']
  await wait(() => {
    const canvases = Array.from(document.querySelectorAll('.canvas canvas'))
    return (
      canvases.length === 3 &&
      canvases.every((c) => c.width === c.clientWidth && c.height === c.clientHeight && c.width > 0)
    )
  })
  // 元数据就绪时，调窗和首次 resize 可能还在绘制。把三张图当成同一组，
  // 逐张截图防止并发样式覆盖，连续两组完全一致才作为基准。
  const frame = await page.addStyleTag({ content: '.pane::after {visibility:hidden !important}' })
  async function capture() {
    const images = []
    for (const p of planes) images.push(await loaded('#' + p + ' canvas'))
    return images
  }
  async function stable(accept) {
    const deadline = Date.now() + 45000
    let last = await capture()
    do {
      const now = await capture()
      if (accept(now) && now.every((img, i) => img.equals(last[i]))) return now
      last = now
    } while (Date.now() < deadline)
    assert.fail('三面画布没有完成预期的滚动并稳定下来')
  }
  const [a, b, c] = await stable(() => true)
  assert(!a.equals(b) && !b.equals(c) && !a.equals(c))
  const origin = await loc('#world').innerText()
  await shot()
  await loc('#sagittal .canvas').hover()
  await page.mouse.wheel(0, 110)
  const [nextA, nextB, nextC] = await stable(([, , z]) => !z.equals(c))
  assert(!c.equals(nextC))
  assert(a.equals(nextA), '滚动矢状位不应改变轴位')
  assert(b.equals(nextB), '滚动矢状位不应改变冠状位')
  await page.mouse.wheel(0, -110)
  const restored = await stable(([, , z]) => z.equals(c))
  assert.deepEqual(restored, [a, b, c])
  assert.equal(await loc('#world').innerText(), origin)
  await frame.evaluate((style) => style.remove())
  assert.deepEqual(await loc('.canvas').evaluateAll((xs) => xs.map((x) => x.dataset.volume)), ids)
}
