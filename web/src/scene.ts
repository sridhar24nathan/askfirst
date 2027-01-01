import {
  CanvasTexture, Color, DirectionalLight, Euler, ExtrudeGeometry, Fog, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NoToneMapping, Path, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Raycaster, Scene, ShadowMaterial, Shape, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, type Object3D,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type Kind = 'confirmed' | 'unclear' | 'missing'
/** One block in the scene. `start` and `end` say where its words are in the message. */
export interface Piece { id: string; text: string; kind: Kind; start?: number; end?: number }
export interface Stage { set(pieces: Piece[]): void; stop(): void }

const KINDS: Kind[] = ['confirmed', 'unclear', 'missing'], TITLE = { confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing' }
const FONT = '"Familjen Grotesk Variable", "Figtree Variable", sans-serif'
const SIZE = 0.5, LINE = 0.86, DEEP = 0.2, INK = '#0d2266'
const WHITE = new Color('#ffffff'), COLOUR: Record<Kind, Color> = { confirmed: new Color('#c8f169'), unclear: new Color('#ff9f38'), missing: WHITE }

const ramp = (p: number, a: number, b: number) => { const t = MathUtils.clamp((p - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** Reads a value from keyframes: [progress, value], [progress, value]... */
function along(p: number, keys: [number, number][]) {
  for (let i = 1; i < keys.length; i++) if (p <= keys[i]![0]) return MathUtils.lerp(keys[i - 1]![1], keys[i]![1], ramp(p, keys[i - 1]![0], keys[i]![0]))
  return keys.at(-1)![1]
}
const follow = (dt: number, speed: number) => 1 - Math.exp(-dt * speed)

// ---------- shapes and text ----------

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
let ruler: CanvasRenderingContext2D
const font = `600 100px ${FONT}`
/** Width of the text at the normal size. */
function widthOf(text: string) {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = font
  return ruler.measureText(text).width / 100 * SIZE
}
/** A see-through sheet with text on it. */
function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, px = 150) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(w * px); canvas.height = Math.ceil(h * px)
  const c = canvas.getContext('2d')!
  c.scale(px, px); c.textBaseline = 'middle'
  draw(c)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8
  return new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
}
function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string, size = SIZE) {
  c.save(); c.translate(x, y); c.scale(size / 100, size / 100); c.font = font; c.fillStyle = colour; c.fillText(text, 0, 0); c.restore()
}
/** A thick glossy block with words on it. Missing ones are an empty frame. */
function plate(text: string, kind: Kind) {
  const w = widthOf(text) + 0.24, h = 0.7, at = new Group(), empty = kind === 'missing'
  const skin = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 })
  const shape = rounded(new Shape(), w, h, 0.2)
  if (empty) shape.holes.push(rounded(new Path(), w - 0.1, h - 0.1, 0.15))
  const block = new Mesh(solid(shape, empty ? 0.12 : DEEP, empty ? 0.02 : 0.045), skin)
  block.castShadow = true; block.receiveShadow = !empty
  const words = sheet(w, h, c => write(c, text, 0.12, h / 2 + 0.02, empty ? '#ffffff' : INK))
  words.position.z = empty ? 0 : DEEP / 2 + 0.006
  at.add(block, words)
  return { at, skin, width: w }
}
function drop(o: Object3D) {
  o.removeFromParent()
  o.traverse(x => { if (x instanceof Mesh) { x.geometry.dispose(); const m = x.material as MeshBasicMaterial; m.map?.dispose(); m.dispose() } })
}
const fade = (o: Object3D, v: number) => o.traverse(x => { if (x instanceof Mesh) { const m = x.material as MeshStandardMaterial; m.transparent = v < 1 || m instanceof MeshBasicMaterial; m.opacity = v } })

