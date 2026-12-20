import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultThreshold, grow, sectionAxis, seedIssue } from '../src/grow.ts'

test('分割的失败反馈包含实际读数和阈值，等于下限可运行', () => {
  assert.match(seedIssue(-1000, defaultThreshold), /-1000.*低于阈值 1200/)
  assert.match(seedIssue(58, 900), /58.*900/)
  assert.equal(seedIssue(1200, defaultThreshold), '')
  assert.equal(seedIssue(-700, -900), '')
  for (const bad of [undefined, NaN, Infinity]) assert.match(seedIssue(bad, 1), /范围外/)
})
test('本地 CT 的负阈值仍遵守连通性和区域上限', () => {
  const at = ([i]) => [-800, -810, -950, -800][i]
  assert.deepEqual(grow([0, 0, 0], [4, 1, 1], at, -810), [
    [0, 0, 0],
    [1, 0, 0],
  ])
  assert.equal(grow([0, 0, 0], [100, 100, 2], () => -800, -810).length, 20000)
  assert.throws(() => grow([0, 0, 0], [100, 100, 3], () => -800, -810), /20,000/)
})

test('截面计数按体数据方向确定固定轴，斜切时隐藏格数', () => {
  const views = [
    [0, 0, -1],
    [0, -1, 0],
    [1, 0, 0],
  ]
  const axial = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const coronal = [1, 0, 0, 0, 0, 1, 0, -1, 0]
  assert.deepEqual(
    views.map((n) => sectionAxis(n, axial)),
    [2, 1, 0],
  )
  assert.deepEqual(
    views.map((n) => sectionAxis(n, coronal)),
    [1, 2, 0],
  )
  const s = Math.SQRT1_2
  const oblique = new Float32Array([1, 0, 0, 0, s, s, 0, -s, s])
  assert.deepEqual(
    views.map((n) => sectionAxis(n, oblique)),
    [undefined, undefined, 0],
  )
  assert.equal(sectionAxis([0, s, -s], oblique), 2)
  assert.equal(sectionAxis([0, -s, s], oblique), 2)
  assert.equal(sectionAxis([0, -s, s], axial), undefined)
})
