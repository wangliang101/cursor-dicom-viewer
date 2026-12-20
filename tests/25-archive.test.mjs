import test from 'node:test'
import assert from 'node:assert/strict'
import { BlobReader, BlobWriter, ZipWriter } from '@zip.js/zip.js/lib/zip-core-custom.js'
import { expandFiles, makeSampleZip } from '../src/archive.ts'
import { makeSlice } from '../src/phantom.ts'
import { catalog } from '../src/catalog.ts'

async function archive(items) {
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false })
  for (const [name, contents, options] of items)
    await writer.add(name, contents && new BlobReader(contents), options)
  return new File([await writer.close()], 'study.zip')
}

test('导出合成 CT 压缩包，去掉 ZIP 后缀后仍能逐字节读回', async () => {
  const slices = [4, 2, 3].map((i) => makeSlice(i))
  const blob = await makeSampleZip(slices)
  assert.equal(blob.type, 'application/zip')
  const files = await expandFiles([new File([blob], 'study')])
  assert.equal(files.length, slices.length)
  for (const [i, file] of files.entries()) {
    assert.deepEqual(await file.bytes(), await slices[i].bytes())
    assert.equal(file.name, 'slice-00' + (i + 1) + '.dcm')
  }
  const { groups } = await catalog(files)
  assert.equal(groups.length, 1)
  assert.ok(Math.abs(groups[0].step - 1.2) < 1e-6)
})

test('混合导入 ZIP 和散片，保留无扩展名切片，跳过系统文件与 DICOMDIR，按 SOP 去重', async () => {
  const extra = new Blob(['metadata'])
  const zip = await archive([
    ['CT/', undefined, { directory: true }],
    ['CT/001', makeSlice(1), { level: 0 }],
    ['CT/scan/000', makeSlice(0)],
    ['__MACOSX/scan', extra],
    ['CT/.DS_Store', extra],
    ['CT/DICOMDIR', extra],
    ['Thumbs.db', extra],
  ])
  const files = await expandFiles([makeSlice(2), zip, makeSlice(0), new File([], 'dicomdir')])
  assert.equal(files.length, 4)
  assert.deepEqual(
    files.slice(1, 3).map((f) => f.name),
    ['001', '000'],
  )
  const { groups, failed, duplicate } = await catalog(files)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].rows.length, 3)
  assert.ok(groups[0].step)
  assert.equal(failed, 0)
  assert.equal(duplicate, 1)
})

test('加密、空包及无后缀的嵌套 ZIP 不能进入像素解码流程', async () => {
  const empty = await archive([])
  await assert.rejects(expandFiles([empty]), /未找到影像文件/)
  const nested = await archive([['CT/001', empty]])
  await assert.rejects(expandFiles([nested]), /嵌套 ZIP/)
  const encrypted = await archive([['slice.dcm', makeSlice(7), { password: 'test-only' }]])
  await assert.rejects(expandFiles([encrypted]), /加密 ZIP/)
})

test('损坏的 ZIP、校验失败或解码长度不符均拒绝整批，错误不回显路径', async () => {
  const broken = new File(['corrupt'], 'case.zip')
  await assert.rejects(expandFiles([broken]), /ZIP 损坏/)
  const zip = await archive([['private/001', new Blob(['sample-payload']), { level: 0 }]])
  const bytes = Buffer.from(await zip.arrayBuffer())
  const index = bytes.indexOf('sample-payload')
  assert.ok(index > 0)
  bytes[index] ^= 1
  await assert.rejects(expandFiles([makeSlice(2), new File([bytes], 'case.zip')]), (err) => {
    assert.match(err.message, /ZIP 损坏/)
    assert.doesNotMatch(err.message, /private|case\.zip/)
    return true
  })
  const wrong = Buffer.from(await (await makeSampleZip([makeSlice(0)])).arrayBuffer())
  const central = wrong.lastIndexOf(Buffer.from([0x50, 0x4b, 1, 2]))
  assert.ok(central > 0)
  wrong.writeUInt32LE(1, central + 24)
  await assert.rejects(expandFiles([new File([wrong], 'short.zip')]), /ZIP 损坏/)
  wrong.writeUInt32LE(16 * 1024 * 1024 + 1, central + 24)
  await assert.rejects(expandFiles([new File([wrong], 'large.zip')]), /16 MiB/)
})

test('先检查输入上限，再检查 ZIP 和散片展开后的总数及总字节', async () => {
  await assert.rejects(expandFiles(Array(513).fill(new File([], 'x'))), /512/)
  const size = 256 * 1024 * 1024
  await assert.rejects(expandFiles([{ size: size + 1 }]), /256 MiB/)
  const file = new File([], 'x')
  const zip = await archive([
    ['a', file],
    ['b', file],
  ])
  await assert.rejects(expandFiles([zip, ...Array(511).fill(file)]), /512/)
  const compressed = await archive([['ct', new Blob([new Uint8Array(65536)])]])
  assert.ok(compressed.size < 65536)
  // 不分配 256 MiB，普通文件在本步骤只读取魔数，大文件由 catalog 单独报告。
  Object.defineProperty(file, 'size', { value: size - compressed.size })
  await assert.rejects(expandFiles([file, compressed]), /256 MiB/)
})

test('取消解包后停止进度反馈，不返回部分结果', async () => {
  const zip = await archive([
    ['a', makeSlice(1)],
    ['b', makeSlice(2)],
  ])
  const cancel = new AbortController()
  const messages = []
  await assert.rejects(
    expandFiles([zip], cancel.signal, (message) => {
      messages.push(message)
      cancel.abort()
    }),
    { name: 'AbortError' },
  )
  assert.equal(messages.length, 1)
  await assert.rejects(expandFiles([zip], cancel.signal), { name: 'AbortError' })
})
