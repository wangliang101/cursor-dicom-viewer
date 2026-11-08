export default async function ({ click, loc, loaded, wait, assert, page, shot, drag }) {
  await click('MPR + VR')
  await click('定位标记球')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.cut === 'off')
  const el = loc('#vr .canvas')
  const count = async () => Number(await el.getAttribute('data-planes'))
  const normal = await count()
  const before = await loaded('#vr canvas')
  for (let i = 0; i < 3; i++) {
    await click('剖切')
    await wait(
      (n) => Number(document.querySelector('#vr .canvas').dataset.planes) === n,
      normal + 1,
    )
    assert.equal(await count(), normal + 1)
    if (i === 0) {
      assert(Math.abs(Number(await el.getAttribute('data-cut')) + 12) < 0.001)
      assert(!before.equals(await loaded('#vr canvas')))
      await loc('#coronal .canvas').hover()
      await page.mouse.wheel(0, 100)
      await wait(
        () =>
          Math.abs(Math.abs(Number(document.querySelector('#vr .canvas').dataset.cut) + 12) - 1) <
          0.001,
      )
      await shot()
    }
    assert.equal(await count(), normal + 1)
    await click('剖切')
    await wait((n) => Number(document.querySelector('#vr .canvas').dataset.planes) === n, normal)
    assert.equal(await count(), normal)
  }
  const restored = await loaded('#vr canvas')
  assert(before.equals(restored))
  await click('剖切')
  const y = await el.getAttribute('data-cut')
  await drag('#vr .canvas', 54, 15)
  assert.equal(await el.getAttribute('data-cut'), y)
  await click('复位')
  await wait(() => document.querySelector('#vr .canvas').dataset.cut === 'off')
  assert.equal(await count(), normal)
  await click('剖切')
  await wait((n) => Number(document.querySelector('#vr .canvas').dataset.planes) === n, normal + 1)
  await click('MPR')
  await wait(
    () =>
      !document.querySelector('#vr') &&
      Array.from(document.querySelectorAll('button')).some(
        (el) => el.textContent.trim() === '剖切' && el.getAttribute('aria-pressed') === 'false',
      ),
  )
  assert.equal(
    await page.getByRole('button', { name: '剖切' }).getAttribute('aria-pressed'),
    'false',
  )
}
