import { useState, useEffect, useRef } from 'react'
const media = matchMedia('(max-width: 880px)')
export function useWorkspace() {
  const [mobile, setMobile] = useState(media.matches)
  const [left, setLeft] = useState(!media.matches)
  const [right, setRight] = useState(!media.matches)
  const [active, setActive] = useState('axial')
  const [solo, setSolo] = useState('')
  const previous = useRef<HTMLElement | null>(null)
  function toggle(id: string) {
    if (solo) {
      setSolo('')
      const focus = previous.current
      requestAnimationFrame(() => focus?.focus({ preventScroll: true }))
    } else {
      previous.current = document.activeElement as HTMLElement
      setActive(id)
      setSolo(id)
    }
  }
  function toggleLeft() {
    setLeft(!left)
    if (mobile) setRight(false)
  }
  function toggleRight() {
    setRight(!right)
    if (mobile) setLeft(false)
  }
  function revealRegion(analysis = false) {
    setRight(true)
    if (mobile) setLeft(false)
    requestAnimationFrame(() => {
      if (analysis) {
        const panel = document.querySelector('#analysis')
        panel?.scrollIntoView({ block: 'center' })
        panel?.querySelector('button')?.focus({ preventScroll: true })
        return
      }
      const input = document.querySelector<HTMLInputElement>('#region input[type=number]')
      input?.closest('section')?.scrollIntoView({ block: 'center' })
      input?.focus({ preventScroll: true })
      input?.select()
    })
  }
  function close() {
    if (mobile) {
      setLeft(false)
      setRight(false)
    }
  }
  useEffect(() => {
    function change() {
      setMobile(media.matches)
      setLeft(!media.matches)
      setRight(!media.matches)
    }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return {
    mobile,
    left,
    right,
    active,
    setActive,
    solo,
    setSolo,
    toggle,
    toggleLeft,
    toggleRight,
    revealRegion,
    close,
  }
}
