export default async function ({ loc, wait, page, shot }) {
  const pos = (q) => wait((x) => document.querySelector('#position')?.textContent.includes(x), q)
  await pos('实例号 114　Δ 1.2 mm')
  await shot()
  await loc('#stack .canvas').hover()
  await page.mouse.wheel(0, 100)
  await pos('实例号 7　Δ 1.2 mm')
  await loc('#numeric').click()
  await pos('Δ -42.0 mm')
  await loc('#physical').click()
  await pos('实例号 114　Δ 1.2 mm')
}
