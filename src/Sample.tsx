import { makeSlice } from './phantom.ts'
import { Download } from 'lucide-react'
export function Sample() {
  function download() {
    const f = makeSlice(92),
      url = URL.createObjectURL(f),
      link = document.createElement('a')
    link.href = url
    link.download = f.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <button id="sample" onClick={download}>
      <Download size={15} />
      导出样片
    </button>
  )
}
