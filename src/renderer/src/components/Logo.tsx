/**
 * The app icon in one line weight: a play triangle that doubles as the
 * timeline, watched part in the accent colour, split by the playhead.
 */
const TRIANGLE =
  'M9 8.2c0-1.6 1.75-2.55 3.1-1.7l12 7.8c1.25.8 1.25 2.6 0 3.4l-12 7.8c-1.35.85-3.1-.1-3.1-1.7V8.2Z'

export function Logo({ size = 30 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d={TRIANGLE} fill="currentColor" fillOpacity="0.38" />
      {/* The left part of the triangle, up to the playhead. */}
      <path
        d="M9 8.2c0-1.6 1.75-2.55 3.1-1.7l3.4 2.21v14.58l-3.4 2.21c-1.35.85-3.1-.1-3.1-1.7V8.2Z"
        fill="var(--accent)"
      />
      <path d="M15.6 3.5v25" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
