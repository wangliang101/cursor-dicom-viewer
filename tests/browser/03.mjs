export default async function ({ page, loc, wait, loaded, click, shot, assert }) {
  const ready = () => wait(() => document.querySelector('#status').innerText.includes('已就绪'))
  await ready()
  const a = await loaded('#stack canvas')
  // RGBA 中的 alpha 也常为 255。只在实际灰度通道上判断明暗。
  const gray = a.filter((_, i) => i % 4 === 0)
  assert(gray.some((v) => v < 24) && gray.some((v) => v > 220))
  await shot()
  await loc('input[type=file]').setInputFiles({
    name: 'truncated.dcm',
    mimeType: 'application/dicom',
    buffer: Buffer.alloc(90),
  })
  await loc('[role=alert]').waitFor()
  await click('合成样片')
  await ready()
  await loaded('#stack canvas')
  assert.equal(await loc('[role=alert]').count(), 0)
  assert.equal(await loc('#stack canvas').count(), 1)
}
