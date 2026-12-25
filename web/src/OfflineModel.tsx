import { useEffect, useRef, useState } from 'react'
import { Download, Trash2, FileUp } from 'lucide-react'
import { cancelDownload, installOffline, removeOffline, useOffline, useFromFiles } from './offline.ts'
import { modelSize, offlineCatalog, modelGroups, offlineFamilies } from './offlineCatalog.ts'
import { inspectLiteModel, type LiteReview } from './liteModel.ts'
import './offline.css'

export function OfflineModel({ initial, onGuide }: { initial?: string; onGuide?: () => void } = {}) {
  const sessionFile = useRef<HTMLInputElement>(null)
  const [room, setRoom] = useState<number>()
  useEffect(() => {
    let live = true
    navigator.storage
      ?.estimate?.()
      .then(({ quota, usage }) => {
        if (live && quota && usage != null) setRoom(Math.max(0, quota - usage))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const { state, message, progress, active } = useOffline()
  const [choice, setChoice] = useState(initial ?? active?.hash ?? offlineCatalog[0].hash)
  const [file, setFile] = useState<File>()
  const [review, setReview] = useState<LiteReview>()
  const liteFile = file && /\.litertlm$/i.test(file.name)
  useEffect(() => {
    if (!file || !liteFile) return
    let live = true
    inspectLiteModel(file, file.name)
      .then((result) => {
        if (live) setReview(result)
      })
      .catch(() => {
        if (live)
          setReview({
            issue: 'The file could not be opened. Download it to Files first, then select it again.',
          })
      })
    return () => {
      live = false
    }
  }, [file, liteFile])
  const selected = offlineCatalog.find((model) => model.hash === choice)
  const downloading = state === 'downloading'
  const blocked = downloading || state === 'running' || message === 'Checking device storage…'
  const gemma = selected?.name.startsWith('Gemma')
  const e2b = offlineCatalog.find((m) => m.family?.id === 'gemma-4-e2b' && m.file.endsWith('-Q3_K_S.gguf'))
  const e4b = offlineCatalog.find((m) => m.file === 'gemma-4-E4B-it-qat-UD-Q2_K_XL.gguf')
  const choose = (hash: string) => {
    setFile(undefined)
    setReview(undefined)
    setChoice(hash)
  }
  const lite = selected?.lite || liteFile
  const unsupported = lite && !navigator.gpu
  const size = selected?.size ?? file?.size
  const limited = size != null && room != null && room < size
  const reviewing = !!liteFile && !review
  const issue =
    review?.issue ??
    (liteFile && unsupported && !reviewing
      ? 'This browser has no WebGPU support. Choose a GGUF model instead.'
      : undefined)
  const alternative =
    review?.family && offlineCatalog.find((m) => m.file === 'gemma-4-' + review.family + '-it-gpu.litertlm')
  return (
    <section className="offlineModel" aria-label="Offline model">
      <div className="offlineHeading">
        <strong>CopticGPT Offline</strong>
        {onGuide && (
          <button type="button" className="offlineAction" onClick={onGuide}>
            Offline guide &amp; tools
          </button>
        )}
      </div>
      {active && (
        <span>
          {active.session ? 'In use for this session' : 'Installed'} · {active.name} ·{' '}
          {modelSize(active.size)}
        </span>
      )}
      <label>
        On-device model
        <select value={choice} disabled={blocked} onChange={(event) => choose(event.target.value)}>
          {modelGroups.map((group) => (
            <optgroup key={group.name} label={group.name}>
              {group.models.map((model) => (
                <option key={model.hash} value={model.hash}>
                  {model.name} · {modelSize(model.size)}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="imported">Import a GGUF or LiteRT model</option>
        </select>
      </label>
      {e2b && selected && !gemma && !active && !downloading && (
        <button type="button" className="modelShortcut" disabled={blocked} onClick={() => choose(e2b.hash)}>
          Explore Gemma 4 E2B-IT · {modelSize(e2b.size)}
        </button>
      )}
      {selected ? (
        <>
          {selected.family && (
            <div className="modelInfo">
              <strong>{selected.name}</strong>
              <span>
                {modelSize(selected.size)} · {lite ? 'LiteRT · WebGPU' : 'GGUF · CPU'} · Text only
              </span>
              <p>{selected.family.description}</p>
              <a href={selected.family.card} target="_blank" rel="noopener noreferrer">
                Model card
              </a>
            </div>
          )}
          <p>
            {selected.note !== selected.family?.description ? selected.note.replace(/\.$/, '') + '. ' : ''}
            <a
              href={
                selected.source ?? 'https://huggingface.co/' + selected.repo + '/tree/' + selected.revision
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              {selected.repo.split('/')[0]} on Hugging Face
            </a>
            . Allow {lite ? '38' : '10'} MB extra for the runtime and additional space during setup.
            {gemma && !selected.family && (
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
          {limited && (
            <p role="alert">
              This browser reports {modelSize(room!)} available. Save the model to Files, then open it below
              without making a second copy.
            </p>
          )}
          {selected.family && !unsupported && !downloading && active?.hash !== selected.hash && (
            <div className="sessionModel">
              <a
                href={
                  'https://huggingface.co/' +
                  selected.repo +
                  '/resolve/' +
                  selected.revision +
                  '/' +
                  selected.file +
                  '?download=true'
                }
                target="_blank"
                rel="noopener noreferrer"
                download
              >
                Save to Files
              </a>
              <button
                type="button"
                className="offlineAction"
                disabled={blocked}
                onClick={() => sessionFile.current?.click()}
              >
                Use from Files
              </button>
              <input
                hidden
                ref={sessionFile}
                type="file"
                aria-label="Model for this session"
                accept={lite ? '.litertlm' : '.gguf'}
                onChange={(e) => {
                  const candidate = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (candidate) void useFromFiles(selected, candidate)
                }}
              />
              <p>
                Use the matching {lite ? 'LiteRT' : 'GGUF'} file for this session. Reopen it after reloading
                the app.
              </p>
            </div>
          )}
          {unsupported ? (
            <p role="alert">WebGPU is unavailable here. Choose a GGUF file for this device.</p>
          ) : (
            selected.family && (
              <p>
                Keep this window open. Your device will check compatibility before switching models.{' '}
                {selected.size > 1e9 ? 'Large models may exceed phone memory.' : ''}
              </p>
            )
          )}
        </>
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
          <p>
            For Gemma 4 from Google AI Edge Gallery, choose the separate <strong>-gpu.litertlm</strong> or{' '}
            <strong>-web.litertlm</strong> build. Your file stays on this device.
          </p>
          <input
            type="file"
            accept=".gguf,.litertlm"
            aria-label="Local model file"
            disabled={blocked}
            onChange={(event) => {
              setReview(undefined)
              setFile(event.target.files?.[0])
            }}
          />
          {file && <span>Selected · {modelSize(file.size)}</span>}
          {reviewing && <p role="status">Checking the file format…</p>}
          {issue ? (
            <div className="modelInfo">
              <p role="alert">{issue}</p>
              {alternative && !unsupported && (
                <button type="button" className="modelShortcut" onClick={() => choose(alternative.hash)}>
                  View {alternative.name} · {modelSize(alternative.size)}
                </button>
              )}
              {review?.family === 'E4B' && e4b && (
                <button type="button" className="modelShortcut" onClick={() => choose(e4b.hash)}>
                  View Gemma 4 E4B-IT GGUF · {modelSize(e4b.size)}
                </button>
              )}
              {e2b && (
                <button type="button" className="modelShortcut" onClick={() => choose(e2b.hash)}>
                  View Gemma 4 E2B-IT GGUF · {modelSize(e2b.size)}
                </button>
              )}
              <button type="button" className="modelShortcut" onClick={() => choose(offlineCatalog[0].hash)}>
                View {offlineCatalog[0].name} · {modelSize(offlineCatalog[0].size)}
              </button>
            </div>
          ) : (
            file &&
            !reviewing &&
            !downloading && (
              <div className="sessionModel">
                <button
                  type="button"
                  className="offlineAction"
                  disabled={blocked}
                  onClick={() => void useFromFiles(undefined, file)}
                >
                  Use for this session
                </button>
                <p>
                  {limited && 'The browser has too little storage for a second copy. '}Reopen the file after a
                  reload. Import to keep a copy in the app.
                </p>
              </div>
            )
          )}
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
              disabled={blocked || reviewing || !!issue || !!unsupported || !!limited || (!selected && !file)}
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
                choose(offlineCatalog[0].hash)
                void removeOffline()
              }}
            >
              <Trash2 size={16} />
              {active.session ? 'Close file' : 'Remove model'}
            </button>
          )}
        </>
      )}
      <details className="modelReferences">
        <summary>More models and device requirements</summary>
        <p>
          The full Gemma 4 family and other large models need different amounts of memory. These files are for
          use with compatible apps outside this browser.
        </p>
        {offlineFamilies
          .filter((m) => m.references?.length)
          .map((m) => (
            <details key={m.id}>
              <summary>{m.name}</summary>
              <p>
                {m.description}{' '}
                <a href={m.card} target="_blank" rel="noopener noreferrer">
                  Model card
                </a>
              </p>
              {m.references?.map((v) => (
                <a key={v.hash} href={v.source} target="_blank" rel="noopener noreferrer">
                  {v.name} · {modelSize(v.size)}
                </a>
              ))}
            </details>
          ))}
      </details>
    </section>
  )
}
