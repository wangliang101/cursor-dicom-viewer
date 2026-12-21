import dicomParser from 'dicom-parser'
import { CT_STORAGE } from './phantom.ts'

export type Slice = {
  file: File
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
  pixelType: string
}

export async function header(file: File): Promise<Slice> {
  // 限定输入后再读文件。untilTag 只终止解析，arrayBuffer 仍会读取完整文件。
  const ds = dicomParser.parseDicom(new Uint8Array(await file.arrayBuffer()), {
    untilTag: 'x7fe00010',
  })
  const str = (tag: string) => ds.string('x' + tag)?.trim() ?? ''
  const us = (tag: string) => ds.uint16('x' + tag) ?? 0
  const vector = (tag: string) =>
    str(tag)
      .split('\\')
      .map((n) => (n.trim() ? Number(n) : NaN))
  if (
    str('00080016') !== CT_STORAGE ||
    str('00080060') !== 'CT' ||
    Number(str('00280008') || 1) !== 1 ||
    /LOCALIZER|SCOUT/i.test(str('00080008')) ||
    str('00280004') !== 'MONOCHROME2' ||
    us('00280002') !== 1 ||
    us('00280100') !== 16 ||
    !ds.elements.x7fe00010
  )
    throw Error('请选择经典单帧、16 位 MONOCHROME2 CT，排除定位片、报告和多帧文件。')
  const rows = us('00280010'),
    cols = us('00280011')
  if (!rows || !cols || rows > 1024 || cols > 1024)
    throw Error('无效矩阵或尺寸超过教学限制 1024 × 1024。')
  return {
    file,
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
      us('00280101'),
      us('00280102'),
      us('00280103'),
      str('00281052'),
      str('00281053'),
    ].join('/'),
  }
}
