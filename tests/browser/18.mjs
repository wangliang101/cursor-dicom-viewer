export default async function ({ page, click, loc, wait, txt, assert, loaded, shot }) {
  await wait(() => document.querySelector('#vr .canvas')?.dataset.volume)
  await loaded('#vr canvas')
  await click('定位标记球')
  const expected = await txt('#ijk')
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
  await wait(() =>
    Array.from(document.querySelectorAll('#primary canvas')).every(
      (c) => c.width === c.clientWidth && c.height === c.clientHeight,
    ),
  )
  await loaded('#axial canvas')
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
  await loaded('#coronal canvas')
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
  await wait(() =>
    Array.from(document.querySelectorAll('#primary canvas')).every(
      (c) => c.clientWidth > 0 && c.width === c.clientWidth && c.height === c.clientHeight,
    ),
  )
  await loaded('#axial canvas')
  await page.screenshot({ path: 'artifacts/mobile.png' })
}
