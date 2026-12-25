import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { hasNativeEngine } from './mobileModel.ts'
import { bundledRuntime } from './modelAssets.ts'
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
            <span className="offlineSpace">Open a file for one session or free space for a saved copy.</span>
          )}
        </span>
        <ChevronRight aria-hidden="true" />
      </button>
    )
  }

  return (
    <section className="offlineGuide" aria-label="Offline setup">
      <h3>Choosing an offline model</h3>
      <p>
        For an AI answer, select a model and tap <strong>Download model</strong> while connected. The Bible,
        Church Father references, calendar and study guides work without a model.
      </p>
      {recommendation(picks[0])}
      <details>
        <summary>Compare three alternatives</summary>
        {picks.slice(1).map(recommendation)}
      </details>
      <details>
        <summary>
          {hasNativeEngine ? 'Use Gemma from Google AI Edge Gallery' : 'Bringing Gemma from an iPhone'}
        </summary>
        {hasNativeEngine ? (
          <p>
            Save the .litertlm file to Files. In Offline models, choose{' '}
            <strong>Google AI Edge Gallery</strong>, then <strong>Choose .litertlm from Files</strong>. The
            app tests the file before switching. If E4B needs more memory than your device can provide, try
            E2B.
          </p>
        ) : (
          <p>
            Keep your Google AI Edge Gallery download in that app. Its native Gemma 4 E2B and E4B files use a
            different format from the browser builds.
          </p>
        )}
        <p>
          Start with Gemma 4 E2B-IT Q3_K_S if your phone has enough memory. Select{' '}
          <strong>Save to Files</strong>, then <strong>Use from Files</strong> and pick the matching GGUF.
          This saves space by avoiding a second copy. Keep the app open while the file is checked.
        </p>
        <p>
          For E4B, try the 3.22 GB QAT UD-Q2_K_XL GGUF with <strong>Use from Files</strong>. It needs extra
          working memory. If the app reloads, switch to a smaller model.
        </p>
        {!bundledRuntime && (
          <p>
            Google also offers experimental WebGPU files ending in <strong>-gpu.litertlm</strong> or{' '}
            <strong>-web.litertlm</strong>. A browser can support WebGPU and still run out of memory for a
            large model.
          </p>
        )}
      </details>
      <details>
        <summary>Search your own books</summary>
        <p>
          Open <strong>My offline books</strong> and choose an Epignosis library from Files. You can search by
          keyword immediately after import. An .e5pack also lets you download a separate multilingual search
          model to find related passages across languages.
        </p>
        <p>
          In CopticGPT Offline, type “Search my books for mercy” to read matching excerpts or “Ask my books
          about mercy” to have your local model explain the first match. Without a chat model you’ll still get
          the excerpts.
        </p>
      </details>
      <details>
        <summary>Set up and test offline</summary>
        <ol>
          {bundledRuntime ? (
            <li>
              The app includes study guides and Scripture. To generate new answers, import a model or download
              one while online. Keep the app open during setup.
            </li>
          ) : (
            <>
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
            </>
          )}
          <li>
            Turn on airplane mode and turn off Wi-Fi. Reopen the same app or site, select{' '}
            <strong>CopticGPT Offline</strong> and ask “What is the Agpeya?”
          </li>
        </ol>
        <p>
          Try “Fathers on 1 John 5:16”, “Compare John 3:16 in English and Arabic” or “When is the Sixth Hour?”
          The references work offline. Opening an external source needs a connection.
        </p>
        <p>
          To listen or dictate without a connection, download your voice options under{' '}
          <strong>Settings</strong> → <strong>Voice</strong>. Check the transcript before sending it. To keep
          a reading, open it in offline chat and save it or export a document, presentation or spreadsheet.
        </p>
      </details>
      <details>
        <summary>Storage, Files and updates</summary>
        <p>
          {available != null && <>{modelSize(available)} estimated space for downloads. </>}
          Leave extra space for setup. A model also needs working memory. If it fails to load, try a smaller
          one.
        </p>
        {bundledRuntime ? (
          <p>
            This app has its own storage. Import any books and models you saved in your browser separately.
            Uninstalling clears this app’s local data.
          </p>
        ) : (
          <p>
            Downloads belong to this site and browser profile. Safari and the iPhone Home Screen app can have
            separate storage. Clearing site data or running low on space can erase downloads.
          </p>
        )}
        <p>
          To keep a separate copy, save the model to Files. Choose <strong>Use from Files</strong> while
          online to prepare it for this session. Select it again after reopening.
        </p>
        <p>
          Removing an installed model clears the app’s copy. Keep your original file if you need it again.
          {!bundledRuntime && (
            <>
              {' '}
              In Settings, use <strong>Check for updates</strong> while connected.
            </>
          )}{' '}
          Repeat the offline test after updating.
        </p>
      </details>
    </section>
  )
}
