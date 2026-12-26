import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { utilities } from '@cornerstonejs/core'
import type { Scene, Point, Plane } from './volume.ts'
import type { MouseTool } from './tools.ts'
import { sectionAxis } from './grow.ts'
import { drawing, applyStroke, drawDisk, inside, crop, type Drawing } from './editing.ts'
import { Slider } from './Controls.tsx'
import './editor.css'

export function useEditor(
  scene: Scene | undefined,
  points: Point[],
  replace: (p: Point[]) => void,
  tool: MouseTool,
  pick: (t: MouseTool) => void,
) {
  const [radius, setRadius] = useState(2)
  const [background, setBackground] = useState<Point>()
  const [status, tell] = useState('')
  const [busy, setBusy] = useState(false)
  const worker = useRef<Worker | null>(null)
  const history = useRef({ points, undo: [] as Point[][], redo: [] as Point[][] })
  function stop() {
    worker.current?.terminate()
    worker.current = null
    setBusy(false)
  }
  useLayoutEffect(() => {
    setBackground(undefined)
    tell('')
    history.current = { points, undo: [], redo: [] }
    setBusy(false)
    return () => {
      worker.current?.terminate()
      worker.current = null
    }
  }, [scene])
  useLayoutEffect(() => {
    if (history.current.points !== points) {
      history.current = { points, undo: [], redo: [] }
      stop()
      tell('')
    }
  }, [points])
  function commit(
    next: Point[],
    message: string,
    operation: 'undo' | 'redo' | 'change' = 'change',
  ) {
    if (!scene || scene.signal.aborted || points === next) return
    const h = history.current
    try {
      replace(next)
      if (operation === 'undo') {
        h.undo.pop()
        h.redo.push(points)
      } else {
        if (operation === 'redo') h.redo.pop()
        else h.redo = []
        h.undo.push(points)
        if (h.undo.length > 10) h.undo.shift()
      }
      h.points = next
      tell(message + ' · ' + next.length + ' 个体素')
    } catch (err) {
      tell((err as Error).message)
    }
  }
  function start() {
    if (!scene || scene.signal.aborted || worker.current) return
    try {
      if (drawing(tool)) pick('定位')
      const { volume: v } = scene
      const sample = crop(
        scene.sample().ijk,
        v.dimensions,
        v.spacing,
        (p) => Number(v.voxelManager!.getAtIJKPoint(p)),
        background,
      )
      const task = new Worker(new URL('./compete.worker.ts', import.meta.url), { type: 'module' })
      worker.current = task
      setBusy(true)
      tell('正在计算局部三维区域…')
      task.onerror = (e) => {
        e.preventDefault()
        if (worker.current !== task) return
        stop()
        tell('计算未完成，原选区已保留')
      }
      task.onmessage = ({ data }) => {
        if (worker.current !== task || scene.signal.aborted) return
        stop()
        if (data.error) return tell(data.error)
        commit(data.points, 'GrowCut 收敛 ' + data.turn + ' 轮')
      }
      task.postMessage(sample, [sample.values.buffer])
    } catch (err) {
      stop()
      tell((err as Error).message)
    }
  }
  function finish(path: Point[], axis: number) {
    if (!scene || scene.signal.aborted || !drawing(tool) || busy) return
    if (tool === '背景点') {
      const q = path[path.length - 1]
      setBackground(q)
      pick('定位')
      tell('已设置背景点')
      return
    }
    const { dimensions, spacing } = scene.volume
    try {
      const disk = drawDisk(path, axis, radius, dimensions, spacing)
      const next = applyStroke(points, disk, dimensions, tool === '橡皮')
      if (next === points) tell('这一笔没有改变选区')
      else commit(next, tool === '画笔' ? '已添加' : '已擦除')
    } catch (err) {
      tell((err as Error).message)
    }
  }
  const undo = history.current.undo.at(-1),
    redo = history.current.redo.at(-1)
  return {
    panel: (
      <div id="editor">
        <h2>
          修整分割 <small>三维选区</small>
        </h2>
        <div className="edit-grid">
          {(['画笔', '橡皮'] as Drawing[]).map((t) => (
            <button
              key={t}
              aria-pressed={tool === t}
              disabled={busy}
              onClick={() => pick(tool === t ? '定位' : t)}
            >
              {t}
            </button>
          ))}
          <button
            disabled={!undo || busy || history.current.points !== points}
            onClick={() => undo && commit(undo, '已撤销', 'undo')}
          >
            撤销笔画
          </button>
          <button
            disabled={!redo || busy || history.current.points !== points}
            onClick={() => redo && commit(redo, '已重做', 'redo')}
          >
            重做笔画
          </button>
        </div>
        <Slider label="笔刷半径" min={1} max={8} value={radius} unit="mm" onChange={setRadius} />
        {drawing(tool) && (
          <small>
            在正交薄层上{tool === '背景点' ? '点选背景' : '拖动，松手提交'}。按 Esc 退出。
          </small>
        )}
        <div className="gc-title">局部 GrowCut</div>
        <small>十字交点为前景，局部框边界为背景。运行后替换选区，可撤销。</small>
        <div className="edit-grid">
          <button
            aria-pressed={tool === '背景点'}
            disabled={busy}
            onClick={() => pick(tool === '背景点' ? '定位' : '背景点')}
          >
            点选背景
          </button>
          {busy ? (
            <button
              onClick={() => {
                stop()
                tell('已取消计算')
              }}
            >
              取消计算
            </button>
          ) : (
            <button className="grow-start" onClick={start}>
              运行 GrowCut
            </button>
          )}
        </div>
        {background && (
          <button
            className="drop-seed"
            disabled={busy}
            onClick={() => {
              setBackground(undefined)
              tell('')
            }}
          >
            清除背景 · {background.join(' / ')}
          </button>
        )}
        {status && <small role="status">{status}</small>}
      </div>
    ),
    paint: (id: Plane, thick: boolean) =>
      scene && drawing(tool) && !busy ? (
        <Stroke
          key={tool + id + radius + thick}
          {...{ id, scene, tool, radius, finish, tell, thick }}
        />
      ) : null,
  }
}

