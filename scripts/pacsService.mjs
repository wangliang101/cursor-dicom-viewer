import { demoRoot, exampleFetch } from '../src/dicomwebSample.ts'

const origin = new URL(demoRoot).origin
export async function respond(req, res) {
  let url
  try {
    url = new URL(req.url, origin)
  } catch {
    res.writeHead(400).end()
    return
  }
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'no-store')
  // WADO 的 Accept 含双引号，跨端口读取会先发送 OPTIONS。
  if (req.method === 'OPTIONS' && url.origin === origin && url.pathname.startsWith('/dicom-web/')) {
    res.setHeader('Access-Control-Allow-Methods', 'GET')
    res.setHeader('Access-Control-Allow-Headers', 'Accept')
    res.setHeader('Access-Control-Max-Age', '300')
    res.writeHead(204).end()
    return
  }
  if (req.method !== 'GET' || url.origin !== origin || !url.pathname.startsWith('/dicom-web/')) {
    res.writeHead(404).end()
    return
  }
  try {
    const response = await exampleFetch(url)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(500).end()
  }
}
