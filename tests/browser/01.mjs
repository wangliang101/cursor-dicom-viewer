export default async function ({ page, click, loc, wait, assert, shot }) {
  await page.setViewportSize({ width: 1000, height: 700 })
  const match = () =>
    wait(() => {
      const r = document.querySelector('#primary').getBoundingClientRect()
      return (
        document.querySelector('#size').textContent ===
        Math.round(r.width) + ' × ' + Math.round(r.height)
      )
    })
  await match()
  const old = await loc('#primary').boundingBox()
  assert(old.height > 0)
  await click('序列栏')
  await match()
  const wide = await loc('#primary').boundingBox()
  assert.equal(wide.width - old.width, 200)
  await loc('#primary').evaluate((el) => (el.style.height = '0px'))
  await wait(() => document.querySelector('#size').textContent === '等待视口尺寸')
  await loc('#primary').evaluate((el) => (el.style.height = ''))
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('序列栏')
  await match()
  await shot()
  // 连续开关两次，排除宽度重复扣减。
  const initial = await loc('#primary').boundingBox()
  for (const state of ['false', 'true']) {
    await click('序列栏')
    await match()
    assert.equal(await loc('[aria-label="序列栏"]').getAttribute('aria-pressed'), state)
  }
  assert.deepEqual(await loc('#primary').boundingBox(), initial)
}