function Stroke({
  scene,
  id,
  radius,
  finish,
  tell,
  tool,
  thick,
}: {
  scene: Scene
  id: Plane
  radius: number
  tool: Drawing
  thick: boolean
  finish: (path: Point[], axis: number) => void
  tell: (s: string) => void
}) {
  const el = useRef<HTMLCanvasElement>(null)
  const job = useRef<{
    axis: number
    path: Point[]
    pointer: number
    start: Point
    from: number[]
  } | null>(null)
  function reset() {
    const canvas = el.current
    const pointer = job.current?.pointer
    job.current = null
    if (!canvas) return
    if (pointer !== undefined && canvas.hasPointerCapture(pointer))
      canvas.releasePointerCapture(pointer)
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
  }
  useEffect(() => {
    const events = new AbortController()
    for (const name of ['blur', 'resize', 'visibilitychange'])
      window.addEventListener(name, reset, { signal: events.signal })
    scene
      .ortho(id)
      .element.addEventListener('CORNERSTONE_CAMERA_MODIFIED', reset, { signal: events.signal })
    return () => events.abort()
  }, [scene, id])
  function track(e: React.PointerEvent<HTMLCanvasElement>, down: boolean) {
    if (scene.signal.aborted || !e.isPrimary || (!down && job.current?.pointer !== e.pointerId))
      return
    const v = scene.ortho(id),
      grid = scene.volume
    const axis = sectionAxis(v.getCamera().viewPlaneNormal!, grid.direction)
    if (thick || axis === undefined) {
      reset()
      tell(thick ? '请先切回薄层' : '斜位请先回正后再绘制')
      return
    }
    const canvas = e.currentTarget,
      rect = canvas.getBoundingClientRect()
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top
    const world = v.canvasToWorld([x, y])
    const p = utilities.transformWorldToIndex(grid.imageData, world) as Point
    if (x < 0 || x >= rect.width || y < 0 || y >= rect.height || !inside(p, grid.dimensions)) {
      reset()
      tell('笔画超出影像，已取消')
      return
    }
    if (down) {
      canvas.setPointerCapture(e.pointerId)
      canvas.width = canvas.clientWidth
      canvas.height = canvas.clientHeight
      job.current = { axis, path: [], pointer: e.pointerId, start: p, from: [x, y] }
    }
    const draft = job.current!
    if (draft.axis !== axis || draft.start[axis] !== p[axis] || draft.path.length >= 4096) {
      reset()
      tell('切面改变或笔画过长，已取消')
      return
    }
    const g = canvas.getContext('2d')!
    g.lineCap = 'round'
    g.strokeStyle = tool === '画笔' ? '#25e7c8' : tool === '橡皮' ? '#ff936c' : '#fbdd64'
    const one = v.canvasToWorld([x + 1, y])
    const perPixel = Math.hypot(...world.map((q, j) => q - one[j]))
    g.lineWidth = tool === '背景点' ? 8 : Math.max(1, (2 * radius) / perPixel)
    g.beginPath()
    g.moveTo(draft.from[0], draft.from[1])
    g.lineTo(x + 0.001, y)
    g.stroke()
    draft.from = [x, y]
    const last = draft.path.at(-1)
    if (!last || p.some((n, i) => n !== last[i])) draft.path.push(p)
  }
  return (
    <canvas
      ref={el}
      className="stroke"
      aria-label={id + ' ' + tool}
      onPointerDown={(e) => {
        if (!job.current && e.button === 0 && e.buttons === 1) track(e, true)
      }}
      onPointerMove={(e) => {
        if (!job.current) return
        if (e.buttons !== 1) return reset()
        track(e, false)
      }}
      onPointerUp={(e) => {
        if (e.pointerId !== job.current?.pointer) return
        track(e, false)
        const draft = job.current
        reset()
        if (draft && e.button === 0 && draft.path.length) finish(draft.path, draft.axis)
      }}
      onPointerCancel={reset}
      onLostPointerCapture={reset}
    />
  )
}
