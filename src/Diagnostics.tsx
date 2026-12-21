import { useState, useEffect } from 'react'
import { counts } from './resources.ts'
export function Diagnostics() {
  const [now, show] = useState(counts)
  useEffect(() => {
    const timer = window.setInterval(() => show(counts()), 150)
    return () => clearInterval(timer)
  }, [])
  return (
    <output id="resources" data-counts={JSON.stringify(now)}>
      引擎 {now.engines}　视口 {now.views}　工具组 {now.groups}　体 {now.volumes}　文件 {now.files}
      　翻片监听 {now.wheel}　缓存 {(now.bytes / 1048576).toFixed(2)} MiB
    </output>
  )
}
