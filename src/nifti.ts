// 单文件 NIfTI-1。应用只显示有明确空间变换的三维标量网格。
const MiB = 1024 * 1024
const formats = new Map([
  [2, 8],
  [4, 16],
  [16, 32],
  [256, 8],
  [512, 16],
])
const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2]

function quaternion(float: (offset: number) => number) {
  let b = float(256),
    c = float(260),
    d = float(264)
  const n = b * b + c * c + d * d
  if (!Number.isFinite(n) || n > 1.000001) throw Error('NIfTI 四元数无效')
  const a = Math.sqrt(Math.max(0, 1 - n))
  if (n > 1) {
    const norm = Math.sqrt(n)
    b /= norm
    c /= norm
    d /= norm
  }
  const qfac = float(76)
  const sizes = [float(80), float(84), float(88)]
  if (![-1, 0, 1].includes(qfac) || sizes.some((x) => !Number.isFinite(x) || x <= 0))
    throw Error('NIfTI 的 qfac 或 pixdim 无效')
  sizes[2] *= qfac || 1
  // R 的三列分别乘 I、J、K 步长，只在第三列应用 qfac。
  const steps = [
    [1 - 2 * (c * c + d * d), 2 * (b * c + a * d), 2 * (b * d - a * c)],
    [2 * (b * c - a * d), 1 - 2 * (b * b + d * d), 2 * (c * d + a * b)],
    [2 * (b * d + a * c), 2 * (c * d - a * b), 1 - 2 * (b * b + c * c)],
  ].map((col, i) => col.map((v) => v * sizes[i]))
  return [...steps, [float(268), float(272), float(276)]]
}

export function niftiHeader(h: DataView) {
  if (h.byteLength < 352) throw Error('NIfTI 文件头不完整')
  const little = h.getInt32(0, true) === 348
  if ((!little && h.getInt32(0, false) !== 348) || h.getUint32(344) !== 0x6e2b3100)
    throw Error('仅支持单文件 NIfTI-1，需含 n+1 标记')
  const short = (p: number) => h.getInt16(p, little)
  const float = (p: number) => h.getFloat32(p, little)
  if (short(40) !== 3 || [48, 50, 52, 54].some((offset) => short(offset) > 1))
    throw Error('仅支持三维标量 NIfTI，四维数据请先选择一个时相')
  const width = short(42),
    height = short(44),
    depth = short(46)
  const count = width * height * depth
  if (
    width < 2 ||
    height < 2 ||
    depth < 3 ||
    width > 1024 ||
    height > 1024 ||
    depth > 512 ||
    count > 32 * MiB
  )
    throw Error('NIfTI 限 2–1024 行列、3–512 层、最多 32 Mi 个体素')
  const type = short(70),
    bits = short(72)
  if (!formats.has(type) || formats.get(type) !== bits)
    throw Error('NIfTI 仅支持 8 位或 16 位整数、Float32，位深须匹配')
  const offset = float(108)
  if (!Number.isInteger(offset) || offset < 352 || offset > 16 * MiB)
    throw Error('NIfTI 数据偏移无效或扩展头过大')
  const bytes = count * (bits / 8)
  let slope = float(112),
    intercept = float(116)
  if (slope === 0 || (Number.isNaN(slope) && Number.isNaN(intercept))) {
    slope = 1
    intercept = 0
  }
  if (!Number.isFinite(slope) || !Number.isFinite(intercept)) throw Error('NIfTI 缩放系数无效')
  const unit = [0, 1000, 1, 0.001][h.getUint8(123) & 7]
  if (!unit) throw Error('NIfTI 未声明有效的空间单位，请明确米、毫米或微米')
  const s = short(254),
    q = short(252)
  if (s < 0 || s > 5 || (!s && (q < 1 || q > 5)))
    throw Error('NIfTI 缺少可用的 sform 或 qform，无法判定左右')
  const form = s ? 'sform' : 'qform'
  const columns = s
    ? [0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => float(280 + 16 * j + 4 * i)))
    : quaternion(float)
  // RAS+ → LPS，变化作用在世界坐标的行，包括平移列。
  const [di, dj, dk, origin] = columns.map(([x, y, z]) => [-x * unit, -y * unit, z * unit])
  const spacing = [di, dj, dk].map((v) => Math.hypot(...v))
  if (
    spacing.some((v) => !Number.isFinite(v) || v < 0.001 || v > 1000) ||
    origin.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e4)
  )
    throw Error('NIfTI 的物理间距或原点无效，超出显示范围')
  const [i, j, k] = [di, dj, dk].map((v, m) => v.map((x) => x / spacing[m]))
  if ([dot(i, j), dot(i, k), dot(j, k)].some((x) => Math.abs(x) > 1e-5))
    throw Error('NIfTI 含剪切变换，请先重采样为正交网格')
  const normal = [i[1] * j[2] - i[2] * j[1], i[2] * j[0] - i[0] * j[2], i[0] * j[1] - i[1] * j[0]]
  const reverse = dot(normal, k) < 0
  return {
    width,
    height,
    depth,
    type,
    bits,
    little,
    bytes,
    offset,
    slope,
    intercept,
    origin,
    spacing,
    dk,
    iop: [...i, ...j],
    reverse,
    form,
    code: s || q,
  }
}

