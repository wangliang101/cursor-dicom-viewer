import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSlice } from '../src/phantom.ts'
import { header } from '../src/geometry.ts'

test('压测序列保持相同的物理视野，并使用另一组序列与帧 UID', async () => {
  const a = await header(makeSlice(92)),
    b = await header(makeSlice(92, 512, true))
  assert.deepEqual([b.rows, b.cols], [512, 512])
  assert.equal(a.rows * a.spacing[0], b.rows * b.spacing[0])
  assert.equal(a.cols * a.spacing[1], b.cols * b.spacing[1])
  assert.deepEqual(a.ipp, b.ipp)
  assert.notEqual(a.series, b.series)
  assert.notEqual(a.sop, b.sop)
})
