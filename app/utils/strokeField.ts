// The moving strokes behind every page. Strokes run along paths and never stop. They are painted small,
// one pixel per cell, then a shader turns each cell into a square dot whose size follows the paint.
//
// Scenes:
//   home      many strokes narrow into a wide stream, which keeps gathering into the word "pyco"
//   narrowing the same, but into a slim line for each [data-lane] element on the page
//   straight  slim lines only, straight across the page
//
// Elements marked [data-clear] (at most two) are kept free of dots.

export type StrokeScene = 'home' | 'narrowing' | 'straight'

type Point = [number, number]

interface Stroke {
  path: Point[]
  ink: number
  alpha: number
  width: number
  length: number // share of the path
  phase: number
  speed: number // paths per second
  joins: boolean // fades out as it merges into the stream
}

interface Box { x: number; y: number; w: number; h: number }

interface Scene {
  strokes: Stroke[]
  word?: ReturnType<typeof createWord>
  sway: number // how far the paint undulates, in cells
}

const CELL = 3 // CSS pixels per dot
const DOT = 2
const STEP = 3 // path points sit this many cells apart
const NARROW = 760 // CSS pixels, matches the breakpoint in main.css
const STILL = 6 // the moment shown when reduced motion is on
const FONT = '"Geist Mono", ui-monospace, monospace'
const TAU = Math.PI * 2

// The paint canvas uses its colour channels as inks
const BLUE = 0
const PALE = 1
const DEEP = 2
const INKS = ['#f00', '#0f0', '#00f']

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const ease = (v: number) => {
  v = clamp(v)
  return v * v * (3 - 2 * v)
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(w))
  canvas.height = Math.max(1, Math.ceil(h))
  return canvas
}

// ---- Paths and strokes

/** Resample a path so its points are STEP apart, which makes an index a distance. */
function resample(path: Point[]): Point[] {
  const out: Point[] = [path[0]!]
  let need = STEP
  for (let i = 1; i < path.length; i++) {
    let [x, y] = path[i - 1]!
    const [x1, y1] = path[i]!
    let left = Math.hypot(x1 - x, y1 - y)
    while (left >= need) {
      const k = need / left
      x += (x1 - x) * k
      y += (y1 - y) * k
      out.push([x, y])
      left -= need
      need = STEP
    }
    need -= left
  }
  return out
}

/** Draw the part of a path between a and b, both 0 to 1. */
function drawPath(g: CanvasRenderingContext2D, path: Point[], a: number, b: number) {
  const n = path.length - 1
  const from = a * n
  const to = b * n
  if (to <= from) return
  const at = (u: number): Point => {
    const i = Math.min(n - 1, Math.floor(u))
    const [x, y] = path[i]!
    const [x1, y1] = path[i + 1]!
    return [x + (x1 - x) * (u - i), y + (y1 - y) * (u - i)]
  }
  g.beginPath()
  g.moveTo(...at(from))
  for (let i = Math.floor(from) + 1; i < to; i++) g.lineTo(...path[i]!)
  g.lineTo(...at(to))
  g.stroke()
}

/** Where a stroke's tail is on its path at time t. Strokes start and end beyond the path's ends. */
const tail = (s: Stroke, t: number) => ((s.phase + t * s.speed) % 1) * (1 + s.length) - s.length

const TAPER = [0.3, 0.75, 1, 1, 0.6]

function drawStrokes(g: CanvasRenderingContext2D, strokes: Stroke[], t: number) {
  for (const s of strokes) {
    g.strokeStyle = INKS[s.ink]!
    g.lineWidth = s.width
    const start = tail(s, t)
    const part = s.length / TAPER.length
    TAPER.forEach((strength, i) => {
      const a = start + i * part
      const b = a + part
      if (b <= 0 || a >= 1) return
      const u = (a + b) / 2
      let alpha = s.alpha * strength * ease(t * 0.8 + 0.3 - u * 1.1) // the page fills in from the left
      if (s.joins) alpha *= 1 - ease((u - 0.35) / 0.65)
      if (alpha < 0.03) return
      g.globalAlpha = Math.min(1, alpha)
      drawPath(g, s.path, clamp(a), clamp(b))
    })
  }
}

