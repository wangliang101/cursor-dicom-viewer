import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { cornerstoneCompat } from '../scripts/cornerstone-compat.mjs'

const entry = import.meta.resolve('@cornerstonejs/tools')
const installed = JSON.parse(readFileSync(new URL('../../package.json', entry), 'utf8'))
const { transform } = cornerstoneCompat(installed.version)
test('旋转增量保留精度，双击等待只跨同一视口的点击', () => {
  for (const [path, search, replaced] of [
    ['tools/CrosshairsTool.js', 'Math.round(angle * 100)', false],
    ['eventListeners/mouse/mouseDownListener.js', 'state.element !== evt.currentTarget', true],
  ]) {
    const file = fileURLToPath(new URL(path, entry))
    const source = readFileSync(file, 'utf8')
    const { code } = transform(source, file)
    assert.equal(code.includes(search), replaced)
    assert.equal(transform(source, file.replaceAll('/', '\\') + '?v=5').code, code)
    assert.equal(transform(source, '/app/' + path), undefined)
    assert.throws(() => transform(source + source, file), /复核/)
    assert.throws(() => transform('', file), /复核/)
  }
  assert.throws(() => cornerstoneCompat('6.0.0'), /复核/)
})
