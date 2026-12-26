import parser, { type DataSet } from 'dicom-parser'
import { CT_STORAGE } from './phantom.ts'
import {
  at,
  coded,
  ds,
  element as el,
  EXPLICIT,
  part10,
  SEG,
  sq,
  uid,
  ul,
  us,
} from './segWriter.ts'
import type { Slice } from './geometry.ts'
import type { Point } from './volume.ts'

// 按当前体数据的 K 层顺序传入。Worker 不需要源图像像素、病人姓名或序列描述。
export type SegSlice = Pick<
  Slice,
  | 'study'
  | 'series'
  | 'sop'
  | 'frame'
  | 'rows'
  | 'cols'
  | 'iop'
  | 'ipp'
  | 'spacing'
  | 'losslessForSeg'
>
const maxPoints = 20000
const maxBytes = 16 * 1024 * 1024
const isUID = (s: string) => s.length <= 64 && /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))+$/.test(s)

function sourceIndex(rows: SegSlice[]) {
  const first = rows[0]
  if (!first || rows.length > 512 || rows.length * first.rows * first.cols > 64 * 1024 * 1024)
    throw Error('原 CT 超出教学体数据范围')
  const map = new Map<string, number>()
  for (const [k, row] of rows.entries()) {
    if (
      !isUID(row.sop) ||
      map.has(row.sop) ||
      ![row.study, row.series, row.frame].every(isUID) ||
      row.frame !== first.frame ||
      row.study !== first.study ||
      row.series !== first.series ||
      row.rows !== first.rows ||
      row.cols !== first.cols ||
      ![row.cols, row.rows].every((n) => Number.isInteger(n) && n > 0 && n <= 1024) ||
      row.ipp.length !== 3 ||
      row.iop.length !== 6 ||
      row.spacing.length !== 2 ||
      ![...row.ipp, ...row.iop, ...row.spacing].every(Number.isFinite) ||
      row.spacing.some((v) => v <= 0)
    )
      throw Error('无法唯一确定 CT 源切片及几何')
    map.set(row.sop, k)
  }
  return map
}

function sourceRef(s: SegSlice) {
  return [el(0x00081150, 'UI', CT_STORAGE), el(0x00081155, 'UI', s.sop)]
}

