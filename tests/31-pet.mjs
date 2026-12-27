import { field } from '../src/phantom.ts'

// 与演示 CT 共用检查和参考坐标系。仅为读入测试构造最小 Part 10 文件。
const uid = '2.25.1836450873264587699923148765'
const storage = '1.2.840.10008.5.1.4.1.1.128'
export function petFiles(options = {}) {
  return [4, 3, 2, 1, 0].map((k) => {
    const instance = uid + '.31.' + (k + 1)
    const meta = [
      field(0x00020001, 'OB', new Uint8Array([0, 1])),
      field(0x00020002, 'UI', storage),
      field(0x00020003, 'UI', instance),
      field(0x00020010, 'UI', options.syntax ?? '1.2.840.10008.1.2.1'),
      field(0x00020012, 'UI', uid + '.5'),
    ]
    const pixels = Buffer.alloc(9 * 9 * 2)
    for (let j = 2; j < 7; j++)
      for (let i = 2; i < 7; i++) pixels.writeUInt16LE(options.raw ?? 1000, 2 * (9 * j + i))
    pixels.writeInt16LE(-4, 0)
    return new File(
      [
        new Uint8Array(128),
        'DICM',
        field(
          0x00020000,
          'UL',
          meta.reduce((n, v) => n + v.length, 0),
        ),
        ...meta,
        field(0x00080008, 'CS', 'DERIVED\\SECONDARY'),
        field(0x00080016, 'UI', storage),
        field(0x00080018, 'UI', instance),
        field(0x00080060, 'CS', 'PT'),
        field(0x0020000d, 'UI', options.study ?? uid + '.1'),
        field(0x0020000e, 'UI', options.series ?? uid + '.31'),
        field(0x00200032, 'DS', [-57, -20, (options.z ?? 18) + 3 * k].join('\\')),
        field(0x00200037, 'DS', options.iop ?? '1\\0\\0\\0\\1\\0'),
        field(0x00200052, 'UI', options.frame ?? uid + '.3'),
        field(0x00280002, 'US', 1),
        field(0x00280004, 'CS', 'MONOCHROME2'),
        field(0x00280010, 'US', 9),
        field(0x00280011, 'US', 9),
        field(0x00280030, 'DS', '2\\3'),
        field(0x00280100, 'US', 16),
        field(0x00280101, 'US', 16),
        field(0x00280102, 'US', 15),
        field(0x00280103, 'US', options.signed ?? 1),
        field(0x00281052, 'DS', options.intercept ?? '0'),
        field(0x00281053, 'DS', options.slope ?? String(k + 1)),
        field(0x00541000, 'CS', options.type ?? 'STATIC\\IMAGE'),
        field(0x00541001, 'CS', options.units ?? 'BQML'),
        field(0x7fe00010, 'OW', pixels),
      ],
      'pet-' + k + '.dcm',
      { type: 'application/dicom' },
    )
  })
}
