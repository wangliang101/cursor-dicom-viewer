import { useState, useEffect, useLayoutEffect } from 'react'
import { cache } from '@cornerstonejs/core'
import { cubicMillimeters, defaultThreshold, grow, seedIssue } from './grow.ts'
import type { Scene, Point, Probe } from './volume.ts'

type Feedback = { message: string; failedAt?: string }
export function useRegion(
  scene: Scene | undefined,
  demo: boolean,
  probe?: Probe,
  initialThreshold = defaultThreshold,
) {
  const [region, setRegion] = useState<Point[]>([])
  const [feedback, setFeedback] = useState<Feedback>()
  const [threshold, setThreshold] = useState(defaultThreshold)
  const dismiss = () => setFeedback(undefined)
  function clear() {
    setRegion([])
    dismiss()
  }
  useLayoutEffect(() => {
    clear()
    setThreshold(initialThreshold)
  }, [scene, initialThreshold])
  useEffect(() => {
    if (!feedback || feedback.failedAt) return
    const timer = setTimeout(dismiss, 3000)
    return () => clearTimeout(timer)
  }, [feedback])
  const key = probe?.ijk.join(',')
  useEffect(() => {
    if (
      feedback?.failedAt &&
      feedback.failedAt !== key &&
      scene &&
      !scene.signal.aborted &&
      feedback.failedAt !== scene.sample().ijk.join(',')
    )
      dismiss()
  }, [key, feedback, scene])
  function run(limit: number) {
    if (!scene || scene.signal.aborted) return
    const { volume } = scene
    const { ijk, value } = scene.sample()
    const failedAt = ijk.join(',')
    const reason = seedIssue(value, limit)
    if (reason) {
      setFeedback({ failedAt, message: reason })
      return
    }
    try {
      const points = grow(
        ijk,
        volume.dimensions,
        (p) => Number(volume.voxelManager!.getAtIJKPoint(p)),
        limit,
      )
      if (!points.length) {
        setFeedback({ failedAt, message: '没有找到符合阈值的连通体素' })
        return
      }
      // 20,000 约束区域生长队列，Uint8 标签体仍要占用整个体网格。
      const bytes = volume.dimensions.reduce((size, n) => size * n, 1)
      if (!cache.isCacheable(bytes)) {
        setFeedback({ failedAt, message: '标签体缓存不足，请使用更小的序列' })
        return
      }
      setRegion(points)
      const size = cubicMillimeters(points.length, volume.spacing).toFixed(1)
      setFeedback({ message: points.length + ' 个体素 · ' + size + ' mm³' })
    } catch (e) {
      setFeedback({ failedAt, message: (e as Error).message })
    }
  }
  function replace(points: Point[]) {
    if (!scene || scene.signal.aborted) throw Error('当前影像已关闭')
    if (points.length > 20000) throw Error('超过 20,000 个体素的练习上限')
    const bytes = scene.volume.dimensions.reduce((size, n) => size * n, 1)
    if (points.length && !region.length && !cache.isCacheable(bytes))
      throw Error('标签体缓存不足，请使用更小的序列')
    dismiss()
    setRegion(points)
  }
  function segment() {
    if (region.length) {
      setRegion([])
      setFeedback({ message: '已清除分割' })
    } else run(threshold)
  }
  function example() {
    if (!demo || !scene || scene.signal.aborted) return
    scene.locate([-45, -12, 24])
    setThreshold(defaultThreshold)
    run(defaultThreshold)
  }
  function change(n: number) {
    if (n === threshold) return
    dismiss()
    setThreshold(n)
  }
  const reason = feedback?.failedAt ? feedback.message : ''
  return { region, replace, segment, reason, feedback, example, dismiss, threshold, change }
}
