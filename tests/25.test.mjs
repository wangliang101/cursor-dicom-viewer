import test from 'node:test'
import assert from 'node:assert/strict'
import parser from 'dicom-parser'
import { catalog, firstReadable } from '../src/catalog.ts'
import { droppedFiles } from '../src/drop.ts'
import { makeSlice } from '../src/phantom.ts'

async function annotated(k, scout = false, phase = 1) {
  const bytes = Buffer.from(await makeSlice(k).arrayBuffer())
  const ds = parser.parseDicom(bytes)
  const set = (id, text) => {
    const { dataOffset, length } = ds.elements['x' + id]
    bytes.fill(32, dataOffset, dataOffset + length)
    Buffer.from(text).copy(bytes, dataOffset, 0, length)
  }
  set('0008103e', '合成体模')
  if (scout) set('00080008', 'ORIGINAL\\AX\\LOCALIZER')
  function extra(group, tag, vr, value) {
    const text = Buffer.from(String(value))
    const field = Buffer.alloc(8 + text.length + (text.length % 2), 32)
    field.writeUInt16LE(group, 0)
    field.writeUInt16LE(tag, 2)
    field.write(vr, 4)
    field.writeUInt16LE(field.length - 8, 6)
    text.copy(field, 8)
    return field
  }
  const a = ds.elements.x00080008.dataOffset - 8
  const b = ds.elements.x00280002.dataOffset - 8
  return new File(
    [
      bytes.subarray(0, a),
      extra(8, 5, 'CS', 'ISO_IR 192'),
      bytes.subarray(a, b),
      extra(0x20, 0x100, 'IS', phase),
      bytes.subarray(b),
    ],
    'slice',
  )
}
test('相同序列 UID 下按明确的时相和定位片拆组，中文描述按声明解码', async () => {
  const files = await Promise.all([
    annotated(5, true),
    annotated(3, false, 2),
    annotated(2),
    annotated(0),
    annotated(1),
  ])
  const { groups } = await catalog(files)
  assert.equal(groups.length, 3)
  assert.equal(groups[0].title, '合成体模 · 时相 1')
  assert.equal(groups[0].rows.length, 3)
  assert(Math.abs(groups[0].step - 1.2) < 1e-6)
  assert(groups.some((s) => s.title.includes('定位片') && !s.step))
  assert(groups.some((s) => s.title.includes('时相 2') && !s.step))
})
test('规则序列优先，坏首屏不阻塞下一组，取消后停止尝试', async () => {
  const { groups } = await catalog([
    ...[0, 1, 3, 4].map((k) => makeSlice(k, 1)),
    ...[1, 2, 3].map((k) => makeSlice(k, 2)),
    makeSlice(92, 3),
  ])
  assert.deepEqual(
    groups.map((s) => s.rows.length),
    [3, 4, 1],
  )
  const controller = new AbortController()
  const seen = []
  const r = await firstReadable(groups, controller.signal, async (s) => {
    seen.push(s)
    if (s === groups[0]) throw Error('首屏无法解码')
  })
  assert.deepEqual(seen, groups.slice(0, 2))
  assert.equal(r.skipped, 1)
  assert.equal(r.available[0], groups[1])
  await assert.rejects(
    firstReadable(groups, controller.signal, async () => {
      throw Error('解码失败')
    }),
    /均无法解码/,
  )
  let n = 0
  await assert.rejects(
    firstReadable(groups, controller.signal, async () => {
      n++
      controller.abort()
    }),
    { name: 'AbortError' },
  )
  assert.equal(n, 1)
})
test('拖入目录必须读到空批次，不能在前 100 张处停止', async () => {
  const children = Array.from({ length: 107 }, (_, i) => new File([], String(i)))
  const batches = [children.slice(0, 100), children.slice(100), []]
  const dir = {
    name: 'CT',
    isDirectory: true,
    createReader: () => ({ readEntries: (ok) => ok(batches.shift()) }),
  }
  const collect = droppedFiles({ items: [{ kind: 'file', webkitGetAsEntry: () => dir }] })
  const files = await collect(new AbortController().signal)
  assert.equal(files.length, 107)
  assert.equal(files[106].name, '106')
  assert.equal(batches.length, 0)
})

test('重标定斜率和截距比较十进制数值，保留真正的数值差异', async () => {
  const buf = Buffer.from(await makeSlice(1).arrayBuffer())
  const ds = parser.parseDicom(buf)
  const slope = ds.elements.x00281053.dataOffset
  buf.write('0.', ds.elements.x00281052.dataOffset)
  const check = async (text) => {
    buf.write(text, slope)
    return (await catalog([makeSlice(0), new File([buf], 'second'), makeSlice(2)])).groups[0]
  }
  assert.ok((await check('01')).step)
  assert.match((await check('02')).reason, /像素编码/)
})
