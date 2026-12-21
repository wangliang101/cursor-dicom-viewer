import { useRef } from 'react'
import { Slider } from './Controls.tsx'
import { defaultTF, colors, nodes, type TransferState } from './transfer.ts'
export function TransferPanel({
  value,
  onChange,
}: {
  value: TransferState
  onChange: (s: TransferState) => void
}) {
  const active = useRef(-1)
  const knots = nodes(value)
  const plot = knots.map(([x, y]) => [6 + ((x + 1024) * 204) / 4095, 84 - y * 78])
  const stops = colors[value.palette as keyof typeof colors].map(
    ([x, ...rgb]) =>
      'rgb(' +
      rgb.map((v) => Math.round(v * 255)).join(',') +
      ') ' +
      ((x + 1024) * 100) / 4095 +
      '%',
  )
  const custom = (patch: Partial<TransferState>) =>
    onChange({ ...value, ...patch, preset: '自定义' })
  return (
    <section className="transfer">
      <h2>
        体绘制 <small>VR</small>
      </h2>
      <select
        aria-label="体绘制预设"
        value={value.preset}
        onChange={(e) => {
          const preset = e.target.value
          onChange({
            ...defaultTF,
            preset,
            threshold: preset === '高密度' ? 680 : preset === '亮球' ? 980 : 260,
          })
        }}
      >
        <option>分叉与骨架</option>
        <option>高密度</option>
        <option>亮球</option>
        <option disabled>自定义</option>
      </select>
      <svg
        className="curve"
        viewBox="0 0 216 92"
        aria-label="不透明度曲线"
        onPointerMove={(e) => {
          if (active.current < 0) return
          const rect = e.currentTarget.getBoundingClientRect()
          const y = ((e.clientY - rect.top) * 92) / rect.height
          custom({
            opacity: value.opacity.map((v, i) =>
              i === active.current ? Math.max(0, Math.min(1, (84 - y) / 78)) : v,
            ),
          })
        }}
        onLostPointerCapture={() => (active.current = -1)}
      >
        <path
          d="M6 84H210M6 45H210M6 6H210M57 6V84M108 6V84M159 6V84"
          stroke="#2e4252"
          fill="none"
        />
        <polygon points={plot.join(' ') + ' 210,84'} fill="#46dcc121" />
        <polyline points={plot.join(' ')} stroke="#86efda" strokeWidth="1.5" fill="none" />
        {plot.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={i < 2 ? 2 : 4}
            fill="#5de8ca"
            stroke="#142d3a"
            style={{ cursor: i > 1 ? 'ns-resize' : 'default' }}
            onPointerDown={(e) => {
              if (i < 2) return
              e.currentTarget.setPointerCapture(e.pointerId)
              active.current = i - 2
            }}
          />
        ))}
      </svg>
      <div
        className="gradient"
        style={{ background: 'linear-gradient(90deg,' + stops.join(',') + ')' }}
      />
      <div className="ends">
        −1024<span>3071</span>
      </div>
      <Slider
        label="不透明度起点"
        value={value.threshold}
        min={-800}
        max={1800}
        onChange={(threshold) => custom({ threshold })}
      />
      <div className="segments">
        {Object.keys(colors).map((p) => (
          <button key={p} aria-pressed={p === value.palette} onClick={() => custom({ palette: p })}>
            {p}
          </button>
        ))}
      </div>
    </section>
  )
}
