import { Contrast, ZoomIn, Move, RotateCcw } from 'lucide-react'
import type { MouseTool } from './tools.ts'
import type { WindowLevel } from './window.ts'
export function Navigation({
  tool,
  ready,
  choose,
  reset,
}: {
  tool: MouseTool
  ready: boolean
  choose: (t: MouseTool) => void
  reset: () => void
}) {
  return (
    <>
      <div className="tools">
        {(
          [
            ['调窗', Contrast],
            ['缩放', ZoomIn],
            ['平移', Move],
          ] as const
        ).map(([name, Icon]) => (
          <button
            key={name}
            data-mouse={name}
            disabled={!ready}
            aria-pressed={tool === name}
            onClick={() => choose(name)}
          >
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <button onClick={reset} disabled={!ready} title="复位相机、窗宽窗位和剖切，保留测量与分割">
        <RotateCcw />
        复位
      </button>
    </>
  )
}
export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  unit = '',
}: {
  label: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  unit?: string
}) {
  return (
    <div className="slider">
      <label>
        {label}
        <input
          aria-label={label}
          key={value}
          type="number"
          min={min}
          max={max}
          defaultValue={value}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const n = e.target.valueAsNumber
            if (Number.isFinite(n)) onChange(Math.round(Math.max(min, Math.min(max, n))))
            else e.target.value = String(value)
          }}
        />
        {unit}
      </label>
      <input
        type="range"
        style={{ '--percent': ((value - min) * 100) / (max - min) + '%' } as React.CSSProperties}
        aria-label={label + '滑块'}
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
    </div>
  )
}
export function WindowControls({
  linked,
  value,
  onChange,
}: {
  linked: boolean
  value: WindowLevel
  onChange: (w: WindowLevel) => void
}) {
  return (
    <section>
      <h2>窗宽 / 窗位 {linked && <small>三面同步</small>}</h2>
      <Slider
        label="窗宽"
        min={1}
        max={8192}
        value={value.width}
        onChange={(width) => onChange({ ...value, width })}
      />
      <Slider
        label="窗位"
        min={-4096}
        max={4096}
        value={value.center}
        onChange={(center) => onChange({ ...value, center })}
      />
      <div className="segments">
        {(
          [
            ['肺窗', 1500, -600],
            ['软组织', 400, 40],
            ['骨窗', 2000, 400],
          ] as const
        ).map(([label, width, center]) => (
          <button
            key={label}
            aria-pressed={value.width === width && value.center === center}
            onClick={() => onChange({ width, center })}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
