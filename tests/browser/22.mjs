import { rotationHandle } from '../crosshairs.mjs'
export default async function ({ page, wait, click, assert, txt, loc, loaded, drag, shot }) {
  const normal = async (id) =>
    (await loc('#' + id).getAttribute('data-normal')).split(',').map(Number)
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0)
  const ids = ['axial', 'coronal', 'sagittal']
  const vectors = () => Promise.all(ids.map(normal))
  async function check() {
    const n = await vectors()
    for (let i = 0; i < 3; i++) {
      assert(Math.abs(dot(n[i], n[(i + 1) % 3])) < 1e-4, '仍然两两正交')
      assert(Math.abs(dot(n[i], n[i]) - 1) < 1e-4)
    }
    assert.equal(await txt('#ijk'), '51 · 84 · 92')
    assert.equal(await txt('#voxel'), '1400')
    return n
  }
  const turn = async (id, angle) => {
    const move = await rotationHandle(page, id)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await move((angle * i) / 12)
    await page.mouse.up()
  }
  await wait(() => document.querySelector('#vr .canvas')?.dataset.cut === 'off')
  await click('定位标记球')
  await click('定位')
  const base = await check()
  const old = await loaded('#coronal canvas')
  await turn('axial', 0.5)
  await wait(() => document.querySelector('#coronal .caption').innerText.includes('斜位'))
  const one = await check()
  assert(dot(base[0], one[0]) > 0.999)
  assert(dot(base[1], one[1]) < 0.95)
  assert(!old.equals(await loaded('#coronal canvas')))
  const before = await loaded('#axial canvas')
  await turn('coronal', -0.36)
  await wait(() => document.querySelector('#axial .caption').innerText.includes('斜位'))
  const two = await check()
  assert(dot(one[0], two[0]) < 0.98)
  assert(dot(one[1], two[1]) > 0.999)
  assert(!before.equals(await loaded('#axial canvas')))
  await loc('#inspector').evaluate((el) => (el.scrollTop = 0))
  await shot()
  await page.setViewportSize({ width: 1350, height: 860 })
  await wait(() => document.querySelector('#size').textContent.endsWith('752'))
  await loaded('#coronal canvas')
  const resized = await check()
  for (let i = 0; i < 3; i++) assert(dot(two[i], resized[i]) > 0.9999)
  await click('剖切')
  await wait(() => document.querySelector('#vr .canvas').dataset.cutNormal)
  const cut = (await loc('#vr .canvas').getAttribute('data-cut-normal')).split(',').map(Number)
  assert(dot(cut, two[1]) < -0.999)
  await click('剖切')
  await click('分割')
  await wait(() =>
    ['axial', 'coronal', 'sagittal'].every((id) => {
      const c = document.querySelector('#' + id + ' canvas')
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      for (let j = 0; j < data.length; j += 4)
        if (data[j + 1] - data[j] > 50 && data[j + 1] - data[j + 2] > 12) return true
      return false
    }),
  )
  const segmented = await check()
  for (let i = 0; i < 3; i++) assert(dot(two[i], segmented[i]) > 0.9999)
  await click('分割')
  await click('回正')
  await wait(() => !document.querySelector('#coronal .caption').innerText.includes('斜位'))
  const reset = await check()
  for (let i = 0; i < 3; i++) assert(dot(base[i], reset[i]) > 0.99999)
  await drag('#axial .canvas', 65, 31, 10)
  await wait(() => document.querySelector('#ijk').textContent !== '51 · 84 · 92')
}
