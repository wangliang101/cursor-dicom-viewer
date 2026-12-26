import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { niftiExample, sampleNifti } from '../src/niftiSample.ts'
import { readNifti, niftiHeader } from '../src/nifti.ts'
import { grow, cubicMillimeters } from '../src/grow.ts'
import { transfer, defaultTF } from '../src/transfer.ts'

const raw = niftiExample()
const asFile = (bytes) => new File([bytes], 'example.nii')
const packed = (bytes) => new File([gzipSync(bytes)], 'example.nii.gz')
function edit(change) {
  const bytes = raw.slice(0, 352)
  change(new DataView(bytes.buffer))
  return new DataView(bytes.buffer)
}
test('非对称体模的 RAS → LPS、逆序层、标量与标记球体积', async () => {
  const { blob, name } = await sampleNifti()
  const file = new File([blob], name)
  const { header: h, pixels, min, max } = await readNifti(file)
  assert.equal(h.form, 'sform')
  assert.equal(h.reverse, true)
  assert.deepEqual(h.origin, [-48, -40, 48])
  assert.deepEqual(
    h.iop.map((x) => x || 0),
    [1, 0, 0, 0, 1, 0],
  )
  assert.deepEqual(h.spacing, [1, 1, 2])
  assert.deepEqual([min, max], [-80, 1400.5])
  // 物理点 → 显示 IJK → 原始字节顺序，三个标记分布在不同象限及层面。
  const read = ([i, j, k]) => pixels[((48 - k) * 80 + j) * 96 + i]
  const at = (x, y, z) => read([x + 48, y + 40, z / 2 + 24])
  assert.equal(at(0, 0, 0), 1400.5)
  assert.equal(at(17, -9, 8), 970)
  assert.equal(at(-21, 11, -8), 640)
  const points = grow([48, 40, 24], [96, 80, 49], read, min + 0.8 * (max - min))
  assert.equal(points.length, 455)
  assert.equal(cubicMillimeters(points.length, h.spacing), 910)
  const { scalarOpacity } = transfer(defaultTF, { width: max - min, center: (max + min) / 2 })
  const stops = scalarOpacity.split(' ').map(Number)
  assert.equal(stops[1], min)
  assert.equal(stops.at(-2), max)
})

test('仅有 qform 时考虑旋转、qfac 与单位，sform 优先且不重复乘 pixdim', () => {
  const h = niftiHeader(
    edit((v) => {
      v.setInt16(252, 1, true)
      v.setInt16(254, 0, true)
      v.setFloat32(264, Math.SQRT1_2, true)
      v.setFloat32(268, 13000, true)
      v.setFloat32(272, -21000, true)
      v.setFloat32(276, 7000, true)
      v.setFloat32(80, 500, true)
      v.setFloat32(84, 750, true)
      v.setFloat32(88, 2000, true)
      v.setUint8(123, 3 | 8)
    }),
  )
  assert.equal(h.form, 'qform')
  assert.equal(h.reverse, true)
  assert.deepEqual(h.origin, [-13, 21, 7])
  const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-6)
  assert(near(h.iop, [0, -1, 0, 1, 0, 0]))
  assert(near(h.spacing, [0.5, 0.75, 2]))
  assert(near(h.dk, [0, 0, -2]))
  const s = niftiHeader(
    edit((v) => {
      v.setInt16(252, 1, true)
      v.setFloat32(80, 3, true)
      v.setFloat32(320, 2, true)
    }),
  )
  assert.equal(s.form, 'sform')
  assert.deepEqual(s.spacing, [1, 1, 2])
  assert.equal(s.reverse, false)
})

function tiny(type, bits, set, value, little, slope = -2, bias = 3) {
  const bytes = new Uint8Array(368 + 12 * (bits / 8))
  const v = new DataView(bytes.buffer)
  v.setInt32(0, 348, little)
  v.setInt16(40, 3, little)
  v.setInt16(42, 2, little)
  v.setInt16(44, 2, little)
  v.setInt16(46, 3, little)
  v.setInt16(70, type, little)
  v.setInt16(72, bits, little)
  for (const p of [80, 84, 88]) v.setFloat32(p, 0.001, little)
  v.setFloat32(108, 368, little)
  v.setFloat32(112, slope, little)
  v.setFloat32(116, bias, little)
  v.setUint8(123, 1)
  v.setInt16(252, 1, little)
  v.setUint32(344, 0x6e2b3100)
  v[set](368, value, little)
  return bytes
}