/** Camera, light and the loop that both scenes share. It rests when nobody can see it. */
function studio(canvas: HTMLCanvasElement, shadows: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NoToneMapping
  renderer.shadowMap.enabled = shadows
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 0.1, 60), pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.42
  pmrem.dispose()
  const sun = new DirectionalLight('#ffffff', 1.7)
  sun.position.set(-4, 7, 9)
  sun.castShadow = shadows
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 1, far: 30 })
  sun.shadow.radius = 7; sun.shadow.bias = -0.0006
  scene.add(sun, new HemisphereLight('#ffffff', '#5b7bff', 1.0))

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 }
  const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5 } }
  addEventListener('pointermove', move)
  let frame = 0, last = 0, seen = true
  const watch = new IntersectionObserver(e => { seen = e.at(-1)!.isIntersecting })
  watch.observe(canvas)
  let sizes: ResizeObserver | undefined

  return {
    renderer, scene, camera, mouse,
    run(resize: () => void, draw: (now: number, dt: number) => void) {
      const fit = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight
        if (!w || !h) return
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        resize()
      }
      sizes = new ResizeObserver(fit)
      sizes.observe(canvas)
      fit()
      const loop = (now: number) => {
        frame = requestAnimationFrame(loop)
        const dt = Math.min(0.05, (now - (last || now)) / 1000)
        last = now
        if (!seen || document.hidden) return
        mouse.sx += (mouse.x - mouse.sx) * follow(dt, 4); mouse.sy += (mouse.y - mouse.sy) * follow(dt, 4)
        draw(now / 1000, dt)
        renderer.render(scene, camera)
      }
      frame = requestAnimationFrame(loop)
    },
    stop() {
      cancelAnimationFrame(frame); watch.disconnect(); sizes?.disconnect(); removeEventListener('pointermove', move)
      for (const o of [...scene.children]) drop(o)
      scene.environment?.dispose(); renderer.dispose(); renderer.forceContextLoss()
    },
  }
}

// ---------- the message that sorts itself ----------

interface Line { from: number; to: number }
function wrap(text: string, size: number, max: number): Line[] {
  const k = size / SIZE, lines: Line[] = []
  let at = 0
  for (const para of text.split('\n')) {
    let from = at
    for (const word of para.matchAll(/\S+/g)) {
      const a = at + word.index, b = a + word[0].length
      if (a > from && widthOf(text.slice(from, b)) * k > max) { lines.push({ from, to: a }); from = a }
    }
    if (para.trim()) lines.push({ from, to: at + para.length })
    at += para.length + 1
  }
  return lines
}

interface Tile {
  key: string; at: Group; skin: MeshPhysicalMaterial; kind: Kind; width: number; n: number
  home: Vector3 | null; end: Vector3; rest: Vector3 | null; tint: Color; born: number; dying: number; hover: number
}
interface Options {
  message: string; pieces: Piece[]
  /** 0: the message floats. 1: everything is sorted. */
  progress: () => number
  /** The first page scrolls through the scene and keeps room for captions. In the app, the scene plays by itself. */
  film: boolean
  onPick?: (id: string) => void
}

