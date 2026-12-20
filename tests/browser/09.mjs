import { inspectMarker } from '../marker.mjs'
export default async function ({ wait, page, loc, click, txt, assert, shot, drag }) {
  await click('MPR')
  await click('定位')
  await click('定位标记球')
  await wait(() => document.querySelector('#voxel')?.textContent === '1400')
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
  assert.equal(await txt('#world'), '-45 · -12 · 24')
  assert.equal(await loc('.canvas svg circle[r="2.5"]').count(), 3)
  await shot()
  const el = loc('#axial .canvas')
  await el.click({ position: { x: 5, y: 5 } })
  await page.waitForTimeout(350)
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
  await el.click()
  await wait(() => document.querySelector('#voxel').textContent !== '1400')
  await click('定位标记球')
  await click('缩放')
  await drag('#axial .canvas', 0, -35)
  await page.setViewportSize({ width: 1376, height: 866 })
  await wait(
    () =>
      document.querySelector('#size').textContent.endsWith('788') ||
      document.querySelector('#size').textContent.endsWith('758'),
  )
  await click('定位')
  await inspectMarker({ loc, wait })
  const cross = await loc('#axial .canvas svg circle[r="2.5"]').boundingBox()
  await page.mouse.click(cross.x + cross.width / 2, cross.y + cross.height / 2)
  await page.waitForTimeout(350)
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
}
