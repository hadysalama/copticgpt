import { useState } from 'react'
import { Download, Trash2, FileUp } from 'lucide-react'
import { cancelDownload, installOffline, removeOffline, useOffline } from './offline.ts'
import { modelSize, offlineCatalog } from './offlineCatalog.ts'
import './offline.css'

export function OfflineModel() {
  const { state, message, progress, active } = useOffline()
  const [choice, setChoice] = useState(active?.hash ?? offlineCatalog[0].hash)
  const [file, setFile] = useState<File>()
  const selected = offlineCatalog.find((model) => model.hash === choice)
  const downloading = state === 'downloading'
  const blocked = downloading || state === 'running' || message === 'Checking device storage…'
  const gemma = selected?.name.startsWith('Gemma')
  return (
    <section className="offlineModel" aria-label="Offline model">
      <strong>CopticGPT Offline</strong>
      {active && (
        <span>
          Installed · {active.name} · {modelSize(active.size)}
        </span>
      )}
      <label>
        On-device model
        <select
          value={choice}
          disabled={blocked}
          onChange={(event) => {
            setFile(undefined)
            setChoice(event.target.value)
          }}
        >
          {offlineCatalog.map((model) => (
            <option key={model.hash} value={model.hash}>
              {model.name} · {modelSize(model.size)}
            </option>
          ))}
          <option value="imported">Import a GGUF or LiteRT model</option>
        </select>
      </label>
      {selected ? (
        <p>
          {selected.note}.{' '}
          <a
            href={'https://huggingface.co/' + selected.repo + '/tree/' + selected.revision}
            target="_blank"
            rel="noopener noreferrer"
          >
            {selected.repo.split('/')[0]} on Hugging Face
          </a>
          . Allow 10 MB extra for the runtime and additional space during setup.
          {gemma && (
            <>
              {' '}
              Review the{' '}
              <a href="https://ai.google.dev/gemma/terms" target="_blank" rel="noopener noreferrer">
                Gemma terms
              </a>{' '}
              before downloading.
            </>
          )}
        </p>
      ) : (
        <>
          <p>
            Choose a trusted, single-file GGUF chat model with an embedded template, such as a compatible
            PocketPal download. Experimental{' '}
            <a
              href="https://huggingface.co/collections/litert-community/web-llm-models"
              target="_blank"
              rel="noopener noreferrer"
            >
              LiteRT browser models
            </a>{' '}
            need WebGPU and a separate 38 MB runtime download. Files must be under 4 GiB. Larger models may
            exceed device memory.
          </p>
          <p>Check the publisher, license and checksum. Your file stays on this device.</p>
          <input
            type="file"
            accept=".gguf,.litertlm"
            aria-label="Local model file"
            disabled={blocked}
            onChange={(event) => setFile(event.target.files?.[0])}
          />
          {file && <span>Selected · {modelSize(file.size)}</span>}
        </>
      )}
      <p>
        Local models can make mistakes. They can use matching study guides and have no access to the full
        online library.
      </p>
      {active && (!selected || active.hash !== choice) && (
        <p>Installing replaces the current model after setup succeeds.</p>
      )}
      <div role="status">{message}</div>
      {downloading ? (
        <>
          <p>Keep this window open until setup finishes. Canceling discards the partial download.</p>
          <div className="offlineMeter">
            <progress max={1} value={progress || undefined} aria-label="Model download" />
            {progress > 0 && <span>{Math.round(progress * 100)}%</span>}
          </div>
          <button className="offlineAction" type="button" onClick={cancelDownload}>
            {selected ? 'Cancel download' : 'Cancel import'}
          </button>
        </>
      ) : (
        <>
          {(!selected || active?.hash !== choice) && (
            <button
              type="button"
              className="primary"
              disabled={blocked || (!selected && !file)}
              onClick={() => {
                const target = selected?.hash ?? file
                if (target) void installOffline(target)
              }}
            >
              {selected ? <Download size={17} /> : <FileUp size={17} />}
              {selected ? 'Download model' : 'Import model'}
            </button>
          )}
          {active && (
            <button
              className="offlineAction"
              type="button"
              disabled={blocked}
              onClick={() => {
                setFile(undefined)
                setChoice(offlineCatalog[0].hash)
                void removeOffline()
              }}
            >
              <Trash2 size={16} />
              Remove model
            </button>
          )}
        </>
      )}
    </section>
  )
}
