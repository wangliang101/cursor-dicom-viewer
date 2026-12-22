// 用原生参考线的实际端点确定手柄，避免依赖窗格大小或写死坐标。
export async function rotationHandle(page, id) {
  const target = page.locator('#' + id + ' .canvas svg line')
  await target.first().waitFor({ state: 'attached' })
  const [x, y, cx, cy] = await target.evaluateAll((lines) => {
    const length = (line) =>
      Math.hypot(
        line.x1.baseVal.value - line.x2.baseVal.value,
        line.y1.baseVal.value - line.y2.baseVal.value,
      )
    const line = lines.toSorted((a, b) => length(b) - length(a))[0]
    const svg = line.ownerSVGElement
    const center = svg.querySelector('circle[r="2.5"]')
    const r = svg.getBoundingClientRect()
    return [
      r.x + (line.x1.baseVal.value + line.x2.baseVal.value) / 2,
      r.y + (line.y1.baseVal.value + line.y2.baseVal.value) / 2,
      r.x + center.cx.baseVal.value,
      r.y + center.cy.baseVal.value,
    ]
  })
  await page.mouse.move(x, y)
  await page
    .locator('#' + id + ' .canvas svg circle[r="5"]')
    .first()
    .waitFor({ timeout: 4000 })
  return (radians) =>
    page.mouse.move(
      cx + (x - cx) * Math.cos(radians) - (y - cy) * Math.sin(radians),
      cy + (y - cy) * Math.cos(radians) + (x - cx) * Math.sin(radians),
    )
}
