import { test } from 'node:test'
import assert from 'node:assert/strict'
import { header } from '../src/geometry.ts'
import { makeSlice, DEPTH, dz } from '../src/phantom.ts'
import { petProbe, toIndex } from '../src/petGrid.ts'
import { readPET, teachingPET } from '../src/petImport.ts'
import { petFiles } from './31-pet.mjs'

const ct = { ...(await header(makeSlice(0))), count: DEPTH, step: dz }
const target = [-45, -12, 24]
test('31 两套矩阵按患者空间相交，CT 标记球和合成 PET 峰值重合', () => {
  const pet = teachingPET(ct)
  assert.deepEqual(toIndex(pet, target), [17, 28, 36])
  assert.equal(petProbe(pet, target), 8800)
  assert.equal(pet.peak, Math.max(...pet.values.subarray(36 * 64 * 64, 37 * 64 * 64)))
  assert.equal(pet.unit, 'Bq/mL')
  assert.equal(petProbe(pet, [-96.55, 0, 0]), undefined)
  assert.equal(petProbe(pet, [0, 0, 85.5]), undefined)
  assert.deepEqual(
    toIndex(
      {
        ...pet,
        axes: [
          [0, 1, 0],
          [-1, 0, 0],
          [0, 0, 1],
        ],
      },
      target,
    ),
    [28, -17, 36],
  )
})
test('31 顺序颠倒的静态 PET，列行间距、逐张斜率、三线性插值、边界和符号', async () => {
  const pet = await readPET(ct, petFiles())
  assert.deepEqual(pet.size, [9, 9, 5])
  assert.deepEqual(pet.spacing, [3, 2, 3])
  assert.equal(pet.peak, 5000)
  assert.equal(petProbe(pet, target), 3000)
  assert.equal(petProbe(pet, [-45, -12, 25.5]), 3500)
  assert.equal(petProbe(pet, [-52.5, -17, 25.5]), 875)
  assert.equal(petProbe(pet, [-57, -20, 18]), -4)
  assert.equal(petProbe(pet, [-45, -12, 16.5]), 1000)
  assert.equal(petProbe(pet, [-45, -12, 31.49]), 5000)
  assert.equal(petProbe(pet, [-45, -12, 31.5]), undefined)
  assert.equal(petProbe(pet, [0, 0, 0]), undefined)
  assert.equal(petProbe(pet, [NaN, 1, 2]), undefined)
  const counts = await readPET(
    ct,
    petFiles({ signed: 0, units: 'CNTS', type: 'WHOLE BODY\\IMAGE' }),
  )
  assert.equal(counts.unit, 'counts')
  assert.equal(petProbe(counts, [-57, -20, 18]), 65532)
  assert.equal((await readPET(ct, petFiles({ units: 'GML' }))).unit, 'g/mL')
})
test('31 拒绝错误几何、混入其他检查或序列、未知单位、损坏与超限的 PT 数据', async () => {
  for (const [opts, msg] of [
    [{ frame: '2.25.31' }, /参考坐标系/],
    [{ study: '2.25.31' }, /检查/],
    [{ series: ct.series }, /不同序列/],
    [{ iop: '0\\1\\0\\-1\\0\\0' }, /行列方向/],
    [{ z: 200 }, /共同视野/],
    [{ type: 'DYNAMIC\\IMAGE' }, /动态/],
    [{ units: 'SUV' }, /单位/],
    [{ syntax: '1.2.840.10008.1.2.4.90' }, /未压缩/],
    [{ slope: '-1' }, /斜率/],
    [{ intercept: '42' }, /截距/],
    [{ raw: 0 }, /正值/],
  ])
    await assert.rejects(readPET(ct, petFiles(opts)), msg)
  const valid = petFiles()
  await assert.rejects(readPET(ct, [...valid, valid[0]]), /重复/)
  await assert.rejects(readPET(ct, valid.toSpliced(2, 1)), /不规则/)
  await assert.rejects(readPET(ct, valid.with(2, petFiles({ units: 'CNTS' })[2])), /不一致/)
  await assert.rejects(readPET(ct, valid.with(2, petFiles({ series: '2.25.31' })[2])), /其他检查/)
  await assert.rejects(readPET(ct, valid.with(2, valid[2].slice(0, -2))), /不完整/)
  await assert.rejects(readPET(ct, valid.slice(0, 2)), /512/)
  await assert.rejects(readPET(ct, Array(513).fill(valid[0])), /512/)
})