interface Feed {
  speed: number // cells per second
  every: number // cells between strokes
  length: number // cells
  blue: number // blue and pale are cumulative shares, the rest is deep blue
  pale: number
  joins?: boolean
}

/** Strokes spaced along one path. */
function feed(r: () => number, path: Point[], o: Feed): Stroke[] {
  const L = path.length * STEP
  const count = Math.max(1, Math.round(L / o.every))
  const phase = r()
  return Array.from({ length: count }, (_, k) => {
    const pick = r()
    const length = (o.length * (0.6 + r() * 0.8)) / L
    return {
      path,
      ink: pick < o.blue ? BLUE : pick < o.pale ? PALE : DEEP,
      alpha: 0.55 + r() * 0.45,
      width: 0.95 + r() * 1.45,
      length,
      phase: phase + (k + r() * 0.3) / count,
      speed: o.speed / L / (1 + length),
      joins: !!o.joins,
    }
  })
}

interface Stream {
  y: number // centre of the stream
  band: number // its height
  lanes: number // paths side by side in the stream
  lines: number // paths that set out towards it
  start: number // x where the paths begin
  end: number // x where they have fully joined
  top: number // the range they set out from
  bottom: number
  wobble: [number, number] // least and extra waviness, as shares of the height
}

/** Paths that set out from the left edge and narrow into a stream. A few carry on across the page. */
function narrow(r: () => number, W: number, H: number, s: Stream) {
  const through: Point[][] = []
  const joining: Point[][] = []
  for (let i = 0; i < s.lines; i++) {
    const lane = Math.floor((i * s.lanes) / s.lines)
    const carriesOn = Math.floor(((i + 1) * s.lanes) / s.lines) > lane
    const share = (i + 0.5) / s.lines
    const yEnd = s.y + ((carriesOn ? (lane + 0.5) / s.lanes : share) - 0.5) * s.band
    const yStart = s.top + (s.bottom - s.top) * (share * 1.05 - 0.025)
    const wobble = H * (s.wobble[0] + r() * s.wobble[1])
    const phase = r() * TAU
    const waves = 3 + r() * 4
    const run = s.end - s.start
    const stop = carriesOn ? W + 20 : s.start + run * (0.41 + r() * 0.58)
    const path: Point[] = []
    for (let x = s.start; x <= stop; x += 5) {
      const u = (x - s.start) / run
      const apart = 1 - ease(u * 1.04)
      path.push([x, yEnd + (yStart - yEnd + Math.sin(u * waves + phase) * wobble) * apart])
    }
    const even = resample(path)
    if (even.length > 4) (carriesOn ? through : joining).push(even)
  }
  return { through, joining }
}

// ---- The word

const WORD = 'pyco'
// Each letter gathers, holds and is drawn off in turn, left to right, so the stream is never empty.
const DELAY = 0.8
const GATHER = 2.3
const HOLD = 10
const DISSOLVE = 2.2
const LAG = 3 // seconds from the first letter to the last
const CYCLE = GATHER + HOLD + DISSOLVE

/** sin(k * x + shift(row)) over a grid, from one table per axis, so no pixel needs its own sine. */
function ripple(cols: number, rows: number, k: number, shift: (row: number) => number) {
  const sinX = new Float32Array(cols)
  const cosX = new Float32Array(cols)
  const sinY = new Float32Array(rows)
  const cosY = new Float32Array(rows)
  for (let j = 0; j < rows; j++) {
    sinY[j] = Math.sin(shift(j))
    cosY[j] = Math.cos(shift(j))
  }
  return {
    move(origin: number) {
      for (let i = 0; i < cols; i++) {
        sinX[i] = Math.sin((origin + i) * k)
        cosX[i] = Math.cos((origin + i) * k)
      }
    },
    at: (i: number, j: number) => sinX[i]! * cosY[j]! + cosX[i]! * sinY[j]!,
  }
}

