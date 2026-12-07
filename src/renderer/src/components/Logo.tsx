export function Logo({ size = 30 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="7" stroke="currentColor" strokeOpacity="0.26" />
      <path
        d="M13.2 10.4c0-.95 1.03-1.53 1.85-1.04l8.1 5.05c.79.49.79 1.63 0 2.12l-8.1 5.05c-.82.49-1.85-.09-1.85-1.04V10.4Z"
        fill="currentColor"
      />
      <path d="M8.6 8.9v14.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.5" />
    </svg>
  )
}