type Header = ReturnType<typeof niftiHeader>
export type NiftiVolume = Awaited<ReturnType<typeof readNifti>>
function convert(header: Header, bytes: Uint8Array) {
  const { width, height, depth, little, bits, type, slope, intercept } = header
  const raw = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const pixels =
    type === 16 ? new Float32Array(bytes.buffer) : new Float32Array(width * height * depth)
  let min = Infinity,
    max = -Infinity
  for (let i = 0, p = 0; i < pixels.length; i++, p += bits / 8) {
    const stored =
      type === 2
        ? bytes[p]
        : type === 256
          ? raw.getInt8(p)
          : type === 4
            ? raw.getInt16(p, little)
            : type === 512
              ? raw.getUint16(p, little)
              : raw.getFloat32(p, little)
    const value = Math.fround(stored * slope + intercept)
    if (!Number.isFinite(value)) throw Error('NIfTI 体素含非有限值或缩放溢出')
    pixels[i] = value
    if (value < min) min = value
    if (value > max) max = value
  }
  if (
    max - min > 1e10 ||
    Math.max(Math.abs(max), Math.abs(min)) > 1e10 ||
    (min !== max && max - min < 1e-5)
  )
    throw Error('NIfTI 数值范围超出显示精度，请先换算数值尺度')
  return { header, pixels, min, max }
}

// 文件流的单块尺寸由浏览器决定。把压缩输入细分后按需投喂，避免高压缩比数据
// 在解码器输出首块前就占用大量内存。下游取消时同样停止读取文件。
function compressed(file: File) {
  const source = file.stream().getReader()
  let chunk: Uint8Array<ArrayBuffer> | undefined
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      if (!chunk?.length) chunk = (await source.read()).value
      if (!chunk) return controller.close()
      const size = 16 * 1024
      controller.enqueue(chunk.subarray(0, size))
      chunk = chunk.subarray(size)
    },
    cancel(reason) {
      return source.cancel(reason)
    },
  })
}

// 一次只保留固定文件头和已核准的像素缓冲区。即使数据已足量，仍须读到流尾以校验 gzip。
export async function readNifti(file: File) {
  if (file.size > 160 * MiB) throw Error('单个 NIfTI 文件限 160 MiB')
  const gz = /\.gz$/i.test(file.name)
  if (gz && typeof DecompressionStream === 'undefined')
    throw Error('浏览器不支持 gzip，请先解压为 .nii')
  const reader = (
    gz ? compressed(file).pipeThrough(new DecompressionStream('gzip')) : file.stream()
  ).getReader()
  const head = new Uint8Array(352)
  let header: Header | undefined
  let data: Uint8Array | undefined
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read().catch(() => {
        throw Error('NIfTI 文件或 gzip 流损坏')
      })
      if (done) break
      const end = received + value.byteLength
      if (!header) {
        head.set(value.subarray(0, 352 - received), received)
        if (end >= 352) {
          header = niftiHeader(new DataView(head.buffer))
          if (!gz && file.size !== header.offset + header.bytes)
            throw Error('NIfTI 文件大小与头信息不一致')
          data = new Uint8Array(header.bytes)
        }
      }
      if (header && data) {
        if (end > header.offset + header.bytes) throw Error('NIfTI 展开大小与头信息不一致')
        const start = Math.max(header.offset, received)
        if (start < end) data.set(value.subarray(start - received), start - header.offset)
      }
      received = end
    }
    if (!header || !data || received !== header.offset + header.bytes)
      throw Error('NIfTI 文件不完整')
    return convert(header, data)
  } finally {
    await reader.cancel().catch(() => {})
  }
}
