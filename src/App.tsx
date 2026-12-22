import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import { Toolbar, layouts, type Layout } from './Toolbar.tsx'
import { dot, normal } from './geometry.ts'
import { Library } from './Library.tsx'
import { delta, type Series } from './catalog.ts'
import { useStudy } from './useStudy.ts'
import { Diagnostics } from './Diagnostics.tsx'
import { openStack, type Stack } from './engine.ts'
import { useSize } from './useSize.ts'

import { Slider, WindowControls } from './Controls.tsx'
import { setWindow, bindNavigation, type MouseTool } from './tools.ts'
import { standard, type WindowLevel } from './window.ts'
import { Planes, ProbePanel } from './Planes.tsx'
import { openVolume, type Probe, type Scene } from './volume.ts'
import { mountVR, type VR } from './vr.ts'
import { utilities } from '@cornerstonejs/core'
import { TransferPanel } from './TransferPanel.tsx'
import { transfer, defaultTF } from './transfer.ts'
import { projectSlab, type Projection } from './projection.ts'
import { useRuler } from './Ruler.tsx'
import { useRegion } from './useRegion.ts'
import { Slice, Ruler, Undo2, ScanLine } from 'lucide-react'
import { Mask, VolumeResult } from './Mask.tsx'
import { Compass, ZoomPane } from './chrome.tsx'
import { useWorkspace } from './useWorkspace.ts'
const EMPTY: Series['rows'] = []
export function App() {
  const primary = useRef<HTMLDivElement>(null),
    stack = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null)
  const { width, height } = useSize(primary)
  const ui = useWorkspace()
  const { left, right, solo } = ui
  const [error, setError] = useState('')
  const { groups, current, notice, read, select, load, closeStudy, busy, revision } = useStudy(
    activate,
    setError,
  )
  const rows = current?.rows ?? EMPTY
  const [mode, setMode] = useState<Layout>('2D')
  const [probe, setProbe] = useState<Probe>()
  const [scene, setScene] = useState<Scene>()
  const [progress, setProgress] = useState('')
  const vrEl = useRef<HTMLDivElement>(null)
  const [vr, setVR] = useState<VR>()
  const [tf, setTF] = useState(defaultTF)
  useEffect(() => {
    if (!vr || vr.signal.aborted) return
    utilities.applyPreset(vr.actor, transfer(tf))
    vr.view.render()
  }, [vr, tf])
  const [projection, setProjection] = useState<Projection>('MPR')
  const [thickness, setThickness] = useState(32)
  useEffect(() => {
    if (!scene || scene.signal.aborted) return
    projectSlab(scene.ortho('coronal'), projection, thickness)
  }, [scene, projection, thickness])
  const quad = mode === 'MPR + VR'
  const [cut, setCut] = useState(false)
  useEffect(() => {
    if (!quad) {
      setCut(false)
      return
    }
    if (vr && !vr.signal.aborted && probe) vr.cut(cut, probe.world)
  }, [vr, quad, cut, probe?.world])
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
  const saved = useRef<{ world: Probe['world']; index: number }>(undefined)
  function activate(initial: boolean) {
    ui.close()
    ui.setSolo('')
    ui.setActive('axial')
    saved.current = undefined
    setMode('2D')
    choose('调窗')
    setError('')
    setIndex(0)
    setSession(undefined)
    setScene(undefined)
    setProbe(undefined)
    setVR(undefined)
    setProjection('MPR')
    setThickness(32)
    setTF(defaultTF)
    setCut(false)
    update(standard)
    if (initial && !ui.mobile && new URLSearchParams(location.search).get('layout') !== '2d') {
      setMode('MPR + VR')
      choose('定位')
    }
  }
  const [session, setSession] = useState<Stack>()
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (!flat || !rows.length) {
      setSession(undefined)
      return
    }
    const abort = new AbortController()
    setSession(undefined)
    openStack(
      stack.current!,
      rows.map((s) => s.file),
      saved.current?.index ?? Math.min(rows.length - 1, 77),
      (i) => {
        if (!abort.signal.aborted) setIndex(i)
      },
      (message) => {
        if (!abort.signal.aborted) setError(message)
      },
      abort.signal,
    )
      .then((s) => {
        if (!abort.signal.aborted) setSession(s)
      })
      .catch(() => {
        if (!abort.signal.aborted) setError('解码失败，请重新选择文件')
      })
    return () => abort.abort()
  }, [rows, flat, revision])
  useEffect(() => {
    setScene(undefined)
    setProbe(undefined)
    if (flat || !current) return
    setError('')
    setProgress('准备三面重建')
    const abort = new AbortController()
    openVolume(primary.current!, current, abort.signal, setProgress, setProbe)
      .then((v) => {
        if (!abort.signal.aborted) {
          if (saved.current) v.locate(saved.current.world, false)
          setScene(v)
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(e.message)
          choose('调窗')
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
    if (tool === '测量') return
    if (tool === '定位') {
      const events = new AbortController()
      let previous: Probe['world'] | undefined
      if (scene && !flat)
        for (const v of scene.views) {
          v.element.addEventListener(
            'click',
            (e) => {
              if (e.detail > 1) return
              previous = scene.getPoint()
              scene.pick(v, e)
            },
            { signal: events.signal },
          )
          v.element.addEventListener(
            'dblclick',
            () => {
              if (previous) scene.locate(previous, false)
            },
            {
              signal: events.signal,
            },
          )
        }
      return () => {
        events.abort()
      }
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
  }, [session, scene, tool, flat, mode, solo])
  function reset() {
    setProjection('MPR')
    setThickness(32)
    setCut(false)
    setTF(defaultTF)
    update(standard)
    views().forEach((v) => {
      v.resetCamera()
      v.render()
    })
    if (scene && !scene.signal.aborted && probe) scene.locate(probe.world, false)
    if (vr && !vr.signal.aborted) vr.reset()
  }
  function layout(next: Layout) {
    if (mode === next) return
    ui.setSolo('')
    ui.setActive('axial')
    if (next !== '2D' && !current?.step) {
      setError(current?.reason || '请先选择规则序列')
      return
    }
    setError('')
    if (next === '2D') {
      if (probe && current?.step) {
        const n = normal(rows[0].iop)
        const position = dot(n, probe.world)
        const diff = rows.map((s) => Math.abs(dot(n, s.ipp) - position))
        const i = diff.reduce((best, d, i) => (d < diff[best] - 1e-6 ? i : best), 0)
        saved.current = { world: probe.world, index: i }
      }
      if (tool === '定位') choose('调窗')
    } else if (flat && session && !session.signal.aborted) {
      const world = session.view.getCamera().focalPoint!
      if (!saved.current || saved.current.index !== index) saved.current = { world, index }
    }
    setMode(next)
  }
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
        if (ui.mobile && (left || right)) {
          ui.close()
          document
            .querySelector<HTMLButtonElement>(
              left ? '[aria-label="序列栏"]' : '[aria-label="参数栏"]',
            )
            ?.focus()
        } else if (!ruler.drawing && solo) ui.toggle(solo)
        return
      }
      if (
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')
      )
        return
      if (ui.mobile && (left || right)) return
      if (['1', '2', '3'].includes(e.key)) layout(layouts[Number(e.key) - 1])
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  const row = rows[index]
  const region = useRegion(scene, current?.demo === true, probe)
  const calibrated =
    !!row && row.spacing.length === 2 && row.spacing.every((x) => Number.isFinite(x) && x > 0)
  const ruler = useRuler(
    calibrated ? views().filter((v) => v.id !== 'coronal' || projection === 'MPR') : [],
    tool === '测量',
    current,
  )
  return (
    <>
      <Toolbar
        mode={mode}
        tool={tool}
        change={layout}
        choose={choose}
        reset={reset}
        reason={current?.step ? undefined : current?.reason || '请选择规则序列'}
        left={left}
        toggleLeft={ui.toggleLeft}
        right={right}
        toggleRight={ui.toggleRight}
        open={() => input.current?.click()}
      >
        <div className="tools">
          <button
            disabled={!calibrated}
            aria-pressed={tool === '测量'}
            onClick={() => choose('测量')}
          >
            <Ruler />
            测量
          </button>
          <button disabled={!ruler.lines.length} onClick={ruler.undo}>
            <Undo2 />
            撤销
          </button>
        </div>
        <button
          id="segment"
          disabled={!current?.demo || !scene}
          aria-pressed={!!region.region.length}
          title="仅限内置体模 · 使用探针位置作为种子"
          onClick={region.segment}
        >
          <ScanLine />
          分割
        </button>
        <button disabled={!quad || !vr} aria-pressed={cut} onClick={() => setCut(!cut)}>
          <Slice />
          剖切
        </button>
      </Toolbar>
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
      <main>
        {left && (
          <Library
            groups={groups}
            current={current}
            select={select}
            notice={notice}
            load={load}
            closeStudy={closeStudy}
          />
        )}
        <div
          ref={primary}
          id="primary"
          data-layout={mode}
          data-active={ui.active}
          data-solo={solo}
          data-tool={tool}
          onPointerDownCapture={(event) => {
            const id = (event.target as HTMLElement).closest('.pane')?.id
            if (id) ui.setActive(id)
          }}
          onDoubleClick={(event) => {
            if (flat || tool === '测量') return
            const id = (event.target as HTMLElement).closest('.pane')?.id
            if (id) ui.toggle(id)
          }}
        >
          {!current ? (
            <div className="empty">
              {busy ? (
                '正在读取影像'
              ) : (
                <>
                  <strong>尚未载入影像</strong>
                  <button onClick={() => load()}>载入体模</button>
                  <button onClick={() => input.current?.click()}>选择本地 CT</button>
                </>
              )}
            </div>
          ) : flat ? (
            <div className="pane" key={revision} id="stack">
              <div ref={stack} className="canvas" />
              {ruler.paint('stack')}
              {current?.step && <Compass view={session?.view} />}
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
              <Planes
                probe={probe}
                paint={(id) => (
                  <>
                    <ZoomPane id={id} solo={solo} toggle={ui.toggle} />
                    <Compass view={scene && !scene.signal.aborted ? scene.ortho(id) : undefined} />
                    {scene && probe && !(id === 'coronal' && projection !== 'MPR') && (
                      <Mask scene={scene} probe={probe} plane={id} points={region.region} />
                    )}
                    {ruler.paint(id)}
                  </>
                )}
              />
              {quad && (
                <div id="vr" className="pane">
                  <div ref={vrEl} className="canvas" />
                  <ZoomPane id="vr" solo={solo} toggle={ui.toggle} />
                  <div className="caption">体绘制　VR</div>
                  <div className="detail">左键旋转　右键缩放</div>
                </div>
              )}
            </>
          )}
          {error && (
            <p role="alert" onClick={() => setError('')}>
              {error}　×
            </p>
          )}
          {current && !error && !(flat ? session : scene) && (
            <div className="loading">
              <span />
              {flat ? '正在读取影像' : progress || '准备三维视图'}
            </div>
          )}
          {new URLSearchParams(location.search).has('diagnostics') && <Diagnostics />}
        </div>
        {ui.mobile && (left || right) && (
          <button className="scrim" aria-label="关闭抽屉" onClick={ui.close} />
        )}
        {right && (
          <aside id="inspector">
            <div className="panelTitle">
              显示参数 <small>{quad ? '三面 + VR' : mode}</small>
            </div>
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
            {current?.demo && scene && (
              <section id="region">
                <h2>
                  区域生长 <small>六邻域</small>
                </h2>
                <Slider
                  label="阈值"
                  value={region.threshold}
                  onChange={region.change}
                  min={0}
                  max={1600}
                />
                <small>
                  选中 <strong id="count">{region.region.length}</strong> 个体素
                </small>
                {!!region.region.length && (
                  <VolumeResult scene={scene} count={region.region.length} />
                )}
                {region.reason && <p className="reason">{region.reason}</p>}
              </section>
            )}
            {scene && (
              <section>
                <h2>
                  厚层投影 <small>冠状位</small>
                </h2>
                <div className="segments">
                  {(['MPR', 'MIP', 'MinIP'] as const).map((m) => (
                    <button
                      key={m}
                      aria-pressed={m === projection}
                      onClick={() => setProjection(m)}
                    >
                      {m === 'MPR' ? '薄层' : m}
                    </button>
                  ))}
                </div>
                {projection !== 'MPR' && (
                  <Slider
                    label="厚度"
                    min={2}
                    max={80}
                    value={thickness}
                    unit="mm"
                    onChange={setThickness}
                  />
                )}
              </section>
            )}
            {quad && vr && <TransferPanel value={tf} onChange={setTF} />}
            <div className="window">
              <WindowControls value={voi} onChange={update} linked={!flat} />
            </div>
          </aside>
        )}
      </main>
      <footer>
        <strong>
          {!current ? 'DICOM Studio' : current.demo ? '合成体模' : '本地 CT'}　·　仅供教学
        </strong>
        <span className="hint">
          {flat ? '滚轮翻片' : '滚轮移动切面　/　双击放大'}　·　左键{tool}
        </span>
        <span id="status">
          {busy
            ? '正在检查文件…'
            : error ||
              (!current
                ? '已关闭'
                : (flat ? session : scene)
                  ? '已就绪'
                  : flat
                    ? '解码中…'
                    : progress)}
        </span>
        <output id="size">{width && height ? width + ' × ' + height : '等待视口尺寸'}</output>
      </footer>
    </>
  )
}
