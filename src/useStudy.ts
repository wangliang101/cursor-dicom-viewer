import { useEffect, useState } from 'react'
import { catalog, type Series } from './catalog.ts'
import { makeSeries, makeSlice } from './phantom.ts'
import { preflight } from './engine.ts'
import { Latest } from './latest.ts'

export function useStudy(activate: (initial: boolean) => void, setError: (text: string) => void) {
  const [latest] = useState(() => new Latest())
  const [groups, setGroups] = useState<Series[]>([])
  const [current, setCurrent] = useState<Series>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  function publish(s: Series | undefined, initial = false) {
    activate(initial)
    setCurrent(s)
    setBusy(false)
    setRevision((n) => n + 1)
  }
  function closeStudy() {
    latest.cancel()
    setGroups([])
    setNotice('')
    publish(undefined)
  }
  function fail(e: unknown) {
    setBusy(false)
    setError(e instanceof Error ? e.message : '序列打开失败')
  }
  async function prepare(series: Series, signal: AbortSignal) {
    const file = series.rows[Math.min(77, series.rows.length - 1)].file
    await preflight(file, signal)
    return series
  }
  function select(s: Series) {
    setBusy(true)
    return latest.run(
      (signal) => prepare(s, signal),
      (candidate) => publish(candidate),
      fail,
    )
  }
  function read(list: File[], demo = false, numeric = false, initial = false) {
    if (!list.length) return
    setBusy(true)
    return latest.run(
      async (signal) => {
        const result = await catalog(list, demo, signal)
        const s = result.groups[0]
        if (numeric) {
          s.rows.sort((a, b) => a.instance! - b.instance!)
          s.step = undefined
          s.reason = '反例 · 当前按实例号排列'
        }
        await prepare(s, signal)
        return result
      },
      (result) => {
        setGroups(result.groups)
        setNotice(
          [
            result.failed ? result.failed + ' 份失败' : '',
            result.duplicate ? result.duplicate + ' 份重复' : '',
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
  return { current, groups, notice, select, load, read, closeStudy, busy, revision }
}