test('不同端序、负斜率、缩放禁用、米制单位和非默认偏移', async () => {
  for (const [type, bits, set, x] of [
    [2, 8, 'setUint8', 202],
    [256, 8, 'setInt8', -77],
    [4, 16, 'setInt16', -21000],
    [512, 16, 'setUint16', 48000],
    [16, 32, 'setFloat32', -12.125],
  ]) {
    for (const little of [false, true]) {
      const { pixels, header: h } = await readNifti(asFile(tiny(type, bits, set, x, little)))
      assert.equal(pixels[0], -2 * x + 3)
      assert.equal(pixels[1], 3)
      assert.equal(h.little, little)
      assert.equal(h.reverse, false)
      assert(Math.abs(h.spacing[0] - 1) < 1e-6)
    }
  }
  for (const [slope, bias] of [
    [0, 1024],
    [NaN, NaN],
  ]) {
    const { pixels } = await readNifti(asFile(tiny(4, 16, 'setInt16', -1, true, slope, bias)))
    assert.equal(pixels[0], -1)
  }
})

test('拒绝含糊几何、剪切、伪四维、超大和不匹配的头信息', () => {
  for (const [fn, offset, x, reason] of [
    ['setInt16', 40, 4, /三维/],
    ['setInt16', 48, 2, /三维/],
    ['setUint32', 344, 0, /单文件/],
    ['setInt16', 254, 0, /左右/],
    ['setUint8', 123, 8, /空间单位/],
    ['setFloat32', 284, 0.1, /剪切/],
    ['setFloat32', 280, 0, /间距/],
    ['setFloat32', 292, NaN, /原点/],
    ['setFloat32', 108, 351, /偏移/],
    ['setFloat32', 108, 2 ** 25, /偏移/],
    ['setInt16', 46, 513, /体素/],
    ['setInt16', 72, 16, /位深/],
    ['setFloat32', 112, NaN, /缩放/],
  ])
    assert.throws(() => niftiHeader(edit((v) => v[fn](offset, x, true))), reason)
  assert.throws(
    () =>
      niftiHeader(
        edit((v) => {
          v.setInt16(42, 1024, true)
          v.setInt16(44, 1024, true)
        }),
      ),
    /体素/,
  )
  assert.throws(
    () =>
      niftiHeader(
        edit((v) => {
          v.setInt16(252, 1, true)
          v.setInt16(254, 0, true)
          v.setFloat32(264, 2, true)
        }),
      ),
    /四元数/,
  )
})

test('跨块文件头、压缩流尾、超界长度与 Float32 非有限值', async () => {
  const bytes = tiny(16, 32, 'setFloat32', 17.25, true)
  const file = asFile(bytes)
  file.stream = () =>
    new ReadableStream({
      start(c) {
        for (const x of bytes) c.enqueue(Uint8Array.of(x))
        c.close()
      },
    })
  assert.equal((await readNifti(file)).pixels[0], -31.5)
  const damaged = gzipSync(bytes)
  damaged[damaged.length - 8] ^= 1
  await assert.rejects(readNifti(new File([damaged], 'bad.nii.gz')), /gzip/)
  await assert.rejects(readNifti({ size: 160 * 1024 * 1024 + 1 }), /160/)
  await assert.rejects(readNifti(asFile(bytes.slice(0, -1))), /大小/)
  await assert.rejects(readNifti(packed(bytes.slice(0, -1))), /不完整/)
  await assert.rejects(readNifti(packed(Uint8Array.from([...bytes, 0]))), /展开大小/)
  for (const x of [NaN, Infinity, 3e38])
    await assert.rejects(readNifti(packed(tiny(16, 32, 'setFloat32', x, true))), /有限值/)
})