export function writeSEG(rows: SegSlice[], points: Point[], step: number) {
  sourceIndex(rows)
  if (!points.length || points.length > maxPoints) throw Error('请先分割 1 至 20,000 个体素')
  if (!Number.isFinite(step) || step <= 0) throw Error('体素层距无效')
  if (rows.some((s) => !s.losslessForSeg))
    throw Error('SEG 导出只支持已知无损编码且未标注有损的 CT')
  const first = rows[0]
  const { cols, rows: height } = first
  const grouped = new Map<number, number[]>()
  for (const p of points) {
    if (
      p.length !== 3 ||
      p.some((n, i) => !Number.isInteger(n) || n < 0 || n >= [cols, height, rows.length][i])
    )
      throw Error('掩膜索引超出 CT 网格')
    const [i, j, k] = p
    if (!grouped.has(k)) grouped.set(k, [])
    grouped.get(k)!.push(j * cols + i)
  }
  // 省略空层。相邻帧之间没有填充位，只有整个 Pixel Data 的尾部补齐。
  const frames = [...grouped.keys()].sort((a, b) => a - b)
  const size = cols * height
  const bits = new Uint8Array(2 * Math.ceil((frames.length * size) / 16))
  for (const [f, k] of frames.entries()) {
    for (const index of grouped.get(k)!) {
      const bit = f * size + index
      const mask = 1 << (bit & 7)
      if (bits[bit >>> 3] & mask) throw Error('掩膜中存在重复体素')
      bits[bit >>> 3] |= mask
    }
  }
  const sop = uid(),
    series = uid(),
    dimension = uid()
  const now = new Date().toISOString()
  const axis = (pointer: number, group: number) => [
    el(0x00209164, 'UI', dimension),
    at(0x00209165, pointer),
    at(0x00209167, group),
  ]
  // 原 CT 通过了规则网格检查，但不同层的方向、间距可能仍有舍入差异。
  // 仅当所有输出帧的值一致时才可以在共享功能组中写一次。
  const common = (field: 'spacing' | 'iop') =>
    frames.every((k) => rows[k][field].every((v, i) => v === rows[frames[0]][field][i]))
  const commonOrientation = common('iop')
  const commonSpacing = common('spacing')
  const orientation = (s: SegSlice) => sq(0x00209116, [ds(0x00200037, s.iop)])
  const measures = (s: SegSlice) =>
    sq(0x00289110, [ds(0x00180050, [step]), ds(0x00280030, s.spacing)])
  const perFrame = frames.map((k, f) => [
    sq(0x00089124, [
      sq(0x00082112, [
        ...sourceRef(rows[k]),
        el(0x0028135a, 'CS', 'YES'),
        coded(0x0040a170, 'DCM', '121322', 'Source Image for Image Processing Operation'),
      ]),
      coded(0x00089215, 'DCM', '113076', 'Segmentation'),
    ]),
    sq(0x00209111, [ul(0x00209157, 1, f + 1)]),
    sq(0x00209113, [ds(0x00200032, rows[k].ipp)]),
    ...(!commonOrientation ? [orientation(rows[k])] : []),
    ...(!commonSpacing ? [measures(rows[k])] : []),
    sq(0x0062000a, [us(0x0062000b, 1)]),
  ])
  const out = part10(sop, [
    el(0x00080008, 'CS', 'DERIVED\\PRIMARY'),
    el(0x00080016, 'UI', SEG),
    el(0x00080018, 'UI', sop),
    el(0x00080020, 'DA', ''),
    el(0x00080023, 'DA', now.slice(0, 10).replaceAll('-', '')),
    el(0x00080030, 'TM', ''),
    el(0x00080033, 'TM', now.slice(11, 19).replaceAll(':', '')),
    el(0x00080050, 'SH', ''),
    el(0x00080060, 'CS', 'SEG'),
    el(0x00080070, 'LO', 'Dicom Studio'),
    el(0x00080090, 'PN', ''),
    el(0x00080201, 'SH', '+0000'),
    el(0x0008103e, 'LO', 'Teaching ROI'),
    el(0x00081090, 'LO', 'Web Viewer'),
    sq(0x00081115, [
      sq(0x0008114a, ...frames.map((k) => sourceRef(rows[k]))),
      el(0x0020000e, 'UI', first.series),
    ]),
    // 保留关联所需的 UID，Type 2 身份字段置空。此文件不视为匿名数据。
    el(0x00100010, 'PN', ''),
    el(0x00100020, 'LO', ''),
    el(0x00100030, 'DA', ''),
    el(0x00100040, 'CS', ''),
    el(0x00181000, 'LO', 'Browser'),
    el(0x00181020, 'LO', '27'),
    el(0x0020000d, 'UI', first.study),
    el(0x0020000e, 'UI', series),
    el(0x00200010, 'SH', ''),
    el(0x00200011, 'IS', '2701'),
    el(0x00200013, 'IS', '1'),
    el(0x00200052, 'UI', first.frame),
    el(0x00201040, 'LO', ''),
    sq(0x00209221, [el(0x00209164, 'UI', dimension)]),
    sq(0x00209222, axis(0x0062000b, 0x0062000a), axis(0x00200032, 0x00209113)),
    us(0x00280002, 1),
    el(0x00280004, 'CS', 'MONOCHROME2'),
    el(0x00280008, 'IS', String(frames.length)),
    us(0x00280010, height),
    us(0x00280011, cols),
    us(0x00280100, 1),
    us(0x00280101, 1),
    us(0x00280102, 0),
    us(0x00280103, 0),
    el(0x00282110, 'CS', '00'),
    el(0x00620001, 'CS', 'BINARY'),
    sq(0x00620002, [
      coded(0x00620003, 'SCT', '309825002', 'Spatial and Relational Concept'),
      us(0x00620004, 1),
      el(0x00620005, 'LO', 'Teaching ROI'),
      el(0x00620008, 'CS', 'SEMIAUTOMATIC'),
      el(0x00620009, 'LO', 'Dicom Studio interactive segmentation'),
      coded(0x0062000f, '99DICOMSTUDIO', 'ROI', 'Teaching region of interest'),
    ]),
    el(0x00620013, 'CS', 'NO'),
    el(0x00700080, 'CS', 'TEACHING_ROI'),
    el(0x00700081, 'LO', 'Binary teaching mask'),
    el(0x00700084, 'PN', ''),
    sq(0x52009229, [
      ...(commonOrientation ? [orientation(rows[frames[0]])] : []),
      ...(commonSpacing ? [measures(rows[frames[0]])] : []),
    ]),
    sq(0x52009230, ...perFrame),
    el(0x7fe00010, 'OB', bits),
  ])
  return { bytes: out, frames: frames.length }
}

function items(parent: DataSet, tag: string) {
  return (parent.elements[tag]?.items ?? []).map((item) => {
    if (!item.dataSet) throw Error('SEG 序列项损坏')
    return item.dataSet
  })
}
function one(parent: DataSet, tag: string, label: string) {
  const list = items(parent, tag)
  if (list.length !== 1) throw Error(label + ' 需要且仅支持一项')
  return list[0]
}
function match(parent: DataSet, tag: string, expected: number[], tol: number, label: string) {
  const parts = parent.string(tag)?.split('\\') ?? []
  if (
    parts.length !== expected.length ||
    parts.some(
      (v, i) =>
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(v.trim()) ||
        !Number.isFinite(Number(v)) ||
        Math.abs(Number(v) - expected[i]) > tol + 1e-9,
    )
  )
    throw Error('SEG ' + label + '与源图不一致，需要先重采样')
}

function parse(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > maxBytes) throw Error('请选择 16 MiB 以内的 SEG 文件')
  let syntax
  try {
    syntax = parser.readPart10Header(bytes).string('x00020010')
  } catch {
    throw Error('未找到 DICOM Part 10 文件头')
  }
  if (syntax !== EXPLICIT) throw Error('仅支持显式 VR 小端、未压缩的 DICOM SEG')
  try {
    return parser.parseDicom(bytes, { untilTag: 'x7fe00010' })
  } catch {
    throw Error('SEG 数据不完整或损坏')
  }
}

