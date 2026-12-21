import { useRef, useState, useEffect } from 'react'
import { Layers, PanelLeft, FolderOpen } from 'lucide-react'
import { Sample } from './Sample.tsx'
import { header, order, normal, dot, type Slice } from './geometry.ts'
import { makeSlice, makeSeries } from './phantom.ts'
import { openStack, type Stack } from './engine.ts'
import { useSize } from './useSize.ts'

export function App() {
  const primary = useRef<HTMLDivElement>(null),
    stack = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null)
  const { width, height } = useSize(primary)
  const [left, setLeft] = useState(true)
  const [rows, setRows] = useState<Slice[]>([])
  const [session, setSession] = useState<Stack>()
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  async function read(list: File[], physical = true) {
    if (!list.length) return
    try {
      const slices = await Promise.all(list.map(header))
      setRows(
        physical && slices.length >= 3
          ? order(slices).slices
          : slices.sort((a, b) => (a.instance ?? 0) - (b.instance ?? 0)),
      )
    } catch {
      setError('解码失败，请重新选择文件')
    }
  }
  useEffect(() => {
    void read(makeSeries())
  }, [])
  useEffect(() => {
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
  }, [rows])
  const row = rows[index]
  const delta =
    index && row
      ? (dot(row.ipp, normal(row.iop)) - dot(rows[index - 1].ipp, normal(row.iop))).toFixed(1)
      : '—'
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
          onChange={(e) => {
            read(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        <button aria-label="序列栏" aria-pressed={left} onClick={() => setLeft(!left)}>
          <PanelLeft />
        </button>
      </header>
      <main>
        {left && (
          <aside>
            <h2>序列</h2>
            <button onClick={() => read([makeSlice(92)])}>合成样片</button>
            <button id="physical" onClick={() => read(makeSeries())}>
              按物理位置
            </button>
            <button id="numeric" onClick={() => read(makeSeries(), false)}>
              按实例号（反例）
            </button>
            <Sample />
          </aside>
        )}
        <div ref={primary} id="primary">
          <div className="pane" id="stack">
            <div ref={stack} className="canvas" />
            <div className="caption">CT　原始切片</div>
            <div className="detail">
              <span id="position">
                第 {index + 1} / {rows.length} 张　实例号 {row?.instance}　Δ {delta} mm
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
          {error && <p role="alert">{error}</p>}
        </div>
      </main>
      <footer>
        <strong>仅供教学</strong>
        <span id="status">{error || (session ? '已就绪' : '解码中…')}</span>
        <output id="size">{width && height ? width + ' × ' + height : '等待视口尺寸'}</output>
      </footer>
    </>
  )
}
