import { header } from './geometry.ts'
const MiB = 1024 * 1024
const jsonType = 'application/dicom+json'
const dicomType = 'multipart/related; type="application/dicom"; transfer-syntax=*'
type Data = Record<string, { Value?: unknown[] }>
export type Study = { id: string; day: string }
export type RemoteSeries = { id: string; number: string; count?: number }
export type Endpoint = { root: string; token?: string }
export function serviceURL(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw Error('请填写完整的 DICOMweb 服务根地址')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.href.includes('?') ||
    url.href.includes('#') ||
    url.username ||
    url.password
  )
    throw Error('仅支持 HTTPS 或本机 HTTP 根地址，请移除账号、参数和片段')
  return url.href.replace(/\/+$/, '')
}
function field(row: Data, tag: string) {
  const v = row?.[tag]?.Value?.[0]
  return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''
}
function uid(value: string) {
  if (value.length > 64 || !/^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))+$/.test(value))
    throw Error('服务返回的 DICOM UID 缺失或格式错误')
  return value
}
async function body(response: Response, limit: number) {
  if (Number(response.headers.get('content-length')) > limit || !response.body) {
    await response.body?.cancel()
    throw Error('服务响应为空或过大')
  }
  const reader = response.body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let bytes = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > limit) {
      await reader.cancel()
      throw Error('服务响应超出大小限制')
    }
    parts.push(value as Uint8Array<ArrayBuffer>)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

function index(bytes: Uint8Array, marker: string, from = 0) {
  const m = new TextEncoder().encode(marker)
  for (
    let i = bytes.indexOf(m[0], from);
    i !== -1 && i <= bytes.length - m.length;
    i = bytes.indexOf(m[0], i + 1)
  ) {
    let j = 1
    while (j < m.length && bytes[i + j] === m[j]) j++
    if (j === m.length) return i
  }
  return -1
}
export function instanceBody(bytes: Uint8Array<ArrayBuffer>, type: string) {
  if (/^application\/dicom\s*(;|$)/i.test(type)) return bytes
  const match = /;\s*boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(type)
  const boundary = match?.[1] || match?.[2]
  if (
    !/^multipart\/related\s*;/i.test(type) ||
    !boundary ||
    boundary.length > 70 ||
    /[\r\n]/.test(boundary)
  )
    throw Error('需要 DICOM 实例或带 boundary 的 multipart/related')
  const marker = '--' + boundary
  const first = index(bytes, marker + '\r\n')
  const endHeader = index(bytes, '\r\n\r\n', first + marker.length)
  if (first < 0 || endHeader < 0 || endHeader - first > 16384) throw Error('WADO 响应头不完整')
  const headers = new TextDecoder().decode(bytes.subarray(first + marker.length + 2, endHeader))
  if (!/^content-type:\s*application\/dicom\s*(;|$)/im.test(headers))
    throw Error('该分段不是 DICOM 文件')
  const end = index(bytes, '\r\n' + marker, endHeader + 4)
  if (end < 0 || index(bytes, '--', end + 2 + marker.length) !== end + 2 + marker.length)
    throw Error('实例响应被截断或存在多个分段')
  return bytes.subarray(endHeader + 4, end)
}

