import { makeSlice } from '../../src/phantom.ts'
export default async function ({ page, loc, txt, click, loaded, shot, wait, assert }) {
  const counts = (expected) =>
    wait((target) => {
      const el = document.querySelector('#resources')
      if (!el) return false
      const now = JSON.parse(el.dataset.counts)
      return Object.keys(target).every((k) => now[k] === target[k])
    }, expected)
  const close = async () => {
    await click('关闭序列')
    await counts({ engines: 0, views: 0, groups: 0, volumes: 0, bytes: 0, files: 0, wheel: 0 })
    assert.equal(await loc('#primary canvas').count(), 0)
  }
  const ready = (title) =>
    wait(
      (name) =>
        document.querySelector('.case[aria-pressed=true] b')?.textContent === name &&
        document.querySelector('#status')?.textContent === '已就绪',
      title,
    )
  const part = async (group, k, name) => ({
    name: name ?? group + '-' + k + '.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.from(await makeSlice(k, group).arrayBuffer()),
  })
  const a = await part(1, 92, 'slow.dcm')
  const b = await part(2, 92)
  const input = loc('input[type=file]')
  await counts({ engines: 1, views: 4, files: 144, wheel: 0, groups: 2, volumes: 1 })
  await loaded('#vr canvas')
  await shot()
  await click('定位标记球')
  await click('分割')
  await counts({ volumes: 2 })
  await click('分割')
  await counts({ volumes: 1 })
  await click('分割')
  await counts({ volumes: 2 })
  // 上一组只留下亮球，下一组刻意不含球心。沿用旧阈值会得到全黑的 VR。
  await loc('[aria-label="体绘制预设"]').selectOption({ label: '亮球' })
  await click('MIP')
  await loc('[aria-label="厚度滑块"]').fill('80')
  await input.setInputFiles(await Promise.all(Array.from({ length: 30 }, (_, k) => part(12, k))))
  await ready('Phantom 12')
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.cut === 'off')
  assert.equal(await loc('[aria-label="体绘制预设"]').inputValue(), '分叉与骨架')
  await loaded('#vr canvas')
  await click('MIP')
  assert.equal(await loc('[aria-label="厚度滑块"]').inputValue(), '32')
  await close()
  // 拦住真正的 File 读取。B 显示后才允许 A 完成，测试不依赖网络或机器速度。
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      if (this.name !== 'slow.dcm') return read.call(this)
      const bytes = await read.call(this)
      const gate = Promise.withResolvers()
      window.releaseRead = (ok) => (ok ? gate.resolve(bytes) : gate.reject(Error('过期读取失败')))
      try {
        return await gate.promise
      } finally {
        window.releaseRead = undefined
      }
    }
  })
  for (const ok of [true, false]) {
    await input.setInputFiles(a)
    await wait(() => window.releaseRead !== undefined)
    // 第二轮开始时，上一轮同名的 B 仍在显示。等到旧画布退出，才采集新 B。
    const previous = await page.$('#stack canvas')
    await input.setInputFiles(b)
    if (previous) {
      await wait((old) => !old.isConnected, previous)
      await previous.dispose()
    }
    await ready('Phantom 2')
    await counts({ files: 1, views: 1, groups: 0, wheel: 1 })
    // 仍检查实际页面上明暗结构。比较像素时只读当前画布，排除浮层和页面合成。
    await loaded('#stack canvas')
    const stack = await loc('#stack canvas').elementHandle()
    const capture = () =>
      stack.evaluate((c) => {
        if (!c.isConnected || !c.width || !c.height) throw Error('B 的画布已被替换')
        const ctx = c.getContext('2d')
        const current = ctx.getImageData(0, 0, c.width, c.height).data
        const last = window.referenceB
        if (!last) {
          let bright = 0,
            dark = 0
          for (let i = 0; i < current.length; i += 4) {
            if (current[i] < 24) dark++
            if (current[i] > 130) bright++
          }
          if (bright <= 50 || dark <= 50) throw Error('B 缺少有效影像')
          window.referenceB = { pixels: current, width: c.width, height: c.height }
          return -1
        }
        window.referenceB = undefined
        if (c.width !== last.width || c.height !== last.height) throw Error('B 的画布尺寸发生变化')
        return current.findIndex((byte, i) => byte !== last.pixels[i])
      })
    await capture()
    await page.evaluate((ok) => window.releaseRead(ok), ok)
    await wait(() => !window.releaseRead)
    await loaded('#stack canvas')
    assert.equal(await capture(), -1, '过期任务完成后，B 的 RGBA 像素发生变化')
    await stack.dispose()
    assert.equal(await txt('.case b'), 'Phantom 2')
    assert.equal(await txt('#status'), '已就绪')
    assert.equal(await loc('[role=alert]').count(), 0)
  }
  await input.setInputFiles({
    name: 'bad',
    mimeType: 'application/dicom',
    buffer: Buffer.alloc(64),
  })
  await loc('[role=alert]').waitFor()
  assert.equal(await txt('.case b'), 'Phantom 2')
  await loaded('#stack canvas')
  await close()
  const twoSeries = await Promise.all([part(4, 91), part(4, 92), part(4, 93), part(3, 77)])
  for (let i = 0; i < 10; i++) {
    await input.setInputFiles(twoSeries)
    await ready('Phantom 4')
    await counts({ files: 3, views: 1, wheel: 1 })
    await loc('#stack .canvas').hover()
    await page.mouse.wheel(0, -120)
    await wait(() => document.querySelector('#position')?.textContent.includes('第 2 / 3'))
    await loc('.case').nth(1).click()
    await ready('Phantom 3')
    await counts({ files: 1, views: 1, wheel: 1 })
    await close()
  }
}
