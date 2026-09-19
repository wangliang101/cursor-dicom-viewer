export default async function ({ loc, wait, drag, click, assert, shot, loaded }) {
  await wait(() => document.querySelector('#status').innerText.includes('已就绪'))
  const q = '#stack .canvas',
    canvas = '#stack canvas'
  const numbers = async () =>
    Promise.all(['窗宽', '窗位'].map((x) => loc('[aria-label="' + x + '"]').inputValue()))
  for (const steps of [1, 8]) {
    await click('软组织')
    await click('调窗')
    await drag(q, 20, -10, steps)
    assert.deepEqual(await numbers(), ['480', '70'])
  }
  const one = await loaded(canvas)
  await click('平移')
  await drag(q, 35, 40)
  assert.deepEqual(await numbers(), ['480', '70'])
  const two = await loaded(canvas)
  assert(!one.equals(two))
  await click('缩放')
  await drag(q, 0, -40)
  assert(!two.equals(await loaded(canvas)))
  await shot()
  await click('复位')
  assert.deepEqual(await numbers(), ['1800', '-200'])
}
