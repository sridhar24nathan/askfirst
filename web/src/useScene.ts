import { useEffect, useRef, useState } from 'react'
import type { Stage } from './scene.ts'

/** 3D needs WebGL and a visitor who has not asked for less motion. */
function canPlay() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false }
}
let able: boolean | undefined
export const use3D = () => useState(() => able ??= canPlay())

/** Loads the 3D engine after the page is readable. If a weak device gives up, `off` shows the still version. */
export function useScene(on: boolean, off: () => void, start: (canvas: HTMLCanvasElement, engine: typeof import('./scene.ts')) => Stage) {
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<Stage | null>(null)
  useEffect(() => {
    const el = canvas.current
    if (!on || !el) return
    let left = false
    const lost = () => { able = false; off() }
    el.addEventListener('webglcontextlost', lost)
    Promise.all([import('./scene.ts'), document.fonts.load('600 100px "Familjen Grotesk Variable"')])
      .then(([engine]) => { if (!left) stage.current = start(el, engine) })
      .catch(lost)
    return () => { left = true; el.removeEventListener('webglcontextlost', lost); stage.current?.stop(); stage.current = null }
  }, [on])
  return { canvas, stage }
}
