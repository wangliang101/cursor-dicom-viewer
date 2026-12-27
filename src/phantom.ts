// 教学体模。坐标单位 mm，亮度是人为设定的 CT 风格数值，不代表真实解剖。
// 输出最小化的 Part 10 测试数据，仅供本实验，不作临床 DICOM 生成器。
export const SIZE = 192
export const DEPTH = 144
export const dz = 1.2
export const CT_STORAGE = '1.2.840.10008.5.1.4.1.1.2'
const encoder = new TextEncoder()
const uid = '2.25.1836450873264587699923148765'

export function field(tag: number, vr: string, value: string | number | Uint8Array<ArrayBuffer>) {
  // 仅实现这里使用的几种 Explicit VR Little Endian 数据类型
  let data: Uint8Array<ArrayBuffer>
  if (typeof value === 'number') {
    data = new Uint8Array(vr === 'US' ? 2 : 4)
    const view = new DataView(data.buffer)
    if (vr === 'US') view.setUint16(0, value, true)
    else view.setUint32(0, value, true)
  } else if (typeof value === 'string') {
    data = encoder.encode(value.length % 2 ? value + (vr === 'UI' ? '\0' : ' ') : value)
  } else data = value
  const long = vr === 'OW' || vr === 'OB'
  const start = long ? 12 : 8
  const bytes = new Uint8Array(start + data.length)
  const v = new DataView(bytes.buffer)
  v.setUint16(0, tag >>> 16, true)
  v.setUint16(2, tag & 65535, true)
  bytes.set(encoder.encode(vr), 4)
  if (long) v.setUint32(8, data.length, true)
  else v.setUint16(6, data.length, true)
  bytes.set(data, start)
  return bytes
}

function section(k: number) {
  const z = (k - DEPTH / 2) * dz
  const pixels = new Uint8Array(SIZE * SIZE * 2)
  const buffer = new DataView(pixels.buffer)
  let seed = k + 1
  for (let j = 0; j < SIZE; j++) {
    const y = j - 96
    for (let i = 0; i < SIZE; i++) {
      const x = i - 96
      const a = Math.abs(x)
      const body = (x / 89) ** 2 + (y / 65) ** 2 + (z / 163) ** 4
      let value = -1000
      if (body < 1) {
        // 胸廓形状的外壳、左右两个空腔和中间的椭球
        value = body > 0.82 ? -92 : 27
        const lung = ((a - 37) / 34) ** 2 + ((y - 2) / 48) ** 2 + ((z + 4) / 78) ** 2
        if (lung < 1) value = -790
        if (((x - 9) / 28) ** 2 + ((y + 16) / 28) ** 2 + ((z + 23) / 36) ** 2 < 1) value = 68
        // 倾斜的弧形环，左右留出口
        const ring = Math.sqrt((x / 78) ** 2 + (y / 55) ** 2)
        const level = z - y * 0.21 + 0.0018 * a * a
        const d = level - 15 * Math.round(level / 15)
        const arc = ((ring - 1) * 16) ** 2 + (d / 3.45) ** 2
        if (arc < 1 && a > (y < 0 ? 12 + Math.max(-z, 0) * 0.32 : 4) && Math.abs(level) < 66)
          value = arc < 0.28 ? 380 : 915
        const vertebra = (x / 13) ** 2 + ((y - 39) / 10) ** 2
        if (vertebra < 1 && Math.abs(z - Math.round(z / 14) * 14) < 6)
          value = vertebra < 0.65 ? 400 : 960
        if (a < 5 && Math.abs(y + 54) < 2.6 && z > -28 && z < 61) value = 780
        if (Math.hypot(x + 12, y - 15) < 6) value = 385
        if (Math.hypot(x, y) < 6 && z > 13) value = -970
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        value = Math.min(960, value + Math.round((seed / 4294967296 - 0.5) * 35))
      }
      buffer.setInt16((j * SIZE + i) * 2, value, true)
    }
  }
  // 在切面上画球与切面的交，球串组成分叉管道
  function ball(x: number, y: number, h: number, radius: number, value: number) {
    const r2 = radius ** 2 - (z - h) ** 2
    if (r2 < 0) return
    const r = Math.sqrt(r2)
    for (let j = Math.ceil(y - r); j <= y + r; j++) {
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        if ((i - x) ** 2 + (j - y) ** 2 <= r2)
          buffer.setInt16(((j + 96) * SIZE + i + 96) * 2, value, true)
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let t = 0; t < 1; t += 0.012) {
      ball(side * (4 + 34 * t), 7 - 6 * t, 12 - 8 * t, 5 - t * 2, 490)
      for (let b = 0; b < 8; b++) {
        const angle = (Math.PI * b) / 4 + side * 0.3
        ball(
          side * (33 + 23 * t),
          2 + Math.sin(angle) * 31 * t,
          6 + Math.cos(angle) * 46 * t,
          3.7 - 2 * t,
          490,
        )
        if (t > 0.43)
          ball(
            side * (33 + 26 - 21 * t),
            2 + Math.sin(angle) * 31 * t,
            6 + Math.cos(angle) * 46 * t,
            2.8 - t * 1.5,
            440,
          )
      }
    }
  }
  // 坐标已知的测试球，方便验证三视图定位和体素探针
  ball(-45, -12, 24, 6, 1400)
  return pixels
}

