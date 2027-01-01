import { useState } from 'react'
import { use3D, useScene } from './useScene.ts'

/** Vague words floating behind the calmer pages. Decoration only. */
export function Drift() {
  const [able] = use3D(), [gone, setGone] = useState(false)
  const { canvas } = useScene(able, () => setGone(true), (el, engine) => engine.startDrift(el))
  return able && !gone ? <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 size-full max-lg:opacity-20" /> : null
}
