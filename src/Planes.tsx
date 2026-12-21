import { planes, type Plane, type Probe } from './volume.ts'
const labels = { axial: '轴位　AX', coronal: '冠状位　COR', sagittal: '矢状位　SAG' }
export function Planes({ probe, paint }: { probe?: Probe; paint: (id: Plane) => React.ReactNode }) {
  return (
    <>
      {planes.map((p) => (
        <div className="pane" id={p} key={p}>
          <div className="canvas" />
          {probe && (
            <svg className="overlay">
              <line
                x1={probe.marks[p][0]}
                x2={probe.marks[p][0]}
                y1="0"
                y2="100%"
                stroke="var(--hi)"
              />
              <line
                x1="0"
                x2="100%"
                y1={probe.marks[p][1]}
                y2={probe.marks[p][1]}
                stroke="#89b7fe"
              />
              <circle
                cx={probe.marks[p][0]}
                cy={probe.marks[p][1]}
                r="5"
                fill="none"
                stroke="white"
              />
            </svg>
          )}
          {paint(p)}
          <div className="caption">{labels[p]}</div>
        </div>
      ))}
    </>
  )
}
export function ProbePanel({ probe, marker }: { probe: Probe; marker?: () => void }) {
  return (
    <section>
      <h2>体素探针</h2>
      <dl>
        <dt>LPS · mm</dt>
        <dd id="world">{probe.world.map((n) => Number(n.toFixed(2))).join(' · ')}</dd>
        <dt>IJK</dt>
        <dd id="ijk">{Array.from(probe.ijk).join(' · ')}</dd>
        <dt>中心面读数</dt>
        <dd id="voxel">{probe.value}</dd>
      </dl>
      {marker && (
        <button className="primary" onClick={marker}>
          定位标记球
        </button>
      )}
    </section>
  )
}
