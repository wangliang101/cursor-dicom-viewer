import { respond } from '../scripts/pacsService.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dicomweb, instanceBody, serviceURL } from '../src/dicomweb.ts'
import { exampleFetch, study, series, demoRoot } from '../src/dicomwebSample.ts'
import { makeSlice } from '../src/phantom.ts'
import { header } from '../src/geometry.ts'
const create = (request, signal = new AbortController().signal) =>
  dicomweb({ root: demoRoot, token: 'example-only' }, signal, request)
const noop = () => {}
const item = { id: series, number: '1', count: 15 }

test('日期过滤、实例分页、三路并发和身份核对', async () => {
  let n = 0,
    high = 0
  const api = create(async (url, init) => {
    assert.equal(init.headers.get('Authorization'), 'Bearer example-only')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    const u = new URL(url)
    if (u.pathname.endsWith('/instances')) u.searchParams.set('limit', '4')
    if (!u.pathname.includes('/instances/')) return exampleFetch(u, init)
    high = Math.max(high, ++n)
    await new Promise((r) => setTimeout(r, 4))
    n--
    return exampleFetch(u, init)
  })
  assert.deepEqual(await api.studies('2025-01-02'), [])
  assert.deepEqual(await api.studies('2025-01-01'), [{ id: study, day: '20250101' }])
  assert.deepEqual(await api.series(study), [item])
  const received = []
  const files = await api.retrieve(study, item, (v) => received.push(v))
  assert.equal(received.length, 15)
  assert.equal(high, 3)
  assert.equal(files.length, 15)
  const all = await Promise.all(files.map((file) => header(file)))
  assert.equal(new Set(all.map((f) => f.sop)).size, 15)
  assert(all.every((f) => f.study === study && f.series === series))
})
test('拒绝带口令、参数及非本机明文服务，不允许把 UID 变成路径', async () => {
  for (const root of [
    'http://server/',
    'https://a:b@example.org',
    'https://server?token=123',
    'https://server/#abc',
    'file:///tmp/dicom',
  ])
    assert.throws(() => serviceURL(root))
  assert.equal(serviceURL('https://example.org/pacs/'), 'https://example.org/pacs')
  await assert.rejects(create(exampleFetch).series('1.2/3'), /UID/)
  for (const status of [401, 403])
    await assert.rejects(create(async () => new Response(null, { status })).studies(''), /权限/)
  const job = new AbortController()
  job.abort()
  await assert.rejects(create(exampleFetch, job.signal).studies(''), { name: 'AbortError' })
})
test('分离一份二进制 DICOM，拒绝截断、多段与错误媒体类型', () => {
  const mime = 'multipart/related; boundary="item"'
  const raw = (s) => new TextEncoder().encode(s)
  const prefix = '--item\r\nContent-Type: application/dicom\r\n\r\n'
  const pixel = '\0\n3\r\n'
  const b = raw(prefix + pixel + '\r\n--item--\r\n')
  assert.deepEqual(instanceBody(b, mime), raw(pixel))
  assert.deepEqual(instanceBody(b, 'application/dicom'), b)
  assert.throws(() => instanceBody(b.slice(0, -5), mime), /截断/)
  assert.throws(
    () => instanceBody(raw(prefix + 'one\r\n' + prefix + 'two\r\n--item--'), mime),
    /多个/,
  )
  assert.throws(() => instanceBody(b, 'text/html'))
})
test('缺片、重复目录、超限、实例错位均不返回部分序列', async () => {
  const get = (request, count) => create(request).retrieve(study, { ...item, count }, noop)
  const mixed = async (url, init) => {
    if (!String(url).endsWith('.4.87')) return exampleFetch(url, init)
    const raw = Buffer.from(await makeSlice(86).arrayBuffer())
    const frame = study.slice(0, -1) + '3'
    assert(raw.includes(frame))
    raw[raw.indexOf(frame) + frame.length - 1] = 57
    return new Response(raw, { headers: { 'Content-Type': 'application/dicom' } })
  }
  await assert.rejects(get(mixed, 15), /参考系/)
  await assert.rejects(get(exampleFetch, 16), /数量/)
  await assert.rejects(get(exampleFetch, 12), /数量/)
  await assert.rejects(get(exampleFetch, 513), /512/)
  await assert.rejects(
    get((url, init) => exampleFetch(String(url).replace(/offset=\d+/, 'offset=0'), init), 16),
    /重复/,
  )
  await assert.rejects(
    get(
      (url, init) =>
        String(url).includes('/instances/')
          ? new Response(makeSlice(75), { headers: { 'Content-Type': 'application/dicom' } })
          : exampleFetch(url, init),
      15,
    ),
    /不匹配/,
  )
  await assert.rejects(
    create(async () => new Response('[]', { headers: { 'Content-Length': 10 ** 8 } })).studies(''),
    /过大/,
  )
})

test('本机服务允许跨端口 WADO Accept 预检，拒绝写入', async () => {
  const headers = new Headers()
  const res = {
    setHeader: (k, v) => headers.set(k, v),
    writeHead(code) {
      this.code = code
      return this
    },
    end() {},
  }
  const url = '/dicom-web/studies/1.2/series/3.4/instances/5.6'
  await respond({ url, method: 'OPTIONS' }, res)
  assert.equal(res.code, 204)
  assert.equal(headers.get('Access-Control-Allow-Methods'), 'GET')
  assert.equal(headers.get('Access-Control-Allow-Headers'), 'Accept')
  await respond({ url, method: 'POST' }, res)
  assert.equal(res.code, 404)
})
