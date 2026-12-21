export default async function ({ page, loc, wait, loaded, click, shot, assert }) {
  const ready = () => wait(() => document.querySelector('#status').innerText.includes('已就绪'))
  await ready()
  const a = await loaded('#stack canvas')
  assert(a.includes(255))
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
}
