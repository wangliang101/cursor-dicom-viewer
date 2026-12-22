import { execFileSync } from 'node:child_process'
import { chapterCount, courseCommits } from './chapters.mjs'

const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const commits = process.env.HISTORY === 'true' ? courseCommits() : []
const entry = (name, sha, count) => ({ name, sha, short: sha.slice(0, 8), count })
const include = commits.map((sha, i) => entry('ch' + String(i + 1).padStart(2, '0'), sha, i + 1))
// 后续维护提交、PR 合并提交也要检出并验收。
if (!commits.includes(head)) include.push(entry('current', head, chapterCount()))
console.log(JSON.stringify({ include }))
