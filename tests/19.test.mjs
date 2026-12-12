import test from 'node:test'
import assert from 'node:assert/strict'
import parser from 'dicom-parser'
import { makeSlice } from '../src/phantom.ts'
import { header } from '../src/geometry.ts'
import { Latest } from '../src/latest.ts'
for (const late of ['resolve', 'reject']) {
  test('迟到的 A 不得覆盖 B 的结果或错误 · ' + late, async () => {
    const tasks = new Latest(),
      seen = []
    const slow = Promise.withResolvers()
    let first
    const commit = (x) => seen.push(x)
    const a = tasks.run(
      (signal) => {
        first = signal
        return slow.promise
      },
      commit,
      commit,
    )
    await tasks.run(async () => 'B', commit, commit)
    assert(first.aborted)
    slow[late]('A')
    await a
    assert.deepEqual(seen, ['B'])
  })
}
test('关闭时先取消，再等待在途工作结束', async () => {
  const tasks = new Latest(),
    seen = []
  const a = tasks.run(
    async () => 55,
    (n) => seen.push(n),
    (e) => seen.push(e),
  )
  tasks.cancel()
  await a
  assert.deepEqual(seen, [])
})

test('预检拒绝长度字段和文件尾同时被截短的未压缩 CT', async () => {
  const bytes = new Uint8Array(await makeSlice(0).arrayBuffer())
  const pixel = parser.parseDicom(bytes, { untilTag: 'x7fe00010' }).elements.x7fe00010
  const short = bytes.slice(0, pixel.dataOffset + 2)
  await assert.rejects(header(new File([short], 'truncated.dcm')), /像素数据不完整/)
  new DataView(short.buffer).setUint32(pixel.dataOffset - 4, 2, true)
  await assert.rejects(header(new File([short], 'short.dcm')), /像素长度与矩阵不符/)
})
