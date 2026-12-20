import test from 'node:test'
import assert from 'node:assert/strict'
import parser from 'dicom-parser'
import { describe, regionCSV } from '../src/statistics.ts'
import { makeSlice } from '../src/phantom.ts'
import { header } from '../src/geometry.ts'

test('总体标准差、末栏包含最大值、恒定区域只用一栏', () => {
  const r = describe([2, 4, 4, 4, 5, 5, 7, 9])
  assert.equal(r.mean, 5)
  assert.equal(r.deviation, 2)
  assert.equal(r.bins.at(-1), 1)
  assert.equal(
    r.bins.reduce((a, b) => a + b, 0),
    8,
  )
  const ball = describe(Array(739).fill(1400))
  assert.deepEqual(ball.bins, [739])
  assert.equal(ball.deviation, 0)
  const text = regionCSV(ball, 739 * 1.200000043, true)
  assert.match(text, /739,886.8,HU,1400,1400,1400,0\r?\n/)
  assert.match(text, /1400,1400,true,739/)
})
test('保留模态值的小数与负号，拒绝非有限值', () => {
  const r = describe([-1.25, 0.25])
  assert.equal(r.mean, -0.5)
  assert.equal(r.deviation, 0.75)
  assert.match(regionCSV(r, 1.5, false), /modality,-1.25,0.25,-0.5,0.75/)
  for (const a of [[], [NaN], [Infinity, 1]]) assert.throws(() => describe(a))
})
test('最高位必须与有效位数匹配，且像素符号字段必须明确', async () => {
  const buf = Buffer.from(await makeSlice(92).arrayBuffer())
  const tags = parser.parseDicom(buf).elements
  const patch = (tag, n) => buf.writeUInt16LE(n, tags['x0028010' + tag].dataOffset)
  const read = () => header(new File([buf], 'slice'))
  patch(1, 12)
  await assert.rejects(read(), /最高位/)
  patch(2, 11)
  await read()
  patch(3, 2)
  await assert.rejects(read(), /像素符号/)
})
