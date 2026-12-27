import { niftiExample } from '../../src/niftiSample.ts'

// 接续第 31 章最后的胸部体模 MPR，切换数据时让 PET 和已有 CT 掩膜同时处于活动状态。
export default async function ({ page, loc, wait, txt, click, assert }) {
  const count = (n) => wait((n) => document.querySelector('#count')?.textContent === String(n), n)
  const enterMPR = async (title) => {
    await wait(
      (title) =>
        document.querySelector('.case[aria-pressed=true] b')?.textContent === title &&
        document.querySelector('#status')?.textContent === '已就绪',
      title,
    )
    await click('MPR')
    await loc('#voxel').waitFor()
    await count(0)
    assert.equal(await loc('#pet-layer').count(), 0)
  }
  await click('融合示例')
  await wait(() => document.querySelector('#pet-value')?.textContent === '8800 Bq/mL')
  const gl = await loc('#pet-layer').evaluateHandle((el) => el.getContext('webgl2'))
  await click('分割')
  await count(739)
  const exportSeg = page.getByRole('button', { name: '导出 SEG', exact: true })
  assert(await exportSeg.isEnabled())

  await loc('input[aria-label="本地影像"]').setInputFiles({
    name: 'switch.nii',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(niftiExample()),
  })
  await enterMPR('NIfTI · 3D 标量')
  assert(await gl.evaluate((ctx) => ctx.isContextLost()), '换源应释放 PET 的 WebGL 上下文')
  await gl.dispose()
  assert.equal(await loc('#fusion, #seg-io').count(), 0)
  assert.equal(await txt('#voxel'), '1400.5')

  // 冠状面像素间距 1 × 2 mm。半径 2 mm 的圆盘覆盖中行 5 格、上下各 1 格。
  const box = await loc('#coronal .canvas svg circle[r="2.5"]').first().boundingBox()
  assert(box)
  await click('画笔')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await count(7)
  assert.equal(await txt('#mm3'), '14.0 mm³')
  assert.equal(await exportSeg.count(), 0)
  await click('撤销笔画')
  await count(0)
  assert.equal(await loc('#mm3').count(), 0)

  await click('按物理位置')
  await enterMPR('胸部体模')
  await loc('#fusion').waitFor()
  assert(await exportSeg.isDisabled(), '原 CT 选区不应随新序列恢复')
  assert(await page.getByRole('button', { name: '重做笔画' }).isDisabled())
}
