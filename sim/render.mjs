// Minimal WebGL2 renderer without libraries: boxes and cylinders, one sun with a shadow map.
const VS = `#version 300 es
in vec3 p; in vec3 n; uniform mat4 M, V, L; uniform vec3 S;
out vec3 w, nn, l; out vec4 sh;
void main(){ vec4 q = M * vec4(p * S, 1.); w = q.xyz; l = p * S; nn = mat3(M) * n; sh = L * q; gl_Position = V * q; }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 w, nn, l; in vec4 sh; uniform vec3 C, eye, sun, bg, S; uniform float glow, gloss, shift; uniform int kind; uniform sampler2DShadow sm; out vec4 o;
float shadow(vec3 N){
  vec3 c = sh.xyz / sh.w * .5 + .5; if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
  float b = .0006 + .0016 * (1. - max(dot(N, sun), 0.)), s = 0.; vec2 t = 1. / vec2(textureSize(sm, 0));
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) s += texture(sm, vec3(c.xy + vec2(x, y) * t * 1.1, c.z - b));
  return s / 25.; }
void main(){
  vec3 N = normalize(nn), E = normalize(eye - w), c = C;
  if (kind == 1) { // cardboard box with tape and a label
    vec3 a = abs(l) / S;
    if (a.y > .499 && a.z < .11 || a.x < .5 && a.z < .11 && l.y > S.y * .32 && a.x > .499) c = mix(c, vec3(.80, .68, .47), .8);
    if (l.x > S.x * .499 && l.z > .0 && l.z < S.z * .38 && l.y < S.y * .12 && l.y > -S.y * .3) c = vec3(.93);
    vec3 e = step(vec3(.488), a); if (e.x + e.y + e.z > 1.5) c *= .8;
  }
  if (kind == 2) c *= .9 + .14 * step(.5, fract((l.z - shift) * 5.));           // belt
  if (kind == 3) { vec2 g = abs(fract(w.xz) - .5); float d = min(.5 - g.x, .5 - g.y); c *= 1. - .07 * (1. - smoothstep(.0, .02, d)); }
  if (kind == 4) c *= .75 + .25 * step(.5, fract((l.x + l.y + l.z) * 6.));       // hazard marking
  float d = max(dot(N, sun), 0.) * shadow(N);
  vec3 amb = mix(vec3(.40, .39, .38), vec3(.66, .70, .76), N.y * .5 + .5);
  vec3 r = c * (amb * .82 + vec3(1., .96, .9) * d * .62) + gloss * pow(max(dot(N, normalize(E + sun)), 0.), 40.) * step(.01, d);
  r = mix(r, C * 1.25, glow);
  if (kind == 3) r = mix(r, bg, smoothstep(4.5, 10., length(w.xz - vec2(1., -.4))));
  o = vec4(pow(clamp(r, 0., 1.), vec3(1. / 1.12)), 1.); }`;
const VS2 = `#version 300 es
in vec3 p; uniform mat4 M, L; uniform vec3 S; void main(){ gl_Position = L * M * vec4(p * S, 1.); }`;
const FS2 = `#version 300 es
precision mediump float; void main(){}`;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const k = 1 / Math.hypot(...a); return a.map((x) => x * k); };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const look = (e, t) => { const z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; };
const persp = (f, a, n, r) => { const k = 1 / Math.tan(f / 2); return [k / a, 0, 0, 0, 0, k, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]; };
const ortho = (s, n, r) => [1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (r - n), 0, 0, 0, -(r + n) / (r - n), 1];

