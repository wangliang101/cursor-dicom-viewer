import dicomParser from 'dicom-parser'
import { DicomIssue, normal, order, type Slice } from './geometry.ts'
import { toIndex, type Grid, type PET, type Reference } from './petGrid.ts'
import type { Point } from './volume.ts'

export const ptStorage = '1.2.840.10008.5.1.4.1.1.128'
const limit = 16 * 1024 * 1024

export function checkOverlap(ct: Reference, grid: Grid): PET['bounds'] {
  const start = toIndex(grid, ct.ipp)
  const span = [ct.spacing[1], ct.spacing[0], ct.step].map((s, i) => s / grid.spacing[i])
  const count = [ct.cols, ct.rows, ct.count]
  const lo = start.map((x, i) => Math.max(-0.5, x - 0.5 * span[i])) as Point
  const hi = start.map((x, i) =>
    Math.min(grid.size[i] - 0.5, x + (count[i] - 0.5) * span[i]),
  ) as Point
  if (lo.some((x, i) => !Number.isFinite(x) || !Number.isFinite(hi[i]) || x >= hi[i]))
    throw new DicomIssue('PET 与 CT 没有共同视野')
  return [lo, hi]
}

function readLayer(ct: Reference, file: File, bytes: Uint8Array) {
  const meta = dicomParser.readPart10Header(bytes)
  const syntax = meta.string('x00020010')
  if (syntax !== '1.2.840.10008.1.2' && syntax !== '1.2.840.10008.1.2.1')
    throw new DicomIssue('PET 仅支持未压缩的隐式或显式 VR 小端')
  const ds = dicomParser.parseDicom(bytes, { untilTag: 'x7fe00010' })
  const str = (tag: string) => ds.string('x' + tag)?.trim() ?? ''
  const us = (tag: string) => ds.uint16('x' + tag)
  const vec = (tag: string) =>
    str(tag)
      .split('\\')
      .map((t) => (t.trim() ? Number(t) : NaN))
  const signed = us('00280103')
  if (
    str('00080016') !== ptStorage ||
    meta.string('x00020002') !== ptStorage ||
    meta.string('x00020003') !== str('00080018') ||
    /LOCALIZER|SCOUT/i.test(str('00080008')) ||
    str('00080060') !== 'PT' ||
    Number(str('00280008') || 1) !== 1 ||
    us('00280002') !== 1 ||
    str('00280004') !== 'MONOCHROME2' ||
    us('00280100') !== 16 ||
    us('00280101') !== 16 ||
    us('00280102') !== 15 ||
    (signed !== 0 && signed !== 1)
  )
    throw new DicomIssue('请选择经典单帧 16 位 MONOCHROME2 PET 序列')
  const type = str('00541000')
    .split('\\')
    .map((s) => s.trim())
    .join('\\')
  if (!['STATIC\\IMAGE', 'WHOLE BODY\\IMAGE'].includes(type) || str('00102210') === 'QUADRUPED')
    throw new DicomIssue('只接受静态或全身 PET 断层图像，不支持动态、门控或投影图')
  const rows = us('00280010') ?? 0,
    cols = us('00280011') ?? 0
  const pixel = ds.elements.x7fe00010
  if (
    !rows ||
    !cols ||
    rows > 512 ||
    cols > 512 ||
    !pixel ||
    pixel.hadUndefinedLength ||
    pixel.length !== rows * cols * 2 ||
    pixel.dataOffset + pixel.length > bytes.length
  )
    throw new DicomIssue('PET 像素不完整或矩阵超出 512 × 512')
  const units = str('00541001')
  const unit =
    units === 'BQML' ? 'Bq/mL' : units === 'CNTS' ? 'counts' : units === 'GML' ? 'g/mL' : ''
  if (!unit) throw new DicomIssue('PET 缺少单位或单位不在 BQML、CNTS、GML 范围内')
  const study = str('0020000d'),
    frame = str('00200052'),
    series = str('0020000e')
  if (!study || !frame || study !== ct.study || frame !== ct.frame)
    throw new DicomIssue('PET 与 CT 的检查或参考坐标系不一致，无法直接融合')
  if (series === ct.series) throw new DicomIssue('CT 和 PET 必须来自不同序列')
  const iop = vec('00200037')
  if (iop.length !== 6 || iop.some((x, i) => Math.abs(x - ct.iop[i]) > 1e-4))
    throw new DicomIssue('PET 与 CT 的行列方向不同，请先校准并重采样')
  const slope = Number(str('00281053')),
    intercept = str('00281052')
  if (!Number.isFinite(slope) || slope <= 0 || !intercept || Number(intercept) !== 0)
    throw new DicomIssue('PET 需逐层指定正斜率及零截距')
  if (ds.elements.x00280120 || ds.elements.x00280121)
    throw new DicomIssue('暂不支持显式像素填充值的 PET')
  const row: Slice = {
    file,
    rows,
    cols,
    iop,
    study,
    series,
    frame,
    sop: str('00080018'),
    spacing: vec('00280030'),
    ipp: vec('00200032'),
    description: 'PET',
    localizer: false,
    phase: str('00200100'),
    losslessForSeg: false,
    rescaleType: unit,
    // PET 的斜率可以逐层变化，先换算再插值。
    pixelType: [units, signed, type, str('00541006'), str('00541102')].join('/'),
  }
  return { row, slope, unit, signed, offset: pixel.dataOffset }
}

