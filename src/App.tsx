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
import { Planes, ProbePanel } from './Planes.tsx'
import { openVolume, type Probe, type Scene } from './volume.ts'
import { mountVR, type VR } from './vr.ts'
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
  const [mode, setMode] = useState<'2D' | 'MPR' | 'MPR + VR'>('2D')
  const [probe, setProbe] = useState<Probe>()
  const [scene, setScene] = useState<Scene>()
  const [progress, setProgress] = useState('')
  const vrEl = useRef<HTMLDivElement>(null)
  const [vr, setVR] = useState<VR>()
  const quad = mode === 'MPR + VR'
  useEffect(() => {
    setVR(undefined)
    if (!scene || scene.signal.aborted || !quad) return
    const controller = new AbortController()
    mountVR(scene, vrEl.current!, controller.signal)
      .then((v) => {
        if (!v.signal.aborted) setVR(v)
      })
      .catch((e) => {
        if (!controller.signal.aborted && !scene.signal.aborted) {
          setError('体绘制不可用 · ' + e.message)
          setMode('MPR')
        }
      })
    return () => controller.abort()
  }, [quad, scene])
  const flat = mode === '2D'
  function select(s: Series) {
    setMode('2D')
    choose('调窗')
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
    if (!flat) {
      setSession(undefined)
      return
    }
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
  }, [rows, flat])
  useEffect(() => {
    setScene(undefined)
    setProbe(undefined)
    if (flat || !current) return
    setError('')
    setProgress('准备三面重建')
    const abort = new AbortController()
    openVolume(primary.current!, current, abort.signal, setProgress, setProbe)
      .then((v) => {
        if (!abort.signal.aborted) setScene(v)
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(e.message)
          setMode('2D')
        }
      })
    return () => abort.abort()
  }, [flat, current])
  const [tool, choose] = useState<MouseTool>('调窗')
  const [voi, setVoi] = useState(standard)
  const last = useRef(standard)
  function update(w: WindowLevel) {
    last.current = w
    setVoi(w)
  }
  function views() {
    if (flat) return session && !session.signal.aborted ? [session.view] : []
    return scene && !scene.signal.aborted ? scene.views : []
  }
  useEffect(() => {
    setWindow(views(), voi)
  }, [session, scene, voi, index])
  useEffect(() => {
    if (tool === '定位') {
      const events = new AbortController()
      if (scene && !flat)
        for (const v of scene.views)
          v.element.addEventListener('click', (e) => scene.pick(v, e), { signal: events.signal })
      return () => events.abort()
    }
    const remove = views().map((v) =>
      bindNavigation(
        v,
        tool,
        () => last.current,
        update,
        () => scene?.project(),
      ),
    )
    return () => remove.forEach((f) => f())
  }, [session, scene, tool, flat])
  function reset() {
    update(standard)
    views().forEach((v) => {
      v.resetCamera()
      v.render()
    })
    scene?.project()
    if (vr && !vr.signal.aborted) vr.reset()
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
        <button
          onClick={() => {
            setMode('2D')
            choose('调窗')
          }}
        >
          2D
        </button>
        <button
          disabled={!current?.step}
          onClick={() => {
            setMode('MPR')
            choose('定位')
          }}
        >
          MPR
        </button>
        <button
          disabled={!current?.step}
          onClick={() => {
            setMode('MPR + VR')
            choose('定位')
          }}
        >
          MPR + VR
        </button>
        {!flat && (
          <button aria-pressed={tool === '定位'} onClick={() => choose('定位')}>
            定位
          </button>
        )}
        <Navigation tool={tool} choose={choose} reset={reset} />
        <button aria-label="序列栏" aria-pressed={left} onClick={() => setLeft(!left)}>
          <PanelLeft />
        </button>
      </header>
      <main>
        {left && (
          <Library groups={groups} current={current} select={select} notice={notice} load={load} />
        )}
        <div ref={primary} id="primary" data-layout={mode}>
          {flat ? (
            <div className="pane" id="stack">
              <div ref={stack} className="canvas" />
              <div className="caption">CT　原始切片</div>
              <div className="detail">
                <span id="position">
                  第 {index + 1} / {rows.length} 张　实例号 {row?.instance}　Δ {delta(rows, index)}{' '}
                  mm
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
          ) : (
            <>
              <Planes probe={probe} />
              {quad && (
                <div id="vr" className="pane">
                  <div ref={vrEl} className="canvas" />
                  <div className="caption">体绘制　VR</div>
                  <div className="detail">左键旋转　右键缩放</div>
                </div>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <aside id="inspector">
          {scene && (
            <section>
              <h2>共享体数据</h2>
              <small id="dims">{scene.volume.dimensions.join(' × ')}</small>
            </section>
          )}
          {probe && scene && (
            <ProbePanel
              probe={probe}
              marker={current?.demo ? () => scene.locate([-45, -12, 24]) : undefined}
            />
          )}
          <WindowControls value={voi} onChange={update} />
        </aside>
      </main>
      <footer>
        <strong>仅供教学</strong>
        <span id="status">
          {error || ((flat ? session : scene) ? '已就绪' : flat ? '解码中…' : progress)}
        </span>
        <output id="size">{width && height ? width + ' × ' + height : '等待视口尺寸'}</output>
      </footer>
    </>
  )
}
