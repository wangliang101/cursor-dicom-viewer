import parser from 'dicom-parser'
import { makeSlice, SIZE } from '../../src/phantom.ts'
import { readFile } from 'node:fs/promises'

export default async function ({ page, wait, loc, click, txt, shot, assert }) {
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  await click('定位标记球')
  await wait(() => document.querySelector('#ijk')?.textContent === '51 · 84 · 92')
  // 统计入口在成功提示内，仅显示三秒。先监听，再发起真实的分割操作。
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const button = document.querySelector('#tool-notice .view-analysis')
      if (!button) return
      observer.disconnect()
      function activate() {
        if (!button.isConnected) return
        const box = button.getBoundingClientRect()
        const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        if (
          button.textContent.trim() === '统计与导出' &&
          !button.disabled &&
          box.width &&
          box.height &&
          getComputedStyle(button).visibility === 'visible' &&
          button.contains(center)
        )
          button.click()
        else requestAnimationFrame(activate)
      }
      activate()
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await click('分割')
  // 校验焦点与导出结果。
  await wait(() => document.activeElement?.textContent === '统计 CSV')
  await wait(() => document.querySelector('#region-mean')?.textContent === '1400')
  assert.equal(await txt('#region-sd'), '0')
  assert.equal(await loc('.distribution i').count(), 1)
  assert.match(await txt('#analysis h2'), /HU/)
  const download = async (name, filename) => {
    const promise = page.waitForEvent('download')
    await click(name)
    const transfer = await promise
    assert.equal(transfer.suggestedFilename(), filename)
    return readFile(await transfer.path())
  }
  const csv = await download('统计 CSV', 'region-stats.csv')
  assert.equal(csv.toString().split('\r\n')[1], '739,886.8,HU,1400,1400,1400,0')
  const bytes = await download('导出 STL', 'region-lps-mm.stl')
  const triangles = bytes.readUInt32LE(80)
  assert.equal(triangles, 1180)
  assert.equal(bytes.length, 84 + 50 * triangles)
  let volume = 0
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map((n) => -n)
  for (let t = 0; t < triangles; t++) {
    const vertex = (j) =>
      [0, 1, 2].map((i) => {
        const n = bytes.readFloatLE(84 + 50 * t + 12 * (1 + j) + 4 * i)
        lo[i] = Math.min(lo[i], n)
        hi[i] = Math.max(hi[i], n)
        return n
      })
    const [a, b, c] = [0, 1, 2].map(vertex)
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
  }
  assert(Math.abs(volume - 886.8) < 0.001)
  assert.deepEqual(
    [...lo, ...hi].map((n) => Number(n.toFixed(2))),
    [-51.5, -18.5, 17.4, -38.5, -5.5, 30.6],
  )
  await loc('#tool-notice').waitFor({ state: 'hidden' })
  await shot()
  await click('软组织')
  assert.equal(await txt('#region-mean'), '1400')
  await click('分割')
  await loc('#analysis').waitFor({ state: 'detached' })
  assert.equal(await page.getByRole('button', { name: '导出 STL' }).count(), 0)
  // 七张无后缀切片，每张中心 7×7，存储值按层递增，斜率为 2。
  // 真实的多分组直方图应把端点分开显示，单色标记球无法暴露刻度重叠。
  const files = []
  for (let k = 0; k < 7; k++) {
    const buffer = Buffer.from(await makeSlice(69 + k, 26).arrayBuffer())
    const tags = parser.parseDicom(buffer).elements
    buffer.write('2', tags.x00281053.dataOffset)
    const offset = tags.x7fe00010.dataOffset
    buffer.fill(0, offset)
    for (let j = 93; j <= 99; j++)
      for (let i = 93; i <= 99; i++) buffer.writeInt16LE(700 + 20 * k, offset + 2 * (SIZE * j + i))
    files.push({ name: 'slice' + k, mimeType: 'application/dicom', buffer })
  }
  await loc('input[type=file]').setInputFiles(files)
  await wait(
    () =>
      document.querySelector('.case[aria-pressed=true] b')?.textContent === 'Phantom 26' &&
      document.querySelector('#status')?.textContent === '已就绪',
  )
  await click('MPR')
  await wait(() => document.querySelector('#ijk')?.textContent.startsWith('96 · 96 · '))
  await click('分割')
  await wait(() => document.querySelector('#region-mean')?.textContent === '1520')
  assert.equal(await txt('#region-sd'), '80')
  assert.equal(await txt('#count'), '343')
  const marks = loc('.region-scale span')
  assert.deepEqual(await marks.allTextContents(), ['1400', '1640'])
  const [low, high] = await marks.evaluateAll((nodes) =>
    nodes.map((el) => el.getBoundingClientRect().toJSON()),
  )
  assert(high.left - low.right >= 6 && Math.abs(low.top - high.top) < 1, '两端刻度须同排且分开')
  assert.equal(await loc('.distribution i').count(), 16)
  await loc('#analysis').scrollIntoViewIfNeeded()
  await loc('#tool-notice').waitFor({ state: 'hidden' })
  await page.screenshot({ path: 'artifacts/26-range.png' })
  console.log('统计 CSV、STL 坐标和体积通过', triangles, volume.toFixed(1))
}
