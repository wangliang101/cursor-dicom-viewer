import { downloadFile } from './download.ts'
import { makeSlice } from './phantom.ts'
import { Download } from 'lucide-react'
export function Sample() {
  function download() {
    const f = makeSlice(92)
    downloadFile(f, f.name)
  }
  return (
    <button id="sample" onClick={download}>
      <Download size={15} />
      导出样片
    </button>
  )
}