function cube() {
  const v = [];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const n = [0, 0, 0]; n[a] = s;
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const p = [0, 0, 0]; p[a] = s / 2; p[(a + 1) % 3] = (i * s) / 2; p[(a + 2) % 3] = j / 2; return p; });
    for (const i of [0, 1, 2, 0, 2, 3]) v.push(...q[i], ...n);
  }
  return v;
}
function cylinder(k = 28) {
  const v = [];
  const P = (i, y) => [Math.cos((i / k) * 2 * Math.PI) / 2, y, Math.sin((i / k) * 2 * Math.PI) / 2];
  for (let i = 0; i < k; i++) {
    const a = P(i, -.5), b = P(i + 1, -.5), c = P(i + 1, .5), d = P(i, .5), na = [a[0] * 2, 0, a[2] * 2], nb = [b[0] * 2, 0, b[2] * 2];
    v.push(...a, ...na, ...c, ...nb, ...b, ...nb, ...a, ...na, ...d, ...na, ...c, ...nb);
    v.push(0, .5, 0, 0, 1, 0, ...c, 0, 1, 0, ...d, 0, 1, 0, 0, -.5, 0, 0, -1, 0, ...a, 0, -1, 0, ...b, 0, -1, 0);
  }
  return v;
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 is not available in this browser');
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const main = program(VS, FS), depth = program(VS2, FS2);
  const mesh = (data) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12); }
    return { vao, n: data.length / 6 };
  };
  const meshes = { box: mesh(cube()), cyl: mesh(cylinder()) };
  const SIZE = 2048, tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SIZE, SIZE);
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]);

  const sun = norm([.55, 1, .5]), centre = [1, .6, -.4];
  const light = mul(ortho(4.2, 1, 16), look(centre.map((c, i) => c + sun[i] * 8), centre));
  let list = [];
  const push = (shape, pos, size, color, o = {}) => {
    const { axis = 'y', yaw = 0, tilt = 0, glow = 0, gloss = .12, kind = 0, shift = 0, shadow = true } = o;
    // columns of the rotation matrix; axis turns a cylinder to x or z
    let X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
    if (axis === 'x') { X = [0, -1, 0]; Y = [1, 0, 0]; } else if (axis === 'z') { Y = [0, 0, 1]; Z = [0, -1, 0]; }
    if (yaw || tilt) {
      const [cy, sy, ct, st] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tilt), Math.sin(tilt)];
      X = [cy, 0, -sy]; Y = [sy * st, ct, cy * st]; Z = [sy * ct, -st, cy * ct];
    }
    list.push({ shape, M: new Float32Array([...X, 0, ...Y, 0, ...Z, 0, ...pos, 1]), size, color, glow, gloss, kind, shift, shadow });
  };
  return {
    box: (pos, size, color, o) => push('box', pos, size, color, o),
    // size: diameter, length along the axis
    cyl: (pos, d, len, color, o) => push('cyl', pos, [d, len, d], color, o),
    begin() { list = []; },
    end({ eye, target, bg }) {
      const pass = (pr, items) => {
        let last;
        for (const it of items) {
          if (it.shape !== last) gl.bindVertexArray(meshes[last = it.shape].vao);
          gl.uniformMatrix4fv(pr.u.M, false, it.M); gl.uniform3fv(pr.u.S, it.size);
          if (pr === main) {
            gl.uniform3fv(pr.u.C, it.color); gl.uniform1f(pr.u.glow, it.glow); gl.uniform1f(pr.u.gloss, it.gloss);
            gl.uniform1i(pr.u.kind, it.kind); gl.uniform1f(pr.u.shift, it.shift);
          }
          gl.drawArrays(gl.TRIANGLES, 0, meshes[it.shape].n);
        }
      };
      list.sort((a, b) => (a.shape < b.shape ? -1 : a.shape > b.shape ? 1 : 0));
      gl.enable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SIZE, SIZE); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.L, false, light);
      pass(depth, list.filter((i) => i.shadow));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(...bg.map((c) => c ** (1 / 1.12)), 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(main.p);
      gl.uniformMatrix4fv(main.u.V, false, mul(persp(.62, canvas.width / canvas.height, .1, 60), look(eye, target)));
      gl.uniformMatrix4fv(main.u.L, false, light);
      gl.uniform3fv(main.u.eye, eye); gl.uniform3fv(main.u.sun, sun); gl.uniform3fv(main.u.bg, bg); gl.uniform1i(main.u.sm, 0);
      pass(main, list);
    },
  };
}
