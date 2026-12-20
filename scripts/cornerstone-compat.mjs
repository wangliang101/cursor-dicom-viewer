// 5.29.8 的两个局部修正。升级后先在未修正的包上复验 tests/browser/23.mjs。
// 仅处理 Vite 读入的两个 ESM 模块，不改安装目录或用户的全局鼠标事件。
const rules = [
  {
    file: '/tools/CrosshairsTool.js',
    match: 'angle = Math.round(angle * 100) / 100;',
    replacement: '', // 小角度也交给原生矩阵变换，显示时再舍入。
  },
  {
    file: '/eventListeners/mouse/mouseDownListener.js',
    match: 'function mouseDownListener(evt) {',
    replacement: `function mouseDownListener(evt) {
      if (doubleClickState.doubleClickTimeout && doubleClickState.mouseUpEvent &&
          state.element !== evt.currentTarget) {
        _doStateMouseDownAndUp();
      }`,
  },
]
export function cornerstoneCompat(version) {
  if (version !== '5.29.8') throw Error('请复核 Cornerstone 工具包的跨窗双击与旋转精度修正')
  return {
    name: 'dicom-studio:cornerstone-5.29.8',
    transform(source, id) {
      const path = id.replaceAll('\\', '/').split('?')[0]
      const rule = rules.find(({ file }) => path.endsWith('/@cornerstonejs/tools/dist/esm' + file))
      if (!rule) return
      const parts = source.split(rule.match)
      if (parts.length !== 2) throw Error('请复核 Cornerstone 兼容处理 ' + rule.file)
      return { code: parts.join(rule.replacement), map: null }
    },
  }
}