// 仅向手动选择的根地址发 GET。服务端的 RetrieveURL / BulkDataURI 不参与拼接。
export function dicomweb(config: Endpoint, signal: AbortSignal, request: typeof fetch = fetch) {
  const root = serviceURL(config.root)
  const token = config.token?.trim()
  async function get(path: string, accept: string, limit: number, stop = signal) {
    stop.throwIfAborted()
    const alarm = AbortSignal.timeout(45000)
    const headers = new Headers({ Accept: accept })
    if (token) headers.set('Authorization', 'Bearer ' + token)
    let response: Response
    try {
      response = await request(root + path, {
        method: 'GET',
        headers,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([stop, alarm]),
      })
    } catch {
      stop.throwIfAborted()
      throw Error(
        alarm.aborted ? '请求超时，请缩小查询范围' : '无法访问服务，请核对地址、HTTPS 与跨域设置',
      )
    }
    if (response.status === 204 && accept === jsonType)
      return { bytes: new TextEncoder().encode('[]'), type: jsonType }
    if (response.status !== 200) {
      await response.body?.cancel()
      throw Error(
        [401, 403].includes(response.status)
          ? '没有读取权限，请核对服务授权'
          : '服务返回 HTTP ' + response.status + '，未导入',
      )
    }
    const bytes = await body(response, limit)
    stop.throwIfAborted()
    return { bytes, type: response.headers.get('content-type') || '' }
  }
  async function query(path: string, params: Record<string, string>) {
    const { bytes, type } = await get(path + '?' + new URLSearchParams(params), jsonType, 4 * MiB)
    if (!/^application\/(dicom\+)?json\s*(;|$)/i.test(type))
      throw Error('需要 QIDO 的 DICOM JSON 响应')
    try {
      const rows: unknown = JSON.parse(new TextDecoder().decode(bytes))
      if (!Array.isArray(rows)) throw Error()
      return rows as Data[]
    } catch {
      throw Error('服务返回的检查列表无法解析')
    }
  }
  async function studies(day: string): Promise<Study[]> {
    const args: Record<string, string> = { ModalitiesInStudy: 'CT', limit: '20' }
    if (day) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('检查日期格式有误')
      args.StudyDate = day.replaceAll('-', '')
    }
    const rows = await query('/studies', args)
    return rows
      .slice(0, 20)
      .map((row) => ({ id: uid(field(row, '0020000D')), day: field(row, '00080020') }))
  }
  async function series(study: string): Promise<RemoteSeries[]> {
    const rows = await query('/studies/' + uid(study) + '/series', {
      Modality: 'CT',
      limit: '50',
      includefield: '00201209',
    })
    return rows
      .filter((r) => field(r, '00080060') === 'CT')
      .slice(0, 50)
      .map((r) => {
        const count = Number(field(r, '00201209'))
        return {
          id: uid(field(r, '0020000E')),
          number: field(r, '00200011'),
          count: Number.isInteger(count) && count > 0 ? count : undefined,
        }
      })
  }
  async function retrieve(study: string, series: RemoteSeries, progress: (text: string) => void) {
    if ((series.count ?? 0) > 512) throw Error('该序列超过 512 张，请选择其他序列')
    const path = '/studies/' + uid(study) + '/series/' + uid(series.id) + '/instances'
    const ids = new Set<string>()
    while (true) {
      const list = await query(path, { limit: String(513 - ids.size), offset: String(ids.size) })
      if (!list.length) break
      for (const row of list) {
        const id = uid(field(row, '00080018'))
        if (ids.has(id)) throw Error('实例列表重复，请核对服务分页设置')
        ids.add(id)
        if (ids.size > 512) throw Error('实例超过 512 张，已停止下载')
      }
      if (series.count && ids.size > series.count) throw Error('实例数量与序列目录不符，已停止下载')
    }
    if (!ids.size || (series.count && series.count !== ids.size))
      throw Error('实例数量与序列目录不符，已停止下载')
    const pool = Array.from(ids)
    let frame: string | undefined
    let next = 0,
      total = 0,
      finished = 0
    const files: File[] = new Array(pool.length)
    const siblings = new AbortController()
    const stop = AbortSignal.any([signal, siblings.signal])
    async function lane() {
      while (next < pool.length) {
        stop.throwIfAborted()
        const i = next++,
          id = pool[i]
        const { bytes, type } = await get(path + '/' + id, dicomType, 16 * MiB + 65536, stop)
        const data = instanceBody(bytes, type)
        total += data.length
        if (data.length > 16 * MiB || total > 256 * MiB)
          throw Error('单张超过 16 MiB 或批次超过 256 MiB')
        const file = new File([data], 'ct-' + i + '.dcm', { type: 'application/dicom' })
        const info = await header(file).catch(() => {
          throw Error('返回内容不是受支持的经典 CT')
        })
        stop.throwIfAborted()
        if (info.study !== study || info.series !== series.id || info.sop !== id)
          throw Error('返回切片的检查、序列或实例 UID 不匹配')
        if (!info.frame || (frame && info.frame !== frame))
          throw Error('序列的参考系 UID 缺失或不一致')
        frame = uid(info.frame)
        files[i] = file
        progress('正在接收 CT · ' + ++finished + ' / ' + pool.length)
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(3, pool.length) }, lane))
    } finally {
      siblings.abort()
    }
    return files
  }
  return { studies, series, retrieve }
}
