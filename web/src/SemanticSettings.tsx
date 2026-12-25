import { useEffect, useSyncExternalStore } from 'react'
import { Download, Search, Trash2, X } from 'lucide-react'
import { semanticBytes } from './semanticCore.ts'
import {
  cancelSemanticDownload,
  installSemantic,
  removeSemantic,
  semanticReady,
  semanticStatus,
  watchSemantic,
} from './semantic.ts'

export function SemanticSettings() {
  const state = useSyncExternalStore(watchSemantic, semanticStatus)
  useEffect(() => {
    void semanticReady()
  }, [])
  const mb = Math.ceil((semanticBytes - state.saved) / 1e6)
  return (
    <section className="offlineScripture" aria-label="Search by meaning">
      <h3>
        <Search aria-hidden /> Search by meaning
      </h3>
      <p>
        Find related passages across languages, even when the words differ. This optional model works on your
        device with an imported library that includes a search index.
      </p>
      {state.mode === 'downloading' ? (
        <div className="offlineMeter">
          <progress aria-label="Search model download" max={1} value={state.progress} />
          <span>{Math.floor(100 * state.progress)}%</span>
          <button
            className="icon"
            type="button"
            aria-label="Cancel search model download"
            onClick={cancelSemanticDownload}
          >
            <X />
          </button>
        </div>
      ) : (
        state.mode === 'idle' && (
          <>
            {!state.ready && (
              <button className="row" type="button" onClick={() => void installSemantic()}>
                <Download aria-hidden /> {state.saved ? 'Resume search model' : 'Download search model'} ·{' '}
                {mb} MB
              </button>
            )}
            {!!state.saved && (
              <button className="row danger" type="button" onClick={() => void removeSemantic()}>
                <Trash2 aria-hidden />
                {state.ready ? 'Remove search model' : 'Clear partial download'}
              </button>
            )}
          </>
        )
      )}
      <small role="status">
        {state.notice ??
          (state.mode === 'checking'
            ? 'Checking this device…'
            : state.ready
              ? 'Search model ready offline.'
              : 'Multilingual E5 Small · Keep this window open while downloading.')}
      </small>
    </section>
  )
}
