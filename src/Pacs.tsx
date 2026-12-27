import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Database, Search } from 'lucide-react'
import { dicomweb, type RemoteSeries, type Study } from './dicomweb.ts'
import './pacs.css'

export default function Pacs({
  back,
  submit,
}: {
  back: () => void
  submit: (files: File[]) => void
}) {
  const [root, setRoot] = useState('')
  const [day, setDay] = useState('')
  const [mock, example] = useState(false)
  const token = useRef<HTMLInputElement>(null)
  const [studies, setStudies] = useState<Study[]>([])
  const [selected, select] = useState<Study>()
  const [series, setSeries] = useState<RemoteSeries[]>([])
  const [error, warn] = useState('')
  const [progress, report] = useState('')
  const running = useRef<AbortController | null>(null)
  const busy = !!progress
  function cancel() {
    running.current?.abort()
    running.current = null
    report('')
  }
  useLayoutEffect(() => () => running.current?.abort(), [])
  function reset() {
    cancel()
    setStudies([])
    setSeries([])
    select(undefined)
    warn('')
  }
  async function run(
    stage: string,
    fn: (api: ReturnType<typeof dicomweb>, signal: AbortSignal) => Promise<void>,
    demo = mock,
  ) {
    cancel()
    const job = new AbortController()
    running.current = job
    warn('')
    report(stage)
    try {
      const sample = demo ? await import('./dicomwebSample.ts') : undefined
      job.signal.throwIfAborted()
      const api = dicomweb(
        { root: sample?.demoRoot || root, token: demo ? undefined : token.current?.value },
        job.signal,
        sample?.exampleFetch,
      )
      await fn(api, job.signal)
    } catch (e) {
      if (!job.signal.aborted)
        warn(
          e instanceof Error && !(e instanceof TypeError) && !(e instanceof DOMException)
            ? e.message
            : '读取失败，请核对服务地址和跨域权限',
        )
    } finally {
      if (running.current === job) {
        report('')
        running.current = null
      }
    }
  }
  function search(demo: boolean) {
    reset()
    example(demo)
    if (demo && token.current) token.current.value = ''
    void run(
      '正在查询检查',
      async (api, signal) => {
        const list = await api.studies(demo ? '' : day)
        signal.throwIfAborted()
        setStudies(list)
        if (!list.length) warn('未找到 CT 检查，可调整日期后重试')
      },
      demo,
    )
  }
  function list(s: Study) {
    select(s)
    setSeries([])
    void run('正在查询序列', async (api, signal) => {
      const result = await api.series(s.id)
      signal.throwIfAborted()
      setSeries(result)
      if (!result.length) warn('本次检查未找到经典 CT 序列')
    })
  }
  function open(s: RemoteSeries) {
    if (!selected) return
    void run('正在获取实例目录', async (api, signal) => {
      const files = await api.retrieve(selected.id, s, (value) => {
        if (!signal.aborted) report(value)
      })
      signal.throwIfAborted()
      submit(files)
    })
  }
  return (
    <div className="pacs">
      <button disabled={busy} onClick={back}>
        <ArrowLeft size={16} />
        返回本地导入
      </button>
      <p>只读访问有权使用的脱敏 CT 服务。查询时会向下方地址发送日期和所填令牌。</p>
      <label>
        服务根地址
        <input
          type="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://…/dicom-web"
          value={root}
          disabled={busy}
          onChange={(e) => {
            reset()
            example(false)
            setRoot(e.target.value)
            if (token.current) token.current.value = ''
          }}
        />
      </label>
      <div className="pacs-row">
        <label>
          检查日期（可选）
          <input
            disabled={busy}
            type="date"
            value={day}
            onChange={(e) => {
              reset()
              example(false)
              setDay(e.target.value)
            }}
          />
        </label>
        <label>
          Bearer 令牌（可选）
          <input
            disabled={busy}
            type="password"
            placeholder="仅本次连接"
            autoComplete="off"
            ref={token}
            onChange={() => {
              reset()
              example(false)
            }}
          />
        </label>
      </div>
      <div className="pacs-row">
        <button disabled={!root.trim() || busy} onClick={() => search(false)}>
          <Search size={15} />
          查询检查
        </button>
        <button disabled={busy} onClick={() => search(true)}>
          <Database size={15} />
          体验合成服务
        </button>
      </div>
      {progress && (
        <div role="status">
          {progress}
          <button onClick={cancel}>取消请求</button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {studies.length > 0 && (
        <div className="pacs-results">
          <strong>{mock ? '本地演练 · 不联网' : '检查列表 · 最多 20 条'}</strong>
          <div className="pacs-scroll">
            {studies.map((s, i) => (
              <button
                key={s.id + i}
                aria-pressed={selected?.id === s.id}
                disabled={busy}
                onClick={() => list(s)}
                title={s.id}
              >
                检查 {i + 1}　{s.day || '未注明日期'}
                <span>…{s.id.slice(-10)}</span>
              </button>
            ))}
          </div>
          {series.length > 0 && (
            <>
              <strong>选择并导入 CT · 最多列出 50 组</strong>
              <div className="pacs-scroll">
                {series.map((s, i) => (
                  <button disabled={busy} key={s.id + i} title={s.id} onClick={() => open(s)}>
                    导入序列 {s.number || i + 1} · {s.count ? s.count + ' 张' : '张数未知'}
                    <span>…{s.id.slice(-10)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
