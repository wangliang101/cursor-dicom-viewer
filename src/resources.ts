import { wadouri } from '@cornerstonejs/dicom-image-loader'
import { cache, getRenderingEngines } from '@cornerstonejs/core'
import { metaData, Enums as Tags } from '@cornerstonejs/metadata'
import { ToolGroupManager } from '@cornerstonejs/tools'

import type { Slice } from './geometry.ts'
const local = new Map<string, () => void>()
const files = new Set<string>()
const listeners = new Set<HTMLElement>()
export function register(source: File | Slice) {
  if (!(source instanceof File) && source.nifti) {
    const { id, dispose } = source.nifti.register()
    local.set(id, dispose)
    files.add(id)
    return id
  }
  const file = source instanceof File ? source : source.file
  const id = wadouri.fileManager.add(file)
  files.add(id)
  return id
}
export function release(id: string) {
  if (!files.delete(id)) return
  if (cache.getImageLoadObject(id)) cache.removeImageLoadObject(id, { force: true })
  metaData.clearQuery(Tags.MetadataModules.NATURALIZED, id)
  const dispose = local.get(id)
  if (dispose) {
    dispose()
    local.delete(id)
    return
  }
  wadouri.fileManager.remove(Number(id.split(':')[1]))
}
export function bindWheel(
  el: HTMLElement,
  handler: (event: WheelEvent) => void,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  if (listeners.has(el)) throw Error('同一视口重复绑定翻片')
  el.addEventListener('wheel', handler, { passive: false, signal })
  listeners.add(el)
  signal.addEventListener('abort', () => listeners.delete(el), { once: true })
}
export function counts() {
  const engines = getRenderingEngines() ?? []
  return {
    engines: engines.length,
    views: engines.reduce((n, e) => n + e.getViewports().length, 0),
    groups: ToolGroupManager.getAllToolGroups().length,
    volumes: cache.getVolumes().length,
    bytes: cache.getCacheSize(),
    files: files.size,
    wheel: listeners.size,
  }
}
