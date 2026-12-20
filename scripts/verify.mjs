import { spawnSync } from 'node:child_process'
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs'
const lesson = process.argv[2]
mkdirSync('artifacts', { recursive: true })
writeFileSync('artifacts/results.json', JSON.stringify({ passed: false, result: [] }))
const cases = readdirSync('tests/browser').filter((x) => /^\d\d\.mjs$/.test(x))
if (lesson && !cases.includes(lesson + '.mjs')) throw Error('当前提交没有这一章，请使用两位章号')
if (
  cases.length !== 25 ||
  cases.sort().some((name, i) => name !== String(i + 1).padStart(2, '0') + '.mjs')
)
  throw Error('课程验收需要连续的 25 组用例')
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
