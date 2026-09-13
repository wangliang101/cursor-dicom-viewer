import { makeSlice, makeSeries } from '../../src/phantom.ts'
export default async function ({ loc, wait, shot, assert, txt, loaded }) {
  await wait(() => document.querySelector('#status')?.textContent.includes('已就绪'))
  const files = [
    ...makeSeries(),
    ...[0, 1, 2, 4].map((i) => makeSlice(i, 1)),
    makeSlice(90, 2),
    new File(['abc'], 'bad.txt'),
  ]
  const parts = await Promise.all(
    files
      .reverse()
      .map(async (f, i) => ({
        name: i + '-' + f.name,
        mimeType: f.type || 'text/plain',
        buffer: Buffer.from(await f.arrayBuffer()),
      })),
  )
  const input = loc('input[type=file]')
  await input.setInputFiles(parts)
  await wait(() => document.querySelectorAll('.case').length === 3)
  assert.match(await txt('#notice'), /1 份失败/)
  await loc('.case').nth(1).click()
  await wait(() => document.querySelector('#position')?.textContent.includes('/ 4 张'))
  await loaded('#stack canvas')
  await shot()
  await loc('.case').nth(0).click()
  await wait(() => document.querySelector('#position')?.textContent.includes('/ 144 张'))
  await input.setInputFiles(parts[0])
  await loc('[role=alert]').waitFor()
  assert.match(await txt('#position'), /144 张/)
}
