// Perspective grid over the lake. The inverse-depth spacing gives the far
// shore the same pixel density as the near edge even on portrait screens.
const vertex = `#version 300 es
precision highp float;
precision highp int;
in vec2 point;
uniform float clockTime, shore, aspect, camera;
uniform int water, ocean;
out vec3 normal;
out float roughness;

void wave(vec2 d,float k,float amplitude,vec2 p,inout vec3 result){
 float phase=k*dot(d,p)-sqrt(9.81*k)*clockTime;
 result+=vec3(sin(phase),cos(phase)*d*k)*amplitude;
}
void main(){
 normal=vec3(0.0,1.0,0.0);
 roughness=0.0;
 if(water==0){gl_Position=vec4(point,0.,1.);return;}
 float inverseZ=mix(.002, .36, point.y);
 float z=1./inverseZ;
 float x=point.x*z*aspect*0.56;
 vec2 pos=vec2(x+camera*2.,z);
 float fade=smoothstep(.002,.13,inverseZ);
 vec3 h=vec3(0.);
 if(ocean!=0){
   // Swells travel toward the beach (negative Z).
   wave(normalize(vec2(.08,-1.)),3.1,.018,pos,h);
   wave(normalize(vec2(-.25,-1.)),5.5,.007,pos,h);
 }
 wave(vec2(.24,.97),2.5,.008,pos,h);
 wave(vec2(-.55,.84),4.3,.005,pos,h);
 wave(vec2(.75,.66),7.2,.002,pos,h);
 wave(vec2(.12,-.99),12.4,.0015,pos,h);
 wave(vec2(-.35,.94),19.1,.00065,pos,h);
 normal=normalize(vec3(-h.y,1.,-h.z));
 roughness=fade;
 float y=(1.-2.*shore)*z-(1.0-h.x*fade)*1.785714+0.0035714*z;
 gl_Position=vec4(x/(aspect*.56),y,0.,z);
}`
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 screen, crop, center;
uniform sampler2D photo;
uniform float horizon, camera, clockTime;
uniform int water, ocean;
in vec3 normal;
in float roughness;
out vec4 color;
void main(){
 vec2 uv=(vec2(gl_FragCoord.x,screen.y-gl_FragCoord.y)/screen-.5)*crop+center;
 uv.x+=camera*.021;
 if(water==0){color=texture(photo,uv); return;}
 vec3 n=normalize(normal);
 float dist=max(0.,uv.y-horizon);
 vec2 ripple=vec2(n.x*.085,n.z*.28)*roughness;
 if(ocean!=0){
   float swell=sin(uv.x*10.+clockTime*2.2)+.4*sin(uv.x*23.-clockTime*1.8);
   float swash=smoothstep(.72,.87,uv.y)*(1.-smoothstep(.9,.97,uv.y));
   float sea=1.-smoothstep(.72,.84,uv.y);
   vec2 sampleAt=uv+sea*ripple*.135;
   sampleAt.y+=swash*swell*.009;
   vec3 base=texture(photo,sampleAt).rgb;
   float sun=exp(-abs(uv.x-.22)*14.)*sea;
   float shine=smoothstep(.018,.096,n.z)*roughness*sea;
   color=vec4(base+shine*(vec3(.047,.066,.072)+sun*vec3(.58,.4,.16)),1.);
   return;
 }
 vec2 reflected=vec2(uv.x,horizon-dist)+ripple;
 vec3 reflection=texture(photo,reflected).rgb;
 vec3 deep=texture(photo,uv+vec2(ripple.x,-ripple.y)*.42).rgb;
 float f=.04+.96*pow(clamp(1.-dist-n.z,0.,1.),5.);
 vec3 surface=mix(deep,reflection*vec3(.82,.91,.99),roughness*(.12+.48*f));
 surface+=max(reflection-.65,vec3(0.))*max(0.,n.z)*roughness;
 color=vec4(surface,1.);
}`
function makeGrid() {
  const rows = 100,
    cols = 192
  const points = [-1, -1, 3, -1, -1, 3]
  const indices: number[] = []
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const v = points.length / 2
      points.push((i / cols) * 2 - 1, j / rows)
      if (j && i) indices.push(v - cols - 2, v - cols - 1, v, v, v - 1, v - cols - 2)
    }
  return { points: new Float32Array(points), indices: new Uint16Array(indices) }
}

export function renderWater(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  horizon: number,
  anchor: number,
  ocean: boolean,
  onLost: () => void,
) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  })
  if (!gl) throw Error('no WebGL2')
  const program = gl.createProgram()!
  const texture = gl.createTexture(),
    vertices = gl.createBuffer(),
    elements = gl.createBuffer()
  let frame = 0
  let previous = 0,
    seconds = 0,
    camera = 0,
    target = 0
  const move = (e: PointerEvent) => {
    target = (e.clientX / window.innerWidth - 0.5) * 2
  }
  const reset = () => {
    target = 0
  }
  const visibility = () => {
    cancelAnimationFrame(frame)
    previous = 0
    if (!document.hidden) frame = requestAnimationFrame(draw)
  }
  const cleanup = () => {
    cancelAnimationFrame(frame)
    canvas.removeEventListener('webglcontextlost', onLost)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerout', reset)
    gl.useProgram(null)
    gl.deleteBuffer(vertices)
    gl.deleteBuffer(elements)
    gl.deleteTexture(texture)
    gl.deleteProgram(program)
    // Each mount owns its canvas. Release the context when the scene is replaced.
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const mesh = makeGrid()
  function draw(now: number) {
    if (!gl) return
    frame = requestAnimationFrame(draw)
    if (previous && now - previous < 39) return
    seconds += previous ? Math.min(0.12, (now - previous) / 1000) : 0
    previous = now
    const ratio = Math.min(devicePixelRatio, 1.5, 1750 / canvas.clientWidth, 1160 / canvas.clientHeight)
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio)),
      height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      gl.viewport(0, 0, width, height)
    }
    const aspect = width / height,
      imageAspect = img.naturalWidth / img.naturalHeight
    const x = 0.945 * Math.min(1, aspect / imageAspect),
      y = 0.945 * Math.min(1, imageAspect / aspect)
    const cy = horizon - (horizon - 0.5) * y
    camera += (target - camera) * 0.042
    gl.uniform2f(uniform('screen'), width, height)
    gl.uniform2f(uniform('crop'), x, y)
    gl.uniform2f(uniform('center'), 0.5 + (1 - x) * (anchor - 0.5), cy)
    gl.uniform1i(uniform('ocean'), ocean ? 1 : 0)
    gl.uniform1f(uniform('camera'), camera)
    gl.uniform1f(uniform('clockTime'), seconds * 0.58)
    gl.uniform1f(uniform('shore'), horizon)
    gl.uniform1f(uniform('horizon'), horizon)
    gl.uniform1f(uniform('aspect'), aspect)
    gl.uniform1i(uniform('water'), 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.uniform1i(uniform('water'), 1)
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0)
  }
  try {
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const reason = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        throw Error(reason || 'shader compilation failed')
      }
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program) || 'link error')
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
    gl.bufferData(gl.ARRAY_BUFFER, mesh.points, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)
    const pos = gl.getAttribLocation(program, 'point')
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)
    gl.enableVertexAttribArray(pos)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    canvas.addEventListener('webglcontextlost', onLost)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerout', reset)
    document.addEventListener('visibilitychange', visibility)
    visibility()
    return cleanup
  } catch (err) {
    cleanup()
    throw err
  }
}
