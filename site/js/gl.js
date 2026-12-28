// Ekran kartıyla (WebGL2) çizmek için küçük yardımcılar. Videolar bunlarla çizilir (space.js, film.js).

const FULL_SCREEN = `#version 300 es
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  at = corner * .5 + .5; gl_Position = vec4(corner, 0., 1.);
}`;

export function openCanvas(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false });
  if (!gl) throw new Error('no webgl2');
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return gl;
}

export const closeCanvas = (gl) => gl.getExtension('WEBGL_lose_context')?.loseContext();

// Bütün ekranı boyayan program; fragment, at (0-1) noktasının rengini bulur. Dönen fonksiyon değerleri
// verir ve çizer: sayı, dizi, { texture } ya da üçerli { list } olabilir. mesh ({ array, draw }) verilirse ekran yerine onu çizer.
export function createProgram(gl, fragment, vertex = FULL_SCREEN) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(program).map((shader) => gl.getShaderInfoLog(shader));
    throw new Error(`shader failed: ${logs.join(' ')}`);
  }
  const places = {};
  const empty = gl.createVertexArray();

  return (values, { target = null, width = gl.drawingBufferWidth, height = gl.drawingBufferHeight, mesh } = {}) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    let unit = 0;
    for (const [name, value] of Object.entries(values)) {
      const place = (places[name] ??= gl.getUniformLocation(program, name));
      if (value?.texture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, value.texture);
        gl.uniform1i(place, unit++);
      } else if (value?.list) gl.uniform3fv(place, value.list);
      else if (value?.length === 9) gl.uniformMatrix3fv(place, false, value);
      else if (value?.length) gl[`uniform${value.length}fv`](place, value);
      else gl.uniform1f(place, value);
    }
    gl.bindVertexArray(mesh?.array ?? empty);
    if (mesh) mesh.draw();
    else gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// source: resim (ImageBitmap, tuval) ya da { data, width, height, format }. wrap: kenarda ne olacağı.
export function createTexture(gl, source, { wrapX = 'CLAMP_TO_EDGE', wrapY = 'CLAMP_TO_EDGE', mipmap = true } = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  if (source.data) {
    const [inner, format, type] = {
      orbit: [gl.RG16F, gl.RG, gl.FLOAT],
      grey: [gl.R8, gl.RED, gl.UNSIGNED_BYTE],
      colour: [gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE],
    }[source.format];
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, source.width, source.height, 0, format, type, source.data);
  } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl[wrapX]);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl[wrapY]);
  return { texture };
}

// İçine çizilen, sonra resim gibi kullanılan ara tuval.
export function createTarget(gl, width, height) {
  const { texture } = createTexture(gl, { data: new Uint8Array(width * height * 4), width, height, format: 'colour' });
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return {
    texture,
    target,
    width,
    height,
    shrink() {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(target);
    },
  };
}
