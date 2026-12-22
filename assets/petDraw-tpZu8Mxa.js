import{d as e,h as t,t as n}from"./index-BPzJEiwF.js";var r=`#version 300 es
uniform vec3 topLeft, topRight, bottomLeft;
out vec3 ijk;
void main(){
  vec2 uv = vec2(gl_VertexID == 1 ? 2. : 0.,gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1.,0.,1.);
  ijk = topLeft + uv.x*(topRight-topLeft) + (1.-uv.y)*(bottomLeft-topLeft);
}`,i=`#version 300 es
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
}`;function a(a,o,s,c){let l=o.getContext(`webgl2`,{antialias:!1,depth:!1,alpha:!0,premultipliedAlpha:!1});if(!l)throw Error(`PET 叠加需要 WebGL 2`);let u=l,d=new AbortController,f=d.signal,p=0,m=u.createTexture(),h=u.createProgram(),g=new ResizeObserver(S);function _(){f.aborted||(d.abort(),cancelAnimationFrame(p),g.disconnect(),a.signal.removeEventListener(`abort`,_),u.deleteTexture(m),u.deleteProgram(h),u.isContextLost()||u.getExtension(`WEBGL_lose_context`)?.loseContext())}if(!h||!m||!u.getExtension(`OES_texture_float_linear`))throw _(),Error(`当前设备不支持浮点纹理线性插值，无法叠加 PET`);let v=new Map,y=e=>{let t=v.get(e)??u.getUniformLocation(h,e);if(!t)throw Error(`PET 着色器参数无效`);return v.set(e,t),t},b;function x(){if(p=0,f.aborted||a.signal.aborted||!b)return;let e=o.getBoundingClientRect();if(!e.width||!e.height)return;let r=Math.min(1,2048/Math.max(e.width,e.height)),i=Math.max(1,Math.round(e.width*r)),c=Math.max(1,Math.round(e.height*r));(o.width!==i||o.height!==c)&&(o.width=i,o.height=c),u.clear(u.COLOR_BUFFER_BIT),u.uniform1i(y(`cyan`),+b.cyan),u.uniform1f(y(`upper`),s.peak*b.range/100);let l=[];for(let r of n){if(b.solo&&b.solo!==r||r===`coronal`&&b.slab)continue;let n=a.ortho(r),o=n.canvas.getBoundingClientRect();if(!o.width||!o.height)continue;let d=(e,r)=>t(s,n.canvasToWorld([e,r]));u.uniform3fv(y(`topLeft`),d(0,0)),u.uniform3fv(y(`topRight`),d(o.width,0)),u.uniform3fv(y(`bottomLeft`),d(0,o.height)),u.viewport(Math.round((o.left-e.left)*i/e.width),Math.round((e.bottom-o.bottom)*c/e.height),Math.round(o.width*i/e.width),Math.round(o.height*c/e.height)),u.drawArrays(u.TRIANGLES,0,3),l.push(r)}let d=l.join(` `);o.dataset.planes!==d&&(o.dataset.planes=d)}function S(){!p&&!f.aborted&&(p=requestAnimationFrame(()=>{try{x()}catch{_(),c()}}))}try{for(let[e,t]of[[u.VERTEX_SHADER,r],[u.FRAGMENT_SHADER,i]]){let n=u.createShader(e);if(!n)throw Error(`创建 PET 着色器失败`);u.shaderSource(n,t),u.compileShader(n),u.attachShader(h,n),u.deleteShader(n)}if(u.linkProgram(h),!u.getProgramParameter(h,u.LINK_STATUS))throw Error(`PET 着色器不可用`);if(u.useProgram(h),Math.max(...s.size)>u.getParameter(u.MAX_3D_TEXTURE_SIZE))throw Error(`PET 超出设备三维纹理上限`);let t=u.TEXTURE_3D;u.bindTexture(t,m);for(let e of[u.TEXTURE_WRAP_S,u.TEXTURE_WRAP_T,u.TEXTURE_WRAP_R])u.texParameteri(t,e,u.CLAMP_TO_EDGE);if(u.texParameteri(t,u.TEXTURE_MIN_FILTER,u.LINEAR),u.texParameteri(t,u.TEXTURE_MAG_FILTER,u.LINEAR),u.texImage3D(t,0,u.R32F,...s.size,0,u.RED,u.FLOAT,s.values),u.getError()!==u.NO_ERROR)throw Error(`PET 上传失败，请检查三维纹理容量`);u.uniform3fv(y(`low`),s.bounds[0]),u.uniform3fv(y(`high`),s.bounds[1]),o.addEventListener(`webglcontextlost`,c,{signal:f}),a.signal.addEventListener(`abort`,_,{once:!0});for(let t of a.views)g.observe(t.element),t.element.addEventListener(e.IMAGE_RENDERED,S,{signal:f});return{detach:_,update(e){b=e,S()}}}catch(e){throw _(),e}}export{a as attachPET};