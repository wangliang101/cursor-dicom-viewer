import { useEffect, useRef } from 'react'
import type { Series } from './catalog.ts'
import { Sample } from './Sample.tsx'
import { Thumbnail } from './Thumbnail.tsx'
import { Layers, ArrowDownUp, FileImage, ListRestart, HardDrive, BookOpen, X } from 'lucide-react'
// 直接从标量视图采样，避免缩略图再次读取或解压整个文件。
function NiftiThumbnail({ series }: { series: Series }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const { cols, rows, spacing, nifti } = series.rows[Math.floor(series.rows.length / 2)]
    const { width, center } = series.nifti!.window
    const ratio = (cols * spacing[1]) / (rows * spacing[0])
    const w = (canvas.width = Math.max(1, Math.round(160 * Math.min(1, ratio))))
    const h = (canvas.height = Math.max(1, Math.round(160 * Math.min(1, 1 / ratio))))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const img = ctx.createImageData(w, h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = Math.floor(((x + 0.5) * cols) / w),
          j = Math.floor(((y + 0.5) * rows) / h)
        const v = 255 * ((nifti!.pixels[j * cols + i] - center) / width + 0.5)
        img.data.set([v, v, v, 255], 4 * (y * w + x))
      }
    ctx.putImageData(img, 0, 0)
  }, [series])
  return (
    <div className="thumb">
      <canvas ref={ref} />
      <span>NIfTI</span>
    </div>
  )
}
const spaces = ['', '扫描仪', '配准', 'Talairach', 'MNI 152', '模板']
export function Library({
  groups,
  current,
  select,
  notice,
  load,
  closeStudy,
}: {
  groups: Series[]
  current?: Series
  select: (s: Series) => void
  closeStudy: () => void
  notice: string
  load: (single: boolean, numeric?: boolean) => void
}) {
  return (
    <aside id="library">
      <h2>
        <Layers size={16} />
        影像序列 <small>{groups.length}</small>
        <button aria-label="关闭序列" title="关闭全部序列" onClick={closeStudy}>
          <X size={14} />
        </button>
      </h2>
      <div className="source">
        <HardDrive size={15} />
        {!current ? '尚未载入' : current.demo ? '内置教学数据' : '本地文件'}
      </div>
      <small id="notice" role="status">
        {notice}
      </small>
      <div className="cases">
        {groups.map((s, i) => (
          <button
            className="case"
            key={i}
            onClick={() => select(s)}
            aria-pressed={current === s}
            title={s.title}
          >
            {s.nifti ? (
              <NiftiThumbnail series={s} />
            ) : (
              <Thumbnail file={s.rows[Math.floor(s.rows.length / 2)].file} />
            )}
            <b>{s.title}</b>
            <small>
              {s.rows.length} 张　·　{s.step ? s.step.toFixed(2) + ' mm' : '仅二维'}
            </small>
          </button>
        ))}
      </div>
      {current?.nifti ? (
        <small id="nifti-info">
          {current.nifti.form} · {spaces[current.nifti.code]} · RAS → LPS
          <br />
          {current.nifti.reverse ? '已反转 K 轴' : '原 K 轴'} · 强度单位未定
        </small>
      ) : (
        <p className="reason">{current?.reason}</p>
      )}
      <div className="source">
        <BookOpen size={15} />
        排序实验
      </div>
      <button id="physical" onClick={() => load(false)}>
        <ListRestart />
        按物理位置
      </button>
      <button id="numeric" onClick={() => load(false, true)}>
        <ArrowDownUp />
        按实例号（反例）
      </button>
      <button onClick={() => load(true)}>
        <FileImage />
        合成样片
      </button>
      <div className="local">
        <Sample />
        <small>文件仅在本机处理</small>
      </div>
    </aside>
  )
}
