import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { modelSize, offlineCatalog } from './offlineCatalog.ts'
import './offline-guide.css'

const picks = [
  {
    file: 'Qwen3-0.6B-Q4_K_M.gguf',
    reason: 'Start here on iPhone or when space is tight. Try short questions in English or Arabic.',
  },
  {
    file: 'gemma-3-1b-it-Q4_K_M.gguf',
    reason: 'Try another multilingual model with a download under 1 GB.',
  },
  {
    file: 'gemma-4-E2B-it-Q3_K_S.gguf',
    reason: 'For devices with more memory. Some phones may close the app while loading it.',
  },
  {
    file: 'SmolLM2-135M-Instruct-Q4_K_M.gguf',
    reason: 'English setup test only. Answers can be unreliable.',
  },
]

export function OfflineGuide({ chooseModel }: { chooseModel: (hash: string) => void }) {
  const [available, setAvailable] = useState<number>()
  useEffect(() => {
    let live = true
    navigator.storage
      ?.estimate?.()
      .then(({ quota, usage }) => {
        if (live && quota != null && usage != null) setAvailable(Math.max(0, quota - usage))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  function recommendation({ file, reason }: (typeof picks)[number]) {
    const model = offlineCatalog.find((entry) => entry.file === file)
    if (!model) return null
    return (
      <button type="button" className="offlinePick" key={file} onClick={() => chooseModel(model.hash)}>
        <span>
          <strong>{model.name}</strong> <span className="offlineSize">{modelSize(model.size)}</span>
          <span className="offlineReason">{reason}</span>
          {available != null && available < model.size && (
            <span className="offlineSpace">Free up space before downloading this model.</span>
          )}
        </span>
        <ChevronRight aria-hidden="true" />
      </button>
    )
  }

  return (
    <section className="offlineGuide" aria-label="Offline setup">
      <p>
        Study guides work without a model. For text chat, choose a model and tap{' '}
        <strong>Download model</strong> while online.
      </p>
      {recommendation(picks[0])}
      <details>
        <summary>Compare three alternatives</summary>
        {picks.slice(1).map(recommendation)}
      </details>
      <details>
        <summary>Set up and test offline</summary>
        <ol>
          <li>
            Use a regular browser tab or install the web app first. On iPhone, use Safari’s{' '}
            <strong>Share</strong> menu and <strong>Add to Home Screen</strong>. On Android, look for the
            install option in Chrome’s menu.
          </li>
          <li>
            Open the app online where you’ll use it. In Settings, look for{' '}
            <strong>Study guides ready offline</strong>. Keep the app open until your model finishes
            downloading.
          </li>
          <li>
            Turn on airplane mode and turn off Wi-Fi. Reopen the same app or site, select{' '}
            <strong>CopticGPT Offline</strong> and ask “What is the Agpeya?”
          </li>
        </ol>
        <p>
          Offline chat can use matching study guides. It can’t search the web or the full library. Check
          quotations against the original texts.
        </p>
      </details>
      <details>
        <summary>Storage, Files and updates</summary>
        <p>
          {available != null && <>Your browser estimates {modelSize(available)} available for this site. </>}
          Leave extra space for setup. A model also needs working memory. If it fails to load, try a smaller
          one.
        </p>
        <p>
          Downloads belong to this site and browser profile. Safari and the iPhone Home Screen app can have
          separate storage. Clearing site data or running low on space can erase downloads.
        </p>
        <p>
          To keep a separate copy, save the model to Files. Choose <strong>Use from Files</strong> while
          online to prepare it for this session. Select it again after reopening.
        </p>
        <p>
          <strong>Remove model</strong> clears the installed copy. Keep your original file if you need it
          again. In Settings, use <strong>Check for updates</strong> while connected and repeat the offline
          test after updating.
        </p>
      </details>
    </section>
  )
}
