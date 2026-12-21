export default async function ({ wait, loc, click, drag, loaded, txt, shot, assert }) {
  await click('MPR')
  await click('定位标记球')
  const id = await loc('#axial .canvas').getAttribute('data-volume')
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.volume)
  await wait(() =>
    Array.from(document.querySelectorAll('.canvas canvas')).every(
      (c) =>
        Math.abs(c.width - c.clientWidth * devicePixelRatio) < 1 &&
        Math.abs(c.height - c.clientHeight * devicePixelRatio) < 1,
    ),
  )
  const vr = loc('#vr .canvas')
  assert.equal(await vr.getAttribute('data-volume'), id)
  const normal = await vr.getAttribute('data-normal')
  const before = await loaded('#vr canvas')
  await drag('#vr .canvas', 106, 35)
  assert(!before.equals(await loaded('#vr canvas')))
  const after = await vr.getAttribute('data-normal')
  assert.notEqual(after, normal)
  assert.equal(await txt('#ijk'), '51 · 84 · 92')
  await shot()
  await click('定位')
  await loc('#axial .canvas').click()
  await wait(() => document.querySelector('#voxel').textContent !== '1400')
  assert.equal(await vr.getAttribute('data-normal'), after)
}
