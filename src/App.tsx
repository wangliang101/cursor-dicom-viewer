import { useRef, useState, useEffect } from 'react'
import { Layers, PanelLeft, FolderOpen } from 'lucide-react'
import { Sample } from './Sample.tsx'
import { makeSlice } from './phantom.ts'
import { openStack, type Stack } from './engine.ts'
import { useSize } from './useSize.ts'

export function App() {
  const primary = useRef<HTMLDivElement>(null),
    stack = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null)
  const { width, height } = useSize(primary)
  const [left, setLeft] = useState(true)
  const [files, setFiles] = useState(() => [makeSlice(92)])
  const [session, setSession] = useState<Stack>()
  const [index, setIndex] = useState(0)
  const [error, setError] = useState('')
  function read(list: File[]) {
    if (list.length) setFiles([list[0]])
  }
  useEffect(() => {
    let active = true
    let current: Stack | undefined
    setSession(undefined)
    setError('')
    openStack(stack.current!, files, 0, (i) => {
      if (active) setIndex(i)
    })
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
  }, [files])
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
            <button onClick={() => setFiles([makeSlice(92)])}>合成样片</button>
            <Sample />
          </aside>
        )}
        <div ref={primary} id="primary">
          <div className="pane" id="stack">
            <div ref={stack} className="canvas" />
            <div className="caption">CT　原始切片</div>
            <div className="detail">
              {index + 1} / {files.length}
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
