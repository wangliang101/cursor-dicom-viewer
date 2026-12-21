export default async function ({ click, txt, wait, assert, shot, loc, page, drag }) {
  await click('MPR + VR')
  await click('定位标记球')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.volume)
  await click('分割')
  assert.equal(await txt('#mm3'), '886.8 mm³')
  assert.equal(await loc('.mask').count(), 3)
  const axial = loc('#axial .mask')
  assert.equal(await axial.getAttribute('data-count'), '113')
  await shot()
  await click('缩放')
  await drag('#axial .canvas', 0, -35)
  assert.equal(await txt('#mm3'), '886.8 mm³')
  await click('MIP')
  assert.equal(await loc('#coronal .mask').count(), 0)
  await loc('#axial .canvas').hover()
  for (const n of [109, 97, 69, 37, 1]) {
    await page.mouse.wheel(0, 100)
    await wait((n) => Number(document.querySelector('#axial .mask')?.dataset.count) === n, n)
  }
  await page.mouse.wheel(0, 100)
  await axial.waitFor({ state: 'hidden' })
  assert.equal(await txt('#mm3'), '886.8 mm³')
}