export function startScene(canvas: HTMLCanvasElement, { message, pieces, progress, film, onPick }: Options): Stage {
  const { scene, camera, mouse, run, stop } = studio(canvas, true)
  const wall = new Mesh(new PlaneGeometry(60, 40), new ShadowMaterial({ color: '#03115c', opacity: 0.4 }))
  wall.position.z = -2.6; wall.receiveShadow = true
  scene.add(wall)

  // Short messages get large words. Long ones get smaller words, so the bubble always fits.
  let size = SIZE, lines = wrap(message, size, 7.4)
  while (!film && size > 0.1 && lines.length * LINE * size / SIZE > 5.2) { size *= 0.92; lines = wrap(message, size, 7.4) }
  const k = size / SIZE, row = LINE * k, edge = 0.45
  const WIDE = film ? 6.5 : MathUtils.clamp(Math.max(...lines.map(l => widthOf(message.slice(l.from, l.to)) * k)) + edge * 2, 3.2, 8.4)
  const TALL = lines.length * row + edge * 2

  const bubble = new Group(), outline = new Shape(), L = -WIDE / 2, R = WIDE / 2, T = TALL / 2, B = -TALL / 2, r = Math.min(0.62, TALL * 0.34)
  outline.moveTo(L + 1.25, B); outline.lineTo(R - r, B); outline.quadraticCurveTo(R, B, R, B + r); outline.lineTo(R, T - r); outline.quadraticCurveTo(R, T, R - r, T)
  outline.lineTo(L + r, T); outline.quadraticCurveTo(L, T, L, T - r); outline.lineTo(L, B - 0.15); outline.quadraticCurveTo(L - 0.02, B - 0.5, L - 0.3, B - 0.66); outline.quadraticCurveTo(L - 0.46, B - 0.94, L - 0.12, B - 0.93); outline.quadraticCurveTo(L + 0.85, B - 0.8, L + 1.25, B)
  // Mother-of-pearl: white from the front, with colours where the light slides over the edge.
  const pearl = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.2, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 520] })
  const body = new Mesh(solid(outline, 0.5, 0.14), pearl), front = 0.25
  body.castShadow = body.receiveShadow = true
  bubble.add(body)
  // A light that moves over the lines while the AI reads.
  const beam = new Mesh(new PlaneGeometry(WIDE - 0.5, row * 0.86), new MeshBasicMaterial({ color: '#c8f169', transparent: true, opacity: 0 }))
  beam.position.z = front + 0.003
  bubble.add(beam)
  scene.add(bubble)

  const homes = new Map<string, Vector3>()
  let page: ReturnType<typeof sheet> | undefined
  /** Writes the message. Words that lifted off leave a pale gap. */
  function paint() {
    if (page) drop(page)
    homes.clear()
    const owner: (Piece | undefined)[] = []
    for (const p of pieces.filter(p => p.start !== undefined).sort((a, b) => (a.end! - a.start!) - (b.end! - b.start!)))
      for (let i = p.start!; i < p.end!; i++) owner[i] ??= p
    page = sheet(WIDE, TALL, c => lines.forEach((line, i) => {
      let x = edge
      const y = edge + row * (i + 0.5)
      for (let a = line.from; a < line.to;) {
        const who = owner[a]
        let b = a + 1
        while (b < line.to && owner[b] === who) b++
        const text = message.slice(a, b), w = widthOf(text) * k
        if (who) {
          if (film && x > 0.5) x += 0.09 // room for the block's edge
          c.fillStyle = '#dfe7fb'; c.beginPath(); c.roundRect(x - 0.1 * k, y - 0.33 * k, widthOf(text.trimEnd()) * k + 0.2 * k, 0.66 * k, 0.15 * k); c.fill()
          if (!homes.has(who.id)) homes.set(who.id, new Vector3(x - 0.12 * k - WIDE / 2, TALL / 2 - y, front - DEEP * k / 2 + 0.03))
          x += w + (film ? 0.11 : 0)
        } else { write(c, text, x, y + 0.02 * k, INK, size); x += w }
        a = b
      }
    }), 190)
    page.position.z = front + 0.006
    bubble.add(page)
  }

  const tiles = new Map<string, Tile>()
  let titles: { kind: Kind; key: string; mesh: ReturnType<typeof sheet>; w: number; end: Vector3; scale: number }[] = []
  let tall = false, small = 1, grow = 0.62, p = progress(), clock = 0

  function arrange() {
    const high = 2 * 14 * Math.tan(MathUtils.degToRad(16)), wide = high * camera.aspect
    tall = camera.aspect < 1
    small = film ? Math.min(1, tall ? Math.min(wide * 0.84 / WIDE, high * 0.42 / TALL) : wide * 0.5 / WIDE) : Math.min(1.25, wide * 0.84 / WIDE, high * 0.74 / (TALL + 0.9))

    // What fits. The rest is counted, and stays in the list under the scene.
    const most = tall ? 4 : 5, shown: Piece[] = []
    for (const kind of KINDS) {
      const all = pieces.filter(x => x.kind === kind), cut = all.length > most ? most - 1 : all.length
      shown.push(...all.slice(0, cut))
      if (all.length > cut) shown.push({ id: `more-${kind}`, kind, text: `+ ${all.length - cut} more` })
    }
    const keep = new Set<string>()
    shown.forEach((piece, n) => {
      // The same words keep their block, so a changed label makes it fly to its new group.
      const key = `${piece.id}|${piece.text}|${piece.kind === 'missing' ? 'frame' : 'block'}`
      keep.add(key)
      let t = tiles.get(key)
      if (!t) {
        const made = plate(piece.text, piece.kind), at = homes.get(piece.id)
        t = { ...made, key, kind: piece.kind, n, home: at ? at.clone().setX(at.x + made.width * k / 2) : null, end: new Vector3(), rest: null, tint: COLOUR[piece.kind].clone(), born: p > 0.95 ? clock : -1, dying: 0, hover: 0 }
        t.at.userData.id = piece.id
        t.at.visible = false
        scene.add(t.at); tiles.set(key, t)
      }
      t.kind = piece.kind; t.n = n; t.dying = 0
    })
    for (const t of tiles.values()) if (!keep.has(t.key)) t.dying ||= clock || 0.001
    const live = shown.map((x, i) => [...tiles.values()].find(t => t.n === i && keep.has(t.key) && t.at.userData.id === x.id)!)

    titles = KINDS.map(kind => {
      const count = pieces.filter(x => x.kind === kind).length, text = film ? TITLE[kind] : `${count} ${TITLE[kind].toLowerCase()}`, old = titles.find(t => t.kind === kind)
      if (old?.key === text) return old
      if (old) drop(old.mesh)
      const w = widthOf(text), mesh = sheet(w + 0.05, 0.8, c => write(c, text, 0, 0.42, '#ffffff'))
      scene.add(mesh)
      return { kind, key: text, mesh, w, end: new Vector3(), scale: 1 }
    })

    const widest = Math.max(3, ...live.map(t => t.width))
    if (tall) {
      // Phone: the groups stand under each other.
      grow = Math.min(film ? 0.46 : 0.6, wide * 0.117, wide * 0.9 / widest)
      const step = 0.83 * grow, left = -wide / 2 + wide * (film ? 0.08 : 0.05)
      let y = 0
      for (const t of titles) {
        t.scale = grow * 1.25; t.end.set(left + t.w * t.scale / 2, y, 0); y -= step * 1.16
        let x = left
        const own = live.filter(x => x.kind === t.kind)
        for (const tile of own) {
          const tw = tile.width * grow
          if (x > left && x + tw > wide / 2 - wide * 0.03) { x = left; y -= step }
          tile.end.set(x + tw / 2, y, 0); x += tw + 0.1
        }
        y -= step * (own.length ? 1.35 : 0.2)
      }
      const shift = film ? high / 2 - 1.12 : Math.min(high / 2 - 0.45, -(y + step) / 2)
      for (const t of [...titles, ...live]) t.end.y += shift
    } else {
      const gap = Math.min(film ? 4.15 : 5.2, wide * 0.315)
      grow = Math.min(film ? 0.66 : 0.8, gap * 0.92 / widest)
      const most = Math.max(1, ...KINDS.map(x => live.filter(t => t.kind === x).length)), block = 1.38 * grow + (most - 1) * 0.98 * grow
      titles.forEach((t, i) => {
        const left = (i - 1.5) * gap + gap * 0.11
        let y = film ? high * 0.27 : block / 2
        t.scale = grow * 1.55; t.end.set(left + t.w * t.scale / 2, y, 0); y -= 1.38 * grow
        for (const tile of live.filter(x => x.kind === t.kind)) { tile.end.set(left + tile.width * grow / 2, y, 0); y -= 0.98 * grow }
      })
    }
  }

  // Clicking a block opens its line.
  const ray = new Raycaster(), spot = new Vector2(9, 9)
  let over = ''
  const point = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    spot.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2)
    over = ''
    if (p > 0.9) {
      ray.setFromCamera(spot, camera)
      let hit: Object3D | null | undefined = ray.intersectObjects([...tiles.values()].map(t => t.at), true)[0]?.object
      while (hit && !hit.userData.id) hit = hit.parent
      over = String(hit?.userData.id ?? '')
      if (over.startsWith('more-')) over = ''
    }
    canvas.style.cursor = over ? 'pointer' : ''
  }
  const leave = () => { over = ''; canvas.style.cursor = '' }
  const click = (e: MouseEvent) => { point(e as PointerEvent); if (over) onPick?.(over) }
  if (onPick) { canvas.addEventListener('pointermove', point); canvas.addEventListener('pointerleave', leave); canvas.addEventListener('click', click) }

  paint()
  const a = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), e = new Euler(), flat = new Quaternion()
  let begun = 0

  run(arrange, (now, dt) => {
    begun ||= now
    clock = now
    const age = now - begun
    p += (progress() - p) * follow(dt, 7)
    const intro = 1 - (1 - Math.min(1, age / 1.7)) ** 4, calm = 1 - ramp(p, 0.05, 0.3), float = Math.sin(age * 0.9) * 0.07 * calm
    const side = film && !tall, soft = film ? 1 : 0.75

    // The camera swings round the message while its words lift off, then settles in front.
    const turn = along(p, [[0, 0], [0.16, 0.05], [0.4, tall ? -0.5 : -0.72 * soft], [0.62, 0.34], [0.84, tall ? 0 : film ? -0.13 : -0.06]]) + mouse.sx * (film ? 0.16 : 0.34)
    const rise = along(p, [[0, 0], [0.4, 0.2], [0.62, -0.12], [0.84, tall ? 0 : 0.07]]) - mouse.sy * (film ? 0.1 : 0.2)
    const far = along(p, [[0, 14], [0.4, tall ? 14 : 13], [0.62, 14.6], [0.84, 14]])
    camera.position.set(Math.sin(turn) * Math.cos(rise) * far, Math.sin(rise) * far, Math.cos(turn) * Math.cos(rise) * far)
    camera.lookAt(0, 0, 0)
    // On wide screens the message moves to the right, so the captions have their own space.
    camera.filmOffset = side ? along(p, [[0, 0], [0.12, 0], [0.34, -7.5], [0.56, -7.5], [0.76, 0]]) : 0
    camera.updateProjectionMatrix()
    wall.position.z = along(p, [[0, -2.6], [0.6, -2.6], [0.84, -0.55]])

    const mid = film ? ramp(p, 0.06, 0.32) : 1, gone = ramp(p, 0.5, 0.74)
    if (film) {
      // It lies under the headline like a page on a desk, then stands up.
      bubble.position.set(0, MathUtils.lerp(tall ? -2.35 : -3.5, tall ? 0.95 : 0.2, mid) + float - gone * 9 - (1 - intro) * 5, MathUtils.lerp(tall ? 0 : 0.6, 0, mid))
      bubble.rotation.set(MathUtils.lerp(tall ? -0.5 : -0.72, 0.06, mid) + float * 0.3 + gone * 0.9, MathUtils.lerp(tall ? -0.12 : -0.2, 0.02, mid) + (1 - intro) * 0.8, MathUtils.lerp(0.07, 0, mid) - gone * 0.35)
      bubble.scale.setScalar(small * MathUtils.lerp(tall ? 1 : 1.22, 1, mid))
    } else {
      bubble.position.set(0, 0.3 * small + float * 1.6 - gone * 11 - (1 - intro) * 6, 0)
      bubble.rotation.set(0.05 + Math.sin(age * 0.7) * 0.06 * calm + gone * 0.9 - (1 - intro) * 0.9, Math.sin(age * 0.55) * 0.34 * calm, Math.sin(age * 0.45) * 0.03 * calm - gone * 0.35)
      bubble.scale.setScalar(small)
      const step = Math.floor(age / 0.34) % lines.length
      beam.position.y += (TALL / 2 - edge - row * (step + 0.5) - beam.position.y) * follow(dt, 14)
      beam.material.opacity = 0.75 * calm * ramp(age, 0.5, 1)
    }
    bubble.updateMatrixWorld()
    bubble.visible = gone < 1

    const spread = 0.12 / Math.max(1, tiles.size - 1)
    for (const t of tiles.values()) {
      if (t.dying) {
        const v = 1 - ramp(now - t.dying, 0, 0.3)
        if (v <= 0) { drop(t.at); tiles.delete(t.key); continue }
        t.at.scale.setScalar(grow * v)
        continue
      }
      t.rest ??= t.end.clone()
      const moved = t.rest.distanceTo(t.end)
      t.rest.lerp(t.end, follow(dt, 5))
      t.tint.lerp(COLOUR[t.kind], follow(dt, 6))
      t.hover += (Number(over === t.at.userData.id) - t.hover) * follow(dt, 12)
      const sway = Math.sin(now * 1.1 + t.n * 1.7) * 0.05, near = t.hover * 0.55 + Math.min(2, moved) * 0.9
      if (!t.home || t.born >= 0) {
        // Blocks with no words in the message come from behind the camera and drop into place.
        const v = t.born >= 0 ? ramp(now - t.born, 0, 0.7) : ramp(p, 0.7 + t.n * spread, 0.83 + t.n * spread)
        t.at.visible = v > 0
        t.at.position.copy(t.rest); t.at.position.z += (1 - v) * 7 + near + sway; t.at.position.y += (1 - v) * 1.6
        t.at.rotation.set((1 - v) * 1.1 + sway * 0.6, sway * 0.9 + moved * 0.3, (1 - v) * (t.n % 2 ? 0.5 : -0.5))
        t.at.scale.setScalar(grow); fade(t.at, v)
        t.skin.color.copy(t.tint)
        continue
      }
      const lift = ramp(p, 0.15 + t.n * spread, 0.34 + t.n * spread), fly = ramp(p, 0.47 + t.n * spread * 0.75, 0.7 + t.n * spread * 0.75)
      t.at.visible = film || p > 0.1
      a.copy(t.home); a.z += lift * (1.5 + (t.n % 3) * 0.45)
      bubble.localToWorld(a)
      a.y += gone * (film ? 9 : 11) // stay in the air while the bubble falls away
      t.at.position.lerpVectors(a, t.rest, fly)
      t.at.position.z += Math.sin(fly * Math.PI) * 2.2 + (near + sway) * fly
      const wob = Math.sin(lift * Math.PI) * 0.22 * (t.n % 2 ? 1 : -1), roll = Math.sin(fly * Math.PI)
      qa.copy(bubble.quaternion).slerp(flat, gone)
      qb.setFromEuler(e.set(wob + roll * 0.7 + sway * fly * 0.6, -roll * 0.9 + (sway * 0.9 + moved * 0.3) * fly, wob * 0.5))
      t.at.quaternion.copy(qa.slerp(flat, fly)).multiply(qb)
      t.at.scale.setScalar(MathUtils.lerp(bubble.scale.x * MathUtils.lerp(k, Math.max(k, 0.6), lift), grow, fly))
      t.skin.color.lerpColors(WHITE, t.tint, ramp(lift, 0.15, 0.7))
    }
    titles.forEach((t, i) => {
      const v = t.kind === 'missing' ? ramp(p, 0.68, 0.78) : ramp(p, 0.55 + i * 0.04, 0.68 + i * 0.04)
      t.mesh.visible = v > 0
      t.mesh.position.copy(t.end); t.mesh.position.y += (1 - v) * 0.5
      t.mesh.scale.setScalar(t.scale); t.mesh.material.opacity = v
    })
  })

  return {
    set(next) { pieces = next; paint(); arrange() },
    stop() { canvas.removeEventListener('pointermove', point); canvas.removeEventListener('pointerleave', leave); canvas.removeEventListener('click', click); stop() },
  }
}

