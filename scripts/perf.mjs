import { rotationHandle } from '../tests/crosshairs.mjs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { makeSlice, DEPTH } from '../src/phantom.ts'
import { resolve } from 'node:path'
const env = process.env
const outDir = resolve(env.PERF_DIST || 'dist')
if (!existsSync(outDir + '/index.html')) throw Error('请先 npm run build')
const duration = Number(env.PERF_MS || 2000)
const dpr = Number(env.PERF_DPR || 2)
const sw = env.PERF_SW === '1'
const server = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
let browser
const results = []
const pct = (values, p) =>
  values.length
    ? +values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1].toFixed(1)
    : null
try {
  browser = await chromium.launch({
    channel: env.BROWSER_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined),
    args: sw ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu'],
  })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: dpr,
  })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message.slice(0, 160))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const url = new URL('http://127.0.0.1:' + server.httpServer.address().port)
  if (env.PERF_ADAPTIVE === '1') url.searchParams.set('vr', 'adaptive')
  await page.goto(url.href)
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#vr .canvas')?.dataset.cut === 'off')
  await ready()
  const large = env.PERF_LARGE === '1'
  if (large) {
    const dir = 'artifacts/perf-dicom'
    mkdirSync(dir, { recursive: true })
    const paths = []
    for (let i = 0; i < DEPTH; i++) {
      const f = makeSlice(i, 512, true),
        path = resolve(dir, f.name)
      writeFileSync(path, new Uint8Array(await f.arrayBuffer()))
      paths.push(path)
    }
    await page.locator('input[type=file]').setInputFiles(paths)
    await page.waitForFunction(
      () =>
        document.querySelector('.case b')?.textContent === 'Phantom 512' &&
        document.querySelector('#status')?.textContent === '已就绪',
    )
    await click('MPR + VR')
    await ready()
    await page.getByText('512 × 512 × 144', { exact: true }).waitFor()
  }
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2'),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  console.log(browser.version(), gpu)
  await page.evaluate(() => {
    const events = {}
    window.perf = events
    let state
    events.start = (tool, pane) => {
      state = { tool, pane, inputs: [], rendered: [], start: performance.now() }
    }
    events.finish = () => {
      const s = state
      state = null
      return s
    }
    function input(e) {
      if (
        state &&
        ((e.type === 'pointermove' && e.buttons === 1 && state.tool !== '滚轮') ||
          (e.type === 'wheel' && state.tool === '滚轮') ||
          (e.type === 'click' && state.tool === '单击'))
      )
        state.inputs.push(e.timeStamp)
    }
    for (const event of ['pointermove', 'wheel', 'click'])
      window.addEventListener(event, input, true)
    for (const el of document.querySelectorAll('#primary .canvas')) {
      el.addEventListener('CORNERSTONE_IMAGE_RENDERED', () => {
        if (state)
          state.rendered.push([
            el.parentElement.id,
            performance.now(),
            state.inputs.length,
            el.dataset.quality || '',
          ])
      })
    }
  })
  const dims = await page.locator('#dims').innerText()
  const quantum = async (n) =>
    page.evaluate(
      (n) =>
        new Promise((done) => {
          const f = () => (--n ? requestAnimationFrame(f) : done())
          requestAnimationFrame(f)
        }),
      n,
    )
  const tasks = ['单击', '滚轮', '定位', '平移', '调窗', 'VR']
  if (await page.locator('#orientation').count()) tasks.push('斜切')
  for (const tool of tasks) {
    if (env.PERF_ONLY && !env.PERF_ONLY.split(',').includes(tool)) continue
    await click('复位')
    if (!large) await click('定位标记球')
    if (tool !== 'VR') await click(['单击', '滚轮', '斜切'].includes(tool) ? '定位' : tool)
    const id = tool === 'VR' ? 'vr' : 'axial',
      pane = ['定位', '单击', '斜切'].includes(tool) ? 'coronal' : id
    const box = await page.locator('#' + id + ' .canvas').boundingBox()
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await quantum(8)
    const start = () => page.evaluate(([t, p]) => window.perf.start(t, p), [tool, pane])
    if (tool === '单击') {
      const prev = await page.locator('#ijk').innerText()
      await start()
      await page.mouse.click(x + 20, y + 20)
      await page.waitForFunction((p) => document.querySelector('#ijk').textContent !== p, prev)
    } else {
      const wheel = tool === '滚轮'
      const rotate = tool === '斜切' ? await rotationHandle(page, id) : null
      if (!wheel) await page.mouse.down()
      const move = async (t) =>
        rotate
          ? rotate(0.72 * Math.sin(t / 280))
          : wheel
            ? page.mouse.wheel(0, Math.floor(t / 400) % 2 === 0 ? 60 : -60)
            : page.mouse.move(x + 85 * Math.sin(t / 230), y + 70 * Math.sin(t / 155))
      for (let t = -300; t <= 0; t += 30) await move(t)
      await quantum(3)
      await start()
      const begin = performance.now()
      let now = begin
      do {
        await move(now - begin)
        const gap = 8 - (performance.now() - now)
        if (gap >= 1) await delay(gap)
        now = performance.now()
      } while (now - begin < duration)
      if (!wheel) await page.mouse.up()
    }
    await quantum(7)
    const { inputs, rendered } = await page.evaluate(() => window.perf.finish())
    const render = rendered.filter(([k, , n]) => k === pane && n > 0)
    const frames = render.filter((r, i) => !i || r[2] !== render[i - 1][2])
    const waits = frames.map(([, at, n]) => at - inputs[n - 1])
    const gaps = frames.slice(1).map(([, t], i) => t - frames[i][1])
    const ms = inputs.at(-1) - inputs[0]
    const fps =
      ms > 0
        ? +((frames.filter(([, at]) => at <= inputs.at(-1)).length * 1000) / ms).toFixed(1)
        : null
    const counts = Object.fromEntries(
      ['axial', 'coronal', 'sagittal', 'vr'].map((k) => [
        k,
        rendered.filter(([id]) => id === k).length,
      ]),
    )
    const row = {
      tool,
      policy: await page.locator('#vr .canvas').getAttribute('data-policy'),
      inputs: inputs.length,
      frames: frames.length,
      fps,
      intervalP50: pct(gaps, 0.5),
      intervalP95: pct(gaps, 0.95),
      delayP50: pct(waits, 0.5),
      delayP95: pct(waits, 0.95),
      counts,
      interactive: frames.filter((r) => r[3] === 'interactive').length,
    }
    console.log(JSON.stringify(row))
    results.push(row)
  }
  mkdirSync('artifacts', { recursive: true })
  writeFileSync(
    'artifacts/' + (env.PERF_NAME || 'perf') + '.json',
    JSON.stringify(
      { browser: browser.version(), gpu, dims, dpr, duration, results, errors },
      null,
      2,
    ),
  )
  if (errors.length) throw Error(errors[0])
  if (!results.length) throw Error('没有匹配的性能场景')
  if (await page.locator('#orientation').count()) {
    for (const row of results) {
      if (!row.frames) throw Error(row.tool + ' 未检测到目标窗更新')
      if (row.tool !== 'VR' && row.counts.vr > 0) throw Error(row.tool + ' 导致额外的 VR 重绘')
    }
  }
} finally {
  await browser?.close()
  await new Promise((r) => server.httpServer.close(r))
}
