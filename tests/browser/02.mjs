export default async function ({ loc, assert, shot }) {
  const [download] = await Promise.all([
    loc('body').page().waitForEvent('download'),
    loc('#sample').click(),
  ])
  assert.equal(download.suggestedFilename(), 'slice-093.dcm')
  const bytes = await (await import('node:fs/promises')).readFile(await download.path())
  assert.equal(bytes.toString('ascii', 128, 132), 'DICM')
  assert.equal(bytes.readInt16LE(bytes.length - 73728 + 32358), 1400)
  await shot()
}
