import { useEffect, useRef } from 'react'

/**
 * The picture's own colours spilling into the black bars around it: a tiny
 * copy of the current frame, stretched and blurred behind the video.
 */
export function AmbientGlow({ video }: { video: React.RefObject<HTMLVideoElement | null> }): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const draw = (): void => {
      const source = video.current
      if (!source || source.readyState < 2 || document.hidden) return
      // Each pass only partly replaces the last, so hard cuts fade over.
      context.globalAlpha = 0.3
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
    }
    draw()
    const timer = window.setInterval(draw, 100)
    return () => window.clearInterval(timer)
  }, [video])

  return <canvas ref={canvasRef} className="ambient-glow" width={48} height={27} aria-hidden="true" />
}
