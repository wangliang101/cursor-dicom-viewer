// 每次先在原工具下轻点画布，不等 400ms 双击窗口，立即换工具并实际拖动。
export async function checkPairs({ page, click, wait, loc, assert, drag }) {
  const results = []
  for (const layout of ['MPR + VR', 'MPR', '2D']) {
    const stack = layout === '2D'
    const q = stack ? '#stack .canvas' : '#axial .canvas'
    const tools = ['调窗', '缩放', '平移', '测量']
    if (!stack) tools.unshift('定位')
    await wait(() => document.querySelector('#status')?.innerText.includes('已就绪'))
    await click(layout)
    await wait(
      (layout) =>
        document.querySelector('#primary').dataset.layout === layout &&
        document.querySelector('#status').innerText.includes('已就绪') &&
        (layout !== 'MPR + VR' ||
          document.querySelector('#vr .canvas')?.dataset.quality === 'full'),
      layout,
    )
    await click('复位')
    await loc(q).evaluate((el) => {
      window.pairListeners = new AbortController()
      const opts = { signal: window.pairListeners.signal }
      window.pairTimes = []
      el.addEventListener('mousedown', (e) => window.pairTimes.push(e.timeStamp), opts)
      el.addEventListener(
        'CORNERSTONE_CAMERA_MODIFIED',
        ({ detail }) => {
          window.pairBefore ??= detail.previousCamera
          window.pairAfter = detail.camera
        },
        opts,
      )
    })
    const snapshot = (clear) =>
      loc(q).evaluate(async (el, clear) => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        if (clear) window.pairBefore = window.pairAfter = null
        const a = window.pairBefore,
          b = window.pairAfter
        return {
          ms: window.pairTimes.at(-1) - window.pairTimes.at(-2),
          tool: document.querySelector('#primary').dataset.tool,
          voi: ['窗宽', '窗位'].map((name) =>
            Number(document.querySelector('[aria-label="' + name + '"]').value),
          ),
          probe:
            document.querySelector('#world')?.textContent ??
            document.querySelector('#position').textContent,
          ruler: [...el.parentElement.querySelectorAll('.ruler text')].map((t) =>
            parseFloat(t.textContent),
          ),
          normals: [...document.querySelectorAll('#primary [data-normal]')].map(
            (n) => n.dataset.normal,
          ),
          zoom: b ? b.parallelScale / a.parallelScale : 1,
          pan: b ? Math.hypot(...b.focalPoint.map((x, i) => x - a.focalPoint[i])) : 0,
        }
      }, clear)
    // 复位会触发各窗重绘，先让首帧完成，计时只包含轻点、切换和下一次按下。
    await snapshot(true)
    const box = await loc(q).boundingBox()
    const position = { x: box.width / 2 + 45, y: box.height / 2 - 34 }
    const signs = {}
    for (const from of tools)
      for (const to of tools) {
        if (from === to) continue
        const name = layout + ' ' + from + ' → ' + to
        const sign = (signs[to] = -(signs[to] || -1))
        await click(from)
        // 慢设备上上一轮定位可能晚于两帧才提交。用球心作为旧值，等偏心点击的实际结果。
        if (from === '定位') {
          await click('定位标记球')
          await wait(() => document.querySelector('#ijk').textContent === '51 · 84 · 92')
        }
        await loc(q).click({ position })
        if (from === '定位')
          await wait(() => document.querySelector('#ijk').textContent !== '51 · 84 · 92')
        const before = await snapshot(true)
        await click(to)
        await drag(q, sign * 24, -sign * 18, 4)
        if (to === '定位')
          await wait((old) => document.querySelector('#world').textContent !== old, before.probe)
        const after = await snapshot(false)
        const changed = [
          after.probe !== before.probe && '定位',
          after.voi.join() !== before.voi.join() && '调窗',
          Math.abs(after.zoom - 1) > 0.005 && '缩放',
          after.pan > 0.5 && '平移',
          after.ruler.length > before.ruler.length && '测量',
        ].filter(Boolean)
        results.push({
          name,
          ms: Math.round(after.ms),
          changed,
          before: before.probe,
          after: after.probe,
        })
        assert(after.ms > 0, name + ' 缺少两次真实按下')
        assert.equal(before.tool, from, name)
        assert.equal(after.tool, to, name)
        assert.deepEqual(changed, [to], name + ' 实际 ' + changed.join(','))
        assert.deepEqual(after.normals, before.normals, name + ' 误旋转')
        if (to === '调窗')
          assert.deepEqual(after.voi, [before.voi[0] + 96 * sign, before.voi[1] + 54 * sign], name)
        if (to === '测量') assert(after.ruler.pop() > 1, name)
        assert.deepEqual(after.ruler, before.ruler, name + ' 既有测量变化')
      }
    // CI 偶发编译或慢帧不会使单次超时误报为工具失效。每种布局至少一轮覆盖双击等待窗口。
    assert(
      results.slice(-tools.length * (tools.length - 1)).some((x) => x.ms < 400),
      layout + ' 未覆盖快速切换',
    )
    await page.evaluate(() => window.pairListeners.abort())
  }
  assert.equal(results.length, 52)
  return results
}
