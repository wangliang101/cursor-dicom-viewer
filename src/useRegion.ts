import { useState, useEffect } from 'react'
import { grow } from './grow.ts'
import type { Scene, Point, Probe } from './volume.ts'
export function useRegion(scene: Scene | undefined, demo: boolean, probe?: Probe) {
  const [region, setRegion] = useState<Point[]>([])
  const [reason, setReason] = useState('')
  const [threshold, setThreshold] = useState(1200)
  function clear() {
    setRegion([])
    setReason('')
  }
  useEffect(() => {
    clear()
    setThreshold(1200)
  }, [scene])
  function segment() {
    if (!demo || !scene || scene.signal.aborted || !probe) return
    if (region.length) {
      clear()
      return
    }
    const { volume } = scene
    try {
      const result = grow(
        probe.ijk,
        volume.dimensions,
        (p) => Number(volume.voxelManager!.getAtIJKPoint(p)),
        threshold,
      )
      setRegion(result)
      setReason(result.length ? '' : '当前种子低于阈值，请重新定位')
    } catch (e) {
      setReason((e as Error).message)
    }
  }
  function change(n: number) {
    clear()
    setThreshold(n)
  }
  return { region, segment, reason, clear, threshold, change }
}
