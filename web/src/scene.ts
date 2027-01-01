import {
  CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NoToneMapping, Path, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Euler, Scene, ShadowMaterial, Shape, SRGBColorSpace, Vector3, WebGLRenderer, type Object3D,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GROUPS, LINES, type Kind } from './story.ts'

const FONT = '"Familjen Grotesk Variable", "Figtree Variable", sans-serif'
const SIZE = 0.5, LINE = 0.86, PX = 150, DEEP = 0.2
const WIDE = 6.5, TALL = LINES.length * LINE + 0.9
const INK = '#0d2266', WHITE = new Color('#ffffff'), COLOUR: Record<Kind, Color> = { confirmed: new Color('#c8f169'), unclear: new Color('#ff9f38'), missing: WHITE }

const ramp = (p: number, a: number, b: number) => { const t = MathUtils.clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** Reads a value from keyframes: [progress, value], [progress, value]... */
function along(p: number, keys: [number, number][]) {
  for (let i = 1; i < keys.length; i++) if (p <= keys[i]![0]) return MathUtils.lerp(keys[i - 1]![1], keys[i]![1], ramp(p, keys[i - 1]![0], keys[i]![0]))
  return keys.at(-1)![1]
}

function rounded<T extends Shape | Path>(path: T, w: number, h: number, r: number): T {
  const x = -w / 2, y = -h / 2
  path.moveTo(x + r, y); path.lineTo(x + w - r, y); path.quadraticCurveTo(x + w, y, x + w, y + r)
  path.lineTo(x + w, y + h - r); path.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  path.lineTo(x + r, y + h); path.quadraticCurveTo(x, y + h, x, y + h - r)
  path.lineTo(x, y + r); path.quadraticCurveTo(x, y, x + r, y)
  return path
}
function solid(shape: Shape, depth: number, bevel: number) {
  const g = new ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 14 })
  g.translate(0, 0, -depth / 2 + bevel)
  return g
}

const ruler = document.createElement('canvas').getContext('2d')!
const font = (size: number) => `600 ${size}px ${FONT}`
const widthOf = (text: string) => { ruler.font = font(100); return ruler.measureText(text).width / 100 * SIZE }

/** A see-through sheet with text on it. */
function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * PX); canvas.height = Math.ceil(h * PX)
  const c = canvas.getContext('2d')!
  c.scale(PX, PX); c.textBaseline = 'middle'
  draw(c)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8
  return new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
}
function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string) {
  // Canvas fonts need whole sizes, so the text is drawn large and scaled down.
  c.save(); c.translate(x, y); c.scale(SIZE / 100, SIZE / 100); c.font = font(100); c.fillStyle = colour; c.fillText(text, 0, 0); c.restore()
}

interface Tile { at: Group; skin: MeshStandardMaterial; kind: Kind; home: Vector3; end: Vector3; n: number; width: number }

export interface Stage { resize(): void; stop(): void }

