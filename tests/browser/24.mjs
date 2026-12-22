import { writeFileSync } from 'node:fs'
import { checkPairs } from '../tool-pairs.mjs'
import { makeSlice } from '../../src/phantom.ts'
import { rotationHandle } from '../crosshairs.mjs'

export default async function (ctx) {
  const { page, click, wait, loc, txt, assert, drag, shot } = ctx
  const button = (name) => page.getByRole('button', { name, exact: true })
  const pressed = async (name) => (await button(name).getAttribute('aria-pressed')) === 'true'
  const ready = () => wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  const point = async () => txt('#world')
  const layers = () =>
    wait(() =>
      ['axial', 'coronal', 'sagittal'].every((id) => {
        const c = document.querySelector('#' + id + ' canvas')
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        for (let i = 0; i < data.length; i += 4)
          if (data[i + 1] - data[i] > 50 && data[i + 1] - data[i + 2] > 12) return true
        return false
      }),
    )
  const selected = async (name) => {
    assert.deepEqual(
      await loc('nav [data-mouse][aria-pressed=true]').evaluateAll((els) =>
        els.map((el) => el.dataset.mouse),
      ),
      [name],
    )
    assert.equal(await loc('#primary').getAttribute('data-tool'), name)
  }
  const emptyRuler = async () => {
    await wait(() => !document.querySelector('.ruler text'))
    assert(await button('撤销').isDisabled())
  }
  await ready()
  await page.setViewportSize({ width: 881, height: 768 })
  assert(
    await loc('nav').evaluate((el) => el.scrollWidth <= el.clientWidth),
    '窄桌面工具栏右端被裁切',
  )
  await page.setViewportSize({ width: 1019, height: 768 })
  await wait(() => {
    const c = document.querySelector('#axial canvas')
    return c.width === c.clientWidth && c.height === c.clientHeight && c.clientWidth < 300
  })
  const q = '#axial .canvas'
  const m = page.mouse
  await loc(q).click({ position: { x: 18, y: 95 } })
  await wait(() => document.querySelector('#voxel').textContent === '-1000')
  await click('参数栏')
  await click('分割')
  const notice = loc('#tool-notice')
  await notice.waitFor()
  assert.match(await notice.innerText(), /-1000.*低于阈值 1200/)
  assert(!(await pressed('分割')))
  await selected('定位')
  await click('调整阈值')
  await wait(() => document.activeElement?.getAttribute('aria-label') === '阈值')
  await page.keyboard.press('Enter')
  await click('参数栏')
  await click('分割')
  await click('分割标记球')
  await layers()
  assert.match(await notice.innerText(), /739.*886.8/)
  await click('参数栏')
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
  assert.equal(await txt('#mm3'), '886.8 mm³')
  await click('测量')
  await click('剖切')
  await wait(() => document.querySelector('#vr .canvas').dataset.cut !== 'off')
  await selected('测量')
  assert((await pressed('剖切')) && (await pressed('分割')))
  const anchor = await point()
  await drag(q, 52, 32)
  const measure = await loc('#axial .ruler text').textContent()
  const vr = loc('#vr .canvas')
  const normal = await vr.getAttribute('data-normal')
  await drag('#vr .canvas', 42, 25)
  assert.notEqual(await vr.getAttribute('data-normal'), normal)
  assert.equal(await point(), anchor)
  await layers()
  await loc('#inspector').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await shot()
  await click('分割')
  assert.equal(await txt('#count'), '0')
  assert.equal(await loc('#axial .ruler text').textContent(), measure)
  assert(await pressed('剖切'))
  await click('撤销')
  await emptyRuler()
  await click('剖切')
  console.log('掩膜、剖切、测量与 VR 独立')
  // 切换布局后松开指针不能产生一条跨坐标系的测量。
  for (const action of ['2', 'blur', 'escape', 'cancel']) {
    const box = await loc(q).boundingBox()
    await m.move(box.x + 60, box.y + 72)
    await m.down()
    await m.move(box.x + 99, box.y + 104, { steps: 3 })
    await loc('#axial .ruler text').waitFor()
    if (action === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    else if (action === 'cancel') await loc(q).dispatchEvent('pointercancel', { pointerId: 1 })
    else await page.keyboard.press(action === 'escape' ? 'Escape' : action)
    await m.up()
    await emptyRuler()
  }
  await click('MIP')
  await click('放大 coronal')
  await drag('#coronal .canvas', 45, 15)
  await emptyRuler()
  await click('切回薄层测量')
  await drag('#coronal .canvas', 45, 15)
  await loc('#coronal .ruler text').waitFor()
  await page.keyboard.press('Escape')
  await click('放大 axial')
  assert(await button('撤销').isDisabled())
  await page.keyboard.press('Escape')
  await click('撤销')
  await emptyRuler()
  await click('MPR + VR')
  await ready()
  await click('放大 axial')
  await click('剖切')
  assert.equal(await loc('#primary').getAttribute('data-solo'), '')
  await click('放大 vr')
  await click('平移')
  assert.equal(await loc('#primary').getAttribute('data-solo'), '')
  await click('剖切')
  await click('调窗')
  await loc(q).click({ position: { x: 48, y: 101 } })
  await click('定位')
  await page.waitForTimeout(450)
  assert.equal(await point(), anchor, '调窗的轻点不得延迟触发定位')
  console.log('中断测量、厚层、单窗、延迟点击通过')
  // 标签异步安装不能撤销用户在下一次绘制之前执行的回正。
  await click('定位标记球')
  for (const slab of [false, true]) {
    const move = await rotationHandle(page, 'axial')
    await m.down()
    for (let i = 1; i <= 8; i++) await move(i * 0.05)
    await m.up()
    await wait(() => parseFloat(document.querySelector('[data-plane=coronal] b').textContent) > 18)
    if (slab) {
      await click('分割')
      await layers()
      await click('MIP')
      await wait(() => !document.querySelector('#coronal .mask'))
    }
    await page.evaluate(async (slab) => {
      const byName = (name) =>
        [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name)
      const action = slab ? byName('薄层') : document.querySelector('#segment')
      action.click()
      await Promise.resolve()
      await Promise.resolve()
      byName('回正').click()
    }, slab)
    await layers()
    await page.evaluate(async () => {
      for (let n = 0; n < 6; n++) await new Promise(requestAnimationFrame)
    })
    assert.deepEqual(await loc('.angles b').allTextContents(), ['0.0°', '0.0°', '0.0°'])
    assert.equal(await point(), anchor)
    await click('分割')
  }
  console.log('分割同帧回正通过')
  // 正常导入 15 张无患者信息的测试文件。手动在轴位点标记球，不能借用体模快捷入口。
  const files = await Promise.all(
    Array.from({ length: 15 }, async (_, i) => {
      const file = makeSlice(85 + i, 24)
      return { name: file.name, mimeType: file.type, buffer: Buffer.from(await file.arrayBuffer()) }
    }),
  )
  await loc('input[type=file]').setInputFiles(files)
  await wait(
    () =>
      document.querySelector('.case b')?.textContent === 'Phantom 24' &&
      document.querySelector('#status').textContent === '已就绪',
  )
  assert(await button('分割').isDisabled())
  await loc('[aria-label="切片"]').fill('8')
  await wait(() => document.querySelector('#position').textContent.includes('第 8 / 15'))
  await click('MPR + VR')
  await ready()
  assert.equal(await button('定位标记球').count(), 0)
  await click('分割')
  await notice.waitFor()
  assert.equal(await button('分割标记球').count(), 0)
  await page.keyboard.press('Escape')
  const box = await loc(q).boundingBox()
  const scale = Math.min(box.width, box.height) / 192
  await m.click(box.x + box.width / 2 - 44.5 * scale, box.y + box.height / 2 - 11.5 * scale)
  await wait(() => document.querySelector('#voxel').textContent === '1400')
  await click('分割')
  await layers()
  assert.equal(await txt('#count'), '739')
  await click('关闭序列')
  for (const name of ['平移', '缩放', '调窗', '测量', '定位', '分割', '剖切', '撤销', '复位'])
    assert(await button(name).isDisabled(), name + ' 应禁用')
  console.log('文件导入与关闭通过')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  const results = await checkPairs(ctx)
  writeFileSync('artifacts/tool-pairs.json', JSON.stringify(results, null, 2))
  console.log('通过工具切换', results.length)
}
