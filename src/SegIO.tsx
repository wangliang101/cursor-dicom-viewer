import { useRef, useState, useLayoutEffect } from 'react'
import { utilities } from '@cornerstonejs/core'
import { wadouri } from '@cornerstonejs/dicom-image-loader'
import { FileDown, FileUp } from 'lucide-react'
import type { Point, Scene } from './volume.ts'
import type { Slice } from './geometry.ts'
import type { SegReply, SegRequest } from './seg.worker.ts'
import { downloadFile } from './download.ts'
import './seg.css'

// 切片进入体数据后可能重新排序。通过注册过的文件找到每个 K 的 SOP，避免猜方向。
function sourceRows(scene: Scene, rows: Slice[]) {
  const byFile = new Map<Blob, Slice>(rows.map((r) => [r.file, r]))
  const ids = scene.volume.imageIds
  if (ids.length !== rows.length) throw Error('源 CT 与体数据切片数量不同')
  return ids.map((id) => {
    const row = byFile.get(wadouri.fileManager.get(Number(id.split(':')[1])))
    if (!row) throw Error('未找到对应的本地 CT 文件')
    const { study, series, frame, sop, rows, cols, iop, ipp, spacing, losslessForSeg } = row
    return { study, series, frame, sop, rows, cols, iop, ipp, spacing, losslessForSeg }
  })
}

export function SegIO({
  scene,
  rows,
  points,
  replace,
  showSlices,
}: {
  scene: Scene
  rows: Slice[]
  points: Point[]
  replace: (next: Point[]) => void
  showSlices: () => void
}) {
  const job = useRef<Worker | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [message, setMessage] = useState<{ points: Point[]; text: string }>()
  const generation = useRef(0)
  function stop() {
    job.current?.terminate()
    job.current = null
  }
  useLayoutEffect(() => {
    setBusy(false)
    setProblem('')
    setMessage((previous) => (previous?.points === points ? previous : undefined))
    return () => {
      generation.current++
      stop()
    }
  }, [scene, points, rows])
  function fail(message: string) {
    stop()
    setBusy(false)
    setProblem(message)
  }
  function run(file?: File) {
    if (job.current || scene.signal.aborted) return
    setMessage(undefined)
    setProblem('')
    try {
      if (file && file.size > 16 * 1024 * 1024) throw Error('SEG 超过 16 MiB')
      const source = sourceRows(scene, rows)
      const worker = new Worker(new URL('./seg.worker.ts', import.meta.url), { type: 'module' })
      job.current = worker
      setBusy(true)
      worker.onerror = () => {
        if (job.current === worker) fail('SEG 组件加载失败，请重新尝试')
      }
      worker.onmessage = ({ data }: MessageEvent<SegReply>) => {
        if (job.current !== worker || scene.signal.aborted) return
        stop()
        setBusy(false)
        if ('error' in data) {
          fail(data.error)
          return
        }
        try {
          if ('bytes' in data) {
            downloadFile(new Blob([data.bytes], { type: 'application/dicom' }), 'region-seg.dcm')
            setMessage({ points, text: '已导出 ' + data.frames + ' 帧' })
          } else {
            replace(data.points)
            setMessage({
              points: data.points,
              text: '已载入 ' + data.frames + ' 帧 · ' + data.points.length + ' 个体素',
            })
          }
        } catch (e) {
          fail(e instanceof Error ? e.message : '无法处理 SEG')
        }
      }
      const request: SegRequest = file
        ? { rows: source, file }
        : { rows: source, points, step: scene.volume.spacing[2] }
      worker.postMessage(request)
    } catch (e) {
      fail(e instanceof Error ? e.message : '无法启动 SEG 组件')
    }
  }
  function locate() {
    if (!points.length || scene.signal.aborted) return
    // 凹形或多块掩膜的质心可能落在背景上。按物理距离寻找最近的前景体素。
    const center = [0, 0, 0]
    for (const p of points) for (let i = 0; i < 3; i++) center[i] += p[i]
    for (let i = 0; i < 3; i++) center[i] /= points.length
    const { spacing, imageData } = scene.volume
    let distance = Infinity
    let target = points[0]
    for (const p of points) {
      let square = 0
      for (let i = 0; i < 3; i++) square += ((p[i] - center[i]) * spacing[i]) ** 2
      if (square < distance) {
        distance = square
        target = p
      }
    }
    showSlices()
    scene.locate(utilities.transformIndexToWorld(imageData!, target) as Point)
  }
  function choose() {
    const current = generation.current
    const input = document.createElement('input')
    input.type = 'file'
    input.onchange = () => {
      const file = input.files?.[0]
      if (file && current === generation.current) run(file)
    }
    input.click()
  }
  return (
    <div id="seg-io">
      <h2>
        DICOM SEG <small>单段二值</small>
      </h2>
      <div className="region-save">
        <button onClick={choose} disabled={busy} title="使用与当前 CT 同一网格的分割文件">
          <FileUp size={14} />
          导入 SEG
        </button>
        <button
          onClick={() => run()}
          disabled={busy || !points.length}
          title="保存当前分割，保留源影像引用"
        >
          <FileDown size={14} />
          导出 SEG
        </button>
      </div>
      {!!points.length && (
        <button className="locate-region" onClick={locate} title="跳到距质心最近的选中体素">
          定位选区
        </button>
      )}
      <small>成功导入后替换选区。文件含源影像 UID，请妥善保管。</small>
      {busy ? (
        <button
          onClick={() => {
            stop()
            setBusy(false)
          }}
        >
          取消处理
        </button>
      ) : problem ? (
        <p className="reason" role="alert">
          {problem}
        </p>
      ) : message?.points === points ? (
        <small role="status">{message.text}</small>
      ) : null}
    </div>
  )
}
