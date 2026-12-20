import { planes, type Plane, type Probe } from './volume.ts'
import { RotateCcw } from 'lucide-react'
const labels = { axial: '轴位　AX', coronal: '冠状位　COR', sagittal: '矢状位　SAG' }
const abbr = { axial: 'AX', coronal: 'COR', sagittal: 'SAG' }
const tiltText = (angle: number) => angle.toFixed(1) + '°'
export function Planes({ probe, paint }: { probe?: Probe; paint: (id: Plane) => React.ReactNode }) {
  return (
    <>
      {planes.map((p) => (
        <div className="pane" id={p} key={p} data-normal={probe?.normals[p].join(',')}>
          <div className="canvas" />
          {paint(p)}
          <div className="caption">
            {probe && probe.tilt[p] >= 0.05 ? (
              <>
                斜位　{abbr[p]}
                <span className="angle-value">{tiltText(probe.tilt[p])}</span>
              </>
            ) : (
              labels[p]
            )}
          </div>
        </div>
      ))}
    </>
  )
}
export function ProbePanel({
  probe,
  marker,
  active,
  enable,
  restore,
}: {
  probe: Probe
  active: string
  enable?: () => void
  marker?: () => void
  restore: () => void
}) {
  const fixed = planes.find((p) => p === active)
  const others = planes
    .filter((p) => p !== fixed)
    .map((p) => abbr[p])
    .join('、')
  return (
    <>
      <section id="orientation">
        <h2>
          斜切 MPR{' '}
          <button onClick={restore} title="恢复正交初始方向">
            <RotateCcw size={13} /> 回正
          </button>
        </h2>
        <div className="angles" role="group" aria-label="各切面相对初始方向的倾角">
          {planes.map((p) => (
            <span
              key={p}
              data-plane={p}
              aria-current={p === fixed ? 'true' : undefined}
              title={labels[p] + ' · 与初始法向的夹角'}
            >
              <small>{abbr[p]}</small>
              <b>{tiltText(probe.tilt[p])}</b>
            </span>
          ))}
        </div>
        {enable ? (
          <button className="enable-cross" onClick={enable}>
            启用定位 / 斜切
          </button>
        ) : (
          <p>
            {fixed ? (
              <>
                单击图像移动交点。在 {abbr[fixed]} 窗悬停参考线，拖圆柄旋转 {others}。
              </>
            ) : (
              'VR 旋转独立。拖任一切面上的圆柄，可旋转另外两面。'
            )}
          </p>
        )}
      </section>
      <section>
        <h2>体素探针</h2>
        <dl>
          <dt>LPS · mm</dt>
          <dd id="world">{probe.world.map((n) => Number(n.toFixed(2))).join(' · ')}</dd>
          <dt>IJK</dt>
          <dd id="ijk">{Array.from(probe.ijk).join(' · ')}</dd>
          <dt>中心面读数</dt>
          <dd id="voxel">{probe.value ?? '体外'}</dd>
        </dl>
        {marker && (
          <button className="primary" onClick={marker}>
            定位标记球
          </button>
        )}
      </section>
    </>
  )
}
