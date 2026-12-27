import { lazy, Suspense, useEffectEvent, useEffect, useRef, useState, type RefObject } from 'react'
import { Download, Files, FolderOpen, HardDrive, Import, X } from 'lucide-react'
import { makeSampleZip } from './archive.ts'
import { makeSeries } from './phantom.ts'
import { downloadFile } from './download.ts'
import { droppedFiles, type Source } from './drop.ts'
import './import.css'
import './pacs.css'
const Pacs = lazy(() => import('./Pacs.tsx'))

export function Importer({
  dialog,
  read,
  checking,
  cancel,
}: {
  dialog: RefObject<HTMLDialogElement | null>
  read: (source: Source) => void
  checking: string
  cancel: () => void
}) {
  const [remote, setRemote] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [packing, setPacking] = useState(false)
  const [sampleError, setSampleError] = useState(false)
  const submit = (source: Source) => {
    setRemote(false)
    dialog.current?.close()
    read(source)
  }
  const onDrop = useEffectEvent((data: DataTransfer) => submit(droppedFiles(data)))
  // 整个工作台接受文件。只对文件拖放阻止浏览器默认打开，保留调窗、测量等指针事件。
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let enters = 0
    const clear = () => {
      enters = 0
      setDragging(false)
    }
    const files = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    window.addEventListener(
      'dragenter',
      (e) => {
        if (!files(e)) return
        e.preventDefault()
        enters++
        setDragging(true)
      },
      { signal },
    )
    window.addEventListener(
      'dragleave',
      (e) => {
        if (!files(e)) return
        if (--enters <= 0 || !e.relatedTarget) clear()
      },
      { signal },
    )
    window.addEventListener(
      'dragover',
      (e) => {
        if (!files(e)) return
        e.preventDefault()
        e.dataTransfer!.dropEffect = 'copy'
      },
      { signal },
    )
    window.addEventListener('dragend', clear, { signal })
    window.addEventListener(
      'drop',
      (e) => {
        clear()
        if (!files(e)) return
        e.preventDefault()
        onDrop(e.dataTransfer!)
      },
      { signal },
    )
    return () => controller.abort()
  }, [])

  function pick(folder: boolean) {
    const el = picker.current!
    if (folder) el.setAttribute('webkitdirectory', '')
    else el.removeAttribute('webkitdirectory')
    el.click()
  }
  async function sample(nifti = false) {
    setPacking(true)
    setSampleError(false)
    try {
      if (nifti) {
        const { sampleNifti } = await import('./niftiSample.ts')
        const { blob, name } = await sampleNifti()
        downloadFile(blob, name)
        return
      }
      const blob = await makeSampleZip(makeSeries())
      downloadFile(blob, 'dicom-studio-144.zip')
    } catch {
      setSampleError(true)
    } finally {
      setPacking(false)
    }
  }
  return (
    <>
      <input
        ref={picker}
        type="file"
        aria-label="本地影像"
        hidden
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          e.target.removeAttribute('webkitdirectory')
          if (files.length) submit(files)
        }}
      />
      <dialog
        className="importer"
        ref={dialog}
        aria-labelledby="import-title"
        onCancel={() => setRemote(false)}
        onClose={() => setRemote(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
      >
        <div className="import-content">
          <div className="import-heading">
            <h2 id="import-title">{remote ? 'DICOMweb · 远程 CT' : '导入本地影像'}</h2>
            <button aria-label="关闭导入" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </div>
          {remote ? (
            <Suspense fallback={<p>正在载入查询工具…</p>}>
              <Pacs
                submit={(files) => {
                  if (dialog.current?.open) submit(files)
                }}
                back={() => setRemote(false)}
              />
            </Suspense>
          ) : (
            <>
              <div className="import-field" data-dragging={dragging}>
                <Import size={30} aria-hidden />
                <strong>{dragging ? '松开鼠标开始导入' : '将文件、文件夹或 ZIP 拖到工作台'}</strong>
                <small>经典单帧 CT · 16 位 MONOCHROME2 · 支持无扩展名文件</small>
                <small>NIfTI-1 三维标量 · 单独选择一份 .nii 或 .nii.gz（≤160 MiB）</small>
                <div className="import-options">
                  <button className="import-files" onClick={() => pick(false)}>
                    <Files size={16} />
                    选择文件或 ZIP
                  </button>
                  <button onClick={() => pick(true)}>
                    <FolderOpen size={16} />
                    选择文件夹
                  </button>
                </div>
              </div>
              <div className="import-notes">
                <HardDrive size={16} />
                <div>
                  仅在本机读取，请使用已脱敏的影像。
                  <small>
                    DICOM 最多 512 份、合计 256 MiB，单张不超过 16 MiB。ZIP
                    仅展开一层，解压后同样受限。
                  </small>
                </div>
              </div>
              <button className="pack-demo" onClick={() => void sample()} disabled={packing}>
                <Download size={15} />
                {packing ? '正在打包…' : '下载合成 CT 示例 · 144 张 ZIP'}
              </button>
              <button className="pack-demo" onClick={() => void sample(true)} disabled={packing}>
                <Download size={15} />
                下载 NIfTI 示例 · .nii.gz
              </button>
              {sampleError && (
                <small role="alert">打包失败，请重试或使用序列栏中的单张样片。</small>
              )}
              <button className="pacs-open" onClick={() => setRemote(true)}>
                连接 DICOMweb
              </button>
            </>
          )}
        </div>
      </dialog>
      {dragging && (
        <div className="drop-screen">
          <Import size={32} />
          松开鼠标导入本地影像
        </div>
      )}
      {checking && (
        <div className="intake-progress" role="status">
          <span>{checking}</span>
          <button onClick={cancel}>取消导入</button>
        </div>
      )}
    </>
  )
}