// ---------- vague words floating behind the other pages ----------

const WORDS = ['modern', 'simple', 'ASAP', 'something like this', 'nice', 'not too costly', 'quickly', 'premium', 'clean', 'you know', 'eye-catching', 'as usual', 'small changes', 'good quality', 'etc.', 'soon']

export function startDrift(canvas: HTMLCanvasElement): Stage {
  const { scene, camera, mouse, run, stop } = studio(canvas, false)
  scene.fog = new Fog('#1f4fe4', 11, 27)
  const all = WORDS.map((word, i) => {
    const t = plate(word, i % 4 === 3 ? 'missing' : 'unclear'), left = i % 2 ? 1 : -1
    t.skin.color.copy(i % 4 === 3 ? WHITE : COLOUR.unclear)
    scene.add(t.at)
    return { ...t, x: left * (0.7 + (i * 0.37 % 1) * 0.32), y: (i * 0.618 % 1), z: -((i * 0.73) % 1) * 11, turn: i * 1.3, left }
  })
  let wide = 8
  run(() => { wide = 2 * 14 * Math.tan(MathUtils.degToRad(16)) * camera.aspect / 2 }, now => {
    camera.position.set(mouse.sx * 1.6, -mouse.sy * 1.1, 14)
    camera.lookAt(0, 0, -3)
    for (const t of all) {
      const deep = 1 - t.z / 14, high = 4.6 * deep + 1, y = (t.y + now * 0.012) % 1
      t.at.position.set(t.x * wide * deep * 1.05, MathUtils.lerp(-high, high, y), t.z)
      t.at.rotation.set(Math.sin(now * 0.3 + t.turn) * 0.35, Math.sin(now * 0.24 + t.turn * 2) * 0.55 - t.left * 0.3, Math.sin(now * 0.2 + t.turn) * 0.16)
    }
  })
  return { set() {}, stop }
}
