import { DicomIssue, header, order, normal, dot, type Slice } from './geometry.ts'
export type Series = {
  rows: Slice[]
  title: string
  step?: number
  reason?: string
  demo: boolean
  nifti?: {
    min: number
    max: number
    form: string
    code: number
    reverse: boolean
    window: import('./window.ts').WindowLevel
  }
}
export function delta(rows: Slice[], index: number) {
  if (!index || !rows[index]) return '—'
  const s = rows[index]
  try {
    const n = normal(s.iop)
    const gap = dot(s.ipp, n) - dot(rows[index - 1].ipp, n)
    return Number.isFinite(gap) ? gap.toFixed(1) : '—'
  } catch {
    return '—'
  }
}
export function classify(rows: Slice[], demo = false): Series {
  const first = rows[0]
  const title = demo
    ? '胸部体模'
    : [
        first.description || '本地 CT',
        first.localizer ? '定位片' : '',
        first.phase ? '时相 ' + first.phase : '',
      ]
        .filter(Boolean)
        .join(' · ')
  try {
    if (rows.some((s) => s.localizer)) throw Error('定位片仅支持二维浏览')
    const data = order(rows)
    if (rows[0].rows * rows[0].cols * rows.length > 64 * 1024 * 1024) throw Error('超过建体上限')
    return { rows: data.slices, step: data.step, title, demo }
  } catch (err) {
    return {
      rows: rows.slice().sort((a, b) => (a.instance ?? 0) - (b.instance ?? 0)),
      reason: rows.length === 1 ? '单帧仅支持二维浏览' : (err as Error).message,
      title,
      demo,
    }
  }
}
export async function catalog(
  files: File[],
  demo = false,
  signal?: AbortSignal,
  report?: (message: string) => void,
) {
  if (files.length > 512 || files.reduce((sum, f) => sum + f.size, 0) > 256 * 1024 * 1024)
    throw Error('一次最多导入 512 张、合计 256 MiB')
  const grouped = new Map<string, Slice[]>(),
    uids = new Set<string>()
  let failed = 0,
    duplicate = 0
  const issues = new Map<string, number>()
  for (const [i, f] of files.entries()) {
    signal?.throwIfAborted()
    if (i % 8 === 0 || i === files.length - 1)
      report?.('检查影像 ' + (i + 1) + ' / ' + files.length)
    try {
      if (f.size > 16 * 1024 * 1024) throw new DicomIssue('超过 16 MiB')
      const s = await header(f)
      if (s.sop && uids.has(s.sop)) {
        duplicate++
        continue
      }
      uids.add(s.sop)
      const key =
        s.study && s.series && s.sop
          ? JSON.stringify([s.study, s.series, s.localizer, s.phase])
          : 'single-' + grouped.size
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key)!.push(s)
    } catch (e) {
      signal?.throwIfAborted()
      const reason = e instanceof DicomIssue ? e.message : '无法解析'
      issues.set(reason, (issues.get(reason) ?? 0) + 1)
      failed++
    }
  }
  signal?.throwIfAborted()
  const groups = Array.from(grouped.values(), (rows) => classify(rows, demo)).sort(
    (a, b) => Number(!!b.step) - Number(!!a.step) || b.rows.length - a.rows.length,
  )
  const detail = [...issues].map(([reason, count]) => reason + ' × ' + count).join('、')
  if (!groups.length) throw Error(detail || '请选择单帧 16 位 MONOCHROME2 CT')
  return { groups, failed, duplicate, detail }
}

// 按候选序列依次预解码首屏，只跳过已证实打不开的组。未选中的序列仍按需解码。
export async function firstReadable(
  groups: Series[],
  signal: AbortSignal,
  prepare: (series: Series, signal: AbortSignal) => Promise<unknown>,
) {
  for (let i = 0; i < groups.length; i++) {
    signal.throwIfAborted()
    try {
      await prepare(groups[i], signal)
    } catch {
      signal.throwIfAborted()
      continue
    }
    signal.throwIfAborted()
    return { available: groups.slice(i), skipped: i }
  }
  throw Error('候选序列的首屏均无法解码，请检查传输语法或像素数据')
}
