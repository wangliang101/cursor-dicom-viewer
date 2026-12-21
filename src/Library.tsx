import type { Series } from './catalog.ts'
import { Sample } from './Sample.tsx'
export function Library({
  groups,
  current,
  select,
  notice,
  load,
}: {
  groups: Series[]
  current?: Series
  select: (s: Series) => void
  notice: string
  load: (single: boolean, numeric?: boolean) => void
}) {
  return (
    <aside id="library">
      <h2>序列　{groups.length}</h2>
      <div className="cases">
        {groups.map((s, i) => (
          <button className="case" key={i} onClick={() => select(s)} aria-pressed={current === s}>
            <b>{s.title}</b>
            <small>
              {s.rows.length} 张 · {s.step ? s.step.toFixed(2) + ' mm' : '仅二维'}
            </small>
          </button>
        ))}
      </div>
      <small id="notice">{notice}</small>
      <p className="reason">{current?.reason}</p>
      <button id="physical" onClick={() => load(false)}>
        按物理位置
      </button>
      <button id="numeric" onClick={() => load(false, true)}>
        按实例号（反例）
      </button>
      <button onClick={() => load(true)}>合成样片</button>
      <Sample />
    </aside>
  )
}
