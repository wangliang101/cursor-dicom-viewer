import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'

const initialCount = 20
const chapterNumber = (n) => String(n).padStart(2, '0')

export function chapterCount() {
  const cases = readdirSync('tests/browser')
    .filter((name) => /^\d\d\.mjs$/.test(name))
    .sort()
  if (
    cases.length < initialCount ||
    cases.some((name, i) => name !== chapterNumber(i + 1) + '.mjs')
  )
    throw Error('浏览器用例必须从 01 开始连续编号，并保留原有 20 章')
  return cases.length
}

export function courseCommits() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const count = chapterCount()
  if (git('rev-parse', '--is-shallow-repository') === 'true')
    throw Error('请在包含完整历史的第 20 章或之后运行')
  // 前 20 章从根提交起连续排列。扩展章节允许穿插维护提交，仅扫描第一父路径。
  const history = git('log', '--first-parent', '--reverse', '--format=%H%x09%P%x09%s', 'HEAD')
  const chain = []
  for (const row of history.split('\n')) {
    const [sha, parents, subject] = row.split('\t')
    if (chain.length >= initialCount && !/^ch\d{2} /.test(subject)) continue
    const tag = 'ch' + chapterNumber(chain.length + 1)
    if (!subject?.startsWith(tag + ' ')) throw Error(tag + ' 与提交主题不符')
    if (chain.length < initialCount && parents !== (chain.at(-1) ?? ''))
      throw Error(tag + ' 的父提交不符合章节顺序')
    chain.push(sha)
  }
  if (chain.length !== count)
    throw Error(`第一父路径有 ${chain.length} 个章节提交，浏览器用例有 ${count} 组`)
  return chain
}