interface WordOptions {
  left?: number // or centred on `centre`
  centre: number
  y: number
  w: number
  h: number
  speed: number
  pitch: number // distance between lanes
}

/**
 * The name is a place where passing strokes swell, not a set of pieces that park. Its outline is bent by the
 * same current, so it condenses out of the stream, ripples while it holds, and is drawn off downstream.
 */
function createWord(r: () => number, W: number, H: number, paths: Point[][], o: WordOptions) {
  // Strokes nearly fill each lane inside the letters. Thinner copies of the same strokes run outside them.
  const thick: Stroke[] = []
  for (const path of paths) {
    const L = path.length * STEP
    const count = Math.max(1, Math.round(L / 64))
    const phase = r()
    for (let k = 0; k < count; k++) {
      const length = (64 * (0.6 + r() * 0.24)) / L
      thick.push({
        path,
        ink: r() < 0.66 ? BLUE : DEEP,
        alpha: 0.55 + r() * 0.45,
        width: 1 + r() * 1.4,
        length,
        phase: phase + (k + r() * 0.22) / count,
        speed: o.speed / L / (1 + length),
        joins: false,
      })
    }
  }
  const thin = thick.map((s): Stroke => ({
    ...s,
    ink: s.ink === DEEP ? (s.alpha > 0.8 ? DEEP : BLUE) : s.alpha < 0.72 ? PALE : BLUE,
    length: s.length * 0.62,
    speed: (s.speed * (1 + s.length)) / (1 + s.length * 0.62),
  }))

  // Trace the word
  const traced = makeCanvas(W, H)
  const m = traced.getContext('2d', { willReadFrequently: true })!
  m.font = `400 100px ${FONT}`
  let q = m.measureText(WORD)
  const size = 100 * Math.min(
    o.w / (q.actualBoundingBoxLeft + q.actualBoundingBoxRight),
    o.h / (q.actualBoundingBoxAscent + q.actualBoundingBoxDescent),
  )
  m.font = `400 ${size}px ${FONT}`
  q = m.measureText(WORD)
  const width = q.actualBoundingBoxLeft + q.actualBoundingBoxRight
  const height = q.actualBoundingBoxAscent + q.actualBoundingBoxDescent
  const x0 = o.left ?? o.centre - width / 2
  const y0 = o.y - height / 2
  m.lineWidth = size * 0.055 // a little bolder than the text face
  m.lineJoin = 'round'
  m.fillText(WORD, x0 + q.actualBoundingBoxLeft, y0 + q.actualBoundingBoxAscent)
  m.strokeText(WORD, x0 + q.actualBoundingBoxLeft, y0 + q.actualBoundingBoxAscent)
  const pixels = m.getImageData(0, 0, W, H).data
  const ink = new Float32Array(W * H)
  for (let i = 0; i < ink.length; i++) ink[i] = pixels[i * 4 + 3]! / 255
  const inkAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return 0
    const i = Math.floor(x)
    const j = Math.floor(y)
    const a = x - i
    const b = y - j
    const n = j * W + i
    return (ink[n]! * (1 - a) + ink[n + 1]! * a) * (1 - b) + (ink[n + W]! * (1 - a) + ink[n + W + 1]! * a) * b
  }

  // A soft clearing under the letters: the word, blurred by shrinking and growing it
  const small = makeCanvas(W / 10, H / 10)
  const sg = small.getContext('2d')!
  for (let i = 0; i < 5; i++) sg.drawImage(traced, 0, 0, W / 10, H / 10)
  const halo = makeCanvas(W, H)
  const hg = halo.getContext('2d')!
  hg.imageSmoothingQuality = 'high'
  for (let i = 0; i < 2; i++) hg.drawImage(small, 0, 0, small.width * 10, small.height * 10)
  hg.globalCompositeOperation = 'source-in'
  hg.fillStyle = '#000'
  hg.fillRect(0, 0, W, H)

  // The area the letters can reach, with room to be drawn out along the stream
  const left = Math.max(0, Math.floor(x0 - width * 0.24))
  const top = Math.max(0, Math.floor(y0 - height * 0.16))
  const cols = Math.max(1, Math.min(W, Math.ceil(x0 + width * 1.34)) - left)
  const rows = Math.max(1, Math.min(H, Math.ceil(y0 + height * 1.16)) - top)
  const mask = makeCanvas(cols, rows)
  const maskG = mask.getContext('2d')!
  const image = maskG.createImageData(cols, rows)
  const layer = makeCanvas(W, H).getContext('2d')!

  const swell = ripple(cols, rows, 0.06, j => (top + j) * 0.075)
  const streak = ripple(cols, rows, 0.05, j => 2.2 * Math.sin((top + j) * 0.23 + 1.7))
  const fine = ripple(cols, rows, 0.103, j => (top + j) * 0.71)
  const liftA = ripple(cols, rows, 0.041, j => (top + j) * 0.31)
  const liftB = ripple(cols, rows, 0.085, j => (top + j) * 0.13)
  const loose = new Float32Array(cols)
  const shift = new Float32Array(cols)

  /** Bend the outline for this moment. Returns how much of the word is there. */
  function shape(t: number) {
    const reach = width * 0.3
    let present = 0
    for (let i = 0; i < cols; i++) {
      const since = t - DELAY - ((left + i - x0) / width) * LAG
      const local = since < 0 ? -1 : since % CYCLE
      const formed = ease(local / GATHER)
      const gone = ease((local - GATHER - HOLD) / DISSOLVE)
      loose[i] = 1 - formed + gone
      shift[i] = gone * gone * reach * 1.5 - (1 - formed) * (1 - formed) * reach * 1.1
      present += formed * (1 - gone)
    }
    const flow = left - o.speed * t
    const slow = left - o.speed * t * 0.8
    swell.move(slow)
    streak.move(flow)
    fine.move(slow)
    liftA.move(left - o.speed * t * 0.9)
    liftB.move(flow)
    const data = image.data
    for (let j = 0, k = 3; j < rows; j++) {
      for (let i = 0; i < cols; i++, k += 4) {
        const l = loose[i]!
        if (l >= 1) {
          data[k] = 0
          continue
        }
        const along = swell.at(i, j) * (1 - l) + l * (0.62 * streak.at(i, j) + 0.38 * fine.at(i, j))
        const across = liftA.at(i, j) * 0.6 + liftB.at(i, j) * 0.4
        const x = left + i
        const y = top + j
        let v = inkAt(x - shift[i]! * (1 + 0.75 * along) - along * (1.9 + l * 9), y - across * (1.15 + l * 7))
          * (1 - Math.pow(l, 1.7))
        // Thin threads are always leaving the letters
        const thread = clamp((along - 0.2) * 1.5)
        if (thread > 0) v = Math.max(v, inkAt(x - 4 - 10 * thread, y - across) * thread * 0.42 * (1 - l))
        data[k] = clamp(v) * 255
      }
    }
    maskG.putImageData(image, 0, 0)
    return present / width
  }

  function draw(g: CanvasRenderingContext2D, t: number) {
    const present = shape(t)
    if (present <= 0) return
    g.globalAlpha = Math.min(0.8, present * 0.8)
    g.drawImage(halo, 0, 0)

    layer.globalCompositeOperation = 'source-over'
    layer.globalAlpha = 1
    layer.clearRect(0, 0, W, H)
    layer.save()
    layer.beginPath()
    layer.rect(left, top, cols, rows)
    layer.clip()
    layer.globalAlpha = 0.47
    layer.fillStyle = INKS[BLUE]!
    layer.fillRect(left, top, cols, rows)
    layer.lineWidth = o.pitch * 1.12
    for (const s of thick) {
      const u = tail(s, t)
      layer.globalAlpha = 0.75 + s.alpha * 0.25
      layer.strokeStyle = INKS[s.ink]!
      drawPath(layer, s.path, clamp(u), clamp(u + s.length))
    }
    layer.restore()
    layer.globalAlpha = 1
    layer.globalCompositeOperation = 'destination-in'
    layer.drawImage(mask, left, top)
    g.globalAlpha = 1
    g.drawImage(layer.canvas, 0, 0)
  }

  return { thin, draw }
}

