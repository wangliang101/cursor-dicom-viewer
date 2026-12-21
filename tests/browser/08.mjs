export default async function ({ page, wait, click, shot, loaded, loc, assert }) {
  await wait(() => document.querySelector('#status').innerText.includes('已就绪'))
  await click('MPR')
  await wait(() => document.querySelector('#dims')?.textContent === '192 × 192 × 144')
  const ids = await loc('.canvas').evaluateAll((xs) => xs.map((x) => x.dataset.volume))
  assert.equal(ids.length, 3)
  assert(ids[0] && new Set(ids).size === 1)
  const [a, b, c] = await Promise.all(
    ['axial', 'coronal', 'sagittal'].map((p) => loaded('#' + p + ' canvas')),
  )
  assert(!a.equals(b) && !b.equals(c) && !a.equals(c))
  await shot()
  await loc('#sagittal .canvas').hover()
  await page.mouse.wheel(0, 110)
  assert(!c.equals(await loaded('#sagittal canvas')))
  assert(a.equals(await loaded('#axial canvas')))
}
