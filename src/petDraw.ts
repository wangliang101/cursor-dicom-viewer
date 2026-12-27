import { Enums } from '@cornerstonejs/core'
import { planes, type Scene } from './volume.ts'
import { toIndex, type PET } from './petGrid.ts'

export type Display = { range: number; cyan: boolean; slab: boolean; solo: string }

// 顶点着色器把各窗左上、右上和左下转换成 PET 连续索引。
// 正交投影下屏幕坐标到世界坐标是仿射映射，斜切也适用。
const vertex = `#version 300 es
uniform vec3 topLeft, topRight, bottomLeft;
out vec3 ijk;
void main(){
  vec2 uv = vec2(gl_VertexID == 1 ? 2. : 0.,gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1.,0.,1.);
  ijk = topLeft + uv.x*(topRight-topLeft) + (1.-uv.y)*(bottomLeft-topLeft);
}`
const fragment = `#version 300 es
precision highp float;
uniform highp sampler3D volume;
uniform vec3 low, high;
uniform float upper;
uniform bool cyan;
in vec3 ijk;
out vec4 color;
void main(){
  if (any(lessThan(ijk,low)) || any(greaterThanEqual(ijk,high))) discard;
  vec3 uvw = (ijk + .5) / vec3(textureSize(volume,0));
  float t = clamp(texture(volume,uvw).r / upper,0.,1.);
  vec3 c = cyan
    ? mix(vec3(.05,.13,.88),vec3(.0,1.,.98),smoothstep(.0,.65,t))
    : mix(vec3(.53,.0,.51),vec3(1.,.26,.01),smoothstep(.02,.48,t));
  c = mix(c,cyan ? vec3(.85,1.,1.) : vec3(1.,1.,.43), smoothstep(.47,1.,t));
  color = vec4(c, smoothstep(.0,.48,t));
}`

export function attachPET(scene: Scene, canvas: HTMLCanvasElement, pet: PET, fail: () => void) {
  const context = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    alpha: true,
    premultipliedAlpha: false,
  })
  if (!context) throw Error('PET 叠加需要 WebGL 2')
  const gl = context
  const events = new AbortController()
  const signal = events.signal
  let pending = 0
  const texture = gl.createTexture()
  const program = gl.createProgram()
  const observer = new ResizeObserver(schedule)
  function detach() {
    if (signal.aborted) return
    events.abort()
    cancelAnimationFrame(pending)
    observer.disconnect()
    scene.signal.removeEventListener('abort', detach)
    gl.deleteTexture(texture)
    gl.deleteProgram(program)
    if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if (!program || !texture || !gl.getExtension('OES_texture_float_linear')) {
    detach()
    throw Error('当前设备不支持浮点纹理线性插值，无法叠加 PET')
  }
  const locations = new Map<string, WebGLUniformLocation>()
  const u = (name: string) => {
    const location = locations.get(name) ?? gl.getUniformLocation(program, name)
    if (!location) throw Error('PET 着色器参数无效')
    locations.set(name, location)
    return location
  }
  let mode: Display
  function draw() {
    pending = 0
    if (signal.aborted || scene.signal.aborted || !mode) return
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    // 只分配一个叠加画布，限制极大屏或高 DPR 设备的片元数量。
    const scale = Math.min(1, 2048 / Math.max(rect.width, rect.height))
    const w = Math.max(1, Math.round(rect.width * scale)),
      h = Math.max(1, Math.round(rect.height * scale))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform1i(u('cyan'), +mode.cyan)
    gl.uniform1f(u('upper'), (pet.peak * mode.range) / 100)
    const painted = []
    for (const id of planes) {
      if ((mode.solo && mode.solo !== id) || (id === 'coronal' && mode.slab)) continue
      const view = scene.ortho(id)
      const box = view.canvas.getBoundingClientRect()
      if (!box.width || !box.height) continue
      const corner = (x: number, y: number) => toIndex(pet, view.canvasToWorld([x, y]))
      gl.uniform3fv(u('topLeft'), corner(0, 0))
      gl.uniform3fv(u('topRight'), corner(box.width, 0))
      gl.uniform3fv(u('bottomLeft'), corner(0, box.height))
      gl.viewport(
        Math.round(((box.left - rect.left) * w) / rect.width),
        Math.round(((rect.bottom - box.bottom) * h) / rect.height),
        Math.round((box.width * w) / rect.width),
        Math.round((box.height * h) / rect.height),
      )
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      painted.push(id)
    }
    const planesKey = painted.join(' ')
    if (canvas.dataset.planes !== planesKey) canvas.dataset.planes = planesKey
  }
  function schedule() {
    if (!pending && !signal.aborted)
      pending = requestAnimationFrame(() => {
        try {
          draw()
        } catch {
          detach()
          fail()
        }
      })
  }
  try {
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw Error('创建 PET 着色器失败')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('PET 着色器不可用')
    gl.useProgram(program)
    if (Math.max(...pet.size) > gl.getParameter(gl.MAX_3D_TEXTURE_SIZE))
      throw Error('PET 超出设备三维纹理上限')
    const target = gl.TEXTURE_3D
    gl.bindTexture(target, texture)
    for (const parameter of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(target, parameter, gl.CLAMP_TO_EDGE)
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage3D(target, 0, gl.R32F, ...pet.size, 0, gl.RED, gl.FLOAT, pet.values)
    if (gl.getError() !== gl.NO_ERROR) throw Error('PET 上传失败，请检查三维纹理容量')
    gl.uniform3fv(u('low'), pet.bounds[0])
    gl.uniform3fv(u('high'), pet.bounds[1])
    canvas.addEventListener('webglcontextlost', fail, { signal })
    scene.signal.addEventListener('abort', detach, { once: true })
    for (const view of scene.views) {
      observer.observe(view.element)
      view.element.addEventListener(Enums.Events.IMAGE_RENDERED, schedule, { signal })
    }
    return {
      detach,
      update(next: Display) {
        mode = next
        schedule()
      },
    }
  } catch (e) {
    detach()
    throw e
  }
}