// ---- Scenes

function buildHome(W: number, H: number, small: boolean): Scene {
  const r = random(51)
  const speed = 30
  const y = H * (small ? 0.29 : 0.325)
  const band = H * (small ? 0.2 : 0.27)
  const lanes = small ? 20 : 34
  const { through, joining } = narrow(r, W, H, {
    y,
    band,
    lanes,
    lines: small ? 150 : 300,
    start: small ? -W * 0.8 : -14,
    end: W * (small ? 0.04 : 0.37),
    top: 0,
    bottom: H,
    wobble: [0.012, 0.035],
  })
  const word = createWord(r, W, H, through, {
    left: small ? undefined : W * 0.41, // lines up with the text column
    centre: W / 2,
    y,
    w: W * (small ? 0.72 : 0.42),
    h: band * 0.7,
    speed,
    pitch: band / lanes,
  })
  const fan = joining.flatMap(p => feed(r, p, { speed, every: 54, length: 30, blue: 0.45, pale: 0.9, joins: true }))
  return { strokes: [...fan, ...word.thin], word, sway: small ? 1.3 : 2.8 }
}

function buildLanes(W: number, H: number, small: boolean, lanes: Box[], fans: boolean): Scene {
  const r = random(77)
  const speed = fans ? 26 : 20
  const fan = fans && !small
  const middle = (b: Box) => b.y + b.h / 2
  // Each lane draws from its own share of the left edge
  const edge = (i: number) =>
    i <= 0 ? 0 : i >= lanes.length ? H : (middle(lanes[i - 1]!) + middle(lanes[i]!)) / 2
  const strokes = lanes.flatMap((lane, i) => {
    const count = Math.max(4, Math.round(lane.h / 2.1))
    const { through, joining } = narrow(r, W, H, {
      y: middle(lane),
      band: lane.h,
      lanes: count,
      lines: fan ? Math.round(150 / lanes.length) : count,
      start: -14,
      end: fan ? W * 0.35 : -13,
      top: fan ? edge(i) : lane.y,
      bottom: fan ? edge(i + 1) : lane.y + lane.h,
      wobble: fan ? [0.01, 0.03] : [0, 0],
    })
    return [
      ...through.flatMap(p => feed(r, p, { speed, every: 54, length: 32, blue: 0.55, pale: 0.86 })),
      ...joining.flatMap(p => feed(r, p, { speed, every: 54, length: 30, blue: 0.45, pale: 0.9, joins: true })),
    ]
  })
  return { strokes, sway: small ? 1 : 1.8 }
}

