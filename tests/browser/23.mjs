import { rotationHandle } from '../crosshairs.mjs'
import { writeFileSync } from 'node:fs'

export default async function ({ page, click, wait, assert, loc, shot, drag }) {
  const ids = ['axial', 'coronal', 'sagittal']
  const initial = [
    [0, 0, -1],
    [0, -1, 0],
    [1, 0, 0],
  ]
  const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0)
  const degrees = (a, b) => (Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) * 180) / Math.PI
  const frames = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))),
          ),
        ),
    )
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  await click('定位')
  // 相机事件提供独立的期望值，不能只比较来自同一份 React 状态的两个标签。
  await page.evaluate(
    ({ ids, initial }) => {
      window.cameraNormals = initial
      window.presses = []
      ids.forEach((id, i) => {
        const el = document.querySelector('#' + id + ' .canvas')
        el.addEventListener('CORNERSTONE_CAMERA_MODIFIED', (e) => {
          window.cameraNormals[i] = [...e.detail.camera.viewPlaneNormal]
        })
        el.addEventListener(
          'mousedown',
          (e) => {
            window.presses.push({
              id,
              t: performance.now(),
              clientX: e.clientX,
              clientY: e.clientY,
            })
          },
          true,
        )
      })
    },
    { ids, initial },
  )
  const history = []
  async function read(label) {
    await frames()
    const data = await page.evaluate((ids) => {
      const panes = ids.map((id) => document.getElementById(id))
      return {
        world: document.querySelector('#world').textContent,
        ijk: document.querySelector('#ijk').textContent,
        value: document.querySelector('#voxel').textContent,
        active: document.querySelector('.angles [aria-current=true]')?.dataset.plane,
        camera: window.cameraNormals,
        labels: panes.map((el) => el.querySelector('.angle-value')?.textContent || '0.0°'),
        angles: ids.map((id) => document.querySelector('[data-plane=' + id + '] b').textContent),
        collisions: panes
          .filter(
            (el) =>
              el.querySelector('.caption').getBoundingClientRect().right >
              el.querySelector('.compass span').getBoundingClientRect().left,
          )
          .map((el) => el.id),
      }
    }, ids)
    assert.deepEqual(data.labels, data.angles, label + ' 窗内与右栏不一致')
    assert.deepEqual(
      data.angles,
      data.camera.map((n, i) => degrees(n, initial[i]).toFixed(1) + '°'),
      label + ' 相机倾角',
    )
    assert.deepEqual(data.collisions, [], label + ' 标题遮挡方位')
    data.camera.forEach((n, i) => assert(Math.abs(dot(n, data.camera[(i + 1) % 3])) < 1e-4))
    history.push({ label, ...data })
    return data
  }
  const reset = async () => {
    await click('回正')
    const s = await read('回正')
    assert.deepEqual(s.angles, ['0.0°', '0.0°', '0.0°'])
    return s
  }
  async function turn(id, rad, steps, before, sample = false) {
    const arc = await rotationHandle(page, id)
    await page.mouse.down()
    let previous = 0
    const moved = (s, i) => degrees(before.camera[i], s.camera[i])
    for (let j = 1; j <= steps; j++) {
      await arc((rad * j) / steps)
      if (sample && j % 10 === 0) {
        const part = await read(id + ' 慢拖 ' + j)
        const angle = moved(part, (ids.indexOf(id) + 1) % 3)
        assert(angle > previous + 0.35, '连续慢拖没有产生旋转')
        previous = angle
      }
    }
    await page.mouse.up()
    const after = await read(id + ' 转动 ' + steps + ' 步')
    assert.equal(after.active, id)
    assert.equal(after.world, before.world, '旋转不应移动交点')
    ids.forEach((name, i) => {
      const change = moved(after, i)
      if (name === id) assert(change < 0.01, '操作面应固定')
      else
        assert(
          Math.abs(change - (Math.abs(rad) * 180) / Math.PI) < 1.3,
          name + ' 实际旋转 ' + change,
        )
    })
    return after
  }
  // 先确定轴位点击的坐标与世界交点，再在同窗移动，结束本轮双击等待。
  await frames()
  await loc('#axial .canvas').click()
  await loc('#axial .canvas').hover({ position: { x: 10, y: 10 } })
  const origin = await read('单击轴位')
  // 在 COR 的原生 mousedown 前同步回放 AX 点击，避免远程调用或 GPU 绘制占满 400 ms。
  await page.evaluate(() => {
    const { clientX, clientY } = window.presses.pop()
    const axial = document.querySelector('#axial .canvas')
    document.addEventListener(
      'pointerdown',
      () => {
        for (const type of ['mousedown', 'mouseup', 'click']) {
          axial.dispatchEvent(
            new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX,
              clientY,
              detail: 1,
              buttons: type === 'mousedown' ? 1 : 0,
            }),
          )
        }
      },
      { once: true, capture: true },
    )
  })
  await turn('coronal', 0.55, 10, origin)
  const presses = await page.evaluate(() => window.presses)
  assert.deepEqual(
    presses.map((p) => p.id),
    ['axial', 'coronal'],
  )
  const interval = presses[1].t - presses[0].t
  console.log('跨窗按下间隔', interval, 'ms')
  assert(interval < 400, '本轮未覆盖双击等待窗口')
  await reset()
  await page.setViewportSize({ width: 1019, height: 768 })
  await frames()
  const start = await read('窄四窗')
  const cor = await turn('coronal', 2.98, 30, start)
  await shot()
  const sag = await turn('sagittal', 0.58, 12, cor)
  const ax = await turn('axial', -0.37, 12, sag)
  await click('MPR')
  assert.deepEqual((await read('三窗')).angles, ax.angles)
  await click('MPR + VR')
  await wait(() => document.querySelector('#vr .canvas')?.dataset.quality === 'full')
  await drag('#vr .canvas', 48, 36)
  assert.deepEqual((await read('VR 旋转')).angles, ax.angles)
  await click('调窗')
  await click('启用定位 / 斜切')
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('放大 coronal')
  await wait(() => document.querySelector('#coronal canvas')?.clientWidth > 900)
  const coarse = await turn('coronal', 0.08, 2, await reset())
  const fine = await turn('coronal', 0.08, 40, await reset(), true)
  assert(degrees(coarse.camera[0], fine.camera[0]) < 0.4, '同一条弧线不应因事件频率而改变终点')
  await click('MPR + VR')
  await wait(() => !document.querySelector('#primary').dataset.solo)
  assert.deepEqual((await read('还原布局')).angles, fine.angles)
  await reset()
  await page.setViewportSize({ width: 1019, height: 768 })
  await frames()
  const rotated = await turn('axial', 0.344, 9, await read('定位前'))
  const box = await loc('#axial .canvas').boundingBox()
  // 体模轴位是正方形，窄四窗上下有留边。两处颜色都近黑，只有第一处有体素。
  const air = [
    Math.round(box.x + box.width * 0.78),
    Math.round(box.y + box.height / 2 - box.width * 0.4),
  ]
  const margin = [Math.round(box.x + box.width * 0.67), Math.round(box.y + 9)]
  const center = async () => {
    const c = await loc('#axial .canvas svg circle[r="2.5"]').boundingBox()
    return [c.x + c.width / 2, c.y + c.height / 2]
  }
  const at = async (target) => {
    const pos = await center()
    assert(Math.hypot(pos[0] - target[0], pos[1] - target[1]) < 1, '交点没有跟到鼠标位置')
  }
  const mouse = page.mouse
  await mouse.click(...air)
  const jump = await read('斜切后单击空气')
  assert.equal(jump.value, '-1000')
  assert.notEqual(jump.world, rotated.world)
  for (const [i, normal] of jump.camera.entries()) {
    const drift = Math.hypot(...normal.map((value, j) => value - rotated.camera[i][j]))
    assert(drift < 1e-10, ids[i] + ' 定位时法向变化 ' + drift)
  }
  await at(air)
  await mouse.click(...margin)
  await page.waitForTimeout(450)
  assert.equal((await read('轻点留边')).world, jump.world)
  await mouse.click(...margin, { delay: 500 })
  assert.equal((await read('长按留边')).world, jump.world)
  await at(air)
  await click('定位标记球')
  const marker = await read('球心')
  const startPoint = (await center()).map(Math.round)
  await mouse.move(...startPoint)
  await mouse.down()
  await mouse.move(...margin, { steps: 10 })
  const edge = await read('越界拖动')
  assert.notEqual(edge.world, marker.world)
  assert.notEqual(edge.value, '体外')
  await mouse.move(...startPoint, { steps: 10 })
  await mouse.up()
  const back = await read('拖回球心')
  assert.equal(back.ijk, marker.ijk)
  assert.equal(back.value, '1400')
  await at(startPoint)
  await mouse.dblclick(...air)
  await wait(() => document.querySelector('#primary').dataset.solo === 'axial')
  await page.keyboard.press('Escape')
  await wait(() => !document.querySelector('#primary').dataset.solo)
  assert.equal((await read('双击还原')).world, back.world)
  await click('调窗')
  await mouse.click(...air)
  await page.waitForTimeout(450)
  assert.equal((await read('调窗不定位')).world, back.world)
  writeFileSync('artifacts/angles.json', JSON.stringify({ interval, history }, null, 2))
}
