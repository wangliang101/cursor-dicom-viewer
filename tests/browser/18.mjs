import { PNG } from 'pngjs'

export default async function ({ page, click, loc, wait, txt, assert, loaded, shot }) {
  page.setDefaultTimeout(90000)
  const four = ['axial', 'coronal', 'sagittal', 'vr']
  // 一帧内同时核对所有可见面。避免在刚调整布局时反复滚动画布并分别抓图。
  async function checkPanes(ids) {
    await page.waitForFunction(
      (ids) =>
        ids.every((id) => {
          const c = document.querySelector('#' + id + ' canvas')
          return (
            c &&
            c.clientWidth > 0 &&
            c.clientHeight > 0 &&
            c.width === c.clientWidth &&
            c.height === c.clientHeight &&
            getComputedStyle(c).visibility === 'visible'
          )
        }),
      ids,
      { timeout: 90000 },
    )
    const boxes = await Promise.all(ids.map((id) => loc('#' + id + ' canvas').boundingBox()))
    const img = PNG.sync.read(
      await page.screenshot({
        timeout: 90000,
        style:
          '.pane > :not(.canvas), .pane::after, .canvas svg, #resources {visibility:hidden !important}',
      }),
    )
    for (const [i, box] of boxes.entries()) {
      assert(
        box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= img.width &&
          box.y + box.height <= img.height,
        ids[i] + ' 画布超出视窗',
      )
      let bright = 0,
        dark = 0
      for (let y = Math.ceil(box.y); y < Math.floor(box.y + box.height); y++) {
        for (let x = Math.ceil(box.x); x < Math.floor(box.x + box.width); x++) {
          const value = img.data[4 * (y * img.width + x)]
          if (value > 130) bright++
          if (value < 24) dark++
        }
      }
      assert(bright > 50 && dark > 50, ids[i] + ' 画布缺少结构 ' + dark + '/' + bright)
    }
  }
  await wait(() => document.querySelector('#vr .canvas')?.dataset.volume)
  await loaded('#vr canvas')
  await click('定位标记球')
  const expected = await txt('#ijk')
  assert.equal(expected, '51 · 84 · 92')
  // 在同一帧内发出两个操作，第二个必须胜出，覆盖原生工具对双击的延迟判定。
  await page.evaluate(() => {
    const pane = document.querySelector('#axial .canvas')
    const rect = pane.getBoundingClientRect()
    for (const type of ['mousedown', 'mouseup', 'click']) {
      pane.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
          detail: 1,
          buttons: type === 'mousedown' ? 1 : 0,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      )
    }
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent.trim() === '定位标记球')
      .click()
  })
  // 等待越过旧版单击判定窗口，防止断言只读到点击前的旧值。
  await page.waitForTimeout(350)
  assert.equal(await txt('#ijk'), expected)
  assert.equal(await txt('#voxel'), '1400')
  await loc('#coronal .canvas').dblclick({ position: { x: 145, y: 197 } })
  await wait(() => document.querySelector('#primary').dataset.solo === 'coronal')
  const large = await loc('#coronal').boundingBox()
  assert(large.width > 900)
  await page.keyboard.press('Escape')
  await wait(() => !document.querySelector('#primary').dataset.solo)
  assert.equal(expected, await txt('#ijk'))
  const input = loc('[aria-label=窗宽]')
  await input.fill('1200')
  await input.press('Enter')
  assert.equal(await loc('#primary').getAttribute('data-layout'), 'MPR + VR')
  await click('序列栏')
  await click('参数栏')
  assert.equal(await loc('aside').count(), 0)
  await click('序列栏')
  await click('参数栏')
  await wait(() => document.querySelectorAll('.compass span').length === 12)
  await checkPanes(four)
  await shot()
  await page.setViewportSize({ width: 390, height: 844 })
  await wait(() => document.querySelectorAll('aside').length === 0)
  assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth))
  await click('参数栏')
  await click('序列栏')
  assert.equal(await loc('aside').count(), 1)
  await page.keyboard.press('Escape')
  assert.equal(await loc('aside').count(), 0)
  await click('放大 coronal')
  await wait(() => document.querySelector('#primary').dataset.solo === 'coronal')
  await checkPanes(['coronal'])
  await page.keyboard.press('Escape')
  await wait(() => document.activeElement?.getAttribute('aria-label') === '放大 coronal')
  assert.equal(
    await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
    '放大 coronal',
  )
  assert.equal(await txtWhenOpen(), expected)
  async function txtWhenOpen() {
    await click('参数栏')
    return txt('#ijk')
  }
  await page.keyboard.press('Escape')
  await checkPanes(four)
  await page.screenshot({ path: 'artifacts/mobile.png' })
  await click('MPR')
  await wait(() => !document.querySelector('#vr'))
  const axial = await loc('#axial').boundingBox()
  const coronal = await loc('#coronal').boundingBox()
  assert(axial.width >= coronal.width * 1.9 && axial.y + axial.height <= coronal.y + 1)
  await checkPanes(['axial', 'coronal', 'sagittal'])
}
