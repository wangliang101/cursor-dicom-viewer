export default async function ({ wait, loc, click, drag, loaded, txt, shot, assert, page }) {
  await click('MPR')
  await click('定位标记球')
  const id = await loc('#axial .canvas').getAttribute('data-volume')
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.volume)
  await wait(() =>
    Array.from(document.querySelectorAll('.canvas canvas')).every(
      (c) =>
        Math.abs(c.width - c.clientWidth * devicePixelRatio) < 1 &&
        Math.abs(c.height - c.clientHeight * devicePixelRatio) < 1,
    ),
  )
  const vr = loc('#vr .canvas')
  assert.equal(await vr.getAttribute('data-volume'), id)
  // 隐藏活动边框，避免额外点击与紧随其后的拖动组成双击。
  const frame = await page.addStyleTag({
    content: '.pane::after { visibility: hidden !important }',
  })
  const mpr = await loaded('#axial canvas')
  const before = await loaded('#vr canvas')
  const normal = await vr.getAttribute('data-normal')
  await drag('#vr .canvas', 106, 35)
  await wait((prior) => {
    const current = document.querySelector('#vr .canvas')?.dataset.normal
    return current && current !== prior
  }, normal)
  const after = await vr.getAttribute('data-normal')
  assert.notEqual(after, normal)
  assert(!before.equals(await loaded('#vr canvas')))
  assert(mpr.equals(await loaded('#axial canvas')), '转动 VR 不应旋转轴位')
  await frame.evaluate((style) => style.remove())
  assert.equal(await vr.getAttribute('data-volume'), id)
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
  await shot()
  await click('定位')
  await loc('#axial .canvas').click()
  await wait(() => document.querySelector('#voxel').textContent !== '1400')
  assert.equal(await vr.getAttribute('data-normal'), after)
}
