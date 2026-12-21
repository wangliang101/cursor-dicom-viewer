import type { Types } from '@cornerstonejs/core'
export const defaultTF = {
  threshold: 260,
  opacity: [0.32, 0.68, 0.88],
  preset: '分叉与骨架',
  palette: '暖色',
}
export type TransferState = typeof defaultTF
export function nodes({ threshold: t, opacity: [a, b, c] }: TransferState) {
  return [
    [-1024, 0],
    [t, 0],
    [t + 90, a],
    [t + 260, b],
    [3071, c],
  ]
}
export const colors = {
  暖色: [
    [-1024, 0, 0, 0],
    [180, 0.45, 0.08, 0.04],
    [460, 1, 0.22, 0.12],
    [740, 1, 0.68, 0.37],
    [980, 1, 0.94, 0.8],
    [3071, 1, 1, 1],
  ],
  冰蓝: [
    [-1024, 0, 0, 0],
    [180, 0.03, 0.18, 0.29],
    [460, 0.05, 0.57, 0.94],
    [740, 0.12, 0.94, 0.88],
    [980, 0.83, 0.96, 1],
    [3071, 1, 1, 1],
  ],
}
export function transfer(state: TransferState): Types.ViewportPreset {
  const palette = colors[state.palette as keyof typeof colors].flat()
  const opacity = nodes(state).flat()
  return {
    name: 'Studio',
    shade: '1',
    ambient: '0.29',
    diffuse: '0.8',
    specular: '0.23',
    specularPower: '15',
    interpolation: '1',
    gradientOpacity: '4 0 1 255 1',
    scalarOpacity: [opacity.length, ...opacity].join(' '),
    colorTransfer: [palette.length, ...palette].join(' '),
  }
}
