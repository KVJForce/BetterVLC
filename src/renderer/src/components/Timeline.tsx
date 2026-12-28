/** The playhead on a strip: shown for every started film, from card to queue. */
export function Timeline({ progress }: { progress: number }): React.JSX.Element {
  return (
    <div className="timeline" aria-hidden="true">
      <div className="timeline-fill" style={{ width: `${Math.min(Math.max(progress, 0), 1) * 100}%` }} />
    </div>
  )
}
