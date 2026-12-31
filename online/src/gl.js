// A thin layer over WebGL2: programs with typed uniforms, vertex layouts, textures, render targets.
// Everything is rebuilt from scratch when a phone takes the context away, so nothing here is kept.
export function kit(gl) {
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const empty = gl.createVertexArray();
  const blank = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, blank);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  let current = null;

  function program(vs, fs) {
    const p = { gl: gl.createProgram(), u: null, ok: false };
    const sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([t, src]) => {
      const s = gl.createShader(t);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + src);
      gl.compileShader(s); gl.attachShader(p.gl, s);
      return s;
    });
    gl.linkProgram(p.gl);
    p.ready = () => {
      if (p.ok) return true;
      if (par && !gl.getProgramParameter(p.gl, par.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(p.gl, gl.LINK_STATUS)) {
        if (gl.isContextLost()) return false;
        throw new Error(sh.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p.gl));
      }
      p.u = {};
      let unit = 0;
      gl.useProgram(p.gl); current = p;
      for (let i = 0, n = gl.getProgramParameter(p.gl, gl.ACTIVE_UNIFORMS); i < n; i++) {
        const a = gl.getActiveUniform(p.gl, i), at = gl.getUniformLocation(p.gl, a.name), name = a.name.replace('[0]', '');
        p.u[name] = { type: a.type, at, unit: a.type === gl.SAMPLER_2D ? unit++ : 0 };
        if (a.type === gl.SAMPLER_2D) gl.uniform1i(at, p.u[name].unit);
      }
      return p.ok = true;
    };
    return p;
  }
  function use(p, vals) {
    if (current !== p) { gl.useProgram(p.gl); current = p; }
    for (const k in vals) {
      const u = p.u[k], v = vals[k];
      if (!u) continue;
      switch (u.type) {
        case gl.FLOAT: v.length ? gl.uniform1fv(u.at, v) : gl.uniform1f(u.at, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.at, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.at, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.at, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.at, false, v.length === 9 ? v : [...v[0], ...v[1], ...v[2]]); break;
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + u.unit); gl.bindTexture(gl.TEXTURE_2D, v || blank); break;
        default: gl.uniform1i(u.at, v);
      }
    }
  }
  // attributes: [location, count, type, normalized, byte offset, stride, integer?] over one buffer
  function mesh(data, attrs, mode, count, dynamic) {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    for (const [at, n, type, normed, off, stride] of attrs) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, n, gl[type], normed, stride || 0, off || 0);
    }
    gl.bindVertexArray(null);
    return { vao, buf, mode: gl[mode], count };
  }
  function draw(m, count = m.count, first = 0) {
    gl.bindVertexArray(m.vao);
    gl.drawArrays(m.mode, first, count);
  }
  const quad = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const verts = (mode, n) => { gl.bindVertexArray(empty); gl.drawArrays(gl[mode], 0, n); };

  function picture(img, { srgb = true, wrap = true } = {}) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  }
  function target(w, h, depth) {
    const tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hdr) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); else gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { tex, fb, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); if (rb) gl.deleteRenderbuffer(rb); } };
  }
  function into(t, w, h) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : w, t ? t.h : h);
  }
  return { gl, hdr, program, use, mesh, draw, quad, verts, picture, target, into };
}
