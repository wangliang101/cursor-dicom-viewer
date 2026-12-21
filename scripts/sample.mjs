import { mkdir, writeFile } from 'node:fs/promises'
import { makeSeries } from '../src/phantom.ts'
await mkdir('samples', { recursive: true })
for (const file of makeSeries())
  await writeFile('samples/' + file.name, new Uint8Array(await file.arrayBuffer()))
console.log('已写入 samples/ 下的 144 张合成 CT')
