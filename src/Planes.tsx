import { planes } from './volume.ts'
const labels = { axial: '轴位　AX', coronal: '冠状位　COR', sagittal: '矢状位　SAG' }
export function Planes() {
  return (
    <>
      {planes.map((p) => (
        <div className="pane" id={p} key={p}>
          <div className="canvas" />
          <div className="caption">{labels[p]}</div>
        </div>
      ))}
    </>
  )
}
