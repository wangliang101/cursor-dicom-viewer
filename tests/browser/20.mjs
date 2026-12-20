import { inspectMarker } from '../marker.mjs'
import { match } from '../visual.mjs'
import { writeFileSync } from 'node:fs'
export default async function ({ page, loc, wait, loaded, shot, click, assert, txt, canvasShot }) {
  await wait(() => document.querySelector('#vr .canvas')?.dataset.cut === 'off')
  await click('定位标记球')
  await wait(() => document.querySelector('#voxel')?.textContent === '1400')
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
  const snapshots = {}
  for (const id of ['axial', 'vr']) {
    const q = '#' + id + ' canvas'
    await loaded(q)
    snapshots[id] = await canvasShot(q)
    writeFileSync('artifacts/' + id + '-actual.png', snapshots[id])
  }
  match('axial', snapshots.axial, 0.01)
  match('vr', snapshots.vr, 0.01)
  await click('剖切')
  await wait(
    () => Math.abs(Number(document.querySelector('#vr .canvas')?.dataset.cut) + 12) < 0.001,
  )
  await loaded('#vr canvas')
  assert(!snapshots.vr.equals(await canvasShot('#vr canvas')))
  await click('剖切')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.cut === 'off')
  await loaded('#vr canvas')
  match('vr', await canvasShot('#vr canvas'), 0.01)
  await click('分割')
  await wait(() => document.querySelector('#count')?.textContent === '739')
  await page.mouse.move(15, 12)
  await shot()
  await click('分割')
  await wait(() => document.querySelectorAll('.compass span').length === 12)
  const axes = await loc('.compass').allTextContents()
  // 各面按上、右、下、左读取方向标记。
  assert.deepEqual(axes, ['ALPR', 'SLIR', 'SPIA'])
  const quad = await inspectMarker({ loc, wait })
  await page.screenshot({ path: 'artifacts/quad-marker.png' })
  await click('MPR')
  await wait(
    () => !document.querySelector('#vr') && document.querySelector('#axial').clientHeight > 700,
  )
  const mpr = await inspectMarker({ loc, wait })
  writeFileSync('artifacts/marker.json', JSON.stringify({ axes, quad, mpr }, null, 2))
  await page.screenshot({ path: 'artifacts/mpr-marker.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await loaded('#stack canvas')
  assert.equal(await loc('#primary').getAttribute('data-layout'), '2D')
  assert.equal(await loc('aside').count(), 0)
  await page.screenshot({ path: 'artifacts/mobile-start.png' })
}
