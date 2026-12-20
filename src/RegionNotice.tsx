import { CheckCircle2, Crosshair, Info, SlidersHorizontal, X } from 'lucide-react'
import type { useRegion } from './useRegion.ts'
export function RegionNotice({
  region,
  demo,
  settings,
}: {
  region: ReturnType<typeof useRegion>
  demo: boolean
  settings: (analysis?: boolean) => void
}) {
  if (!region.feedback) return null
  return (
    <div id="tool-notice" data-error={!!region.reason} role="status" aria-live="polite">
      {region.reason ? (
        <>
          <div className="notice-head">
            <Info size={16} /> 分割 · 未生成掩膜
            <button aria-label="关闭分割提示" onClick={region.dismiss}>
              <X size={15} />
            </button>
          </div>
          <p>{region.reason}</p>
          <div className="notice-actions">
            {demo && (
              <button
                className="example"
                onClick={region.example}
                title="移到标记球，使用示例阈值 1200"
              >
                <Crosshair size={14} />
                分割标记球
              </button>
            )}
            <button
              onClick={() => {
                region.dismiss()
                settings()
              }}
            >
              <SlidersHorizontal size={14} />
              调整阈值
            </button>
          </div>
        </>
      ) : (
        <>
          <CheckCircle2 size={16} />
          {region.feedback.message}
          {region.region.length > 0 && (
            <button
              className="view-analysis"
              onClick={() => {
                region.dismiss()
                settings(true)
              }}
            >
              统计与导出
            </button>
          )}
        </>
      )}
    </div>
  )
}
