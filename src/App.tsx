import { useRef, useState } from 'react'
import { Layers, PanelLeft, ScanLine } from 'lucide-react'
import { useSize } from './useSize.ts'
export function App() {
  const primary = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(primary)
  const [left, setLeft] = useState(true)
  return (
    <>
      <header>
        <div className="brand">
          <Layers />
          Dicom Studio
        </div>
        <button aria-label="序列栏" aria-pressed={left} onClick={() => setLeft(!left)}>
          <PanelLeft />
          序列栏
        </button>
      </header>
      <main>
        {left && (
          <aside>
            <h2>序列</h2>
            <small>暂无影像</small>
          </aside>
        )}
        <div ref={primary} id="primary">
          <section className="empty">
            <ScanLine size={48} />
            <h1>影像工作台</h1>等待载入 DICOM
          </section>
        </div>
      </main>
      <footer>
        <strong>教学工作台</strong>
        <output id="size">{width && height ? width + ' × ' + height : '等待视口尺寸'}</output>
      </footer>
    </>
  )
}
