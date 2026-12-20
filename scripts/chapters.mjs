import { execFileSync } from 'node:child_process'

export function courseCommits() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  // 原始 chNN 标签属于旧课程。专栏以主线的根提交为第 01 章。
  const chain = git('rev-list', '--first-parent', '--reverse', 'HEAD').split('\n').slice(0, 20)
  if (chain.length < 20 || git('rev-parse', '--is-shallow-repository') === 'true')
    throw Error('请在包含完整历史的第 20 章或之后运行')
  for (let i = 0; i < 20; i++) {
    const tag = 'ch' + String(i + 1).padStart(2, '0')
    if (!git('log', '-1', '--format=%s', chain[i]).startsWith(tag + ' '))
      throw Error(tag + ' 与提交主题不符')
    if (git('log', '-1', '--format=%P', chain[i]) !== (chain[i - 1] ?? ''))
      throw Error(tag + ' 的父提交不符合章节顺序')
  }
  return chain
}