// ---- Dots

const VERTEX = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0, 1); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D paint;
uniform vec2 grid;
uniform float cell, dotSize, height, sway, time;
uniform vec4 clearA, clearB;
out vec4 colour;

float bayer(ivec2 c) {
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[(c.y & 3) * 4 + (c.x & 3)]) + .5) / 16.;
}
float outside(vec2 at, vec4 b) {
  vec2 d = max(b.xy - at, at - b.xy - b.zw);
  return clamp(max(d.x, d.y), 0., 1.);
}
void main() {
  vec2 q = vec2(gl_FragCoord.x, height - gl_FragCoord.y) / cell;
  ivec2 c = ivec2(floor(q));
  vec2 at = vec2(c) + .5;
  // The whole stream undulates slowly
  vec2 bent = at + sway * vec2(
    .5 * sin(at.y * .031 + time * .8),
    sin(at.x * .021 - time * .95 + at.y * .012) + .45 * sin(at.x * .047 - time * 1.7 + at.y * .03));
  vec3 v = texture(paint, bent / grid).rgb * outside(at, clearA) * outside(at, clearB);
  float d = max(v.r, max(v.g, v.b));
  vec3 ink = v.b >= d ? vec3(.184, .286, .722) : v.r >= d ? vec3(.4, .522, 1.) : vec3(.68, .745, 1.);
  // Dots swell and shrink instead of switching on and off
  float t = bayer(c);
  float r = smoothstep(t - .10, t + .16, d) * step(.02, d) * dotSize * .5;
  vec2 e = abs(fract(q) - .5) * cell;
  float a = clamp(r - e.x + .5, 0., 1.) * clamp(r - e.y + .5, 0., 1.) * clamp(r * 2., 0., 1.);
  colour = vec4(mix(vec3(1), ink, a), 1);
}`

function createDots(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const p = gl.getAttribLocation(program, 'p')
  gl.enableVertexAttribArray(p)
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const time = uniform('time')

  return {
    resize(W: number, H: number, scale: number, sway: number, clear: Box[]) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(uniform('grid'), W, H)
      gl.uniform1f(uniform('cell'), CELL * scale)
      gl.uniform1f(uniform('dotSize'), DOT * scale)
      gl.uniform1f(uniform('height'), canvas.height)
      gl.uniform1f(uniform('sway'), sway)
      ;['clearA', 'clearB'].forEach((name, i) => {
        const b = clear[i] ?? { x: -9, y: -9, w: 1, h: 1 }
        gl.uniform4f(uniform(name), b.x, b.y, b.w, b.h)
      })
    },
    draw(paint: HTMLCanvasElement, t: number) {
      gl.uniform1f(time, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    // Browsers allow only a few live contexts, and every page visited opens one
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

// ---- Mounting

/** Runs a scene on a canvas until the returned function is called. The page is complete without it. */
export function mountStrokeField(canvas: HTMLCanvasElement, kind: StrokeScene): () => void {
  const page = canvas.offsetParent
  const dots = createDots(canvas)
  if (!page || !dots) return () => {}

  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  let paint: CanvasRenderingContext2D
  let scene: Scene | undefined
  let raf = 0
  let started = 0
  let disposed = false

  // Offsets are from the canvas's own offset parent, which these elements share
  const boxes = (selector: string): Box[] => [...page.querySelectorAll<HTMLElement>(selector)].map(e => ({
    x: e.offsetLeft / CELL,
    y: e.offsetTop / CELL,
    w: e.offsetWidth / CELL,
    h: e.offsetHeight / CELL,
  }))

  function build() {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    const scale = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    const W = Math.ceil(w / CELL)
    const H = Math.ceil(h / CELL)
    const small = w <= NARROW
    paint = makeCanvas(W, H).getContext('2d')!
    scene = kind === 'home'
      ? buildHome(W, H, small)
      : buildLanes(W, H, small, boxes('[data-lane]'), kind === 'narrowing')
    dots!.resize(W, H, scale, scene.sway, boxes('[data-clear]'))
  }

  function draw(t: number) {
    if (!scene) return
    paint.globalAlpha = 1
    paint.fillStyle = '#000'
    paint.fillRect(0, 0, paint.canvas.width, paint.canvas.height)
    drawStrokes(paint, scene.strokes, t)
    scene.word?.draw(paint, t)
    dots!.draw(paint.canvas, t)
  }

  function frame(now: number) {
    draw(Math.max(0, now - started) / 1000)
    raf = requestAnimationFrame(frame)
  }

  function play() {
    cancelAnimationFrame(raf)
    if (still.matches) return draw(STILL)
    started = performance.now()
    raf = requestAnimationFrame(frame)
  }

  const observer = new ResizeObserver(() => {
    build()
    if (still.matches) draw(STILL)
  })

  // Wait for the web font: the word is traced from it, and it moves the text the strokes line up with
  document.fonts.load(`400 40px ${FONT}`, WORD).catch(() => {}).then(() => {
    if (disposed) return
    started = performance.now()
    observer.observe(canvas) // reports once straight away, which builds the scene
    play()
    still.addEventListener('change', play)
  })

  return () => {
    disposed = true
    cancelAnimationFrame(raf)
    observer.disconnect()
    still.removeEventListener('change', play)
    dots.dispose()
  }
}
