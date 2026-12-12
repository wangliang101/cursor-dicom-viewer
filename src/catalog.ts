import { header, order, normal, dot, type Slice } from './geometry.ts'
export type Series = {
  rows: Slice[]
  title: string
  step?: number
  reason?: string
  demo: boolean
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
  const title = demo ? '胸部体模' : rows[0].description || '本地 CT'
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
export async function catalog(files: File[], demo = false, signal?: AbortSignal) {
  if (files.length > 512 || files.reduce((sum, f) => sum + f.size, 0) > 256 * 1024 * 1024)
    throw Error('一次最多导入 512 张、合计 256 MiB')
  const grouped = new Map<string, Slice[]>(),
    uids = new Set<string>()
  let failed = 0,
    duplicate = 0
  for (const f of files) {
    signal?.throwIfAborted()
    try {
      if (f.size > 16 * 1024 * 1024) throw Error('文件过大')
      const s = await header(f)
      if (s.sop && uids.has(s.sop)) {
        duplicate++
        continue
      }
      uids.add(s.sop)
      const key = s.study && s.series && s.sop ? s.study + '/' + s.series : 'single-' + grouped.size
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key)!.push(s)
    } catch {
      failed++
    }
  }
  signal?.throwIfAborted()
  const groups = Array.from(grouped.values(), (rows) => classify(rows, demo)).sort(
    (a, b) => b.rows.length - a.rows.length,
  )
  if (!groups.length) throw Error('读取失败，请选择可解码的单帧 CT')
  return { groups, failed, duplicate }
}
