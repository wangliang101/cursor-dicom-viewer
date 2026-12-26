import { useEffect, useState } from 'react'
import { catalog, firstReadable, type Series } from './catalog.ts'
import { expandFiles } from './archive.ts'
import type { Source } from './drop.ts'
import { makeSeries, makeSlice } from './phantom.ts'
import { preflight } from './engine.ts'
import { Latest } from './latest.ts'

export function useStudy(
  activate: (initial: boolean, nifti?: Series['nifti']) => void,
  setError: (text: string) => void,
) {
  const [latest] = useState(() => new Latest())
  const [groups, setGroups] = useState<Series[]>([])
  const [current, setCurrent] = useState<Series>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState('')
  const [revision, setRevision] = useState(0)
  function finish() {
    setBusy(false)
    setChecking('')
  }
  function publish(s: Series | undefined, initial = false) {
    activate(initial, s?.nifti)
    setCurrent(s)
    finish()
    setRevision((n) => n + 1)
  }
  function cancelRead() {
    latest.cancel()
    finish()
  }
  function closeStudy() {
    latest.cancel()
    setGroups([])
    setNotice('')
    publish(undefined)
  }
  function fail(e: unknown) {
    finish()
    setError(
      e instanceof Error && !(e instanceof DOMException)
        ? e.message
        : '文件不可读，请重新选择或检查访问权限',
    )
  }
  async function prepare(series: Series, signal: AbortSignal) {
    const file =
      series.rows[
        series.nifti ? Math.floor(series.rows.length / 2) : Math.min(77, series.rows.length - 1)
      ]
    await preflight(file, signal)
    return series
  }
  function select(s: Series) {
    setBusy(true)
    setChecking('')
    setError('')
    return latest.run(
      (signal) => prepare(s, signal),
      (candidate) => publish(candidate),
      () => fail(Error('此序列的首屏无法解码，保留当前影像')),
    )
  }
  function read(source: Source, demo = false, numeric = false, initial = false) {
    if (Array.isArray(source) && !source.length) return
    setBusy(true)
    setError('')
    setChecking(demo ? '' : '正在读取目录')
    return latest.run(
      async (signal) => {
        const report = (message: string) => {
          if (!signal.aborted && !demo) setChecking(message)
        }
        const files = typeof source === 'function' ? await source(signal) : source
        signal.throwIfAborted()
        if (!demo && files.some((file) => /\.nii(\.gz)?$/i.test(file.name))) {
          if (files.length !== 1) throw Error('请单独打开一份 .nii 或 .nii.gz')
          report('正在读取 NIfTI…')
          const { openNifti } = await import('./niftiImage.ts')
          const series = await openNifti(files[0], signal)
          await prepare(series, signal)
          return { groups: [series], skipped: 0, duplicate: 0, failed: 0, detail: '' }
        }
        const list = demo ? files : await expandFiles(files, signal, report)
        const result = await catalog(list, demo, signal, report)
        const s = result.groups[0]
        if (numeric) {
          s.rows.sort((a, b) => a.instance! - b.instance!)
          s.step = undefined
          s.reason = '反例 · 当前按实例号排列'
        }
        report('正在解码首屏')
        const { available, skipped } = await firstReadable(result.groups, signal, prepare)
        return { ...result, groups: available, skipped }
      },
      (result) => {
        setGroups(result.groups)
        setNotice(
          [
            demo
              ? ''
              : '已导入 ' +
                result.groups.reduce((n, s) => n + s.rows.length, 0) +
                ' 张 · ' +
                result.groups.length +
                ' 组',
            result.failed ? result.failed + ' 份失败（' + result.detail + '）' : '',
            result.duplicate ? result.duplicate + ' 份重复' : '',
            result.skipped ? result.skipped + ' 组首屏解码失败，已跳过' : '',
          ]
            .filter(Boolean)
            .join(' · '),
        )
        publish(result.groups[0], initial)
      },
      fail,
    )
  }
  function load(single = false, numeric = false) {
    void read(single ? [makeSlice(92)] : makeSeries(), true, numeric)
  }
  useEffect(() => {
    void read(makeSeries(), true, false, true)
    return () => latest.cancel()
  }, [latest])
  return {
    current,
    groups,
    notice,
    select,
    load,
    read,
    closeStudy,
    busy,
    checking,
    cancelRead,
    revision,
  }
}
