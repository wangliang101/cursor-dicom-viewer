import { RenderingEngine, Enums, init, cache, type StackViewport } from '@cornerstonejs/core'
import { init as initDicom, wadouri } from '@cornerstonejs/dicom-image-loader'
import { metaData, Enums as Tags } from '@cornerstonejs/metadata'
import parser from 'dicom-parser'
let ready = false
export function boot() {
  if (ready) return
  init({ rendering: { webGlContextCount: 1 }, debug: {} })
  initDicom({ maxWebWorkers: 3 })
  ready = true
}
export function release(id: string) {
  if (cache.getImageLoadObject(id)) cache.removeImageLoadObject(id, { force: true })
  metaData.clearQuery(Tags.MetadataModules.NATURALIZED, id)
  wadouri.fileManager.remove(Number(id.split(':')[1]))
}
export async function openStack(
  el: HTMLDivElement,
  files: File[],
  start: number,
  onPage: (i: number) => void,
  onError: (message: string) => void,
) {
  const bytes = new Uint8Array(await files[start].arrayBuffer())
  const pixel = parser.parseDicom(bytes).elements.x7fe00010
  if (!pixel || (!pixel.hadUndefinedLength && pixel.dataOffset + pixel.length > bytes.length))
    throw Error('像素数据不完整')
  boot()
  const engine = new RenderingEngine(crypto.randomUUID())
  const ids = files.map((f) => wadouri.fileManager.add(f))
  const resize = new ResizeObserver(() => {
    if (el.clientWidth && el.clientHeight) engine.resize(true, true)
  })
  const events = new AbortController()
  function dispose() {
    events.abort()
    resize.disconnect()
    engine.destroy()
    ids.forEach(release)
  }
  try {
    engine.enableElement({ viewportId: 'stack', type: Enums.ViewportType.STACK, element: el })
    const view = engine.getViewport<StackViewport>('stack')
    const first = new Promise<void>((resolve) =>
      el.addEventListener(Enums.Events.IMAGE_RENDERED, () => resolve(), {
        once: true,
        signal: events.signal,
      }),
    )
    await view.setStack(ids, start)
    view.render()
    await first
    resize.observe(el)
    onPage(start)
    let target = start,
      shown = start,
      busy = false
    async function go(i: number) {
      target = Math.min(ids.length - 1, Math.max(0, Math.round(i)))
      if (busy) return
      busy = true
      try {
        while (shown !== target && !events.signal.aborted) {
          const next = target
          await view.setImageIdIndex(next)
          if (events.signal.aborted) return
          view.render()
          shown = next
          onPage(shown)
        }
      } catch {
        if (!events.signal.aborted) onError('换片失败，请检查文件')
      } finally {
        busy = false
      }
    }
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        void go(target + Math.sign(e.deltaY))
      },
      { passive: false, signal: events.signal },
    )
    return { dispose, view, go, signal: events.signal }
  } catch (e) {
    dispose()
    throw e
  }
}
export type Stack = Awaited<ReturnType<typeof openStack>>
