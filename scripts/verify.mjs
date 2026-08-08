import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
const lesson = process.argv[2]
const cases = readdirSync('tests/browser').filter((x) => /^\d\d\.mjs$/.test(x))
if (lesson && !cases.includes(lesson + '.mjs')) throw Error('当前提交没有这一章，请使用两位章号')
function run(...args) {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit' })
  if (r.error) throw r.error
  if (r.status !== 0) process.exit(r.status ?? 1)
}
run('node_modules/typescript/bin/tsc', '--noEmit')
run('node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn')
const units = readdirSync('tests').filter(
  (f) => f.endsWith('.test.mjs') && (!lesson || f.startsWith(lesson)),
)
if (units.length) run('--test', ...units.map((f) => 'tests/' + f))
run('tests/browser/run.mjs', ...(lesson ? [lesson] : []))
