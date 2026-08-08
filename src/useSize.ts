import { useLayoutEffect, useState, type RefObject } from 'react'
export function useSize(element: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = element.current!
    const measure = () => {
      const { width, height } = el.getBoundingClientRect()
      setSize({ width: Math.round(width), height: Math.round(height) })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [element])
  return size
}