// 压测用最近邻扩展矩阵，保持同一物理视野，不额外制造解剖细节。
function largeSection(k: number) {
  const source = new Int16Array(section(k).buffer)
  const large = new Int16Array(512 * 512)
  for (let y = 0; y < 512; y++)
    for (let x = 0; x < 512; x++)
      large[y * 512 + x] =
        source[Math.floor((y * SIZE) / 512) * SIZE + Math.floor((x * SIZE) / 512)]
  return new Uint8Array(large.buffer)
}
export function makeSlice(k: number, group = 0, large = false) {
  const size = large ? 512 : SIZE
  if (!Number.isInteger(k) || k < 0 || k >= DEPTH) throw Error('超出体模范围')
  const instance = uid + '.4.' + (k + 1) + (group ? '.' + group : '')
  const meta = [
    field(0x00020001, 'OB', new Uint8Array([0, 1])),
    field(0x00020002, 'UI', CT_STORAGE),
    field(0x00020003, 'UI', instance),
    field(0x00020010, 'UI', '1.2.840.10008.1.2.1'),
    field(0x00020012, 'UI', uid + '.5'),
  ]
  // 37 与 144 互质。故意打乱 Instance Number，物理位置仍严格等间距。
  const label = ((37 * k) % DEPTH) + 1
  return new File(
    [
      new Uint8Array(128),
      'DICM',
      field(
        0x00020000,
        'UL',
        meta.reduce((n, a) => n + a.length, 0),
      ),
      ...meta,
      field(0x00080008, 'CS', 'DERIVED\\SECONDARY\\AXIAL'),
      field(0x00080016, 'UI', CT_STORAGE),
      field(0x00080018, 'UI', instance),
      field(0x00080020, 'DA', '20250101'),
      field(0x00080030, 'TM', '120000'),
      field(0x00080050, 'SH', ''),
      field(0x00080060, 'CS', 'CT'),
      field(0x00080070, 'LO', 'Phantom Lab'),
      field(0x00080090, 'PN', ''),
      field(0x0008103e, 'LO', group ? 'Phantom ' + group : 'Synthetic thorax phantom'),
      field(0x00100010, 'PN', 'SYNTHETIC^PHANTOM'),
      field(0x00100020, 'LO', 'DEMO'),
      field(0x00100030, 'DA', ''),
      field(0x00100040, 'CS', ''),
      field(0x00180050, 'DS', String(dz)),
      field(0x00180060, 'DS', ''),
      field(0x00185100, 'CS', 'HFS'),
      field(0x0020000d, 'UI', uid + '.1'),
      field(0x0020000e, 'UI', uid + '.2' + (group ? '.' + group : '')),
      field(0x00200010, 'SH', '1'),
      field(0x00200011, 'IS', '1'),
      field(0x00200012, 'IS', '1'),
      field(0x00200013, 'IS', String(label)),
      field(0x00200032, 'DS', '-96\\-96\\' + ((k - 72) * dz).toFixed(1)),
      field(0x00200037, 'DS', '1\\0\\0\\0\\1\\0'),
      field(0x00200052, 'UI', uid + '.3'),
      field(0x00201040, 'LO', ''),
      field(0x00280002, 'US', 1),
      field(0x00280004, 'CS', 'MONOCHROME2'),
      field(0x00280010, 'US', size),
      field(0x00280011, 'US', size),
      field(0x00280030, 'DS', large ? '0.375\\0.375' : '1\\1'),
      field(0x00280100, 'US', 16),
      field(0x00280101, 'US', 16),
      field(0x00280102, 'US', 15),
      field(0x00280103, 'US', 1),
      field(0x00281050, 'DS', '-200'),
      field(0x00281051, 'DS', '1800'),
      field(0x00281052, 'DS', '0'),
      field(0x00281053, 'DS', '1'),
      field(0x00281054, 'LO', 'HU'),
      field(0x7fe00010, 'OW', large ? largeSection(k) : section(k)),
    ],
    'slice-' + String(label).padStart(3, '0') + '.dcm',
    { type: 'application/dicom' },
  )
}

export function makeSeries() {
  return Array.from({ length: DEPTH }, (_, k) => makeSlice(k)).sort((a, b) =>
    a.name.localeCompare(b.name),
  )
}
