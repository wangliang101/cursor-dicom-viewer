import cross from './31-cross.mjs'
import { PNG } from 'pngjs'
import { petFiles } from '../31-pet.mjs'
import { rotationHandle } from '../crosshairs.mjs'

export default async function (ctx) {
  const { page, loc, wait, txt, shot, click, assert } = ctx
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  const three = 'axial coronal sagittal'
  const painted = async (ids = three) =>
    wait((ids) => document.querySelector('#pet-layer')?.dataset.planes === ids, ids)
  const layer = loc('#pet-layer')
  const idle = async () =>
    page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    })
  const open = async (options) => {
    const picking = page.waitForEvent('filechooser')
    await click('载入 PET')
    await (
      await picking
    ).setFiles(
      await Promise.all(
        petFiles(options).map(async (f) => ({
          name: f.name,
          mimeType: f.type,
          buffer: Buffer.from(await f.arrayBuffer()),
        })),
      ),
    )
  }
  await click('融合示例')
  await wait(
    () =>
      document.querySelector('#pet-layer')?.dataset.planes ||
      document.querySelector('#fusion [role=status]'),
  )
  assert.equal(await loc('#fusion [role=status]').count(), 0, await txt('#fusion'))
  await painted()
  await wait(() => document.querySelector('#ijk')?.textContent === '51 · 84 · 92')
  assert.equal(await txt('#voxel'), '1400')
  assert.equal(await txt('#pet-value'), '8800 Bq/mL')
  await loc('#fusion').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.mouse.move(0, 0)
  await idle()
  await shot()
  const centers = async () =>
    Promise.all(
      three.split(' ').map(async (id) => {
        const box = await loc('#' + id + ' .canvas svg circle[r="2.5"]').boundingBox()
        assert(box, id + ' 十字线中心')
        return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]
      }),
    )
  const screen = async () => {
    await idle()
    return PNG.sync.read(await page.screenshot())
  }
  const colored = (img, [x, y], cyan = false) => {
    let n = 0
    for (let j = y - 5; j <= y + 5; j++)
      for (let i = x - 5; i <= x + 5; i++) {
        const at = 4 * (j * img.width + i)
        const delta = img.data[at] - img.data[at + 2]
        if (cyan ? delta < -18 : delta > 45) n++
      }
    return n
  }
  const verifyGold = async () => {
    const image = await screen()
    const n = (await centers()).map((p) => colored(image, p))
    assert(
      n.every((count) => count > 60),
      '三面标记中心附近应为热金色 ' + n,
    )
    return image
  }
  const gold = await verifyGold()
  const slider = page.getByRole('slider', { name: '不透明度滑块', exact: true })
  // 连续调节时应复用纹理，不能为每个输入事件重建体数据。
  const texture = await layer.evaluateHandle((el) => {
    const gl = el.getContext('webgl2')
    return gl.getParameter(gl.TEXTURE_BINDING_3D)
  })
  const latency = await slider.evaluate(async (el) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    const start = performance.now()
    for (let i = 0; i < 18; i++) {
      setter.call(el, String(i * 5))
      el.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise(requestAnimationFrame)
    }
    return (performance.now() - start) / 18
  })
  assert.equal(await layer.evaluate((el) => el.style.opacity), '0.85')
  console.log('不透明度连续调节，每帧平均耗时（含等待刷新）', latency.toFixed(1), 'ms')
  await slider.press('Home')
  assert.equal(await layer.evaluate((el) => el.style.opacity), '0')
  const clear = await screen()
  for (const p of await centers()) assert(colored(clear, p) < 45, '关掉颜色后可见原始 CT')
  const vr = await loc('#vr .canvas').boundingBox()
  for (let j = 30; j < vr.height - 30; j += 3)
    for (let i = 30; i < vr.width - 30; i += 3) {
      const at = 4 * (Math.round(vr.y + j) * clear.width + Math.round(vr.x + i))
      assert.deepEqual(
        gold.data.subarray(at, at + 3),
        clear.data.subarray(at, at + 3),
        '融合不能改变 CT VR',
      )
    }
  await slider.press('End')
  await click('青蓝')
  const cyan = await screen()
  for (const p of await centers()) assert(colored(cyan, p, true) > 60, '换色后三窗保持对齐')
  await page.getByRole('slider', { name: '色标上限滑块', exact: true }).press('Home')
  assert.match(await txt('#fusion .pet-legend'), /440 Bq\/mL/)
  assert.equal(await txt('#pet-value'), '8800 Bq/mL')
  await click('热金')
  assert(
    await layer.evaluate((el, previous) => {
      const gl = el.getContext('webgl2')
      return !!previous && previous === gl.getParameter(gl.TEXTURE_BINDING_3D)
    }, texture),
  )
  await texture.dispose()
  await click('MIP')
  await painted('axial sagittal')
  await click('薄层')
  await painted()
  await click('放大 coronal')
  await painted('coronal')
  await page.keyboard.press('Escape')
  await painted()
  await click('定位')
  const rotate = await rotationHandle(page, 'axial')
  await page.mouse.down()
  await rotate(0.3)
  await page.mouse.up()
  await verifyGold()
  await open({ frame: '2.25.31' })
  await loc('#fusion [role=status]').waitFor()
  assert.match(await txt('#fusion [role=status]'), /参考坐标系/)
  assert.equal(await txt('#pet-value'), '8800 Bq/mL')
  await open()
  await wait(() => document.querySelector('#pet-value')?.textContent === '3000 Bq/mL')
  await painted()
  await verifyGold()
  const outside = await loc('#axial .canvas').boundingBox()
  await page.mouse.click(outside.x + outside.width * 0.5, outside.y + outside.height * 0.5)
  await wait(() => document.querySelector('#pet-value')?.textContent === '视野外')
  await click('定位标记球')
  await wait(() => document.querySelector('#pet-value')?.textContent === '3000 Bq/mL')
  const gl = await layer.evaluateHandle((el) => el.getContext('webgl2'))
  await click('关闭融合')
  await layer.waitFor({ state: 'detached' })
  assert(await gl.evaluate((context) => context.isContextLost()))
  await gl.dispose()
  assert.equal(await txt('#voxel'), '1400')
  await open()
  await painted()
  await click('2D')
  await layer.waitFor({ state: 'detached' })
  await loc('#fusion').waitFor({ state: 'detached' })
  await click('MPR')
  await loc('#fusion').waitFor()
  assert.equal(await layer.count(), 0)
  await cross(ctx)
}
