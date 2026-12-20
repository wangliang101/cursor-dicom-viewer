import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeSlice } from '../../src/phantom.ts'

export default async function ({ page, loc, wait, txt, click, loaded, shot, assert }) {
  const ready = (title) =>
    wait(
      (name) =>
        document.querySelector('.case[aria-pressed=true] b')?.textContent === name &&
        document.querySelector('#status')?.textContent === '已就绪',
      title,
    )
  await ready('胸部体模')
  const pick = async (button, files) => {
    const pending = page.waitForEvent('filechooser')
    await click(button)
    const chooser = await pending
    await chooser.setFiles(files)
  }
  await click('打开')
  await loc('dialog[open]').waitFor()
  await page.keyboard.press('1')
  assert.equal(await loc('#primary').getAttribute('data-layout'), 'MPR + VR')
  await shot()
  const downloading = page.waitForEvent('download')
  await click('下载合成 CT 示例 · 144 张 ZIP')
  const download = await downloading
  assert.equal(download.suggestedFilename(), 'dicom-studio-144.zip')
  const buffer = await readFile(await download.path())
  assert.equal(buffer.readUInt32LE(0), 0x04034b50)
  await pick('选择文件或 ZIP', [
    { name: 'bundle', mimeType: 'application/octet-stream', buffer },
    {
      name: 'duplicate',
      mimeType: 'application/dicom',
      buffer: Buffer.from(await makeSlice(14).arrayBuffer()),
    },
    { name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('read me') },
  ])
  await ready('Synthetic thorax phantom')
  assert.match(await txt('#notice'), /144 张 · 1 组.*1 份失败.*1 份重复/)
  await loaded('#stack canvas')
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  await loaded('#vr canvas')
  assert.equal(await txt('#dims'), '192 × 192 × 144')
  await loc('input[type=file]').setInputFiles({
    name: 'broken.zip',
    mimeType: 'application/zip',
    buffer: buffer.subarray(0, 48),
  })
  await loc('[role=alert]').waitFor()
  assert.match(await txt('[role=alert]'), /ZIP/)
  assert.equal(await txt('#dims'), '192 × 192 × 144')
  await loaded('#vr canvas')
  const dir = await mkdtemp(join(tmpdir(), 'studio-25-'))
  try {
    const sub = join(dir, 'nested')
    await mkdir(sub)
    const put = async (folder, name, k, id) =>
      writeFile(join(folder, name), new Uint8Array(await makeSlice(k, id).arrayBuffer()))
    await Promise.all([
      put(dir, 'first', 85, 55),
      put(sub, 'third', 87, 55),
      put(sub, 'second', 86, 55),
      put(dir, 'other', 0, 56),
      writeFile(join(sub, 'DICOMDIR'), 'index'),
    ])
    await click('打开')
    await pick('选择文件夹', dir)
    await ready('Phantom 55')
    assert.match(await txt('#notice'), /^已导入 4 张 · 2 组$/)
    await loc('.case').nth(1).click()
    await ready('Phantom 56')
    assert.equal(
      await page.getByRole('button', { name: 'MPR', exact: true }).getAttribute('aria-disabled'),
      'true',
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  // 拖放事件只在同步阶段提供 DataTransfer，不依赖文件后缀。
  const data = await page.evaluateHandle(
    (raw) => {
      const data = new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(raw), (c) => c.charCodeAt(0))], 'no-extension'))
      return data
    },
    Buffer.from(await makeSlice(92, 57).arrayBuffer()).toString('base64'),
  )
  await loc('#primary').dispatchEvent('dragenter', { dataTransfer: data })
  await loc('.drop-screen').waitFor()
  await loc('#primary').dispatchEvent('drop', { dataTransfer: data })
  await ready('Phantom 57')
  await loc('.drop-screen').waitFor({ state: 'hidden' })
  await loaded('#stack canvas')
  await data.dispose()
  // 阻塞一次文件读取，让用户在目录检查中途取消。随后到达的结果不得替换已显示的组。
  await page.evaluate(() => {
    const original = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'cancel.dcm') {
        const gate = Promise.withResolvers()
        window.finishFile = gate.resolve
        await gate.promise
        File.prototype.arrayBuffer = original
        delete window.finishFile
      }
      return original.call(this)
    }
  })
  await loc('input[type=file]').setInputFiles({
    name: 'cancel.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.from(await makeSlice(92, 58).arrayBuffer()),
  })
  await wait(() => !!window.finishFile)
  await click('取消导入')
  await page.evaluate(() => window.finishFile())
  await wait(() => !window.finishFile)
  await ready('Phantom 57')
  assert.equal(await loc('[role=alert]').count(), 0)
  console.log('ZIP 往返、坏包保留 VR、目录、无后缀拖放与多序列切换通过')
}
