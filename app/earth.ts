// Draws the Earth on a canvas with WebGL, the browser's own 3D graphics. Every pixel asks: which place on the ball is
// here, is it day or night there, and how close is it to the edge?
const VERTEX = `
attribute vec2 corner;
varying vec2 at;
void main() { at = corner; gl_Position = vec4(corner, 0.0, 1.0); }`;

const FRAGMENT = `
precision highp float;
varying vec2 at;
uniform sampler2D day, night;
uniform float tilt, turn, size;
const float PI = 3.14159265;
void main() {
  vec2 p = vec2(at.x, -at.y) / size; // the Earth's edge is at distance 1
  float d = length(p);
  vec3 sun = normalize(vec3(-0.55, -0.45, 0.7));
  if (d > 1.0) { // air glowing around the edge, brighter on the sunny side
    float glow = pow(max(0.0, 1.0 - (d - 1.0) / (1.0 / size - 1.0)), 3.0);
    float lit = 0.55 + 0.45 * dot(normalize(p), normalize(sun.xy));
    float a = glow * lit * 0.95;
    gl_FragColor = vec4(vec3(0.35, 0.65, 1.0) * a, a);
    return;
  }
  vec3 n = vec3(p, sqrt(1.0 - d * d));
  // Undo the tilt and the turn, to find the place on the map.
  float back = n.z * cos(tilt) - n.y * sin(tilt);
  float y = n.y * cos(tilt) + n.z * sin(tilt);
  float x = n.x * cos(turn) - back * sin(turn);
  float z = n.x * sin(turn) + back * cos(turn);
  vec2 map = vec2(atan(x, z) / (2.0 * PI) + 0.5, asin(clamp(y, -1.0, 1.0)) / PI + 0.5);
  float light = dot(n, sun);
  vec3 sunny = texture2D(day, map).rgb * (0.35 + 1.0 * max(light, 0.0));
  vec3 dark = texture2D(night, map).rgb * vec3(1.7, 1.45, 1.1) + vec3(0.01, 0.015, 0.05);
  vec3 color = mix(dark, sunny, smoothstep(-0.12, 0.25, light));
  color += vec3(0.3, 0.6, 1.0) * pow(1.0 - n.z, 3.0) * (0.35 + 0.65 * max(light + 0.3, 0.0));
  float edge = smoothstep(1.0, 0.99, d);
  gl_FragColor = vec4(mix(vec3(0.35, 0.65, 1.0), color, edge), 1.0);
}`;

/** The Earth fills this part of its canvas; the rest is glow. */
export const EARTH_SIZE = 0.84;

/** Returns a function that draws the Earth at a given angle, or null if this browser has no WebGL. */
export function makeEarth(canvas: HTMLCanvasElement, onReady: () => void): { draw: (tilt: number, turn: number) => void; stop: () => void } | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const place = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1f(place("size"), EARTH_SIZE);

  let loaded = 0;
  let stopped = false;
  ["day", "night"].forEach((name, i) => {
    gl.uniform1i(place(name), i);
    const photo = new Image();
    photo.onload = () => {
      if (stopped) return;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const fit of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, fit, gl.LINEAR);
      if (++loaded === 2) onReady();
    };
    photo.src = `/hero/earth-${name}.webp`;
  });
  const [tiltAt, turnAt] = [place("tilt"), place("turn")];
  return {
    draw(tilt, turn) {
      if (loaded < 2) return;
      const pixels = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2));
      if (canvas.width !== pixels) { canvas.width = pixels; canvas.height = pixels; gl.viewport(0, 0, pixels, pixels); }
      gl.uniform1f(tiltAt, tilt);
      gl.uniform1f(turnAt, turn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    stop() { stopped = true; },
  };
}
