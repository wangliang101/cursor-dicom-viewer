import { useLayoutEffect, useRef, useState } from 'react'
import type { Series } from './catalog.ts'
import { Slider } from './Controls.tsx'
import { Latest } from './latest.ts'
import type { Projection } from './projection.ts'
import type { Probe, Scene } from './volume.ts'
import { petProbe, type PET, type Reference } from './petGrid.ts'
import type { attachPET } from './petDraw.ts'
import './fusion.css'

type Overlay = { scene: Scene; data: PET; example: boolean; attach: typeof attachPET; id: number }
const format = (n: number) => String(Number(n.toPrecision(6)))

function decode(ct: Reference, files: File[] | undefined, signal: AbortSignal): Promise<PET> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./pet.worker.ts', import.meta.url), { type: 'module' })
    function stop() {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    function cancel() {
      stop()
      reject(signal.reason)
    }
    worker.onmessage = ({ data }) => {
      stop()
      if (data.pet) resolve(data.pet)
      else reject(Error(data.error || 'PET 加载失败'))
    }
    worker.onerror = worker.onmessageerror = () => {
      stop()
      reject(Error('PET 解码模块未就绪，请重试'))
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      worker.postMessage({ ct, files })
    } catch (e) {
      stop()
      reject(e)
    }
  })
}

// 控制面板收起时仍保留画面，切换序列或退回二维则释放数据。
export function useFusion(
  scene: Scene | undefined,
  series: Series | undefined,
  probe: Probe | undefined,
  projection: Projection,
  solo: string,
) {
  const [latest] = useState(() => new Latest())
  const generation = useRef(0)
  const [active, setActive] = useState<Overlay>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [opacity, setOpacity] = useState(75)
  const [range, setRange] = useState(90)
  const [cyan, setCyan] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<ReturnType<typeof attachPET>>(undefined)

  function cancel() {
    latest.cancel()
    setBusy(false)
  }
  function close() {
    cancel()
    setActive(undefined)
    setError('')
  }
  useLayoutEffect(() => {
    close()
    return () => latest.cancel()
  }, [scene, series, latest])

  const loaded = active && active.scene === scene && !scene?.signal.aborted ? active : undefined
  useLayoutEffect(() => {
    if (!loaded || !canvas.current || loaded.scene.signal.aborted) return
    function failed() {
      setActive(undefined)
      setError('PET 渲染中断，已关闭叠加，请重新载入')
    }
    try {
      const layer = loaded.attach(loaded.scene, canvas.current, loaded.data, failed)
      draw.current = layer
      return () => {
        layer.detach()
        draw.current = undefined
      }
    } catch (e) {
      setActive(undefined)
      setError(e instanceof Error ? e.message : 'PET 叠加失败')
    }
  }, [loaded])
  useLayoutEffect(() => {
    draw.current?.update({ range, cyan, slab: projection !== 'MPR', solo })
  }, [loaded, range, cyan, projection, solo])

  if (!scene || scene.signal.aborted || !series?.step || !probe) return {}
  const data = loaded?.data
  const value = data && petProbe(data, probe.world)
  function open(files?: File[]) {
    if (!series?.step || !scene || scene.signal.aborted || (!files && !series.demo)) return
    const { study, frame, series: id, rows, cols, ipp, iop, spacing } = series.rows[0]
    const ct = {
      study,
      frame,
      series: id,
      rows,
      cols,
      ipp,
      iop,
      spacing,
      step: series.step,
      count: series.rows.length,
    }
    setBusy(true)
    setError('')
    void latest.run(
      async (signal) => {
        const { attachPET } = await import('./petDraw.ts')
        const pet = await decode(ct, files, signal)
        return { scene, data: pet, example: !files, attach: attachPET, id: ++generation.current }
      },
      (overlay) => {
        if (scene.signal.aborted) return
        setActive(overlay)
        setBusy(false)
        setOpacity(75)
        setRange(90)
        setCyan(false)
        if (!files) scene.locate([-45, -12, 24])
      },
      (e) => {
        setBusy(false)
        setError(e instanceof Error ? e.message : 'PET 文件无法读取')
      },
    )
  }
  function choose() {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.onchange = () => {
      if (scene?.signal.aborted || !input.files?.length) return
      if (input.files.length > 512) setError('PET 序列最多 512 张切片')
      else open(Array.from(input.files))
    }
    input.click()
  }
  return {
    layer: loaded && (
      <canvas
        key={loaded.id}
        ref={canvas}
        id="pet-layer"
        aria-hidden="true"
        data-source={loaded.example ? 'demo' : 'local'}
        style={{ opacity: opacity / 100 }}
      />
    ),
    panel: (
      <section id="fusion" aria-label="PET 与 CT 融合">
        <h2>
          PET / CT 融合 <small>{loaded?.example ? '合成 PET' : data ? '本地 PET' : '薄层'}</small>
        </h2>
        <div className="pet-actions">
          {series.demo && (
            <button onClick={() => open()} disabled={busy}>
              融合示例
            </button>
          )}
          <button onClick={choose} disabled={busy}>
            载入 PET
          </button>
        </div>
        {busy && (
          <button className="pet-stop" onClick={cancel}>
            取消 PET 读取
          </button>
        )}
        {error && (
          <p role="status">
            {error}
            {data && '。仍显示上一组 PET。'}
          </p>
        )}
        {data ? (
          <>
            <div className="pet-probe">
              <small>交点 PET</small>
              <output id="pet-value">
                {value === undefined ? '视野外' : format(value) + ' ' + data.unit}
              </output>
            </div>
            <div className="pet-scale" data-cyan={cyan} />
            <div className="pet-legend">
              <small>0</small>
              <small>
                {format((data.peak * range) / 100)} {data.unit}
              </small>
            </div>
            <Slider
              label="不透明度"
              min={0}
              max={90}
              unit="%"
              value={opacity}
              onChange={setOpacity}
            />
            <Slider label="色标上限" min={5} max={100} unit="%" value={range} onChange={setRange} />
            <div className="pet-actions">
              <button aria-pressed={!cyan} onClick={() => setCyan(false)}>
                热金
              </button>
              <button aria-pressed={cyan} onClick={() => setCyan(true)}>
                青蓝
              </button>
              <button onClick={close}>关闭融合</button>
            </div>
            <small>
              {data.size.join(' × ')} · 峰值 {format(data.peak)} {data.unit}
              <br />
              {projection === 'MPR' ? '仅融合三窗薄层。' : '冠状位厚层暂停融合。'}VR 仅显示 CT。
            </small>
          </>
        ) : (
          <small>先打开 CT，再选同一检查、同一参考系的未压缩 PET 切片。仅供教学。</small>
        )}
      </section>
    ),
  }
}
