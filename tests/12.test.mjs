import test from 'node:test'
import assert from 'node:assert/strict'
import { nodes, transfer, defaultTF } from '../src/transfer.ts'
test('传递函数的节点顺序和目标透明区', () => {
  for (const t of [-800, 260, 980, 1800]) {
    const cfg = { ...defaultTF, threshold: t }
    const pts = nodes(cfg)
    assert(pts.every(([x, y], i) => y >= 0 && y <= 1 && (!i || x > pts[i - 1][0])))
    const mapped = transfer(cfg)
    assert.equal(mapped.scalarOpacity.split(' ').length, 11)
    assert.equal(mapped.colorTransfer.split(' ').length, 25)
  }
  assert.deepEqual(nodes({ ...defaultTF, threshold: 980 })[1], [980, 0])
})

test('更换颜色只影响色表，调节透明度只影响标量曲线', () => {
  const warm = transfer(defaultTF)
  const ice = transfer({ ...defaultTF, palette: '冰蓝' })
  assert.notEqual(warm.colorTransfer, ice.colorTransfer)
  assert.equal(warm.scalarOpacity, ice.scalarOpacity)
  const faint = transfer({ ...defaultTF, opacity: [0.1, 0.2, 0.3] })
  assert.equal(faint.colorTransfer, warm.colorTransfer)
  assert.notEqual(faint.scalarOpacity, warm.scalarOpacity)
})