export function readSEG(rows: SegSlice[], bytes: Uint8Array) {
  const layer = sourceIndex(rows)
  const first = rows[0]
  const data = parse(bytes)
  const get = (tag: string) => data.string(tag)
  if (
    get('x00080016') !== SEG ||
    get('x00020002') !== SEG ||
    get('x00080060') !== 'SEG' ||
    !isUID(get('x00080018') ?? '') ||
    get('x00080018') !== get('x00020003')
  )
    throw Error('请选择 DICOM Segmentation Storage 文件')
  if (
    get('x00620001') !== 'BINARY' ||
    get('x00280004') !== 'MONOCHROME2' ||
    data.uint16('x00280002') !== 1 ||
    data.uint16('x00280100') !== 1 ||
    data.uint16('x00280101') !== 1 ||
    data.uint16('x00280102') !== 0 ||
    data.uint16('x00280103') !== 0
  )
    throw Error('只支持单段 1 位 BINARY 掩膜')
  const segment = one(data, 'x00620002', '分割段').uint16('x00620004')
  if (!segment) throw Error('缺少分割段编号')
  const source = one(data, 'x00081115', '引用序列')
  if (
    get('x0020000d') !== first.study ||
    get('x00200052') !== first.frame ||
    source.string('x0020000e') !== first.series
  )
    throw Error('请先打开相同检查、参考系及源 CT 序列')
  const allowed = new Set<string>()
  for (const ref of items(source, 'x0008114a')) {
    const id = ref.string('x00081155')
    if (!id || !layer.has(id) || ref.string('x00081150') !== CT_STORAGE)
      throw Error('SEG 引用了当前 CT 中不存在的切片')
    allowed.add(id)
  }
  if (data.uint16('x00280010') !== first.rows || data.uint16('x00280011') !== first.cols)
    throw Error('SEG 的行列数与原 CT 不符')
  const frames = items(data, 'x52009230')
  const count = get('x00280008') ?? ''
  if (
    !/^\+?\d+$/.test(count.trim()) ||
    !frames.length ||
    frames.length > rows.length ||
    frames.length !== Number(count)
  )
    throw Error('SEG 帧数与逐帧信息不符')
  const pixel = data.elements.x7fe00010
  const size = first.rows * first.cols
  const length = 2 * Math.ceil((size * frames.length) / 16)
  if (
    !pixel ||
    !['OB', 'OW'].includes(pixel.vr ?? '') ||
    pixel.length !== length ||
    pixel.dataOffset + length > bytes.length
  )
    throw Error('SEG 像素长度异常或文件截断')
  const shared = one(data, 'x52009229', '共享功能组')
  const points: Point[] = []
  const used = new Set<number>()
  for (const [f, frame] of frames.entries()) {
    function group(tag: string, label: string) {
      if (shared.elements[tag] && frame.elements[tag]) throw Error('共享和逐帧信息重复')
      return one(shared.elements[tag] ? shared : frame, tag, label)
    }
    if (group('x0062000a', '段标识').uint16('x0062000b') !== segment)
      throw Error('帧引用的分割段不符')
    const ref = one(group('x00089124', '派生影像'), 'x00082112', '源切片')
    const id = ref.string('x00081155') ?? ''
    const k = layer.get(id)
    if (
      k === undefined ||
      !allowed.has(id) ||
      ref.string('x00081150') !== CT_STORAGE ||
      used.has(k)
    )
      throw Error('源切片引用缺失、重复或指向其他序列')
    if (ref.elements.x00081160 || !['', 'YES'].includes(ref.string('x0028135a') ?? ''))
      throw Error('SEG 未明确保留单帧 CT 的原空间位置')
    used.add(k)
    const row = rows[k]
    const measures = group('x00289110', '像素度量')
    const thickness = Number(measures.string('x00180050'))
    if (!Number.isFinite(thickness) || thickness <= 0) throw Error('SEG 名义层厚无效')
    match(measures, 'x00280030', row.spacing, 1e-4, '像素间距')
    match(group('x00209116', '平面方向'), 'x00200037', row.iop, 1e-4, '方向')
    match(group('x00209113', '平面位置'), 'x00200032', row.ipp, 1e-4, '位置')
    const end = (f + 1) * size
    let bit = f * size
    while (bit < end) {
      const packed = bytes[pixel.dataOffset + (bit >>> 3)]
      if (!packed) {
        bit = (bit | 7) + 1
        continue
      }
      if (packed & (1 << (bit & 7))) {
        const pos = bit - f * size
        points.push([pos % row.cols, Math.floor(pos / row.cols), k])
        if (points.length > maxPoints) throw Error('只支持不超过 20,000 个体素的选区')
      }
      bit++
    }
  }
  if (!points.length) throw Error('SEG 掩膜为空，已保留原选区')
  return { points, frames: frames.length }
}
