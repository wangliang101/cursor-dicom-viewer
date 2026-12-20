import type { Series } from './catalog.ts'
import { Sample } from './Sample.tsx'
import { Thumbnail } from './Thumbnail.tsx'
import { Layers, ArrowDownUp, FileImage, ListRestart, HardDrive, BookOpen, X } from 'lucide-react'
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
            <Thumbnail file={s.rows[Math.floor(s.rows.length / 2)].file} />
            <b>{s.title}</b>
            <small>
              {s.rows.length} 张　·　{s.step ? s.step.toFixed(2) + ' mm' : '仅二维'}
            </small>
          </button>
        ))}
      </div>
      <p className="reason">{current?.reason}</p>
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
