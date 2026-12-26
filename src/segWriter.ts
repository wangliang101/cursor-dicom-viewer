// 只编码本章单段二值 SEG 所需的显式 VR 小端元素。序列及子项均给出确定长度。
const utf8 = new TextEncoder()
type Bytes = Uint8Array<ArrayBuffer>
export function join(fields: Bytes[]) {
  const out = new Uint8Array(fields.reduce((n, field) => n + field.length, 0))
  let offset = 0
  for (const field of fields) {
    out.set(field, offset)
    offset += field.length
  }
  return out
}
function attribute(view: DataView, index: number, tag: number) {
  view.setUint16(index, tag >>> 16, true)
  view.setUint16(index + 2, tag & 0xffff, true)
}

export function element(tag: number, vr: string, raw: string | Bytes) {
  const value = typeof raw === 'string' ? utf8.encode(raw) : raw
  const length = value.length + (value.length & 1)
  const start = ['SQ', 'OB'].includes(vr) ? 12 : 8
  if (start === 8 && length > 65534) throw Error('元素内容过长')
  const out = new Uint8Array(start + length)
  const view = new DataView(out.buffer)
  attribute(view, 0, tag)
  out.set(utf8.encode(vr), 4)
  if (start === 12) view.setUint32(8, length, true)
  else view.setUint16(6, length, true)
  out.set(value, start)
  if (length > value.length && vr !== 'UI' && vr !== 'OB') out[out.length - 1] = 32
  return out
}
export function us(tag: number, n: number) {
  const value = new Uint8Array(2)
  new DataView(value.buffer).setUint16(0, n, true)
  return element(tag, 'US', value)
}
export function ul(tag: number, ...values: number[]) {
  const value = new Uint8Array(4 * values.length)
  const view = new DataView(value.buffer)
  values.forEach((n, i) => view.setUint32(i * 4, n, true))
  return element(tag, 'UL', value)
}
export function at(tag: number, pointer: number) {
  const value = new Uint8Array(4)
  attribute(new DataView(value.buffer), 0, pointer)
  return element(tag, 'AT', value)
}
export function sq(tag: number, ...items: Bytes[][]) {
  const content = items.map((fields) => {
    const bytes = join(fields)
    const item = new Uint8Array(8 + bytes.length)
    const view = new DataView(item.buffer)
    attribute(view, 0, 0xfffee000)
    view.setUint32(4, bytes.length, true)
    item.set(bytes, 8)
    return item
  })
  return element(tag, 'SQ', join(content))
}
export function coded(tag: number, scheme: string, value: string, meaning: string) {
  return sq(tag, [
    element(0x00080100, 'SH', value),
    element(0x00080102, 'SH', scheme),
    element(0x00080104, 'LO', meaning),
  ])
}
// DS 每个分量上限 16 个字符。写出后仍须能表示同一个空间位置。
export function ds(tag: number, values: number[]) {
  return element(
    tag,
    'DS',
    values
      .map((x) => {
        let s = String(x)
        for (let digits = 14; s.length > 16 && digits >= 6; digits--)
          s = String(Number(x.toPrecision(digits)))
        if (!Number.isFinite(x) || s.length > 16 || Math.abs(Number(s) - x) > 1e-7)
          throw Error('空间参数超出可表达的精度')
        return s
      })
      .join('\\'),
  )
}
export function uid() {
  return '2.25.' + BigInt('0x' + crypto.randomUUID().replaceAll('-', '')).toString()
}
export const SEG = '1.2.840.10008.5.1.4.1.1.66.4'
export const EXPLICIT = '1.2.840.10008.1.2.1'
export function part10(sop: string, fields: Bytes[]) {
  const info = join([
    element(0x00020001, 'OB', new Uint8Array([0, 1])),
    element(0x00020002, 'UI', SEG),
    element(0x00020003, 'UI', sop),
    element(0x00020010, 'UI', EXPLICIT),
    element(0x00020012, 'UI', '2.25.233032413107505895687231081241926859725'),
    element(0x00020013, 'SH', 'DICOMSTUDIO_27'),
  ])
  return join([
    new Uint8Array(128),
    utf8.encode('DICM'),
    ul(0x00020000, info.length),
    info,
    ...fields,
  ])
}