// 在独立 Worker 顺序读取，避免一次性解开全部文件或卡住 CT 交互。
export async function readPET(ct: Reference, files: File[]): Promise<PET> {
  if (
    files.length < 3 ||
    files.length > 512 ||
    files.some((f) => f.size > 4 * 1024 * 1024) ||
    files.reduce((n, f) => n + f.size, 0) > 96 * 1024 * 1024
  )
    throw new DicomIssue('请选择 3 至 512 张 PET 单帧，单张最多 4 MiB，合计 96 MiB')
  // 先核对几何和文件结构。仅保留元数据，避免同时常驻两套 Float32 体。
  const layers = new Map<Slice, ReturnType<typeof readLayer>>()
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const layer = readLayer(ct, file, bytes)
    if (layer.row.rows * layer.row.cols * files.length > limit)
      throw new DicomIssue('PET 超出 16 Mi 体素上限')
    layers.set(layer.row, layer)
  }
  const sorted = () => {
    try {
      return order([...layers.keys()])
    } catch (e) {
      throw new DicomIssue(
        e instanceof Error ? e.message.replace('一组 CT', '一组 PET') : 'PET 几何不一致',
      )
    }
  }
  const { slices, step, n } = sorted()
  const first = slices[0]
  const grid: Grid = {
    size: [first.cols, first.rows, slices.length],
    origin: first.ipp,
    spacing: [first.spacing[1], first.spacing[0], step],
    axes: [first.iop.slice(0, 3), first.iop.slice(3), n],
  }
  const bounds = checkOverlap(ct, grid)
  const count = first.rows * first.cols
  const values = new Float32Array(count * slices.length)
  let peak = 0
  for (const [k, row] of slices.entries()) {
    const { slope, offset, signed } = layers.get(row)!
    const raw = new DataView(await row.file.slice(offset, offset + 2 * count).arrayBuffer())
    for (let i = 0; i < count; i++) {
      const v = (signed ? raw.getInt16(i * 2, true) : raw.getUint16(i * 2, true)) * slope
      const value = Math.fround(v)
      if (!Number.isFinite(value)) throw new DicomIssue('PET 读数超出范围')
      values[k * count + i] = value
      if (value > peak) peak = value
    }
  }
  if (!peak) throw new DicomIssue('PET 序列没有可着色的正值')
  return { ...grid, bounds, values, peak, unit: first.rescaleType }
}

// 内置体模以 3 mm 间隔采样，和 CT 共享位置，不共享矩阵或层号。
export function teachingPET(ct: Reference): PET {
  const grid: Grid = {
    size: [64, 64, 57],
    origin: [-96, -96, -84],
    spacing: [3, 3, 3],
    axes: [[1, 0, 0], [0, 1, 0], normal([1, 0, 0, 0, 1, 0])],
  }
  const values = new Float32Array(64 * 64 * 57)
  for (let k = 0; k < 57; k++)
    for (let j = 0; j < 64; j++)
      for (let i = 0; i < 64; i++) {
        const x = 3 * i - 96,
          y = 3 * j - 96,
          z = 3 * k - 84
        const spot = (a: number, b: number, c: number, r: number) =>
          Math.exp(-((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (2 * r * r))
        values[(k * 64 + j) * 64 + i] = Math.round(
          Math.max(
            8800 * spot(-45, -12, 24, 6),
            5900 * spot(39, -12, 24, 9),
            3400 * spot(-45, 24, -27, 11),
            2100 * spot(0, 0, 0, 17),
          ),
        )
      }
  return { ...grid, values, peak: 8800, unit: 'Bq/mL', bounds: checkOverlap(ct, grid) }
}
