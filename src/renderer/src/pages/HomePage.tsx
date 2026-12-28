import { FolderPlus, Plus, Radio } from 'lucide-react'
import { isContinueWatching } from '../../../shared/resume'
import { useLibrary } from '../store/library'
import { useHistory, historyEntry } from '../store/history'
import { useUi } from '../store/ui'
import { MediaArt, MediaCard } from '../components/MediaCard'
import { addFolder, openMediaFiles } from '../lib/actions'
import { formatTime } from '../lib/format'

export function HomePage(): React.JSX.Element {
  const items = useLibrary((state) => state.items)
  const folders = useLibrary((state) => state.folders)
  const loaded = useLibrary((state) => state.loaded)
  const entries = useHistory((state) => state.entries)
  const setView = useUi((state) => state.setView)
  const setLibraryFolder = useUi((state) => state.setLibraryFolder)
  const setUrlOpen = useUi((state) => state.setUrlOpen)

  const continueItems = items
    .filter((item) => isContinueWatching(historyEntry(entries, item), item))
    .sort(
      (a, b) =>
        (historyEntry(entries, b)?.updatedAt ?? 0) - (historyEntry(entries, a)?.updatedAt ?? 0)
    )

  const recent = [...items].sort((a, b) => b.addedAt - a.addedAt).slice(0, 10)

  return (
    <div className="page home-page">
      <h1 className="sr-only">Home</h1>

      {!loaded ? (
        <p className="page-note" aria-busy="true">Reading library…</p>
      ) : !items.length ? (
        <div className="empty-state">
          <h2>No media yet</h2>
          <p>Open a file, add a folder or drop something on the window</p>
          <div className="empty-actions">
            <button className="button primary" onClick={() => void openMediaFiles()}>
              <Plus size={16} /> Open file
            </button>
            <button className="button ghost" onClick={() => void addFolder()}>
              <FolderPlus size={16} /> Add folder
            </button>
            <button className="button ghost" onClick={() => setUrlOpen(true)}>
              <Radio size={16} /> Open stream
            </button>
          </div>
        </div>
      ) : null}

      {continueItems.length ? (
        <section className="section">
          <div className="section-head">
            <h2>Continue watching</h2>
          </div>
          <div className="continue-grid">
            {continueItems.slice(0, 6).map((item) => (
              <MediaCard key={item.id} item={item} queue={continueItems} wide />
            ))}
          </div>
        </section>
      ) : null}

      {recent.length ? (
        <section className="section">
          <div className="section-head">
            <h2>Recently added</h2>
            <button className="text-button" onClick={() => setView('library')}>
              View library
            </button>
          </div>
          <div className="media-grid">
            {recent.map((item) => (
              <MediaCard key={item.id} item={item} queue={recent} />
            ))}
          </div>
        </section>
      ) : null}

      {folders.length ? (
        <section className="section">
          <div className="section-head">
            <h2>Folders</h2>
          </div>
          <div className="folder-grid">
            {folders.map((folder) => {
              const folderItems = items.filter((item) =>
                item.path.toLowerCase().startsWith(folder.toLowerCase())
              )
              const cover = folderItems.find((item) => item.thumb)
              return (
                <button
                  key={folder}
                  className="folder-card"
                  onClick={() => {
                    setLibraryFolder(folder)
                    setView('library')
                  }}
                >
                  <div className="folder-cover">
                    {cover ? <MediaArt item={cover} iconSize={16} /> : null}
                  </div>
                  <div className="folder-card-info">
                    <span>{folder.split(/[\\/]/).filter(Boolean).pop()}</span>
                    <small>
                      {folderItems.length} {folderItems.length === 1 ? 'title' : 'titles'} ·{' '}
                      {formatTime(folderItems.reduce((sum, item) => sum + item.duration, 0), true)}
                    </small>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
    </div>
  )
}
