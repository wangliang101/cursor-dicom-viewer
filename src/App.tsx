import { useFusion } from './Fusion.tsx'
import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import { Toolbar, layouts, type Layout } from './Toolbar.tsx'
import { dot, normal } from './geometry.ts'
import { Library } from './Library.tsx'
import { delta, type Series } from './catalog.ts'
import { Importer } from './Importer.tsx'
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
import { useEditor } from './Editor.tsx'
import { drawing } from './editing.ts'
import { useRegion } from './useRegion.ts'
import { SegIO } from './SegIO.tsx'
import { RegionAnalysis } from './RegionAnalysis.tsx'
import { RegionNotice } from './RegionNotice.tsx'
import { Slice, Ruler, Undo2, ScanLine } from 'lucide-react'
import { Mask, VolumeResult } from './Mask.tsx'
import { Compass, ZoomPane } from './chrome.tsx'
import { useWorkspace } from './useWorkspace.ts'
const EMPTY: Series['rows'] = []
export function App() {
  const primary = useRef<HTMLDivElement>(null),
    stack = useRef<HTMLDivElement>(null),
    importer = useRef<HTMLDialogElement>(null)
  const { width, height } = useSize(primary)
  const ui = useWorkspace()
  const { left, right, solo } = ui
  const [error, setError] = useState('')
  const {
    groups,
    current,
    notice,
    read,
    select,
    load,
    closeStudy,
    busy,
    checking,
    cancelRead,
    revision,
  } = useStudy(activate, setError)
  const scalar = current?.nifti?.window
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
    utilities.applyPreset(vr.actor, transfer(tf, scalar))
    vr.view.render()
  }, [vr, tf, scalar])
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
    if (vr && !vr.signal.aborted && probe) vr.cut(cut, probe.world, probe.normals.coronal)
  }, [vr, quad, cut, probe])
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
          ui.setSolo('')
          ui.setActive('axial')
          setMode('MPR')
        }
      })
    return () => controller.abort()
  }, [quad, scene])
  const flat = mode === '2D'
  const saved = useRef<{ world: Probe['world']; index: number; fromStack?: boolean }>(undefined)
  function activate(initial: boolean, nifti?: Series['nifti']) {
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
    update(nifti?.window ?? standard)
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
      rows,
      saved.current?.index ??
        (scalar ? Math.floor(rows.length / 2) : Math.min(rows.length - 1, 77)),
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
          if (saved.current) v.locate(saved.current.world, saved.current.fromStack)
          setScene(v)
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(e.message)
          ui.setSolo('')
          ui.setActive('axial')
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
    setWindow(views(), voi, !!scalar)
  }, [session, scene, voi, index])
  useLayoutEffect(() => {
    if (!flat && scene && !scene.signal.aborted) scene.selectTool(tool)
    if (tool === '测量' || tool === '定位' || (!flat && tool !== '调窗')) return
    const remove = views().map((v) =>
      bindNavigation(
        v,
        tool,
        () => last.current,
        update,
        () => scene?.project(),
        scalar,
      ),
    )
    return () => remove.forEach((f) => f())
  }, [session, scene, tool, flat, mode, solo])
  function reset() {
    region.dismiss()
    const anchor = scene && !scene.signal.aborted ? scene.sample().world : undefined
    setProjection('MPR')
    setThickness(32)
    setCut(false)
    setTF(defaultTF)
    update(scalar ?? standard)
    views().forEach((v) => {
      v.resetCamera()
      v.render()
    })
    if (scene && !scene.signal.aborted && anchor) {
      scene.standardPlanes()
      scene.locate(anchor)
    }
    if (vr && !vr.signal.aborted) vr.reset()
  }
  function layout(next: Layout) {
    region.dismiss()
    if (mode === next) {
      if (solo) ui.toggle(solo)
      return
    }
    ui.setSolo('')
    if (flat || next === '2D' || ui.active === 'vr') ui.setActive('axial')
    if (next !== '2D' && !current?.step) {
      setError(current?.reason || '请先选择规则序列')
      return
    }
    setError('')
    if (next === '2D') {
      if (scene && !scene.signal.aborted && current?.step) {
        const { world } = scene.sample()
        const n = normal(rows[0].iop)
        const position = dot(n, world)
        const diff = rows.map((s) => Math.abs(dot(n, s.ipp) - position))
        const i = diff.reduce((best, d, i) => (d < diff[best] - 1e-6 ? i : best), 0)
        saved.current = { world, index: i }
      }
      if (tool === '定位' || drawing(tool)) choose('调窗')
    } else if (flat && session && !session.signal.aborted) {
      if (tool === '调窗') choose('定位')
      const world = session.view.getCamera().focalPoint!
      if (!saved.current || saved.current.index !== index)
        saved.current = { world, index, fromStack: true }
    }
    setMode(next)
  }
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (importer.current?.open) return
      if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
        if (drawing(tool)) choose('定位')
        else if (region.reason) region.dismiss()
        else if (ui.mobile && (left || right)) {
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
  const fusion = useFusion(
    flat || current?.nifti ? undefined : scene,
    current?.nifti ? undefined : current,
    probe,
    projection,
    solo,
  )
  const region = useRegion(
    scene,
    current?.demo === true,
    probe,
    scalar ? scalar.center + scalar.width * 0.3 : undefined,
  )
  const ready = views().length > 0
  const canSegment = !flat && ready && !!probe
  const segmentHint = !canSegment
    ? current?.reason || (flat ? '请在规则序列的 MPR 或 MPR + VR 中分割' : '等待三面重建完成')
    : region.region.length
      ? '清除分割掩膜，保留当前工具'
      : '以当前交点为种子 · 阈值 ' + region.threshold + ' · 再次点击清除'
  function showSlices() {
    if (solo === 'vr') ui.toggle('vr')
    if (ui.active === 'vr') ui.setActive('axial')
  }
  function selectMouse(next: MouseTool) {
    region.dismiss()
    showSlices()
    choose(next)
  }
  const editor = useEditor(scene, region.region, region.replace, tool, (t) => {
    selectMouse(t)
    if (drawing(t)) ui.close()
  })
  const calibrated =
    !!row && row.spacing.length === 2 && row.spacing.every((x) => Number.isFinite(x) && x > 0)
  const ruler = useRuler(
    calibrated ? views().filter((v) => v.id !== 'coronal' || projection === 'MPR') : [],
    tool === '测量',
    current,
    mode,
    solo,
  )
  return (
    <>
      <Toolbar
        mode={mode}
        tool={tool}
        change={layout}
        ready={ready}
        choose={selectMouse}
        reset={reset}
        reason={current?.step ? undefined : current?.reason || '请选择规则序列'}
        left={left}
        toggleLeft={ui.toggleLeft}
        right={right}
        toggleRight={ui.toggleRight}
        open={() => importer.current?.showModal()}
      >
        <div className="tools">
          <button
            data-mouse="测量"
            title={calibrated ? '拖动画线 · Esc 取消 · 仅限薄层' : '测量需要有效的像素间距'}
            disabled={!ready || !calibrated}
            aria-pressed={tool === '测量'}
            onClick={() => selectMouse('测量')}
          >
            <Ruler />
            测量
          </button>
          <button disabled={!ruler.canUndo} title="撤销当前可见的最后一条测量" onClick={ruler.undo}>
            <Undo2 />
            撤销
          </button>
        </div>
        <div className="tools effects" role="group" aria-label="显示与分割">
          <button
            id="segment"
            aria-label="分割"
            aria-description={segmentHint}
            disabled={!canSegment}
            aria-pressed={!!region.region.length}
            title={segmentHint}
            onClick={() => {
              if (!region.region.length) showSlices()
              region.segment()
            }}
          >
            <ScanLine />
            分割
          </button>
          <button
            disabled={!quad || !vr || vr.signal.aborted}
            aria-pressed={cut}
            title={quad ? 'VR 剖切 · 跟随冠状面位置和方向' : '请切到 MPR + VR 使用剖切'}
            onClick={() => {
              region.dismiss()
              if (solo && solo !== 'vr') ui.toggle(solo)
              setCut(!cut)
            }}
          >
            <Slice />
            剖切
          </button>
        </div>
      </Toolbar>
      <Importer dialog={importer} read={read} checking={checking} cancel={cancelRead} />
      <main>
        {canSegment && (
          <RegionNotice region={region} demo={!!current?.demo} settings={ui.revealRegion} />
        )}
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
            if (region.feedback) region.dismiss()
            const id = (event.target as HTMLElement).closest('.pane')?.id
            if (id) ui.setActive(id)
          }}
          onDoubleClick={(event) => {
            const id = (event.target as HTMLElement).closest('.pane')?.id
            if (
              flat ||
              ((tool === '测量' || drawing(tool)) && id !== 'vr') ||
              (event.target as HTMLElement).closest('button')
            )
              return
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
                  <button onClick={() => importer.current?.showModal()}>选择本地影像</button>
                </>
              )}
            </div>
          ) : flat ? (
            <div className="pane" key={revision} id="stack">
              <div ref={stack} className="canvas" />
              {ruler.paint('stack')}
              {current?.step && <Compass view={session?.view} />}
              <div className="caption">{scalar ? 'NIfTI' : 'CT'}　原始切片</div>
              <div className="detail">
                <span id="position">
                  {`第 ${index + 1} / ${rows.length} 张　${scalar ? '原始 k' : '实例号'} ${row?.instance}　Δ ${delta(rows, index)} mm`}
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
                    {id === 'coronal' &&
                      projection !== 'MPR' &&
                      (tool === '测量' || drawing(tool) || region.region.length > 0) && (
                        <button className="restore-slice" onClick={() => setProjection('MPR')}>
                          {tool === '测量'
                            ? '切回薄层测量'
                            : drawing(tool)
                              ? '切回薄层绘制'
                              : '切回薄层看分割'}
                        </button>
                      )}
                    {ruler.paint(id)}
                    {editor.paint(id, id === 'coronal' && projection !== 'MPR')}
                  </>
                )}
              />
              {fusion.layer}
              {quad && (
                <div id="vr" className="pane">
                  <div ref={vrEl} className="canvas" />
                  <ZoomPane id="vr" solo={solo} toggle={ui.toggle} />
                  <div className="caption">体绘制　VR</div>
                  <div className="detail">{cut ? '剖切跟随 COR　' : ''}左键旋转　右键缩放</div>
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
                active={ui.active}
                enable={tool === '定位' ? undefined : () => selectMouse('定位')}
                restore={scene.standardPlanes}
                marker={current?.demo ? () => scene.locate([-45, -12, 24]) : undefined}
              />
            )}
            {fusion.panel}
            {scene && (
              <section id="region">
                <h2>
                  区域生长 <small>六邻域</small>
                </h2>
                <Slider
                  label="阈值"
                  value={region.threshold}
                  onChange={region.change}
                  continuous={!!scalar}
                  min={scalar ? scalar.center - scalar.width / 2 : current?.demo ? 0 : -1024}
                  max={scalar ? scalar.center + scalar.width / 2 : current?.demo ? 1600 : 3071}
                />
                <small>
                  选中 <strong id="count">{region.region.length}</strong> 个体素
                </small>
                {!!region.region.length && (
                  <>
                    <VolumeResult scene={scene} count={region.region.length} />
                    <RegionAnalysis
                      scene={scene}
                      points={region.region}
                      hu={rows.every((row) => row.rescaleType === 'HU')}
                    />
                  </>
                )}
                {!current?.nifti && (
                  <SegIO
                    scene={scene}
                    rows={rows}
                    points={region.region}
                    replace={region.replace}
                    showSlices={showSlices}
                  />
                )}
                {editor.panel}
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
            {quad &&
              vr &&
              (scalar ? (
                <section>
                  <h2>体绘制 · 相对强度</h2>
                  <Slider
                    label="不透明度起点"
                    min={1}
                    max={92}
                    unit="%"
                    value={Math.round(((tf.threshold + 1024) * 100) / 4095)}
                    onChange={(n) => setTF({ ...tf, threshold: (n * 4095) / 100 - 1024 })}
                  />
                </section>
              ) : (
                <TransferPanel value={tf} onChange={setTF} />
              ))}
            <div className="window">
              <WindowControls scalar={scalar} value={voi} onChange={update} linked={!flat} />
            </div>
          </aside>
        )}
      </main>
      <footer>
        <strong>
          {!current
            ? 'DICOM Studio'
            : current.demo
              ? '合成体模'
              : scalar
                ? '本地 NIfTI'
                : '本地 CT'}
          　·　仅供教学
        </strong>
        <span className="hint">
          {flat ? '滚轮翻片' : '滚轮翻片　/　双击放大'}　·　左键{tool}
        </span>
        <span id="status">
          {busy
            ? '正在检查文件…'
            : error ||
              (!current
                ? '已关闭'
                : (flat ? session : scene)
                  ? quad && !vr
                    ? '正在加载 VR…'
                    : '已就绪'
                  : flat
                    ? '解码中…'
                    : progress)}
        </span>
        <output id="size">{width && height ? width + ' × ' + height : '等待视口尺寸'}</output>
      </footer>
    </>
  )
}
