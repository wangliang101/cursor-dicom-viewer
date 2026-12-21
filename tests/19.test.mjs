import test from 'node:test'
import assert from 'node:assert/strict'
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
