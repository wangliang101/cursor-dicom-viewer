import { makeSlice } from './phantom.ts'

// 内存演练与本机 HTTP 服务共用同一个小型合成检查，只生成本次请求的切片。
export const demoRoot = 'http://127.0.0.1:8046/dicom-web'
const stem = '2.25.1836450873264587699923148765'
export const study = stem + '.1',
  series = stem + '.2',
  date = '20250101'
const instances = Array.from({ length: 15 }, (_, i) => stem + '.4.' + (86 + i))
function json(data: unknown[]) {
  return new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/dicom+json' },
  })
}
function tag(vr: string, value: string | number) {
  return { vr, Value: [value] }
}
export const exampleFetch: typeof fetch = async (input, init) => {
  init?.signal?.throwIfAborted()
  const url = new URL(String(input))
  const path = url.pathname.slice('/dicom-web'.length)
  const dir = '/studies/' + study + '/series'
  const list = dir + '/' + series + '/instances'
  if (path === '/studies') {
    const day = url.searchParams.get('StudyDate')
    return json(
      day && day !== date ? [] : [{ '0020000D': tag('UI', study), '00080020': tag('DA', date) }],
    )
  }
  if (path === dir)
    return json([
      {
        '0020000E': tag('UI', series),
        '00080060': tag('CS', 'CT'),
        '00200011': tag('IS', 1),
        '00201209': tag('IS', instances.length),
      },
    ])
  if (path === list) {
    const start = Number(url.searchParams.get('offset') || 0)
    return json(
      instances
        .slice(start, start + Number(url.searchParams.get('limit') || 512))
        .map((id) => ({ '00080018': tag('UI', id) })),
    )
  }
  const i = instances.indexOf(path.slice(list.length + 1))
  if (path.startsWith(list + '/') && i >= 0) {
    const file = makeSlice(85 + i)
    return new Response(
      new Blob(['--lesson\r\nContent-Type: application/dicom\r\n\r\n', file, '\r\n--lesson--\r\n']),
      {
        headers: {
          'Content-Type': 'multipart/related; type="application/dicom"; boundary="lesson"',
        },
      },
    )
  }
  return new Response(null, { status: 404 })
}