/** Draws the message that sorts itself. `progress` runs from 0 to 1 as the visitor scrolls. */
export function startScene(canvas: HTMLCanvasElement, progress: () => number): Stage {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NoToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 0.1, 60)
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.38
  pmrem.dispose()

  const sun = new DirectionalLight('#ffffff', 1.75)
  sun.position.set(-4, 7, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 1, far: 30 })
  sun.shadow.radius = 7; sun.shadow.bias = -0.0006
  scene.add(sun, new HemisphereLight('#ffffff', '#5b7bff', 1.0))
  const wall = new Mesh(new PlaneGeometry(60, 40), new ShadowMaterial({ color: '#03115c', opacity: 0.42 }))
  wall.position.z = -2.6; wall.receiveShadow = true
  scene.add(wall)

  // The chat bubble, with its tail at the bottom left.
  const bubble = new Group(), outline = new Shape(), L = -WIDE / 2, R = WIDE / 2, T = TALL / 2, B = -TALL / 2, r = 0.62
  outline.moveTo(L + 1.25, B); outline.lineTo(R - r, B); outline.quadraticCurveTo(R, B, R, B + r); outline.lineTo(R, T - r); outline.quadraticCurveTo(R, T, R - r, T)
  outline.lineTo(L + r, T); outline.quadraticCurveTo(L, T, L, T - r); outline.lineTo(L, B - 0.15); outline.quadraticCurveTo(L - 0.02, B - 0.72, L - 0.45, B - 0.9); outline.quadraticCurveTo(L + 0.75, B - 0.85, L + 1.25, B)
  const body = new Mesh(solid(outline, 0.42, 0.07), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.42 }))
  body.castShadow = body.receiveShadow = true
  bubble.add(body)
  const front = 0.21, tiles: Tile[] = []

  function plate(text: string, kind: Kind) {
    const w = widthOf(text) + 0.24, h = 0.7, at = new Group(), skin = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.34 })
    const shape = rounded(new Shape(), w, h, 0.17)
    if (kind === 'missing') { shape.holes.push(rounded(new Path(), w - 0.11, h - 0.11, 0.12)) }
    const block = new Mesh(solid(shape, kind === 'missing' ? 0.12 : DEEP, kind === 'missing' ? 0.02 : 0.04), skin)
    block.castShadow = true; block.receiveShadow = kind !== 'missing'
    const words = sheet(w, h, c => write(c, text, 0.12, h / 2 + 0.02, kind === 'missing' ? '#ffffff' : INK))
    words.position.z = kind === 'missing' ? 0 : DEEP / 2 + 0.006
    at.add(block, words)
    return { at, skin, width: w }
  }

  const page = sheet(WIDE, TALL, c => {
    LINES.forEach((line, i) => {
      let x = 0.45
      const y = 0.45 + LINE * (i + 0.5)
      for (const part of line) {
        const w = widthOf(part.text)
        if (part.kind) {
          if (x > 0.5) x += 0.09 // room for the plate's edge
          // The gap a phrase leaves behind when it lifts off.
          c.fillStyle = '#dfe7fb'; c.beginPath(); c.roundRect(x - 0.1, y - 0.33, w + 0.2, 0.66, 0.15); c.fill()
          const p = plate(part.text, part.kind)
          tiles.push({ ...p, kind: part.kind, home: new Vector3(x + w / 2 - WIDE / 2, TALL / 2 - y, front - DEEP / 2 + 0.03), end: new Vector3(), n: tiles.length })
          scene.add(p.at)
        } else write(c, part.text, x, y + 0.02, INK)
        x += w + (part.kind ? 0.11 : 0)
      }
    })
  })
  page.position.z = front + 0.004
  bubble.add(page)
  scene.add(bubble)

  for (const text of GROUPS.missing.items) {
    const p = plate(text, 'missing')
    tiles.push({ ...p, kind: 'missing', home: new Vector3(), end: new Vector3(), n: tiles.length })
    scene.add(p.at)
  }
  const titles = (Object.keys(GROUPS) as Kind[]).map(kind => {
    const text = GROUPS[kind].title, w = widthOf(text)
    const mesh = sheet(w + 0.05, 0.8, c => write(c, text, 0, 0.42, '#ffffff'))
    scene.add(mesh)
    return { kind, mesh, w, end: new Vector3(), scale: 1 }
  })

  let tall = false, small = 1, grow = 0.62
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const high = 2 * 14 * Math.tan(MathUtils.degToRad(16)), wide = high * camera.aspect
    tall = camera.aspect < 1
    small = Math.min(1, tall ? Math.min(wide * 0.84 / WIDE, high * 0.42 / TALL) : wide * 0.42 / WIDE)
    const kinds: Kind[] = ['confirmed', 'unclear', 'missing']
    if (tall) {
      // Phone: the three groups stand under each other.
      grow = Math.min(0.46, wide * 0.117)
      const step = 0.83 * grow
      let y = high / 2 - 0.62
      const left = -wide / 2 + wide * 0.08
      for (const kind of kinds) {
        const t = titles.find(x => x.kind === kind)!
        t.scale = grow * 1.25; t.end.set(left + t.w * t.scale / 2, y, 0); y -= step * 1.16
        let x = left
        for (const tile of tiles.filter(x => x.kind === kind)) {
          const tw = tile.width * grow
          if (x > left && x + tw > -left) { x = left; y -= step }
          tile.end.set(x + tw / 2, y, 0); x += tw + 0.1
        }
        y -= step * 1.35
      }
    } else {
      const gap = Math.min(4.15, wide * 0.315)
      grow = Math.min(0.66, gap * 0.9 / 5.7)
      kinds.forEach((kind, i) => {
        const left = (i - 1.5) * gap + gap * 0.11, t = titles.find(x => x.kind === kind)!
        let y = high * 0.27
        t.scale = grow * 1.55; t.end.set(left + t.w * t.scale / 2, y, 0); y -= 1.02 * grow * 1.35
        for (const tile of tiles.filter(x => x.kind === kind)) { tile.end.set(left + tile.width * grow / 2, y, 0); y -= 0.98 * grow }
      })
    }
  }

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 }
  const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5 } }
  addEventListener('pointermove', move)

  const a = new Vector3(), b = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), spin = new Euler(), flat = new Quaternion()
  const fade = (o: Object3D, v: number) => o.traverse(x => { if (x instanceof Mesh) { const m = x.material as MeshStandardMaterial; m.transparent = v < 1 || m instanceof MeshBasicMaterial; m.opacity = v } })
  let p = progress(), frame = 0, last = performance.now(), born = last, seen = true

  function draw(now: number) {
    frame = requestAnimationFrame(draw)
    if (!seen || document.hidden) { last = now; return }
    const dt = Math.min(0.05, (now - last) / 1000), age = (now - born) / 1000
    last = now
    p += (progress() - p) * (1 - Math.exp(-dt * 7))
    mouse.sx += (mouse.x - mouse.sx) * (1 - Math.exp(-dt * 4)); mouse.sy += (mouse.y - mouse.sy) * (1 - Math.exp(-dt * 4))
    const intro = 1 - (1 - Math.min(1, age / 1.7)) ** 4, calm = 1 - ramp(p, 0.05, 0.3), float = Math.sin(age * 0.9) * 0.07 * calm

    // The camera swings round the message while its words lift off, then settles in front.
    const turn = along(p, [[0, 0], [0.16, 0.05], [0.4, tall ? -0.5 : -0.72], [0.62, 0.34], [0.84, tall ? 0 : -0.13]]) + mouse.sx * 0.16
    const rise = along(p, [[0, 0], [0.4, 0.2], [0.62, -0.12], [0.84, tall ? 0 : 0.09]]) - mouse.sy * 0.1
    const far = along(p, [[0, 14], [0.4, tall ? 14 : 13], [0.62, 14.6], [0.84, 14]])
    camera.position.set(Math.sin(turn) * Math.cos(rise) * far, Math.sin(rise) * far, Math.cos(turn) * Math.cos(rise) * far)
    camera.lookAt(0, 0, 0)
    // On wide screens the message stands to the right, so the captions have their own space.
    camera.filmOffset = tall ? 0 : along(p, [[0, 0], [0.12, 0], [0.34, -7.5], [0.56, -7.5], [0.76, 0]])
    camera.updateProjectionMatrix()
    wall.position.z = along(p, [[0, -2.6], [0.6, -2.6], [0.84, -0.55]])

    const mid = ramp(p, 0.08, 0.34), gone = ramp(p, 0.5, 0.74)
    bubble.position.set(
      MathUtils.lerp(tall ? 0.1 : camera.aspect * 1.86, 0, mid) + (1 - intro) * 7,
      MathUtils.lerp(tall ? -1.72 : -0.1, tall ? 0.95 : 0.2, mid) + float - gone * 9,
      -(1 - intro) * 3)
    bubble.rotation.set(0.06 + float * 0.25 + gone * 0.9, MathUtils.lerp(tall ? -0.3 : -0.46, 0.02, mid) + (1 - intro) * 1.9, MathUtils.lerp(0.045, 0, mid) - gone * 0.35)
    bubble.scale.setScalar(small)
    bubble.updateMatrixWorld()
    bubble.visible = gone < 1

    for (const t of tiles) {
      if (t.kind === 'missing') {
        // Empty frames come from behind the camera and drop into place.
        const i = t.n - tiles.findIndex(x => x.kind === 'missing'), drop = ramp(p, 0.7 + i * 0.022, 0.83 + i * 0.022)
        t.at.visible = drop > 0
        t.at.position.copy(t.end); t.at.position.z += (1 - drop) * 7; t.at.position.y += (1 - drop) * 1.6
        t.at.rotation.set((1 - drop) * 1.1, 0, (1 - drop) * (i % 2 ? 0.5 : -0.5))
        t.at.scale.setScalar(grow); fade(t.at, drop)
        continue
      }
      const lift = ramp(p, 0.15 + t.n * 0.03, 0.34 + t.n * 0.03), fly = ramp(p, 0.47 + t.n * 0.022, 0.7 + t.n * 0.022)
      a.copy(t.home); a.z += lift * (1.5 + (t.n % 3) * 0.45)
      bubble.localToWorld(a)
      if (fly > 0) { a.y += gone * 9 } // stay in the air while the bubble falls away
      b.copy(t.end)
      t.at.position.lerpVectors(a, b, fly)
      t.at.position.z += Math.sin(fly * Math.PI) * 2.2
      const wob = Math.sin(lift * Math.PI) * 0.22 * (t.n % 2 ? 1 : -1), roll = Math.sin(fly * Math.PI)
      qa.copy(bubble.quaternion).slerp(flat, gone); qb.setFromEuler(spin.set(wob + roll * 0.7, -roll * 0.9, wob * 0.5))
      t.at.quaternion.copy(qa.slerp(flat, fly)).multiply(qb)
      t.at.scale.setScalar(MathUtils.lerp(small, grow, fly))
      t.skin.color.lerpColors(WHITE, COLOUR[t.kind], ramp(lift, 0.15, 0.7))
    }
    titles.forEach((t, i) => {
      const v = t.kind === 'missing' ? ramp(p, 0.68, 0.78) : ramp(p, 0.55 + i * 0.04, 0.68 + i * 0.04)
      t.mesh.visible = v > 0
      t.mesh.position.copy(t.end); t.mesh.position.y += (1 - v) * 0.5
      t.mesh.scale.setScalar(t.scale); t.mesh.material.opacity = v
    })
    renderer.render(scene, camera)
  }

  const watch = new IntersectionObserver(e => { seen = e.at(-1)!.isIntersecting })
  watch.observe(canvas)
  const sizes = new ResizeObserver(resize)
  sizes.observe(canvas)
  resize()
  frame = requestAnimationFrame(t => { born = last = t; draw(t) })

  return {
    resize,
    stop() {
      cancelAnimationFrame(frame); watch.disconnect(); sizes.disconnect(); removeEventListener('pointermove', move)
      scene.traverse(o => { if (o instanceof Mesh) { o.geometry.dispose(); const m = o.material as MeshBasicMaterial; m.map?.dispose(); m.dispose() } })
      scene.environment?.dispose(); renderer.dispose()
    },
  }
}
