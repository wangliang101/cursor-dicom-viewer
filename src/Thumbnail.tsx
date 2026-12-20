import parser from 'dicom-parser'
import { useEffect, useRef, useState } from 'react'
import { FileImage } from 'lucide-react'
import { intensity, standard } from './window.ts'
// 只对未压缩小端单帧生成缩略图。其余传输语法交给主视口的正式解码链。
export function Thumbnail({ file }: { file: File }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(false)
  const [fallback, setFallback] = useState(false)
  useEffect(() => {
    // 目录可能含数百份独立单帧，只为视区附近的序列分配缩略图像素。
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      rootMargin: '160px',
    })
    observer.observe(ref.current!.parentElement!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const canvas = ref.current!
    canvas.width = canvas.height = 0
    if (!visible) return
    let active = true
    setFallback(false)
    file
      .arrayBuffer()
      .then((bytes) => {
        if (!active) return
        const ds = parser.parseDicom(new Uint8Array(bytes))
        const syntax = ds.string('x00020010')
        if (!['1.2.840.10008.1.2', '1.2.840.10008.1.2.1'].includes(syntax ?? '')) throw Error()
        const w = ds.uint16('x00280011')!,
          h = ds.uint16('x00280010')!
        const bits = ds.uint16('x00280101')!
        if (!bits || bits > 16 || w * h > 1024 * 1024 || ds.uint16('x00280102') !== bits - 1)
          throw Error()
        const signed = ds.uint16('x00280103') === 1
        const slope = Number(ds.string('x00281053') || 1),
          bias = Number(ds.string('x00281052') || 0)
        const pixels = new DataView(bytes, ds.elements.x7fe00010.dataOffset)
        const c = ref.current!
        c.width = w
        c.height = h
        const g = c.getContext('2d')!,
          img = g.createImageData(w, h)
        for (let i = 0; i < w * h; i++) {
          const raw = pixels.getUint16(i * 2, true) << (32 - bits)
          const n = signed ? raw >> (32 - bits) : raw >>> (32 - bits)
          const color = intensity(n * slope + bias, standard)
          img.data.set([color, color, color, 255], 4 * i)
        }
        g.putImageData(img, 0, 0)
      })
      .catch(() => {
        if (active) setFallback(true)
      })
    return () => {
      active = false
    }
  }, [file, visible])
  return (
    <div className="thumb">
      <canvas hidden={fallback} ref={ref} />
      {fallback && <FileImage />}
      <span>CT</span>
    </div>
  )
}
