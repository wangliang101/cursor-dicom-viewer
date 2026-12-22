export default async function ({ page, wait, click, loc, loaded, assert, shot }) {
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  await click('定位标记球')
  await loaded('#vr canvas')
  const quality = () => loc('#vr .canvas').evaluate((el) => ({ ...el.dataset }))
  const initial = await quality()
  await loc('#axial .canvas').hover()
  await page.evaluate(() => {
    window.vrFrames = 0
    document
      .querySelector('#vr .canvas')
      .addEventListener('CORNERSTONE_IMAGE_RENDERED', () => window.vrFrames++)
  })
  await page.mouse.wheel(0, 90)
  await wait(() => document.querySelector('#ijk').textContent !== '51 · 84 · 92')
  await loaded('#axial canvas')
  assert.equal(await page.evaluate(() => window.vrFrames), 0, '未开剖切时翻片不应重绘 VR')
  const point = await loc('#world').innerText()
  const box = await loc('#vr .canvas').boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 94, y + 47, { steps: 12 })
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'interactive')
  const moving = await quality()
  assert.equal(moving.policy, 'fixedSampleDistance')
  assert(Number(moving.sampleDistance) > Number(initial.sampleDistance))
  assert.notEqual(moving.normal, initial.normal)
  await page.mouse.up()
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  const end = await quality()
  assert.equal(end.scale, '1')
  assert(Number(end.sampleDistance) > 0)
  assert.equal(end.sampleDistance, initial.sampleDistance)
  assert.equal(await loc('#world').innerText(), point)
  await shot()
}
