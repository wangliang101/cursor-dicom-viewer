import {
  Layers,
  PanelLeft,
  PanelRight,
  FolderOpen,
  Scan,
  PanelsTopLeft,
  LayoutGrid,
  Crosshair,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Navigation } from './Controls.tsx'
import type { MouseTool } from './tools.ts'
export const layouts = ['2D', 'MPR', 'MPR + VR'] as const
export type Layout = (typeof layouts)[number]
const layoutIcon = [Scan, PanelsTopLeft, LayoutGrid]
interface Props {
  mode: Layout
  tool: MouseTool
  ready: boolean
  change: (mode: Layout) => void
  choose: (t: MouseTool) => void
  reason?: string
  open: () => void
  right: boolean
  toggleRight: () => void
  left: boolean
  toggleLeft: () => void
  reset: () => void
  children?: ReactNode
}
export function Toolbar({
  mode,
  tool,
  ready,
  change,
  choose,
  reason,
  open,
  left,
  toggleLeft,
  right,
  toggleRight,
  reset,
  children,
}: Props) {
  return (
    <header>
      <div className="brand">
        <Layers />
        <span>
          Dicom Studio<small>IMAGING LAB</small>
        </span>
      </div>
      <nav aria-label="影像工具">
        <div className="tools">
          <button onClick={open}>
            <FolderOpen />
            打开
          </button>
        </div>
        <div className="tools">
          {layouts.map((name, i) => {
            const Icon = layoutIcon[i],
              blocked = i > 0 && !!reason
            return (
              <button
                key={name}
                title={blocked ? reason : name + '　' + (i + 1)}
                aria-pressed={name === mode}
                aria-disabled={blocked}
                onClick={() => change(name)}
              >
                <Icon />
                {name}
              </button>
            )
          })}
        </div>
        <div className="tools">
          <button
            aria-label="定位"
            title={
              mode === '2D'
                ? '请切换到 MPR 或 MPR + VR 进行定位'
                : '单击图像定位 · 拖参考线移位 · 拖圆柄旋转'
            }
            disabled={!ready || mode === '2D'}
            data-mouse="定位"
            aria-pressed={tool === '定位'}
            onClick={() => choose('定位')}
          >
            <Crosshair />
            定位 / 斜切
          </button>
        </div>
        <Navigation tool={tool} choose={choose} reset={reset} ready={ready} />
        {children}
      </nav>
      <div className="switches">
        <button title="序列栏" aria-label="序列栏" aria-pressed={left} onClick={toggleLeft}>
          <PanelLeft />
        </button>
        <button title="参数栏" aria-label="参数栏" aria-pressed={right} onClick={toggleRight}>
          <PanelRight />
        </button>
      </div>
    </header>
  )
}
