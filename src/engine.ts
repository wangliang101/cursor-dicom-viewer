import { RenderingEngine, Enums, init, imageLoader, type StackViewport } from '@cornerstonejs/core'
import { init as initDicom } from '@cornerstonejs/dicom-image-loader'
import { bindWheel, register, release } from './resources.ts'
import parser from 'dicom-parser'
import type { Slice } from './geometry.ts'
let ready = false
export function boot() {
  if (ready) return
  init({ rendering: { webGlContextCount: 1 }, debug: {} })
  initDicom({ maxWebWorkers: 3 })
  ready = true
}
export async function preflight(file: File | Slice, signal: AbortSignal) {
  signal.throwIfAborted()
  boot()
  const id = register(file)
  try {
    await imageLoader.loadAndCacheImage(id)
    signal.throwIfAborted()
  } finally {
    release(id)
  }
}
export async function openStack(
  el: HTMLDivElement,
  files: File[] | Slice[],
  start: number,
  onPage: (i: number) => void,
  onError: (message: string) => void,
  signal: AbortSignal,
) {
  const source = files[start]
  if (source instanceof File || !source.nifti) {
    const bytes = new Uint8Array(
      await (source instanceof File ? source : source.file).arrayBuffer(),
    )
    signal.throwIfAborted()
    const pixel = parser.parseDicom(bytes).elements.x7fe00010
    if (!pixel || (!pixel.hadUndefinedLength && pixel.dataOffset + pixel.length > bytes.length))
      throw Error('像素数据不完整')
  }
  signal.throwIfAborted()
  boot()
  const engine = new RenderingEngine(crypto.randomUUID())
  const ids = files.map(register)
  const resize = new ResizeObserver(() => {
    if (!events.signal.aborted && el.clientWidth && el.clientHeight) engine.resize(true, true)
  })
  const events = new AbortController()
  function dispose() {
    if (events.signal.aborted) return
    events.abort()
    resize.disconnect()
    engine.destroy()
    ids.forEach(release)
  }
  try {
    engine.enableElement({ viewportId: 'stack', type: Enums.ViewportType.STACK, element: el })
    const view = engine.getViewport<StackViewport>('stack')
    const first = new Promise<void>((resolve) => {
      el.addEventListener(Enums.Events.IMAGE_RENDERED, () => resolve(), {
        once: true,
        signal: events.signal,
      })
      signal.addEventListener('abort', () => resolve(), { once: true, signal: events.signal })
    })
    await view.setStack(ids, start)
    signal.throwIfAborted()
    view.render()
    await first
    signal.throwIfAborted()
    signal.addEventListener('abort', dispose, { once: true, signal: events.signal })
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
    bindWheel(
      el,
      (e) => {
        e.preventDefault()
        void go(target + Math.sign(e.deltaY))
      },
      events.signal,
    )
    return { dispose, view, go, signal: events.signal }
  } catch (e) {
    dispose()
    throw e
  }
}
export type Stack = Awaited<ReturnType<typeof openStack>>
