import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog } from '../src/catalog.ts'
import { makeSeries, makeSlice } from '../src/phantom.ts'
test('150 份输入按 UID 分为 144、4、1，缺层与单帧保留二维能力', async () => {
  const files = [
    ...makeSeries(),
    ...[0, 1, 2, 4].map((k) => makeSlice(k, 1)),
    makeSlice(92, 2),
    new File(['abc'], 'bad'),
  ]
  const { groups, failed } = await catalog(files.reverse())
  assert.equal(failed, 1)
  assert.deepEqual(
    groups.map((s) => s.rows.length),
    [144, 4, 1],
  )
  assert(groups[0].step)
  assert.match(groups[1].reason, /不规则/)
  assert.match(groups[2].reason, /单帧/)
  const repeated = await catalog([makeSlice(0), makeSlice(0)])
  assert.equal(repeated.duplicate, 1)
  await assert.rejects(catalog([new File([], 'bad')]))
})

test('超出 512 份的导入请求在读取首份文件前被拒绝', async () => {
  let reads = 0
  const file = makeSlice(0)
  const read = file.arrayBuffer.bind(file)
  file.arrayBuffer = () => {
    reads++
    return read()
  }
  await assert.rejects(catalog(Array(513).fill(file)), /512/)
  assert.equal(reads, 0)
})
