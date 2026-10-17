export default async function ({ page, click, loc, wait, assert, drag, loaded, shot, txt }) {
  await wait(() => document.querySelector('#status')?.textContent.includes('已就绪'))
  await click('平移')
  for (const [key, n, mode] of [
    ['1', 1, '2D'],
    ['2', 3, 'MPR'],
    ['3', 4, 'MPR + VR'],
  ]) {
    await page.keyboard.press(key)
    await wait(
      (n) =>
        document.querySelectorAll('.canvas canvas').length === n &&
        document.querySelector('#status').textContent.includes('已就绪'),
      n,
    )
    if (n > 1) await wait((n) => document.querySelectorAll('.canvas[data-volume]').length === n, n)
    for (const name of ['平移', mode])
      assert.equal(
        await page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed'),
        'true',
      )
    const el = n === 1 ? '#stack' : '#axial'
    const old = await loaded(el + ' canvas')
    await drag(el + ' .canvas', 21, 13)
    assert(!old.equals(await loaded(el + ' canvas')))
  }
  const id = await loc('#vr .canvas').getAttribute('data-volume')
  await page.keyboard.press('3')
  assert.equal(await loc('#vr .canvas').getAttribute('data-volume'), id)
  await shot()
  await click('定位标记球')
  await page.keyboard.press('1')
  await wait(() => document.querySelector('#position')?.textContent.includes('第 93 /'))
  await wait(() => document.querySelector('#status').textContent.includes('已就绪'))
  await page.keyboard.press('2')
  await wait(() => document.querySelector('#ijk')?.textContent === '51 · 84 · 92')
  assert.equal(await loc('#voxel').textContent(), '1400')
  await page.keyboard.press('1')
  await wait(() => document.querySelector('#position')?.textContent.includes('第 93 /'))
  await click('合成样片')
  await wait(() => document.querySelector('#position')?.textContent.includes('/ 1 张'))
  await page.keyboard.press('2')
  assert.equal(await loc('#primary').getAttribute('data-layout'), '2D')
  assert.match(await txt('[role=alert]'), /单帧/)
}
