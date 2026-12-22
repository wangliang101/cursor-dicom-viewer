import { planes, type Plane, type Probe } from './volume.ts'
import { RotateCcw } from 'lucide-react'
const labels = { axial: '轴位　AX', coronal: '冠状位　COR', sagittal: '矢状位　SAG' }
const abbr = { axial: 'AX', coronal: 'COR', sagittal: 'SAG' }
export function Planes({ probe, paint }: { probe?: Probe; paint: (id: Plane) => React.ReactNode }) {
  return (
    <>
      {planes.map((p) => (
        <div className="pane" id={p} key={p} data-normal={probe?.normals[p].join(',')}>
          <div className="canvas" />
          {paint(p)}
          <div className="caption">
            {probe && probe.tilt[p] > 0.01
              ? '斜位　' + abbr[p] + ' · ' + probe.tilt[p].toFixed(1) + '°'
              : labels[p]}
          </div>
        </div>
      ))}
    </>
  )
}
export function ProbePanel({
  probe,
  marker,
  restore,
}: {
  probe: Probe
  marker?: () => void
  restore: () => void
}) {
  return (
    <>
      <section id="orientation">
        <h2>
          斜切 MPR{' '}
          <button onClick={restore} title="恢复正交初始方向">
            <RotateCcw size={13} /> 回正
          </button>
        </h2>
        <div className="angles">
          {planes.map((p) => (
            <span key={p} title={labels[p] + ' · 与初始法向的夹角'}>
              <small>{abbr[p]}</small>
              {probe.tilt[p].toFixed(1)}°
            </span>
          ))}
        </div>
        <p>选中定位，悬停参考线。拖圆柄旋转，拖交点移位。</p>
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
