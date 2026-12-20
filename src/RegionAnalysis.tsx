import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Box, FileDown } from 'lucide-react'
import { cubicMillimeters } from './grow.ts'
import { describe, regionCSV } from './statistics.ts'
import { downloadFile } from './download.ts'
import type { Scene, Point } from './volume.ts'
import './analysis.css'

function label(n: number) {
  return String(Number(n.toFixed(2)))
}

export function RegionAnalysis({
  scene,
  points,
  hu,
}: {
  scene: Scene
  points: Point[]
  hu: boolean
}) {
  const task = useRef<AbortController | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  useLayoutEffect(() => {
    setBusy(false)
    setStatus('')
    return () => task.current?.abort()
  }, [scene, points])
  const stats = useMemo(() => {
    if (scene.signal.aborted) return
    try {
      return describe(points.map((p) => Number(scene.volume.voxelManager!.getAtIJKPoint(p))))
    } catch {
      return
    }
  }, [points, scene])
  async function saveModel() {
    if (busy || scene.signal.aborted) return
    const controller = new AbortController()
    task.current = controller
    setBusy(true)
    setStatus('')
    try {
      const { makeSurface } = await import('./surface.ts')
      if (controller.signal.aborted || scene.signal.aborted) return
      const { data, triangles } = makeSurface(points, scene.volume)
      downloadFile(new Blob([data], { type: 'model/stl' }), 'region-lps-mm.stl')
      setStatus('已生成 ' + triangles + ' 个三角形')
    } catch {
      if (!controller.signal.aborted && !scene.signal.aborted)
        setStatus('模型生成失败，请检查影像几何或重新加载页面')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  function saveStats() {
    if (!stats || scene.signal.aborted) return
    const volume = cubicMillimeters(points.length, scene.volume.spacing)
    downloadFile(
      new Blob([regionCSV(stats, volume, hu)], { type: 'text/csv;charset=utf-8' }),
      'region-stats.csv',
    )
  }
  const peak = stats && Math.max(...stats.bins)
  return (
    <div id="analysis">
      <h2>
        区域统计 <small>{hu ? 'HU' : '模态值'}</small>
      </h2>
      {stats && peak ? (
        <>
          <div className="region-moments">
            <span>
              均值 <b id="region-mean">{label(stats.mean)}</b>
            </span>
            <span>
              标准差 <b id="region-sd">{label(stats.deviation)}</b>
            </span>
          </div>
          <div
            className="distribution"
            role="img"
            aria-label={`直方图，最小值 ${label(stats.min)}，最大值 ${label(stats.max)}，共 ${stats.count} 个体素`}
          >
            {stats.bins.map((n, i) => (
              <i
                key={i}
                style={{ height: (100 * n) / peak + '%' }}
                title={`第 ${i + 1} 组 · ${n} 个体素`}
              />
            ))}
          </div>
          <small className="region-scale">
            {stats.min === stats.max ? (
              <span>全部为 {label(stats.min)}</span>
            ) : (
              <>
                <span>{label(stats.min)}</span>
                <span>{label(stats.max)}</span>
              </>
            )}
          </small>
        </>
      ) : (
        <small>无法取得完整的体素读数</small>
      )}
      <div className="region-save">
        <button onClick={saveStats} disabled={!stats} title="导出区域统计和直方图">
          <FileDown size={14} />
          统计 CSV
        </button>
        <button onClick={saveModel} disabled={busy}>
          <Box size={14} />
          {busy ? '生成中…' : '导出 STL'}
        </button>
      </div>
      <small>
        体素边界 · LPS 毫米
        <br />
        STL 不记录单位，导入时选 mm。
      </small>
      {status && <small role="status">{status}</small>}
    </div>
  )
}
