import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
export default async function ({ page, loc, wait, txt, click, loaded, shot, assert }) {
  const ready = (title) =>
    wait(
      (name) =>
        document.querySelector('.case[aria-pressed=true] b')?.textContent === name &&
        document.querySelector('#status')?.textContent === '已就绪',
      title,
    )
  await ready('胸部体模')
  await click('打开')
  const downloading = page.waitForEvent('download')
  await click('下载 NIfTI 示例 · .nii.gz')
  const download = await downloading
  const name = download.suggestedFilename()
  assert.equal(name, 'studio-asymmetric.nii.gz')
  const buffer = await readFile(await download.path())
  const picker = page.waitForEvent('filechooser')
  await click('选择文件或 ZIP')
  await (await picker).setFiles({ name, mimeType: 'application/gzip', buffer })
  await ready('NIfTI · 3D 标量')
  await loaded('#stack canvas')
  assert.match(await txt('#position'), /25 \/ 49.*原始 k 24/)
  assert.match(await txt('#nifti-info'), /sform.*RAS → LPS/)
  assert.equal(await loc('[aria-label="窗宽"]').inputValue(), '1480.5')
  assert.equal(await loc('[aria-label="窗位"]').inputValue(), '660.25')
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  for (const id of ['axial', 'sagittal', 'coronal', 'vr']) await loaded('#' + id + ' canvas')
  await shot()
  assert.equal(await txt('#dims'), '96 × 80 × 49')
  assert.equal(await txt('#world'), '0 · 0 · 0')
  assert.equal(await txt('#ijk'), '48 · 40 · 24')
  assert.equal(await txt('#voxel'), '1400.5')
  assert.equal(await page.getByText('骨窗').count(), 0)
  await click('分割')
  await wait(() => document.querySelector('#count')?.textContent === '455')
  assert.equal(await txt('#region-mean'), '1400.5')
  assert.doesNotMatch(await txt('#analysis h2'), /HU/)
  await loc('input[aria-label="本地影像"]').setInputFiles({
    name: 'broken.nii.gz',
    mimeType: 'application/gzip',
    buffer: buffer.subarray(0, 45),
  })
  await loc('[role=alert]').waitFor()
  assert.match(await txt('[role=alert]'), /NIfTI/)
  assert.equal(await txt('#voxel'), '1400.5')
  // 暂缓一次解码请求，验证取消确实终止 Worker，同时保留已打开的体和选区。
  await page.evaluate(() => {
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message?.name !== 'delayed.nii.gz') return post.call(this, message, ...rest)
      Worker.prototype.postMessage = post
      const stop = this.terminate.bind(this)
      this.terminate = () => {
        document.body.dataset.worker = 'stopped'
        stop()
      }
      document.body.dataset.worker = 'started'
    }
  })
  await loc('input[aria-label="本地影像"]').setInputFiles({
    name: 'delayed.nii.gz',
    mimeType: 'application/gzip',
    buffer,
  })
  await wait(() => document.body.dataset.worker === 'started')
  await click('取消导入')
  await wait(() => document.body.dataset.worker === 'stopped')
  assert.equal(await txt('#count'), '455')
  await click('按物理位置')
  await ready('胸部体模')
  await loaded('#stack canvas')
  // 改为等价 qform，强度约在 [0, 0.72]，确保小数范围仍能调窗和体绘制。
  const raw = gunzipSync(buffer)
  raw.writeInt16LE(1, 252)
  raw.writeInt16LE(0, 254)
  raw.writeFloatLE(1, 264)
  raw.writeFloatLE(48, 268)
  raw.writeFloatLE(40, 272)
  raw.writeFloatLE(48, 276)
  raw.writeFloatLE(1 / 1024, 112)
  raw.writeFloatLE(0, 116)
  const data = await page.evaluateHandle((raw) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))], 'test.NII'))
    return data
  }, raw.toString('base64'))
  await loc('#primary').dispatchEvent('drop', { dataTransfer: data })
  await ready('NIfTI · 3D 标量')
  await data.dispose()
  await loaded('#stack canvas')
  assert.match(await txt('#nifti-info'), /qform/)
  assert.equal(Number(await loc('[aria-label="窗宽"]').inputValue()), 740.25 / 1024)
  await loc('[aria-label="切片"]').focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await wait(() => document.querySelector('#position')?.textContent.includes('原始 k 20'))
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  assert.equal(await txt('#world'), '0 · 0 · 8')
  assert.equal(await txt('#ijk'), '48 · 40 · 28')
  assert.equal(
    Number(await txt('#voxel')),
    raw.readFloatLE(352 + 4 * ((20 * 80 + 40) * 96 + 48)) / 1024,
  )
  await loaded('#axial canvas')
  await loaded('#vr canvas')
}
