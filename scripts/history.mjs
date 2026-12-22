import { courseCommits } from './chapters.mjs'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  rmSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  openSync,
  closeSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
const base = process.cwd()
const chain = courseCommits()
const start = Number(process.argv[2] || 1),
  end = Number(process.argv[3] || chain.length)
if (
  !Number.isInteger(start) ||
  !Number.isInteger(end) ||
  start < 1 ||
  end > chain.length ||
  end < start
)
  throw Error(`章号须在 1 到 ${chain.length} 之间`)
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const temporary = !process.env.REPLAY_ROOT
const root = process.env.REPLAY_ROOT || mkdtempSync(join(tmpdir(), 'dicom-replay-'))
mkdirSync(root, { recursive: true })
console.log('复验目录', root)
const reports = resolve('artifacts/history')
mkdirSync(reports, { recursive: true })
let failed = 0
for (let i = start; i <= end; i++) {
  const tag = 'ch' + String(i).padStart(2, '0'),
    target = join(root, tag)
  const info = { tag, passed: false }
  const log = openSync(join(reports, tag + '.log'), 'w')
  try {
    const commit = chain[i - 1]
    info.commit = commit
    if (existsSync(target)) throw Error('复验路径已存在，请使用空目录')
    git('clone', '--quiet', '--no-checkout', '--local', base, target)
    git('-C', target, 'checkout', '--quiet', '--detach', commit)
    const run = (args) =>
      execFileSync('npm', args, {
        cwd: target,
        stdio: ['ignore', log, log],
        timeout: 480000,
        shell: process.platform === 'win32',
      })
    run(['ci', '--no-audit', '--no-fund', '--prefer-offline'])
    run(['run', 'verify'])
    const report = JSON.parse(readFileSync(join(target, 'artifacts/results.json'), 'utf8'))
    if (
      report.result.length !== i ||
      report.result.some((r, j) => !r.passed || Number(r.id) !== j + 1)
    )
      throw Error('缺少浏览器用例')
    Object.assign(info, report, { passed: true })
    console.log('PASS', tag, commit.slice(0, 8), report.result.length)
  } catch (e) {
    const artifacts = join(target, 'artifacts')
    if (temporary && existsSync(artifacts))
      cpSync(artifacts, join(reports, tag + '-failure'), { recursive: true })
    failed++
    info.error = e.message
    console.error('FAIL', tag, e.message)
  } finally {
    closeSync(log)
    writeFileSync(join(reports, tag + '.json'), JSON.stringify(info, null, 2))
    // 仅清理本进程在系统临时目录创建的副本，显式指定的目录保留给读者调试。
    if (temporary) rmSync(target, { recursive: true, force: true })
  }
}
if (temporary) rmSync(root, { recursive: true, force: true })
if (failed) process.exitCode = 1
