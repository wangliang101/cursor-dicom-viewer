import { useRef, useState, useEffect } from 'react'
import { Layers, PanelLeft, FolderOpen } from 'lucide-react'
import { Library } from './Library.tsx'
import { catalog, delta, type Series } from './catalog.ts'
import { makeSlice, makeSeries } from './phantom.ts'
import { openStack, type Stack } from './engine.ts'
import { useSize } from './useSize.ts'

import { Navigation, WindowControls } from './Controls.tsx'
import { setWindow, bindNavigation, type MouseTool } from './tools.ts'
import { standard, type WindowLevel } from './window.ts'
const EMPTY: Series['rows'] = []
export function App() {
  const primary = useRef<HTMLDivElement>(null),
    stack = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null)
  const { width, height } = useSize(primary)
  const [left, setLeft] = useState(true)
  const [groups, setGroups] = useState<Series[]>([])
  const [current, setCurrent] = useState<Series>()
  const [notice, setNotice] = useState('')
  const rows = current?.rows ?? EMPTY
  function select(s: Series) {
    setError('')
    setCurrent(s)
  }
  const [session, setSession] = useState<Stack>()
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  async function read(list: File[], demo = false, numeric = false) {
    if (!list.length) return
    try {
      const result = await catalog(list, demo)
      const groups = result.groups
      if (numeric) {
        groups[0].rows.sort((a, b) => a.instance! - b.instance!)
        groups[0].step = undefined
        groups[0].reason = '反例 · 当前按实例号排列'
      }
      setGroups(groups)
      select(groups[0])
      setNotice(
        [
          result.failed ? result.failed + ' 份失败' : '',
          result.duplicate ? result.duplicate + ' 份重复' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
    } catch (e) {
      setError((e as Error).message)
    }
  }
  function load(single = false, numeric = false) {
    void read(single ? [makeSlice(92)] : makeSeries(), true, numeric)
  }
  useEffect(() => {
    load()
  }, [])
  useEffect(() => {
    if (!rows.length) return
    let active = true
    let current: Stack | undefined
    setSession(undefined)
    setError('')
    openStack(
      stack.current!,
      rows.map((s) => s.file),
      Math.min(rows.length - 1, 77),
      (i) => {
        if (active) setIndex(i)
      },
      setError,
    )
      .then((s) => {
        if (!active) return s.dispose()
        current = s
        setSession(s)
      })
      .catch(() => {
        if (active) setError('解码失败，请重新选择文件')
      })
    return () => {
      active = false
      current?.dispose()
    }
  }, [rows])
  const [tool, choose] = useState<MouseTool>('调窗')
  const [voi, setVoi] = useState(standard)
  const last = useRef(standard)
  function update(w: WindowLevel) {
    last.current = w
    setVoi(w)
  }
  useEffect(() => {
    if (!session) return
    setWindow([session.view], voi)
  }, [session, voi, index])
  useEffect(() => {
    if (session)
      return bindNavigation(
        session.view,
        tool,
        () => last.current,
        update,
        () => {},
      )
  }, [session, tool])
  function reset() {
    update(standard)
    session?.view.resetCamera()
    session?.view.render()
  }
  const row = rows[index]
  return (
    <>
      <header>
        <div className="brand">
          <Layers />
          Dicom Studio
        </div>
        <button aria-label="打开" onClick={() => input.current?.click()}>
          <FolderOpen />
          打开
        </button>
        <input
          ref={input}
          hidden
          type="file"
          multiple
          onChange={(e) => {
            read(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        <Navigation tool={tool} choose={choose} reset={reset} />
        <button aria-label="序列栏" aria-pressed={left} onClick={() => setLeft(!left)}>
          <PanelLeft />
        </button>
      </header>
      <main>
        {left && (
          <Library groups={groups} current={current} select={select} notice={notice} load={load} />
        )}
        <div ref={primary} id="primary">
          <div className="pane" id="stack">
            <div ref={stack} className="canvas" />
            <div className="caption">CT　原始切片</div>
            <div className="detail">
              <span id="position">
                第 {index + 1} / {rows.length} 张　实例号 {row?.instance}　Δ {delta(rows, index)} mm
              </span>
              <input
                aria-label="切片"
                type="range"
                min="1"
                max={rows.length || 1}
                value={index + 1}
                onChange={(e) => session?.go(e.target.valueAsNumber - 1)}
              />
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <aside id="inspector">
          <WindowControls value={voi} onChange={update} />
        </aside>
      </main>
      <footer>
        <strong>仅供教学</strong>
        <span id="status">{error || (session ? '已就绪' : '解码中…')}</span>
        <output id="size">{width && height ? width + ' × ' + height : '等待视口尺寸'}</output>
      </footer>
    </>
  )
}
