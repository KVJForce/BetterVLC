import { useLibrary } from '../store/library'
import { useHistory, historyEntry } from '../store/history'
import { thumbSrc } from './MediaCard'

/**
 * Glass needs something behind it. This is the frame of whatever was watched
 * (or added) last, blurred far out of focus.
 */
export function Ambient(): React.JSX.Element | null {
  const items = useLibrary((state) => state.items)
  const entries = useHistory((state) => state.entries)
  const seen = (item: (typeof items)[number]): number => historyEntry(entries, item)?.updatedAt ?? 0
  const item = items
    .filter((entry) => entry.thumb && entry.kind === 'video')
    .sort((a, b) => seen(b) - seen(a) || b.addedAt - a.addedAt)[0]
  if (!item) return null
  return (
    <div className="ambient" aria-hidden="true">
      <img src={thumbSrc(item)} alt="" draggable={false} />
    </div>
  )
}
