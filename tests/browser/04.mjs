export default async function ({ loc, wait, page, shot, assert }) {
  await loc('#numeric').click()
  const pos = (q) => wait((x) => document.querySelector('#position')?.textContent.includes(x), q)
  await pos('Δ -42.0 mm')
  await shot()
  await loc('#stack .canvas').hover()
  await page.mouse.wheel(0, -110)
  await pos('第 77 /')
  const jump = (i) => loc('[aria-label="切片"]').fill(String(i))
  await jump(1)
  await pos('第 1 /')
  await page.mouse.wheel(0, -110)
  await pos('第 1 /')
  await jump(144)
  await pos('第 144 /')
  await jump(110)
  await jump(90)
  await pos('实例号 90')
  const slider = loc('[aria-label="切片"]')
  for (const [key, n] of [
    ['End', 144],
    ['ArrowRight', 144],
    ['Home', 1],
    ['ArrowLeft', 1],
  ]) {
    await slider.press(key)
    await pos('第 ' + n + ' /')
    assert.equal(await slider.inputValue(), String(n))
  }
}
