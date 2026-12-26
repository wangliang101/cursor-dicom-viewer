import dicomParser from 'dicom-parser'
import { CT_STORAGE } from './phantom.ts'

export type Slice = {
  file: File
  nifti?: { pixels: Float32Array; register: () => { id: string; dispose: () => void } }
  study: string
  series: string
  frame: string
  sop: string
  rows: number
  cols: number
  spacing: number[]
  iop: number[]
  ipp: number[]
  instance?: number
  description: string
  localizer: boolean
  phase: string
  rescaleType: string
  pixelType: string
  losslessForSeg: boolean
}

// 只展示应用定义的提示，不把解析器的原始异常、路径或个人标签拼进错误信息。
export class DicomIssue extends Error {}

function seriesDescription(ds: dicomParser.DataSet) {
  const tag = 'x0008103e'
  const field = ds.elements[tag]
  if (!field) return ''
  const charset = ds.string('x00080005')?.trim()
  const encoding =
    charset === 'ISO_IR 192' ? 'utf-8' : charset === 'GB18030' || charset === 'GBK' ? 'gb18030' : ''
  if (!encoding) return ds.string(tag)?.trim() ?? ''
  const bytes = ds.byteArray.subarray(field.dataOffset, field.dataOffset + field.length)
  return new TextDecoder(encoding).decode(bytes).replace(/[\0 ]+$/g, '')
}

