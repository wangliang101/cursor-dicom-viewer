// 读取体数据中的模态值。统计量不经过 VOI，也不对已经缩放的数值再次应用斜率。
export function describe(values: number[]) {
  if (!values.length) throw Error('没有可统计的体素')
  let min = Infinity,
    max = -Infinity,
    mean = 0,
    m2 = 0
  for (const [i, value] of values.entries()) {
    if (!Number.isFinite(value)) throw Error('区域中存在无效读数')
    min = Math.min(min, value)
    max = Math.max(max, value)
    const delta = value - mean
    mean += delta / (i + 1)
    m2 += delta * (value - mean)
  }
  const deviation = Math.sqrt(Math.max(0, m2 / values.length))
  if (!Number.isFinite(deviation) || !Number.isFinite(mean) || !Number.isFinite(max - min))
    throw Error('区域读数超出统计范围')
  // 相等的读数统一成一栏。最后一栏包含最大值。
  const bins = Array<number>(min === max ? 1 : 16).fill(0)
  for (const value of values) {
    const pos =
      min === max
        ? 0
        : Math.min(bins.length - 1, Math.floor(((value - min) / (max - min)) * bins.length))
    bins[pos]++
  }
  return { count: values.length, min, max, mean, deviation, bins }
}

export function regionCSV(stats: ReturnType<typeof describe>, volume: number, hu: boolean) {
  const { count, min, max, mean, deviation, bins } = stats
  const rows = [
    'voxels,volume_mm3,unit,min,max,mean,population_sd',
    [count, Number(volume.toPrecision(7)), hu ? 'HU' : 'modality', min, max, mean, deviation].join(
      ',',
    ),
    '',
    'bin_lower,bin_upper,upper_inclusive,voxels',
  ]
  const edge = (i: number) => (i === bins.length ? max : min + ((max - min) * i) / bins.length)
  bins.forEach((n, i) => rows.push([edge(i), edge(i + 1), i === bins.length - 1, n].join(',')))
  return rows.join('\r\n') + '\r\n'
}
