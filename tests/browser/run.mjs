import { chromium } from 'playwright'
import { preview } from 'vite'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'

const out = 'artifacts'
mkdirSync(out, { recursive: true })
const chosen = process.argv[2]
const tracing = process.env.TRACE === '1'
const save = (passed) =>
  writeFileSync(
    out + '/results.json',
    JSON.stringify({ passed, browser: browser?.version(), result }, null, 2),
  )
const chapters = readdirSync('tests/browser')
  .filter((x) => /^\d\d\.mjs$/.test(x) && (!chosen || x === chosen + '.mjs'))
  .sort()
assert.ok(chapters.length, '没有匹配到章节')
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
const useSystem =
  process.env.BROWSER_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
let browser
const result = []
save(false)
try {
  browser = await chromium.launch({
    headless: true,
    channel: useSystem,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  console.log('Chromium', browser.version())
  for (const f of chapters) {
    const id = f.slice(0, 2)
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    })
    if (tracing) await context.tracing.start({ screenshots: true, snapshots: true, sources: true })
    const page = await context.newPage(),
      errors = []
    page.setDefaultTimeout(30000)
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.stack?.slice(0, 470))
    })
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) errors.push('非本地请求')
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.log(msg.text().slice(0, 160))
    })
    const loc = (q) => page.locator(q)
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    const txt = (q) => loc(q).innerText()
    const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 35000 })
    const shot = async () => page.screenshot({ path: out + '/' + id + '.png' })
    const drag = async (q, dx, dy, steps = 5) => {
      const b = await loc(q).boundingBox()
      const x = b.x + b.width * 0.5,
        y = b.y + b.height * 0.5
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps })
      await page.mouse.up()
    }
    // Locator.screenshot 会把邻近的十字线、标题和标注一起截入。只读影像本身。
    const canvasShot = async (q) =>
      loc(q).screenshot({
        style:
          '#resources, .pane > :not(.canvas) {visibility: hidden !important} .canvas svg {visibility: hidden !important}',
      })
    const pixels = async (q) => PNG.sync.read(await canvasShot(q)).data
    const loaded = async (q) => {
      const deadline = Date.now() + 12000
      for (;;) {
        const a = await pixels(q)
        let dark = 0,
          bright = 0
        for (let i = 0; i < a.length; i += 4) {
          if (a[i] < 24) dark++
          if (a[i] > 130) bright++
        }
        if (dark > 50 && bright > 50) return a
        assert(Date.now() < deadline, q + ' 画布缺少结构 ' + dark + '/' + bright)
      }
    }
    const start = Date.now()
    try {
      const { default: test } = await import('./' + f)
      await page.goto(
        Number(id) < 18 ? base + '?layout=2d' : id === '19' ? base + '?diagnostics' : base,
      )
      await test({
        page,
        loc,
        click,
        txt,
        wait,
        shot,
        drag,
        pixels,
        canvasShot,
        loaded,
        assert,
        base,
      })
      assert.deepEqual(errors, [])
      result.push({ id, ms: Date.now() - start, passed: true })
      console.log('PASS ch' + id, Date.now() - start + ' ms')
    } catch (e) {
      result.push({ id, ms: Date.now() - start, passed: false, error: e.message })
      save(false)
      if (tracing)
        await context.tracing.stop({ path: out + '/' + id + '-trace.zip' }).catch(() => {})
      await page.screenshot({ path: out + '/' + id + '-failed.png' }).catch(() => {})
      console.error(
        'FAIL ch' + id,
        await loc('body')
          .innerText()
          .then((x) => x.slice(0, 550))
          .catch(() => ''),
      )
      throw e
    } finally {
      await context.close()
    }
  }
  save(true)
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