export async function header(file: File): Promise<Slice> {
  // 限定输入后再读文件。untilTag 只终止解析，arrayBuffer 仍会读取完整文件。
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (dicomParser.readPart10Header(bytes).string('x00020010') === '1.2.840.10008.1.2.1.99')
    throw new DicomIssue('不支持 Deflated Explicit VR 传输语法')
  const ds = dicomParser.parseDicom(bytes, {
    untilTag: 'x7fe00010',
  })
  const str = (tag: string) => ds.string('x' + tag)?.trim() ?? ''
  const us = (tag: string) => ds.uint16('x' + tag) ?? 0
  const vector = (tag: string) =>
    str(tag)
      .split('\\')
      .map((n) => (n.trim() ? Number(n) : NaN))
  // DS 按数值比较。1、1.0 和 1E0 都是同一斜率，缺项仍需与显式值区分。
  function decimal(tag: string) {
    const text = str(tag)
    if (!text) return ''
    const value = Number(text)
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(text) || !Number.isFinite(value))
      throw new DicomIssue('无效的重标定系数')
    return value
  }
  const pixel = ds.elements.x7fe00010
  if (
    str('00080016') !== CT_STORAGE ||
    str('00080060') !== 'CT' ||
    Number(str('00280008') || 1) !== 1 ||
    str('00280004') !== 'MONOCHROME2' ||
    us('00280002') !== 1 ||
    us('00280100') !== 16 ||
    !pixel
  )
    throw new DicomIssue('请选择经典单帧、16 位 MONOCHROME2 CT，排除报告和多帧文件。')
  const stored = us('00280101')
  const signed = ds.uint16('x00280103')
  if (
    stored < 12 ||
    stored > 16 ||
    ds.uint16('x00280102') !== stored - 1 ||
    (signed !== 0 && signed !== 1)
  )
    throw new DicomIssue('CT 有效位数、最高位或像素符号无效')
  const rows = us('00280010'),
    cols = us('00280011')
  if (!rows || !cols || rows > 1024 || cols > 1024)
    throw new DicomIssue('无效矩阵或尺寸超过教学限制 1024 × 1024。')
  // 直到 Pixel Data 标头为止，封装像素的未定长度仍可能是原始哨兵值。
  const fixed = !pixel.hadUndefinedLength && pixel.length !== 0xffffffff
  if (fixed && pixel.dataOffset + pixel.length > ds.byteArray.byteLength)
    throw new DicomIssue('像素数据不完整。')
  const native = ['1.2.840.10008.1.2', '1.2.840.10008.1.2.1', '1.2.840.10008.1.2.2']
  if (native.includes(str('00020010')) && (!fixed || pixel.length !== rows * cols * 2))
    throw new DicomIssue('未压缩像素长度与矩阵不符。')
  return {
    file,
    description: seriesDescription(ds),
    // 不把经历过有损压缩的来源误标为无损。仅导出已知的无损来源。
    losslessForSeg:
      ['', '00'].includes(str('00282110')) &&
      !str('00282112') &&
      !str('00282114') &&
      (native.includes(str('00020010')) ||
        /^1\.2\.840\.10008\.1\.2\.(5|4\.(57|70|80|90|201))$/.test(str('00020010'))),
    rescaleType: str('00281054'),
    localizer: /LOCALIZER|SCOUT/i.test(str('00080008')),
    phase: str('00200100'),
    study: str('0020000d'),
    series: str('0020000e'),
    frame: str('00200052'),
    sop: str('00080018'),
    rows,
    cols,
    spacing: vector('00280030'),
    iop: vector('00200037'),
    ipp: vector('00200032'),
    instance: ds.intString('x00200013'),
    pixelType: [
      str('00281054'),
      us('00280101'),
      us('00280102'),
      us('00280103'),
      decimal('00281052'),
      decimal('00281053'),
    ].join('/'),
  }
}
export function dot(a: number[], b: number[]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
export function normal(iop: number[]) {
  const [a, b, c, d, e, f] = iop
  const n = [b * f - c * e, c * d - a * f, a * e - b * d]
  const length = Math.hypot(...n)
  if (
    Math.abs(Math.hypot(a, b, c) - 1) > 0.001 ||
    Math.abs(Math.hypot(d, e, f) - 1) > 0.001 ||
    Math.abs(a * d + b * e + c * f) > 0.001 ||
    !Number.isFinite(length)
  )
    throw Error('方向余弦不正交或未归一。')
  return n.map((x) => x / length)
}

export function order(input: Slice[]) {
  if (input.length < 3) throw Error('建体至少选择 3 张切片。当前可用二维浏览。')
  const ref = input[0]
  const ids = new Set<string>()
  for (const s of input) {
    if (!s.study || !s.series || !s.frame || !s.sop)
      throw Error('缺少检查、序列、参考坐标系或实例 UID。')
    if (s.study !== ref.study || s.series !== ref.series || s.frame !== ref.frame)
      throw Error('混入其他检查、序列或参考坐标系，请只选择一组 CT。')
    if (ids.has(s.sop)) throw Error('重复的 SOP Instance UID。')
    ids.add(s.sop)
    if (
      s.ipp.length !== 3 ||
      s.iop.length !== 6 ||
      s.spacing.length !== 2 ||
      ![...s.ipp, ...s.iop, ...s.spacing].every(Number.isFinite) ||
      s.spacing.some((x) => x <= 0)
    )
      throw Error('缺少或无效的 IPP、IOP 或 Pixel Spacing。')
    normal(s.iop)
    if (
      s.phase !== ref.phase ||
      s.rows !== ref.rows ||
      s.cols !== ref.cols ||
      s.pixelType !== ref.pixelType ||
      s.spacing.some((x, i) => Math.abs(x - ref.spacing[i]) > 0.0001) ||
      s.iop.some((x, i) => Math.abs(x - ref.iop[i]) > 0.0001)
    )
      throw Error('矩阵、像素编码、间距或方向不一致。')
  }
  const n = normal(ref.iop)
  const slices = input.slice().sort((a, b) => dot(a.ipp, n) - dot(b.ipp, n))
  const positions = slices.map((s) => dot(s.ipp, n))
  const gaps = positions.slice(1).map((x, i) => x - positions[i])
  if (gaps.some((g) => g < 0.001)) throw Error('重复层位或多个时相。')
  const sorted = gaps.slice().sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const step = (sorted[middle] + sorted[sorted.length - 1 - middle]) / 2
  const tolerance = Math.max(0.01, step * 0.01) // 本例的工程容差，单位 mm
  for (const [k, s] of slices.entries()) {
    const distance = positions[k] - positions[0]
    if (
      (k && Math.abs(gaps[k - 1] - step) > tolerance) ||
      Math.abs(distance - k * step) > tolerance
    )
      throw Error('层间距不规则，可能缺片。请检查数据或先重采样。')
    const residual = s.ipp.map((x, i) => x - slices[0].ipp[i] - distance * n[i])
    if (Math.hypot(...residual) > 0.05) throw Error('存在面内漂移，需先校正倾斜或重采样。')
  }
  return { slices, step, positions, n }
}

export async function inspect(files: File[]) {
  if (
    files.length > 512 ||
    files.some((f) => f.size > 16 * 1024 * 1024) ||
    files.reduce((sum, f) => sum + f.size, 0) > 256 * 1024 * 1024
  )
    throw Error('本实验限 512 张、单文件 16 MiB、合计 256 MiB。')
  const slices: Slice[] = []
  for (const file of files) {
    try {
      slices.push(await header(file))
    } catch (err) {
      throw err instanceof Error ? err : Error('文件无法解析，请仅选择 DICOM Part 10 文件。')
    }
  }
  const result = order(slices)
  if (slices[0].rows * slices[0].cols * slices.length > 64 * 1024 * 1024)
    throw Error('超出教学版 64 Mi 体素上限。')
  return result
}
