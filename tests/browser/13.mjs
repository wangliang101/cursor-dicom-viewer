export default async function ({ page, loc, wait, click, txt, loaded, shot, assert }) {
  await click('MPR + VR')
  await click('定位标记球')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.volume)
  const q = '#coronal canvas',
    axis = await loaded('#axial canvas')
  const thin = await loaded(q)
  const thickness = async () => Number(await loc('#coronal .canvas').getAttribute('data-thickness'))
  const original = await thickness()
  assert(original < 2)
  await click('MIP')
  const mip = await loaded(q)
  assert(!thin.equals(mip))
  assert.equal(await thickness(), 32)
  await shot()
  for (const mm of [2, 80, 32]) {
    await loc('[aria-label="厚度滑块"]').fill(String(mm))
    await wait(
      (n) => Number(document.querySelector('#coronal .canvas').dataset.thickness) === n,
      mm,
    )
  }
  await click('MinIP')
  const min = await loaded(q)
  const thicknessInput = loc('[aria-label="厚度"]')
  for (const [entry, mm] of [
    ['1', 2],
    ['100', 80],
    ['32', 32],
  ]) {
    await thicknessInput.fill(entry)
    await thicknessInput.press('Enter')
    await wait(
      (n) => Number(document.querySelector('#coronal .canvas').dataset.thickness) === n,
      mm,
    )
    assert.equal(await thicknessInput.inputValue(), String(mm))
  }
  assert(!min.equals(mip))
  assert.equal(await txt('#voxel'), '1400')
  assert(axis.equals(await loaded('#axial canvas')))
  await click('薄层')
  assert.equal(original, await thickness())
  assert(thin.equals(await loaded(q)))
}
