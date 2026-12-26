// 左右不对称的合成标尺。故意让 k 向足端递增，检查反向层序。
export function niftiExample() {
  const w = 96,
    h = 80,
    d = 49
  const bytes = new Uint8Array(352 + w * h * d * 4)
  const view = new DataView(bytes.buffer)
  view.setInt32(0, 348, true)
  ;[3, w, h, d, 1, 1, 1, 1].forEach((v, i) => view.setInt16(40 + i * 2, v, true))
  view.setInt16(70, 16, true)
  view.setInt16(72, 32, true)
  ;[-1, 1, 1, 2].forEach((v, i) => view.setFloat32(76 + 4 * i, v, true))
  view.setFloat32(108, 352, true)
  view.setFloat32(112, 2, true)
  view.setFloat32(116, -80, true)
  view.setUint8(123, 2)
  view.setInt16(254, 1, true)
  ;[-1, 0, 0, 48, 0, -1, 0, 40, 0, 0, -2, 48].forEach((v, i) =>
    view.setFloat32(280 + i * 4, v, true),
  )
  view.setUint32(344, 0x6e2b3100)
  for (let k = 0; k < d; k++)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = i - 48,
          y = j - 40,
          z = 48 - 2 * k
        const r = (x / 39) ** 2 + (y / 31) ** 2 + (z / 42) ** 2
        let s = r < 1 ? 80 + 150 * (1 - r) : 0
        if (((x - 17) / 11) ** 2 + ((y + 9) / 12) ** 2 + ((z - 8) / 18) ** 2 < 1) s = 525
        if ((x + 21) ** 2 + (y - 11) ** 2 + (z + 8) ** 2 <= 8 ** 2) s = 360
        if (x * x + y * y + z * z <= 6 ** 2) s = 740.25
        view.setFloat32(352 + 4 * ((k * h + j) * w + i), s, true)
      }
  return bytes
}
export async function sampleNifti() {
  const blob = new Blob([niftiExample()])
  if (typeof CompressionStream === 'undefined') return { blob, name: 'studio-asymmetric.nii' }
  const stream = blob.stream().pipeThrough(new CompressionStream('gzip'))
  return { blob: await new Response(stream).blob(), name: 'studio-asymmetric.nii.gz' }
}
