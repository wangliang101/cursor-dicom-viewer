import parser from 'dicom-parser'
import { readFile, writeFile } from 'node:fs/promises'

export default async function ({ page, wait, loc, click, txt, shot, assert }) {
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  await click('定位标记球')
  await wait(() => document.querySelector('#ijk')?.textContent === '51 · 84 · 92')
  const save = page.getByRole('button', { name: '导出 SEG', exact: true })
  assert(await save.isDisabled())
  await click('分割')
  await wait(() => document.querySelector('#count')?.textContent === '739')
  const transfer = page.waitForEvent('download')
  await save.click()
  const download = await transfer
  assert.equal(download.suggestedFilename(), 'region-seg.dcm')
  const bytes = await readFile(await download.path())
  await writeFile('artifacts/region-seg.dcm', bytes)
  const ds = parser.parseDicom(bytes)
  assert.equal(ds.string('x00080016'), '1.2.840.10008.5.1.4.1.1.66.4')
  assert.equal(ds.string('x00280008'), '11')
  assert.equal(ds.elements.x7fe00010.length, 50688)
  assert.equal(await txt('#seg-io [role=status]'), '已导出 11 帧')
  await click('分割')
  await wait(() => document.querySelector('#count')?.textContent === '0')
  const load = async (buffer) => {
    const pending = page.waitForEvent('filechooser')
    await click('导入 SEG')
    await (await pending).setFiles({ name: 'test.dcm', mimeType: 'application/dicom', buffer })
  }
  await loc('#axial .canvas').hover()
  await page.mouse.wheel(0, 90)
  await wait(() => document.querySelector('#ijk').textContent !== '51 · 84 · 92')
  await load(bytes)
  await wait(() => document.querySelector('#count')?.textContent === '739')
  await wait(() => document.querySelector('#region-mean')?.textContent === '1400')
  assert.equal(await txt('#seg-io [role=status]'), '已载入 11 帧 · 739 个体素')
  await click('定位选区')
  await wait(() => document.querySelector('#ijk').textContent === '51 · 84 · 92')
  await wait(() => document.querySelector('#axial .mask')?.dataset.count === '113')
  assert.equal(await txt('#mm3'), '886.8 mm³')
  await loc('#seg-io').scrollIntoViewIfNeeded()
  await loc('#tool-notice').waitFor({ state: 'hidden' })
  await shot()
  // 帧数、行列数和像素完全相同，只改参考系 UID。不得覆盖原有结果。
  const mismatch = Buffer.from(bytes)
  const i = ds.elements.x00200052.dataOffset + ds.string('x00200052').length - 1
  mismatch[i] = bytes[i] === 49 ? 50 : 49
  await load(mismatch)
  assert.match(await txt('#seg-io [role=alert]'), /参考系/)
  assert.equal(await txt('#count'), '739')
  assert.equal(await txt('#region-mean'), '1400')
  assert(await save.isEnabled())
}
